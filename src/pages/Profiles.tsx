import { useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  Binary,
  Check,
  ClipboardPaste,
  Copy,
  Download,
  FileInput,
  Globe,
  Gauge,
  Info,
  KeyRound,
  Lock,
  Network,
  Plus,
  Radar,
  Rocket,
  ShieldCheck,
  Terminal,
  Trash2,
  TriangleAlert,
  Upload,
  Zap,
} from "lucide-react";
import { useStore } from "../store";
import type { Profile, Resolver, Strategy, Transport } from "../types";
import { Badge, Card, CopyButton, Field, NumInput, Range, SecretInput, SelectInput, Segmented, TextInput, Toggle } from "../components/ui";
import {
  buildCommands,
  capacity,
  CIPHERS,
  isHex64,
  isValidDomain,
  isValidResolverAddress,
  newResolver,
  PRESETS,
  probeDoh,
  TRANSPORTS,
  UTLS_PRESETS,
  type ProbeResult,
  type Tab,
} from "../lib/dnstt";
import { fmtMs } from "../lib/format";
import { cn } from "../utils/cn";

const TABS: { id: Tab; label: string; icon: typeof Binary }[] = [
  { id: "dnstt", label: "DNSTT", icon: Binary },
  { id: "resolvers", label: "Résolveurs", icon: Radar },
  { id: "ssh", label: "SSH", icon: Terminal },
  { id: "perf", label: "Performance", icon: Zap },
  { id: "local", label: "Réseau", icon: Network },
];

type SetFn = (patch: Partial<Profile>) => void;

