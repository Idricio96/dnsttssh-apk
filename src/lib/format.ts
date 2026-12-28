import type { Settings } from "../types";

export function fmtBytes(n: number): string {
  if (!isFinite(n) || n <= 0) return "0 o";
  const u = ["o", "Ko", "Mo", "Go", "To"];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 100 || i === 0 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)} ${u[i]}`;
}

/** Débit (entrée en octets/s) selon l'unité choisie. */
export function fmtRate(bps: number, unit: Settings["speedUnit"] = "auto"): string {
  if (!isFinite(bps) || bps < 0) bps = 0;
  if (unit === "bits") {
    const bits = bps * 8;
    if (bits >= 1e6) return `${(bits / 1e6).toFixed(2)} Mb/s`;
    if (bits >= 1e3) return `${(bits / 1e3).toFixed(bits >= 1e5 ? 0 : 1)} kb/s`;
    return `${bits.toFixed(0)} b/s`;
  }
  if (bps >= 1024 * 1024) return `${(bps / 1048576).toFixed(2)} Mo/s`;
  if (bps >= 1024) return `${(bps / 1024).toFixed(bps >= 102400 ? 0 : 1)} Ko/s`;
  return `${bps.toFixed(0)} o/s`;
}

export function fmtMs(v: number): string {
  if (!isFinite(v)) return "—";
  return v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${Math.round(v)} ms`;
}

export function fmtPct(v: number, d = 1): string {
  return `${v.toFixed(d)} %`;
}

export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const p = (x: number) => x.toString().padStart(2, "0");
  return h > 0 ? `${p(h)}:${p(m)}:${p(sec)}` : `${p(m)}:${p(sec)}`;
}

export function fmtNum(n: number): string {
  return Math.round(n).toLocaleString("fr-FR");
}

export function fmtClock(t: number): string {
  const d = new Date(t);
  const p = (x: number, l = 2) => x.toString().padStart(l, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function uid(prefix = "id"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}

export function clamp(v: number, a: number, b: number): number {
  return Math.min(b, Math.max(a, v));
}

/** Choisit une couleur de texte lisible (noir/blanc) pour un fond hex. */
export function inkFor(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#04121a";
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum > 0.58 ? "#06121a" : "#ffffff";
}
