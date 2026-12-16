<script setup>
import { computed } from 'vue';
import { Check, TriangleAlert } from '@lucide/vue';
import { ZONES, ZONE_INFO } from '../../domain/constants.js';
import { ZONE_META } from '../../domain/uiMeta.js';
import { fmtTimeShort } from '../../lib/format.js';

const props = defineProps({
  trip: { type: Object, required: true },
  compact: Boolean,
});

const steps = computed(() => {
  const t = props.trip;
  const cur = ZONES.indexOf(t.zone);
  const closed = t.status !== 'active';
  return ZONES.map((z, i) => {
    const hist = t.zoneHistory?.find((h) => h.zone === z);
    const cp = t.schedule?.find((s) => s.zone === z);
    let state = 'todo';
    if (i < cur || (closed && i <= cur)) state = 'done';
    else if (i === cur) state = 'current';
    return {
      zone: z,
      label: ZONE_INFO[z].label,
      icon: ZONE_META[z].icon,
      state,
      reachedAt: hist?.at ?? null,
      due: cp?.due ?? null,
      missed: !!cp?.missed,
    };
  });
});
const currentLabel = computed(() => ZONE_INFO[props.trip.zone]?.label ?? props.trip.zone);
</script>

<template>
  <div v-if="compact" class="zc" :aria-label="`Zona ${currentLabel}`">
    <span class="zc__bars" aria-hidden="true">
      <span v-for="s in steps" :key="s.zone" class="zc__bar" :class="[`is-${s.state}`, { 'is-missed': s.missed }]" />
    </span>
    <span class="zc__label">{{ currentLabel }}</span>
  </div>
  <ol v-else class="zs" aria-label="Zona trip">
    <li v-for="(s, i) in steps" :key="s.zone" class="zs__step" :class="[`is-${s.state}`, { 'is-missed': s.missed }]" :aria-current="s.state === 'current' ? 'step' : undefined">
      <div class="zs__rail">
        <span class="zs__line zs__line--l" :class="{ hidden: i === 0 }" />
        <span class="zs__dot">
          <Check v-if="s.state === 'done'" :size="13" :stroke-width="2.6" />
          <component :is="s.icon" v-else :size="14" :stroke-width="1.9" />
        </span>
        <span class="zs__line zs__line--r" :class="{ hidden: i === steps.length - 1 }" />
      </div>
      <div class="zs__text">
        <span class="zs__label">{{ s.label }}</span>
        <span class="zs__sub">
          <template v-if="s.reachedAt">{{ fmtTimeShort(s.reachedAt) }}</template>
          <template v-else-if="s.missed"><TriangleAlert :size="11" :stroke-width="2.2" /> terlewat {{ fmtTimeShort(s.due) }}</template>
          <template v-else-if="s.due">batas {{ fmtTimeShort(s.due) }}</template>
          <template v-else>–</template>
        </span>
      </div>
    </li>
  </ol>
</template>

<style scoped>
.zc {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.zc__bars {
  display: inline-flex;
  gap: 2px;
}
.zc__bar {
  width: 12px;
  height: 4px;
  border-radius: 2px;
  background: var(--border-strong);
}
.zc__bar.is-done {
  background: var(--text-3);
}
.zc__bar.is-current {
  background: var(--accent);
}
.zc__bar.is-missed {
  background: var(--critical);
}
.zc__label {
  font-size: var(--fs-sm);
  color: var(--text);
  font-weight: 500;
  white-space: nowrap;
}
.zs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.zs__step {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 0;
}
.zs__rail {
  display: flex;
  align-items: center;
  width: 100%;
}
.zs__line {
  flex: 1;
  height: 2px;
  background: var(--border);
}
.zs__line.hidden {
  visibility: hidden;
}
.is-done .zs__line--r,
.is-current .zs__line--l,
.is-done .zs__line--l {
  background: var(--text-3);
}
.is-current .zs__line--l {
  background: var(--accent);
}
.zs__dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 1.5px solid var(--border-strong);
  background: var(--surface);
  color: var(--text-3);
  flex-shrink: 0;
  transition: all var(--t) var(--ease);
}
.is-done .zs__dot {
  border-color: transparent;
  background: var(--surface-3);
  color: var(--text-2);
}
.is-current .zs__dot {
  border-color: var(--accent);
  background: var(--accent);
  color: #fff;
  box-shadow: 0 0 0 4px var(--accent-soft-2);
}
.is-missed:not(.is-done):not(.is-current) .zs__dot {
  border-color: var(--critical);
  color: var(--critical-ink);
}
.zs__text {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-top: 8px;
  text-align: center;
  min-width: 0;
}
.zs__label {
  font-size: var(--fs-sm);
  font-weight: 550;
  color: var(--text-2);
}
.is-current .zs__label {
  color: var(--text);
}
.zs__sub {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: var(--fs-xs);
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.is-missed .zs__sub {
  color: var(--critical-ink);
}
</style>
