<script setup>
import { computed } from 'vue';
import UiTooltip from '../ui/UiTooltip.vue';

const props = defineProps({
  rssi: { type: Number, default: null },
  showValue: Boolean,
  stale: Boolean,
});
// Ambang tampilan (bukan dari datasheet): ≥ −60 sangat baik, ≥ −67 baik, ≥ −75 cukup, lainnya lemah
const level = computed(() => {
  const r = props.rssi;
  if (r == null || props.stale) return 0;
  if (r >= -60) return 4;
  if (r >= -67) return 3;
  if (r >= -75) return 2;
  return 1;
});
const label = computed(() => {
  if (props.rssi == null) return 'Tidak ada data sinyal';
  const q = ['tidak ada', 'lemah', 'cukup', 'baik', 'sangat baik'][level.value];
  return `RSSI ${props.rssi} dBm (${q})${props.stale ? ' · data terakhir' : ''}`;
});
</script>

<template>
  <UiTooltip :text="label">
    <span class="sig" :class="[`sig--${level}`, { 'is-stale': stale }]" tabindex="0" :aria-label="label">
      <span v-for="i in 4" :key="i" class="sig__bar" :class="{ on: i <= level }" :style="{ height: 3 + i * 2.5 + 'px' }" />
      <span v-if="showValue" class="sig__val">{{ rssi == null ? '–' : rssi.toString().replace('-', '−') }}<small v-if="rssi != null"> dBm</small></span>
    </span>
  </UiTooltip>
</template>

<style scoped>
.sig {
  display: inline-flex;
  align-items: flex-end;
  gap: 2px;
  height: 14px;
  cursor: default;
}
.sig__bar {
  width: 3px;
  border-radius: 1px;
  background: var(--border-strong);
}
.sig__bar.on {
  background: var(--text-2);
}
.sig--1 .sig__bar.on {
  background: var(--serious);
}
.is-stale .sig__bar.on {
  background: var(--text-3);
}
.sig__val {
  margin-left: 6px;
  align-self: center;
  font-variant-numeric: tabular-nums;
  font-size: var(--fs-sm);
  color: var(--text-2);
  line-height: 1;
}
.sig__val small {
  font-size: inherit;
  color: var(--text-3);
}
</style>
