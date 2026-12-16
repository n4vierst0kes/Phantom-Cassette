<script setup>
import { SwitchRoot, SwitchThumb } from 'reka-ui';

defineProps({
  modelValue: Boolean,
  disabled: Boolean,
  label: { type: String, default: '' },
  description: { type: String, default: '' },
  id: { type: String, default: undefined },
  size: { type: String, default: 'md' },
  ariaLabel: { type: String, default: '' },
});
const emit = defineEmits(['update:modelValue']);
</script>

<template>
  <label class="switch-row" :class="{ 'is-disabled': disabled, 'switch-row--bare': !label }">
    <span v-if="label" class="switch-row__text">
      <span class="switch-row__label">{{ label }}</span>
      <span v-if="description" class="switch-row__desc">{{ description }}</span>
    </span>
    <SwitchRoot
      :id="id"
      :model-value="modelValue"
      :disabled="disabled"
      class="switch"
      :class="`switch--${size}`"
      :aria-label="label || ariaLabel || undefined"
      @update:model-value="(v) => emit('update:modelValue', v)"
    >
      <SwitchThumb class="switch__thumb" />
    </SwitchRoot>
  </label>
</template>

<style scoped>
.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  cursor: pointer;
}
.switch-row--bare {
  display: inline-flex;
}
.switch-row.is-disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.switch-row__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.switch-row__label {
  font-weight: 500;
}
.switch-row__desc {
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.switch {
  position: relative;
  flex-shrink: 0;
  width: 34px;
  height: 20px;
  border-radius: 999px;
  background: var(--border-strong);
  transition: background var(--t) var(--ease);
}
.switch--sm {
  width: 28px;
  height: 16px;
}
.switch[data-state='checked'] {
  background: var(--accent);
}
.switch__thumb {
  display: block;
  width: 16px;
  height: 16px;
  margin-left: 2px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  transition: transform var(--t) var(--ease);
}
.switch--sm .switch__thumb {
  width: 12px;
  height: 12px;
}
.switch__thumb[data-state='checked'] {
  transform: translateX(14px);
}
.switch--sm .switch__thumb[data-state='checked'] {
  transform: translateX(12px);
}
</style>
