<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { FileJson, Trash2, Eraser, HardDrive } from '@lucide/vue';
import UiButton from '../../components/ui/UiButton.vue';
import { useFleet } from '../../stores/fleet.js';
import { useUi } from '../../stores/ui.js';
import { sizeOf, storageAvailable } from '../../lib/storage.js';
import { downloadText, stamp } from '../../lib/csv.js';
import { fmtNum } from '../../lib/format.js';

const fleet = useFleet();
const ui = useUi();

const sizes = ref({ sim: 0, mqtt: 0, settings: 0 });
function measure() {
  sizes.value = { sim: sizeOf('data:sim'), mqtt: sizeOf('data:mqtt'), settings: sizeOf('settings') };
}
let timer = null;
onMounted(() => {
  fleet.save();
  measure();
  timer = setInterval(measure, 5000);
});
onBeforeUnmount(() => clearInterval(timer));

const fmtSize = (n) => (n >= 1024 * 1024 ? `${fmtNum(n / 1024 / 1024, 1)} MB` : n >= 1024 ? `${fmtNum(n / 1024, 0)} KB` : `${fmtNum(n)} B`);
const total = computed(() => sizes.value.sim + sizes.value.mqtt + sizes.value.settings);
const rows = computed(() => [
  { key: 'sim', label: 'Data simulasi', desc: 'Riwayat demo, trip, event, alert, keadaan probe virtual', size: sizes.value.sim, active: fleet.source === 'sim' },
  { key: 'mqtt', label: 'Data MQTT', desc: 'Pesan yang diterima dari broker (perangkat, trip, event, alert)', size: sizes.value.mqtt, active: fleet.source === 'mqtt' },
  { key: 'settings', label: 'Pengaturan', desc: 'Aturan skor, koneksi, simulator, preferensi', size: sizes.value.settings, active: true },
]);
const counts = computed(() => ({ trips: fleet.trips.length, events: fleet.events.length, alerts: fleet.alerts.length, devices: fleet.deviceList.length }));

function exportJson() {
  const snap = fleet.exportSnapshot();
  downloadText(`phantomcassette-${fleet.source}-${stamp()}.json`, JSON.stringify(snap, null, 2), 'application/json;charset=utf-8');
  ui.toast({ tone: 'good', title: 'Snapshot JSON diunduh', detail: `${fmtNum(snap.trips.length)} trip · ${fmtNum(snap.events.length)} event · ${fmtNum(snap.alerts.length)} alert` });
}
async function clearMqtt() {
  const ok = await ui.ask({
    title: 'Kosongkan data MQTT?',
    message: 'Perangkat, trip, event, dan alert yang diterima dari broker dihapus dari browser ini. Pesan retained di broker tetap ada.',
    confirmLabel: 'Kosongkan',
    tone: 'danger',
  });
  if (!ok) return;
  fleet.resetDemo();
  measure();
  ui.toast({ tone: 'good', title: 'Data MQTT dikosongkan' });
}
async function wipe() {
  const ok = await ui.ask({
    title: 'Hapus semua data lokal?',
    message: 'Data simulasi, data MQTT, dan semua pengaturan (termasuk aturan skor dan password tersimpan) dihapus dari browser ini, lalu halaman dimuat ulang.',
    confirmLabel: 'Hapus dan muat ulang',
    tone: 'danger',
  });
  if (!ok) return;
  fleet.wipeLocal();
  window.location.reload();
}
</script>

