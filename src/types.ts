export type Transport = "udp" | "dot" | "doh";
export type Strategy = "failover" | "roundrobin" | "fastest";

export interface Resolver {
  id: string;
  label: string;
  transport: Transport;
  address: string;
  enabled: boolean;
}

export interface Profile {
  id: string;
  name: string;
  note: string;

  /* ---- DNSTT ---- */
  domain: string; // zone NS déléguée au dnstt-server (DOMAIN)
  pubkey: string; // clé publique Noise (64 hex)
  mtu: number; // taille max de la charge UDP des réponses (-mtu côté serveur)
  autoMtu: boolean;
  utls: string; // empreinte TLS (DoH / DoT)
  resolvers: Resolver[];
  strategy: Strategy;
  localPort: number; // LOCALADDR de dnstt-client
  sessions: number; // sessions dnstt parallèles

  /* ---- SSH ---- */
  sshHost: string;
  sshPort: number;
  sshUser: string;
  authType: "password" | "key";
  sshPassword: string;
  sshKey: string;
  cipher: string;
  compression: boolean;
  tcpNoDelay: boolean;
  keepAlive: number;
  keepAliveMax: number;
  connectTimeout: number;

  /* ---- Réseau local ---- */
  mode: "vpn" | "proxy";
  socksListen: string;
  socksPort: number;
  remoteDns: boolean;
  dnsServer: string;
  tunMtu: number;
  excludeResolvers: boolean;

  /* ---- Stabilité ---- */
  autoReconnect: boolean;
  retryDelay: number;
  maxRetries: number;
  backoff: boolean;
  networkChange: boolean;
  healthInterval: number;
  failThreshold: number;
}

export interface WidgetPref {
  id: string;
  visible: boolean;
  span: 1 | 2;
}

export interface Settings {
  theme: "nuit" | "amoled" | "clair";
  accent: string;
  accent2: string;
  radius: number;
  density: "compact" | "normal" | "aere";
  background: "aurora" | "grille" | "uni";
  glass: boolean;
  glow: boolean;
  animations: boolean;
  fontScale: number;
  chartStyle: "area" | "line" | "bars";
  chartSmooth: boolean;
  windowSec: number;
  refreshMs: number;
  speedUnit: "auto" | "bytes" | "bits";
  sidebarLabels: boolean;
  widgets: WidgetPref[];
}
