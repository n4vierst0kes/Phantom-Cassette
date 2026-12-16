<script setup>
import { ref, computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Cpu, Terminal, PanelRightOpen, Pause, Play, Table2, ChartLine, Moon, Scale, Radio, RotateCw, ChevronDown, WifiOff } from '@lucide/vue';
import UiPanel from '../components/ui/UiPanel.vue';
import UiSelect from '../components/ui/UiSelect.vue';
import UiSegmented from '../components/ui/UiSegmented.vue';
import UiButton from '../components/ui/UiButton.vue';
import UiIconButton from '../components/ui/UiIconButton.vue';
import UiMenu from '../components/ui/UiMenu.vue';
import UiBadge from '../components/ui/UiBadge.vue';
import UiEmpty from '../components/ui/UiEmpty.vue';
import UiRelTime from '../components/ui/UiRelTime.vue';
import StatusPill from '../components/domain/StatusPill.vue';
import SignalBars from '../components/domain/SignalBars.vue';
import BatteryIndicator from '../components/domain/BatteryIndicator.vue';
import TripControls from '../components/domain/TripControls.vue';
import SensorTiles from '../components/domain/SensorTiles.vue';
import SimulatorPanel from '../components/domain/SimulatorPanel.vue';
import EventFeed from '../components/domain/EventFeed.vue';
import TimeSeriesChart from '../components/charts/TimeSeriesChart.vue';
import { useFleet } from '../stores/fleet.js';
import { useSettings } from '../stores/settings.js';
import { useUi } from '../stores/ui.js';
import { useNow } from '../composables/useNow.js';
import { STATUS_META, MODE_META, eventTone } from '../domain/uiMeta.js';
import { FIRMWARE } from '../domain/constants.js';
import { c2Threshold } from '../domain/rules.js';
import { describeEvent } from '../domain/payloads.js';
import { fmtNum, fmtUptime } from '../lib/format.js';

const route = useRoute();
const router = useRouter();
const fleet = useFleet();
const settings = useSettings();
const ui = useUi();
const now = useNow();

const fallbackId = computed(() => (fleet.devices.probe01 ? 'probe01' : fleet.deviceList[0]?.id ?? null));
const id = computed(() => (route.params.id && fleet.devices[route.params.id] ? route.params.id : null));
watch(
  () => route.params.id,
  (p) => {
    if (!p && fallbackId.value) router.replace(`/live/${fallbackId.value}`);
  },
  { immediate: true },
);
const dev = computed(() => (id.value ? fleet.devices[id.value] : null));
const trip = computed(() => (id.value ? fleet.activeTrip(id.value) : null));
const deviceOptions = computed(() =>
  fleet.deviceList.map((d) => ({ value: d.id, label: d.name, hint: `${d.id} · ${STATUS_META[d.status]?.label}` })),
);
const picked = computed({ get: () => id.value, set: (v) => v && router.push(`/live/${v}`) });

// -------------------------------------------------------- telemetri
const windowMin = ref(15);
const windowOptions = [
  { value: 5, label: '5 mnt' },
  { value: 15, label: '15 mnt' },
  { value: 30, label: '30 mnt' },
];
const paused = ref(null);
const table = ref(false);
const hover = ref(null);
watch(id, () => {
  paused.value = null;
  hover.value = null;
});
const to = computed(() => paused.value ?? now.value);
const from = computed(() => to.value - windowMin.value * 60e3);

const tel = computed(() => {
  if (!id.value) return { g: [], lux: [], a: [] };
  void fleet.telemetryRev[id.value];
  const buf = fleet.telemetryOf(id.value);
  return {
    g: buf.map((p) => ({ t: p.t, v: p.g })),
    lux: buf.map((p) => ({ t: p.t, v: p.lux })),
    a: buf.map((p) => ({ t: p.t, v: p.amag })),
  };
});
const events = computed(() => {
  if (!id.value) return [];
  const out = [];
  const ev = fleet.events;
  for (let i = ev.length - 1; i >= 0; i--) {
    const e = ev[i];
    if (e.at < now.value - 31 * 60e3) break;
    if (e.deviceId === id.value) out.push(e);
  }
  return out;
});
const markerTone = (e) => ({ critical: 'critical', serious: 'serious' })[eventTone(e)] || 'neutral';
const markersFor = (types) =>
  events.value.filter((e) => types.includes(e.type)).map((e) => ({ t: e.at, id: e.id, tone: markerTone(e), label: describeEvent(e).title + (e.code ? ` · ${e.code}` : '') }));

