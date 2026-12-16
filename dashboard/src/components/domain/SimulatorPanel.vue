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
} from '@lucide/vue';
import UiButton from '../ui/UiButton.vue';
import UiSwitch from '../ui/UiSwitch.vue';
import UiSlider from '../ui/UiSlider.vue';
import UiTabs from '../ui/UiTabs.vue';
import UiBadge from '../ui/UiBadge.vue';
import UiSegmented from '../ui/UiSegmented.vue';
import { useFleet } from '../../stores/fleet.js';
import { useSettings } from '../../stores/settings.js';
import { SCENARIOS } from '../../sim/scenarios.js';
import { SENSORS } from '../../domain/constants.js';
import { fmtNum, fmtTime } from '../../lib/format.js';

const props = defineProps({ deviceId: { type: String, required: true } });
const fleet = useFleet();
const settings = useSettings();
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
const speedOptions = [1, 2, 5, 10].map((v) => ({ value: v, label: `${v}×` }));
const speed = computed({ get: () => settings.sim.speed, set: (v) => settings.setSim({ speed: v }) });

const act = (action, ...args) => fleet.simAct(props.deviceId, action, ...args);
const tabs = computed(() => [
  { value: 'fisik', label: 'Kendali fisik' },
  { value: 'skenario', label: 'Skenario', count: myScenario.value && !scenario.value.done ? '●' : null, tone: 'accent' },
  { value: 'serial', label: 'Serial' },
]);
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
          <UiButton size="sm" :icon="Sun" :variant="snap.lightLeak ? 'subtle' : 'secondary'" @click="act('light', snap.lightLeak ? 0 : 45)">
            {{ snap.lightLeak ? 'Hentikan bocor cahaya' : 'Bocor cahaya 45 lx' }}
          </UiButton>
          <UiButton size="sm" :icon="Move" @click="act('nudge', 0.35)">Goyang</UiButton>
          <UiButton size="sm" :icon="Vibrate" @click="act('shake')">Guncang 3×</UiButton>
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

    <div v-else-if="tab === 'skenario'" class="sim__body">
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
        <p class="faint sim__step">Langkah {{ Math.min(scenario.idx, scenario.total) }} dari {{ scenario.total }}</p>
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
      <p class="field__hint">Skenario diturunkan dari wokwi/PANDUAN.md. Trip berjalan pada probe ini akan ditutup lebih dulu.</p>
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
