import type { Profile, Resolver, Transport } from "../types";
import { uid } from "./format";

export const TRANSPORTS: Record<
  Transport,
  { label: string; flag: string; hint: string; placeholder: string; secure: boolean; port: number }
> = {
  doh: {
    label: "DoH",
    flag: "-doh",
    hint: "DNS over HTTPS — URL complète du résolveur",
    placeholder: "https://<résolveur>/dns-query",
    secure: true,
    port: 443,
  },
  dot: {
    label: "DoT",
    flag: "-dot",
    hint: "DNS over TLS — hôte:port (853 en général)",
    placeholder: "<hôte>:853",
    secure: true,
    port: 853,
  },
  udp: {
    label: "UDP",
    flag: "-udp",
    hint: "DNS classique — IP:port (53 en général), non chiffré",
    placeholder: "<IP>:53",
    secure: false,
    port: 53,
  },
};

export const CIPHERS = [
  { v: "auto", l: "Automatique (négocié)" },
  { v: "chacha20-poly1305@openssh.com", l: "ChaCha20-Poly1305 — rapide sans AES matériel" },
  { v: "aes128-gcm@openssh.com", l: "AES-128-GCM — rapide avec AES matériel" },
  { v: "aes256-gcm@openssh.com", l: "AES-256-GCM" },
  { v: "aes128-ctr", l: "AES-128-CTR — compatibilité" },
];

export const UTLS_PRESETS = [
  { v: "", l: "Par défaut du client (distribution pondérée)" },
  { v: "Firefox", l: "Firefox" },
  { v: "Chrome", l: "Chrome" },
  { v: "iOS", l: "iOS" },
  { v: "none", l: "Désactivé (TLS Go standard)" },
];

export function newResolver(transport: Transport = "udp"): Resolver {
  return { id: uid("rs"), label: "", transport, address: "", enabled: true };
}

/** Profil vierge : aucune valeur de serveur n'est préremplie, seuls les réglages techniques ont des valeurs par défaut. */
export function defaultProfile(name = "Nouveau profil"): Profile {
  return {
    id: uid("pf"),
    name,
    note: "",
    domain: "",
    pubkey: "",
    mtu: 1232,
    autoMtu: false,
    utls: "",
    resolvers: [],
    strategy: "failover",
    localPort: 7000,
    sessions: 1,

    sshHost: "",
    sshPort: 22,
    sshUser: "",
    authType: "password",
    sshPassword: "",
    sshKey: "",
    cipher: "auto",
    compression: false,
    tcpNoDelay: true,
    keepAlive: 15,
    keepAliveMax: 4,
    connectTimeout: 20,

    mode: "vpn",
    socksListen: "127.0.0.1",
    socksPort: 1080,
    remoteDns: true,
    dnsServer: "",
    tunMtu: 1500,
    excludeResolvers: true,

    autoReconnect: true,
    retryDelay: 3,
    maxRetries: 0,
    backoff: true,
    networkChange: true,
    healthInterval: 10,
    failThreshold: 4,
  };
}

export type PresetId = "latency" | "speed" | "stable";

export const PRESETS: {
  id: PresetId;
  label: string;
  desc: string;
  patch: Partial<Profile>;
}[] = [
  {
    id: "latency",
    label: "Latence minimale",
    desc: "ChaCha20, TCP_NODELAY, keep-alive court, résolveur le plus rapide.",
    patch: {
      mtu: 1232,
      cipher: "chacha20-poly1305@openssh.com",
      compression: false,
      tcpNoDelay: true,
      keepAlive: 10,
      keepAliveMax: 4,
      sessions: 1,
      strategy: "fastest",
      healthInterval: 5,
      failThreshold: 3,
      remoteDns: true,
    },
  },
  {
    id: "speed",
    label: "Débit maximal",
    desc: "MTU 1232, sessions parallèles, compression SSH, répartition de charge.",
    patch: {
      mtu: 1232,
      cipher: "aes128-gcm@openssh.com",
      compression: true,
      tcpNoDelay: true,
      keepAlive: 20,
      keepAliveMax: 5,
      sessions: 2,
      strategy: "roundrobin",
      healthInterval: 10,
      failThreshold: 5,
    },
  },
  {
    id: "stable",
    label: "Stabilité maximale",
    desc: "MTU réduit, sonde auto, keep-alive serré, bascule rapide, reconnexion infinie.",
    patch: {
      mtu: 900,
      autoMtu: true,
      cipher: "auto",
      compression: false,
      tcpNoDelay: true,
      keepAlive: 8,
      keepAliveMax: 6,
      sessions: 1,
      strategy: "failover",
      healthInterval: 5,
      failThreshold: 3,
      autoReconnect: true,
      maxRetries: 0,
      backoff: true,
      networkChange: true,
    },
  },
];

