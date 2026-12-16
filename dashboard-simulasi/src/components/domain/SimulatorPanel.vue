<script setup>
import { ref, computed, watch } from 'vue';
import {
  PackageOpen,
  Package,
  Sun,
  Move,
  Vibrate,
  ShieldAlert,
  Power,
  Wifi,
  WifiOff,
  AlarmClock,
  RotateCcw,
  Play,
  Square,
  Bot,
  TerminalSquare,
  FlaskConical,
  CircleCheck,
  StepForward,
  Clapperboard,
} from '@lucide/vue';
import UiButton from '../ui/UiButton.vue';
import UiSwitch from '../ui/UiSwitch.vue';
import UiSlider from '../ui/UiSlider.vue';
import UiTabs from '../ui/UiTabs.vue';
import UiBadge from '../ui/UiBadge.vue';
import UiSegmented from '../ui/UiSegmented.vue';
import { useFleet } from '../../stores/fleet.js';
import { useSettings, SPEEDS, SCENARIO_TEMPOS } from '../../stores/settings.js';
import { useScenario } from '../../stores/scenario.js';
import { SCENARIOS } from '../../sim/scenarios.js';
import { PROBE_PARAMS } from '../../sim/VirtualProbe.js';
import { SENSORS, FIRMWARE } from '../../domain/constants.js';
import { fmtNum, fmtTime, fmtMax } from '../../lib/format.js';
import { useNow } from '../../composables/useNow.js';

const props = defineProps({ deviceId: { type: String, required: true } });
const fleet = useFleet();
const settings = useSettings();
const jsonStore = useScenario();
const tab = ref('fisik');
const CONTAINER_G = 150;

const snap = computed(() => {
  void fleet.simUi.rev;
  return fleet.sim?.probe(props.deviceId)?.snapshot() ?? null;
});
const dev = computed(() => fleet.devices[props.deviceId]);
const content = ref(1000);
watch(
  () => props.deviceId,
  () => {
    const s = snap.value;
    if (s) content.value = Math.max(0, Math.round(s.load - CONTAINER_G));
  },
  { immediate: true },
);
const currentContent = computed(() => (snap.value ? Math.max(0, Math.round(snap.value.load - CONTAINER_G)) : 0));
const scenario = computed(() => fleet.simUi.scenario);
const myScenario = computed(() => scenario.value && scenario.value.id === props.deviceId);
const serial = computed(() => (fleet.simUi.serial[props.deviceId] || []).slice().reverse());
const autopilot = computed({
  get: () => !!dev.value?.simAuto,
  set: (v) => fleet.simSetAutopilot(props.deviceId, v),
});
const speedOptions = SPEEDS.map((v) => ({ value: v, label: `${v}×` }));
const speed = computed({ get: () => settings.sim.speed, set: (v) => settings.setSim({ speed: v }) });

const act = (action, ...args) => fleet.simAct(props.deviceId, action, ...args);
const tabs = computed(() => [
  { value: 'fisik', label: 'Kendali fisik' },
  { value: 'parameter', label: 'Parameter' },
  { value: 'skenario', label: 'Skenario', count: myScenario.value && !scenario.value.done ? '●' : null, tone: 'accent' },
  { value: 'serial', label: 'Serial' },
]);

// ------------------------------------------------------- parameter probe
const prm = computed(() => snap.value?.params ?? null);
const setParam = (key, v) => fleet.simParam(props.deviceId, key, v);
const P = PROBE_PARAMS;
const calibrated = computed({
  get: () => !!prm.value?.calibrated,
  set: (v) => fleet.simCalibrate(props.deviceId, v),
});
const hasBattery = computed({
  get: () => !!prm.value?.hasBattery,
  set: (v) => setParam('hasBattery', v),
});
function resetParams() {
  fleet.simResetParams(props.deviceId);
}
const leakOver = computed(() => (prm.value ? 2 + prm.value.leakLx > FIRMWARE.luxOpen : false));
const nudgeOver = computed(() => (prm.value ? prm.value.nudgeG > FIRMWARE.motionG : false));
const shockOver = computed(() => (prm.value ? prm.value.shockPeakG - 0.15 >= FIRMWARE.shockG : false));
const roomOver = computed(() => (prm.value ? prm.value.roomLux > FIRMWARE.luxOpen : false));

