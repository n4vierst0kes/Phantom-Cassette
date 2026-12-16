<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { FileJson, Trash2, HardDrive } from '@lucide/vue';
import UiButton from '../../components/ui/UiButton.vue';
import { useFleet } from '../../stores/fleet.js';
import { useUi } from '../../stores/ui.js';
import { sizeOf, storageAvailable, originUsage } from '../../lib/storage.js';
import { downloadText, stamp } from '../../lib/csv.js';
import { fmtNum } from '../../lib/format.js';
import { presentation } from '../../lib/presentation.js';

const fleet = useFleet();
const ui = useUi();

const sizes = ref({ sim: 0, settings: 0, other: 0 });
function measure() {
  sizes.value = { sim: sizeOf('data:sim'), settings: sizeOf('settings') + sizeOf('skenario'), other: originUsage().other };
}
let timer = null;
onMounted(() => {
  fleet.save();
  measure();
  timer = setInterval(measure, 5000);
});
onBeforeUnmount(() => clearInterval(timer));

const fmtSize = (n) => (n >= 1024 * 1024 ? `${fmtNum(n / 1024 / 1024, 1)} MB` : n >= 1024 ? `${fmtNum(n / 1024, 0)} KB` : `${fmtNum(n)} B`);
// Batas localStorage Chrome: 10 MiB per origin, dihitung 2 byte per karakter (diukur di Chrome 158, lihat README)
const QUOTA = 10 * 1024 * 1024;
const total = computed(() => sizes.value.sim + sizes.value.settings + sizes.value.other);
// Mode video: teks netral tanpa menyebut edisi simulasi, baris data lain disembunyikan (tetap dihitung di total).
const rows = computed(() =>
  presentation.video
    ? [
        { key: 'sim', label: 'Data pemantauan', desc: 'Perangkat, trip, event, alert, dan telemetri terakhir. Disimpan terkompresi.', size: sizes.value.sim },
        { key: 'settings', label: 'Pengaturan', desc: 'Aturan skor, preferensi, skenario', size: sizes.value.settings },
      ]
    : [
        { key: 'sim', label: 'Data simulasi', desc: 'Riwayat demo, trip, event, alert, keadaan dan parameter probe virtual. Disimpan terkompresi.', size: sizes.value.sim },
        { key: 'settings', label: 'Pengaturan', desc: 'Aturan skor, simulator, ambang probe virtual, preferensi, skenario JSON', size: sizes.value.settings },
        {
          key: 'other',
          label: 'Data lain di penyimpanan yang sama',
          desc: 'Misalnya dashboard utama: di Chrome semua file HTML yang dibuka langsung dari disk (file://) berbagi satu localStorage. Tidak diubah oleh edisi simulasi.',
          size: sizes.value.other,
          muted: true,
        },
      ],
);
const counts = computed(() => ({ trips: fleet.trips.length, events: fleet.events.length, alerts: fleet.alerts.length, devices: fleet.deviceList.length }));

function exportJson() {
  const snap = fleet.exportSnapshot();
  downloadText(`phantomcassette-${presentation.video ? 'snapshot' : 'simulasi'}-${stamp()}.json`, JSON.stringify(snap, null, 2), 'application/json;charset=utf-8');
  ui.toast({ tone: 'good', title: 'Snapshot JSON diunduh', detail: `${fmtNum(snap.trips.length)} trip · ${fmtNum(snap.events.length)} event · ${fmtNum(snap.alerts.length)} alert` });
}
async function wipe() {
  const ok = await ui.ask({
    title: 'Hapus semua data lokal?',
    message: presentation.video
      ? 'Data pemantauan dan semua pengaturan (aturan skor, preferensi, skenario) dihapus dari browser ini, lalu halaman dimuat ulang.'
      : 'Data simulasi dan semua pengaturan edisi simulasi (aturan skor, ambang probe virtual, preferensi, skenario JSON) dihapus dari browser ini, lalu halaman dimuat ulang. Data dashboard utama tidak ikut terhapus.',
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
          <p v-if="presentation.video" class="set-card__desc">
            Dashboard menyimpan data di localStorage browser ini. Yang disimpan: perangkat, trip, alert, event terakhir (maks. 6.000), dan telemetri 15 menit terakhir. Batas localStorage di Chrome sekitar 10 MB, jadi data dikompresi.
          </p>
          <p v-else class="set-card__desc">
            Dashboard menyimpan data di localStorage browser ini, tanpa server, dengan kunci <span class="mono">pc-simulasi:*</span> yang terpisah dari dashboard utama (<span class="mono">pc-dashboard:*</span>). Yang disimpan: perangkat, trip, alert, event terakhir (maks. 6.000), dan telemetri 15 menit terakhir.
            Batas localStorage di Chrome sekitar 10 MB dan dipakai bersama, jadi data simulasi dikompresi agar tidak menghabiskan jatah dashboard utama.
          </p>
        </div>
        <HardDrive :size="18" :stroke-width="1.7" class="data__icon" aria-hidden="true" />
      </header>
      <div class="set-card__body set-card__body--flush">
        <p v-if="!storageAvailable()" class="callout callout--warning data__warn">Browser memblokir localStorage (mode privat atau iframe). Data hilang saat halaman ditutup.</p>
        <ul class="st">
          <li v-for="r in rows" :key="r.key" class="st__row" :class="{ 'st__row--muted': r.muted }">
            <span class="st__text">
              <span class="st__label">{{ r.label }}</span>
              <span class="st__desc">{{ r.desc }}</span>
            </span>
            <span class="st__size num">{{ r.size ? fmtSize(r.size) : 'kosong' }}</span>
          </li>
          <li class="st__row st__row--total">
            <span class="st__label">Total terpakai</span>
            <span class="st__size num" :class="{ 'st__size--warn': total > QUOTA * 0.8 }">{{ fmtSize(total) }} dari ±10 MB</span>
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
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Hapus semua data lokal</p>
            <p class="set-row__desc">
              {{
                presentation.video
                  ? 'Mengembalikan dashboard ke keadaan pertama kali dibuka: data awal baru dan pengaturan bawaan.'
                  : 'Mengembalikan edisi simulasi ke keadaan pertama kali dibuka: data demo baru dan pengaturan bawaan. Dashboard utama tidak terpengaruh.'
              }}
            </p>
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
.st__row--muted .st__label {
  font-weight: 500;
  color: var(--text-2);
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
.st__desc {
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.st__size {
  font-size: var(--fs-sm);
  color: var(--text-2);
  white-space: nowrap;
}
.st__size--warn {
  color: var(--warning-ink);
  font-weight: 600;
}
.danger {
  border-color: color-mix(in srgb, var(--critical) 35%, var(--border));
}
</style>