/* ------------------------------ validation ------------------------------ */

export const isHex64 = (s: string) => /^[0-9a-fA-F]{64}$/.test(s.trim());

export function isValidDomain(d: string): boolean {
  const s = d.trim();
  if (s.length < 3 || s.length > 200) return false;
  if (!s.includes(".")) return false;
  return s.split(".").every((l) => /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(l));
}

export function isValidResolverAddress(t: Transport, a: string): boolean {
  const s = a.trim();
  if (!s) return false;
  if (t === "doh") {
    try {
      const u = new URL(s);
      return u.protocol === "https:" && !!u.hostname;
    } catch {
      return false;
    }
  }
  // hôte:port ou [ipv6]:port
  const m = /^(\[[0-9a-fA-F:]+\]|[A-Za-z0-9.-]+):(\d{1,5})$/.exec(s);
  if (!m) return false;
  const port = Number(m[2]);
  return port >= 1 && port <= 65535;
}

export type Tab = "dnstt" | "resolvers" | "ssh" | "perf" | "local";

export interface Issue {
  level: "error" | "warn";
  tab: Tab;
  message: string;
}

export function validateProfile(p: Profile): Issue[] {
  const out: Issue[] = [];
  if (!p.domain.trim()) out.push({ level: "error", tab: "dnstt", message: "Domaine du tunnel (NS) manquant" });
  else if (!isValidDomain(p.domain)) out.push({ level: "error", tab: "dnstt", message: "Domaine du tunnel invalide" });
  if (!p.pubkey.trim()) out.push({ level: "error", tab: "dnstt", message: "Clé publique du serveur manquante" });
  else if (!isHex64(p.pubkey)) out.push({ level: "error", tab: "dnstt", message: "La clé publique doit faire 64 caractères hexadécimaux" });

  const active = p.resolvers.filter((r) => r.enabled);
  if (p.resolvers.length === 0) out.push({ level: "error", tab: "resolvers", message: "Aucun résolveur : ajoutez-en au moins un" });
  else if (active.length === 0) out.push({ level: "error", tab: "resolvers", message: "Tous les résolveurs sont désactivés" });
  p.resolvers.forEach((r, i) => {
    if (!isValidResolverAddress(r.transport, r.address))
      out.push({ level: "error", tab: "resolvers", message: `Résolveur ${i + 1} : adresse ${TRANSPORTS[r.transport].label} invalide` });
  });
  if (active.length === 1 && p.strategy !== "failover")
    out.push({ level: "warn", tab: "resolvers", message: "Un seul résolveur actif : aucune bascule automatique possible" });
  if (active.length > 0 && active.every((r) => r.transport === "udp"))
    out.push({ level: "warn", tab: "resolvers", message: "UDP n'est pas chiffré : préférez DoH ou DoT si votre réseau l'autorise" });

  if (!p.sshHost.trim()) out.push({ level: "error", tab: "ssh", message: "Hôte SSH manquant" });
  if (!p.sshUser.trim()) out.push({ level: "error", tab: "ssh", message: "Nom d'utilisateur SSH manquant" });
  if (p.authType === "password" && !p.sshPassword) out.push({ level: "error", tab: "ssh", message: "Mot de passe SSH manquant" });
  if (p.authType === "key" && !p.sshKey.trim()) out.push({ level: "error", tab: "ssh", message: "Clé privée SSH manquante" });
  if (p.sessions > 1)
    out.push({ level: "warn", tab: "perf", message: "Sessions parallèles > 1 : chaque session ouvre une connexion SSH (compte mono-appareil à éviter)" });
  if (p.localPort === p.socksPort)
    out.push({ level: "error", tab: "local", message: "Le port dnstt local et le port SOCKS5 doivent être différents" });
  return out;
}

/* ------------------------------ commandes ------------------------------ */

export function resolverFlag(r: Resolver): string {
  return `${TRANSPORTS[r.transport].flag} ${r.address.trim() || TRANSPORTS[r.transport].placeholder}`;
}

