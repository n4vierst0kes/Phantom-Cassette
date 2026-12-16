<script setup>
import { computed } from 'vue';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from '@lucide/vue';
import UiSelect from './UiSelect.vue';
import { fmtNum } from '../../lib/format.js';

const props = defineProps({
  page: { type: Number, required: true },
  pageSize: { type: Number, required: true },
  total: { type: Number, required: true },
  sizes: { type: Array, default: () => [25, 50, 100] },
  noun: { type: String, default: 'baris' },
});
const emit = defineEmits(['update:page', 'update:pageSize']);
const pages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)));
const from = computed(() => (props.total ? (props.page - 1) * props.pageSize + 1 : 0));
const to = computed(() => Math.min(props.total, props.page * props.pageSize));
const sizeOptions = computed(() => props.sizes.map((s) => ({ value: s, label: `${s} / halaman` })));
const go = (p) => emit('update:page', Math.min(pages.value, Math.max(1, p)));
</script>

<template>
  <nav class="pager" aria-label="Navigasi halaman">
    <span class="pager__info">
      <strong>{{ fmtNum(from) }}–{{ fmtNum(to) }}</strong> dari {{ fmtNum(total) }} {{ noun }}
    </span>
    <div class="pager__ctrl">
      <UiSelect
        class="pager__size"
        size="sm"
        :model-value="pageSize"
        :options="sizeOptions"
        label="Jumlah baris per halaman"
        @update:model-value="(v) => (emit('update:pageSize', v), emit('update:page', 1))"
      />
      <span class="pager__pages">Hal. {{ fmtNum(page) }} / {{ fmtNum(pages) }}</span>
      <button type="button" class="pager__btn hide-xs" :disabled="page <= 1" aria-label="Halaman pertama" @click="go(1)"><ChevronsLeft :size="15" /></button>
      <button type="button" class="pager__btn" :disabled="page <= 1" aria-label="Halaman sebelumnya" @click="go(page - 1)"><ChevronLeft :size="15" /></button>
      <button type="button" class="pager__btn" :disabled="page >= pages" aria-label="Halaman berikutnya" @click="go(page + 1)"><ChevronRight :size="15" /></button>
      <button type="button" class="pager__btn hide-xs" :disabled="page >= pages" aria-label="Halaman terakhir" @click="go(pages)"><ChevronsRight :size="15" /></button>
    </div>
  </nav>
</template>

<style scoped>
.pager {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 10px var(--pad-card);
  border-top: 1px solid var(--border);
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.pager__info strong {
  color: var(--text);
  font-weight: 550;
  font-variant-numeric: tabular-nums;
}
.pager__ctrl {
  display: flex;
  align-items: center;
  gap: 4px;
}
.pager__pages {
  margin: 0 8px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.pager__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: var(--r-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-2);
}
.pager__btn:hover:not(:disabled) {
  color: var(--text);
  border-color: var(--border-strong);
}
.pager__btn:disabled {
  opacity: 0.4;
}
@media (max-width: 639px) {
  .hide-xs,
  .pager__size {
    display: none;
  }
}
</style>
