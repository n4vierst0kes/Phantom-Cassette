<script setup>
import { ref, computed } from 'vue';
import { useSize } from './useSize.js';
import { linear, niceTicks } from './scale.js';
import { fmtNum } from '../../lib/format.js';

const props = defineProps({
  data: { type: Array, required: true }, // { key, label, title, values: { seg: n } }
  segments: { type: Array, required: true }, // { key, label, color, icon? }
  height: { type: Number, default: 200 },
  noun: { type: String, default: '' },
  table: Boolean,
  label: { type: String, required: true },
  activeKey: { type: String, default: null },
  bucketLabel: { type: String, default: 'Tanggal' },
});
const emit = defineEmits(['bar-click']);

const root = ref(null);
const { width } = useSize(root);
const hoverIdx = ref(-1);

const totals = computed(() => props.data.map((d) => props.segments.reduce((s, g) => s + (d.values[g.key] || 0), 0)));
const yd = computed(() => niceTicks(0, Math.max(4, ...totals.value), 4));
const M = computed(() => ({ top: 8, right: 6, bottom: 24, left: Math.max(26, String(yd.value.max).length * 7 + 12) }));
const innerW = computed(() => Math.max(10, width.value - M.value.left - M.value.right));
const innerH = computed(() => Math.max(10, props.height - M.value.top - M.value.bottom));
const y = computed(() => linear(0, yd.value.max, innerH.value, 0));
const band = computed(() => innerW.value / Math.max(1, props.data.length));
const barW = computed(() => Math.max(3, Math.min(24, band.value * 0.62)));
const every = computed(() => Math.max(1, Math.ceil(props.data.length / Math.max(1, Math.floor(innerW.value / 44)))));

function topRoundedRect(x0, y0, w, h, r) {
  const rr = Math.min(r, w / 2, h);
  return `M${x0},${y0 + h}V${y0 + rr}Q${x0},${y0} ${x0 + rr},${y0}H${x0 + w - rr}Q${x0 + w},${y0} ${x0 + w},${y0 + rr}V${y0 + h}Z`;
}

const bars = computed(() =>
  props.data.map((d, i) => {
    const cx = band.value * (i + 0.5);
    const x0 = cx - barW.value / 2;
    let cum = 0;
    const nonZero = props.segments.filter((g) => (d.values[g.key] || 0) > 0);
    const topKey = nonZero.length ? nonZero[nonZero.length - 1].key : null;
    const firstKey = nonZero.length ? nonZero[0].key : null;
    const segs = [];
    for (const g of props.segments) {
      const v = d.values[g.key] || 0;
      if (v <= 0) continue;
      const yTop = y.value(cum + v);
      let yBot = y.value(cum);
      if (g.key !== firstKey) yBot -= 2; // celah 2px antarsegmen
      const h = Math.max(1, yBot - yTop);
      segs.push({
        key: g.key,
        color: g.color,
        d: g.key === topKey ? topRoundedRect(x0, yTop, barW.value, h, 4) : `M${x0},${yTop}h${barW.value}v${h}h${-barW.value}Z`,
      });
      cum += v;
    }
    return { key: d.key, cx, segs, showLabel: (props.data.length - 1 - i) % every.value === 0 };
  }),
);

const tip = computed(() => {
  const i = hoverIdx.value;
  if (i < 0 || !props.data[i]) return null;
  const d = props.data[i];
  const left = M.value.left + bars.value[i].cx;
  return { d, total: totals.value[i], left, flip: left > width.value - 170 };
});
</script>

