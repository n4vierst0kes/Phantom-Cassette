<script setup>
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { FlaskConical, RotateCcw, Activity } from '@lucide/vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiSegmented from '../../components/ui/UiSegmented.vue';
import UiSwitch from '../../components/ui/UiSwitch.vue';
import ProbeLink from '../../components/domain/ProbeLink.vue';
import StatusPill from '../../components/domain/StatusPill.vue';
import { useSettings } from '../../stores/settings.js';
import { useFleet } from '../../stores/fleet.js';
import { useUi } from '../../stores/ui.js';
import { SCENARIOS, SCENARIO_KEYS } from '../../sim/scenarios.js';
import { ZONE_INFO } from '../../domain/constants.js';
import { fmtNum } from '../../lib/format.js';

const settings = useSettings();
const fleet = useFleet();
const ui = useUi();
const router = useRouter();

const active = computed(() => fleet.source === 'sim');
const speedOptions = [1, 2, 5, 10].map((v) => ({ value: v, label: `${v}×` }));
const anomalyOptions = [
  { value: 'rendah', label: 'Rendah' },
  { value: 'normal', label: 'Normal' },
  { value: 'tinggi', label: 'Tinggi' },
];
const speed = computed({ get: () => settings.sim.speed, set: (v) => settings.setSim({ speed: v }) });
const anomaly = computed({ get: () => settings.sim.anomaly, set: (v) => settings.setSim({ anomaly: v }) });
const autopilot = computed({ get: () => settings.sim.autopilot, set: (v) => settings.setSim({ autopilot: v }) });

const probes = computed(() => fleet.deviceList.map((d) => ({ d, trip: fleet.activeTrip(d.id) })));
const autoCount = computed(() => fleet.deviceList.filter((d) => d.simAuto).length);

function setAll(on) {
  for (const d of fleet.deviceList) if (d.id !== 'probe01') fleet.simSetAutopilot(d.id, on);
  ui.toast({ tone: 'good', title: on ? 'Autopilot dinyalakan untuk probe contoh' : 'Autopilot dimatikan untuk semua probe' });
}
async function resetDemo() {
  const ok = await ui.ask({
    title: 'Buat ulang data demo?',
    message: 'Riwayat 30 hari, trip, event, dan alert simulasi diganti dengan data contoh baru. Pengaturan tidak berubah.',
    confirmLabel: 'Buat ulang',
    tone: 'danger',
  });
  if (!ok) return;
  fleet.resetDemo();
  ui.toast({ tone: 'good', title: 'Data demo dibuat ulang' });
}
</script>

