<script setup>
defineProps({
  icon: { type: [Object, Function], default: null },
  title: { type: String, required: true },
  description: { type: String, default: '' },
  compact: Boolean,
});
</script>

<template>
  <div class="empty" :class="{ 'empty--compact': compact }">
    <span v-if="icon" class="empty__icon"><component :is="icon" :size="compact ? 18 : 20" :stroke-width="1.7" aria-hidden="true" /></span>
    <p class="empty__title">{{ title }}</p>
    <p v-if="description" class="empty__desc">{{ description }}</p>
    <div v-if="$slots.default" class="empty__actions"><slot /></div>
  </div>
</template>

<style scoped>
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 40px 20px;
  gap: 6px;
}
.empty--compact {
  padding: 22px 16px;
}
.empty__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background: var(--surface-3);
  color: var(--text-2);
  margin-bottom: 6px;
}
.empty--compact .empty__icon {
  width: 34px;
  height: 34px;
  margin-bottom: 2px;
}
.empty__title {
  font-weight: 600;
  font-size: var(--fs-md);
}
.empty--compact .empty__title {
  font-size: var(--fs-base);
}
.empty__desc {
  max-width: 380px;
  color: var(--text-2);
  font-size: var(--fs-sm);
}
.empty__actions {
  margin-top: 10px;
  display: flex;
  gap: 8px;
}
</style>
