import type { Profile, Resolver } from "../types";
import { capacity, TRANSPORTS } from "./dnstt";
import { clamp } from "./format";

/**
 * Moteur de tunnel DNSTT/SSH.
 *
 * Cette implémentation est une SIMULATION destinée à l'aperçu de l'interface : un navigateur ne peut pas
 * ouvrir de socket UDP/DoT ni lancer `dnstt-client`. Pour brancher un vrai moteur natif (Android/Desktop),
 * il suffit de fournir un objet respectant l'interface `TunnelEngine` et d'émettre des `Snapshot` identiques.
 */
export interface TunnelEngine {
  subscribe(l: () => void): () => void;
  getSnapshot(): Snapshot;
  connect(p: Profile, tickMs: number): void;
  disconnect(): void;
  reconnect(p: Profile, tickMs: number): void;
  setTick(ms: number): void;
  clearLogs(): void;
}

export type Phase = "idle" | "connecting" | "connected" | "reconnecting" | "disconnecting" | "error";
export type StageStatus = "pending" | "active" | "done" | "error";

export const STAGES = [
  { id: "config", label: "Configuration", detail: "Domaine NS · clé publique" },
  { id: "resolver", label: "Résolveur DNS", detail: "UDP / DoT / DoH · MTU" },
  { id: "noise", label: "Noise_NK", detail: "Curve25519 · ChaChaPoly" },
  { id: "kcp", label: "KCP + smux", detail: "Session fiable multiplexée" },
  { id: "ssh", label: "Session SSH", detail: "Échange de clés · auth" },
  { id: "forward", label: "Redirection", detail: "SOCKS5 (-D) · TUN" },
] as const;

export interface Sample {
  t: number;
  down: number; // octets/s
  up: number;
  rtt: number; // ms
  jitter: number;
  loss: number; // %
  qps: number; // requêtes DNS / s
  retrans: number; // retransmissions KCP / s
  inflight: number;
  rto: number;
}

export interface Totals {
  down: number;
  up: number;
  queries: number;
  responses: number;
  timeouts: number;
  retrans: number;
  truncated: number;
  servfail: number;
  formerr: number;
  polls: number;
}

export interface ResolverStat {
  id: string;
  label: string;
  transport: Resolver["transport"];
  address: string;
  rtt: number;
  loss: number;
  queries: number;
  share: number;
  status: "active" | "standby" | "degraded";
  history: number[];
}

export interface LogLine {
  id: number;
  t: number;
  level: "debug" | "info" | "ok" | "warn" | "error";
  tag: string;
  msg: string;
}

export interface Snapshot {
  phase: Phase;
  stages: StageStatus[];
  stageIndex: number;
  startedAt: number | null;
  endedAt: number | null;
  samples: Sample[];
  totals: Totals;
  resolvers: ResolverStat[];
  activeResolverId: string | null;
  effectiveMtu: number;
  sessionId: string;
  streams: number;
  reconnects: number;
  kcp: { rtt: number; rto: number; inflight: number; retransPct: number };
  peak: { down: number; up: number };
  rttBuckets: number[];
  logs: LogLine[];
  tickMs: number;
  profileName: string;
  profileId: string | null;
  transport: Resolver["transport"] | null;
  cipher: string;
  sessions: number;
  mode: "vpn" | "proxy";
  localPort: number;
  socksPort: number;
  domain: string;
  error?: string;
}

export const RTT_BUCKETS = [
  { max: 100, label: "<100" },
  { max: 200, label: "<200" },
  { max: 300, label: "<300" },
  { max: 450, label: "<450" },
  { max: 700, label: "<700" },
  { max: 1000, label: "<1 s" },
  { max: Infinity, label: "≥1 s" },
];

const zeroTotals = (): Totals => ({
  down: 0,
  up: 0,
  queries: 0,
  responses: 0,
  timeouts: 0,
  retrans: 0,
  truncated: 0,
  servfail: 0,
  formerr: 0,
  polls: 0,
});

