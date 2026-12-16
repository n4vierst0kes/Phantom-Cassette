<script setup>
import { CheckboxRoot, CheckboxIndicator } from 'reka-ui';
import { Check, Minus } from '@lucide/vue';

defineProps({
  modelValue: { type: [Boolean, String], default: false }, // true | false | 'indeterminate'
  disabled: Boolean,
  label: { type: String, default: '' },
  id: { type: String, default: undefined },
});
const emit = defineEmits(['update:modelValue']);
</script>

<template>
  <CheckboxRoot
    :id="id"
    :model-value="modelValue"
    :disabled="disabled"
    class="checkbox"
    :aria-label="label || undefined"
    @update:model-value="(v) => emit('update:modelValue', v)"
    @click.stop
  >
    <CheckboxIndicator class="checkbox__ind">
      <Minus v-if="modelValue === 'indeterminate'" :size="12" :stroke-width="3" />
      <Check v-else :size="12" :stroke-width="3" />
    </CheckboxIndicator>
  </CheckboxRoot>
</template>

<style scoped>
.checkbox {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  border-radius: 4px;
  border: 1.5px solid var(--border-strong);
  background: var(--surface);
  transition: background var(--t-fast) var(--ease), border-color var(--t-fast) var(--ease);
}
.checkbox:hover {
  border-color: var(--text-3);
}
.checkbox[data-state='checked'],
.checkbox[data-state='indeterminate'] {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.checkbox__ind {
  display: inline-flex;
}
</style>
