<script setup>
import { ref } from 'vue';
import { X } from '@lucide/vue';

const props = defineProps({
  modelValue: { type: [String, Number], default: '' },
  type: { type: String, default: 'text' },
  placeholder: { type: String, default: '' },
  icon: { type: [Object, Function], default: null },
  suffix: { type: String, default: '' },
  size: { type: String, default: 'md' },
  clearable: Boolean,
  invalid: Boolean,
  disabled: Boolean,
  id: { type: String, default: undefined },
  label: { type: String, default: '' },
  autocomplete: { type: String, default: 'off' },
  min: { type: [Number, String], default: undefined },
  max: { type: [Number, String], default: undefined },
  step: { type: [Number, String], default: undefined },
  maxlength: { type: [Number, String], default: undefined },
  inputmode: { type: String, default: undefined },
  mono: Boolean,
});
const emit = defineEmits(['update:modelValue', 'enter', 'escape', 'blur']);
const el = ref(null);

function onInput(e) {
  const v = e.target.value;
  if (props.type === 'number') emit('update:modelValue', v === '' ? '' : Number(v));
  else emit('update:modelValue', v);
}
function clear() {
  emit('update:modelValue', '');
  el.value?.focus();
}
function onKey(e) {
  if (e.key === 'Enter') emit('enter', e);
  if (e.key === 'Escape' && props.clearable && props.modelValue !== '') {
    e.stopPropagation();
    clear();
  } else if (e.key === 'Escape') emit('escape', e);
}
defineExpose({ focus: () => el.value?.focus(), select: () => el.value?.select() });
</script>

<template>
  <div class="control" :class="[{ 'control--sm': size === 'sm', 'is-invalid': invalid, 'is-disabled': disabled }]">
    <component :is="icon" v-if="icon" :size="size === 'sm' ? 14 : 15" :stroke-width="1.8" class="control__icon" aria-hidden="true" />
    <input
      :id="id"
      ref="el"
      :type="type"
      :value="modelValue"
      :placeholder="placeholder"
      :disabled="disabled"
      :autocomplete="autocomplete"
      :aria-label="label || undefined"
      :aria-invalid="invalid || undefined"
      :min="min"
      :max="max"
      :step="step"
      :maxlength="maxlength"
      :inputmode="inputmode"
      :class="{ mono }"
      spellcheck="false"
      @input="onInput"
      @keydown="onKey"
      @blur="emit('blur', $event)"
    />
    <button v-if="clearable && modelValue !== '' && modelValue != null" type="button" class="control__clear" aria-label="Hapus isian" @click="clear">
      <X :size="13" :stroke-width="2" />
    </button>
    <span v-if="suffix" class="control__suffix">{{ suffix }}</span>
    <slot name="suffix" />
  </div>
</template>

<style scoped>
.control__clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  color: var(--text-3);
  background: var(--surface-3);
}
.control__clear:hover {
  color: var(--text);
}
</style>