function initial(): Snapshot {
  return {
    phase: "idle",
    stages: STAGES.map(() => "pending"),
    stageIndex: -1,
    startedAt: null,
    endedAt: null,
    samples: [],
    totals: zeroTotals(),
    resolvers: [],
    activeResolverId: null,
    effectiveMtu: 0,
    sessionId: "",
    streams: 0,
    reconnects: 0,
    kcp: { rtt: 0, rto: 0, inflight: 0, retransPct: 0 },
    peak: { down: 0, up: 0 },
    rttBuckets: RTT_BUCKETS.map(() => 0),
    logs: [],
    tickMs: 1000,
    profileName: "",
    profileId: null,
    transport: null,
    cipher: "auto",
    sessions: 1,
    mode: "vpn",
    localPort: 7000,
    socksPort: 1080,
    domain: "",
  };
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const gauss = () => {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};
const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
};
const hex = (n: number) =>
  Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join("");

const BASE_RTT: Record<Resolver["transport"], [number, number]> = {
  udp: [90, 260],
  dot: [140, 360],
  doh: [180, 460],
};
const BASE_LOSS: Record<Resolver["transport"], number> = { udp: 1.1, dot: 0.5, doh: 0.4 };

interface RState {
  base: number;
  quality: number;
  degraded: number; // ticks restants
  rtt: number;
  loss: number;
  queries: number;
  history: number[];
}