/* ================================== DNSTT ================================== */
function DnsttTab({ p, set }: { p: Profile; set: SetFn }) {
  const { toast } = useStore();
  const cap = capacity(p.domain, p.mtu);
  const domainOk = p.domain.trim() === "" || isValidDomain(p.domain);
  const keyLen = p.pubkey.trim().length;
  const keyOk = isHex64(p.pubkey);
  const tlsRelevant = p.resolvers.some((r) => r.enabled && r.transport !== "udp") || p.resolvers.length === 0;
  const utlsPreset = UTLS_PRESETS.some((u) => u.v === p.utls);

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nom du profil">
          <TextInput value={p.name} onChange={(v) => set({ name: v })} placeholder="Ex. Maison, Travail…" />
        </Field>
        <Field label="Note (facultatif)">
          <TextInput value={p.note} onChange={(v) => set({ note: v })} placeholder="Mémo personnel" />
        </Field>
      </div>

      <Field
        label="Domaine du tunnel (NS)"
        hint="Sous-domaine délégué par un enregistrement NS vers votre dnstt-server (argument DOMAIN). Plus il est court, plus la charge utile par requête est grande."
        error={!domainOk ? "Domaine invalide (labels a-z, 0-9, tirets ; au moins un point)" : undefined}
      >
        <TextInput value={p.domain} onChange={(v) => set({ domain: v.trim() })} placeholder="<sous-domaine>.<votre-domaine>" mono invalid={!domainOk} />
      </Field>

      <Field
        label="Clé publique du serveur"
        right={
          <span className={cn("tabular text-[0.7rem] font-semibold", keyOk ? "text-ok" : keyLen ? "text-warn" : "text-muted")}>
            {keyLen}/64 {keyOk && "✓"}
          </span>
        }
        hint="64 caractères hexadécimaux — contenu du fichier server.pub généré par « dnstt-server -gen-key ». Authentifie le serveur (Noise_NK)."
        error={keyLen > 0 && !keyOk ? "Format attendu : 64 caractères 0-9 / a-f, sans espace ni deux-points" : undefined}
      >
        <div className="flex gap-2">
          <TextInput value={p.pubkey} onChange={(v) => set({ pubkey: v.replace(/\s/g, "") })} placeholder="64 caractères hexadécimaux" mono invalid={keyLen > 0 && !keyOk} />
          <button
            type="button"
            className="btn btn-icon shrink-0"
            title="Coller"
            onClick={async () => {
              try {
                const t = (await navigator.clipboard.readText()).replace(/\s/g, "");
                set({ pubkey: t });
              } catch {
                toast("Collage bloqué par le navigateur : utilisez Ctrl+V", "warn");
              }
            }}
          >
            <ClipboardPaste size={16} />
          </button>
        </div>
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Port local de dnstt-client" hint={`LOCALADDR = 127.0.0.1:${p.localPort} — le client SSH s'y connecte.`}>
          <NumInput value={p.localPort} onChange={(v) => set({ localPort: v })} min={1024} max={65535} />
        </Field>
        <Field label="Empreinte TLS (uTLS)" hint={tlsRelevant ? "Camoufle le handshake TLS en DoH / DoT (option -utls)." : "Inutile : tous les résolveurs actifs sont en UDP."}>
          <SelectInput
            value={utlsPreset ? p.utls : "__custom"}
            onChange={(v) => set({ utls: v === "__custom" ? "3*Firefox,2*Chrome,1*iOS" : v })}
            options={[...UTLS_PRESETS, { v: "__custom", l: "Distribution personnalisée…" }]}
          />
          {!utlsPreset && <input className="input mono mt-2 text-[0.8rem]" value={p.utls} onChange={(e) => set({ utls: e.target.value })} placeholder="3*Firefox,2*Chrome,1*iOS" />}
        </Field>
      </div>

      <div className="r-ctl border border-line bg-surface2/50 p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <div className="label">MTU DNS (taille max. de la charge UDP)</div>
            <div className="mt-0.5 text-xs text-muted">Doit correspondre à l'option -mtu du serveur. Réduisez-le si le résolveur tronque ou renvoie FORMERR.</div>
          </div>
          <div className="w-28 shrink-0">
            <NumInput value={p.mtu} onChange={(v) => set({ mtu: v })} min={296} max={1400} />
          </div>
        </div>
        <Range value={Math.min(1400, Math.max(512, p.mtu))} min={512} max={1400} step={4} onChange={(v) => set({ mtu: v })} format={(v) => `${v} o`} />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {[512, 900, 1232].map((m) => (
            <button key={m} className={cn("btn btn-sm", p.mtu === m && "!border-accent !text-accent")} onClick={() => set({ mtu: m })}>
              {m}
              {m === 1232 && <span className="text-[0.65rem] text-muted">défaut</span>}
              {m === 512 && <span className="text-[0.65rem] text-muted">compat.</span>}
            </button>
          ))}
        </div>
        <div className="mt-3">
          <Toggle
            checked={p.autoMtu}
            onChange={(v) => set({ autoMtu: v })}
            label="Détection automatique du MTU"
            desc="Sonde 512 → 900 → 1232 sur le résolveur et retient la plus grande taille stable."
          />
        </div>
      </div>

      <div className="r-ctl border border-line bg-surface2/50 p-4">
        <div className="mb-3 flex items-center gap-2">
          <Gauge size={16} className="text-accent" />
          <span className="text-sm font-semibold">Capacité estimée par paquet DNS</span>
          <Badge tone="muted">estimation</Badge>
        </div>
        <div className="mb-1.5 flex justify-between text-[0.7rem] text-muted">
          <span>Budget du nom de requête (255 o)</span>
          <span>domaine : {cap.domainWire} o · charge : ~{cap.rawUp} o</span>
        </div>
        <div className="flex h-3 overflow-hidden rounded-full bg-fg/10">
          <div className="bg-accent2 transition-all duration-500" style={{ width: `${(cap.domainWire / 255) * 100}%` }} />
          <div className="bg-accent transition-all duration-500" style={{ width: `${((255 - cap.domainWire) / 255) * 100}%`, opacity: 0.85 }} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div>
            <div className="label">↑ Montée utile / requête</div>
            <div className="tabular mt-0.5 text-lg font-bold text-accent2">≈ {cap.up} o</div>
          </div>
          <div>
            <div className="label">↓ Descente utile / réponse</div>
            <div className="tabular mt-0.5 text-lg font-bold text-accent">≈ {cap.down} o</div>
          </div>
        </div>
        <p className="mt-2 text-[0.7rem] leading-snug text-muted">Après surcoût KCP (24 o), smux (8 o) et Noise (16 o). La montée dépend surtout de la longueur du domaine : chaque caractère gagné est de la vitesse gagnée.</p>
      </div>
    </div>
  );
}

