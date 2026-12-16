<script setup>
import { ref, computed } from 'vue';
import { useSize } from './useSize.js';
import { linear, timeTicks } from './scale.js';
import { ZONE_INFO } from '../../domain/constants.js';
import { describeEvent } from '../../domain/payloads.js';
import { eventTone } from '../../domain/uiMeta.js';
import { fmtTime, fmtTimeShort, fmtDuration } from '../../lib/format.js';

const props = defineProps({
  trip: { type: Object, required: true },
  events: { type: Array, default: () => [] },
  now: { type: Number, required: true },
});
const emit = defineEmits(['event-click']);

const root = ref(null);
const { width } = useSize(root);
const tip = ref(null);

const end = computed(() => props.trip.closedAt ?? props.now);
const domain = computed(() => {
  const a = props.trip.startedAt;
  const lastDue = Math.max(...(props.trip.schedule || []).map((s) => s.due), 0);
  const b = props.trip.status === 'active' ? Math.max(end.value, Math.min(lastDue, end.value + 20 * 60e3)) : end.value;
  const span = Math.max(60e3, b - a);
  return [a - span * 0.01, b + span * 0.02];
});
const M = { left: 86, right: 12, top: 6, bottom: 22 };
const lanes = computed(() => {
  const hasFreeze = props.trip.freezeHistory?.length > 0;
  const L = [{ key: 'zone', label: 'Zona', h: 28 }];
  if (hasFreeze) L.push({ key: 'freeze', label: 'Jendela beku', h: 16 });
  L.push({ key: 'event', label: 'Event', h: 26 });
  let y = 0;
  for (const l of L) {
    l.y = y;
    y += l.h + 8;
  }
  return { list: L, total: y - 8, by: Object.fromEntries(L.map((l) => [l.key, l])) };
});
const height = computed(() => M.top + lanes.value.total + M.bottom);
const innerW = computed(() => Math.max(10, width.value - M.left - M.right));
const x = computed(() => linear(domain.value[0], domain.value[1], 0, innerW.value));
const ticks = computed(() => timeTicks(domain.value[0], domain.value[1], Math.max(2, Math.floor(innerW.value / 90))));

const zoneSegs = computed(() => {
  const h = props.trip.zoneHistory || [];
  return h.map((z, i) => {
    const a = z.at;
    const b = i < h.length - 1 ? h[i + 1].at : end.value;
    const x0 = x.value(a);
    const x1 = x.value(b);
    return { zone: z.zone, a, b, x0, w: Math.max(2, x1 - x0 - 2), current: props.trip.status === 'active' && i === h.length - 1 };
  });
});
const freezeSegs = computed(() => {
  const out = [];
  let on = null;
  for (const f of props.trip.freezeHistory || []) {
    if (f.on && on == null) on = f.at;
    if (!f.on && on != null) {
      out.push([on, f.at]);
      on = null;
    }
  }
  if (on != null) out.push([on, end.value]);
  return out.map(([a, b]) => ({ a, b, x0: x.value(a), w: Math.max(3, x.value(b) - x.value(a)) }));
});
const dots = computed(() =>
  props.events.map((e) => {
    const tone = eventTone(e);
    return { e, px: x.value(e.at), tone, r: tone === 'neutral' || tone === 'muted' ? 4 : 5.5 };
  }),
);
const dues = computed(() =>
  (props.trip.schedule || []).map((s) => ({ ...s, px: x.value(s.due) })).filter((s) => s.px >= 0 && s.px <= innerW.value),
);
const nowX = computed(() => (props.trip.status === 'active' ? x.value(props.now) : null));
const uid = 'tl' + Math.random().toString(36).slice(2, 7);

function showTip(evt, html) {
  const r = root.value.getBoundingClientRect();
  tip.value = { left: evt.clientX - r.left, top: evt.clientY - r.top, ...html };
}
function eventTip(ev, d) {
  const desc = describeEvent(d.e);
  showTip(ev, { title: desc.title, sub: `${fmtTime(d.e.at)}${d.e.code ? ` · ${d.e.code}${d.e.counted ? ` +${d.e.weight}` : ' (tidak dihitung)'}` : ''}` });
}
</script>

