<script setup>
import { ref, computed, watch } from 'vue';
import { useRouter } from 'vue-router';
import { FlaskConical, RotateCcw, Activity, Dices, Download, Upload, Undo2 } from '@lucide/vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiSegmented from '../../components/ui/UiSegmented.vue';
import UiSwitch from '../../components/ui/UiSwitch.vue';
import UiSlider from '../../components/ui/UiSlider.vue';
import UiInput from '../../components/ui/UiInput.vue';
import ProbeLink from '../../components/domain/ProbeLink.vue';
import StatusPill from '../../components/domain/StatusPill.vue';
import CodeChip from '../../components/domain/CodeChip.vue';
import { useSettings, SPEEDS, SCENARIO_TEMPOS, DEMO_LIMITS, ANOMALY_CODES } from '../../stores/settings.js';
import { useFleet } from '../../stores/fleet.js';
import { useUi } from '../../stores/ui.js';
import { SCENARIOS, SCENARIO_KEYS } from '../../sim/scenarios.js';
import { anomalyTable } from '../../sim/anomaly.js';
import { ZONE_INFO, REASON_CODES } from '../../domain/constants.js';
import { fmtNum, fmtDateTime } from '../../lib/format.js';
import { downloadText, stamp } from '../../lib/csv.js';

const settings = useSettings();
const fleet = useFleet();
const ui = useUi();
const router = useRouter();

// ------------------------------------------------------------ jalannya
const speedOptions = SPEEDS.map((v) => ({ value: v, label: `${v}×` }));
const anomalyOptions = [
  { value: 'rendah', label: 'Rendah' },
  { value: 'normal', label: 'Normal' },
  { value: 'tinggi', label: 'Tinggi' },
  { value: 'kustom', label: 'Kustom' },
];
const speed = computed({ get: () => settings.sim.speed, set: (v) => settings.setSim({ speed: v }) });
const autopilot = computed({ get: () => settings.sim.autopilot, set: (v) => settings.setSim({ autopilot: v }) });
const anomaly = computed({
  get: () => settings.sim.anomaly,
  set: (v) => {
    // Pindah ke Kustom: penggeser mulai dari peluang tingkat yang sedang dipakai
    if (v === 'kustom' && settings.sim.anomaly !== 'kustom') settings.setSim({ anomaly: 'kustom', anomalyCustom: anomalyTable(settings.sim) });
    else settings.setSim({ anomaly: v });
  },
});
const custom = computed(() => settings.sim.anomaly === 'kustom');
const table = computed(() => anomalyTable(settings.sim));
const pct = (p) => Math.round(p * 1000) / 10;
function setCode(code, v) {
  settings.setAnomalyCustom(code, Math.round(v * 10) / 1000);
}

// ---------------------------------------------------------- probe virtual
const probes = computed(() => fleet.deviceList.map((d) => ({ d, trip: fleet.activeTrip(d.id) })));
const autoCount = computed(() => fleet.deviceList.filter((d) => d.simAuto).length);
function setAll(on) {
  for (const d of fleet.deviceList) if (d.id !== 'probe01') fleet.simSetAutopilot(d.id, on);
  ui.toast({ tone: 'good', title: on ? 'Autopilot dinyalakan untuk probe contoh' : 'Autopilot dimatikan untuk semua probe' });
}

// ------------------------------------------------------------- skenario
const tempoOptions = SCENARIO_TEMPOS.map((v) => ({ value: v, label: v === 1 ? 'Normal' : v === 2 ? 'Lambat 2×' : 'Sangat lambat 4×' }));
const tempo = computed({ get: () => settings.sim.scenarioTempo, set: (v) => settings.setSim({ scenarioTempo: v }) });
const manual = computed({ get: () => settings.sim.scenarioManual, set: (v) => settings.setSim({ scenarioManual: v }) });