<template>
  <div class="sbc">
    <div class="sbc__legend">
      <span v-for="g in segments" :key="g.key" class="sbc__key">
        <span class="sbc__sw" :style="{ background: g.color }" />
        <component :is="g.icon" v-if="g.icon" :size="13" :stroke-width="2" class="sbc__key-icon" aria-hidden="true" />
        {{ g.label }}
      </span>
    </div>
    <div v-show="!table" ref="root" class="sbc__plot" :style="{ height: height + 'px' }" @pointerleave="hoverIdx = -1">
      <svg v-if="width > 0" :width="width" :height="height" role="img" :aria-label="label">
        <g :transform="`translate(${M.left},${M.top})`">
          <g class="sbc__grid">
            <line v-for="v in yd.ticks" :key="v" x1="0" :x2="innerW" :y1="y(v)" :y2="y(v)" :class="{ base: v === 0 }" />
          </g>
          <g class="sbc__axis">
            <text v-for="v in yd.ticks" :key="'t' + v" x="-8" :y="y(v)" dy="0.32em" text-anchor="end">{{ fmtNum(v) }}</text>
          </g>
          <rect v-if="hoverIdx >= 0" :x="band * hoverIdx" y="0" :width="band" :height="innerH" class="sbc__hover" />
          <g v-for="(b, i) in bars" :key="b.key" :class="{ 'is-dim': hoverIdx >= 0 && hoverIdx !== i }" class="sbc__bar">
            <path v-for="s in b.segs" :key="s.key" :d="s.d" :fill="s.color" />
          </g>
          <g class="sbc__axis" :transform="`translate(0,${innerH})`">
            <template v-for="(b, i) in bars" :key="'l' + b.key">
              <text v-if="b.showLabel" :x="b.cx" y="17" text-anchor="middle" :class="{ 'is-active': data[i].key === activeKey }">{{ data[i].label }}</text>
            </template>
          </g>
          <rect
            v-for="(b, i) in bars"
            :key="'h' + b.key"
            :x="band * i"
            y="0"
            :width="band"
            :height="innerH"
            class="sbc__hit"
            @pointerenter="hoverIdx = i"
            @click="emit('bar-click', data[i])"
          />
        </g>
      </svg>
      <div v-if="tip" class="sbc__tip" :class="{ 'is-flip': tip.flip }" :style="{ left: tip.left + (tip.flip ? -14 : 14) + 'px' }" aria-hidden="true">
        <p class="sbc__tip-title">{{ tip.d.title }}</p>
        <p v-for="g in [...segments].reverse()" :key="g.key" class="sbc__tip-row">
          <span class="sbc__sw" :style="{ background: g.color }" />
          <span class="sbc__tip-label">{{ g.label }}</span>
          <span class="sbc__tip-val">{{ fmtNum(tip.d.values[g.key] || 0) }}</span>
        </p>
        <p class="sbc__tip-row sbc__tip-total">
          <span class="sbc__tip-label">Total</span><span class="sbc__tip-val">{{ fmtNum(tip.total) }} {{ noun }}</span>
        </p>
      </div>
    </div>
    <div v-if="table" class="sbc__table" :style="{ maxHeight: height + 30 + 'px' }">
      <table>
        <thead>
          <tr>
            <th scope="col">{{ bucketLabel }}</th>
            <th v-for="g in segments" :key="g.key" scope="col" class="r">{{ g.label }}</th>
            <th scope="col" class="r">Total</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(d, i) in [...data].reverse()" :key="d.key">
            <td>{{ d.title }}</td>
            <td v-for="g in segments" :key="g.key" class="r">{{ fmtNum(d.values[g.key] || 0) }}</td>
            <td class="r strong">{{ fmtNum(totals[data.length - 1 - i]) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.sbc {
  position: relative;
  min-width: 0;
}
.sbc__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin-bottom: 8px;
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.sbc__key {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.sbc__key-icon {
  color: var(--text-3);
}
.sbc__sw {
  width: 10px;
  height: 10px;
  border-radius: 3px;
  flex-shrink: 0;
}
.sbc__plot {
  position: relative;
  width: 100%;
}
svg {
  display: block;
  overflow: visible;
}
.sbc__grid line {
  stroke: var(--chart-grid);
  shape-rendering: crispEdges;
}
.sbc__grid line.base {
  stroke: var(--chart-axis);
}
.sbc__axis text {
  fill: var(--text-3);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}
.sbc__axis text.is-active {
  fill: var(--text);
  font-weight: 600;
}
.sbc__hover {
  fill: var(--surface-hover);
}
.sbc__bar {
  transition: opacity var(--t-fast) var(--ease);
}
.sbc__bar.is-dim {
  opacity: 0.55;
}
.sbc__hit {
  fill: transparent;
  cursor: pointer;
}
.sbc__tip {
  position: absolute;
  top: 6px;
  z-index: 5;
  min-width: 150px;
  padding: 8px 10px;
  border-radius: var(--r);
  background: var(--surface);
  box-shadow: var(--shadow-pop);
  pointer-events: none;
  font-size: var(--fs-sm);
}
.sbc__tip.is-flip {
  transform: translateX(-100%);
}
.sbc__tip-title {
  color: var(--text-2);
  margin-bottom: 4px;
}
.sbc__tip-row {
  display: flex;
  align-items: center;
  gap: 7px;
  line-height: 1.6;
}
.sbc__tip-label {
  flex: 1;
  color: var(--text-2);
}
.sbc__tip-val {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.sbc__tip-total {
  margin-top: 3px;
  padding-top: 4px;
  border-top: 1px solid var(--border);
}
.sbc__table {
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: var(--r);
}
.sbc__table table {
  width: 100%;
  font-size: var(--fs-sm);
  font-variant-numeric: tabular-nums;
}
.sbc__table th {
  position: sticky;
  top: 0;
  background: var(--surface-2);
  text-align: left;
  font-weight: 550;
  color: var(--text-2);
  padding: 6px 10px;
  border-bottom: 1px solid var(--border);
}
.sbc__table td {
  padding: 4px 10px;
  border-bottom: 1px solid var(--hairline);
}
.sbc__table .r {
  text-align: right;
}
.sbc__table .strong {
  font-weight: 600;
}
</style>
