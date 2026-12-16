<script setup>
import { computed } from 'vue';
import {
  SelectRoot,
  SelectTrigger,
  SelectValue,
  SelectIcon,
  SelectPortal,
  SelectContent,
  SelectViewport,
  SelectItem,
  SelectItemText,
  SelectItemIndicator,
} from 'reka-ui';
import { ChevronDown, Check } from '@lucide/vue';

const props = defineProps({
  modelValue: { type: [String, Number], default: null },
  options: { type: Array, required: true }, // { value, label, icon?, hint?, disabled? }
  placeholder: { type: String, default: 'Pilih…' },
  size: { type: String, default: 'md' },
  icon: { type: [Object, Function], default: null },
  label: { type: String, default: '' },
  prefix: { type: String, default: '' },
  disabled: Boolean,
  block: Boolean,
  align: { type: String, default: 'start' },
  id: { type: String, default: undefined },
});
const emit = defineEmits(['update:modelValue']);
const current = computed(() => props.options.find((o) => o.value === props.modelValue) ?? null);
const leadIcon = computed(() => current.value?.icon || props.icon);
</script>

<template>
  <SelectRoot :model-value="modelValue ?? undefined" :disabled="disabled" @update:model-value="(v) => emit('update:modelValue', v)">
    <SelectTrigger
      :id="id"
      class="select"
      :class="[`select--${size}`, { 'select--block': block, 'is-placeholder': !current }]"
      :aria-label="label || undefined"
    >
      <component :is="leadIcon" v-if="leadIcon" :size="size === 'sm' ? 14 : 15" :stroke-width="1.8" class="select__lead" aria-hidden="true" />
      <span v-if="prefix" class="select__prefix">{{ prefix }}</span>
      <span class="select__value">
        <SelectValue :placeholder="placeholder">{{ current ? current.label : placeholder }}</SelectValue>
      </span>
      <SelectIcon as-child>
        <ChevronDown :size="14" :stroke-width="2" class="select__chev" aria-hidden="true" />
      </SelectIcon>
    </SelectTrigger>
    <SelectPortal>
      <SelectContent position="popper" :side-offset="5" :align="align" :body-lock="false" class="menu select-content">
        <SelectViewport class="select-viewport">
          <SelectItem v-for="o in options" :key="o.value" :value="o.value" :disabled="o.disabled" class="menu-item">
            <component :is="o.icon" v-if="o.icon" :size="15" :stroke-width="1.8" class="menu-item__icon" aria-hidden="true" />
            <SelectItemText>{{ o.label }}</SelectItemText>
            <span v-if="o.hint" class="menu-item__hint">{{ o.hint }}</span>
            <SelectItemIndicator class="menu-item__check"><Check :size="14" :stroke-width="2.2" /></SelectItemIndicator>
          </SelectItem>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>

<style scoped>
.select {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: var(--control-h);
  padding: 0 9px 0 11px;
  border-radius: var(--r);
  border: 1px solid var(--border);
  background: var(--surface);
  box-shadow: var(--shadow-xs);
  font-size: var(--fs-base);
  color: var(--text);
  min-width: 0;
  max-width: 100%;
  transition: border-color var(--t-fast) var(--ease), background var(--t-fast) var(--ease);
  text-align: left;
}
.select:hover:not(:disabled) {
  border-color: var(--border-strong);
}
.select[data-state='open'] {
  border-color: var(--accent);
  box-shadow: var(--focus-ring);
}
.select:disabled {
  opacity: 0.55;
}
.select--sm {
  height: var(--control-h-sm);
  padding: 0 7px 0 9px;
  font-size: var(--fs-sm);
  border-radius: var(--r-sm);
}
.select--block {
  width: 100%;
}
.select__lead {
  color: var(--text-2);
}
.select__prefix {
  color: var(--text-2);
  white-space: nowrap;
}
.select__value {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}
.is-placeholder .select__value {
  color: var(--text-3);
  font-weight: 400;
}
.select__chev {
  color: var(--text-3);
  margin-left: 2px;
}
</style>
