import { useEffect, useState, type ComponentType } from "react";
import { ArrowDown, ArrowUp, CircleAlert, CircleCheck, Info, LayoutDashboard, Palette, PowerIcon, ScrollText, TriangleAlert, Waypoints, Wrench } from "lucide-react";
import { StoreProvider, useStore, type Page } from "./store";
import Dashboard from "./pages/Dashboard";
import Profiles from "./pages/Profiles";
import Diagnostics from "./pages/Diagnostics";
import Appearance from "./pages/Appearance";
import { fmtDuration, fmtRate } from "./lib/format";
import { cn } from "./utils/cn";

const NAV: { id: Page; label: string; icon: ComponentType<{ size?: number; className?: string }>; title: string; sub: string }[] = [
  { id: "connect", label: "Connexion", icon: PowerIcon, title: "Connexion", sub: "Tunnel DNSTT/SSH en direct" },
  { id: "profiles", label: "Profils", icon: Wrench, title: "Profils & configuration", sub: "Domaine NS, clé publique, résolveurs, SSH" },
  { id: "diagnostics", label: "Diagnostics", icon: ScrollText, title: "Diagnostics", sub: "Métriques détaillées et journal" },
  { id: "appearance", label: "Apparence", icon: Palette, title: "Apparence", sub: "Personnalisez chaque détail de l'interface" },
];

function Logo({ small }: { small?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <div
        className={cn("grid shrink-0 place-items-center text-ink", small ? "h-9 w-9 rounded-xl" : "h-10 w-10 rounded-2xl")}
        style={{ background: "linear-gradient(135deg, var(--accent), var(--accent2))", boxShadow: "0 8px 24px -8px var(--accent)" }}
      >
        <Waypoints size={small ? 18 : 20} strokeWidth={2.4} />
      </div>
      {!small && (
        <div className="leading-tight">
          <div className="text-[1.05rem] font-extrabold tracking-tight">DNSTT<span className="text-accent"> · SSH</span></div>
          <div className="text-[0.68rem] text-muted">Tunnel VPN par DNS</div>
        </div>
      )}
    </div>
  );
}

function useTick(on: boolean) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => set((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [on]);
}

function StatusPill() {
  const { snap, settings } = useStore();
  const connected = snap.phase === "connected";
  const busy = snap.phase === "connecting" || snap.phase === "reconnecting" || snap.phase === "disconnecting";
  useTick(connected);
  const last = snap.samples[snap.samples.length - 1];
  const label = connected ? "Connecté" : snap.phase === "connecting" ? "Connexion…" : snap.phase === "reconnecting" ? "Reconnexion…" : snap.phase === "disconnecting" ? "Arrêt…" : "Déconnecté";
  return (
    <div className="flex items-center gap-3 rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs backdrop-blur">
      <span className="flex items-center gap-2 font-semibold">
        <span
          className={cn("h-2 w-2 rounded-full", connected ? "bg-ok" : busy ? "bg-accent" : "bg-muted", (connected || busy) && "blink")}
          style={connected ? { boxShadow: "0 0 10px var(--ok)" } : undefined}
        />
        {label}
        {connected && snap.startedAt && <span className="tabular text-muted">{fmtDuration(Date.now() - snap.startedAt)}</span>}
      </span>
      {connected && last && (
        <span className="tabular hidden items-center gap-3 border-l border-line pl-3 sm:flex">
          <span className="flex items-center gap-1 text-accent"><ArrowDown size={12} />{fmtRate(last.down, settings.speedUnit)}</span>
          <span className="flex items-center gap-1 text-accent2"><ArrowUp size={12} />{fmtRate(last.up, settings.speedUnit)}</span>
        </span>
      )}
    </div>
  );
}

function Toasts() {
  const { toasts } = useStore();
  const icon = { ok: <CircleCheck size={16} className="text-ok" />, warn: <TriangleAlert size={16} className="text-warn" />, error: <CircleAlert size={16} className="text-bad" />, info: <Info size={16} className="text-accent" /> };
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 lg:bottom-6 lg:items-end lg:pr-6">
      {toasts.map((t) => (
        <div key={t.id} className="pop-in pointer-events-auto flex max-w-sm items-start gap-2.5 rounded-2xl border border-line bg-solid px-4 py-3 text-sm shadow-2xl">
          <span className="mt-0.5">{icon[t.kind]}</span>
          <span>{t.msg}</span>
        </div>
      ))}
    </div>
  );
}