// ---------------------------------------------------- tempo dan langkah manual
const tempoOptions = SCENARIO_TEMPOS.map((v) => ({ value: v, label: v === 1 ? 'Normal' : `${v}× lebih lambat` }));
const tempo = computed({ get: () => settings.sim.scenarioTempo, set: (v) => settings.setSim({ scenarioTempo: v }) });
const manual = computed({ get: () => settings.sim.scenarioManual, set: (v) => settings.setSim({ scenarioManual: v }) });
const now = useNow();
const waitS = computed(() => (scenario.value?.nextAt ? Math.max(0, Math.ceil((scenario.value.nextAt - now.value) / 1000)) : 0));
const stateChips = computed(() => {
  const s = snap.value;
  if (!s) return [];
  return [
    { label: s.powered ? 'Daya ON' : 'Daya OFF', tone: s.powered ? 'good' : 'critical' },
    { label: s.wifi ? 'Wi-Fi ON' : 'Wi-Fi OFF', tone: s.wifi ? 'good' : 'critical' },
    { label: s.sessionUp ? 'Sesi MQTT aktif' : 'Sesi MQTT putus', tone: s.sessionUp ? 'good' : 'warning' },
    { label: s.awake ? 'Bangun' : 'Deep sleep', tone: s.awake ? 'neutral' : 'sleep' },
    { label: `Antrean ${s.queue}/32`, tone: s.queue ? 'warning' : 'neutral' },
  ];
});
function runScenario(key) {
  fleet.simRunScenario(props.deviceId, key);
}
// Skenario JSON dari Pengaturan › Skenario (hanya tampil bila memakai probe ini)
const json = computed(() => (jsonStore.result.ok ? jsonStore.result.scenario : null));
const jsonHere = computed(() => !!json.value && json.value.probe === props.deviceId);
function runJson() {
  fleet.simRunJson(json.value);
}
</script>

