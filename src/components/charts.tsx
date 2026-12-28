import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { cn } from "../utils/cn";

/* --------------------------------- utilitaires --------------------------------- */

export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export function niceCeil(v: number): number {
  if (!isFinite(v) || v <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / exp;
  const n = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return n * exp;
}

/** Courbe monotone (Fritsch–Butland) : lisse sans dépassement. */
export function monotonePath(pts: [number, number][]): string {
  const n = pts.length;
  if (n === 0) return "";
  if (n === 1) return `M${pts[0][0]},${pts[0][1]}`;
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1][0] - pts[i][0] || 1e-6;
    m[i] = (pts[i + 1][1] - pts[i][1]) / dx[i];
  }
  const t: number[] = new Array(n);
  t[0] = m[0];
  t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
  }
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${(pts[i][0] + h).toFixed(1)},${(pts[i][1] + t[i] * h).toFixed(1)} ${(pts[i + 1][0] - h).toFixed(1)},${(pts[i + 1][1] - t[i + 1] * h).toFixed(1)} ${pts[i + 1][0].toFixed(1)},${pts[i + 1][1].toFixed(1)}`;
  }
  return d;
}

function linePath(pts: [number, number][]) {
  return pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
}

/* --------------------------------- graphe live --------------------------------- */

export interface ChartSeries {
  key: string;
  label: string;
  color: string;
  fill?: boolean;
}

interface LiveChartProps<T extends { t: number }> {
  data: T[];
  series: ChartSeries[];
  windowSec: number;
  tickMs: number;
  height?: number;
  format: (v: number) => string;
  kind: "area" | "line" | "bars";
  smooth: boolean;
  animate: boolean;
  running: boolean;
  minMax?: number;
  emptyText?: string;
}

export function LiveChart<T extends { t: number }>({
  data,
  series,
  windowSec,
  tickMs,
  height = 190,
  format,
  kind,
  smooth,
  animate,
  running,
  minMax = 1,
  emptyText = "En attente de connexion…",
}: LiveChartProps<T>) {
  const [ref, width] = useSize<HTMLDivElement>();
  const gid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [hover, setHover] = useState<number | null>(null);

  const padL = 48;
  const padR = 8;
  const padT = 10;
  const padB = 20;
  const W = Math.max(width, 120);
  const cw = W - padL - padR;
  const ch = height - padT - padB;
  const N = Math.max(2, Math.ceil((windowSec * 1000) / tickMs));
  const dx = cw / (N - 1);
  const pts = data.slice(-(N + 1));
  const len = pts.length;

  let maxVal = 0;
  for (const p of pts) for (const s of series) maxVal = Math.max(maxVal, (p as unknown as Record<string, number>)[s.key] || 0);
  const top = niceCeil(Math.max(minMax, maxVal * 1.1));
  const y = (v: number) => padT + ch - (Math.min(v, top) / top) * ch;
  const xAt = (i: number) => padL + cw - (len - 1 - i) * dx;

  const grid = [0, 1, 2, 3].map((k) => (top * k) / 3);
  const animated = animate && running && len > 1;
  const lastT = len ? pts[len - 1].t : 0;

  const onMove = (e: RPointerEvent<SVGRectElement>) => {
    const r = (e.currentTarget as SVGRectElement).getBoundingClientRect();
    const x = e.clientX - r.left + padL;
    const k = Math.round((padL + cw - x) / dx);
    const idx = len - 1 - k;
    setHover(idx >= 0 && idx < len ? idx : null);
  };

  const hp = hover !== null && pts[hover] ? pts[hover] : null;

  return (
    <div ref={ref} className="relative w-full select-none" style={{ height }}>
      {width > 0 && (
        <svg width={W} height={height} className="block overflow-visible">
          <defs>
            {series.map((s, i) => (
              <linearGradient key={s.key} id={`${gid}-g${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" style={{ stopColor: s.color, stopOpacity: 0.38 }} />
                <stop offset="100%" style={{ stopColor: s.color, stopOpacity: 0 }} />
              </linearGradient>
            ))}
            <clipPath id={`${gid}-clip`}>
              <rect x={padL} y={0} width={cw} height={height - padB + 2} />
            </clipPath>
          </defs>

          {/* grille */}
          {grid.map((g, i) => (
            <g key={i}>
              <line x1={padL} x2={W - padR} y1={y(g)} y2={y(g)} style={{ stroke: "var(--grid)" }} strokeDasharray={i === 0 ? undefined : "3 5"} />
              <text x={padL - 8} y={y(g) + 3.5} textAnchor="end" className="tabular" style={{ fill: "var(--muted)", fontSize: 10 }}>
                {format(g)}
              </text>
            </g>
          ))}
          <text x={padL} y={height - 5} style={{ fill: "var(--muted)", fontSize: 10 }}>
            -{windowSec >= 120 ? `${Math.round(windowSec / 60)} min` : `${windowSec}s`}
          </text>
          <text x={padL + cw / 2} y={height - 5} textAnchor="middle" style={{ fill: "var(--muted)", fontSize: 10 }}>
            -{windowSec >= 120 ? `${(windowSec / 120).toString().replace(".", ",")} min` : `${Math.round(windowSec / 2)}s`}
          </text>
          <text x={W - padR} y={height - 5} textAnchor="end" style={{ fill: "var(--muted)", fontSize: 10 }}>
            maintenant
          </text>

          {len > 1 && (
            <g clipPath={`url(#${gid}-clip)`}>
              <g
                key={animated ? lastT : "static"}
                className={animated ? "chart-slide" : undefined}
                style={animated ? ({ ["--dx" as string]: `${dx}px`, ["--tick" as string]: `${tickMs}ms` } as CSSProperties) : undefined}
              >
                {series.map((s, si) => {
                  const vals = pts.map((p, i) => [xAt(i), y((p as unknown as Record<string, number>)[s.key] || 0)] as [number, number]);
                  if (kind === "bars") {
                    const bw = Math.max(1, (dx * 0.78) / series.length);
                    return (
                      <g key={s.key}>
                        {vals.map((v, i) => (
                          <rect
                            key={i}
                            x={v[0] - (dx * 0.39) + si * bw}
                            y={v[1]}
                            width={bw}
                            height={Math.max(0, padT + ch - v[1])}
                            rx={Math.min(2, bw / 2)}
                            style={{ fill: s.color, opacity: 0.85 }}
                          />
                        ))}
                      </g>
                    );
                  }
                  const d = smooth ? monotonePath(vals) : linePath(vals);
                  const base = padT + ch;
                  const fillD = `${d}L${vals[vals.length - 1][0].toFixed(1)},${base}L${vals[0][0].toFixed(1)},${base}Z`;
                  return (
                    <g key={s.key}>
                      {(kind === "area" && s.fill !== false) && <path d={fillD} fill={`url(#${gid}-g${si})`} />}
                      <path d={d} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" style={{ stroke: s.color }} />
                    </g>
                  );
                })}
              </g>
            </g>
          )}

          {/* zone d'interaction */}
          <rect
            x={padL}
            y={padT}
            width={cw}
            height={ch}
            fill="transparent"
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
            onPointerDown={onMove}
          />
          {hp && hover !== null && (
            <line x1={xAt(hover)} x2={xAt(hover)} y1={padT} y2={padT + ch} style={{ stroke: "var(--muted)" }} strokeDasharray="2 3" pointerEvents="none" />
          )}
        </svg>
      )}

      {len < 2 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center pb-4 pl-10 text-xs text-muted">{emptyText}</div>
      )}

      {hp && hover !== null && (
        <div
          className="pointer-events-none absolute top-1 z-10 rounded-xl border border-line bg-solid/95 px-2.5 py-1.5 text-xs shadow-xl backdrop-blur"
          style={{ left: Math.min(Math.max(xAt(hover) - 60, padL), W - 130) }}
        >
          <div className="mb-0.5 text-[0.65rem] text-muted">il y a {Math.round(((len - 1 - hover) * tickMs) / 1000)} s</div>
          {series.map((s) => (
            <div key={s.key} className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
              <span className="text-muted">{s.label}</span>
              <span className="tabular ml-auto pl-2 font-semibold">{format((hp as unknown as Record<string, number>)[s.key] || 0)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string; value?: ReactNode }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: i.color }} />
          <span className="text-muted">{i.label}</span>
          {i.value !== undefined && <span className="tabular font-semibold">{i.value}</span>}
        </span>
      ))}
    </div>
  );
}