export function buildCommands(p: Profile) {
  const r = p.resolvers.find((x) => x.enabled) ?? p.resolvers[0];
  const parts = ["dnstt-client"];
  parts.push(r ? resolverFlag(r) : "-udp <IP>:53");
  parts.push("-pubkey-file server.pub");
  if (r && r.transport !== "udp" && p.utls.trim()) parts.push(`-utls ${p.utls.trim()}`);
  parts.push(p.domain.trim() || "<domaine-ns>");
  parts.push(`127.0.0.1:${p.localPort}`);

  const ssh = ["ssh", "-N", `-D ${p.socksListen}:${p.socksPort}`];
  ssh.push(`-o HostKeyAlias=${p.sshHost.trim() || "<hôte-ssh>"}`);
  if (p.cipher !== "auto") ssh.push(`-c ${p.cipher}`);
  if (p.compression) ssh.push("-C");
  ssh.push(`-o ServerAliveInterval=${p.keepAlive}`, `-o ServerAliveCountMax=${p.keepAliveMax}`);
  ssh.push(`-o ConnectTimeout=${p.connectTimeout}`);
  if (p.tcpNoDelay) ssh.push("-o TCPKeepAlive=yes");
  if (p.authType === "key") ssh.push("-i <clé-privée>");
  ssh.push(`-p ${p.localPort}`, `${p.sshUser.trim() || "<utilisateur>"}@127.0.0.1`);

  const server = `dnstt-server -udp :5300 -mtu ${p.mtu} -privkey-file server.key ${p.domain.trim() || "<domaine-ns>"} 127.0.0.1:${p.sshPort}`;
  return { dnstt: parts.join(" "), ssh: ssh.join(" "), server };
}

/* ------------------------- capacité d'un paquet DNS ------------------------- */

/**
 * Estimation de la charge utile par requête / réponse.
 * - Montée : le QNAME (255 octets max, labels de 63) contient la charge encodée en base32
 *   en plus du domaine du tunnel → un domaine court laisse plus de place.
 * - Descente : limitée par le MTU UDP annoncé (EDNS0), moins en-têtes DNS, question et OPT.
 * Valeurs indicatives (KCP 24 o, smux 8 o, Noise 16 o, ClientID 8 o).
 */
export function capacity(domain: string, mtu: number) {
  const d = domain.trim().replace(/\.$/, "");
  const domainWire = d ? d.length + 2 : 15;
  const avail = Math.max(0, 255 - domainWire);
  const chars = Math.floor((avail * 63) / 64);
  const rawUp = Math.floor((chars * 5) / 8);
  const overheadUp = 8 + 2 + 24 + 8 + 16;
  const up = Math.max(0, rawUp - overheadUp);

  const question = domainWire + 25 + 4;
  const rawDown = Math.max(0, mtu - 12 - question - 23 - Math.ceil(mtu / 255));
  const down = Math.max(0, rawDown - (24 + 8 + 16));
  return { domainWire, rawUp, up, rawDown, down, maxLabelChars: chars };
}

/* --------------------------- sonde DoH (navigateur) --------------------------- */

function encodeName(name: string): number[] {
  const out: number[] = [];
  for (const label of name.replace(/\.$/, "").split(".")) {
    out.push(label.length);
    for (const ch of label) out.push(ch.charCodeAt(0) & 0x7f);
  }
  out.push(0);
  return out;
}

export interface ProbeResult {
  ok: boolean;
  ms?: number;
  rcode?: number;
  answers?: number;
  message: string;
}

/** Envoie une requête NS pour le domaine du tunnel à un résolveur DoH (seul transport testable depuis un navigateur). */
export async function probeDoh(url: string, domain: string, signal?: AbortSignal): Promise<ProbeResult> {
  const id = Math.floor(Math.random() * 0xffff);
  const header = [id >> 8, id & 255, 0x01, 0x00, 0, 1, 0, 0, 0, 0, 0, 0];
  const q = [...header, ...encodeName(domain), 0, 2, 0, 1]; // NS IN
  const body = new Uint8Array(q);
  const t0 = performance.now();
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/dns-message", accept: "application/dns-message" },
      body,
      signal,
      cache: "no-store",
    });
    const ms = performance.now() - t0;
    if (!res.ok) return { ok: false, ms, message: `HTTP ${res.status}` };
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length < 12) return { ok: false, ms, message: "Réponse DNS invalide" };
    const rcode = buf[3] & 0x0f;
    const answers = (buf[6] << 8) | buf[7];
    const names = ["NOERROR", "FORMERR", "SERVFAIL", "NXDOMAIN", "NOTIMP", "REFUSED"];
    return {
      ok: rcode === 0,
      ms,
      rcode,
      answers,
      message: `${names[rcode] ?? "RCODE " + rcode} · ${answers} enregistrement(s) NS`,
    };
  } catch (e) {
    if ((e as Error).name === "AbortError") return { ok: false, message: "Annulé" };
    return { ok: false, message: "Inaccessible depuis le navigateur (CORS ou réseau) — le moteur natif le testera" };
  }
}
