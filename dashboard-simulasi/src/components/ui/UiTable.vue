<script setup>
import { computed } from 'vue';
import { ArrowUp, ArrowDown, ChevronsUpDown } from '@lucide/vue';
import UiCheckbox from './UiCheckbox.vue';

const props = defineProps({
  columns: { type: Array, required: true }, // { key, label, width?, align?, sortable?, hide?: 'mobile'|'tablet'|'wide', cellClass? }
  rows: { type: Array, required: true },
  rowKey: { type: [String, Function], default: 'id' },
  sort: { type: Object, default: null }, // { key, dir: 'asc'|'desc' }
  clickable: Boolean,
  selectable: Boolean,
  selected: { type: Array, default: () => [] },
  rowClass: { type: Function, default: null },
  activeKey: { type: [String, Number], default: null },
  label: { type: String, default: '' },
  minWidth: { type: Number, default: 0 },
});
const emit = defineEmits(['row-click', 'update:sort', 'update:selected']);

const keyOf = (row) => (typeof props.rowKey === 'function' ? props.rowKey(row) : row[props.rowKey]);
const selectedSet = computed(() => new Set(props.selected));
const allState = computed(() => {
  if (!props.rows.length) return false;
  const n = props.rows.filter((r) => selectedSet.value.has(keyOf(r))).length;
  if (n === 0) return false;
  return n === props.rows.length ? true : 'indeterminate';
});

function toggleSort(col) {
  if (!col.sortable) return;
  const cur = props.sort;
  let dir = col.defaultDir || 'desc';
  if (cur?.key === col.key) dir = cur.dir === 'desc' ? 'asc' : 'desc';
  emit('update:sort', { key: col.key, dir });
}
function ariaSort(col) {
  if (!col.sortable) return undefined;
  if (props.sort?.key !== col.key) return 'none';
  return props.sort.dir === 'asc' ? 'ascending' : 'descending';
}
function toggleRow(row, v) {
  const k = keyOf(row);
  const s = new Set(props.selected);
  if (v) s.add(k);
  else s.delete(k);
  emit('update:selected', [...s]);
}
function toggleAll(v) {
  const keys = props.rows.map(keyOf);
  const s = new Set(props.selected);
  if (v === true) keys.forEach((k) => s.add(k));
  else keys.forEach((k) => s.delete(k));
  emit('update:selected', [...s]);
}
function onRowClick(row, e) {
  if (!props.clickable) return;
  if (e.target.closest('button, a, input, [role=checkbox], [data-no-row-click]')) return;
  emit('row-click', row, e);
}
function onRowKey(row, e) {
  if (!props.clickable) return;
  if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
    e.preventDefault();
    emit('row-click', row, e);
  }
}
const hideClass = (c) => (c.hide ? `hide-${c.hide}` : '');
</script>

