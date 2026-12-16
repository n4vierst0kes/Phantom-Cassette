<script setup>
import { ref, computed } from 'vue';
import { useSize } from './useSize.js';
import { linear, niceTicks, timeTicks, fmtAxis, linePath, areaPath, nearestIndex } from './scale.js';
import { fmtNum, fmtTime, fmtDateTime } from '../../lib/format.js';

const props = defineProps({
  series: { type: Array, required: true }, // { key, label, color, points: [{t, v}], area?, digits? }
  from: { type: Number, default: null },
  to: { type: Number, default: null },
  height: { type: Number, default: 170 },
  unit: { type: String, default: '' },
  digits: { type: Number, default: 0 },
  yMin: { type: Number, default: null },
  yMax: { type: Number, default: null },
  includeZero: Boolean,
  thresholds: { type: Array, default: () => [] }, // { value, label, tone }
  bands: { type: Array, default: () => [] }, // { from, to, label }
  xBands: { type: Array, default: () => [] }, // { from, to, label }
  markers: { type: Array, default: () => [] }, // { t, label, tone, id }
  hover: { type: Number, default: null },
  table: Boolean,
  label: { type: String, required: true },
  gapMs: { type: Number, default: 15000 },
  emptyText: { type: String, default: 'Belum ada data pada rentang ini' },
  longTime: Boolean,
});
const emit = defineEmits(['update:hover', 'marker-click']);

const uid = 'ts' + Math.random().toString(36).slice(2, 8);
const root = ref(null);
const { width } = useSize(root);
const focused = ref(false);

const xDomain = computed(() => {
  let a = props.from;
  let b = props.to;
  if (a == null || b == null) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const s of props.series) {
      if (s.points.length) {
        lo = Math.min(lo, s.points[0].t);
        hi = Math.max(hi, s.points[s.points.length - 1].t);
      }
    }
    if (a == null) a = Number.isFinite(lo) ? lo : Date.now() - 60e3;
    if (b == null) b = Number.isFinite(hi) ? hi : Date.now();
  }
  if (b <= a) b = a + 1000;
  return [a, b];
});

const visible = computed(() => {
  const [a, b] = xDomain.value;
  return props.series.map((s) => {
    const pts = s.points;
    let i0 = 0;
    while (i0 < pts.length && pts[i0].t < a) i0++;
    let i1 = pts.length;
    while (i1 > i0 && pts[i1 - 1].t > b) i1--;
    // satu titik di luar tepi agar garis menyambung ke tepi plot
    return { ...s, view: pts.slice(Math.max(0, i0 - 1), Math.min(pts.length, i1 + 1)), inside: pts.slice(i0, i1) };
  });
});
const hasData = computed(() => visible.value.some((s) => s.inside.some((p) => p.v != null)));

const yDomain = computed(() => {
  let lo = Infinity;
  let hi = -Infinity;
  for (const s of visible.value) {
    for (const p of s.inside) {
      if (p.v == null) continue;
      if (p.v < lo) lo = p.v;
      if (p.v > hi) hi = p.v;
    }
  }
  for (const th of props.thresholds) {
    lo = Math.min(lo, th.value);
    hi = Math.max(hi, th.value);
  }
  for (const b of props.bands) {
    lo = Math.min(lo, b.from);
    hi = Math.max(hi, b.to);
  }
  if (props.yMin != null) lo = Math.min(lo, props.yMin);
  if (props.yMax != null) hi = Math.max(hi, props.yMax);
  if (props.includeZero) lo = Math.min(lo, 0);
  if (!Number.isFinite(lo)) {
    lo = props.yMin ?? 0;
    hi = props.yMax ?? 1;
  }
  return niceTicks(lo, hi, props.height < 150 ? 3 : 4);
});

