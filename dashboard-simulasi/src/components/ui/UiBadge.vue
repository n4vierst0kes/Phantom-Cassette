<script setup>
defineProps({
  tone: { type: String, default: 'neutral' }, // neutral | accent | good | warning | serious | critical | sleep
  icon: { type: [Object, Function], default: null },
  dot: Boolean,
  pulse: Boolean,
  size: { type: String, default: 'md' },
  solid: Boolean,
});
</script>

<template>
  <span class="badge" :class="[`badge--${tone}`, `badge--${size}`, { 'badge--solid': solid }]">
    <span v-if="dot" class="badge__dot" :class="{ 'is-pulse': pulse }" aria-hidden="true" />
    <component :is="icon" v-else-if="icon" :size="size === 'sm' ? 12 : 13" :stroke-width="2" aria-hidden="true" />
    <slot />
  </span>
</template>

<style scoped>
.badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 8px;
  border-radius: var(--r-pill);
  font-size: var(--fs-xs);
  font-weight: 550;
  line-height: 1;
  white-space: nowrap;
  background: var(--neutral-soft);
  color: var(--text-2);
}
.badge--sm {
  height: 19px;
  padding: 0 7px;
  font-size: var(--fs-2xs);
}
.badge--accent {
  background: var(--accent-soft);
  color: var(--accent-text);
}
.badge--good {
  background: var(--good-soft);
  color: var(--good-ink);
}
.badge--warning {
  background: var(--warning-soft);
  color: var(--warning-ink);
}
.badge--serious {
  background: var(--serious-soft);
  color: var(--serious-ink);
}
.badge--critical {
  background: var(--critical-soft);
  color: var(--critical-ink);
}
.badge--sleep {
  background: var(--sleep-soft);
  color: var(--sleep-ink);
}
.badge--solid.badge--critical {
  background: var(--critical);
  color: #fff;
}
.badge__dot {
  position: relative;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
.badge--good .badge__dot {
  background: var(--good);
}
.badge--critical .badge__dot {
  background: var(--critical);
}
.badge--warning .badge__dot {
  background: var(--warning);
}
.badge--sleep .badge__dot {
  background: var(--sleep);
}
.badge__dot.is-pulse::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 50%;
  color: inherit;
  animation: pulse-ring 1.8s var(--ease) infinite;
}
.badge--good .badge__dot.is-pulse::after {
  color: var(--good);
}
.badge--critical .badge__dot.is-pulse::after {
  color: var(--critical);
}
</style>