<template>
  <div class="tbl-wrap">
    <table class="tbl" :class="{ 'tbl--clickable': clickable }" :style="minWidth ? { minWidth: minWidth + 'px' } : null" :aria-label="label || undefined">
      <thead>
        <tr>
          <th v-if="selectable" class="tbl__check" scope="col">
            <UiCheckbox :model-value="allState" label="Pilih semua baris di halaman ini" @update:model-value="toggleAll" />
          </th>
          <th
            v-for="c in columns"
            :key="c.key"
            scope="col"
            :class="[hideClass(c), c.align ? `is-${c.align}` : '', { 'is-sortable': c.sortable, 'is-sorted': sort?.key === c.key }]"
            :style="c.width ? { width: typeof c.width === 'number' ? c.width + 'px' : c.width } : null"
            :aria-sort="ariaSort(c)"
          >
            <button v-if="c.sortable" type="button" class="tbl__sort" @click="toggleSort(c)">
              <slot :name="`head-${c.key}`" :column="c">{{ c.label }}</slot>
              <ArrowDown v-if="sort?.key === c.key && sort.dir === 'desc'" :size="13" :stroke-width="2" />
              <ArrowUp v-else-if="sort?.key === c.key" :size="13" :stroke-width="2" />
              <ChevronsUpDown v-else :size="13" :stroke-width="1.8" class="tbl__sort-idle" />
            </button>
            <template v-else>
              <slot :name="`head-${c.key}`" :column="c">{{ c.label }}</slot>
            </template>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="(row, i) in rows"
          :key="keyOf(row)"
          :class="[rowClass ? rowClass(row) : '', { 'is-selected': selectedSet.has(keyOf(row)), 'is-active': activeKey != null && keyOf(row) === activeKey }]"
          :tabindex="clickable ? 0 : undefined"
          @click="onRowClick(row, $event)"
          @keydown="onRowKey(row, $event)"
        >
          <td v-if="selectable" class="tbl__check" data-no-row-click>
            <UiCheckbox :model-value="selectedSet.has(keyOf(row))" label="Pilih baris" @update:model-value="(v) => toggleRow(row, v)" />
          </td>
          <td v-for="c in columns" :key="c.key" :class="[hideClass(c), c.align ? `is-${c.align}` : '', c.cellClass]">
            <slot :name="`cell-${c.key}`" :row="row" :value="row[c.key]" :index="i">{{ row[c.key] ?? '–' }}</slot>
          </td>
        </tr>
      </tbody>
    </table>
    <slot v-if="!rows.length" name="empty" />
  </div>
</template>

<style scoped>
.tbl-wrap {
  width: 100%;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
}
.tbl {
  width: 100%;
  font-size: var(--fs-base);
}
.tbl th {
  position: sticky;
  top: 0;
  z-index: 1;
  height: 34px;
  padding: 0 12px;
  text-align: left;
  font-size: var(--fs-xs);
  font-weight: 550;
  color: var(--text-3);
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  white-space: nowrap;
}
.tbl th:first-child,
.tbl td:first-child {
  padding-left: var(--pad-card);
}
.tbl th:last-child,
.tbl td:last-child {
  padding-right: var(--pad-card);
}
.tbl td {
  height: var(--row-h);
  padding: 6px 12px;
  border-bottom: 1px solid var(--hairline);
  vertical-align: middle;
  font-variant-numeric: tabular-nums;
}
.tbl tbody tr:last-child td {
  border-bottom: 0;
}
.tbl .is-right {
  text-align: right;
}
.tbl .is-center {
  text-align: center;
}
.tbl th.is-right .tbl__sort {
  flex-direction: row-reverse;
}
.tbl__sort {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  margin: 0 -4px;
  padding: 0 4px;
  border-radius: var(--r-xs);
  font: inherit;
  color: inherit;
}
.tbl__sort:hover {
  color: var(--text);
  background: var(--surface-hover);
}
.is-sorted .tbl__sort {
  color: var(--text);
}
.tbl__sort-idle {
  opacity: 0;
  transition: opacity var(--t-fast);
}
.tbl__sort:hover .tbl__sort-idle,
.tbl__sort:focus-visible .tbl__sort-idle {
  opacity: 0.7;
}
.tbl__check {
  width: 36px;
  padding-right: 0 !important;
}
.tbl tbody tr {
  transition: background var(--t-fast) var(--ease);
}
.tbl--clickable tbody tr {
  cursor: pointer;
}
.tbl--clickable tbody tr:hover {
  background: var(--surface-hover);
}
.tbl tbody tr:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
  box-shadow: none;
}
.tbl tbody tr.is-selected {
  background: var(--accent-soft);
}
.tbl tbody tr.is-active {
  background: var(--surface-active);
}
.tbl tbody tr.is-new {
  animation: row-flash 2.4s var(--ease);
}
@media (max-width: 1279px) {
  .hide-wide {
    display: none;
  }
}
@media (max-width: 1023px) {
  .hide-tablet {
    display: none;
  }
}
@media (max-width: 639px) {
  .hide-mobile {
    display: none;
  }
}
</style>
