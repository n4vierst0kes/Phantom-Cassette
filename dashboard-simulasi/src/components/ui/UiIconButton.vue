<script setup>
import UiTooltip from './UiTooltip.vue';

defineProps({
  icon: { type: [Object, Function], required: true },
  label: { type: String, required: true },
  size: { type: String, default: 'md' },
  active: Boolean,
  tooltip: { type: Boolean, default: true },
  badge: { type: [Number, String], default: null },
  disabled: Boolean,
});
</script>

<template>
  <UiTooltip :text="label" :disabled="!tooltip">
    <button
      type="button"
      class="icon-btn"
      :class="[`icon-btn--${size}`, { 'is-active': active }]"
      :aria-label="label"
      :aria-pressed="active || undefined"
      :disabled="disabled"
      v-bind="$attrs"
    >
      <component :is="icon" :size="size === 'sm' ? 15 : 17" :stroke-width="1.8" aria-hidden="true" />
      <span v-if="badge != null && badge !== 0" class="icon-btn__badge">{{ badge }}</span>
    </button>
  </UiTooltip>
</template>

<script>
export default { inheritAttrs: false };
</script>

<style scoped>
.icon-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--control-h);
  height: var(--control-h);
  border-radius: var(--r);
  color: var(--text-2);
  transition:
    background var(--t-fast) var(--ease),
    color var(--t-fast) var(--ease);
}
.icon-btn--sm {
  width: var(--control-h-sm);
  height: var(--control-h-sm);
  border-radius: var(--r-sm);
}
.icon-btn:hover:not(:disabled) {
  background: var(--surface-hover);
  color: var(--text);
}
.icon-btn.is-active {
  background: var(--surface-active);
  color: var(--text);
}
.icon-btn:disabled {
  opacity: 0.45;
}
.icon-btn__badge {
  position: absolute;
  top: 3px;
  right: 2px;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 8px;
  background: var(--critical);
  color: #fff;
  font-size: 10px;
  font-weight: 650;
  line-height: 16px;
  text-align: center;
  box-shadow: 0 0 0 2px var(--bg);
  font-variant-numeric: tabular-nums;
}
</style>
