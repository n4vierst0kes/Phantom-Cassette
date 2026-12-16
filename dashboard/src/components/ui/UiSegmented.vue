<script setup>
import { ToggleGroupRoot, ToggleGroupItem } from 'reka-ui';
import UiTooltip from './UiTooltip.vue';

const props = defineProps({
  modelValue: { type: [String, Number], required: true },
  options: { type: Array, required: true }, // { value, label?, icon?, title? }
  size: { type: String, default: 'md' },
  label: { type: String, default: '' },
  block: Boolean,
});
const emit = defineEmits(['update:modelValue']);
function onUpdate(v) {
  // Segmented control selalu punya satu pilihan: klik ulang tidak mengosongkan.
  if (v === undefined || v === null || v === '') return;
  if (v !== props.modelValue) emit('update:modelValue', v);
}
</script>

<template>
  <ToggleGroupRoot
    type="single"
    :model-value="modelValue"
    class="seg"
    :class="[`seg--${size}`, { 'seg--block': block }]"
    :aria-label="label || undefined"
    @update:model-value="onUpdate"
  >
    <template v-for="o in options" :key="o.value">
      <UiTooltip :text="o.title || ''" :disabled="!o.title || !!o.label">
        <ToggleGroupItem :value="o.value" class="seg__item" :aria-label="o.label || o.title">
          <component :is="o.icon" v-if="o.icon" :size="size === 'sm' ? 14 : 15" :stroke-width="1.8" aria-hidden="true" />
          <span v-if="o.label">{{ o.label }}</span>
        </ToggleGroupItem>
      </UiTooltip>
    </template>
  </ToggleGroupRoot>
</template>

<style scoped>
.seg {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  height: var(--control-h);
  border-radius: var(--r);
  background: var(--surface-3);
  max-width: 100%;
  overflow-x: auto;
  scrollbar-width: none;
}
.seg::-webkit-scrollbar {
  display: none;
}
.seg--block {
  display: flex;
  width: 100%;
}
.seg--block .seg__item {
  flex: 1;
}
.seg--sm {
  height: var(--control-h-sm);
  border-radius: var(--r-sm);
}
.seg__item {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 100%;
  padding: 0 11px;
  border-radius: calc(var(--r) - 2px);
  font-size: var(--fs-sm);
  font-weight: 500;
  color: var(--text-2);
  white-space: nowrap;
  transition: background var(--t-fast) var(--ease), color var(--t-fast) var(--ease), box-shadow var(--t-fast) var(--ease);
}
.seg--sm .seg__item {
  padding: 0 9px;
  border-radius: 4px;
}
.seg__item:hover {
  color: var(--text);
}
.seg__item[data-state='on'] {
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 1px 2px rgba(16, 19, 26, 0.08), 0 0 0 1px var(--border);
}
[data-theme='dark'] .seg__item[data-state='on'] {
  background: var(--border-strong);
  box-shadow: none;
}
</style>
