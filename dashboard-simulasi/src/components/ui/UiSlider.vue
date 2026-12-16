<script setup>
import { computed } from 'vue';
import { SliderRoot, SliderTrack, SliderRange, SliderThumb } from 'reka-ui';

const props = defineProps({
  modelValue: { type: Number, required: true },
  min: { type: Number, default: 0 },
  max: { type: Number, default: 100 },
  step: { type: Number, default: 1 },
  label: { type: String, required: true },
  disabled: Boolean,
});
const emit = defineEmits(['update:modelValue', 'commit']);
const arr = computed(() => [props.modelValue]);
</script>

<template>
  <SliderRoot
    :model-value="arr"
    :min="min"
    :max="max"
    :step="step"
    :disabled="disabled"
    class="slider"
    @update:model-value="(v) => v && emit('update:modelValue', v[0])"
    @value-commit="(v) => v && emit('commit', v[0])"
  >
    <SliderTrack class="slider__track">
      <SliderRange class="slider__range" />
    </SliderTrack>
    <SliderThumb class="slider__thumb" :aria-label="label" />
  </SliderRoot>
</template>

<style scoped>
.slider {
  position: relative;
  display: flex;
  align-items: center;
  height: 20px;
  width: 100%;
  touch-action: none;
  user-select: none;
}
.slider[data-disabled] {
  opacity: 0.5;
}
.slider__track {
  position: relative;
  flex: 1;
  height: 4px;
  border-radius: 4px;
  background: var(--surface-3);
}
.slider__range {
  position: absolute;
  height: 100%;
  border-radius: 4px;
  background: var(--accent);
}
.slider__thumb {
  display: block;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
  border: 1.5px solid var(--accent);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
  transition: box-shadow var(--t-fast) var(--ease);
}
.slider__thumb:hover {
  box-shadow: 0 0 0 4px var(--accent-soft-2);
}
.slider__thumb:focus-visible {
  box-shadow: var(--focus-ring);
  border-radius: 50%;
}
</style>
