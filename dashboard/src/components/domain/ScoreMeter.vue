<script setup>
import { computed } from 'vue';
import { useSettings } from '../../stores/settings.js';
import { TIER_META } from '../../domain/uiMeta.js';

const props = defineProps({
  score: { type: Number, default: 0 },
  tier: { type: String, default: 'low' },
  size: { type: String, default: 'sm' }, // sm (tabel) | lg (panel)
  showTier: Boolean,
});
const settings = useSettings();
const pct = computed(() => Math.max(0, Math.min(100, props.score)));
const label = computed(() => `Skor risiko ${props.score} dari 100, tier ${TIER_META[props.tier]?.label ?? props.tier}`);
</script>

<template>
  <div class="meter" :class="[`meter--${size}`, `meter--${tier}`]" role="meter" :aria-valuenow="score" aria-valuemin="0" aria-valuemax="100" :aria-label="label">
    <span class="meter__num">{{ score }}</span>
    <span class="meter__track">
      <span class="meter__fill" :style="{ width: pct + '%' }" />
      <span class="meter__tick" :style="{ left: settings.rules.tierMedium + '%' }" />
      <span class="meter__tick" :style="{ left: settings.rules.tierHigh + '%' }" />
    </span>
    <span v-if="showTier" class="meter__tier">{{ TIER_META[tier]?.label }}</span>
  </div>
</template>

<style scoped>
.meter {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.meter__num {
  min-width: 22px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.meter__track {
  position: relative;
  width: 64px;
  height: 6px;
  border-radius: 3px;
  background: var(--surface-3);
  overflow: hidden;
}
.meter__fill {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: 3px;
  background: var(--good);
  transition: width var(--t-slow) var(--ease), background var(--t) var(--ease);
}
.meter--medium .meter__fill {
  background: var(--warning);
}
.meter--high .meter__fill {
  background: var(--critical);
}
.meter__tick {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  margin-left: -1px;
  background: var(--surface);
}
.meter__tier {
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.meter--lg {
  flex-direction: column;
  align-items: stretch;
  gap: 10px;
  width: 100%;
}
.meter--lg .meter__num {
  display: none;
}
.meter--lg .meter__track {
  width: 100%;
  height: 8px;
  border-radius: 4px;
}
</style>
