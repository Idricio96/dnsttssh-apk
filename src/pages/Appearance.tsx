import { useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Info, LayoutDashboard, Palette, RotateCcw, SlidersHorizontal, Sparkles, Upload, Download, LineChart, Columns2, Square } from "lucide-react";
import { useStore, WIDGET_META, defaultSettings } from "../store";
import { Card, CopyButton, Field, Range, Segmented, Toggle } from "../components/ui";
import type { Settings } from "../types";
import { cn } from "../utils/cn";

const ACCENTS = [
  { n: "Turquoise", c: "#2dd4bf" },
  { n: "Cyan", c: "#22d3ee" },
  { n: "Bleu", c: "#60a5fa" },
  { n: "Indigo", c: "#818cf8" },
  { n: "Violet", c: "#a78bfa" },
  { n: "Rose", c: "#f472b6" },
  { n: "Corail", c: "#fb7185" },
  { n: "Ambre", c: "#fbbf24" },
  { n: "Lime", c: "#a3e635" },
  { n: "Émeraude", c: "#34d399" },
];

const THEMES: { v: Settings["theme"]; l: string; bg: string; card: string; fg: string }[] = [
  { v: "nuit", l: "Nuit", bg: "#070b14", card: "#131a2c", fg: "#e8ecf6" },
  { v: "amoled", l: "Amoled", bg: "#000000", card: "#0d0d10", fg: "#f1f3f9" },
  { v: "clair", l: "Clair", bg: "#eceff7", card: "#ffffff", fg: "#0f172a" },
];