const weightBand = computed(() => {
  const t = trip.value;
  if (!t?.sealedAt || t.baseline == null) return { bands: [], thresholds: [] };
  const thr = c2Threshold(t.baseline, t.noise);
  return {
    bands: [{ from: t.baseline - thr, to: t.baseline + thr }],
    thresholds: [{ value: t.baseline, label: `baseline ${fmtNum(t.baseline)} g · ambang C2 ±${fmtNum(thr)} g` }],
  };
});
const freezeBands = computed(() => {
  const t = trip.value;
  if (!t) return [];
  const out = [];
  let on = null;
  for (const f of t.freezeHistory) {
    if (f.on && on == null) on = f.at;
    if (!f.on && on != null) {
      out.push({ from: on, to: f.at, label: 'Jendela beku' });
      on = null;
    }
  }
  if (on != null) out.push({ from: on, to: now.value + 60e3, label: 'Jendela beku' });
  return out;
});
const charts = computed(() => [
  {
    key: 'g',
    title: 'Berat isi',
    unit: 'g',
    digits: 0,
    series: [{ key: 'g', label: 'Berat', color: 'var(--series-1)', points: tel.value.g, area: true }],
    bands: weightBand.value.bands,
    thresholds: weightBand.value.thresholds,
    markers: markersFor(['WEIGHT_DELTA']),
    includeZero: false,
    yMin: null,
    label: 'Berat isi kaset (gram) dari load cell HX711',
  },
  {
    key: 'lux',
    title: 'Cahaya di dalam kaset',
    unit: 'lx',
    digits: 1,
    series: [{ key: 'lux', label: 'Cahaya', color: 'var(--series-1)', points: tel.value.lux, area: true }],
    thresholds: [{ value: FIRMWARE.luxOpen, label: `ambang tutup terbuka ${FIRMWARE.luxOpen} lx`, tone: 'critical' }],
    markers: markersFor(['LID_OPEN', 'LID_CLOSE']),
    includeZero: true,
    yMin: 0,
    label: 'Intensitas cahaya (lux) dari BH1750',
  },
  {
    key: 'a',
    title: 'Akselerasi |a|',
    unit: 'g',
    digits: 2,
    series: [{ key: 'a', label: '|a|', color: 'var(--series-1)', points: tel.value.a, area: false }],
    bands: [{ from: 1 - FIRMWARE.motionG, to: 1 + FIRMWARE.motionG }],
    thresholds: [{ value: FIRMWARE.shockG, label: `ambang guncangan ${fmtNum(FIRMWARE.shockG, 1)} g`, tone: 'critical' }],
    xBands: freezeBands.value,
    markers: markersFor(['MOTION', 'SHOCK']),
    includeZero: false,
    yMin: 0.8,
    label: 'Besar vektor akselerasi (g) dari MPU6050',
  },
]);
const sparse = computed(() => dev.value?.mode === 'armed' || dev.value?.status === 'sleeping');
const offline = computed(() => dev.value?.status === 'offline');