export class SimEngine implements TunnelEngine {
  private snap: Snapshot = initial();
  private listeners = new Set<() => void>();
  private token = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private profile: Profile | null = null;
  private logId = 0;
  private rs = new Map<string, RState>();
  private activity = 0.25;
  private target = 0.4;
  private nextShift = 0;
  private lastRtt = 0;
  private jitterEma = 0;
  private activeId: string | null = null;
  private rrIndex = 0;
  private tickN = 0;
  private degradedTicks = 0;

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };
  getSnapshot = () => this.snap;

  private emit(patch: Partial<Snapshot>) {
    this.snap = { ...this.snap, ...patch };
    this.listeners.forEach((l) => l());
  }

  private log(level: LogLine["level"], tag: string, msg: string) {
    const line: LogLine = { id: ++this.logId, t: Date.now(), level, tag, msg };
    const logs = [...this.snap.logs, line];
    this.snap = { ...this.snap, logs: logs.length > 600 ? logs.slice(-600) : logs };
  }

  clearLogs() {
    this.emit({ logs: [] });
  }

  setTick(ms: number) {
    if (ms === this.snap.tickMs) return;
    this.snap = { ...this.snap, tickMs: ms };
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = setInterval(() => this.tick(), ms);
    }
    this.emit({});
  }

  connect(p: Profile, tickMs: number) {
    if (this.snap.phase !== "idle" && this.snap.phase !== "error") return;
    void this.run(p, tickMs, false);
  }

  reconnect(p: Profile, tickMs: number) {
    if (this.snap.phase === "connecting" || this.snap.phase === "reconnecting") return;
    void this.run(p, tickMs, true);
  }

  disconnect() {
    const ph = this.snap.phase;
    if (ph === "idle" || ph === "disconnecting") return;
    this.token++;
    const my = this.token;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.log("info", "APP", "Fermeture de la session : arrêt de la redirection, fin des flux smux, fermeture KCP");
    this.emit({ phase: "disconnecting" });
    void sleep(550).then(() => {
      if (my !== this.token) return;
      this.log("ok", "APP", "Tunnel arrêté");
      this.emit({
        phase: "idle",
        endedAt: Date.now(),
        stages: STAGES.map(() => "pending"),
        stageIndex: -1,
        streams: 0,
      });
    });
  }

  private setStage(i: number) {
    const stages: StageStatus[] = STAGES.map((_, k) => (k < i ? "done" : k === i ? "active" : "pending"));
    this.emit({ stages, stageIndex: i });
  }

  private async run(p: Profile, tickMs: number, isReconnect: boolean) {
    this.token++;
    const my = this.token;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.profile = p;

    const enabled = p.resolvers.filter((r) => r.enabled);
    const reconnects = isReconnect ? this.snap.reconnects + 1 : 0;
    const keepLogs = this.snap.logs;
    this.snap = {
      ...initial(),
      logs: keepLogs,
      reconnects,
      tickMs,
      phase: isReconnect ? "reconnecting" : "connecting",
      profileName: p.name,
      profileId: p.id,
      cipher: p.cipher,
      sessions: p.sessions,
      mode: p.mode,
      localPort: p.localPort,
      socksPort: p.socksPort,
      domain: p.domain.trim(),
      transport: enabled[0]?.transport ?? null,
    };
    this.log("info", "APP", `${isReconnect ? "Reconnexion" : "Connexion"} — profil « ${p.name} »`);
    this.emit({});

    const alive = () => my === this.token;
    const stage = async (i: number, ms: number, lines: [LogLine["level"], string, string][]) => {
      this.setStage(i);
      const per = ms / (lines.length + 1);
      for (const [lv, tag, msg] of lines) {
        await sleep(per * rand(0.7, 1.3));
        if (!alive()) return false;
        this.log(lv, tag, msg);
        this.emit({});
      }
      await sleep(per);
      return alive();
    };

    // --- 1. Configuration
    if (
      !(await stage(0, 450, [
        ["info", "APP", `Validation : domaine ${p.domain.trim()}, clé publique (64 hex) OK, ${enabled.length} résolveur(s) actif(s)`],
      ]))
    )
      return;

    // --- 2. Résolveur + MTU
    const first = enabled[0];
    const mtuLines: [LogLine["level"], string, string][] = [
      ["info", "DNSTT", `Transport ${TRANSPORTS[first.transport].label} → ${first.address.trim()}`],
    ];
    let effMtu = p.mtu;
    if (p.autoMtu) {
      const h = hash(first.id + first.address);
      effMtu = h > 0.55 ? Math.min(p.mtu, 1232) : h > 0.2 ? Math.min(p.mtu, 900) : Math.min(p.mtu, 512);
      mtuLines.push(["debug", "DNSTT", "Sonde MTU : 512 ✓ · 900 " + (effMtu >= 900 ? "✓" : "✗") + " · 1232 " + (effMtu >= 1232 ? "✓" : "✗")]);
    }
    mtuLines.push(["info", "DNSTT", `effective MTU ${effMtu}`]);
    if (!(await stage(1, 950, mtuLines))) return;

    // --- 3. Noise
    if (
      !(await stage(2, 650, [
        ["info", "NOISE", "Handshake Noise_NK_25519_ChaChaPoly_BLAKE2s — le serveur est authentifié par sa clé publique"],
      ]))
    )
      return;

    // --- 4. KCP + smux
    const sid = hex(8);
    if (
      !(await stage(3, 600, [
        ["info", "DNSTT", `begin session ${sid}`],
        ["debug", "KCP", `Mode turbo (nodelay), fenêtre 64 segments, MTU KCP adapté à la charge DNS${p.sessions > 1 ? `, ${p.sessions} sessions parallèles` : ""}`],
      ]))
    )
      return;

    // --- 5. SSH
    if (
      !(await stage(4, 1100, [
        ["info", "SSH", `Connexion à 127.0.0.1:${p.localPort} via le tunnel (HostKeyAlias=${p.sshHost.trim()})`],
        ["debug", "SSH", `Bannière reçue · kex en cours${p.cipher !== "auto" ? ` · chiffrement ${p.cipher}` : ""}${p.compression ? " · compression activée" : ""}`],
        ["info", "SSH", `Authentification ${p.authType === "key" ? "par clé" : "par mot de passe"} pour ${p.sshUser.trim()}`],
        ["ok", "SSH", "Authentifié — canal de transport ouvert"],
      ]))
    )
      return;

    // --- 6. Redirection
    const fwd: [LogLine["level"], string, string][] = [
      ["ok", "SSH", `Redirection dynamique : SOCKS5 sur ${p.socksListen}:${p.socksPort} (ssh -D)`],
    ];
    if (p.mode === "vpn") {
      fwd.push(["info", "TUN", `Interface TUN (MTU ${p.tunMtu}) → SOCKS5${p.remoteDns ? " · DNS résolu côté serveur via le tunnel" : ""}`]);
      if (p.excludeResolvers) fwd.push(["debug", "TUN", "Résolveurs exclus du VPN (anti-boucle)"]);
    }
    if (!(await stage(5, 600, fwd))) return;

    // --- Connecté
    const rstates = new Map<string, RState>();
    enabled.forEach((r) => {
      const [a, b] = BASE_RTT[r.transport];
      const h = hash(r.id + r.address);
      const base = a + (b - a) * h;
      rstates.set(r.id, { base, quality: 0.75 + 0.25 * hash(r.address + "q"), degraded: 0, rtt: base, loss: BASE_LOSS[r.transport], queries: 0, history: [] });
    });
    this.rs = rstates;
    this.activeId = [...enabled].sort((a, b) => rstates.get(a.id)!.base - rstates.get(b.id)!.base)[0].id;
    this.activity = 0.25;
    this.target = 0.45;
    this.nextShift = 8;
    this.tickN = 0;
    this.lastRtt = rstates.get(this.activeId)!.base;
    this.jitterEma = 8;
    this.degradedTicks = 0;
    this.log("ok", "APP", `Tunnel établi — résolveur actif : ${enabled.find((r) => r.id === this.activeId)!.address.trim()}`);
    this.snap = {
      ...this.snap,
      phase: "connected",
      stages: STAGES.map(() => "done"),
      stageIndex: STAGES.length - 1,
      startedAt: Date.now(),
      effectiveMtu: effMtu,
      sessionId: sid,
      activeResolverId: this.activeId,
    };
    this.emit({});
    this.timer = setInterval(() => this.tick(), tickMs);
  }

  private tick() {
    const p = this.profile;
    if (!p || this.snap.phase !== "connected") return;
    const dt = this.snap.tickMs / 1000;
    this.tickN++;
    const enabled = p.resolvers.filter((r) => r.enabled);

    // --- activité (trafic utilisateur simulé)
    this.nextShift -= dt;
    if (this.nextShift <= 0) {
      this.target = [0.04, 0.2, 0.45, 0.7, 0.95][Math.floor(Math.random() * 5)];
      this.nextShift = rand(8, 24);
    }
    this.activity = clamp(this.activity + (this.target - this.activity) * 0.18 + gauss() * 0.04, 0.02, 1);
    const act = this.activity;

    // --- état des résolveurs
    let eventLogged = false;
    for (const r of enabled) {
      const st = this.rs.get(r.id);
      if (!st) continue;
      if (st.degraded > 0) st.degraded--;
      else if (Math.random() < 0.0035) {
        st.degraded = Math.round(rand(6, 14));
        if (r.id === this.activeId) {
          this.log("warn", "DNSTT", `Délais de réponse en hausse sur ${r.address.trim()} (timeouts consécutifs)`);
          eventLogged = true;
        }
      }
      st.quality = clamp(st.quality + gauss() * 0.01, 0.6, 1);
    }

    // --- sélection du résolveur selon la stratégie
    const stOf = (id: string) => this.rs.get(id)!;
    const activeSt = this.activeId ? stOf(this.activeId) : undefined;
    if (p.strategy === "failover" && activeSt && activeSt.degraded > 0) {
      this.degradedTicks++;
      if (this.degradedTicks >= Math.max(2, Math.round(p.failThreshold / 2)) && enabled.length > 1) {
        const next = enabled.filter((r) => r.id !== this.activeId && stOf(r.id).degraded === 0).sort((a, b) => stOf(a.id).base - stOf(b.id).base)[0];
        if (next) {
          const from = enabled.find((r) => r.id === this.activeId)!;
          this.log("warn", "DNSTT", `${p.failThreshold} échecs sur ${from.address.trim()} → bascule vers ${next.address.trim()}`);
          this.activeId = next.id;
          this.degradedTicks = 0;
          eventLogged = true;
        }
      }
    } else this.degradedTicks = 0;

    if (p.strategy === "fastest" && enabled.length > 1 && this.tickN % Math.max(2, Math.round(p.healthInterval / dt)) === 0) {
      const best = [...enabled].sort((a, b) => stOf(a.id).rtt - stOf(b.id).rtt)[0];
      if (best.id !== this.activeId && stOf(best.id).rtt < stOf(this.activeId!).rtt * 0.8) {
        this.log("info", "DNSTT", `Résolveur le plus rapide : ${best.address.trim()} (${Math.round(stOf(best.id).rtt)} ms)`);
        this.activeId = best.id;
      }
    }
    if (p.strategy === "roundrobin") this.rrIndex = (this.rrIndex + 1) % Math.max(1, enabled.length);

    const share = (id: string) =>
      p.strategy === "roundrobin" ? (enabled.some((r) => r.id === id) ? 1 / enabled.length : 0) : id === this.activeId ? 1 : 0;

    // --- RTT par résolveur
    for (const r of enabled) {
      const st = stOf(r.id);
      const sh = share(r.id);
      const target = st.base * (1 + 0.7 * act * act * sh) * (st.degraded > 0 ? rand(2, 3.2) : 1) * (1.25 - st.quality * 0.25);
      st.rtt = clamp(st.rtt * 0.45 + target * 0.55 + gauss() * st.base * 0.05, 35, 4000);
      st.loss = clamp(BASE_LOSS[r.transport] * (1.4 - st.quality) + (st.degraded > 0 ? rand(10, 28) : 0) + Math.random() * 0.4, 0, 60);
      st.history.push(st.rtt);
      if (st.history.length > 40) st.history.shift();
    }

    // --- agrégat
    let rtt = 0;
    let loss = 0;
    for (const r of enabled) {
      const sh = share(r.id);
      rtt += stOf(r.id).rtt * sh;
      loss += stOf(r.id).loss * sh;
    }
    if (Math.random() < 0.025) rtt *= rand(1.6, 2.6); // pic isolé
    rtt = this.lastRtt * 0.35 + rtt * 0.65;
    const jit = Math.abs(rtt - this.lastRtt);
    this.jitterEma = this.jitterEma * 0.8 + jit * 0.2;
    this.lastRtt = rtt;

    const cap = capacity(p.domain, this.snap.effectiveMtu || p.mtu);
    const payDown = Math.max(120, cap.down);
    const payUp = Math.max(40, cap.up);
    const par = Math.pow(p.sessions, 0.82);
    const rrBoost = p.strategy === "roundrobin" ? 1 + 0.38 * (Math.min(3, enabled.length) - 1) : 1;
    const inflightCap = 8 * par * rrBoost;
    const qpsCap = inflightCap / Math.max(0.05, rtt / 1000);
    const comp = p.compression ? 1.12 : 1;
    const downCap = qpsCap * payDown * (1 - loss / 100) * comp;
    const upCap = qpsCap * payUp * (1 - loss / 100) * 0.9;

    const down = Math.max(0, downCap * act * rand(0.8, 1.12));
    const up = Math.min(upCap, down * rand(0.05, 0.14) + act * rand(400, 2600));
    const pollQps = 3 + 5 * (1 - act) + 2 * p.sessions;
    const qps = down / payDown + up / payUp + pollQps;
    const retrans = (qps * loss) / 100 * rand(0.7, 1.2);
    const inflight = Math.max(1, Math.round((qps * rtt) / 1000));
    const rto = Math.max(200, rtt * 1.5 + this.jitterEma * 2.5);

    const s = this.snap;
    const sample: Sample = { t: Date.now(), down, up, rtt, jitter: this.jitterEma, loss, qps, retrans, inflight, rto };
    const max = 4000;
    const samples = s.samples.length >= max ? [...s.samples.slice(-(max - 1)), sample] : [...s.samples, sample];

    const nQ = qps * dt;
    const tot: Totals = {
      down: s.totals.down + down * dt,
      up: s.totals.up + up * dt,
      queries: s.totals.queries + nQ,
      responses: s.totals.responses + (nQ * (100 - loss)) / 100,
      timeouts: s.totals.timeouts + (nQ * loss) / 100,
      retrans: s.totals.retrans + retrans * dt,
      truncated: s.totals.truncated + (this.snap.effectiveMtu > 1232 ? nQ * 0.03 : nQ * 0.0008 * Math.random()),
      servfail: s.totals.servfail + (Math.random() < 0.02 ? 1 : 0) + (enabled.some((r) => stOf(r.id).degraded > 0) ? Math.random() * 1.2 : 0),
      formerr: s.totals.formerr + (this.snap.effectiveMtu > 1232 ? Math.random() * 0.4 : 0),
      polls: s.totals.polls + pollQps * dt,
    };

    const buckets = [...s.rttBuckets];
    buckets[RTT_BUCKETS.findIndex((b) => rtt < b.max)]++;

    const resolvers: ResolverStat[] = enabled.map((r) => {
      const st = stOf(r.id);
      st.queries += qps * dt * share(r.id);
      return {
        id: r.id,
        label: r.label,
        transport: r.transport,
        address: r.address.trim(),
        rtt: st.rtt,
        loss: st.loss,
        queries: st.queries,
        share: share(r.id),
        status: st.degraded > 0 ? "degraded" : share(r.id) > 0 ? "active" : "standby",
        history: [...st.history],
      };
    });

    // flux smux
    const wantStreams = Math.round(act * 9 + (Math.random() < 0.3 ? 1 : 0));
    let streams = s.streams;
    if (wantStreams > streams) {
      streams++;
      if (!eventLogged && Math.random() < 0.5) this.log("debug", "DNSTT", `begin stream ${hex(8)}:${streams}`);
    } else if (wantStreams < streams) {
      streams--;
      if (!eventLogged && Math.random() < 0.5) this.log("debug", "DNSTT", `end stream ${hex(8)}:${streams + 1}`);
    }
    if (this.tickN % Math.max(3, Math.round(p.healthInterval / dt)) === 0) {
      const a = enabled.find((r) => r.id === this.activeId);
      if (a) this.log("debug", "SANTÉ", `Sonde ${a.address.trim()} : ${Math.round(stOf(a.id).rtt)} ms, perte ${stOf(a.id).loss.toFixed(1)} %`);
    }
    if (this.tickN % Math.max(4, Math.round(p.keepAlive / dt)) === 0) this.log("debug", "SSH", "keep-alive envoyé / acquitté");

    this.snap = {
      ...this.snap,
      samples,
      totals: tot,
      resolvers,
      activeResolverId: this.activeId,
      streams,
      kcp: { rtt, rto, inflight, retransPct: tot.queries > 0 ? (tot.retrans / tot.queries) * 100 : 0 },
      peak: { down: Math.max(s.peak.down, down), up: Math.max(s.peak.up, up) },
      rttBuckets: buckets,
      transport: enabled.find((r) => r.id === this.activeId)?.transport ?? s.transport,
    };
    this.emit({});
  }
}