<template>
  <div v-if="snap" class="sim">
    <div class="sim__state">
      <UiBadge v-for="c in stateChips" :key="c.label" :tone="c.tone" size="sm" dot>{{ c.label }}</UiBadge>
    </div>
    <UiTabs v-model="tab" :options="tabs" label="Panel simulator" />

    <div v-if="tab === 'fisik'" class="sim__body">
      <div class="sim__group">
        <p class="sim__group-title">Kaset</p>
        <div class="sim__btns">
          <UiButton size="sm" :icon="snap.reedOpen ? Package : PackageOpen" :variant="snap.reedOpen ? 'subtle' : 'secondary'" @click="act('lid', !snap.reedOpen)">
            {{ snap.reedOpen ? 'Tutup kaset' : 'Buka tutup kaset' }}
          </UiButton>
          <UiButton size="sm" :icon="Sun" :variant="snap.lightLeak ? 'subtle' : 'secondary'" @click="act('light', snap.lightLeak ? 0 : prm.leakLx)">
            {{ snap.lightLeak ? 'Hentikan bocor cahaya' : `Bocor cahaya ${fmtNum(prm.leakLx)} lx` }}
          </UiButton>
          <UiButton size="sm" :icon="Move" @click="act('nudge', prm.nudgeG)">Goyang</UiButton>
          <UiButton size="sm" :icon="Vibrate" @click="act('shake')">Guncang {{ prm.shockCount }}×</UiButton>
        </div>
        <div class="sim__load">
          <div class="sim__load-head">
            <label class="sim__label" :for="`sim-load-${deviceId}`">Massa isi</label>
            <span class="num"><strong>{{ fmtNum(content) }} g</strong><span class="faint"> · sekarang {{ fmtNum(currentContent) }} g</span></span>
          </div>
          <div class="sim__load-row">
            <UiSlider :id="`sim-load-${deviceId}`" v-model="content" :min="0" :max="2000" :step="10" label="Massa isi kaset dalam gram" />
            <UiButton size="sm" :disabled="content === currentContent" @click="act('load', CONTAINER_G + content)">Terapkan</UiButton>
          </div>
          <p class="field__hint">Wadah kosong {{ CONTAINER_G }} g sudah termasuk. Tare dilakukan dengan wadah kosong.</p>
        </div>
      </div>

      <div class="sim__group">
        <p class="sim__group-title">Probe</p>
        <div class="sim__btns">
          <UiButton size="sm" :icon="ShieldAlert" :variant="snap.tamperOpen ? 'subtle' : 'secondary'" @click="act('tamper', !snap.tamperOpen)">
            {{ snap.tamperOpen ? 'Tutup kompartemen' : 'Buka kompartemen' }}
          </UiButton>
          <UiButton size="sm" :icon="Power" :variant="snap.powered ? 'secondary' : 'subtle'" @click="act('power', !snap.powered)">
            {{ snap.powered ? 'Cabut daya' : 'Pasang daya' }}
          </UiButton>
          <UiButton size="sm" :icon="snap.wifi ? WifiOff : Wifi" :variant="snap.wifi ? 'secondary' : 'subtle'" @click="act('wifi', !snap.wifi)">
            {{ snap.wifi ? 'Putus Wi-Fi' : 'Sambung Wi-Fi' }}
          </UiButton>
          <UiButton size="sm" :icon="AlarmClock" :disabled="snap.awake || !snap.powered" @click="act('wake')">Bangunkan</UiButton>
          <UiButton size="sm" variant="ghost" :icon="RotateCcw" @click="act('restore')">Pulihkan semua</UiButton>
        </div>
        <div class="sim__fails">
          <UiSwitch
            v-for="(label, key) in SENSORS"
            :key="key"
            size="sm"
            :model-value="!!snap.failing[key]"
            :label="`${label} gagal dibaca`"
            @update:model-value="(v) => act('fail', key, v)"
          />
        </div>
      </div>

      <div class="sim__group sim__group--auto">
        <UiSwitch v-model="autopilot" :label="'Autopilot probe ini'" description="Probe virtual menjalani trip contoh sendiri (mulai, Preparasi, Seal, Transit, ATM, tutup)." />
        <div class="sim__speed">
          <span class="sim__label">Kecepatan autopilot</span>
          <UiSegmented v-model="speed" :options="speedOptions" size="sm" label="Kecepatan autopilot" />
        </div>
      </div>
    </div>

    <div v-else-if="tab === 'parameter' && prm" class="sim__body">
      <p class="field__hint sim__lead">Parameter fisik probe virtual ini. Berlaku langsung dan tersimpan bersama data simulasi. Ambang firmware yang dibandingkan diatur di Pengaturan › Ambang probe.</p>

      <div class="sim__group">
        <p class="sim__group-title">Cahaya</p>
        <div class="prm">
          <div class="prm__row">
            <label class="sim__label" :for="`prm-room-${deviceId}`">Cahaya ruangan saat tutup dibuka</label>
            <span class="num prm__val">{{ fmtNum(prm.roomLux) }} lx</span>
            <UiSlider :id="`prm-room-${deviceId}`" :model-value="prm.roomLux" :min="P.roomLux.min" :max="P.roomLux.max" :step="P.roomLux.step" label="Cahaya ruangan dalam lux" @update:model-value="(v) => setParam('roomLux', v)" />
            <span class="prm__hint">{{ roomOver ? 'di atas' : 'di bawah' }} ambang {{ fmtNum(FIRMWARE.luxOpen) }} lx{{ roomOver ? '' : ': buka tutup hanya terdeteksi lewat reed' }}</span>
          </div>
          <div class="prm__row">
            <label class="sim__label" :for="`prm-leak-${deviceId}`">Bocor cahaya (tombol Bocor cahaya)</label>
            <span class="num prm__val" :class="{ 'is-over': leakOver }">{{ fmtNum(prm.leakLx) }} lx</span>
            <UiSlider :id="`prm-leak-${deviceId}`" :model-value="prm.leakLx" :min="P.leakLx.min" :max="P.leakLx.max" :step="P.leakLx.step" label="Bocor cahaya dalam lux" @update:model-value="(v) => setParam('leakLx', v)" />
            <span class="prm__hint">di dalam kaset ±{{ fmtNum(2 + prm.leakLx) }} lx, {{ leakOver ? 'memicu' : 'tidak memicu' }} LID_OPEN (ambang {{ fmtNum(FIRMWARE.luxOpen) }} lx)</span>
          </div>
        </div>
      </div>

      <div class="sim__group">
        <p class="sim__group-title">Gerakan</p>
        <div class="prm">
          <div class="prm__row">
            <label class="sim__label" :for="`prm-nudge-${deviceId}`">Kekuatan goyangan</label>
            <span class="num prm__val" :class="{ 'is-over': nudgeOver }">{{ fmtNum(prm.nudgeG, 2) }} g</span>
            <UiSlider :id="`prm-nudge-${deviceId}`" :model-value="prm.nudgeG" :min="P.nudgeG.min" :max="P.nudgeG.max" :step="P.nudgeG.step" label="Kekuatan goyangan dalam g" @update:model-value="(v) => setParam('nudgeG', v)" />
            <span class="prm__hint">ambang gerak {{ fmtNum(FIRMWARE.motionG, 2) }} g</span>
          </div>
          <div class="prm__row">
            <label class="sim__label" :for="`prm-shock-${deviceId}`">Puncak guncangan |a|</label>
            <span class="num prm__val" :class="{ 'is-over': shockOver }">{{ fmtNum(prm.shockPeakG, 1) }} g</span>
            <UiSlider :id="`prm-shock-${deviceId}`" :model-value="prm.shockPeakG" :min="P.shockPeakG.min" :max="P.shockPeakG.max" :step="P.shockPeakG.step" label="Puncak guncangan dalam g" @update:model-value="(v) => setParam('shockPeakG', v)" />
            <span class="prm__hint">variasi −0,15/+0,2 g · ambang C5 {{ fmtNum(FIRMWARE.shockG, 1) }} g</span>
          </div>
          <div class="prm__row">
            <label class="sim__label" :for="`prm-shockn-${deviceId}`">Jumlah puncak per guncang</label>
            <span class="num prm__val" :class="{ 'is-over': prm.shockCount >= FIRMWARE.shockN }">{{ prm.shockCount }}×</span>
            <UiSlider :id="`prm-shockn-${deviceId}`" :model-value="prm.shockCount" :min="P.shockCount.min" :max="P.shockCount.max" :step="1" label="Jumlah puncak per guncang" @update:model-value="(v) => setParam('shockCount', v)" />
            <span class="prm__hint">SHOCK dikirim setelah {{ FIRMWARE.shockN }} puncak dalam {{ fmtNum(FIRMWARE.shockWindowMs / 1000) }} dtk</span>
          </div>
        </div>
      </div>

      <div class="sim__group">
        <p class="sim__group-title">Timbangan</p>
        <div class="prm">
          <div class="prm__row">
            <label class="sim__label" :for="`prm-noise-${deviceId}`">Noise load cell (σ)</label>
            <span class="num prm__val">{{ fmtNum(prm.noiseSd, 1) }} g</span>
            <UiSlider :id="`prm-noise-${deviceId}`" :model-value="prm.noiseSd" :min="P.noiseSd.min" :max="P.noiseSd.max" :step="P.noiseSd.step" label="Noise load cell dalam gram" @update:model-value="(v) => setParam('noiseSd', v)" />
            <span class="prm__hint">noise saat Seal ikut menentukan ambang C2 ({{ fmtMax(FIRMWARE.c2NoiseFactor) }}× noise)</span>
          </div>
        </div>
        <div class="prm__switch">
          <UiSwitch
            v-model="calibrated"
            size="sm"
            label="Timbangan sudah dikalibrasi"
            description="Matikan untuk meniru firmware alat fisik yang baru di-flash: telemetri g null dan cal 0, Seal ditolak, C2 tidak dinilai. Menyalakan lagi sama dengan perintah Serial cal <gram> (seal dihapus)."
          />
        </div>
      </div>

      <div class="sim__group">
        <p class="sim__group-title">Daya dan sinyal</p>
        <div class="prm__switch">
          <UiSwitch v-model="hasBattery" size="sm" label="Baterai terpasang" description="Mati = daya USB, telemetri bat 0." />
        </div>
        <div class="prm">
          <div class="prm__row">
            <label class="sim__label" :for="`prm-bat-${deviceId}`">Tegangan baterai</label>
            <span class="num prm__val">{{ prm.hasBattery ? `${fmtNum(prm.bat)} mV` : 'USB' }}</span>
            <UiSlider :id="`prm-bat-${deviceId}`" :model-value="prm.hasBattery ? prm.bat : P.bat.min" :min="P.bat.min" :max="P.bat.max" :step="P.bat.step" :disabled="!prm.hasBattery" label="Tegangan baterai dalam milivolt" @update:model-value="(v) => setParam('bat', v)" />
            <span class="prm__hint">turun perlahan, lebih cepat di mode Live</span>
          </div>
          <div class="prm__row">
            <label class="sim__label" :for="`prm-rssi-${deviceId}`">RSSI dasar Wi-Fi</label>
            <span class="num prm__val">{{ fmtNum(prm.rssiBase) }} dBm</span>
            <UiSlider :id="`prm-rssi-${deviceId}`" :model-value="prm.rssiBase" :min="P.rssiBase.min" :max="P.rssiBase.max" :step="P.rssiBase.step" label="RSSI dasar dalam dBm" @update:model-value="(v) => setParam('rssiBase', v)" />
            <span class="prm__hint">sinyal berjalan acak di sekitar nilai ini</span>
          </div>
        </div>
      </div>
      <div>
        <UiButton size="sm" variant="ghost" :icon="RotateCcw" @click="resetParams">Kembalikan parameter awal</UiButton>
      </div>
    </div>

    <div v-else-if="tab === 'skenario'" class="sim__body">
      <div class="sim__pace">
        <div class="sim__speed">
          <span class="sim__label">Tempo</span>
          <UiSegmented v-model="tempo" :options="tempoOptions" size="sm" label="Tempo skenario" />
        </div>
        <UiSwitch v-model="manual" size="sm" label="Langkah manual" description="Tunggu tombol Lanjut setelah tiap langkah." />
      </div>
      <div v-if="myScenario" class="sim__run" :class="{ 'is-done': scenario.done }">
        <div class="sim__run-head">
          <span class="sim__run-title"><FlaskConical :size="15" :stroke-width="1.9" /> {{ scenario.title }}</span>
          <UiButton v-if="!scenario.done" size="sm" variant="ghost" :icon="Square" @click="fleet.simStopScenario()">Hentikan</UiButton>
          <UiButton v-else size="sm" variant="ghost" @click="fleet.simStopScenario()">Tutup</UiButton>
        </div>
        <div class="sim__progress" role="progressbar" :aria-valuenow="scenario.idx" aria-valuemin="0" :aria-valuemax="scenario.total">
          <span :style="{ width: (scenario.done ? 100 : (scenario.idx / scenario.total) * 100) + '%' }" />
        </div>
        <p class="sim__caption">
          <CircleCheck v-if="scenario.done" :size="14" :stroke-width="2" />
          {{ scenario.caption }}
        </p>
        <div class="sim__step-row">
          <p class="faint sim__step">Langkah {{ Math.min(scenario.idx, scenario.total) }} dari {{ scenario.total }}</p>
          <UiButton v-if="!scenario.done && scenario.gate" size="sm" variant="primary" :icon="StepForward" @click="fleet.simNextStep()">
            {{ waitS > 0 ? `Lanjut (siap ${waitS} dtk)` : 'Lanjut' }}
          </UiButton>
        </div>
      </div>
      <ul class="sim__scenarios">
        <li v-for="(s, key) in SCENARIOS" :key="key">
          <div class="sim__sc-text">
            <p class="sim__sc-title">{{ s.title }}</p>
            <p class="sim__sc-desc">{{ s.description }}</p>
          </div>
          <UiButton size="sm" :icon="Play" :disabled="myScenario && !scenario.done" @click="runScenario(key)">Jalankan</UiButton>
        </li>
      </ul>
      <div v-if="jsonHere" class="sim__json">
        <div class="sim__sc-text">
          <p class="sim__sc-title"><Clapperboard :size="14" :stroke-width="1.9" aria-hidden="true" /> JSON · {{ json.nama }}</p>
          <p class="sim__sc-desc">{{ json.langkah.length }} langkah dari Pengaturan › Skenario. Jeda mengikuti file; tempo dan langkah manual di atas tidak berlaku. Pintasan: V lalu P.</p>
        </div>
        <UiButton size="sm" :icon="Play" :disabled="myScenario && !scenario.done" @click="runJson">Jalankan</UiButton>
      </div>
      <p class="field__hint">
        Skenario A–D diturunkan dari wokwi/PANDUAN.md. Trip berjalan pada probe ini akan ditutup lebih dulu.
        <template v-if="!jsonHere">Skenario JSON diatur di <RouterLink to="/pengaturan/skenario" class="link-btn">Pengaturan › Skenario</RouterLink><template v-if="json"> (sekarang untuk {{ json.probe }})</template>.</template>
      </p>
    </div>

    <div v-else class="sim__body">
      <div class="sim__serial" role="log" aria-live="polite" :aria-label="`Serial Monitor ${deviceId}`">
        <p v-for="(l, i) in serial" :key="i"><span class="sim__serial-t">{{ fmtTime(l.at) }}</span> {{ l.line }}</p>
        <p v-if="!serial.length" class="faint"><TerminalSquare :size="14" /> Belum ada keluaran. Kirim perintah atau ubah daya untuk melihat log.</p>
      </div>
    </div>
  </div>
  <p v-else class="faint">Probe ini tidak ada di simulator.</p>