/* ---------------------------------- sparkline ---------------------------------- */

export function Sparkline({ values, color, height = 30, smooth = true }: { values: number[]; color: string; height?: number; smooth?: boolean }) {
  const gid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  if (values.length < 2)
    return (
      <div style={{ height }} className="flex w-full items-end">
        <div className="w-full border-t border-dashed border-fg/15" />
      </div>
    );
  const W = 100;
  const max = Math.max(...values, 1e-6);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * W, height - 3 - ((v - min) / span) * (height - 6)] as [number, number]);
  const d = smooth ? monotonePath(pts) : linePath(pts);
  return (
    <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" width="100%" height={height} className="block overflow-visible">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" style={{ stopColor: color, stopOpacity: 0.3 }} />
          <stop offset="100%" style={{ stopColor: color, stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      <path d={`${d}L${W},${height}L0,${height}Z`} fill={`url(#${gid})`} />
      <path d={d} fill="none" strokeWidth={1.6} vectorEffect="non-scaling-stroke" strokeLinecap="round" style={{ stroke: color }} />
    </svg>
  );
}

/* ----------------------------------- jauge ----------------------------------- */

export function Gauge({
  value,
  color,
  children,
  size = 200,
}: {
  value: number; // 0..1
  color: string;
  children?: ReactNode;
  size?: number;
}) {
  const v = Math.min(1, Math.max(0, value));
  const h = size * 0.62;
  return (
    <div className="relative mx-auto" style={{ width: size, height: h }}>
      <svg viewBox="0 0 200 124" width={size} height={h} className="block overflow-visible">
        <path d="M 20 108 A 80 80 0 0 1 180 108" pathLength={100} fill="none" strokeWidth={14} strokeLinecap="round" style={{ stroke: "var(--surface-2)" }} />
        <path
          d="M 20 108 A 80 80 0 0 1 180 108"
          pathLength={100}
          fill="none"
          strokeWidth={14}
          strokeLinecap="round"
          strokeDasharray={`${v * 100} 100`}
          style={{ stroke: color, transition: "stroke-dasharray 0.8s cubic-bezier(.2,.8,.2,1), stroke 0.4s", filter: `drop-shadow(0 0 8px ${color})` }}
        />
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const a = Math.PI * (1 - t);
          return (
            <line
              key={t}
              x1={100 + Math.cos(a) * 92}
              y1={108 - Math.sin(a) * 92}
              x2={100 + Math.cos(a) * 97}
              y2={108 - Math.sin(a) * 97}
              style={{ stroke: "var(--muted)" }}
              strokeWidth={1.5}
            />
          );
        })}
      </svg>
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center justify-end">{children}</div>
    </div>
  );
}

