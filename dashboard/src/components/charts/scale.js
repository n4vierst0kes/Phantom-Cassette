// Utilitas skala sederhana untuk grafik SVG (tanpa library).
import { fmtTimeShort, fmtDate, fmtNum } from '../../lib/format.js';

export function linear(d0, d1, r0, r1) {
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0);
  const f = (v) => r0 + (v - d0) * k;
  f.invert = (px) => (k === 0 ? d0 : d0 + (px - r0) / k);
  return f;
}

/** Tick "rapi" (1, 2, 2.5, 5 × 10^n) untuk rentang [min, max]. */
export function niceTicks(min, max, count = 5) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { ticks: [0, 1], min: 0, max: 1, step: 1 };
  if (min === max) {
    const pad = Math.abs(min) * 0.1 || 1;
    min -= pad;
    max += pad;
  }
  // Nilai negatif kecil (derau di sekitar nol) tidak perlu memperluas sumbu
  if (min < 0 && max > 0 && -min < (max - min) * 0.04) min = 0;
  const raw = (max - min) / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step * 1e-6; v += step) ticks.push(Math.round(v / step) * step);
  return { ticks, min: lo, max: hi, step };
}

const MIN = 60e3;
const HOUR = 3600e3;
const DAY = 86400e3;
const STEPS = [10e3, 15e3, 30e3, MIN, 2 * MIN, 5 * MIN, 10 * MIN, 15 * MIN, 30 * MIN, HOUR, 2 * HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 7 * DAY];
const WIB = 7 * HOUR;

/** Tick waktu yang jatuh pada kelipatan rapi dalam WIB. */
export function timeTicks(from, to, maxTicks = 6) {
  const span = Math.max(1, to - from);
  const step = STEPS.find((s) => span / s <= maxTicks) ?? STEPS[STEPS.length - 1];
  const first = Math.ceil((from + WIB) / step) * step - WIB;
  const ticks = [];
  for (let t = first; t <= to; t += step) ticks.push(t);
  const fmt = step >= DAY ? fmtDate : (t) => fmtTimeShort(t);
  return { ticks, step, fmt };
}

export function fmtAxis(v, digits = 0) {
  if (Math.abs(v) >= 10000) return fmtNum(v / 1000, 0) + 'rb';
  return fmtNum(v, digits);
}

/** Jalur garis SVG; titik null atau jeda waktu besar memutus garis. */
export function linePath(points, x, y, gapMs = Infinity) {
  let d = '';
  let pen = false;
  let lastT = null;
  for (const p of points) {
    if (p.v == null || !Number.isFinite(p.v)) {
      pen = false;
      continue;
    }
    if (lastT != null && p.t - lastT > gapMs) pen = false;
    d += `${pen ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`;
    pen = true;
    lastT = p.t;
  }
  return d;
}

export function areaPath(points, x, y, y0, gapMs = Infinity) {
  const segs = [];
  let cur = [];
  let lastT = null;
  for (const p of points) {
    const ok = p.v != null && Number.isFinite(p.v);
    if (!ok || (lastT != null && p.t - lastT > gapMs)) {
      if (cur.length) segs.push(cur);
      cur = [];
    }
    if (ok) {
      cur.push(p);
      lastT = p.t;
    }
  }
  if (cur.length) segs.push(cur);
  return segs
    .map((s) => {
      const top = s.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
      return `${top}L${x(s[s.length - 1].t).toFixed(1)},${y0.toFixed(1)}L${x(s[0].t).toFixed(1)},${y0.toFixed(1)}Z`;
    })
    .join('');
}

/** Indeks titik terdekat dengan waktu t (data terurut naik). */
export function nearestIndex(points, t) {
  if (!points.length) return -1;
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t < t) lo = mid;
    else hi = mid;
  }
  return Math.abs(points[lo].t - t) <= Math.abs(points[hi].t - t) ? lo : hi;
}
