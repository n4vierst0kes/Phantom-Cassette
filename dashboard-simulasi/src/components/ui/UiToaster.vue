<script setup>
import { Info, CircleCheck, TriangleAlert, Siren, X } from '@lucide/vue';
import { useUi } from '../../stores/ui.js';

const ui = useUi();
const ICONS = { info: Info, good: CircleCheck, warning: TriangleAlert, critical: Siren };
function run(t) {
  t.action?.run?.();
  ui.dismiss(t.id);
}
</script>

<template>
  <div class="toaster" aria-live="polite" aria-relevant="additions">
    <TransitionGroup name="toast">
      <div v-for="t in ui.toasts" :key="t.id" class="toast" :class="`toast--${t.tone}`" :role="t.tone === 'critical' ? 'alert' : 'status'">
        <span class="toast__icon"><component :is="ICONS[t.tone] || Info" :size="16" :stroke-width="2" /></span>
        <div class="toast__body">
          <p class="toast__title">{{ t.title }}</p>
          <p v-if="t.detail" class="toast__detail">{{ t.detail }}</p>
        </div>
        <button v-if="t.action" type="button" class="toast__action" @click="run(t)">{{ t.action.label }}</button>
        <button type="button" class="toast__close" aria-label="Tutup notifikasi" @click="ui.dismiss(t.id)"><X :size="14" /></button>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.toaster {
  position: fixed;
  z-index: 90;
  right: 16px;
  bottom: 16px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  pointer-events: none;
  width: min(380px, calc(100vw - 24px));
}
.toast {
  pointer-events: auto;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  padding: 11px 10px 11px 12px;
  border-radius: var(--r-lg);
  background: var(--surface);
  box-shadow: var(--shadow-pop);
  color: var(--text);
}
.toast__icon {
  display: inline-flex;
  margin-top: 1px;
  color: var(--accent-text);
}
.toast--good .toast__icon {
  color: var(--good-ink);
}
.toast--warning .toast__icon {
  color: var(--warning-ink);
}
.toast--critical {
  box-shadow: var(--shadow-pop), inset 3px 0 0 var(--critical);
}
.toast--critical .toast__icon {
  color: var(--critical-ink);
}
.toast__body {
  flex: 1;
  min-width: 0;
}
.toast__title {
  font-weight: 550;
  font-size: var(--fs-base);
  line-height: 1.35;
}
.toast__detail {
  margin-top: 2px;
  color: var(--text-2);
  font-size: var(--fs-sm);
  overflow-wrap: anywhere;
}
.toast__action {
  align-self: center;
  height: 26px;
  padding: 0 9px;
  border-radius: var(--r-sm);
  background: var(--surface-3);
  font-size: var(--fs-sm);
  font-weight: 550;
  white-space: nowrap;
}
.toast__action:hover {
  background: var(--surface-active);
}
.toast__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: var(--r-xs);
  color: var(--text-3);
}
.toast__close:hover {
  color: var(--text);
  background: var(--surface-hover);
}
.toast-enter-active {
  transition: opacity 220ms var(--ease), transform 220ms var(--ease);
}
.toast-leave-active {
  transition: opacity 150ms ease-in, transform 150ms ease-in;
}
.toast-enter-from {
  opacity: 0;
  transform: translateY(10px) scale(0.98);
}
.toast-leave-to {
  opacity: 0;
  transform: translateX(16px);
}
.toast-move {
  transition: transform 220ms var(--ease);
}
@media (max-width: 639px) {
  .toaster {
    right: 12px;
    left: 12px;
    bottom: 12px;
    width: auto;
  }
}
</style>
