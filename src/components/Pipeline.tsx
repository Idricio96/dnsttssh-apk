import { Check, Globe, KeyRound, Layers, Network, ShieldCheck, Terminal, X } from "lucide-react";
import { STAGES, type StageStatus } from "../lib/engine";
import { cn } from "../utils/cn";

const ICONS = [ShieldCheck, Globe, KeyRound, Layers, Terminal, Network];

export function Pipeline({ stages }: { stages: StageStatus[] }) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
      {STAGES.map((s, i) => {
        const st = stages[i];
        const Icon = ICONS[i];
        return (
          <div key={s.id} className="min-w-0">
            <div className="relative mb-2.5 h-1.5 overflow-hidden rounded-full bg-fg/10">
              <div
                className={cn(
                  "absolute inset-y-0 left-0 rounded-full transition-all duration-700",
                  st === "done" && "w-full bg-accent",
                  st === "active" && "w-full",
                  st === "error" && "w-full bg-bad",
                  st === "pending" && "w-0"
                )}
                style={
                  st === "active"
                    ? {
                        background: "linear-gradient(90deg, transparent, var(--accent), var(--accent2), transparent)",
                        backgroundSize: "200% 100%",
                        animation: "shimmer 1.1s linear infinite",
                      }
                    : undefined
                }
              />
            </div>
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "r-sm grid h-8 w-8 shrink-0 place-items-center transition-all duration-500",
                  st === "done" && "bg-accent text-ink",
                  st === "active" && "bg-accent/20 text-accent ring-1 ring-accent/60",
                  st === "error" && "bg-bad/20 text-bad",
                  st === "pending" && "bg-surface2 text-muted"
                )}
              >
                {st === "done" ? <Check size={16} strokeWidth={3} /> : st === "error" ? <X size={16} /> : <Icon size={16} className={cn(st === "active" && "blink")} />}
              </span>
              <div className="min-w-0">
                <div className={cn("truncate text-[0.8rem] font-semibold leading-tight", st === "pending" && "text-muted")}>{s.label}</div>
                <div className="truncate text-[0.65rem] leading-tight text-muted">{s.detail}</div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