</template>

<style scoped>
.sim__json {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-radius: var(--r);
  border: 1px dashed color-mix(in srgb, var(--accent) 45%, var(--border));
}
.sim__json .sim__sc-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.sim {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.sim__state {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.sim__body {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding-top: 4px;
}
.sim__group-title {
  font-size: var(--fs-xs);
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-3);
  margin-bottom: 8px;
}
.sim__btns {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.sim__load {
  margin-top: 14px;
}
.sim__load-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 6px;
  font-size: var(--fs-sm);
}
.sim__label {
  font-size: var(--fs-sm);
  font-weight: 550;
}
.sim__load-row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.sim__load .field__hint {
  margin-top: 4px;
}
.sim__fails {
  display: grid;
  gap: 8px;
  margin-top: 14px;
  font-size: var(--fs-sm);
}
.sim__group--auto {
  display: grid;
  gap: 12px;
  padding-top: 14px;
  border-top: 1px solid var(--border);
}
.sim__speed {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.sim__run {
  padding: 12px 13px;
  border-radius: var(--r);
  background: var(--accent-soft);
}
.sim__run.is-done {
  background: var(--good-soft);
}
.sim__run-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.sim__run-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
}
.sim__progress {
  height: 4px;
  border-radius: 2px;
  background: var(--surface);
  margin: 8px 0;
  overflow: hidden;
}
.sim__progress span {
  display: block;
  height: 100%;
  background: var(--accent);
  border-radius: 2px;
  transition: width var(--t-slow) var(--ease);
}
.is-done .sim__progress span {
  background: var(--good);
}
.sim__caption {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
}
.is-done .sim__caption {
  color: var(--good-ink);
}
.sim__step {
  font-size: var(--fs-xs);
  margin-top: 2px;
}
.sim__scenarios {
  display: grid;
  border: 1px solid var(--border);
  border-radius: var(--r);
}
.sim__scenarios li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 12px;
}
.sim__scenarios li + li {
  border-top: 1px solid var(--border);
}
.sim__sc-text {
  flex: 1;
  min-width: 0;
}
.sim__sc-title {
  font-weight: 550;
}
.sim__sc-desc {
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.sim__lead {
  margin: 0;
}
.prm {
  display: grid;
  gap: 14px;
}
.prm__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 4px 12px;
}
.prm__row :deep(.slider) {
  grid-column: 1 / -1;
}
.prm__val {
  font-size: var(--fs-sm);
  font-weight: 550;
}
.prm__val.is-over {
  color: var(--warning-ink);
}
.prm__hint {
  grid-column: 1 / -1;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.prm__switch {
  margin-top: 12px;
  font-size: var(--fs-sm);
}
.prm + .prm__switch,
.prm__switch + .prm {
  margin-top: 12px;
}
.sim__pace {
  display: grid;
  gap: 10px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border);
}
.sim__step-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 2px;
}
.sim__serial {
  height: 260px;
  overflow-y: auto;
  padding: 10px 12px;
  border-radius: var(--r);
  background: #0f1115;
  color: #d6dae1;
  font-family: var(--font-mono);
  font-size: 11.5px;
  line-height: 1.65;
}
.sim__serial .faint {
  color: #8a909b;
  display: flex;
  align-items: center;
  gap: 6px;
}
.sim__serial-t {
  color: #7d8695;
}
</style>
