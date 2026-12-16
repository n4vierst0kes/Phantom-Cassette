<script setup>
defineProps({
  modelValue: { type: String, default: '' },
  placeholder: { type: String, default: '' },
  rows: { type: Number, default: 3 },
  id: { type: String, default: undefined },
  invalid: Boolean,
  maxlength: { type: [Number, String], default: undefined },
});
const emit = defineEmits(['update:modelValue']);
</script>

<template>
  <div class="control control--textarea" :class="{ 'is-invalid': invalid }">
    <textarea
      :id="id"
      :value="modelValue"
      :placeholder="placeholder"
      :rows="rows"
      :maxlength="maxlength"
      @input="emit('update:modelValue', $event.target.value)"
    />
  </div>
</template>
