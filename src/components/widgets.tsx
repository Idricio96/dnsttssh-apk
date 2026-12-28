import { useMemo, type ComponentType, type ReactNode } from "react";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Binary,
  Globe,
  Layers,
  Lock,
  Network,
  Plus,
  Radar,
  Server,
  Smartphone,
  Terminal,
  Timer,
  type LucideIcon,
} from "lucide-react";
import { useStore, WIDGET_META } from "../store";
import { Donut, Gauge, Histogram, Legend, LiveChart } from "./charts";
import { Badge, Card } from "./ui";
import { LogRow } from "./LogView";
import { RTT_BUCKETS, type Sample } from "../lib/engine";
import { fmtBytes, fmtMs, fmtNum, fmtPct, fmtRate, fmtDuration } from "../lib/format";
import { TRANSPORTS } from "../lib/dnstt";
import { cn } from "../utils/cn";

export const C = {
  down: "var(--accent)",
  up: "var(--accent2)",
  rtt: "var(--accent)",
  jitter: "var(--warn)",
  bad: "var(--bad)",
  ok: "var(--ok)",
  warn: "var(--warn)",
};

export function rttGrade(rtt: number): { label: string; tone: "ok" | "warn" | "bad"; color: string; score: number } {
  const score = Math.max(0, Math.min(1, 1 - rtt / 1500));
  if (rtt <= 0) return { label: "—", tone: "ok", color: "var(--muted)", score: 0 };
  if (rtt < 250) return { label: "Excellente", tone: "ok", color: C.ok, score };
  if (rtt < 450) return { label: "Bonne", tone: "ok", color: C.ok, score };
  if (rtt < 800) return { label: "Moyenne", tone: "warn", color: C.warn, score };
  return { label: "Faible", tone: "bad", color: C.bad, score };
}

function useLive() {
  const st = useStore();
  const { snap, settings } = st;
  const last: Sample | undefined = snap.samples[snap.samples.length - 1];
  const running = snap.phase === "connected";
  const chartProps = {
    windowSec: settings.windowSec,
    tickMs: snap.tickMs,
    kind: settings.chartStyle,
    smooth: settings.chartSmooth,
    animate: settings.animations,
    running,
  } as const;
  return { ...st, last, running, chartProps, rate: (v: number) => fmtRate(v, settings.speedUnit) };
}