function togglePause() {
  paused.value = paused.value ? null : now.value;
}
async function cmd(c) {
  if (c === 'reboot') {
    const ok = await ui.ask({ title: `Reboot ${id.value}?`, message: 'Probe memulai ulang dan tersambung lagi dalam beberapa detik.', confirmLabel: 'Reboot' });
    if (!ok) return;
  }
  if (c === 'tare' && trip.value?.sealedAt) {
    const ok = await ui.ask({ title: 'Tare menghapus seal', message: 'Baseline berat ikut dihapus. Jalankan Seal lagi di zona Preparasi.', confirmLabel: 'Tare' });
    if (!ok) return;
  }
  try {
    const res = fleet.command(id.value, c);
    if (res?.ok === false && !res.queued) ui.toast({ tone: 'warning', title: `Perintah "${c}" ditolak`, detail: res.reason });
    else ui.toast({ tone: 'good', title: `Perintah "${c}" dikirim`, detail: res?.queued ? 'Ditahan broker sampai probe tersambung' : `ke ${id.value}` });
  } catch (err) {
    ui.toast({ tone: 'warning', title: 'Perintah gagal', detail: err.message });
  }
}
const cmdItems = computed(() => [
  { type: 'label', label: `Perintah ke ${id.value}` },
  { label: 'Tare', desc: 'Nol-kan berat (wadah kosong)', icon: Scale, onSelect: () => cmd('tare') },
  { label: 'Mode live', desc: 'Telemetri tiap 2 detik', icon: Radio, disabled: dev.value?.mode === 'live' && dev.value?.status === 'online', onSelect: () => cmd('mode live') },
  { label: 'Mode armed', desc: 'Deep sleep, bangun saat ada pemicu', icon: Moon, disabled: dev.value?.mode === 'armed', onSelect: () => cmd('mode armed') },
  { type: 'separator' },
  { label: 'Reboot', icon: RotateCw, onSelect: () => cmd('reboot') },
]);
const probeEvents = computed(() => {
  if (!id.value) return [];
  const out = [];
  const ev = fleet.events;
  for (let i = ev.length - 1; i >= 0 && out.length < 12; i--) if (ev[i].deviceId === id.value) out.push(ev[i]);
  return out;
});
</script>