<template>
  <div class="set-section">
    <div v-if="!active" class="callout callout--info">
      <FlaskConical :size="16" :stroke-width="2" aria-hidden="true" />
      <div class="off">
        <span>Simulator tidak berjalan karena sumber data sekarang Broker MQTT. Pengaturan di bawah berlaku saat kembali ke simulator.</span>
        <UiButton size="sm" @click="fleet.switchSource('sim')">Beralih ke simulator</UiButton>
      </div>
    </div>

    <section class="set-card" aria-labelledby="sim-run">
      <header class="set-card__head">
        <div>
          <h2 id="sim-run" class="set-card__title">Jalannya simulasi</h2>
          <p class="set-card__desc">Probe virtual menjalankan logika yang sama dengan firmware (ambang, antrean event, deep sleep) dan mengirim payload yang sama ke mesin aturan.</p>
        </div>
      </header>
      <div class="set-card__body">
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Autopilot armada</p>
            <p class="set-row__desc">Probe contoh memulai dan menyelesaikan trip sendiri (Vault, Preparasi, Seal, Transit, ATM). Matikan untuk menghentikan alur trip otomatis; probe tetap mengirim telemetri.</p>
          </div>
          <div class="set-row__control"><UiSwitch v-model="autopilot" aria-label="Autopilot armada" /></div>
        </div>
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Kecepatan autopilot</p>
            <p class="set-row__desc">Mempercepat jadwal trip autopilot. Telemetri tetap tiap 2 detik seperti firmware.</p>
          </div>
          <div class="set-row__control"><UiSegmented v-model="speed" :options="speedOptions" size="sm" label="Kecepatan autopilot" /></div>
        </div>
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Tingkat anomali</p>
            <p class="set-row__desc">Peluang tiap reason code muncul pada trip autopilot berikutnya (×0,5 · ×1 · ×2,4). Trip yang sedang berjalan tidak berubah.</p>
          </div>
          <div class="set-row__control"><UiSegmented v-model="anomaly" :options="anomalyOptions" size="sm" label="Tingkat anomali" /></div>
        </div>
      </div>
    </section>

    <section class="set-card" aria-labelledby="sim-probes">
      <header class="set-card__head">
        <div>
          <h2 id="sim-probes" class="set-card__title">Probe virtual</h2>
          <p class="set-card__desc">{{ fmtNum(autoCount) }} dari {{ fmtNum(fleet.deviceList.length) }} probe memakai autopilot. probe01 adalah meja demo yang dikendalikan manual.</p>
        </div>
        <div class="hstack">
          <UiButton size="sm" variant="ghost" :disabled="!active" @click="setAll(false)">Matikan semua</UiButton>
          <UiButton size="sm" :disabled="!active" @click="setAll(true)">Nyalakan semua</UiButton>
        </div>
      </header>
      <div class="set-card__body set-card__body--flush">
        <ul class="vp">
          <li v-for="{ d, trip } in probes" :key="d.id" class="vp__row">
            <ProbeLink :id="d.id" class="vp__probe" />
            <StatusPill :status="d.status" size="sm" class="vp__status" />
            <span class="vp__trip">
              <RouterLink v-if="trip" :to="`/trip/${trip.id}`" class="mono">{{ trip.id }}</RouterLink>
              <span v-if="trip" class="faint"> · {{ ZONE_INFO[trip.zone]?.label }}</span>
              <span v-else class="faint">Tidak ada trip</span>
            </span>
            <UiSwitch :model-value="d.simAuto" :disabled="!active" size="sm" :aria-label="`Autopilot ${d.name}`" @update:model-value="(v) => fleet.simSetAutopilot(d.id, v)" />
          </li>
        </ul>
      </div>
    </section>

    <section class="set-card" aria-labelledby="sim-scn">
      <header class="set-card__head">
        <div>
          <h2 id="sim-scn" class="set-card__title">Skenario uji</h2>
          <p class="set-card__desc">Skenario dari PANDUAN.md Wokwi, dijalankan langkah demi langkah di panel Simulator pada Pantauan langsung.</p>
        </div>
      </header>
      <div class="set-card__body">
        <ul class="scn">
          <li v-for="k in SCENARIO_KEYS" :key="k">
            <span class="scn__key">{{ k }}</span>
            <span class="scn__text">
              <span class="scn__title">{{ SCENARIOS[k].title.replace(/^[A-D] · /, '') }}</span>
              <span class="scn__desc">{{ SCENARIOS[k].description }}</span>
            </span>
          </li>
        </ul>
      </div>
      <footer class="set-card__foot">
        <span class="grow" />
        <UiButton :icon="Activity" :disabled="!active" @click="router.push('/live/probe01')">Buka meja demo probe01</UiButton>
      </footer>
    </section>

    <section class="set-card" aria-labelledby="sim-reset">
      <header class="set-card__head set-card__head--solo">
        <div>
          <h2 id="sim-reset" class="set-card__title">Buat ulang data demo</h2>
          <p class="set-card__desc">Membuat riwayat 30 hari baru (trip, event, alert) dan memulai ulang semua probe virtual. Berguna sebelum presentasi.</p>
        </div>
        <UiButton variant="danger" :icon="RotateCcw" :disabled="!active" @click="resetDemo">Buat ulang</UiButton>
      </header>
    </section>
  </div>
</template>

<style scoped>
.off {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  flex: 1;
}
.vp {
  list-style: none;
  margin: 0;
  padding: 0;
}
.vp__row {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) 110px minmax(0, 1.4fr) auto;
  align-items: center;
  gap: 12px;
  padding: 8px var(--pad-card);
  border-top: 1px solid var(--hairline);
}
.vp__row:first-child {
  border-top: 0;
}
.vp__trip {
  font-size: var(--fs-sm);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.vp__trip a {
  color: var(--text-2);
  font-size: 12px;
}
.vp__trip a:hover {
  color: var(--accent-text);
}
.scn {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 20px;
}
.scn li {
  display: flex;
  gap: 10px;
}
.scn__key {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border-radius: var(--r-sm);
  background: var(--surface-3);
  font-weight: 650;
  font-size: var(--fs-sm);
}
.scn__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.scn__title {
  font-weight: 550;
}
.scn__desc {
  font-size: var(--fs-sm);
  color: var(--text-2);
  line-height: 1.45;
}
@media (max-width: 767px) {
  .vp__row {
    grid-template-columns: minmax(0, 1fr) auto auto;
  }
  .vp__trip {
    display: none;
  }
  .scn {
    grid-template-columns: 1fr;
  }
}
</style>
