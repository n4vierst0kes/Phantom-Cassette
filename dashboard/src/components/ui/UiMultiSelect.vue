<script setup>
import { ref, computed, watch, nextTick } from 'vue';
import { PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent } from 'reka-ui';
import { ChevronDown, Check, Search } from '@lucide/vue';

const props = defineProps({
  modelValue: { type: Array, default: () => [] },
  options: { type: Array, required: true }, // { value, label, icon?, hint?, mono? }
  label: { type: String, required: true },
  icon: { type: [Object, Function], default: null },
  size: { type: String, default: 'md' },
  searchable: { type: Boolean, default: null },
  allLabel: { type: String, default: 'Semua' },
});
const emit = defineEmits(['update:modelValue']);
const open = ref(false);
const query = ref('');
const searchEl = ref(null);
const showSearch = computed(() => (props.searchable == null ? props.options.length > 7 : props.searchable));
const filtered = computed(() => {
  const q = query.value.trim().toLowerCase();
  if (!q) return props.options;
  return props.options.filter((o) => `${o.label} ${o.value} ${o.hint ?? ''}`.toLowerCase().includes(q));
});
const selected = computed(() => new Set(props.modelValue));
const summary = computed(() => {
  const n = props.modelValue.length;
  if (!n) return null;
  if (n === 1) return props.options.find((o) => o.value === props.modelValue[0])?.label ?? props.modelValue[0];
  return `${n} dipilih`;
});

function toggle(v) {
  const s = new Set(props.modelValue);
  if (s.has(v)) s.delete(v);
  else s.add(v);
  emit('update:modelValue', props.options.map((o) => o.value).filter((x) => s.has(x)));
}
function clear() {
  emit('update:modelValue', []);
}
watch(open, async (o) => {
  if (o) {
    query.value = '';
    await nextTick();
    searchEl.value?.focus();
  }
});
function onListKey(e) {
  const items = [...e.currentTarget.querySelectorAll('.ms__opt')];
  const i = items.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    items[Math.min(items.length - 1, i + 1)]?.focus();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (i <= 0) searchEl.value?.focus();
    else items[i - 1]?.focus();
  }
}
function onSearchKey(e) {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    e.currentTarget.closest('.ms')?.querySelector('.ms__opt')?.focus();
  }
  if (e.key === 'Enter' && filtered.value.length === 1) toggle(filtered.value[0].value);
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger class="ms-trigger" :class="[`ms-trigger--${size}`, { 'is-active': modelValue.length }]">
      <component :is="icon" v-if="icon" :size="size === 'sm' ? 14 : 15" :stroke-width="1.8" class="ms-trigger__icon" aria-hidden="true" />
      <span class="ms-trigger__label">{{ label }}</span>
      <template v-if="summary">
        <span class="ms-trigger__sep" aria-hidden="true" />
        <span class="ms-trigger__value">{{ summary }}</span>
      </template>
      <ChevronDown :size="14" :stroke-width="2" class="ms-trigger__chev" aria-hidden="true" />
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent class="popover ms" :side-offset="5" align="start" :collision-padding="8">
        <div v-if="showSearch" class="ms__search">
          <Search :size="14" :stroke-width="1.8" />
          <input
            ref="searchEl"
            v-model="query"
            type="text"
            :placeholder="`Cari ${label.toLowerCase()}…`"
            :aria-label="`Cari ${label.toLowerCase()}`"
            @keydown="onSearchKey"
          />
        </div>
        <div class="ms__list" role="group" :aria-label="label" @keydown="onListKey">
          <button
            v-for="o in filtered"
            :key="o.value"
            type="button"
            class="ms__opt"
            role="menuitemcheckbox"
            :aria-checked="selected.has(o.value)"
            @click="toggle(o.value)"
          >
            <span class="ms__box" :class="{ 'is-on': selected.has(o.value) }"><Check v-if="selected.has(o.value)" :size="11" :stroke-width="3" /></span>
            <component :is="o.icon" v-if="o.icon" :size="15" :stroke-width="1.8" class="ms__icon" aria-hidden="true" />
            <span class="ms__label" :class="{ mono: o.mono }">{{ o.label }}</span>
            <span v-if="o.hint" class="ms__hint">{{ o.hint }}</span>
          </button>
          <p v-if="!filtered.length" class="ms__none">Tidak ada yang cocok</p>
        </div>
        <div class="ms__foot">
          <span class="faint">{{ modelValue.length ? `${modelValue.length} dari ${options.length}` : allLabel }}</span>
          <button type="button" class="link-btn" :disabled="!modelValue.length" @click="clear">Hapus pilihan</button>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped>
.ms-trigger {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: var(--control-h);
  padding: 0 9px 0 11px;
  border-radius: var(--r);
  border: 1px dashed var(--border-strong);
  background: transparent;
  font-size: var(--fs-base);
  color: var(--text-2);
  white-space: nowrap;
  max-width: 100%;
  transition: border-color var(--t-fast) var(--ease), background var(--t-fast) var(--ease), color var(--t-fast) var(--ease);
}
.ms-trigger:hover {
  background: var(--surface-hover);
  color: var(--text);
}
.ms-trigger.is-active {
  border-style: solid;
  border-color: var(--border);
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-xs);
}
.ms-trigger[data-state='open'] {
  border-color: var(--accent);
  box-shadow: var(--focus-ring);
}
.ms-trigger--sm {
  height: var(--control-h-sm);
  font-size: var(--fs-sm);
  border-radius: var(--r-sm);
  padding: 0 7px 0 9px;
}
.ms-trigger__label {
  font-weight: 500;
}
.ms-trigger__sep {
  width: 1px;
  height: 14px;
  background: var(--border-strong);
}
.ms-trigger__value {
  color: var(--accent-text);
  font-weight: 550;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 140px;
}
.ms-trigger__chev,
.ms-trigger__icon {
  color: var(--text-3);
}
.ms {
  width: 264px;
  padding: 0;
  overflow: hidden;
}
.ms__search {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  height: 40px;
  border-bottom: 1px solid var(--border);
  color: var(--text-3);
}
.ms__search input {
  flex: 1;
  border: 0;
  outline: 0;
  background: transparent;
  height: 100%;
  font-size: var(--fs-base);
  color: var(--text);
}
.ms__list {
  max-height: 290px;
  overflow-y: auto;
  padding: 5px;
}
.ms__opt {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  min-height: 32px;
  padding: 5px 8px;
  border-radius: var(--r-sm);
  text-align: left;
  font-size: var(--fs-base);
}
.ms__opt:hover,
.ms__opt:focus-visible {
  background: var(--surface-hover);
  box-shadow: none;
}
.ms__box {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 15px;
  height: 15px;
  border-radius: 4px;
  border: 1.5px solid var(--border-strong);
  flex-shrink: 0;
  color: #fff;
}
.ms__box.is-on {
  background: var(--accent);
  border-color: var(--accent);
}
.ms__icon {
  color: var(--text-2);
}
.ms__label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ms__hint {
  color: var(--text-3);
  font-size: var(--fs-sm);
  font-variant-numeric: tabular-nums;
}
.ms__none {
  padding: 14px 8px;
  text-align: center;
  color: var(--text-3);
  font-size: var(--fs-sm);
}
.ms__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-top: 1px solid var(--border);
  font-size: var(--fs-sm);
}
.ms__foot .link-btn:disabled {
  color: var(--text-3);
  text-decoration: none;
  cursor: default;
}
</style>
