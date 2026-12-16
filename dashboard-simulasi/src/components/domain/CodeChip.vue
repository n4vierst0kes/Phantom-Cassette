<script setup>
import { computed } from 'vue';
import UiTooltip from '../ui/UiTooltip.vue';
import { REASON_CODES } from '../../domain/constants.js';
import { useSettings } from '../../stores/settings.js';

const props = defineProps({
  code: { type: String, required: true },
  counted: { type: Boolean, default: true },
  count: { type: Number, default: 0 },
  showWeight: Boolean,
});
const settings = useSettings();
const info = computed(() => REASON_CODES[props.code] ?? { title: props.code, short: props.code });
const weight = computed(() => settings.rules.weights[props.code] ?? info.value.weight ?? 0);
const tip = computed(
  () => `${props.code} · ${info.value.title} · bobot +${weight.value}${props.counted ? '' : ' (tidak dihitung lagi)'}${info.value.proposed ? ' · bobot usulan' : ''}`,
);
</script>

<template>
  <UiTooltip :text="tip">
    <span class="code" :class="{ 'is-uncounted': !counted, 'is-heavy': counted && weight >= 50 }" tabindex="0">
      {{ code }}<span v-if="count > 1" class="code__n">×{{ count }}</span><span v-if="showWeight" class="code__w">+{{ weight }}</span>
    </span>
  </UiTooltip>
</template>

<style scoped>
.code {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 20px;
  padding: 0 6px;
  border-radius: 5px;
  font-family: var(--font-mono);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
  background: var(--serious-soft);
  color: var(--serious-ink);
  white-space: nowrap;
  cursor: default;
}
.code.is-heavy {
  background: var(--critical-soft);
  color: var(--critical-ink);
}
.code.is-uncounted {
  background: var(--surface-3);
  color: var(--text-3);
  text-decoration: line-through;
  text-decoration-thickness: 1px;
}
.code__n,
.code__w {
  font-weight: 500;
  opacity: 0.8;
}
</style>