const M = computed(() => {
  const labels = yDomain.value.ticks.map((v) => fmtAxis(v, yDomain.value.step < 1 ? 1 : 0));
  const maxLen = Math.max(...labels.map((l) => l.length), 2);
  return { top: props.markers.length ? 20 : 10, right: 12, bottom: 24, left: Math.max(30, maxLen * 6.6 + 12) };
});
const innerW = computed(() => Math.max(10, width.value - M.value.left - M.value.right));
const innerH = computed(() => Math.max(10, props.height - M.value.top - M.value.bottom));
const x = computed(() => linear(xDomain.value[0], xDomain.value[1], 0, innerW.value));
const y = computed(() => linear(yDomain.value.min, yDomain.value.max, innerH.value, 0));
const xt = computed(() => timeTicks(xDomain.value[0], xDomain.value[1], Math.max(2, Math.floor(innerW.value / 92))));
const yDigits = computed(() => (yDomain.value.step < 1 ? (yDomain.value.step < 0.1 ? 2 : 1) : 0));

const paths = computed(() =>
  visible.value.map((s) => {
    const line = linePath(s.view, x.value, y.value, props.gapMs);
    const area = s.area ? areaPath(s.view, x.value, y.value, innerH.value, props.gapMs) : '';
    // titik tunggal (mis. mode Armed: satu telemetri per bangun) digambar sebagai titik
    const lone = [];
    const v = s.inside;
    for (let i = 0; i < v.length; i++) {
      if (v[i].v == null) continue;
      const prevOk = i > 0 && v[i - 1].v != null && v[i].t - v[i - 1].t <= props.gapMs;
      const nextOk = i < v.length - 1 && v[i + 1].v != null && v[i + 1].t - v[i].t <= props.gapMs;
      if (!prevOk && !nextOk) lone.push(v[i]);
    }
    return { key: s.key, color: s.color, line, area, lone };
  }),
);

const hoverIn = computed(() => props.hover != null && props.hover >= xDomain.value[0] && props.hover <= xDomain.value[1]);
const hoverRows = computed(() => {
  if (!hoverIn.value) return [];
  return visible.value.map((s) => {
    const i = nearestIndex(s.inside, props.hover);
    const p = i >= 0 ? s.inside[i] : null;
    const ok = p && p.v != null && Math.abs(p.t - props.hover) <= Math.max(props.gapMs, 4000);
    return { key: s.key, label: s.label, color: s.color, p: ok ? p : null, digits: s.digits ?? props.digits, unit: s.unit ?? props.unit };
  });
});
const hoverX = computed(() => (hoverIn.value ? x.value(props.hover) : 0));
const tipLeft = computed(() => {
  const px = M.value.left + hoverX.value;
  return px > width.value - 190 ? px - 12 : px + 12;
});
const tipFlip = computed(() => M.value.left + hoverX.value > width.value - 190);
const hoverTime = computed(() => {
  const p = hoverRows.value.find((r) => r.p)?.p;
  return p ? p.t : props.hover;
});

function onMove(e) {
  const r = e.currentTarget.getBoundingClientRect();
  const px = Math.min(innerW.value, Math.max(0, e.clientX - r.left));
  emit('update:hover', x.value.invert(px));
}
function onLeave() {
  if (!focused.value) emit('update:hover', null);
}
function onKey(e) {
  const s = visible.value.find((v) => v.inside.length);
  if (!s) return;
  const pts = s.inside;
  let i = props.hover == null ? pts.length - 1 : nearestIndex(pts, props.hover);
  if (e.key === 'ArrowLeft') i = Math.max(0, i - 1);
  else if (e.key === 'ArrowRight') i = Math.min(pts.length - 1, i + 1);
  else if (e.key === 'Home') i = 0;
  else if (e.key === 'End') i = pts.length - 1;
  else if (e.key === 'Escape') return emit('update:hover', null);
  else return;
  e.preventDefault();
  emit('update:hover', pts[i].t);
}
function onFocus() {
  focused.value = true;
  const s = visible.value.find((v) => v.inside.length);
  if (s && props.hover == null) emit('update:hover', s.inside[s.inside.length - 1].t);
}
function onBlur() {
  focused.value = false;
  emit('update:hover', null);
}
const fmtVal = (v, d) => (v == null ? '–' : fmtNum(v, d));

const markerPos = computed(() =>
  props.markers
    .filter((m) => m.t >= xDomain.value[0] && m.t <= xDomain.value[1])
    .map((m) => ({ ...m, px: x.value(m.t) })),
);
const hoverMarker = ref(null);