<template>
  <div class="page">
    <template v-if="dev">
      <header class="page-header live__header">
        <div class="live__title">
          <UiSelect v-model="picked" :options="deviceOptions" :icon="Cpu" label="Pilih probe" size="sm" class="live__picker" />
          <h1 class="page-title">{{ dev.name }}</h1>
          <div class="live__meta">
            <span class="mono faint">{{ dev.id }}</span>
            <StatusPill :status="dev.status" />
            <UiBadge v-if="dev.mode" :icon="MODE_META[dev.mode].icon">{{ MODE_META[dev.mode].label }}</UiBadge>
            <span class="live__sep" aria-hidden="true" />
            <SignalBars :rssi="dev.t?.rssi ?? null" :stale="dev.status !== 'online'" show-value />
            <BatteryIndicator :mv="dev.t?.bat ?? null" :has-battery="dev.hasBattery" />
            <span class="faint live__seen">Terakhir terlihat <UiRelTime :t="dev.lastSeenAt" /></span>
            <span v-if="dev.t?.up != null" class="faint live__seen num">· uptime {{ fmtUptime(dev.t.up) }}</span>
          </div>
        </div>
        <div class="page-actions">
          <UiMenu :items="cmdItems" :width="260">
            <UiButton :icon="Terminal" :icon-right="ChevronDown">Perintah</UiButton>
          </UiMenu>
          <UiButton :icon="PanelRightOpen" @click="ui.deviceDrawer = dev.id">Detail probe</UiButton>
        </div>
      </header>

      <div class="live__grid">
        <UiPanel class="live__trip">
          <TripControls :device-id="dev.id" />
        </UiPanel>
        <UiPanel title="Status sensor" :description="dev.status === 'online' ? 'Dari telemetri terakhir' : 'Data terakhir sebelum probe ' + (dev.status === 'sleeping' ? 'tidur' : 'terputus')">
          <SensorTiles :device-id="dev.id" />
        </UiPanel>
      </div>

      <UiPanel title="Telemetri" class="section-gap" :description="`pc/${dev.id}/telemetry · tiap ${FIRMWARE.telemetryMs / 1000} dtk saat mode Live · penanda = event probe`">
        <template #actions>
          <UiSegmented v-model="windowMin" :options="windowOptions" size="sm" label="Jendela waktu" />
          <UiIconButton :icon="paused ? Play : Pause" :label="paused ? 'Lanjutkan pembaruan' : 'Jeda pembaruan'" :active="!!paused" size="sm" @click="togglePause" />
          <UiIconButton :icon="table ? ChartLine : Table2" :label="table ? 'Tampilkan grafik' : 'Tampilkan tabel'" :active="table" size="sm" @click="table = !table" />
        </template>
        <div v-if="sparse || offline" class="callout live__note" :class="offline ? 'callout--warning' : 'callout--info'">
          <component :is="offline ? WifiOff : Moon" :size="15" :stroke-width="2" />
          <span v-if="offline">Probe offline: grafik berhenti di data terakhir. Event yang terjadi selama terputus dikirim dari antrean saat tersambung lagi.</span>
          <span v-else>Probe dalam mode Armed (deep sleep): telemetri hanya dikirim sekali setiap kali bangun, jadi grafik berupa titik-titik.</span>
        </div>
        <div class="live__charts">
          <section v-for="c in charts" :key="c.key" class="live__chart">
            <h3 class="live__chart-title">{{ c.title }} <span class="faint">({{ c.unit }})</span></h3>
            <TimeSeriesChart
              v-model:hover="hover"
              :series="c.series"
              :from="from"
              :to="to"
              :height="c.key === 'a' ? 150 : 140"
              :unit="c.unit"
              :digits="c.digits"
              :thresholds="c.thresholds || []"
              :bands="c.bands || []"
              :x-bands="c.xBands || []"
              :markers="c.markers"
              :include-zero="c.includeZero"
              :y-min="c.yMin"
              :table="table"
              :label="c.label"
              :gap-ms="sparse ? 15000 : 9000"
              @marker-click="(eid) => eid && (ui.eventDrawer = eid)"
            />
          </section>
        </div>
      </UiPanel>

      <div class="live__grid live__grid--bottom section-gap">
        <UiPanel title="Event probe" :description="`pc/${dev.id}/event · QoS 1 · seq ganda dibuang`" flush>
          <EventFeed v-if="probeEvents.length" :events="probeEvents" :show-probe="false" />
          <UiEmpty v-else compact title="Belum ada event" description="Event muncul saat tutup dibuka, berat berubah, ada gerakan, guncangan, tamper, atau sensor gagal." />
        </UiPanel>
        <UiPanel v-if="fleet.source === 'sim'" title="Simulator" description="Ubah kondisi fisik probe virtual. Firmware tiruan mengikuti logika sketch.ino.">
          <SimulatorPanel :device-id="dev.id" />
        </UiPanel>
        <UiPanel v-else title="Koneksi MQTT" :description="settings.connection.url">
          <dl class="dl">
            <dt>Status</dt>
            <dd>{{ fleet.conn.state }}</dd>
            <dt>Pesan diterima</dt>
            <dd class="num">{{ fmtNum(fleet.conn.messages) }}</dd>
            <dt>Pesan terakhir</dt>
            <dd><UiRelTime :t="fleet.conn.lastMessageAt" /></dd>
            <dt>JSON tidak valid</dt>
            <dd class="num">{{ fmtNum(fleet.conn.parseErrors) }}</dd>
          </dl>
          <p class="field__hint live__mqtt-hint">Perintah dikirim ke <span class="mono">{{ settings.connection.root }}/{{ dev.id }}/cmd</span> (QoS 1).</p>
        </UiPanel>
      </div>
    </template>
    <UiEmpty v-else-if="route.params.id" :icon="Cpu" title="Probe tidak ditemukan" :description="`Tidak ada probe dengan ID ${route.params.id}.`">
      <UiButton variant="primary" to="/perangkat">Lihat perangkat</UiButton>
    </UiEmpty>
    <UiEmpty v-else :icon="Cpu" title="Belum ada probe" description="Tambahkan probe atau sambungkan ke broker MQTT untuk mulai memantau.">
      <UiButton variant="primary" @click="ui.addDevice = true">Tambah probe</UiButton>
    </UiEmpty>
  </div>
</template>

<style scoped>
.live__header {
  align-items: flex-start;
}
.live__title {
  min-width: 0;
}
.live__picker {
  margin-bottom: 10px;
  max-width: 280px;
}
.live__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 10px;
  margin-top: 8px;
  font-size: var(--fs-sm);
}
.live__sep {
  width: 1px;
  height: 14px;
  background: var(--border-strong);
}
.live__seen {
  font-size: var(--fs-sm);
}
.live__grid {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(320px, 1fr);
  gap: 16px;
  align-items: stretch;
}
.live__grid--bottom {
  align-items: start;
  grid-template-columns: minmax(0, 1fr) minmax(320px, 1fr);
}
.live__note {
  margin-bottom: 14px;
}
.live__charts {
  display: grid;
  gap: 18px;
}
.live__chart-title {
  font-size: var(--fs-sm);
  font-weight: 550;
  margin-bottom: 4px;
}
.live__mqtt-hint {
  margin-top: 12px;
}
@media (max-width: 1100px) {
  .live__grid,
  .live__grid--bottom {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
