<script setup>
import { ref } from 'vue';

const props = defineProps({
  modelValue: { type: [String, Number], required: true },
  options: { type: Array, required: true }, // { value, label, count?, icon?, tone? }
  label: { type: String, default: '' },
});
const emit = defineEmits(['update:modelValue']);
const list = ref(null);

function onKey(e) {
  const i = props.options.findIndex((o) => o.value === props.modelValue);
  let j = i;
  if (e.key === 'ArrowRight') j = (i + 1) % props.options.length;
  else if (e.key === 'ArrowLeft') j = (i - 1 + props.options.length) % props.options.length;
  else if (e.key === 'Home') j = 0;
  else if (e.key === 'End') j = props.options.length - 1;
  else return;
  e.preventDefault();
  emit('update:modelValue', props.options[j].value);
  list.value?.querySelectorAll('[role=tab]')[j]?.focus();
}
</script>

<template>
  <div ref="list" class="tabs" role="tablist" :aria-label="label || undefined" @keydown="onKey">
    <button
      v-for="o in options"
      :key="o.value"
      type="button"
      role="tab"
      class="tabs__tab"
      :class="{ 'is-active': o.value === modelValue }"
      :aria-selected="o.value === modelValue"
      :tabindex="o.value === modelValue ? 0 : -1"
      @click="emit('update:modelValue', o.value)"
    >
      <component :is="o.icon" v-if="o.icon" :size="15" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ o.label }}</span>
      <span v-if="o.count != null" class="tabs__count" :class="o.tone ? `tabs__count--${o.tone}` : ''">{{ o.count }}</span>
    </button>
  </div>
</template>

<style scoped>
.tabs {
  display: flex;
  align-items: stretch;
  gap: 18px;
  border-bottom: 1px solid var(--border);
  overflow-x: auto;
  scrollbar-width: none;
}
.tabs::-webkit-scrollbar {
  display: none;
}
.tabs__tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 38px;
  padding: 0 1px;
  font-size: var(--fs-base);
  font-weight: 500;
  color: var(--text-2);
  white-space: nowrap;
  transition: color var(--t-fast) var(--ease);
}
.tabs__tab:hover {
  color: var(--text);
}
.tabs__tab.is-active {
  color: var(--text);
}
.tabs__tab::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background: var(--text);
  transform: scaleX(0);
  transition: transform var(--t) var(--ease);
}
.tabs__tab.is-active::after {
  transform: scaleX(1);
}
.tabs__tab:focus-visible {
  box-shadow: none;
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
.tabs__count {
  min-width: 20px;
  height: 18px;
  padding: 0 6px;
  border-radius: 9px;
  background: var(--surface-3);
  color: var(--text-2);
  font-size: var(--fs-2xs);
  font-weight: 600;
  line-height: 18px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.tabs__count--critical {
  background: var(--critical-soft);
  color: var(--critical-ink);
}
.tabs__count--accent {
  background: var(--accent-soft);
  color: var(--accent-text);
}
</style>
