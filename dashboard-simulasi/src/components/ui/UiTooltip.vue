<script setup>
import { TooltipRoot, TooltipTrigger, TooltipPortal, TooltipContent } from 'reka-ui';

defineProps({
  text: { type: String, default: '' },
  side: { type: String, default: 'top' },
  disabled: Boolean,
});
</script>

<template>
  <TooltipRoot v-if="!disabled && (text || $slots.content)">
    <TooltipTrigger as-child>
      <slot />
    </TooltipTrigger>
    <TooltipPortal>
      <TooltipContent :side="side" :side-offset="6" class="tooltip" :collision-padding="8">
        <slot name="content">{{ text }}</slot>
      </TooltipContent>
    </TooltipPortal>
  </TooltipRoot>
  <slot v-else />
</template>

<style>
.tooltip {
  z-index: 80;
  max-width: 280px;
  padding: 6px 9px;
  border-radius: var(--r-sm);
  background: #17191e;
  color: #f2f3f5;
  font-size: var(--fs-sm);
  line-height: 1.4;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.22);
  animation: tooltip-in 120ms var(--ease);
}
[data-theme='dark'] .tooltip {
  background: #f1f2f4;
  color: #15171c;
}
@keyframes tooltip-in {
  from {
    opacity: 0;
    transform: translateY(2px);
  }
}
</style>