const tableRows = computed(() => {
  const base = visible.value[0]?.inside ?? [];
  const rows = [];
  for (let i = base.length - 1; i >= 0 && rows.length < 300; i--) {
    const t = base[i].t;
    rows.push({
      t,
      vals: visible.value.map((s, si) => {
        if (si === 0) return base[i].v;
        const j = nearestIndex(s.inside, t);
        const p = j >= 0 ? s.inside[j] : null;
        return p && Math.abs(p.t - t) < 1500 ? p.v : null;
      }),
    });
  }
  return { rows, total: base.length };
});
</script>

<template>
  <div class="tsc">
    <div v-if="series.length > 1 && !table" class="tsc__legend" aria-hidden="true">
      <span v-for="s in series" :key="s.key" class="tsc__key"><span class="tsc__swatch" :style="{ background: s.color }" />{{ s.label }}</span>
    </div>
    <div v-show="!table" ref="root" class="tsc__plot" :style="{ height: height + 'px' }">
      <svg v-if="width > 0" :width="width" :height="height" role="img" :aria-label="label">
        <defs>
          <pattern :id="`${uid}-hatch`" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" class="tsc__hatch" />
          </pattern>
          <clipPath :id="`${uid}-clip`">
            <rect x="0" y="-2" :width="innerW" :height="innerH + 4" />
          </clipPath>
        </defs>
        <g :transform="`translate(${M.left},${M.top})`">
          <!-- grid & sumbu Y -->
          <g class="tsc__grid">
            <line v-for="v in yDomain.ticks" :key="'g' + v" x1="0" :x2="innerW" :y1="y(v)" :y2="y(v)" :class="{ base: v === yDomain.min }" />
          </g>
          <g class="tsc__yaxis">
            <text v-for="v in yDomain.ticks" :key="'y' + v" :x="-8" :y="y(v)" dy="0.32em" text-anchor="end">{{ fmtAxis(v, yDigits) }}</text>
          </g>
          <g class="tsc__xaxis" :transform="`translate(0,${innerH})`">
            <text v-for="t in xt.ticks" :key="'x' + t" :x="x(t)" y="17" text-anchor="middle">{{ xt.fmt(t) }}</text>
          </g>
          <g :clip-path="`url(#${uid}-clip)`">
            <!-- pita waktu (jendela beku) -->
            <g v-for="(b, i) in xBands" :key="'xb' + i">
              <rect
                :x="Math.max(0, x(b.from))"
                y="0"
                :width="Math.max(2, Math.min(innerW, x(b.to)) - Math.max(0, x(b.from)))"
                :height="innerH"
                :fill="`url(#${uid}-hatch)`"
                class="tsc__xband"
              />
              <text v-if="x(b.to) - x(b.from) > 60" :x="Math.max(0, x(b.from)) + 6" y="12" class="tsc__band-label">{{ b.label }}</text>
            </g>
            <!-- pita nilai (rentang aman) -->
            <g v-for="(b, i) in bands" :key="'b' + i">
              <rect x="0" :y="y(b.to)" :width="innerW" :height="Math.max(1, y(b.from) - y(b.to))" class="tsc__band" />
            </g>
            <g v-for="m in markerPos" :key="'mg' + (m.id ?? m.t)">
              <line :x1="m.px" :x2="m.px" y1="0" :y2="innerH" class="tsc__mline" :class="`tone-${m.tone || 'neutral'}`" />
            </g>
            <!-- seri -->
            <g v-for="p in paths" :key="p.key">
              <path v-if="p.area" :d="p.area" :fill="p.color" class="tsc__area" />
              <path :d="p.line" :stroke="p.color" class="tsc__line" />
              <circle v-for="(pt, i) in p.lone" :key="i" :cx="x(pt.t)" :cy="y(pt.v)" r="3.5" :fill="p.color" class="tsc__lone" />
            </g>
          </g>
          <!-- ambang -->
          <g v-for="(th, i) in thresholds" :key="'t' + i" class="tsc__thr" :class="`tone-${th.tone || 'neutral'}`">
            <line x1="0" :x2="innerW" :y1="y(th.value)" :y2="y(th.value)" />
            <text :x="innerW - 4" :y="y(th.value) - 5" text-anchor="end">{{ th.label }}</text>
          </g>
          <!-- penanda event -->
          <g v-for="m in markerPos" :key="'m' + (m.id ?? m.t)" class="tsc__marker" :class="`tone-${m.tone || 'neutral'}`">
            <circle :cx="m.px" cy="-10" r="4.5" />
          </g>
          <!-- crosshair -->
          <g v-if="hoverIn" class="tsc__cross">
            <line :x1="hoverX" :x2="hoverX" y1="0" :y2="innerH" />
            <template v-for="r in hoverRows" :key="'h' + r.key">
              <circle v-if="r.p" :cx="x(r.p.t)" :cy="y(r.p.v)" r="4" :fill="r.color" class="tsc__hdot" />
            </template>
          </g>
          <rect
            class="tsc__hit"
            x="0"
            y="0"
            :width="innerW"
            :height="innerH"
            tabindex="0"
            :aria-label="`${label}. Gunakan panah kiri/kanan untuk membaca nilai.`"
            @pointermove="onMove"
            @pointerdown="onMove"
            @pointerleave="onLeave"
            @keydown="onKey"
            @focus="onFocus"
            @blur="onBlur"
          />
          <g v-for="m in markerPos" :key="'mh' + (m.id ?? m.t)">
            <circle
              :cx="m.px"
              cy="-10"
              r="9"
              class="tsc__mhit"
              @pointerenter="hoverMarker = m"
              @pointerleave="hoverMarker = null"
              @click="emit('marker-click', m.id)"
            />
          </g>
        </g>
      </svg>
      <p v-if="!hasData && width > 0" class="tsc__empty" :style="{ left: M.left + 'px', right: M.right + 'px', top: M.top + 'px', height: innerH + 'px' }">
        {{ emptyText }}
      </p>
      <div
        v-if="hoverIn && hasData && !hoverMarker"
        class="tsc__tip"
        :class="{ 'is-flip': tipFlip }"
        :style="{ left: tipLeft + 'px', top: M.top + 4 + 'px' }"
        aria-hidden="true"
      >
        <p class="tsc__tip-time">{{ longTime ? fmtDateTime(hoverTime) : fmtTime(hoverTime) }}</p>
        <p v-for="r in hoverRows" :key="r.key" class="tsc__tip-row">
          <span class="tsc__swatch" :style="{ background: r.color }" />
          <span class="tsc__tip-label">{{ r.label }}</span>
          <span class="tsc__tip-val">{{ fmtVal(r.p?.v, r.digits) }}<small v-if="r.p && r.unit"> {{ r.unit }}</small></span>
        </p>
      </div>
      <div v-if="hoverMarker" class="tsc__tip" :style="{ left: Math.min(width - 200, M.left + hoverMarker.px + 10) + 'px', top: '0px' }" aria-hidden="true">
        <p class="tsc__tip-time">{{ fmtTime(hoverMarker.t) }}</p>
        <p class="tsc__tip-row">{{ hoverMarker.label }}</p>
      </div>
    </div>
    <div v-if="table" class="tsc__table" :style="{ maxHeight: height + 40 + 'px' }">
      <table>
        <thead>
          <tr>
            <th scope="col">Waktu</th>
            <th v-for="s in series" :key="s.key" scope="col" class="r">{{ s.label }}{{ (s.unit ?? unit) ? ` (${s.unit ?? unit})` : '' }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in tableRows.rows" :key="r.t">
            <td>{{ longTime ? fmtDateTime(r.t) : fmtTime(r.t) }}</td>
            <td v-for="(v, i) in r.vals" :key="i" class="r">{{ fmtVal(v, series[i].digits ?? digits) }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="!tableRows.rows.length" class="tsc__table-note">{{ emptyText }}</p>
      <p v-else-if="tableRows.total > tableRows.rows.length" class="tsc__table-note">Menampilkan {{ tableRows.rows.length }} baris terbaru dari {{ tableRows.total }}</p>
    </div>
  </div>
</template>

<style scoped>
.tsc {
  position: relative;
  min-width: 0;
}
.tsc__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin-bottom: 6px;
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.tsc__key {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.tsc__swatch {
  display: inline-block;
  width: 12px;
  height: 3px;
  border-radius: 2px;
  flex-shrink: 0;
}
.tsc__plot {
  position: relative;
  width: 100%;
  touch-action: pan-y;
}
svg {
  display: block;
  overflow: visible;
}
.tsc__grid line {
  stroke: var(--chart-grid);
  stroke-width: 1;
  shape-rendering: crispEdges;
}
.tsc__grid line.base {
  stroke: var(--chart-axis);
}
.tsc__yaxis text,
.tsc__xaxis text {
  fill: var(--text-3);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}
.tsc__line {
  fill: none;
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.tsc__area {
  opacity: 0.1;
}
.tsc__lone {
  stroke: var(--surface);
  stroke-width: 2;
}
.tsc__band {
  fill: var(--chart-band);
}
.tsc__hatch {
  stroke: var(--text-3);
  stroke-width: 1.5;
  opacity: 0.22;
}
.tsc__xband {
  stroke: none;
}
.tsc__band-label {
  fill: var(--text-2);
  font-size: 10.5px;
  font-weight: 550;
}
.tsc__thr line {
  stroke: var(--text-3);
  stroke-width: 1;
  stroke-dasharray: 4 3;
  shape-rendering: crispEdges;
}
.tsc__thr.tone-critical line {
  stroke: var(--critical);
}
.tsc__thr text {
  fill: var(--text-2);
  font-size: 10.5px;
  font-weight: 500;
  paint-order: stroke;
  stroke: var(--surface);
  stroke-width: 3px;
  stroke-linejoin: round;
}
.tsc__mline {
  stroke: var(--chart-muted);
  stroke-width: 1;
  opacity: 0.5;
}
.tsc__mline.tone-critical {
  stroke: var(--critical);
  opacity: 0.4;
}
.tsc__mline.tone-serious {
  stroke: var(--serious);
  opacity: 0.45;
}
.tsc__marker circle {
  fill: var(--chart-muted);
  stroke: var(--surface);
  stroke-width: 2;
}
.tsc__marker.tone-critical circle {
  fill: var(--critical);
}
.tsc__marker.tone-serious circle {
  fill: var(--serious);
}
.tsc__mhit {
  fill: transparent;
  cursor: pointer;
}
.tsc__cross line {
  stroke: var(--text-3);
  stroke-width: 1;
  shape-rendering: crispEdges;
}
.tsc__hdot {
  stroke: var(--surface);
  stroke-width: 2;
}
.tsc__hit {
  fill: transparent;
  cursor: crosshair;
  outline: none;
}
.tsc__hit:focus-visible {
  stroke: var(--accent);
  stroke-width: 2;
}
.tsc__empty {
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--fs-sm);
  color: var(--text-3);
  pointer-events: none;
}
.tsc__tip {
  position: absolute;
  z-index: 5;
  min-width: 150px;
  max-width: 240px;
  padding: 8px 10px;
  border-radius: var(--r);
  background: var(--surface);
  box-shadow: var(--shadow-pop);
  pointer-events: none;
  font-size: var(--fs-sm);
}
.tsc__tip.is-flip {
  transform: translateX(-100%);
}
.tsc__tip-time {
  color: var(--text-2);
  font-variant-numeric: tabular-nums;
  margin-bottom: 4px;
}
.tsc__tip-row {
  display: flex;
  align-items: center;
  gap: 7px;
  line-height: 1.6;
}
.tsc__tip-label {
  flex: 1;
  color: var(--text-2);
}
.tsc__tip-val {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--text);
}
.tsc__tip-val small {
  font-weight: 400;
  color: var(--text-3);
  font-size: inherit;
}
.tsc__table {
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: var(--r);
}
.tsc__table table {
  width: 100%;
  font-size: var(--fs-sm);
  font-variant-numeric: tabular-nums;
}
.tsc__table th {
  position: sticky;
  top: 0;
  background: var(--surface-2);
  text-align: left;
  font-weight: 550;
  color: var(--text-2);
  padding: 6px 10px;
  border-bottom: 1px solid var(--border);
}
.tsc__table td {
  padding: 4px 10px;
  border-bottom: 1px solid var(--hairline);
}
.tsc__table .r {
  text-align: right;
}
.tsc__table-note {
  padding: 8px 10px;
  font-size: var(--fs-sm);
  color: var(--text-3);
}
</style>
