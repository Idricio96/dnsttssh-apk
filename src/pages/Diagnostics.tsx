import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, Download, Eraser, ScrollText, Search, Server } from "lucide-react";
import { useStore } from "../store";
import { Card, CopyButton, Segmented } from "../components/ui";
import { LiveChart } from "../components/charts";
import { LogRow } from "../components/LogView";
import type { LogLine, Sample } from "../lib/engine";
import { fmtBytes, fmtClock, fmtDuration, fmtMs, fmtNum, fmtPct, fmtRate } from "../lib/format";
import { TRANSPORTS } from "../lib/dnstt";
import { cn } from "../utils/cn";

type MetricKey = "rate" | "rtt" | "loss" | "qps" | "retrans" | "inflight";

const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="flex items-baseline justify-between gap-3 border-b border-line/60 py-1.5 last:border-0">
    <span className="text-xs text-muted">{k}</span>
    <span className="tabular mono min-w-0 truncate text-right text-[0.78rem] font-semibold">{v}</span>
  </div>
);

export default function Diagnostics() {
  const { snap, settings, active, clearLogs } = useStore();
  const [metric, setMetric] = useState<MetricKey>("rate");
  const [level, setLevel] = useState<"all" | "info" | "warn">("all");
  const [tags, setTags] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [follow, setFollow] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const t = snap.totals;
  const connected = snap.phase === "connected";
  const rate = (v: number) => fmtRate(v, settings.speedUnit);

  const allTags = useMemo(() => Array.from(new Set(snap.logs.map((l) => l.tag))), [snap.logs]);
  const rank: Record<LogLine["level"], number> = { debug: 0, info: 1, ok: 1, warn: 2, error: 3 };
  const lines = snap.logs.filter(
    (l) =>
      (level === "all" || rank[l.level] >= (level === "info" ? 1 : 2)) &&
      (tags.length === 0 || tags.includes(l.tag)) &&
      (!q || l.msg.toLowerCase().includes(q.toLowerCase()))
  );

  useEffect(() => {
    if (follow && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [lines.length, follow]);

  const chartProps = {
    windowSec: settings.windowSec,
    tickMs: snap.tickMs,
    kind: settings.chartStyle,
    smooth: settings.chartSmooth,
    animate: settings.animations,
    running: connected,
  } as const;

  const metrics: Record<MetricKey, { label: string; series: { key: keyof Sample & string; label: string; color: string; fill?: boolean }[]; format: (v: number) => string; min: number }> = {
    rate: { label: "Débit", series: [{ key: "down", label: "Descente", color: "var(--accent)" }, { key: "up", label: "Montée", color: "var(--accent2)" }], format: rate, min: 8192 },
    rtt: { label: "RTT", series: [{ key: "rtt", label: "RTT", color: "var(--accent)" }, { key: "rto", label: "RTO KCP", color: "var(--warn)", fill: false }], format: fmtMs, min: 300 },
    loss: { label: "Perte", series: [{ key: "loss", label: "Perte %", color: "var(--bad)" }], format: (v) => `${v.toFixed(1)} %`, min: 3 },
    qps: { label: "Requêtes/s", series: [{ key: "qps", label: "Requêtes DNS/s", color: "var(--accent2)" }], format: (v) => `${v.toFixed(v < 10 ? 1 : 0)}/s`, min: 10 },
    retrans: { label: "Retrans.", series: [{ key: "retrans", label: "Retransmissions/s", color: "var(--warn)" }], format: (v) => v.toFixed(v < 10 ? 1 : 0), min: 2 },
    inflight: { label: "En vol", series: [{ key: "inflight", label: "Paquets en vol", color: "var(--ok)" }], format: (v) => v.toFixed(0), min: 8 },
  };
  const m = metrics[metric];

  const ar = snap.resolvers.find((r) => r.id === snap.activeResolverId);
  const logText = snap.logs.map((l) => `${fmtClock(l.t)} [${l.tag}] ${l.msg}`).join("\n");

  return (
    <div className="page-enter space-y-[var(--gap)]">
      <Card
        title="Explorateur de métriques"
        icon={<Activity size={16} />}
        sub="Choisissez la grandeur à examiner en détail"
        action={undefined}
      >
        <div className="scroll-thin mb-3 overflow-x-auto">
          <Segmented<MetricKey>
            className="w-max min-w-full"
            value={metric}
            onChange={setMetric}
            options={(Object.keys(metrics) as MetricKey[]).map((k) => ({ v: k, l: metrics[k].label }))}
          />
        </div>
        <LiveChart {...chartProps} data={snap.samples} series={m.series} format={m.format} minMax={m.min} height={240} />
      </Card>

      <div className="grid gap-[var(--gap)] md:grid-cols-2 xl:grid-cols-3">
        <Card title="Session" icon={<Server size={16} />} sub={snap.profileName || active.name}>
          <Row k="État" v={{ idle: "Déconnecté", connecting: "Connexion", connected: "Connecté", reconnecting: "Reconnexion", disconnecting: "Arrêt", error: "Erreur" }[snap.phase]} />
          <Row k="ID de session" v={snap.sessionId || "—"} />
          <Row k="Début" v={snap.startedAt ? fmtClock(snap.startedAt) : "—"} />
          <Row k="Durée" v={snap.startedAt ? fmtDuration((connected ? Date.now() : snap.endedAt ?? Date.now()) - snap.startedAt) : "—"} />
          <Row k="Domaine (NS)" v={snap.domain || "—"} />
          <Row k="Transport" v={snap.transport ? TRANSPORTS[snap.transport].label : "—"} />
          <Row k="Résolveur actif" v={ar?.address.replace(/^https?:\/\//, "") ?? "—"} />
          <Row k="MTU effectif" v={snap.effectiveMtu ? `${snap.effectiveMtu} o` : "—"} />
          <Row k="Sessions parallèles" v={snap.sessions} />
          <Row k="Port dnstt local" v={`127.0.0.1:${snap.localPort}`} />
          <Row k="SOCKS5" v={`:${snap.socksPort}`} />
          <Row k="Reconnexions" v={snap.reconnects} />
        </Card>

        <Card title="Compteurs DNS" icon={<Activity size={16} />} sub="Cumul de la session">
          <Row k="Requêtes envoyées" v={fmtNum(t.queries)} />
          <Row k="Réponses reçues" v={fmtNum(t.responses)} />
          <Row k="Sans réponse (timeout)" v={fmtNum(t.timeouts)} />
          <Row k="Taux de perte" v={fmtPct(t.queries ? (t.timeouts / t.queries) * 100 : 0, 2)} />
          <Row k="Réponses tronquées (TC)" v={fmtNum(t.truncated)} />
          <Row k="SERVFAIL" v={fmtNum(t.servfail)} />
          <Row k="FORMERR" v={fmtNum(t.formerr)} />
          <Row k="Sondes (polls)" v={fmtNum(t.polls)} />
          <Row k="Données ↓" v={fmtBytes(t.down)} />
          <Row k="Données ↑" v={fmtBytes(t.up)} />
          <Row k="Efficacité (octets utiles / requête)" v={t.queries ? `${((t.down + t.up) / t.queries).toFixed(0)} o` : "—"} />
        </Card>

        <Card title="KCP · smux · SSH" icon={<Activity size={16} />} sub="Fiabilité et multiplexage">
          <Row k="RTT KCP" v={fmtMs(snap.kcp.rtt)} />
          <Row k="RTO" v={fmtMs(snap.kcp.rto)} />
          <Row k="Paquets en vol" v={snap.kcp.inflight} />
          <Row k="Retransmissions" v={fmtNum(t.retrans)} />
          <Row k="Taux de retransmission" v={fmtPct(snap.kcp.retransPct, 2)} />
          <Row k="Flux smux actifs" v={snap.streams} />
          <Row k="Chiffrement SSH" v={snap.cipher === "auto" ? "négocié" : snap.cipher.split("@")[0]} />
          <Row k="Compression" v={active.compression ? "oui" : "non"} />
          <Row k="TCP_NODELAY" v={active.tcpNoDelay ? "oui" : "non"} />
          <Row k="Keep-alive" v={`${active.keepAlive} s × ${active.keepAliveMax}`} />
          <Row k="Pic débit ↓ / ↑" v={`${rate(snap.peak.down)} / ${rate(snap.peak.up)}`} />
        </Card>
      </div>

      <Card
        title="Journal du tunnel"
        icon={<ScrollText size={16} />}
        sub={`${lines.length} ligne(s) affichée(s) sur ${snap.logs.length}`}
        action={
          <>
            <CopyButton text={logText} label="Copier" />
            <button
              className="btn btn-sm"
              onClick={() => {
                const url = URL.createObjectURL(new Blob([logText], { type: "text/plain" }));
                const a = document.createElement("a");
                a.href = url;
                a.download = "dnstt-ssh.log";
                a.click();
                URL.revokeObjectURL(url);
              }}
            >
              <Download size={14} />
            </button>
            <button className="btn btn-sm btn-danger" onClick={clearLogs}>
              <Eraser size={14} />
            </button>
          </>
        }
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[10rem] flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input className="input !pl-9" placeholder="Rechercher dans le journal…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Segmented<"all" | "info" | "warn"> value={level} onChange={setLevel} options={[{ v: "all", l: "Tout" }, { v: "info", l: "Info+" }, { v: "warn", l: "Alertes" }]} className="w-full sm:w-64" />
          <button className={cn("btn btn-sm", follow && "!border-accent !text-accent")} onClick={() => setFollow((f) => !f)}>
            Suivre
          </button>
        </div>
        {allTags.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {allTags.map((tg) => (
              <button
                key={tg}
                onClick={() => setTags((s) => (s.includes(tg) ? s.filter((x) => x !== tg) : [...s, tg]))}
                className={cn("rounded-full border px-2.5 py-0.5 text-[0.7rem] font-semibold transition-colors", tags.includes(tg) ? "border-accent bg-accent/15 text-accent" : "border-line text-muted hover:text-fg")}
              >
                {tg}
              </button>
            ))}
          </div>
        )}
        <div ref={box} className="mono scroll-thin r-ctl h-[22rem] overflow-y-auto border border-line bg-bg/50 p-3 text-[0.72rem]">
          {lines.length === 0 ? <div className="grid h-full place-items-center text-muted">Aucun événement. Lancez une connexion pour alimenter le journal.</div> : lines.map((l) => <LogRow key={l.id} l={l} />)}
        </div>
      </Card>
    </div>
  );
}