/* ================================= Résolveurs ================================= */
function parseBulk(text: string): Resolver[] {
  const out: Resolver[] = [];
  for (const raw of text.split(/[\n,;]+/)) {
    const s = raw.trim();
    if (!s || s.startsWith("#")) continue;
    let t: Transport = "udp";
    let a = s;
    if (/^https:\/\//i.test(s)) t = "doh";
    else {
      const m = /:(\d+)$/.exec(s);
      if (!m) a = `${s}:53`;
      else if (m[1] === "853") t = "dot";
    }
    const r = newResolver(t);
    r.address = a;
    out.push(r);
  }
  return out;
}

function ResolversTab({ p, set }: { p: Profile; set: SetFn }) {
  const [probe, setProbe] = useState<Record<string, { busy: boolean; res?: ProbeResult }>>({});
  const [bulk, setBulk] = useState("");
  const [showBulk, setShowBulk] = useState(false);

  const patch = (id: string, pt: Partial<Resolver>) => set({ resolvers: p.resolvers.map((r) => (r.id === id ? { ...r, ...pt } : r)) });
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= p.resolvers.length) return;
    const a = [...p.resolvers];
    [a[i], a[j]] = [a[j], a[i]];
    set({ resolvers: a });
  };
  const test = async (r: Resolver) => {
    if (r.transport !== "doh") {
      setProbe((s) => ({ ...s, [r.id]: { busy: false, res: { ok: false, message: `${TRANSPORTS[r.transport].label} : un navigateur ne peut pas ouvrir ce type de socket. Le moteur natif le sonde à la connexion.` } } }));
      return;
    }
    setProbe((s) => ({ ...s, [r.id]: { busy: true } }));
    const res = await probeDoh(r.address.trim(), p.domain.trim() || "example.com");
    setProbe((s) => ({ ...s, [r.id]: { busy: false, res } }));
  };

  return (
    <div className="space-y-5">
      <div className="r-ctl flex gap-3 border border-accent/25 bg-accent/8 p-3.5 text-xs leading-relaxed">
        <Info size={16} className="mt-0.5 shrink-0 text-accent" />
        <p>
          <b>Aucun résolveur n'est préenregistré : saisissez les vôtres.</b> dnstt-client utilise un seul transport par instance (<span className="mono">-doh</span>, <span className="mono">-dot</span> ou <span className="mono">-udp</span>) ; en ajoutant plusieurs résolveurs, le moteur
          bascule, répartit la charge ou choisit le plus rapide. Le résolveur doit pouvoir joindre votre serveur de noms et supporter des réponses EDNS0 assez grandes.
        </p>
      </div>

      <div>
        <div className="label mb-1.5">Stratégie multi-résolveurs</div>
        <Segmented<Strategy>
          value={p.strategy}
          onChange={(v) => set({ strategy: v })}
          options={[
            { v: "failover", l: "Bascule auto" },
            { v: "fastest", l: "Plus rapide" },
            { v: "roundrobin", l: "Répartition" },
          ]}
        />
        <p className="mt-1.5 text-xs text-muted">
          {{ failover: "Utilise le premier résolveur actif ; bascule vers le suivant après plusieurs échecs consécutifs.", fastest: "Sonde régulièrement chaque résolveur et passe sur celui qui répond le plus vite (latence minimale).", roundrobin: "Répartit les requêtes entre tous les résolveurs pour augmenter le débit et lisser les pertes." }[p.strategy]}
        </p>
      </div>

      <div className="space-y-3">
        {p.resolvers.length === 0 && (
          <div className="r-ctl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
            <Radar size={28} className="mx-auto mb-2 opacity-60" />
            Aucun résolveur. Ajoutez un résolveur DoH, DoT ou UDP ci-dessous.
          </div>
        )}
        {p.resolvers.map((r, i) => {
          const ok = r.address.trim() === "" || isValidResolverAddress(r.transport, r.address);
          const pr = probe[r.id];
          return (
            <div key={r.id} className={cn("r-ctl border bg-surface2/50 p-3 transition-opacity", r.enabled ? "border-line" : "border-line opacity-60")}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="tabular grid h-6 w-6 place-items-center rounded-full bg-accent/15 text-[0.7rem] font-bold text-accent">{i + 1}</span>
                <Segmented<Transport>
                  className="!p-0.5"
                  value={r.transport}
                  onChange={(v) => patch(r.id, { transport: v })}
                  options={[
                    { v: "doh", l: "DoH" },
                    { v: "dot", l: "DoT" },
                    { v: "udp", l: "UDP" },
                  ]}
                />
                {!TRANSPORTS[r.transport].secure && <Badge tone="warn">non chiffré</Badge>}
                <div className="ml-auto flex items-center gap-1">
                  <button className="btn btn-icon btn-sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Monter"><ArrowUp size={14} /></button>
                  <button className="btn btn-icon btn-sm" disabled={i === p.resolvers.length - 1} onClick={() => move(i, 1)} aria-label="Descendre"><ArrowDown size={14} /></button>
                  <button className={cn("btn btn-sm", r.enabled && "!border-ok/50 !text-ok")} onClick={() => patch(r.id, { enabled: !r.enabled })}>{r.enabled ? "Actif" : "Inactif"}</button>
                  <button className="btn btn-icon btn-sm btn-danger" onClick={() => set({ resolvers: p.resolvers.filter((x) => x.id !== r.id) })} aria-label="Supprimer"><Trash2 size={14} /></button>
                </div>
              </div>
              <div className="mt-2.5 grid gap-2 sm:grid-cols-[1fr_11rem_auto]">
                <div>
                  <TextInput value={r.address} onChange={(v) => patch(r.id, { address: v.trim() })} placeholder={TRANSPORTS[r.transport].placeholder} mono invalid={!ok} />
                  <p className={cn("mt-1 text-[0.7rem]", ok ? "text-muted" : "text-bad")}>{ok ? TRANSPORTS[r.transport].hint : `Adresse ${TRANSPORTS[r.transport].label} invalide`}</p>
                </div>
                <TextInput value={r.label} onChange={(v) => patch(r.id, { label: v })} placeholder="Nom (facultatif)" />
                <button className="btn" disabled={!r.address.trim() || !ok || pr?.busy} onClick={() => test(r)}>
                  {pr?.busy ? <span className="spin inline-block h-3.5 w-3.5 rounded-full border-2 border-current border-t-transparent" /> : <Radar size={14} />}
                  Tester
                </button>
              </div>
              {pr?.res && (
                <div className={cn("mt-2 flex items-start gap-2 text-xs", pr.res.ok ? "text-ok" : "text-warn")}>
                  {pr.res.ok ? <Check size={14} className="mt-0.5 shrink-0" /> : <TriangleAlert size={14} className="mt-0.5 shrink-0" />}
                  <span>{pr.res.ms !== undefined && <b className="tabular">{fmtMs(pr.res.ms)} · </b>}{pr.res.message}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2">
        {(["doh", "dot", "udp"] as Transport[]).map((t) => (
          <button key={t} className="btn" onClick={() => set({ resolvers: [...p.resolvers, newResolver(t)] })}>
            <Plus size={15} /> Résolveur {TRANSPORTS[t].label}
          </button>
        ))}
        <button className="btn" onClick={() => setShowBulk((s) => !s)}>
          <FileInput size={15} /> Coller une liste
        </button>
      </div>

      {showBulk && (
        <div className="r-ctl pop-in border border-line bg-surface2/50 p-3">
          <div className="label mb-1.5">Un résolveur par ligne</div>
          <textarea
            className="input mono min-h-28 text-[0.78rem]"
            value={bulk}
            onChange={(e) => setBulk(e.target.value)}
            placeholder={"https://<résolveur>/dns-query\n<hôte>:853\n<IP>:53\n<IP>"}
          />
          <p className="mt-1.5 text-xs text-muted">Détection auto : https:// → DoH · port 853 → DoT · sinon UDP (port 53 par défaut).</p>
          <div className="mt-2 flex gap-2">
            <button
              className="btn btn-primary btn-sm"
              onClick={() => {
                const rs = parseBulk(bulk);
                if (rs.length) {
                  set({ resolvers: [...p.resolvers, ...rs] });
                  setBulk("");
                  setShowBulk(false);
                }
              }}
            >
              <Plus size={14} /> Ajouter {parseBulk(bulk).length || ""}
            </button>
            <button className="btn btn-sm" onClick={() => setShowBulk(false)}>Annuler</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ==================================== SSH ==================================== */
function SshTab({ p, set }: { p: Profile; set: SetFn }) {
  return (
    <div className="space-y-5">
      <div className="r-ctl flex gap-3 border border-accent/25 bg-accent/8 p-3.5 text-xs leading-relaxed">
        <Info size={16} className="mt-0.5 shrink-0 text-accent" />
        <p>
          La session SSH ne sort jamais en direct : elle est ouverte sur <span className="mono">127.0.0.1:{p.localPort}</span> (dnstt-client) puis acheminée par le tunnel DNS jusqu'au <span className="mono">sshd</span> distant (upstream du dnstt-server).
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
        <Field label="Hôte SSH (serveur)" hint="Nom ou IP du serveur. Sert d'alias de clé d'hôte (HostKeyAlias) pour la vérification.">
          <TextInput value={p.sshHost} onChange={(v) => set({ sshHost: v.trim() })} placeholder="<hôte ou IP du serveur>" mono />
        </Field>
        <Field label="Port SSH" hint="Upstream du serveur">
          <NumInput value={p.sshPort} onChange={(v) => set({ sshPort: v })} min={1} max={65535} />
        </Field>
      </div>

      <Field label="Nom d'utilisateur">
        <TextInput value={p.sshUser} onChange={(v) => set({ sshUser: v.trim() })} placeholder="<utilisateur SSH>" mono />
      </Field>

      <div>
        <div className="label mb-1.5">Authentification</div>
        <Segmented
          value={p.authType}
          onChange={(v) => set({ authType: v })}
          options={[
            { v: "password" as const, l: <span className="flex items-center justify-center gap-1.5"><Lock size={13} /> Mot de passe</span> },
            { v: "key" as const, l: <span className="flex items-center justify-center gap-1.5"><KeyRound size={13} /> Clé privée</span> },
          ]}
        />
      </div>

      {p.authType === "password" ? (
        <Field label="Mot de passe SSH">
          <SecretInput value={p.sshPassword} onChange={(v) => set({ sshPassword: v })} placeholder="••••••••" />
        </Field>
      ) : (
        <Field label="Clé privée OpenSSH" hint="Collez la clé complète (-----BEGIN … PRIVATE KEY-----). Elle reste stockée localement.">
          <textarea className="input mono min-h-32 text-[0.72rem]" value={p.sshKey} onChange={(e) => set({ sshKey: e.target.value })} placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" spellCheck={false} />
        </Field>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Chiffrement" hint="ChaCha20 est plus rapide sur les téléphones sans accélération AES.">
          <SelectInput value={p.cipher} onChange={(v) => set({ cipher: v })} options={CIPHERS} />
        </Field>
        <Field label="Délai de connexion" hint="Temps max. pour joindre le sshd à travers le tunnel (ConnectTimeout).">
          <NumInput value={p.connectTimeout} onChange={(v) => set({ connectTimeout: v })} min={5} max={120} unit="s" />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Keep-alive SSH" hint="ServerAliveInterval : maintient la session et détecte une coupure.">
          <NumInput value={p.keepAlive} onChange={(v) => set({ keepAlive: v })} min={2} max={120} unit="s" />
        </Field>
        <Field label="Échecs keep-alive tolérés" hint="ServerAliveCountMax avant de déclarer le lien mort.">
          <NumInput value={p.keepAliveMax} onChange={(v) => set({ keepAliveMax: v })} min={1} max={20} />
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Toggle checked={p.compression} onChange={(v) => set({ compression: v })} label="Compression SSH (-C)" desc="Utile sur le texte / HTTP ; réduit le volume à faire passer dans le DNS." />
        <Toggle checked={p.tcpNoDelay} onChange={(v) => set({ tcpNoDelay: v })} label="TCP_NODELAY" desc="Désactive l'algorithme de Nagle : moins de latence sur les petits paquets." />
      </div>
    </div>
  );
}

/* ============================ Vitesse & stabilité ============================ */
function PerfTab({ p, set }: { p: Profile; set: SetFn }) {
  const cap = capacity(p.domain, p.mtu);
  const tips: { tone: "ok" | "warn"; text: string }[] = [];
  if (p.domain && cap.up < 60) tips.push({ tone: "warn", text: `Domaine long : seulement ≈ ${cap.up} o de charge montante par requête. Utilisez un sous-domaine plus court.` });
  if (p.resolvers.filter((r) => r.enabled).length < 2) tips.push({ tone: "warn", text: "Ajoutez un second résolveur : la bascule automatique évite les coupures." });
  if (p.resolvers.some((r) => r.enabled && r.transport === "udp") && p.resolvers.some((r) => r.enabled && r.transport !== "udp"))
    tips.push({ tone: "ok", text: "Mélange UDP + DoH/DoT : l'UDP est souvent le plus rapide, le chiffré sert de secours." });
  if (p.mtu > 1232) tips.push({ tone: "warn", text: "MTU > 1232 : risque de troncature / FORMERR sur de nombreux résolveurs." });
  if (p.mtu <= 600) tips.push({ tone: "warn", text: "MTU très bas : fiable mais débit réduit. Essayez 900 si le résolveur le supporte." });
  if (!p.tcpNoDelay) tips.push({ tone: "warn", text: "TCP_NODELAY est désactivé : la latence des petites requêtes augmentera." });
  if (p.keepAlive > 30) tips.push({ tone: "warn", text: "Keep-alive long : une coupure silencieuse sera détectée tard." });
  if (!p.autoReconnect) tips.push({ tone: "warn", text: "Reconnexion automatique désactivée." });
  if (tips.length === 0) tips.push({ tone: "ok", text: "Aucun point faible détecté dans la configuration." });

  return (
    <div className="space-y-5">
      <div>
        <div className="label mb-2">Préréglages d'optimisation</div>
        <div className="grid gap-3 md:grid-cols-3">
          {PRESETS.map((pr) => {
            const Icon = pr.id === "latency" ? Rocket : pr.id === "speed" ? Gauge : ShieldCheck;
            return (
              <button key={pr.id} onClick={() => set(pr.patch)} className="r-ctl group border border-line bg-surface2/50 p-3.5 text-left transition-all hover:-translate-y-0.5 hover:border-accent/60">
                <span className="r-sm mb-2 grid h-9 w-9 place-items-center bg-accent/15 text-accent transition-transform group-hover:scale-110"><Icon size={18} /></span>
                <div className="text-sm font-semibold">{pr.label}</div>
                <div className="mt-0.5 text-xs leading-snug text-muted">{pr.desc}</div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="r-ctl border border-line bg-surface2/50 p-4">
        <div className="label">Sessions dnstt parallèles</div>
        <p className="mb-3 mt-0.5 text-xs text-muted">Chaque session a son propre ID client, sa session KCP et smux ; les flux sont répartis en tourniquet. Multiplie le débit… mais aussi le nombre de requêtes DNS et de connexions SSH.</p>
        <Range value={p.sessions} min={1} max={4} onChange={(v) => set({ sessions: v })} format={(v) => `${v} session${v > 1 ? "s" : ""}`} />
        {p.sessions > 1 && (
          <div className="mt-2 flex items-center gap-2 text-xs text-warn">
            <TriangleAlert size={14} /> Un compte SSH limité à un appareil refusera les connexions supplémentaires.
          </div>
        )}
      </div>

      <div className="r-ctl border border-line bg-surface2/50 p-4">
        <div className="label">Surveillance des résolveurs</div>
        <div className="mt-3 grid gap-5 sm:grid-cols-2">
          <div>
            <div className="mb-1 text-xs text-muted">Intervalle des sondes de santé</div>
            <Range value={p.healthInterval} min={2} max={60} onChange={(v) => set({ healthInterval: v })} format={(v) => `${v} s`} />
          </div>
          <div>
            <div className="mb-1 text-xs text-muted">Échecs avant bascule</div>
            <Range value={p.failThreshold} min={1} max={10} onChange={(v) => set({ failThreshold: v })} format={(v) => `${v}`} />
          </div>
        </div>
      </div>

      <div>
        <div className="label mb-2">Reconnexion automatique</div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Toggle checked={p.autoReconnect} onChange={(v) => set({ autoReconnect: v })} label="Reconnexion automatique" desc="Relance le tunnel dès que la session tombe." />
          <Toggle checked={p.networkChange} onChange={(v) => set({ networkChange: v })} label="Reconnecter au changement de réseau" desc="Wi-Fi ↔ données mobiles : nouvelle session immédiate." />
          <Toggle checked={p.backoff} onChange={(v) => set({ backoff: v })} label="Délai progressif (backoff)" desc="Espace les tentatives pour ne pas saturer les résolveurs." />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Délai initial"><NumInput value={p.retryDelay} onChange={(v) => set({ retryDelay: v })} min={1} max={120} unit="s" /></Field>
            <Field label="Essais max."><NumInput value={p.maxRetries} onChange={(v) => set({ maxRetries: v })} min={0} max={999} /></Field>
          </div>
        </div>
        <p className="mt-2 text-xs text-muted">Essais max. à 0 = illimité.</p>
      </div>

      <div className="r-ctl border border-line bg-surface2/50 p-4">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><Zap size={15} className="text-accent" /> Analyse de votre configuration</div>
        <ul className="space-y-1.5">
          {tips.map((t, i) => (
            <li key={i} className="flex items-start gap-2 text-xs leading-snug">
              {t.tone === "ok" ? <Check size={14} className="mt-0.5 shrink-0 text-ok" /> : <TriangleAlert size={14} className="mt-0.5 shrink-0 text-warn" />}
              <span>{t.text}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ================================ Réseau local ================================ */
function LocalTab({ p, set }: { p: Profile; set: SetFn }) {
  return (
    <div className="space-y-5">
      <div>
        <div className="label mb-1.5">Mode d'exposition</div>
        <Segmented
          value={p.mode}
          onChange={(v) => set({ mode: v })}
          options={[
            { v: "vpn" as const, l: "VPN système (TUN → SOCKS5)" },
            { v: "proxy" as const, l: "Proxy SOCKS5 local seul" },
          ]}
        />
        <p className="mt-1.5 text-xs text-muted">
          {p.mode === "vpn" ? "Tout le trafic de l'appareil est capturé par une interface TUN et envoyé dans le SOCKS5 du client SSH." : "Seul le SOCKS5 local est ouvert ; configurez vos applications pour l'utiliser."}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Interface d'écoute SOCKS5" hint="127.0.0.1 = appareil uniquement ; 0.0.0.0 = partage au réseau local.">
          <SelectInput value={p.socksListen} onChange={(v) => set({ socksListen: v })} options={[{ v: "127.0.0.1", l: "127.0.0.1 (local)" }, { v: "0.0.0.0", l: "0.0.0.0 (partage LAN)" }]} />
        </Field>
        <Field label="Port SOCKS5 (ssh -D)">
          <NumInput value={p.socksPort} onChange={(v) => set({ socksPort: v })} min={1024} max={65535} invalid={p.socksPort === p.localPort} />
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Toggle checked={p.remoteDns} onChange={(v) => set({ remoteDns: v })} label="Résolution DNS via le tunnel" desc="Les noms sont résolus côté serveur (socks5h) : pas de fuite DNS." />
        {p.mode === "vpn" && (
          <Toggle checked={p.excludeResolvers} onChange={(v) => set({ excludeResolvers: v })} label="Exclure les résolveurs du VPN" desc="Anti-boucle : les paquets DNSTT ne repassent pas dans le tunnel." />
        )}
      </div>

      {p.mode === "vpn" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="MTU de l'interface TUN" hint="1500 par défaut ; baissez à 1280–1400 si des sites se chargent mal.">
            <NumInput value={p.tunMtu} onChange={(v) => set({ tunMtu: v })} min={576} max={1500} />
          </Field>
          {p.remoteDns && (
            <Field label="Serveur DNS (joint via le tunnel)" hint="Adresse du DNS que le serveur SSH peut atteindre.">
              <TextInput value={p.dnsServer} onChange={(v) => set({ dnsServer: v.trim() })} placeholder="<IP du DNS>" mono />
            </Field>
          )}
        </div>
      )}
    </div>
  );
}

/* ============================== Aperçu / validation ============================== */
function Preview({ p }: { p: Profile }) {
  const { issues } = useStore();
  const cmd = buildCommands(p);
  const [server, setServer] = useState(false);
  const errors = issues.filter((i) => i.level === "error");
  const { setTab } = useStore();
  const Block = ({ title, text }: { title: string; text: string }) => (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="label">{title}</span>
        <CopyButton text={text} />
      </div>
      <pre className="mono scroll-thin r-sm overflow-x-auto whitespace-pre-wrap break-all border border-line bg-bg/60 p-2.5 text-[0.7rem] leading-relaxed">{text}</pre>
    </div>
  );
  return (
    <div className="space-y-[var(--gap)]">
      <Card title="Validation" icon={<ShieldCheck size={16} />} sub={errors.length ? `${errors.length} champ(s) à corriger` : "Profil prêt à connecter"}>
        {issues.length === 0 ? (
          <div className="flex items-center gap-2 text-sm text-ok"><Check size={16} /> Tous les champs obligatoires sont valides.</div>
        ) : (
          <ul className="space-y-1.5">
            {issues.map((i, k) => (
              <li key={k}>
                <button onClick={() => setTab(i.tab)} className="flex w-full items-start gap-2 rounded-lg px-1.5 py-1 text-left text-xs leading-snug hover:bg-surface2">
                  <span className={cn("mt-1 h-2 w-2 shrink-0 rounded-full", i.level === "error" ? "bg-bad" : "bg-warn")} />
                  {i.message}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="Commandes équivalentes" icon={<Terminal size={16} />} sub="Exactement ce que le moteur exécute">
        <div className="space-y-3">
          <Block title="1 · dnstt-client" text={cmd.dnstt} />
          <Block title="2 · client SSH" text={cmd.ssh} />
          <button className="btn btn-sm w-full" onClick={() => setServer((s) => !s)}>
            <Globe size={14} /> {server ? "Masquer" : "Afficher"} la commande serveur
          </button>
          {server && (
            <div className="pop-in space-y-2">
              <Block title="Côté serveur (référence)" text={cmd.server} />
              <p className="text-[0.7rem] leading-snug text-muted">Le serveur doit être joignable en UDP 53 (redirigé vers le port d'écoute) et <span className="mono">AllowTcpForwarding yes</span> dans sshd_config.</p>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

/* ================================== Page ================================== */
export default function Profiles() {
  const { profiles, active, setActive, updateProfile, addProfile, duplicateProfile, deleteProfile, importProfile, tab, setTab, issues, snap } = useStore();
  const [io, setIo] = useState<"none" | "export" | "import">("none");
  const [text, setText] = useState("");
  const [withSecrets, setWithSecrets] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const p = active;
  const set: SetFn = (patch) => updateProfile(p.id, patch);
  const locked = snap.phase !== "idle" && snap.profileId === p.id;

  const exportJson = (secrets: boolean) => {
    const { id: _id, ...rest } = p;
    void _id;
    const o = { ...rest, resolvers: p.resolvers.map(({ id: _r, ...r }) => (void _r, r)), sshPassword: secrets ? p.sshPassword : "", sshKey: secrets ? p.sshKey : "" };
    return JSON.stringify(o, null, 2);
  };

  const body: Record<Tab, ReactNode> = {
    dnstt: <DnsttTab p={p} set={set} />,
    resolvers: <ResolversTab p={p} set={set} />,
    ssh: <SshTab p={p} set={set} />,
    perf: <PerfTab p={p} set={set} />,
    local: <LocalTab p={p} set={set} />,
  };

  return (
    <div className="page-enter grid gap-[var(--gap)] xl:grid-cols-[17rem_minmax(0,1fr)] 2xl:grid-cols-[17rem_minmax(0,1fr)_23rem]">
      {/* Liste des profils */}
      <div className="space-y-[var(--gap)]">
        <Card title="Profils" icon={<Binary size={16} />} action={<button className="btn btn-sm btn-primary" onClick={addProfile}><Plus size={14} /> Nouveau</button>}>
          <div className="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 xl:flex-col xl:overflow-visible">
            {profiles.map((pf) => (
              <button
                key={pf.id}
                onClick={() => setActive(pf.id)}
                className={cn(
                  "r-ctl min-w-[10rem] border px-3 py-2.5 text-left transition-all xl:min-w-0",
                  pf.id === p.id ? "border-accent/70 bg-accent/12" : "border-line bg-surface2/50 hover:border-accent/40"
                )}
              >
                <div className="truncate text-sm font-semibold">{pf.name || "Sans nom"}</div>
                <div className="mono mt-0.5 truncate text-[0.68rem] text-muted">{pf.domain || "domaine non défini"}</div>
                <div className="mt-1 flex items-center gap-1.5 text-[0.65rem] text-muted">
                  <span className="rounded bg-fg/10 px-1">{pf.resolvers.filter((r) => r.enabled).length} résolv.</span>
                  {snap.phase !== "idle" && snap.profileId === pf.id && <Badge tone="ok">en cours</Badge>}
                </div>
              </button>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button className="btn btn-sm" onClick={() => duplicateProfile(p.id)}><Copy size={13} /> Dupliquer</button>
            <button className="btn btn-sm btn-danger" disabled={locked} onClick={() => deleteProfile(p.id)}><Trash2 size={13} /> Supprimer</button>
            <button className="btn btn-sm" onClick={() => { setText(exportJson(withSecrets)); setIo(io === "export" ? "none" : "export"); }}><Upload size={13} /> Exporter</button>
            <button className="btn btn-sm" onClick={() => { setText(""); setErr(null); setIo(io === "import" ? "none" : "import"); }}><Download size={13} /> Importer</button>
          </div>
          {io !== "none" && (
            <div className="pop-in mt-3 space-y-2">
              {io === "export" && (
                <label className="flex items-center gap-2 text-xs text-muted">
                  <input type="checkbox" checked={withSecrets} onChange={(e) => { setWithSecrets(e.target.checked); setText(exportJson(e.target.checked)); }} className="accent-[var(--accent)]" />
                  Inclure mot de passe / clé privée
                </label>
              )}
              <textarea className="input mono min-h-36 text-[0.68rem]" value={text} onChange={(e) => setText(e.target.value)} readOnly={io === "export"} placeholder="Collez le JSON d'un profil…" spellCheck={false} />
              {err && <div className="text-xs text-bad">{err}</div>}
              {io === "export" ? (
                <CopyButton text={text} label="Copier le JSON" className="w-full" />
              ) : (
                <button className="btn btn-primary btn-sm w-full" onClick={() => { const e = importProfile(text); setErr(e); if (!e) setIo("none"); }}>Importer ce profil</button>
              )}
            </div>
          )}
        </Card>
      </div>

      {/* Éditeur */}
      <div className="min-w-0 space-y-[var(--gap)]">
        <Card className="!p-0">
          <div className="scroll-thin flex gap-1 overflow-x-auto border-b border-line p-2">
            {TABS.map((t) => {
              const n = issues.filter((i) => i.tab === t.id && i.level === "error").length;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={cn(
                    "r-ctl relative flex shrink-0 items-center gap-2 px-3.5 py-2 text-[0.82rem] font-semibold transition-all",
                    tab === t.id ? "bg-accent text-ink shadow-md" : "text-muted hover:bg-surface2 hover:text-fg"
                  )}
                >
                  <t.icon size={15} />
                  {t.label}
                  {n > 0 && <span className="grid h-4 min-w-4 place-items-center rounded-full bg-bad px-1 text-[0.6rem] font-bold text-white">{n}</span>}
                </button>
              );
            })}
          </div>
          <div className="p-[var(--pad)]">
            {locked && (
              <div className="r-ctl mb-4 flex items-center gap-2 border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn">
                <TriangleAlert size={14} /> Tunnel en cours : les modifications s'appliqueront après « Reconnecter ».
              </div>
            )}
            <div key={tab} className="page-enter">{body[tab]}</div>
          </div>
        </Card>
      </div>

      <div className="min-w-0 xl:col-start-2 2xl:col-start-3">
        <Preview p={p} />
      </div>
    </div>
  );
}
