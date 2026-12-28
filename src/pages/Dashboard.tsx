import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ChevronRight, CircleAlert, Clock, Database, Gauge as GaugeIcon, RefreshCw, TriangleAlert, Waves, Zap } from "lucide-react";
import { useStore } from "../store";
import { PowerButton } from "../components/PowerButton";
import { Pipeline } from "../components/Pipeline";
import { Sparkline } from "../components/charts";
import { Badge, Card, SelectInput } from "../components/ui";
import { C, rttGrade, WIDGETS } from "../components/widgets";
import { STAGES } from "../lib/engine";
import { fmtBytes, fmtDuration, fmtMs, fmtPct, fmtRate } from "../lib/format";
import { TRANSPORTS } from "../lib/dnstt";
import { cn } from "../utils/cn";

function useNow(active: boolean) {
  const [, setN] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setN((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [active]);
  return Date.now();
}

function Kpi({
  icon,
  label,
  value,
  sub,
  values,
  color,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  values: number[];
  color: string;
  tone?: string;
}) {
  return (
    <div className="card card-hover flex min-w-0 flex-col justify-between gap-2 !p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="label flex items-center gap-1.5">
          <span style={{ color }}>{icon}</span>
          {label}
        </span>
      </div>
      <div>
        <div className={cn("tabular truncate text-xl font-extrabold leading-none tracking-tight sm:text-2xl", tone)}>{value}</div>
        <div className="mt-1 h-4 truncate text-[0.68rem] text-muted">{sub}</div>
      </div>
      <Sparkline values={values} color={color} height={30} />
    </div>
  );
}

export default function Dashboard() {
  const { snap, active, profiles, setActive, issues, connect, disconnect, reconnect, settings, setPage, setTab } = useStore();
  const phase = snap.phase;
  const now = useNow(phase === "connected");
  const connected = phase === "connected";
  const busy = phase === "connecting" || phase === "reconnecting" || phase === "disconnecting";
  const last = snap.samples[snap.samples.length - 1];
  const tail = snap.samples.slice(-40);
  const rate = (v: number) => fmtRate(v, settings.speedUnit);
  const errors = issues.filter((i) => i.level === "error");
  const warns = issues.filter((i) => i.level === "warn");
  const grade = rttGrade(last?.rtt ?? 0);
  const ar = snap.resolvers.find((r) => r.id === snap.activeResolverId);

  const title =
    phase === "connected"
      ? "Connecté"
      : phase === "connecting"
        ? "Connexion…"
        : phase === "reconnecting"
          ? "Reconnexion…"
          : phase === "disconnecting"
            ? "Arrêt du tunnel…"
            : phase === "error"
              ? "Échec"
              : "Déconnecté";
  const subtitle =
    phase === "connecting" || phase === "reconnecting"
      ? `Étape ${snap.stageIndex + 1}/${STAGES.length} · ${STAGES[Math.max(0, snap.stageIndex)].label}`
      : connected
        ? `${TRANSPORTS[snap.transport ?? "udp"].label} · ${ar?.address.replace(/^https?:\/\//, "") ?? ""}`
        : errors.length
          ? "Complétez le profil pour ouvrir le tunnel"
          : "Touchez le bouton pour ouvrir le tunnel DNSTT/SSH";

  const onPower = () => {
    if (phase === "disconnecting") return;
    if (connected || phase === "connecting" || phase === "reconnecting") disconnect();
    else connect();
  };

  const visible = settings.widgets.filter((w) => w.visible && WIDGETS[w.id]);

  return (
    <div className="page-enter space-y-[var(--gap)]">
      <div className="grid gap-[var(--gap)] lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        {/* Bloc connexion */}
        <Card className="flex flex-col items-center gap-4 text-center">
          <div className="flex w-full items-center justify-between gap-2">
            <Badge tone={connected ? "ok" : busy ? "accent" : "muted"}>
              <span className={cn("h-1.5 w-1.5 rounded-full bg-current", (connected || busy) && "blink")} />
              {connected ? "TUNNEL ACTIF" : busy ? "EN COURS" : "HORS LIGNE"}
            </Badge>
            <Badge tone="muted">DNSTT · SSH</Badge>
          </div>

          <div className="py-3">
            <PowerButton phase={phase} onClick={onPower} />
          </div>

          <div className="min-h-[4.2rem]">
            <h2 className="text-2xl font-extrabold tracking-tight">{title}</h2>
            <p className="mt-1 max-w-[18rem] truncate text-sm text-muted">{subtitle}</p>
            {connected && snap.startedAt && (
              <div className="tabular mt-1.5 text-lg font-semibold text-accent">{fmtDuration(now - snap.startedAt)}</div>
            )}
          </div>

          <div className="w-full space-y-2">
            <div className="label text-left">Profil</div>
            <SelectInput
              value={active.id}
              onChange={(v) => setActive(v)}
              options={profiles.map((p) => ({ v: p.id, l: p.name || "Sans nom" }))}
            />
            {connected && (
              <div className="flex gap-2">
                <button className="btn btn-sm flex-1" onClick={reconnect}>
                  <RefreshCw size={14} /> Reconnecter
                </button>
                <button className="btn btn-sm flex-1" onClick={() => { setTab("perf"); setPage("profiles"); }}>
                  <Zap size={14} /> Optimiser
                </button>
              </div>
            )}
          </div>
        </Card>

        {/* KPI */}
        <div className="grid grid-cols-2 gap-[var(--gap)] sm:grid-cols-3">
          <Kpi icon={<Clock size={13} />} label="Latence" value={last ? fmtMs(last.rtt) : "—"} sub={connected ? `Qualité ${grade.label.toLowerCase()}` : "RTT du tunnel"} values={tail.map((s) => s.rtt)} color={C.rtt} tone={connected ? (grade.tone === "ok" ? "" : grade.tone === "warn" ? "text-warn" : "text-bad") : "text-muted"} />
          <Kpi icon={<Waves size={13} />} label="Gigue" value={last ? fmtMs(last.jitter) : "—"} sub="Variation du RTT" values={tail.map((s) => s.jitter)} color={C.jitter} />
          <Kpi icon={<ArrowDown size={13} />} label="Descente" value={last ? rate(last.down) : "—"} sub={`Pic ${rate(snap.peak.down)}`} values={tail.map((s) => s.down)} color={C.down} />
          <Kpi icon={<ArrowUp size={13} />} label="Montée" value={last ? rate(last.up) : "—"} sub={`Pic ${rate(snap.peak.up)}`} values={tail.map((s) => s.up)} color={C.up} />
          <Kpi icon={<GaugeIcon size={13} />} label="Perte" value={last ? fmtPct(last.loss) : "—"} sub={`${snap.totals.timeouts.toFixed(0)} sans réponse`} values={tail.map((s) => s.loss)} color={C.bad} tone={last && last.loss > 5 ? "text-bad" : last && last.loss > 2 ? "text-warn" : ""} />
          <Kpi icon={<Database size={13} />} label="Données" value={fmtBytes(snap.totals.down + snap.totals.up)} sub={`↓ ${fmtBytes(snap.totals.down)} · ↑ ${fmtBytes(snap.totals.up)}`} values={tail.map((s) => s.down + s.up)} color="var(--accent2)" />
        </div>
      </div>

      {/* Configuration requise */}
      {!connected && !busy && (errors.length > 0 || warns.length > 0) && (
        <Card
          title={errors.length ? "Configuration requise" : "Recommandations"}
          icon={errors.length ? <CircleAlert size={16} /> : <TriangleAlert size={16} />}
          sub={errors.length ? "Ces champs sont à renseigner manuellement avant de connecter" : "Le profil est valide, quelques points d'attention"}
          className="pop-in"
        >
          <div className="grid gap-2 sm:grid-cols-2">
            {[...errors, ...warns].map((i, k) => (
              <button
                key={k}
                onClick={() => { setTab(i.tab); setPage("profiles"); }}
                className="r-ctl group flex items-center gap-2.5 border border-line bg-surface2/50 px-3 py-2 text-left text-sm transition-colors hover:border-accent/50"
              >
                <span className={cn("h-2 w-2 shrink-0 rounded-full", i.level === "error" ? "bg-bad" : "bg-warn")} />
                <span className="min-w-0 flex-1">{i.message}</span>
                <ChevronRight size={16} className="shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
              </button>
            ))}
          </div>
        </Card>
      )}

      {/* Étapes */}
      <Card
        title="Établissement du tunnel"
        icon={<Zap size={16} />}
        sub="Configuration → résolveur → Noise → KCP/smux → SSH → redirection"
        action={connected && snap.reconnects > 0 ? <Badge tone="warn">{snap.reconnects} reconnexion(s)</Badge> : undefined}
      >
        <Pipeline stages={snap.stages} />
      </Card>

      {/* Widgets personnalisables */}
      <div className="grid gap-[var(--gap)] xl:grid-cols-2">
        {visible.map((w) => {
          const W = WIDGETS[w.id];
          return (
            <div key={w.id} className={cn("min-w-0", w.span === 2 && "xl:col-span-2")}>
              <W />
            </div>
          );
        })}
      </div>
      {visible.length === 0 && (
        <Card className="text-center text-sm text-muted">
          Tous les widgets sont masqués. Rendez-vous dans <b className="text-fg">Apparence</b> pour les réactiver.
        </Card>
      )}
    </div>
  );
}
