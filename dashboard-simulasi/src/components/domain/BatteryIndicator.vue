<script setup>
import { computed } from 'vue';
import { Plug } from '@lucide/vue';
import UiTooltip from '../ui/UiTooltip.vue';
import { batteryPct, fmtNum } from '../../lib/format.js';

const props = defineProps({
  mv: { type: Number, default: null },
  hasBattery: { type: Boolean, default: true },
});
const usb = computed(() => !props.hasBattery || props.mv == null || props.mv < 500);
const pct = computed(() => (usb.value ? null : batteryPct(props.mv)));
const low = computed(() => pct.value != null && pct.value <= 20);
const label = computed(() =>
  usb.value
    ? 'Daya USB 5 V (pembagi tegangan membaca 0 V tanpa baterai)'
    : `Baterai ${fmtNum(props.mv / 1000, 2)} V ≈ ${pct.value}% (perkiraan kurva Li-ion 1S, belum dikalibrasi)`,
);
</script>

<template>
  <UiTooltip :text="label">
    <span class="bat" :class="{ 'is-low': low }" tabindex="0" :aria-label="label">
      <template v-if="usb">
        <Plug :size="14" :stroke-width="1.8" class="bat__usb" aria-hidden="true" />
        <span class="bat__val">USB</span>
      </template>
      <template v-else>
        <span class="bat__cell" aria-hidden="true"><span class="bat__fill" :style="{ width: pct + '%' }" /></span>
        <span class="bat__val">{{ fmtNum(mv / 1000, 2) }} V</span>
      </template>
    </span>
  </UiTooltip>
</template>

<style scoped>
.bat {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--fs-sm);
  color: var(--text-2);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  cursor: default;
}
.bat__usb {
  color: var(--text-3);
}
.bat__cell {
  position: relative;
  width: 20px;
  height: 10px;
  border-radius: 3px;
  border: 1.5px solid var(--text-3);
  padding: 1px;
}
.bat__cell::after {
  content: '';
  position: absolute;
  right: -4px;
  top: 2px;
  width: 2px;
  height: 3px;
  border-radius: 0 1px 1px 0;
  background: var(--text-3);
}
.bat__fill {
  display: block;
  height: 100%;
  border-radius: 1px;
  background: var(--text-2);
}
.is-low .bat__fill {
  background: var(--critical);
}
.is-low .bat__val {
  color: var(--critical-ink);
  font-weight: 550;
}
</style>
