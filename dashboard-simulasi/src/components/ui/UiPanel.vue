<script setup>
defineProps({
  title: { type: String, default: '' },
  description: { type: String, default: '' },
  icon: { type: [Object, Function], default: null },
  flush: Boolean,
  as: { type: String, default: 'section' },
});
</script>

<template>
  <component :is="as" class="panel">
    <header v-if="title || $slots.header || $slots.actions" class="panel__head">
      <slot name="header">
        <div class="panel__titles">
          <h2 class="panel__title">
            <component :is="icon" v-if="icon" :size="15" :stroke-width="1.9" class="panel__icon" aria-hidden="true" />
            <span>{{ title }}</span>
            <slot name="title-extra" />
          </h2>
          <p v-if="description" class="panel__desc">{{ description }}</p>
        </div>
      </slot>
      <div v-if="$slots.actions" class="panel__actions"><slot name="actions" /></div>
    </header>
    <div class="panel__body" :class="{ 'panel__body--flush': flush }"><slot /></div>
    <footer v-if="$slots.footer" class="panel__foot"><slot name="footer" /></footer>
  </component>
</template>

<style scoped>
.panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  box-shadow: var(--shadow-xs);
}
.panel__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px 12px;
  padding: 14px var(--pad-card) 0;
  min-height: 46px;
}
.panel__titles {
  min-width: 0;
  flex: 1 1 260px;
}
.panel__title {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: var(--fs-md);
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.35;
  padding-top: 3px;
}
.panel__icon {
  color: var(--text-3);
}
.panel__desc {
  margin-top: 2px;
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.panel__actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.panel__body {
  padding: 14px var(--pad-card) var(--pad-card);
  min-width: 0;
  flex: 1;
}
.panel__body--flush {
  padding: 10px 0 0;
}
.panel__foot {
  padding: 10px var(--pad-card);
  border-top: 1px solid var(--border);
  font-size: var(--fs-sm);
  color: var(--text-2);
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