<template>
  <div class="set-section">
    <section class="set-card" aria-labelledby="data-store">
      <header class="set-card__head">
        <div>
          <h2 id="data-store" class="set-card__title">Penyimpanan browser</h2>
          <p class="set-card__desc">
            Dashboard menyimpan data di localStorage browser ini, tanpa server. Yang disimpan: perangkat, trip, alert, event terakhir (maks. 6.000), dan telemetri 15 menit terakhir.
          </p>
        </div>
        <HardDrive :size="18" :stroke-width="1.7" class="data__icon" aria-hidden="true" />
      </header>
      <div class="set-card__body set-card__body--flush">
        <p v-if="!storageAvailable()" class="callout callout--warning data__warn">Browser memblokir localStorage (mode privat atau iframe). Data hilang saat halaman ditutup.</p>
        <ul class="st">
          <li v-for="r in rows" :key="r.key" class="st__row">
            <span class="st__text">
              <span class="st__label">{{ r.label }}<span v-if="r.key !== 'settings' && r.active" class="st__active">sedang dipakai</span></span>
              <span class="st__desc">{{ r.desc }}</span>
            </span>
            <span class="st__size num">{{ r.size ? fmtSize(r.size) : 'kosong' }}</span>
          </li>
          <li class="st__row st__row--total">
            <span class="st__label">Total</span>
            <span class="st__size num">{{ fmtSize(total) }}</span>
          </li>
        </ul>
      </div>
    </section>

    <section class="set-card" aria-labelledby="data-export">
      <header class="set-card__head set-card__head--solo">
        <div>
          <h2 id="data-export" class="set-card__title">Ekspor snapshot</h2>
          <p class="set-card__desc">
            Satu file JSON berisi {{ fmtNum(counts.devices) }} perangkat, {{ fmtNum(counts.trips) }} trip, {{ fmtNum(counts.events) }} event (dengan payload JSON aslinya), dan {{ fmtNum(counts.alerts) }} alert.
            Untuk tabel, gunakan Ekspor CSV di halaman <RouterLink to="/trip" class="link-btn">Trip</RouterLink> dan <RouterLink to="/kejadian" class="link-btn">Kejadian</RouterLink>.
          </p>
        </div>
        <UiButton :icon="FileJson" @click="exportJson">Unduh JSON</UiButton>
      </header>
    </section>

    <section class="set-card danger" aria-labelledby="data-danger">
      <header class="set-card__head">
        <div>
          <h2 id="data-danger" class="set-card__title">Hapus data</h2>
          <p class="set-card__desc">Tindakan berikut tidak bisa dibatalkan. Unduh snapshot lebih dulu bila datanya masih diperlukan.</p>
        </div>
      </header>
      <div class="set-card__body">
        <div v-if="fleet.source === 'mqtt'" class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Kosongkan data MQTT</p>
            <p class="set-row__desc">Menghapus data yang diterima dari broker. Koneksi tetap berjalan dan data baru akan masuk lagi.</p>
          </div>
          <div class="set-row__control"><UiButton variant="danger" :icon="Eraser" @click="clearMqtt">Kosongkan</UiButton></div>
        </div>
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Hapus semua data lokal</p>
            <p class="set-row__desc">Mengembalikan dashboard ke keadaan pertama kali dibuka: data demo baru dan pengaturan bawaan.</p>
          </div>
          <div class="set-row__control"><UiButton variant="danger" :icon="Trash2" @click="wipe">Hapus semua</UiButton></div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.data__icon {
  color: var(--text-3);
  flex-shrink: 0;
}
.data__warn {
  margin: 6px var(--pad-card) 10px;
}
.st {
  list-style: none;
  margin: 0;
  padding: 0;
}
.st__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 11px var(--pad-card);
  border-top: 1px solid var(--hairline);
}
.st__row:first-child {
  border-top: 0;
}
.st__row--total {
  border-top: 1px solid var(--border);
  background: var(--surface-2);
  border-radius: 0 0 var(--r-lg) var(--r-lg);
}
.st__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.st__label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 550;
}
.st__active {
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: var(--accent-text);
}
.st__desc {
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.st__size {
  font-size: var(--fs-sm);
  color: var(--text-2);
  white-space: nowrap;
}
.danger {
  border-color: color-mix(in srgb, var(--critical) 35%, var(--border));
}
</style>