function Shell() {
  const { page, setPage, settings, snap, active } = useStore();
  const nav = NAV.find((n) => n.id === page)!;
  const labels = settings.sidebarLabels;
  const connected = snap.phase === "connected";

  return (
    <div className="relative min-h-screen">
      <div className="bg-layer" />
      <div className="relative z-10 flex min-h-screen">
        {/* Barre latérale */}
        <aside className={cn("sticky top-0 hidden h-screen shrink-0 flex-col gap-1 border-r border-line p-4 transition-all duration-300 lg:flex", labels ? "w-60" : "w-[5.5rem]")}>
          <div className={cn("mb-6 mt-1", !labels && "mx-auto")}><Logo small={!labels} /></div>
          {NAV.map((n) => (
            <button
              key={n.id}
              onClick={() => setPage(n.id)}
              title={n.label}
              className={cn(
                "r-ctl group relative flex items-center gap-3 px-3.5 py-2.5 text-sm font-semibold transition-all",
                page === n.id ? "bg-accent/15 text-accent" : "text-muted hover:bg-surface2 hover:text-fg",
                !labels && "justify-center"
              )}
            >
              {page === n.id && <span className="absolute -left-4 top-2 bottom-2 w-1 rounded-r-full bg-accent" />}
              <n.icon size={18} />
              {labels && n.label}
            </button>
          ))}
          <div className="mt-auto">
            <button
              onClick={() => setPage("profiles")}
              className={cn("r-ctl w-full border border-line bg-surface p-3 text-left transition-colors hover:border-accent/50", !labels && "hidden")}
            >
              <div className="label">Profil actif</div>
              <div className="mt-1 truncate text-sm font-semibold">{active.name || "Sans nom"}</div>
              <div className="mono mt-0.5 truncate text-[0.68rem] text-muted">{active.domain || "domaine non défini"}</div>
              <div className="mt-2 flex items-center gap-1.5 text-[0.68rem]">
                <span className={cn("h-1.5 w-1.5 rounded-full", connected ? "bg-ok blink" : "bg-muted")} />
                {connected ? "tunnel ouvert" : "inactif"}
              </div>
            </button>
          </div>
        </aside>

        <main className="min-w-0 flex-1 pb-28 lg:pb-10">
          <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line bg-bg/70 px-4 py-3 backdrop-blur-xl sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <div className="lg:hidden"><Logo small /></div>
              <div className="min-w-0">
                <h1 className="truncate text-lg font-extrabold leading-tight tracking-tight sm:text-xl">{nav.title}</h1>
                <p className="hidden truncate text-xs text-muted sm:block">{nav.sub}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span
                className="hidden items-center gap-1.5 rounded-full border border-warn/30 bg-warn/10 px-2.5 py-1 text-[0.68rem] font-semibold text-warn md:flex"
                title="Un navigateur ne peut pas lancer dnstt-client : la télémétrie est simulée. Branchez le moteur natif sur l'interface TunnelEngine."
              >
                <LayoutDashboard size={12} /> Aperçu · télémétrie simulée
              </span>
              <StatusPill />
            </div>
          </header>

          <div className="mx-auto w-full max-w-[100rem] px-4 pt-[var(--gap)] sm:px-6">
            {page === "connect" && <Dashboard />}
            {page === "profiles" && <Profiles />}
            {page === "diagnostics" && <Diagnostics />}
            {page === "appearance" && <Appearance />}
          </div>
        </main>
      </div>

      {/* Navigation mobile */}
      <nav className="fixed inset-x-3 bottom-3 z-40 flex items-center justify-around rounded-3xl border border-line bg-solid/90 p-1.5 shadow-2xl backdrop-blur-xl lg:hidden">
        {NAV.map((n) => (
          <button
            key={n.id}
            onClick={() => setPage(n.id)}
            className={cn("flex flex-1 flex-col items-center gap-0.5 rounded-2xl px-2 py-2 text-[0.65rem] font-semibold transition-all", page === n.id ? "bg-accent/15 text-accent" : "text-muted")}
          >
            <n.icon size={20} />
            {n.label}
          </button>
        ))}
      </nav>
      <Toasts />
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