function ColorPick({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-2">
        {ACCENTS.map((a) => (
          <button
            key={a.c}
            title={a.n}
            onClick={() => onChange(a.c)}
            className={cn("h-8 w-8 rounded-full border-2 transition-transform hover:scale-110", value.toLowerCase() === a.c ? "scale-110 border-fg" : "border-transparent")}
            style={{ background: a.c, boxShadow: value.toLowerCase() === a.c ? `0 0 14px ${a.c}` : undefined }}
          />
        ))}
      </div>
      <div className="flex items-center gap-2">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-12" aria-label="Couleur personnalisée" />
        <input className="input mono !w-32 text-[0.8rem]" value={value} onChange={(e) => /^#[0-9a-fA-F]{0,6}$/.test(e.target.value) && onChange(e.target.value)} />
        <span className="text-xs text-muted">Couleur libre</span>
      </div>
    </div>
  );
}

export default function Appearance() {
  const { settings, updateSettings, resetSettings, toast } = useStore();
  const s = settings;
  const [json, setJson] = useState("");
  const set = (p: Partial<Settings>) => updateSettings(p);

  const moveW = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= s.widgets.length) return;
    const w = [...s.widgets];
    [w[i], w[j]] = [w[j], w[i]];
    set({ widgets: w });
  };
  const patchW = (i: number, p: Partial<Settings["widgets"][number]>) => set({ widgets: s.widgets.map((w, k) => (k === i ? { ...w, ...p } : w)) });

  return (
    <div className="page-enter grid grid-cols-[minmax(0,1fr)] gap-[var(--gap)] xl:grid-cols-2">
      <div className="min-w-0 space-y-[var(--gap)]">
        <Card title="Thème" icon={<Palette size={16} />} sub="Ambiance générale de l'interface">
          <div className="grid grid-cols-3 gap-3">
            {THEMES.map((t) => (
              <button
                key={t.v}
                onClick={() => set({ theme: t.v })}
                className={cn("r-ctl overflow-hidden border-2 p-2 text-left transition-all hover:-translate-y-0.5", s.theme === t.v ? "border-accent" : "border-line")}
              >
                <div className="r-sm mb-2 space-y-1.5 p-2" style={{ background: t.bg }}>
                  <div className="h-2 w-2/3 rounded-full" style={{ background: s.accent }} />
                  <div className="h-5 rounded-md" style={{ background: t.card }} />
                  <div className="flex gap-1">
                    <div className="h-3 flex-1 rounded" style={{ background: t.card }} />
                    <div className="h-3 flex-1 rounded" style={{ background: t.card }} />
                  </div>
                </div>
                <div className="text-center text-xs font-semibold">{t.l}</div>
              </button>
            ))}
          </div>
        </Card>

        <Card title="Couleurs" icon={<Sparkles size={16} />} sub="Accent principal (descente, boutons) et secondaire (montée, détails)">
          <div className="space-y-5">
            <div>
              <div className="label mb-2">Accent principal</div>
              <ColorPick value={s.accent} onChange={(c) => set({ accent: c })} />
            </div>
            <div>
              <div className="label mb-2">Accent secondaire</div>
              <ColorPick value={s.accent2} onChange={(c) => set({ accent2: c })} />
            </div>
          </div>
        </Card>

        <Card title="Forme, taille & densité" icon={<SlidersHorizontal size={16} />}>
          <div className="space-y-5">
            <Field label="Arrondi des cartes">
              <Range value={s.radius} min={2} max={34} onChange={(v) => set({ radius: v })} format={(v) => `${v} px`} />
            </Field>
            <Field label="Taille du texte">
              <Range value={s.fontScale} min={85} max={125} step={5} onChange={(v) => set({ fontScale: v })} format={(v) => `${v} %`} />
            </Field>
            <div>
              <div className="label mb-1.5">Densité</div>
              <Segmented value={s.density} onChange={(v) => set({ density: v })} options={[{ v: "compact" as const, l: "Compacte" }, { v: "normal" as const, l: "Normale" }, { v: "aere" as const, l: "Aérée" }]} />
            </div>
            <div>
              <div className="label mb-1.5">Arrière-plan</div>
              <Segmented value={s.background} onChange={(v) => set({ background: v })} options={[{ v: "aurora" as const, l: "Aurore" }, { v: "grille" as const, l: "Grille" }, { v: "uni" as const, l: "Uni" }]} />
            </div>
            <Toggle checked={s.sidebarLabels} onChange={(v) => set({ sidebarLabels: v })} label="Libellés du menu latéral" desc="Affiche le texte à côté des icônes (écrans larges)." />
            <div className="grid gap-3 sm:grid-cols-3">
              <Toggle checked={s.glass} onChange={(v) => set({ glass: v })} label="Verre" desc="Flou translucide" />
              <Toggle checked={s.glow} onChange={(v) => set({ glow: v })} label="Lueurs" desc="Halo des boutons" />
              <Toggle checked={s.animations} onChange={(v) => set({ animations: v })} label="Animations" desc="Mouvements" />
            </div>
          </div>
        </Card>
      </div>

      <div className="min-w-0 space-y-[var(--gap)]">
        <Card title="Graphiques" icon={<LineChart size={16} />} sub="Rendu et fréquence des courbes en direct">
          <div className="space-y-5">
            <div>
              <div className="label mb-1.5">Style des courbes</div>
              <Segmented value={s.chartStyle} onChange={(v) => set({ chartStyle: v })} options={[{ v: "area" as const, l: "Aire" }, { v: "line" as const, l: "Ligne" }, { v: "bars" as const, l: "Barres" }]} />
            </div>
            <Toggle checked={s.chartSmooth} onChange={(v) => set({ chartSmooth: v })} label="Courbes lissées" desc="Interpolation monotone, sans dépassement." />
            <div>
              <div className="label mb-1.5">Fenêtre d'historique</div>
              <Segmented value={s.windowSec} onChange={(v) => set({ windowSec: v })} options={[{ v: 30, l: "30 s" }, { v: 60, l: "1 min" }, { v: 120, l: "2 min" }, { v: 300, l: "5 min" }]} />
            </div>
            <div>
              <div className="label mb-1.5">Fréquence de mesure</div>
              <Segmented value={s.refreshMs} onChange={(v) => set({ refreshMs: v })} options={[{ v: 500, l: "0,5 s" }, { v: 1000, l: "1 s" }, { v: 2000, l: "2 s" }]} />
              <p className="mt-1.5 text-xs text-muted">Une mesure plus rapide donne des courbes plus fines (légèrement plus de calcul).</p>
            </div>
            <div>
              <div className="label mb-1.5">Unité de débit</div>
              <Segmented value={s.speedUnit} onChange={(v) => set({ speedUnit: v })} options={[{ v: "auto" as const, l: "Octets (Ko/s)" }, { v: "bits" as const, l: "Bits (kb/s)" }]} />
            </div>
          </div>
        </Card>

        <Card title="Tableau de bord" icon={<LayoutDashboard size={16} />} sub="Affichez, masquez, réordonnez et redimensionnez les widgets">
          <div className="space-y-2">
            {s.widgets.map((w, i) => (
              <div key={w.id} className={cn("r-ctl flex items-center gap-2 border border-line bg-surface2/50 px-2.5 py-2 transition-opacity", !w.visible && "opacity-50")}>
                <button className="btn btn-icon btn-sm" onClick={() => patchW(i, { visible: !w.visible })} aria-label={w.visible ? "Masquer" : "Afficher"}>
                  {w.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{WIDGET_META[w.id]?.title ?? w.id}</div>
                  <div className="truncate text-[0.68rem] text-muted">{WIDGET_META[w.id]?.desc}</div>
                </div>
                <button className="btn btn-icon btn-sm" title={w.span === 2 ? "Pleine largeur" : "Demi-largeur"} onClick={() => patchW(i, { span: w.span === 2 ? 1 : 2 })}>
                  {w.span === 2 ? <Columns2 size={14} className="text-accent" /> : <Square size={14} />}
                </button>
                <button className="btn btn-icon btn-sm" disabled={i === 0} onClick={() => moveW(i, -1)} aria-label="Monter"><ArrowUp size={14} /></button>
                <button className="btn btn-icon btn-sm" disabled={i === s.widgets.length - 1} onClick={() => moveW(i, 1)} aria-label="Descendre"><ArrowDown size={14} /></button>
              </div>
            ))}
          </div>
          <button className="btn btn-sm mt-3" onClick={() => set({ widgets: defaultSettings().widgets })}>
            <RotateCcw size={14} /> Réinitialiser la disposition
          </button>
        </Card>

        <Card title="Sauvegarde de l'apparence" icon={<Upload size={16} />} sub="Exportez ou importez vos réglages visuels">
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-sm" onClick={() => setJson(JSON.stringify(s, null, 2))}><Upload size={14} /> Exporter</button>
            <button
              className="btn btn-sm"
              onClick={() => {
                try {
                  const o = JSON.parse(json) as Partial<Settings>;
                  updateSettings({ ...defaultSettings(), ...o, widgets: o.widgets ?? defaultSettings().widgets });
                  toast("Apparence importée", "ok");
                } catch {
                  toast("JSON invalide", "error");
                }
              }}
            >
              <Download size={14} /> Importer
            </button>
            {json && <CopyButton text={json} />}
            <button className="btn btn-sm btn-danger" onClick={resetSettings}><RotateCcw size={14} /> Tout réinitialiser</button>
          </div>
          <textarea className="input mono mt-3 min-h-24 text-[0.68rem]" value={json} onChange={(e) => setJson(e.target.value)} placeholder="Exportez pour obtenir le JSON, ou collez-en un pour importer." spellCheck={false} />
        </Card>

        <Card title="Moteur de tunnel" icon={<Info size={16} />} sub="À propos de la télémétrie affichée">
          <p className="text-xs leading-relaxed text-muted">
            Cette interface pilote un moteur DNSTT/SSH via une interface unique (<span className="mono">TunnelEngine</span>). Dans ce navigateur, un <b className="text-fg">moteur de simulation</b> alimente les graphiques
            (un navigateur ne peut pas ouvrir de socket UDP/DoT ni exécuter <span className="mono">dnstt-client</span>). Les courbes réagissent à votre configuration (MTU, sessions, résolveurs, stratégie) mais ne sont pas des mesures réelles.
            Pour une utilisation réelle, branchez le moteur natif (dnstt-client + client SSH + TUN) sur la même interface : tous les écrans, profils et réglages restent identiques.
          </p>
        </Card>
      </div>
    </div>
  );
}