<template>
  <div ref="root" class="tl" :style="{ height: height + 'px' }" @pointerleave="tip = null">
    <svg v-if="width" :width="width" :height="height" role="img" :aria-label="`Linimasa trip ${trip.id}`">
      <defs>
        <pattern :id="`${uid}-h`" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" class="tl__hatch" />
        </pattern>
      </defs>
      <g :transform="`translate(0,${M.top})`">
        <text v-for="l in lanes.list" :key="l.key" x="0" :y="l.y + l.h / 2" dy="0.32em" class="tl__lane-label">{{ l.label }}</text>
      </g>
      <g :transform="`translate(${M.left},${M.top})`">
        <line v-for="t in ticks.ticks" :key="'g' + t" :x1="x(t)" :x2="x(t)" y1="0" :y2="lanes.total" class="tl__grid" />
        <!-- zona -->
        <g :transform="`translate(0,${lanes.by.zone.y})`">
          <g v-for="(s, i) in zoneSegs" :key="i" @pointermove="showTip($event, { title: ZONE_INFO[s.zone].label, sub: `${fmtTimeShort(s.a)}–${fmtTimeShort(s.b)} · ${fmtDuration(s.b - s.a)}` })">
            <rect :x="s.x0" y="0" :width="s.w" :height="lanes.by.zone.h" rx="5" class="tl__zone" :class="{ 'is-current': s.current }" />
            <text v-if="s.w > 58" :x="s.x0 + 8" :y="lanes.by.zone.h / 2" dy="0.32em" class="tl__zone-label">{{ ZONE_INFO[s.zone].label }}</text>
          </g>
        </g>
        <!-- jendela beku -->
        <g v-if="lanes.by.freeze" :transform="`translate(0,${lanes.by.freeze.y})`">
          <rect :x="0" y="0" :width="innerW" :height="lanes.by.freeze.h" rx="4" class="tl__track" />
          <g v-for="(f, i) in freezeSegs" :key="i" @pointermove="showTip($event, { title: 'Jendela beku aktif', sub: `${fmtTimeShort(f.a)}–${fmtTimeShort(f.b)} · ${fmtDuration(f.b - f.a)}` })">
            <rect :x="f.x0" y="0" :width="f.w" :height="lanes.by.freeze.h" rx="4" :fill="`url(#${uid}-h)`" class="tl__freeze" />
          </g>
        </g>
        <!-- event -->
        <g :transform="`translate(0,${lanes.by.event.y})`">
          <rect x="0" y="0" :width="innerW" :height="lanes.by.event.h" rx="4" class="tl__track" />
          <circle
            v-for="d in dots"
            :key="d.e.id"
            :cx="d.px"
            :cy="lanes.by.event.h / 2"
            :r="d.r"
            class="tl__dot"
            :class="`tone-${d.tone}`"
            tabindex="0"
            role="button"
            :aria-label="`${describeEvent(d.e).title}, ${fmtTime(d.e.at)}`"
            @pointermove="eventTip($event, d)"
            @click="emit('event-click', d.e)"
            @keydown.enter="emit('event-click', d.e)"
          />
        </g>
        <!-- batas checkpoint -->
        <g v-for="s in dues" :key="s.zone" class="tl__due" :class="{ 'is-missed': s.missed }" @pointermove="showTip($event, { title: `Batas ${ZONE_INFO[s.zone].label}`, sub: `${fmtTimeShort(s.due)}${s.missed ? ' · terlewat (C3)' : s.reachedAt ? ' · tercapai ' + fmtTimeShort(s.reachedAt) : ''}` })">
          <line :x1="s.px" :x2="s.px" :y1="-2" :y2="lanes.total + 2" />
          <rect :x="s.px - 6" y="-4" width="12" :height="lanes.total + 8" fill="transparent" />
        </g>
        <g v-if="nowX != null" class="tl__now">
          <line :x1="nowX" :x2="nowX" y1="-4" :y2="lanes.total + 4" />
        </g>
        <g :transform="`translate(0,${lanes.total})`">
          <text v-for="t in ticks.ticks" :key="'x' + t" :x="x(t)" y="17" text-anchor="middle" class="tl__tick">{{ ticks.fmt(t) }}</text>
        </g>
      </g>
    </svg>
    <div v-if="tip" class="tl__tip" :style="{ left: Math.min(width - 210, tip.left + 12) + 'px', top: Math.max(0, tip.top - 52) + 'px' }" aria-hidden="true">
      <p class="tl__tip-title">{{ tip.title }}</p>
      <p class="tl__tip-sub">{{ tip.sub }}</p>
    </div>
  </div>
</template>

<style scoped>
.tl {
  position: relative;
  width: 100%;
}
svg {
  display: block;
  overflow: visible;
}
.tl__lane-label {
  fill: var(--text-3);
  font-size: 11px;
  font-weight: 500;
}
.tl__grid {
  stroke: var(--chart-grid);
  shape-rendering: crispEdges;
}
.tl__zone {
  fill: var(--surface-3);
}
.tl__zone.is-current {
  fill: var(--accent-soft-2);
}
.tl__zone-label {
  fill: var(--text);
  font-size: 11px;
  font-weight: 550;
  pointer-events: none;
}
.tl__track {
  fill: var(--surface-2);
}
.tl__hatch {
  stroke: var(--text-2);
  stroke-width: 1.5;
  opacity: 0.45;
}
.tl__freeze {
  stroke: var(--text-3);
  stroke-width: 1;
}
.tl__dot {
  fill: var(--chart-muted);
  stroke: var(--surface);
  stroke-width: 2;
  cursor: pointer;
  outline: none;
}
.tl__dot.tone-serious {
  fill: var(--serious);
}
.tl__dot.tone-critical {
  fill: var(--critical);
}
.tl__dot:focus-visible {
  stroke: var(--accent);
}
.tl__due line {
  stroke: var(--text-3);
  stroke-width: 1;
  stroke-dasharray: 3 3;
}
.tl__due.is-missed line {
  stroke: var(--critical);
}
.tl__now line {
  stroke: var(--accent);
  stroke-width: 1.5;
}
.tl__tick {
  fill: var(--text-3);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}
.tl__tip {
  position: absolute;
  z-index: 5;
  max-width: 220px;
  padding: 7px 10px;
  border-radius: var(--r);
  background: var(--surface);
  box-shadow: var(--shadow-pop);
  pointer-events: none;
  font-size: var(--fs-sm);
}
.tl__tip-title {
  font-weight: 550;
}
.tl__tip-sub {
  color: var(--text-2);
  font-variant-numeric: tabular-nums;
}
</style>