const Mini = ({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) => (
  <div className="min-w-0">
    <div className="label truncate">{label}</div>
    <div className={cn("tabular mt-0.5 truncate text-sm font-bold", tone)}>{value}</div>
  </div>
);

/* ------------------------------- Débit ------------------------------- */
function ThroughputWidget() {
  const { snap, last, rate, chartProps } = useLive();
  const up = snap.startedAt && snap.phase === "connected" ? Date.now() - snap.startedAt : 0;
  const avg = up > 2000 ? snap.totals.down / (up / 1000) : 0;
  return (
    <Card
      title="Débit en direct"
      icon={<Activity size={16} />}
      sub="Octets utiles transportés par le tunnel"
      action={<Legend items={[{ label: "Descente", color: C.down }, { label: "Montée", color: C.up }]} />}
    >
      <LiveChart
        {...chartProps}
        data={snap.samples}
        series={[
          { key: "down", label: "Descente", color: C.down },
          { key: "up", label: "Montée", color: C.up },
        ]}
        format={(v) => rate(v)}
        minMax={8 * 1024}
      />
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Mini label="↓ Instantané" value={rate(last?.down ?? 0)} tone="text-accent" />
        <Mini label="↑ Instantané" value={rate(last?.up ?? 0)} tone="text-accent2" />
        <Mini label="↓ Moyenne" value={rate(avg)} />
        <Mini label="Pic ↓" value={rate(snap.peak.down)} />
        <Mini label="Pic ↑" value={rate(snap.peak.up)} />
      </div>
    </Card>
  );
}

/* ------------------------------ Latence ------------------------------ */
function LatencyWidget() {
  const { snap, last, chartProps } = useLive();
  const win = snap.samples.slice(-Math.ceil((chartProps.windowSec * 1000) / snap.tickMs));
  const stats = useMemo(() => {
    if (!win.length) return { min: 0, avg: 0, max: 0, p95: 0 };
    const r = win.map((s) => s.rtt).sort((a, b) => a - b);
    return { min: r[0], avg: r.reduce((a, b) => a + b, 0) / r.length, max: r[r.length - 1], p95: r[Math.floor(r.length * 0.95)] };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap.samples.length, snap.samples[snap.samples.length - 1]]);
  return (
    <Card
      title="Latence & gigue"
      icon={<Timer size={16} />}
      sub="Temps d'aller-retour requête DNS → réponse"
      action={<Legend items={[{ label: "RTT", color: C.rtt }, { label: "Gigue", color: C.jitter }]} />}
    >
      <LiveChart
        {...chartProps}
        data={snap.samples}
        series={[
          { key: "rtt", label: "RTT", color: C.rtt },
          { key: "jitter", label: "Gigue", color: C.jitter, fill: false },
        ]}
        format={fmtMs}
        minMax={300}
      />
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Mini label="Actuelle" value={fmtMs(last?.rtt ?? 0)} tone="text-accent" />
        <Mini label="Min" value={fmtMs(stats.min)} />
        <Mini label="Moyenne" value={fmtMs(stats.avg)} />
        <Mini label="Max" value={fmtMs(stats.max)} />
        <Mini label="P95" value={fmtMs(stats.p95)} />
      </div>
    </Card>
  );
}

/* ------------------------- Chemin de la connexion ------------------------- */
interface RNode {
  icon: LucideIcon;
  title: string;
  sub: string;
}

function RouteWidget() {
  const { snap, active, last, rate } = useLive();
  const on = snap.phase === "connected";
  const busy = snap.phase === "connecting" || snap.phase === "reconnecting";
  const ar = snap.resolvers.find((r) => r.id === snap.activeResolverId) ?? snap.resolvers[0];
  const firstEnabled = active.resolvers.find((r) => r.enabled);
  const tr = ar?.transport ?? firstEnabled?.transport;
  const addr = ar?.address ?? firstEnabled?.address ?? "—";
  const cipher = active.cipher === "auto" ? "chiffrement négocié" : active.cipher.split("@")[0];

  const nodes: RNode[] = [
    { icon: Smartphone, title: "Applications", sub: "Trafic TCP / DNS" },
    { icon: Network, title: active.mode === "vpn" ? "Interface TUN" : "Proxy local", sub: active.mode === "vpn" ? `MTU ${active.tunMtu} → SOCKS5` : `SOCKS5 :${active.socksPort}` },
    { icon: Terminal, title: "Client SSH", sub: `-D ${active.socksPort} · ${cipher}` },
    { icon: Binary, title: "dnstt-client", sub: `127.0.0.1:${active.localPort}` },
    { icon: Globe, title: tr ? `Résolveur ${TRANSPORTS[tr].label}` : "Résolveur", sub: addr.replace(/^https?:\/\//, "") },
    { icon: Server, title: "dnstt-server", sub: active.domain ? `NS ${active.domain}` : "NS —" },
    { icon: Lock, title: "sshd → Internet", sub: active.sshHost ? `${active.sshHost}:${active.sshPort}` : "—" },
  ];
  const labels = ["TCP", "SOCKS5", "SSH", "Noise+KCP", "DNS TXT", "TCP", ""];
  const speed = Math.max(0.35, 1.6 - Math.min(1, (last?.down ?? 0) / 90000) * 1.2);

  return (
    <Card
      title="Chemin de la connexion"
      icon={<Network size={16} />}
      sub="De l'appareil jusqu'à Internet, à travers le tunnel DNS"
      action={<Badge tone={on ? "ok" : busy ? "accent" : "muted"}>{on ? "Actif" : busy ? "Établissement…" : "Inactif"}</Badge>}
    >
      <div className="@container">
        <div className="flex flex-col items-stretch @3xl:flex-row @3xl:items-start">
          {nodes.map((n, i) => (
            <div key={i} className="flex flex-col items-center @3xl:flex-1 @3xl:flex-row @3xl:items-start" style={{ flexGrow: i === nodes.length - 1 ? 0 : 1 }}>
              <div className="flex w-full max-w-[9.5rem] flex-col items-center text-center @3xl:w-[6.2rem] @3xl:max-w-none @3xl:shrink-0">
                <div
                  className={cn(
                    "r-ctl grid h-12 w-12 place-items-center border transition-all duration-500",
                    on ? "border-accent/60 bg-accent/12 text-accent" : busy ? "border-accent/30 bg-surface2 text-accent" : "border-line bg-surface2 text-muted"
                  )}
                  style={on ? { boxShadow: "0 0 24px -8px var(--accent)" } : undefined}
                >
                  <n.icon size={20} className={cn(busy && "blink")} />
                </div>
                <div className="mt-1.5 text-[0.75rem] font-semibold leading-tight">{n.title}</div>
                <div className="mono mt-0.5 w-full break-all text-[0.62rem] leading-tight text-muted">{n.sub}</div>
              </div>
              {i < nodes.length - 1 && (
                <>
                  <div className="relative my-1 flex h-9 w-6 justify-center @3xl:hidden">
                    <div
                      className={cn("h-full w-[3px] rounded-full", on ? "flow-y" : "bg-fg/10")}
                      style={{ ["--flow" as string]: i >= 2 && i <= 4 ? "var(--accent)" : "var(--accent2)", ["--flow-speed" as string]: `${speed}s` }}
                    />
                    {labels[i] && <span className="absolute left-8 top-1/2 -translate-y-1/2 whitespace-nowrap text-[0.6rem] text-muted">{labels[i]}</span>}
                  </div>
                  <div className="relative mx-1 mt-[1.35rem] hidden min-w-3 flex-1 flex-col items-center @3xl:flex">
                    <div
                      className={cn("h-[3px] w-full rounded-full", on ? "flow-x" : "bg-fg/10")}
                      style={{ ["--flow" as string]: i >= 2 && i <= 4 ? "var(--accent)" : "var(--accent2)", ["--flow-speed" as string]: `${speed}s` }}
                    />
                    {labels[i] && <span className="absolute -top-4 whitespace-nowrap text-[0.58rem] text-muted">{labels[i]}</span>}
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-line pt-3 text-xs">
          <span className="flex items-center gap-1.5"><ArrowDown size={14} className="text-accent" /><b className="tabular">{rate(last?.down ?? 0)}</b></span>
          <span className="flex items-center gap-1.5"><ArrowUp size={14} className="text-accent2" /><b className="tabular">{rate(last?.up ?? 0)}</b></span>
          <span className="text-muted">Requêtes DNS : <b className="tabular text-fg">{(last?.qps ?? 0).toFixed(1)}/s</b></span>
          <span className="text-muted">MTU effectif : <b className="tabular text-fg">{snap.effectiveMtu || "—"}</b></span>
          <span className="text-muted">Flux actifs : <b className="tabular text-fg">{snap.streams}</b></span>
        </div>
      </div>
    </Card>
  );
}

/* ---------------------------- Pile protocolaire ---------------------------- */
function StackWidget() {
  const { snap, active, last } = useLive();
  const on = snap.phase === "connected";
  const tr = snap.transport ?? active.resolvers.find((r) => r.enabled)?.transport;
  const rows: { name: string; desc: string; value: string; color: string }[] = [
    {
      name: "SSH",
      desc: `${active.cipher === "auto" ? "chiffrement négocié" : active.cipher.split("@")[0]}${active.compression ? " · compression" : ""}${active.tcpNoDelay ? " · NODELAY" : ""}`,
      value: on ? `${snap.streams} canaux` : "—",
      color: "var(--ok)",
    },
    { name: "smux", desc: "Multiplexage de flux sur une session", value: on ? `${snap.streams} flux` : "—", color: "var(--accent2)" },
    {
      name: "KCP",
      desc: "Fiabilité (ARQ) sur datagrammes DNS",
      value: on ? `RTO ${fmtMs(snap.kcp.rto)}` : "—",
      color: "var(--warn)",
    },
    { name: "Noise_NK", desc: "Curve25519 · ChaChaPoly · BLAKE2s", value: on ? "authentifié" : "—", color: "var(--accent2)" },
    { name: "DNS (TXT)", desc: `Charge encodée dans le QNAME · MTU ${snap.effectiveMtu || active.mtu}`, value: on ? `${(last?.qps ?? 0).toFixed(1)} req/s` : "—", color: "var(--accent)" },
    {
      name: tr ? TRANSPORTS[tr].label : "Transport",
      desc: tr ? (TRANSPORTS[tr].secure ? "Chiffré TLS vers le résolveur" : "UDP en clair vers le résolveur") : "Choisissez un résolveur",
      value: on ? fmtMs(last?.rtt ?? 0) : "—",
      color: "var(--accent)",
    },
  ];
  return (
    <Card title="Pile protocolaire" icon={<Layers size={16} />} sub="Ce qui s'empile dans le tunnel, de haut en bas">
      <div className="space-y-1.5">
        {rows.map((r, i) => (
          <div
            key={r.name}
            className="r-ctl relative flex items-center gap-3 overflow-hidden border border-line bg-surface2/60 py-2 pl-4 pr-3"
            style={{ marginLeft: i * 4, marginRight: i * 4 }}
          >
            <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: r.color, opacity: on ? 1 : 0.35 }} />
            {on && (
              <span
                className="pointer-events-none absolute inset-0 opacity-[0.07]"
                style={{ background: `linear-gradient(90deg, transparent, ${r.color}, transparent)`, backgroundSize: "200% 100%", animation: `shimmer ${3 + i * 0.4}s linear infinite` }}
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold leading-tight">{r.name}</div>
              <div className="truncate text-[0.68rem] text-muted">{r.desc}</div>
            </div>
            <div className="tabular shrink-0 text-xs font-semibold">{r.value}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}

/* ------------------------------ Résolveurs ------------------------------ */
function ResolversWidget() {
  const { snap, active, setPage, setTab } = useLive();
  const rows = snap.resolvers;
  const maxRtt = Math.max(300, ...rows.map((r) => r.rtt));
  return (
    <Card
      title="Résolveurs DNS"
      icon={<Radar size={16} />}
      sub={`Stratégie : ${{ failover: "bascule automatique", roundrobin: "répartition de charge", fastest: "le plus rapide" }[active.strategy]}`}
      action={
        <button className="btn btn-sm" onClick={() => { setTab("resolvers"); setPage("profiles"); }}>
          <Plus size={14} /> Gérer
        </button>
      }
    >
      {active.resolvers.length === 0 ? (
        <div className="r-ctl border border-dashed border-line p-5 text-center text-sm text-muted">
          Aucun résolveur configuré.
          <br />
          Ajoutez vos résolveurs UDP / DoT / DoH dans le profil.
        </div>
      ) : rows.length === 0 ? (
        <div className="space-y-2">
          {active.resolvers.map((r) => (
            <div key={r.id} className="r-ctl flex items-center gap-3 border border-line bg-surface2/50 px-3 py-2.5">
              <span className={cn("h-2.5 w-2.5 rounded-full", r.enabled ? "bg-muted" : "bg-fg/15")} />
              <Badge tone="muted">{TRANSPORTS[r.transport].label}</Badge>
              <span className="mono min-w-0 flex-1 truncate text-xs">{r.address || "—"}</span>
              <span className="text-xs text-muted">{r.enabled ? "en attente" : "désactivé"}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map((r) => {
            const tone = r.status === "degraded" ? "var(--bad)" : r.status === "active" ? "var(--ok)" : "var(--muted)";
            return (
              <div key={r.id} className="r-ctl border border-line bg-surface2/50 px-3 py-2.5 transition-colors" style={r.status === "active" ? { borderColor: "color-mix(in oklab, var(--accent) 45%, var(--line))" } : undefined}>
                <div className="flex items-center gap-2">
                  <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", r.status === "degraded" && "blink")} style={{ background: tone }} />
                  <Badge tone={r.status === "active" ? "accent" : "muted"}>{TRANSPORTS[r.transport].label}</Badge>
                  <span className="mono min-w-0 flex-1 truncate text-xs">{r.label || r.address.replace(/^https?:\/\//, "")}</span>
                  <span className="tabular text-xs font-bold">{fmtMs(r.rtt)}</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-fg/10">
                  <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(100, (r.rtt / maxRtt) * 100)}%`, background: tone }} />
                </div>
                <div className="mt-1.5 flex justify-between text-[0.68rem] text-muted">
                  <span>Perte {fmtPct(r.loss)}</span>
                  <span>Charge {Math.round(r.share * 100)} %</span>
                  <span>{fmtNum(r.queries)} req.</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

/* ---------------------------- Requêtes DNS ---------------------------- */
function DnsWidget() {
  const { snap, last, chartProps } = useLive();
  const t = snap.totals;
  const ok = Math.max(0, t.responses - t.truncated - t.servfail - t.formerr);
  const parts = [
    { label: "Réponses valides", value: ok, color: "var(--ok)" },
    { label: "Tronquées (TC)", value: t.truncated, color: "var(--warn)" },
    { label: "SERVFAIL", value: t.servfail, color: "var(--bad)" },
    { label: "FORMERR", value: t.formerr, color: "var(--accent2)" },
    { label: "Sans réponse", value: t.timeouts, color: "var(--muted)" },
  ];
  return (
    <Card title="Requêtes DNS" icon={<Globe size={16} />} sub="Trafic de requêtes TXT vers le domaine du tunnel">
      <LiveChart
        {...chartProps}
        data={snap.samples}
        series={[{ key: "qps", label: "Requêtes/s", color: "var(--accent2)" }]}
        format={(v) => `${v.toFixed(v < 10 ? 1 : 0)}/s`}
        height={130}
        minMax={10}
      />
      <div className="mt-3 flex items-center gap-4">
        <Donut parts={parts} size={104}>
          <div className="tabular text-sm font-bold leading-none">{fmtNum(t.queries)}</div>
          <div className="mt-0.5 text-[0.6rem] text-muted">requêtes</div>
        </Donut>
        <div className="grid min-w-0 flex-1 grid-cols-1 gap-x-3 gap-y-1 text-xs">
          {parts.map((p) => (
            <div key={p.label} className="flex items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.color }} />
              <span className="min-w-0 flex-1 truncate text-muted">{p.label}</span>
              <span className="tabular font-semibold">{fmtNum(p.value)}</span>
            </div>
          ))}
          <div className="mt-1 flex justify-between border-t border-line pt-1 text-muted">
            <span>Sondes (polls) {fmtNum(t.polls)}</span>
            <span>{(last?.qps ?? 0).toFixed(1)}/s</span>
          </div>
        </div>
      </div>
    </Card>
  );
}

/* --------------------------------- KCP --------------------------------- */
function KcpWidget() {
  const { snap, last, chartProps } = useLive();
  return (
    <Card title="Fiabilité KCP" icon={<Activity size={16} />} sub="Retransmissions et paquets en vol sur la session">
      <LiveChart
        {...chartProps}
        data={snap.samples}
        series={[
          { key: "retrans", label: "Retransmissions/s", color: "var(--warn)" },
          { key: "loss", label: "Perte %", color: "var(--bad)", fill: false },
        ]}
        format={(v) => v.toFixed(v < 10 ? 1 : 0)}
        height={130}
        minMax={3}
      />
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Mini label="Perte" value={fmtPct(last?.loss ?? 0)} tone={(last?.loss ?? 0) > 5 ? "text-bad" : (last?.loss ?? 0) > 2 ? "text-warn" : "text-ok"} />
        <Mini label="Retrans. total" value={fmtPct(snap.kcp.retransPct)} />
        <Mini label="RTO" value={fmtMs(snap.kcp.rto)} />
        <Mini label="En vol" value={`${snap.kcp.inflight} paq.`} />
      </div>
    </Card>
  );
}

/* ----------------------------- Qualité ----------------------------- */
function QualityWidget() {
  const { snap, last } = useLive();
  const rtt = last?.rtt ?? 0;
  const g = rttGrade(rtt);
  const idx = RTT_BUCKETS.findIndex((b) => rtt < b.max);
  return (
    <Card title="Qualité de la liaison" icon={<Timer size={16} />} sub="Note de latence et distribution des RTT">
      <Gauge value={snap.phase === "connected" ? g.score : 0} color={g.color}>
        <div className="tabular text-2xl font-extrabold leading-none">{rtt ? fmtMs(rtt) : "—"}</div>
        <div className="mt-1 text-xs font-semibold" style={{ color: g.color }}>{snap.phase === "connected" ? g.label : "Hors ligne"}</div>
      </Gauge>
      <div className="mt-4">
        <div className="label mb-1">Distribution des RTT (session)</div>
        <Histogram values={snap.rttBuckets} labels={RTT_BUCKETS.map((b) => b.label)} highlight={rtt ? idx : undefined} color="var(--accent)" height={64} />
      </div>
    </Card>
  );
}

/* ------------------------------ Journal ------------------------------ */
function LogsWidget() {
  const { snap, setPage } = useLive();
  const lines = snap.logs.slice(-9);
  return (
    <Card
      title="Journal en direct"
      icon={<Terminal size={16} />}
      sub="Événements du tunnel"
      action={
        <button className="btn btn-sm" onClick={() => setPage("diagnostics")}>
          Tout voir
        </button>
      }
    >
      <div className="mono scroll-thin max-h-[17rem] min-h-[10rem] overflow-y-auto text-[0.7rem]">
        {lines.length === 0 ? (
          <div className="py-8 text-center text-muted">Aucun événement pour l'instant.</div>
        ) : (
          lines.map((l) => <LogRow key={l.id} l={l} />)
        )}
      </div>
      <div className="mt-2 text-[0.68rem] text-muted">Durée de session : {snap.startedAt && snap.phase === "connected" ? fmtDuration(Date.now() - snap.startedAt) : "—"} · {fmtBytes(snap.totals.down + snap.totals.up)} échangés</div>
    </Card>
  );
}

export const WIDGETS: Record<string, ComponentType> = {
  throughput: ThroughputWidget,
  latency: LatencyWidget,
  route: RouteWidget,
  stack: StackWidget,
  resolvers: ResolversWidget,
  dns: DnsWidget,
  kcp: KcpWidget,
  quality: QualityWidget,
  logs: LogsWidget,
};

export { WIDGET_META };
