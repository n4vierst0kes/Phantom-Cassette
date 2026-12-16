<script setup>
import { computed } from 'vue';
import { RouterLink } from 'vue-router';

const props = defineProps({
  variant: { type: String, default: 'secondary' }, // primary | secondary | ghost | danger | subtle
  size: { type: String, default: 'md' }, // sm | md
  icon: { type: [Object, Function], default: null },
  iconRight: { type: [Object, Function], default: null },
  loading: Boolean,
  disabled: Boolean,
  block: Boolean,
  type: { type: String, default: 'button' },
  to: { type: [String, Object], default: null },
});

const tag = computed(() => (props.to ? RouterLink : 'button'));
const iconSize = computed(() => (props.size === 'sm' ? 14 : 16));
</script>

<template>
  <component
    :is="tag"
    :to="to || undefined"
    :type="to ? undefined : type"
    class="btn"
    :class="[`btn--${variant}`, `btn--${size}`, { 'btn--block': block, 'btn--icon-only': !$slots.default }]"
    :disabled="to ? undefined : disabled || loading"
    :aria-disabled="to && disabled ? 'true' : undefined"
    :aria-busy="loading || undefined"
  >
    <span v-if="loading" class="btn__spinner" aria-hidden="true" />
    <component :is="icon" v-else-if="icon" :size="iconSize" :stroke-width="1.8" aria-hidden="true" />
    <span v-if="$slots.default" class="btn__label"><slot /></span>
    <component :is="iconRight" v-if="iconRight" :size="iconSize" :stroke-width="1.8" aria-hidden="true" />
  </component>
</template>

<style scoped>
.btn {
  --h: var(--control-h);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  height: var(--h);
  padding: 0 13px;
  border-radius: var(--r);
  font-size: var(--fs-base);
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  border: 1px solid transparent;
  text-decoration: none !important;
  transition:
    background var(--t-fast) var(--ease),
    border-color var(--t-fast) var(--ease),
    color var(--t-fast) var(--ease),
    box-shadow var(--t-fast) var(--ease),
    transform var(--t-fast) var(--ease);
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}
.btn:active:not(:disabled) {
  transform: translateY(0.5px);
}
.btn:disabled,
.btn[aria-disabled='true'] {
  opacity: 0.5;
  cursor: not-allowed;
}
.btn--sm {
  --h: var(--control-h-sm);
  padding: 0 10px;
  font-size: var(--fs-sm);
  gap: 6px;
  border-radius: var(--r-sm);
}
.btn--icon-only {
  width: var(--h);
  padding: 0;
}
.btn--block {
  width: 100%;
}
.btn--primary {
  background: var(--accent);
  color: var(--text-on-accent);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 1px 2px rgba(10, 40, 90, 0.18);
}
.btn--primary:hover:not(:disabled) {
  background: var(--accent-hover);
}
.btn--secondary {
  background: var(--surface);
  color: var(--text);
  border-color: var(--border);
  box-shadow: var(--shadow-xs);
}
.btn--secondary:hover:not(:disabled) {
  background: var(--surface-2);
  border-color: var(--border-strong);
}
.btn--ghost {
  background: transparent;
  color: var(--text-2);
}
.btn--ghost:hover:not(:disabled) {
  background: var(--surface-hover);
  color: var(--text);
}
.btn--subtle {
  background: var(--surface-3);
  color: var(--text);
}
.btn--subtle:hover:not(:disabled) {
  background: var(--surface-active);
}
.btn--danger {
  background: var(--critical);
  color: #fff;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14);
}
.btn--danger:hover:not(:disabled) {
  background: #c93334;
}
.btn__label {
  overflow: hidden;
  text-overflow: ellipsis;
}
.btn__spinner {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 2px solid currentColor;
  border-right-color: transparent;
  animation: spin 0.7s linear infinite;
}
</style>
