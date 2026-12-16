<script setup>
import { computed } from 'vue';
import UiTooltip from '../ui/UiTooltip.vue';
import { fmtNum } from '../../lib/format.js';

const props = defineProps({
  items: { type: Array, required: true }, // { key, label, value, tip?, valueText? }
  color: { type: String, default: 'var(--series-1)' },
  max: { type: Number, default: null },
  emptyText: { type: String, default: 'Belum ada data' },
});
defineEmits(['item-click']);
const top = computed(() => props.max ?? Math.max(1, ...props.items.map((i) => i.value)));
</script>

<template>
  <ul v-if="items.length" class="rb">
    <li v-for="it in items" :key="it.key">
      <UiTooltip :text="it.tip || ''" :disabled="!it.tip">
        <button type="button" class="rb__row" @click="$emit('item-click', it)">
          <span class="rb__label"><slot name="label" :item="it">{{ it.label }}</slot></span>
          <span class="rb__track" aria-hidden="true">
            <span class="rb__bar" :style="{ width: Math.max(it.value > 0 ? 1.5 : 0, (it.value / top) * 100) + '%', background: color }" />
          </span>
          <span class="rb__val">{{ it.valueText ?? fmtNum(it.value) }}</span>
        </button>
      </UiTooltip>
    </li>
  </ul>
  <p v-else class="rb__empty">{{ emptyText }}</p>
</template>

<style scoped>
.rb {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.rb__row {
  display: grid;
  grid-template-columns: minmax(130px, 42%) 1fr 44px;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 6px 8px;
  margin: 0 -8px;
  width: calc(100% + 16px);
  border-radius: var(--r-sm);
  text-align: left;
  transition: background var(--t-fast) var(--ease);
}
.rb__row:hover {
  background: var(--surface-hover);
}
.rb__label {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: var(--fs-base);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.rb__track {
  position: relative;
  height: 10px;
}
.rb__bar {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: 0 4px 4px 0;
  transition: width var(--t-slow) var(--ease);
}
.rb__val {
  text-align: right;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.rb__empty {
  padding: 18px 0;
  text-align: center;
  color: var(--text-3);
  font-size: var(--fs-sm);
}
</style>
