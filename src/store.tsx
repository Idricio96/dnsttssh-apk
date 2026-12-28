import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { Profile, Settings, WidgetPref } from "./types";
import { defaultProfile, validateProfile, type Issue, type Tab } from "./lib/dnstt";
import { SimEngine, type Snapshot } from "./lib/engine";
import { inkFor, uid } from "./lib/format";

export type Page = "connect" | "profiles" | "diagnostics" | "appearance";

export const WIDGET_META: Record<string, { title: string; desc: string }> = {
  throughput: { title: "Débit en direct", desc: "Descente / montée, pics et moyenne" },
  latency: { title: "Latence & gigue", desc: "RTT du tunnel, gigue, qualité" },
  route: { title: "Chemin de la connexion", desc: "Appareil → SSH → dnstt → résolveur → serveur" },
  stack: { title: "Pile protocolaire", desc: "SSH · smux · KCP · Noise · DNS" },
  resolvers: { title: "Résolveurs DNS", desc: "Latence, perte et répartition par résolveur" },
  dns: { title: "Requêtes DNS", desc: "Requêtes/s et répartition des réponses" },
  kcp: { title: "Fiabilité KCP", desc: "Retransmissions, RTO, paquets en vol" },
  quality: { title: "Qualité & distribution", desc: "Jauge de latence et histogramme" },
  logs: { title: "Journal en direct", desc: "Derniers événements du tunnel" },
};

const defaultWidgets = (): WidgetPref[] => [
  { id: "throughput", visible: true, span: 1 },
  { id: "latency", visible: true, span: 1 },
  { id: "route", visible: true, span: 2 },
  { id: "stack", visible: true, span: 1 },
  { id: "resolvers", visible: true, span: 1 },
  { id: "dns", visible: true, span: 1 },
  { id: "kcp", visible: true, span: 1 },
  { id: "quality", visible: true, span: 1 },
  { id: "logs", visible: true, span: 1 },
];

export const defaultSettings = (): Settings => ({
  theme: "nuit",
  accent: "#2dd4bf",
  accent2: "#a78bfa",
  radius: 20,
  density: "normal",
  background: "aurora",
  glass: true,
  glow: true,
  animations: true,
  fontScale: 100,
  chartStyle: "area",
  chartSmooth: true,
  windowSec: 60,
  refreshMs: 1000,
  speedUnit: "auto",
  sidebarLabels: true,
  widgets: defaultWidgets(),
});

function load<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function mergeSettings(saved: Partial<Settings> | null): Settings {
  const d = defaultSettings();
  if (!saved) return d;
  const merged = { ...d, ...saved };
  const known = new Set(d.widgets.map((w) => w.id));
  const kept = (saved.widgets ?? []).filter((w) => known.has(w.id));
  const missing = d.widgets.filter((w) => !kept.some((k) => k.id === w.id));
  merged.widgets = [...kept, ...missing];
  return merged;
}

function mergeProfile(p: Partial<Profile>): Profile {
  return { ...defaultProfile(), ...p, resolvers: (p.resolvers ?? []).map((r) => ({ ...r })) };
}

interface Toast {
  id: string;
  msg: string;
  kind: "ok" | "warn" | "error" | "info";
}

interface Store {
  profiles: Profile[];
  active: Profile;
  setActive: (id: string) => void;
  updateProfile: (id: string, patch: Partial<Profile>) => void;
  addProfile: () => void;
  duplicateProfile: (id: string) => void;
  deleteProfile: (id: string) => void;
  importProfile: (json: string) => string | null;
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  resetSettings: () => void;
  snap: Snapshot;
  issues: Issue[];
  connect: () => void;
  disconnect: () => void;
  reconnect: () => void;
  clearLogs: () => void;
  page: Page;
  setPage: (p: Page) => void;
  tab: Tab;
  setTab: (t: Tab) => void;
  toasts: Toast[];
  toast: (msg: string, kind?: Toast["kind"]) => void;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("Store manquant");
  return s;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [engine] = useState(() => new SimEngine());
  const snap = useSyncExternalStore(engine.subscribe, engine.getSnapshot);

  const [profiles, setProfiles] = useState<Profile[]>(() => {
    const saved = load<Partial<Profile>[]>("dnstt.profiles.v1");
    return saved && saved.length ? saved.map(mergeProfile) : [defaultProfile("Mon profil DNSTT/SSH")];
  });
  const [activeId, setActiveId] = useState<string>(() => load<string>("dnstt.active.v1") ?? "");
  const [settings, setSettings] = useState<Settings>(() => mergeSettings(load<Partial<Settings>>("dnstt.settings.v1")));
  const [page, setPage] = useState<Page>("connect");
  const [tab, setTab] = useState<Tab>("dnstt");
  const [toasts, setToasts] = useState<Toast[]>([]);

  const active = profiles.find((p) => p.id === activeId) ?? profiles[0];

