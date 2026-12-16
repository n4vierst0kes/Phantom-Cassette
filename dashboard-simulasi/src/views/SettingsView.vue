<script setup>
import { computed, watch, provide, reactive } from 'vue';
import { useRoute, useRouter, onBeforeRouteLeave } from 'vue-router';
import { Gauge, FlaskConical, Cpu, SlidersHorizontal, Database, Clapperboard } from '@lucide/vue';
import RulesSection from './settings/RulesSection.vue';
import SimulatorSection from './settings/SimulatorSection.vue';
import ThresholdsSection from './settings/ThresholdsSection.vue';
import PreferencesSection from './settings/PreferencesSection.vue';
import DataSection from './settings/DataSection.vue';
import ScenarioSection from './settings/ScenarioSection.vue';
import { useUi } from '../stores/ui.js';
import { presentation } from '../lib/presentation.js';

const route = useRoute();
const router = useRouter();
const ui = useUi();

// `sim`: bagian khusus simulasi, disembunyikan di mode video (kembali tampil bila mode video dimatikan).
const ALL_SECTIONS = [
  { key: 'aturan', label: 'Aturan skor', icon: Gauge, desc: 'Bobot kode, tier, toleransi', component: RulesSection },
  { key: 'simulator', label: 'Simulator', icon: FlaskConical, desc: 'Kecepatan, anomali, data demo, konfigurasi', component: SimulatorSection, sim: true },
  { key: 'ambang', label: 'Ambang probe', icon: Cpu, desc: 'Ambang firmware untuk probe virtual', component: ThresholdsSection, sim: true },
  { key: 'skenario', label: 'Skenario', icon: Clapperboard, desc: 'Skenario JSON, mode video, pintasan', component: ScenarioSection },
  { key: 'preferensi', label: 'Preferensi', icon: SlidersHorizontal, desc: 'Tema, kepadatan, notifikasi', component: PreferencesSection },
  { key: 'data', label: 'Data & penyimpanan', icon: Database, desc: 'Ekspor, ukuran, hapus data lokal', component: DataSection },
];
const SECTIONS = computed(() => ALL_SECTIONS.filter((s) => !(s.sim && presentation.video)));
const current = computed(() => SECTIONS.value.find((s) => s.key === route.params.section) ?? SECTIONS.value[0]);
watch(
  () => [route.params.section, presentation.video],
  ([s]) => {
    // Edisi simulasi tidak punya bagian Koneksi data (tanpa MQTT): tautan lama diarahkan ke Simulator.
    if (s === 'koneksi') router.replace(presentation.video ? '/pengaturan/skenario' : '/pengaturan/simulator');
    else if (s && ALL_SECTIONS.some((x) => x.key === s && x.sim) && presentation.video) router.replace('/pengaturan/skenario');
    else if (s && !ALL_SECTIONS.some((x) => x.key === s)) router.replace('/pengaturan');
  },
  { immediate: true },
);

// Bagian dengan perubahan belum disimpan (mis. draf aturan) mendaftar di sini.
const unsaved = reactive({});
provide('settings-unsaved', unsaved);

onBeforeRouteLeave(async () => {
  const pending = Object.entries(unsaved).filter(([, v]) => v);
  if (!pending.length) return true;
  const names = pending.map(([k]) => ALL_SECTIONS.find((s) => s.key === k)?.label ?? k).join(', ');
  return ui.ask({
    title: 'Buang perubahan yang belum disimpan?',
    message: `Perubahan di ${names} belum disimpan dan akan hilang.`,
    confirmLabel: 'Buang perubahan',
    cancelLabel: 'Tetap di sini',
    tone: 'danger',
  });
});
</script>

<template>
  <div class="page set">
    <header class="page-header">
      <div>
        <h1 class="page-title">Pengaturan</h1>
        <p class="page-subtitle">
          {{
            presentation.video
              ? 'Aturan penilaian, skenario, dan preferensi tampilan. Semua disimpan di browser ini.'
              : 'Aturan penilaian, simulator, ambang probe virtual, skenario JSON, dan preferensi tampilan. Semua disimpan di browser ini, terpisah dari dashboard utama.'
          }}
        </p>
      </div>
    </header>

    <div class="set__layout">
      <nav class="set__nav" aria-label="Bagian pengaturan">
        <RouterLink
          v-for="s in SECTIONS"
          :key="s.key"
          :to="`/pengaturan/${s.key}`"
          class="set__nav-item"
          :class="{ 'is-active': current.key === s.key }"
          :aria-current="current.key === s.key ? 'page' : undefined"
        >
          <component :is="s.icon" :size="16" :stroke-width="1.8" class="set__nav-icon" aria-hidden="true" />
          <span class="set__nav-text">
            <span class="set__nav-label">{{ s.label }}</span>
            <span class="set__nav-desc">{{ s.desc }}</span>
          </span>
          <span v-if="unsaved[s.key]" class="set__nav-dot" title="Belum disimpan" aria-label="Belum disimpan" />
        </RouterLink>
      </nav>

      <div class="set__content">
        <KeepAlive :include="['RulesSection', 'ThresholdsSection']">
          <component :is="current.component" :key="current.key" />
        </KeepAlive>
      </div>
    </div>
  </div>