/* ----------------------------------- donut ----------------------------------- */

export function Donut({
  parts,
  size = 120,
  children,
}: {
  parts: { label: string; value: number; color: string }[];
  size?: number;
  children?: ReactNode;
}) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  let acc = 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" width={size} height={size} className="-rotate-90">
        <circle cx={50} cy={50} r={38} fill="none" strokeWidth={11} style={{ stroke: "var(--surface-2)" }} />
        {total > 0 &&
          parts.map((p) => {
            const pct = (p.value / total) * 100;
            const el = (
              <circle
                key={p.label}
                cx={50}
                cy={50}
                r={38}
                fill="none"
                strokeWidth={11}
                pathLength={100}
                strokeDasharray={`${Math.max(0, pct - 0.6)} ${100 - Math.max(0, pct - 0.6)}`}
                strokeDashoffset={-acc}
                style={{ stroke: p.color, transition: "stroke-dasharray 0.6s ease" }}
              />
            );
            acc += pct;
            return el;
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

/* --------------------------------- histogramme --------------------------------- */

export function Histogram({
  values,
  labels,
  highlight,
  color,
  height = 90,
}: {
  values: number[];
  labels: string[];
  highlight?: number;
  color: string;
  height?: number;
}) {
  const max = Math.max(...values, 1);
  const total = values.reduce((a, b) => a + b, 0) || 1;
  return (
    <div className="flex items-end gap-1.5" style={{ height: height + 34 }}>
      {values.map((v, i) => (
        <div key={i} className="flex flex-1 flex-col items-center justify-end gap-1">
          <span className="tabular text-[0.62rem] text-muted">{v ? `${Math.round((v / total) * 100)}%` : ""}</span>
          <div
            className={cn("w-full rounded-t-md transition-all duration-500", highlight === i && "ring-1 ring-fg/40")}
            style={{
              height: Math.max(3, (v / max) * height),
              background: `linear-gradient(180deg, ${color}, color-mix(in oklab, ${color} 30%, transparent))`,
              opacity: highlight === i ? 1 : 0.7,
            }}
          />
          <span className="text-[0.62rem] text-muted">{labels[i]}</span>
        </div>
      ))}
    </div>
  );
}
