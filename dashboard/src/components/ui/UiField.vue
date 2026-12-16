<script setup>
import { CircleAlert } from '@lucide/vue';

defineProps({
  label: { type: String, default: '' },
  hint: { type: String, default: '' },
  error: { type: String, default: '' },
  optional: Boolean,
  for: { type: String, default: undefined },
});
</script>

<template>
  <div class="field">
    <label v-if="label" class="field__label" :for="$props.for">
      {{ label }}<span v-if="optional" class="opt">(opsional)</span>
      <slot name="label-extra" />
    </label>
    <slot />
    <p v-if="error" class="field__error" role="alert"><CircleAlert :size="13" :stroke-width="2" />{{ error }}</p>
    <p v-else-if="hint" class="field__hint">{{ hint }}</p>
  </div>
</template>