  useEffect(() => {
    localStorage.setItem("dnstt.profiles.v1", JSON.stringify(profiles));
  }, [profiles]);
  useEffect(() => {
    localStorage.setItem("dnstt.active.v1", JSON.stringify(active.id));
  }, [active.id]);
  useEffect(() => {
    localStorage.setItem("dnstt.settings.v1", JSON.stringify(settings));
  }, [settings]);

  // Thème appliqué en direct
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = settings.theme;
    root.dataset.density = settings.density;
    root.dataset.bg = settings.background;
    root.dataset.glass = String(settings.glass);
    root.dataset.glow = String(settings.glow);
    root.dataset.anim = settings.animations ? "on" : "off";
    root.style.setProperty("--accent", settings.accent);
    root.style.setProperty("--accent2", settings.accent2);
    root.style.setProperty("--accent-ink", inkFor(settings.accent));
    root.style.setProperty("--radius", `${settings.radius}px`);
    root.style.fontSize = `${(16 * settings.fontScale) / 100}px`;
  }, [settings]);

  useEffect(() => {
    engine.setTick(settings.refreshMs);
  }, [engine, settings.refreshMs]);

  const toast = useCallback((msg: string, kind: Toast["kind"] = "info") => {
    const id = uid("t");
    setToasts((t) => [...t.slice(-3), { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3600);
  }, []);

  const issues = useMemo(() => validateProfile(active), [active]);

  const updateProfile = useCallback((id: string, patch: Partial<Profile>) => {
    setProfiles((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }, []);

  const addProfile = useCallback(() => {
    const p = defaultProfile(`Profil ${profiles.length + 1}`);
    setProfiles((ps) => [...ps, p]);
    setActiveId(p.id);
    setTab("dnstt");
    toast("Profil créé", "ok");
  }, [profiles.length, toast]);

  const duplicateProfile = useCallback(
    (id: string) => {
      const src = profiles.find((p) => p.id === id);
      if (!src) return;
      const copy: Profile = {
        ...src,
        id: uid("pf"),
        name: `${src.name} (copie)`,
        resolvers: src.resolvers.map((r) => ({ ...r, id: uid("rs") })),
      };
      setProfiles((ps) => [...ps, copy]);
      setActiveId(copy.id);
      toast("Profil dupliqué", "ok");
    },
    [profiles, toast]
  );

  const deleteProfile = useCallback(
    (id: string) => {
      if (snap.phase !== "idle" && snap.profileId === id) {
        toast("Déconnectez-vous avant de supprimer ce profil", "warn");
        return;
      }
      setProfiles((ps) => {
        const rest = ps.filter((p) => p.id !== id);
        return rest.length ? rest : [defaultProfile("Mon profil DNSTT/SSH")];
      });
      toast("Profil supprimé", "info");
    },
    [snap.phase, snap.profileId, toast]
  );

  const importProfile = useCallback(
    (json: string): string | null => {
      try {
        const o = JSON.parse(json) as Partial<Profile>;
        if (typeof o !== "object" || o === null || Array.isArray(o)) return "Format invalide";
        const p = mergeProfile(o);
        p.id = uid("pf");
        p.resolvers = p.resolvers.map((r) => ({ ...r, id: uid("rs") }));
        setProfiles((ps) => [...ps, p]);
        setActiveId(p.id);
        toast("Profil importé", "ok");
        return null;
      } catch {
        return "JSON illisible";
      }
    },
    [toast]
  );

  const updateSettings = useCallback((patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })), []);
  const resetSettings = useCallback(() => {
    setSettings(defaultSettings());
    toast("Apparence réinitialisée", "info");
  }, [toast]);

  const connect = useCallback(() => {
    const errs = issues.filter((i) => i.level === "error");
    if (errs.length) {
      toast(`Profil incomplet : ${errs[0].message}`, "error");
      return;
    }
    engine.connect(active, settings.refreshMs);
  }, [engine, issues, active, settings.refreshMs, toast]);

  const disconnect = useCallback(() => engine.disconnect(), [engine]);
  const reconnect = useCallback(() => {
    const errs = issues.filter((i) => i.level === "error");
    if (errs.length) {
      toast(`Profil incomplet : ${errs[0].message}`, "error");
      return;
    }
    engine.reconnect(active, settings.refreshMs);
  }, [engine, issues, active, settings.refreshMs, toast]);
  const clearLogs = useCallback(() => engine.clearLogs(), [engine]);

  const value: Store = {
    profiles,
    active,
    setActive: setActiveId,
    updateProfile,
    addProfile,
    duplicateProfile,
    deleteProfile,
    importProfile,
    settings,
    updateSettings,
    resetSettings,
    snap,
    issues,
    connect,
    disconnect,
    reconnect,
    clearLogs,
    page,
    setPage,
    tab,
    setTab,
    toasts,
    toast,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