// ------------------------------------------------------------ data demo
const demoForm = ref({ ...settings.sim.demo });
watch(
  () => settings.sim.demo,
  (d) => (demoForm.value = { ...d }),
);
const dayOptions = DEMO_LIMITS.days.map((v) => ({ value: v, label: `${v} hari` }));
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const demoErrors = computed(() => {
  const e = {};
  const f = demoForm.value;
  if (!isInt(f.probes) || f.probes < DEMO_LIMITS.probesMin || f.probes > DEMO_LIMITS.probesMax) e.probes = `Bilangan bulat ${DEMO_LIMITS.probesMin}–${DEMO_LIMITS.probesMax}`;
  if (!isInt(f.seed) || f.seed < 0 || f.seed > DEMO_LIMITS.seedMax) e.seed = 'Bilangan bulat 0–2147483647';
  return e;
});
function commitDemo(key) {
  if (demoErrors.value[key]) return;
  settings.setDemo({ [key]: demoForm.value[key] });
}
const days = computed({ get: () => settings.sim.demo.days, set: (v) => settings.setDemo({ days: v }) });
const incident = computed({ get: () => settings.sim.demo.incident, set: (v) => settings.setDemo({ incident: v }) });
function randomSeed() {
  const seed = Math.floor(Math.random() * 1_000_000);
  demoForm.value.seed = seed;
  settings.setDemo({ seed });
}
const current = computed(() => fleet.demoInfo);
const demoChanged = computed(() => {
  const d = settings.sim.demo;
  const c = current.value;
  return d.probes !== c.probes || d.days !== c.days || d.seed !== c.seed;
});
async function regenerate() {
  if (Object.keys(demoErrors.value).length) {
    ui.toast({ tone: 'warning', title: 'Periksa parameter data demo' });
    return;
  }
  const d = settings.sim.demo;
  const ok = await ui.ask({
    title: 'Buat ulang data demo?',
    message: `Riwayat ${d.days} hari untuk ${d.probes} probe (seed ${d.seed}) dibuat dari awal. Trip, event, alert, dan keadaan probe virtual yang sekarang diganti. Pengaturan tidak berubah.`,
    confirmLabel: 'Buat ulang',
    tone: 'danger',
  });
  if (!ok) return;
  fleet.resetDemo();
  ui.toast({ tone: 'good', title: 'Data demo dibuat ulang', detail: `${fmtNum(fleet.deviceList.length)} probe · ${fmtNum(fleet.trips.length)} trip · ${fmtNum(fleet.alerts.length)} alert` });
}

// ------------------------------------------------------------ konfigurasi
const fileInput = ref(null);
function exportConfig() {
  const cfg = settings.exportConfig();
  downloadText(`phantomcassette-simulasi-konfigurasi-${stamp()}.json`, JSON.stringify(cfg, null, 2), 'application/json;charset=utf-8');
  ui.toast({ tone: 'good', title: 'Konfigurasi simulasi diunduh', detail: 'Berisi pengaturan simulator, ambang probe virtual, dan aturan skor.' });
}
async function onFile(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    if (file.size > 200_000) throw new Error('File terlalu besar untuk file konfigurasi');
    const obj = JSON.parse(await file.text());
    const res = settings.importConfig(obj);
    if (res.rules) fleet.recomputeActive();
    const parts = [res.rules ? 'aturan skor' : null, `${res.firmwareChanged} ambang disesuaikan`].filter(Boolean);
    ui.toast({
      tone: res.ignored.length ? 'warning' : 'good',
      title: 'Konfigurasi dimuat',
      detail: `${parts.join(', ')}. Parameter data demo dipakai saat data dibuat ulang.${res.ignored.length ? ` Diabaikan: ${res.ignored.join(', ')}.` : ''}`,
    });
  } catch (err) {
    ui.toast({ tone: 'warning', title: 'Konfigurasi tidak bisa dimuat', detail: err instanceof SyntaxError ? 'File bukan JSON yang valid' : err.message });
  }
}
async function resetAll() {
  const ok = await ui.ask({
    title: 'Kembalikan pengaturan simulasi ke bawaan?',
    message: 'Kecepatan, autopilot, peluang anomali, ambang probe virtual, parameter data demo, dan tempo skenario kembali ke bawaan. Aturan skor, preferensi, dan data yang sudah ada tidak berubah.',
    confirmLabel: 'Kembalikan',
    tone: 'danger',
  });
  if (!ok) return;
  settings.resetSim();
  ui.toast({ tone: 'good', title: 'Pengaturan simulasi kembali ke bawaan' });
}
</script>

