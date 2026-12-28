import { fmtClock } from "../lib/format";
import type { LogLine } from "../lib/engine";
import { cn } from "../utils/cn";

const LEVEL_COLOR: Record<LogLine["level"], string> = {
  debug: "text-muted",
  info: "text-fg",
  ok: "text-ok",
  warn: "text-warn",
  error: "text-bad",
};

const TAG_COLOR: Record<string, string> = {
  APP: "bg-fg/10 text-fg",
  DNSTT: "bg-accent/15 text-accent",
  NOISE: "bg-accent2/15 text-accent2",
  KCP: "bg-warn/15 text-warn",
  SSH: "bg-ok/15 text-ok",
  TUN: "bg-accent2/15 text-accent2",
  SANTÉ: "bg-fg/10 text-muted",
};

export function LogRow({ l }: { l: LogLine }) {
  return (
    <div className="flex items-start gap-2 py-[3px] leading-snug">
      <span className="tabular shrink-0 text-muted/80">{fmtClock(l.t)}</span>
      <span className={cn("shrink-0 rounded px-1.5 text-[0.65rem] font-bold leading-[1.1rem]", TAG_COLOR[l.tag] ?? "bg-fg/10")}>{l.tag}</span>
      <span className={cn("min-w-0 break-words", LEVEL_COLOR[l.level])}>{l.msg}</span>
    </div>
  );
}