</template>

<style scoped>
.set__layout {
  display: grid;
  grid-template-columns: 248px minmax(0, 1fr);
  gap: 28px;
  align-items: start;
}
.set__nav {
  position: sticky;
  top: calc(var(--topbar-h, 56px) + 16px);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.set__nav-item {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 10px;
  border-radius: var(--r);
  color: var(--text-2);
  transition:
    background var(--t-fast) var(--ease),
    color var(--t-fast) var(--ease);
}
.set__nav-item:hover {
  background: var(--surface-hover);
  color: var(--text);
}
.set__nav-item.is-active {
  background: var(--surface);
  color: var(--text);
  box-shadow:
    var(--shadow-xs),
    inset 0 0 0 1px var(--border);
}
.set__nav-icon {
  margin-top: 2px;
  flex-shrink: 0;
}
.set__nav-item.is-active .set__nav-icon {
  color: var(--accent-text);
}
.set__nav-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.set__nav-label {
  font-weight: 550;
  font-size: var(--fs-base);
}
.set__nav-desc {
  font-size: var(--fs-xs);
  color: var(--text-3);
  line-height: 1.35;
  margin-top: 1px;
}
.set__nav-dot {
  position: absolute;
  top: 12px;
  right: 10px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--warning);
}
.set__content {
  min-width: 0;
  max-width: 920px;
}
@media (max-width: 1199px) {
  .set__layout {
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }
  .set__nav {
    position: static;
    flex-direction: row;
    gap: 4px;
    overflow-x: auto;
    scrollbar-width: none;
    margin: 0 -4px;
    padding: 2px 4px 4px;
  }
  .set__nav::-webkit-scrollbar {
    display: none;
  }
  .set__nav-item {
    flex-shrink: 0;
    align-items: center;
    padding: 7px 12px;
  }
  .set__nav-icon {
    margin-top: 0;
  }
  .set__nav-desc {
    display: none;
  }
  .set__nav-dot {
    position: static;
    margin-left: 2px;
  }
}
</style>

<style>
/* Blok bersama untuk semua bagian pengaturan (dipakai komponen di views/settings). */
.set-section {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.set-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  box-shadow: var(--shadow-xs);
  min-width: 0;
}
.set-card__head {
  display: flex;
  flex-wrap: wrap; /* tombol aksi turun ke baris berikutnya di layar sempit */
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 16px var(--pad-card) 0;
}
.set-card__head > div:first-child {
  flex: 1 1 280px;
  min-width: 0;
}
.set-card__head--solo {
  padding-bottom: var(--pad-card);
  align-items: center;
}
.set-card__title {
  font-size: var(--fs-md);
  font-weight: 600;
  letter-spacing: -0.01em;
}
.set-card__desc {
  margin-top: 3px;
  font-size: var(--fs-sm);
  color: var(--text-2);
  line-height: 1.5;
  max-width: 640px;
}
.set-card__body {
  padding: 14px var(--pad-card) var(--pad-card);
}
.set-card__body--flush {
  padding: 8px 0 0;
}
.set-card__foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
  padding: 12px var(--pad-card);
  border-top: 1px solid var(--border);
  background: var(--surface-2);
  border-radius: 0 0 var(--r-lg) var(--r-lg);
}
.set-card__foot .grow {
  flex: 1;
}
.set-card__foot-note {
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.set-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 14px 0;
  border-top: 1px solid var(--hairline);
}
.set-row:first-child {
  border-top: 0;
  padding-top: 0;
}
.set-row:last-child {
  padding-bottom: 0;
}
.set-row__text {
  min-width: 0;
  flex: 1;
}
.set-row__label {
  font-weight: 550;
  font-size: var(--fs-base);
}
.set-row__desc {
  margin-top: 2px;
  font-size: var(--fs-sm);
  color: var(--text-2);
  line-height: 1.5;
}
.set-row__control {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}
.set-num {
  width: 92px;
}
@media (max-width: 639px) {
  .set-row {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }
  .set-row__control {
    justify-content: flex-start;
    flex-wrap: wrap;
  }
}
</style>