<template>
  <div class="set-section">
    <div class="callout callout--info">
      <FlaskConical :size="16" :stroke-width="2" aria-hidden="true" />
      <p>
        Edisi simulasi: semua data berasal dari probe virtual di browser ini. Dashboard ini tidak tersambung ke broker MQTT, jadi tidak bisa mengirim perintah atau konteks zona ke probe fisik,
        dan datanya tersimpan terpisah dari dashboard utama. Untuk alat asli, pakai dashboard utama (folder <span class="mono">dashboard/</span>).
      </p>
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
            <p class="set-row__desc">Mempercepat jadwal trip autopilot. Telemetri tetap mengikuti periode firmware (bawaan 2 detik).</p>
          </div>
          <div class="set-row__control"><UiSegmented v-model="speed" :options="speedOptions" size="sm" label="Kecepatan autopilot" /></div>
        </div>
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Tingkat anomali</p>
            <p class="set-row__desc">Peluang tiap reason code muncul pada satu trip autopilot berikutnya (Rendah ×0,5 · Normal ×1 · Tinggi ×2,4), juga pada riwayat saat data demo dibuat ulang. Kustom: atur tiap kode di bawah.</p>
          </div>
          <div class="set-row__control"><UiSegmented v-model="anomaly" :options="anomalyOptions" size="sm" label="Tingkat anomali" /></div>
        </div>
        <ul class="an" :class="{ 'is-custom': custom }" aria-label="Peluang anomali per kode">
          <li v-for="c in ANOMALY_CODES" :key="c" class="an__row">
            <CodeChip :code="c" />
            <span class="an__label truncate">{{ REASON_CODES[c].short }}</span>
            <UiSlider
              :model-value="pct(table[c])"
              :min="0"
              :max="100"
              :step="0.5"
              :disabled="!custom"
              :label="`Peluang ${c} per trip dalam persen`"
              class="an__slider"
              @update:model-value="(v) => setCode(c, v)"
            />
            <span class="an__val num">{{ fmtNum(pct(table[c]), 1) }}%</span>
          </li>
        </ul>
        <p class="field__hint an__hint">
          <template v-if="!custom">Pilih Kustom untuk mengubah peluang tiap kode. </template>Peluang mengatur seberapa sering autopilot menyisipkan kejadian itu ke trip (C3: tertahan di Transit, C8: Wi-Fi putus di ATM). Terdeteksi atau tidaknya tetap ditentukan ambang probe virtual, misalnya isi yang berubah 35–70 g bisa di bawah ambang C2.
        </p>
      </div>
    </section>

    <section class="set-card" aria-labelledby="sim-probes">
      <header class="set-card__head">
        <div>
          <h2 id="sim-probes" class="set-card__title">Probe virtual</h2>
          <p class="set-card__desc">
            {{ fmtNum(autoCount) }} dari {{ fmtNum(fleet.deviceList.length) }} probe memakai autopilot. probe01 adalah meja demo yang dikendalikan manual. Parameter fisik tiap probe (cahaya, noise, sinyal, baterai, kalibrasi) diatur di Pantauan langsung › Simulator › Parameter.
          </p>
        </div>
        <div class="hstack">
          <UiButton size="sm" variant="ghost" @click="setAll(false)">Matikan semua</UiButton>
          <UiButton size="sm" @click="setAll(true)">Nyalakan semua</UiButton>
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
            <UiSwitch :model-value="d.simAuto" size="sm" :aria-label="`Autopilot ${d.name}`" @update:model-value="(v) => fleet.simSetAutopilot(d.id, v)" />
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
        <div class="set-row scn__opts">
          <div class="set-row__text">
            <p class="set-row__label">Tempo skenario</p>
            <p class="set-row__desc">Memperpanjang jeda antar-langkah untuk presentasi. Jeda tidak bisa dipercepat karena sensor virtual butuh waktu stabil (rata-rata HX711, diam 2 detik).</p>
          </div>
          <div class="set-row__control"><UiSegmented v-model="tempo" :options="tempoOptions" size="sm" label="Tempo skenario" /></div>
        </div>
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Langkah manual</p>
            <p class="set-row__desc">Setelah tiap langkah, skenario menunggu tombol Lanjut di panel Simulator. Cocok untuk menjelaskan tiap langkah saat demo.</p>
          </div>
          <div class="set-row__control"><UiSwitch v-model="manual" aria-label="Langkah manual" /></div>
        </div>
      </div>
      <footer class="set-card__foot">
        <span class="grow" />
        <UiButton :icon="Activity" :disabled="!fleet.devices.probe01" @click="router.push('/live/probe01')">Buka meja demo probe01</UiButton>
      </footer>
    </section>

    <section class="set-card" aria-labelledby="sim-demo">
      <header class="set-card__head">
        <div>
          <h2 id="sim-demo" class="set-card__title">Data demo</h2>
          <p class="set-card__desc">
            Parameter untuk membuat riwayat contoh dan armada probe virtual. Seed yang sama menghasilkan pola riwayat yang sama (tanggal mengikuti hari ini).
            Data sekarang: <strong>{{ fmtNum(current.probes) }} probe · {{ fmtNum(current.days) }} hari · seed {{ current.seed }}</strong><template v-if="current.at">, dibuat {{ fmtDateTime(current.at) }}</template>.
          </p>
        </div>
      </header>
      <div class="set-card__body">
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Jumlah probe</p>
            <p class="set-row__desc">probe01 (meja demo) ditambah probe contoh dengan autopilot, {{ DEMO_LIMITS.probesMin }}–{{ DEMO_LIMITS.probesMax }} probe.</p>
            <p v-if="demoErrors.probes" class="dm__err" role="alert">{{ demoErrors.probes }}</p>
          </div>
          <div class="set-row__control">
            <UiInput
              v-model="demoForm.probes"
              type="number"
              :min="DEMO_LIMITS.probesMin"
              :max="DEMO_LIMITS.probesMax"
              :step="1"
              inputmode="numeric"
              size="sm"
              suffix="probe"
              class="dm__num"
              :invalid="!!demoErrors.probes"
              label="Jumlah probe demo"
              @blur="commitDemo('probes')"
              @enter="commitDemo('probes')"
            />
          </div>
        </div>
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Lama riwayat</p>
            <p class="set-row__desc">Jumlah hari riwayat trip, event, dan alert contoh sebelum hari ini.</p>
          </div>
          <div class="set-row__control"><UiSegmented v-model="days" :options="dayOptions" size="sm" label="Lama riwayat" /></div>
        </div>
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Seed</p>
            <p class="set-row__desc">Bilangan acak awal untuk riwayat. Catat seed bila ingin mengulang demo yang sama.</p>
            <p v-if="demoErrors.seed" class="dm__err" role="alert">{{ demoErrors.seed }}</p>
          </div>
          <div class="set-row__control">
            <UiInput
              v-model="demoForm.seed"
              type="number"
              :min="0"
              :step="1"
              inputmode="numeric"
              size="sm"
              class="dm__seed"
              mono
              :invalid="!!demoErrors.seed"
              label="Seed data demo"
              @blur="commitDemo('seed')"
              @enter="commitDemo('seed')"
            />
            <UiButton size="sm" variant="ghost" :icon="Dices" @click="randomSeed">Acak</UiButton>
          </div>
        </div>
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Insiden contoh saat data dibuat</p>
            <p class="set-row__desc">Satu probe autopilot membuka tutup kaset di Transit beberapa menit sebelum halaman tampil, sehingga alur alert langsung terlihat.</p>
          </div>
          <div class="set-row__control"><UiSwitch v-model="incident" aria-label="Insiden contoh saat data dibuat" /></div>
        </div>
      </div>
      <footer class="set-card__foot">
        <span class="set-card__foot-note">{{ demoChanged ? 'Parameter berbeda dari data sekarang.' : 'Parameter sama dengan data sekarang.' }}</span>
        <span class="grow" />
        <UiButton variant="danger" :icon="RotateCcw" @click="regenerate">Buat ulang data demo</UiButton>
      </footer>
    </section>

    <section class="set-card" aria-labelledby="sim-cfg">
      <header class="set-card__head">
        <div>
          <h2 id="sim-cfg" class="set-card__title">Konfigurasi simulasi</h2>
          <p class="set-card__desc">Simpan semua pengaturan simulasi (simulator, peluang anomali, ambang probe virtual, data demo, tempo skenario) beserta aturan skor ke satu file JSON, lalu muat lagi di browser lain atau sebelum presentasi.</p>
        </div>
      </header>
      <footer class="set-card__foot">
        <UiButton variant="ghost" :icon="Undo2" @click="resetAll">Kembalikan bawaan</UiButton>
        <span class="grow" />
        <input ref="fileInput" type="file" accept="application/json,.json" class="sr-only" tabindex="-1" aria-hidden="true" @change="onFile" />
        <UiButton :icon="Upload" @click="fileInput?.click()">Muat konfigurasi…</UiButton>
        <UiButton :icon="Download" @click="exportConfig">Unduh konfigurasi</UiButton>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.an {
  list-style: none;
  margin: 4px 0 0;
  padding: 12px 0 0;
  border-top: 1px solid var(--hairline);
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 28px;
}
.an__row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) 120px 48px;
  align-items: center;
  gap: 10px;
  min-height: 28px;
}
.an__label {
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.an__val {
  font-size: var(--fs-sm);
  text-align: right;
  color: var(--text-2);
}
.an.is-custom .an__val {
  color: var(--text);
  font-weight: 550;
}
.an__hint {
  margin-top: 10px;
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
.set-row.scn__opts {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--hairline);
}
.dm__num {
  width: 130px;
}
.dm__seed {
  width: 140px;
}
.dm__err {
  margin-top: 4px;
  font-size: var(--fs-xs);
  color: var(--critical-ink);
}
@media (max-width: 1023px) {
  .an {
    grid-template-columns: minmax(0, 1fr);
  }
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
  .an__row {
    grid-template-columns: auto minmax(0, 1fr) 96px 44px;
    gap: 8px;
  }
}
</style>
