<script setup>
import { ref, computed } from 'vue';
import { useSize } from './useSize.js';
import { linear } from './scale.js';
import { fmtNum } from '../../lib/format.js';

const props = defineProps({
  values: { type: Array, required: true },
  labels: { type: Array, default: () => [] },
  color: { type: String, default: 'var(--series-1)' },
  height: { type: Number, default: 34 },
  unit: { type: String, default: '' },
  label: { type: String, required: true },
  zero: { type: Boolean, default: true },
});
const root = ref(null);
const { width } = useSize(root);
const hover = ref(-1);
const pad = 3;
const geo = computed(() => {
  const n = props.values.length;
  const lo = props.zero ? Math.min(0, ...props.values) : Math.min(...props.values);
  const hi = Math.max(lo + 1, ...props.values);
  const x = linear(0, Math.max(1, n - 1), pad, Math.max(pad + 1, width.value - pad));
  const y = linear(lo, hi, props.height - pad, pad);
  const pts = props.values.map((v, i) => [x(i), y(v)]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
  const area = pts.length ? `${line}L${pts[pts.length - 1][0].toFixed(1)},${props.height}L${pts[0][0].toFixed(1)},${props.height}Z` : '';
  return { pts, line, area, x };
});
function onMove(e) {
  const r = e.currentTarget.getBoundingClientRect();
  const n = props.values.length;
  if (!n) return;
  const i = Math.round(((e.clientX - r.left - pad) / Math.max(1, r.width - pad * 2)) * (n - 1));
  hover.value = Math.max(0, Math.min(n - 1, i));
}
</script>

<template>
  <div ref="root" class="spark" :style="{ height: height + 'px' }" @pointermove="onMove" @pointerleave="hover = -1">
    <svg v-if="width" :width="width" :height="height" role="img" :aria-label="label">
      <path :d="geo.area" :fill="color" class="spark__area" />
      <path :d="geo.line" :stroke="color" class="spark__line" />
      <template v-if="hover >= 0 && geo.pts[hover]">
        <line :x1="geo.pts[hover][0]" :x2="geo.pts[hover][0]" y1="0" :y2="height" class="spark__cross" />
        <circle :cx="geo.pts[hover][0]" :cy="geo.pts[hover][1]" r="3.5" :fill="color" class="spark__dot" />
      </template>
    </svg>
    <div v-if="hover >= 0" class="spark__tip" :style="{ left: Math.min(width - 4, Math.max(4, geo.pts[hover]?.[0] ?? 0)) + 'px' }" aria-hidden="true">
      <span class="faint">{{ labels[hover] }}</span> <strong>{{ fmtNum(values[hover]) }}</strong> {{ unit }}
    </div>
  </div>
</template>

<style scoped>
.spark {
  position: relative;
  width: 100%;
}
svg {
  display: block;
  overflow: visible;
}
.spark__line {
  fill: none;
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.spark__area {
  opacity: 0.1;
}
.spark__cross {
  stroke: var(--text-3);
  stroke-width: 1;
}
.spark__dot {
  stroke: var(--surface);
  stroke-width: 2;
}
.spark__tip {
  position: absolute;
  bottom: calc(100% + 4px);
  transform: translateX(-50%);
  padding: 3px 7px;
  border-radius: var(--r-sm);
  background: var(--surface);
  box-shadow: var(--shadow-pop);
  font-size: var(--fs-xs);
  white-space: nowrap;
  pointer-events: none;
  z-index: 3;
  font-variant-numeric: tabular-nums;
}
</style>
