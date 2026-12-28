import { Power } from "lucide-react";
import type { Phase } from "../lib/engine";
import { cn } from "../utils/cn";

export function PowerButton({ phase, onClick, size = 176 }: { phase: Phase; onClick: () => void; size?: number }) {
  const connected = phase === "connected";
  const busy = phase === "connecting" || phase === "reconnecting" || phase === "disconnecting";
  const error = phase === "error";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={connected ? "Déconnecter" : "Connecter"}
      className="group relative grid place-items-center rounded-full outline-none"
      style={{ width: size, height: size }}
    >
      {connected &&
        [0, 1, 2].map((i) => (
          <span
            key={i}
            className="pointer-events-none absolute inset-0 rounded-full border border-accent"
            style={{ animation: `ring 3.6s ease-out ${i * 1.2}s infinite` }}
          />
        ))}

      {busy && (
        <span
          className="spin pointer-events-none absolute -inset-2 rounded-full"
          style={{
            background: "conic-gradient(from 0deg, transparent 0 55%, var(--accent2) 80%, var(--accent) 100%)",
            WebkitMask: "radial-gradient(farthest-side, transparent calc(100% - 5px), #000 calc(100% - 4px))",
            mask: "radial-gradient(farthest-side, transparent calc(100% - 5px), #000 calc(100% - 4px))",
            animationDuration: "1.1s",
          }}
        />
      )}

      <span
        className={cn(
          "absolute inset-0 rounded-full border-2 transition-all duration-500",
          connected ? "border-accent/70" : error ? "border-bad/70" : "border-line group-hover:border-accent/50"
        )}
        style={connected ? { boxShadow: "0 0 60px -10px var(--accent), inset 0 0 40px -18px var(--accent)" } : undefined}
      />

      <span
        className={cn(
          "relative grid place-items-center rounded-full transition-all duration-500 group-active:scale-95",
          connected ? "text-ink" : error ? "bg-bad/15 text-bad" : "bg-surface2 text-muted group-hover:text-accent"
        )}
        style={{
          width: size * 0.78,
          height: size * 0.78,
          background: connected ? "linear-gradient(145deg, var(--accent), color-mix(in oklab, var(--accent) 55%, var(--accent2)))" : undefined,
          animation: connected ? "breathe 3.2s ease-in-out infinite" : undefined,
        }}
      >
        <Power size={size * 0.3} strokeWidth={2.4} className={cn(busy && "blink")} />
      </span>
    </button>
  );
}
