<script setup>
import { computed } from 'vue';
import UiModal from '../ui/UiModal.vue';
import UiKbd from '../ui/UiKbd.vue';
import { useUi } from '../../stores/ui.js';

const ui = useUi();
const open = computed({ get: () => ui.shortcutsOpen, set: (v) => (ui.shortcutsOpen = v) });
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const groups = [
  {
    title: 'Umum',
    items: [
      { keys: [isMac ? '⌘' : 'Ctrl', 'K'], label: 'Palet perintah dan pencarian' },
      { keys: ['/'], label: 'Cari' },
      { keys: ['N'], label: 'Mulai trip baru' },
      { keys: ['['], label: 'Ciutkan / lebarkan sidebar' },
      { keys: ['?'], label: 'Tampilkan pintasan ini' },
    ],
  },
  {
    title: 'Pindah halaman',
    items: [
      { keys: ['G', 'O'], label: 'Ringkasan' },
      { keys: ['G', 'L'], label: 'Pantauan langsung' },
      { keys: ['G', 'P'], label: 'Perangkat' },
      { keys: ['G', 'T'], label: 'Trip' },
      { keys: ['G', 'K'], label: 'Kejadian & alert' },
      { keys: ['G', 'S'], label: 'Pengaturan' },
    ],
  },
  {
    title: 'Grafik',
    items: [
      { keys: ['←', '→'], label: 'Geser pembacaan nilai (fokus pada grafik)' },
      { keys: ['Esc'], label: 'Tutup dialog, laci, atau tooltip' },
    ],
  },
];
</script>

<template>
  <UiModal v-model:open="open" title="Pintasan keyboard" description="Pintasan tidak aktif saat kursor berada di kolom isian." :width="560">
    <div class="sc">
      <section v-for="g in groups" :key="g.title" class="sc__group">
        <h3 class="section-title">{{ g.title }}</h3>
        <ul>
          <li v-for="it in g.items" :key="it.label" class="sc__row">
            <span>{{ it.label }}</span>
            <span class="sc__keys">
              <template v-for="(k, i) in it.keys" :key="k"><span v-if="i && g.title === 'Pindah halaman'" class="faint">lalu</span><UiKbd>{{ k }}</UiKbd></template>
            </span>
          </li>
        </ul>
      </section>
    </div>
  </UiModal>
</template>

<style scoped>
.sc {
  display: grid;
  gap: 20px;
}
.sc__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 7px 0;
  border-bottom: 1px solid var(--hairline);
}
.sc__row:last-child {
  border-bottom: 0;
}
.sc__keys {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: var(--fs-xs);
}
</style>
