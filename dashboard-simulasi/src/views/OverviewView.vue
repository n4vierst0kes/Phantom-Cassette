<script setup>
import { ref, computed } from 'vue';
import { useRouter } from 'vue-router';
import {
  Siren,
  Cpu,
  Route as RouteIcon,
  BellRing,
  Gauge,
  Table2,
  ChartColumn,
  ArrowRight,
  Play,
  HeartPulse,
  CircleCheck,
  BatteryLow,
  SignalLow,
  Unplug,
  WifiOff,
  CircleDashed,
} from '@lucide/vue';
import UiPanel from '../components/ui/UiPanel.vue';
import UiSegmented from '../components/ui/UiSegmented.vue';
import UiTable from '../components/ui/UiTable.vue';
import UiButton from '../components/ui/UiButton.vue';
import UiIconButton from '../components/ui/UiIconButton.vue';
import UiEmpty from '../components/ui/UiEmpty.vue';
import UiRelTime from '../components/ui/UiRelTime.vue';
import UiBadge from '../components/ui/UiBadge.vue';
import UiTooltip from '../components/ui/UiTooltip.vue';
import TierBadge from '../components/domain/TierBadge.vue';
import ScoreMeter from '../components/domain/ScoreMeter.vue';
import ZoneStepper from '../components/domain/ZoneStepper.vue';
import ProbeLink from '../components/domain/ProbeLink.vue';
import EventFeed from '../components/domain/EventFeed.vue';
import CodeChip from '../components/domain/CodeChip.vue';
import StackedBarChart from '../components/charts/StackedBarChart.vue';
import RankedBars from '../components/charts/RankedBars.vue';
import Sparkline from '../components/charts/Sparkline.vue';
import { useFleet } from '../stores/fleet.js';
import { useSettings } from '../stores/settings.js';
import { useUi } from '../stores/ui.js';
import { useNow } from '../composables/useNow.js';
import { TIER_META } from '../domain/uiMeta.js';
import { REASON_CODES, ACTIVE_CODES, ZONE_INFO } from '../domain/constants.js';
import { useMedia, BREAKPOINTS } from '../composables/useMedia.js';
import { sortedCodes } from '../domain/rules.js';
import { fmtNum, fmtPct, fmtDateLong, fmtDate, fmtWeekday, startOfDayWib, startOfHour, fmtTimeShort, batteryPct, fmtBattery, fmtDuration } from '../lib/format.js';
import { presentation, vt } from '../lib/presentation.js';

const fleet = useFleet();
const mobile = useMedia(BREAKPOINTS.mobile);
const settings = useSettings();
const ui = useUi();
const router = useRouter();
const now = useNow();
const coarse = computed(() => Math.floor(now.value / 15000) * 15000);

const range = ref('7d');
const RANGE = { '24h': 86400e3, '7d': 7 * 86400e3, '30d': 30 * 86400e3 };
const rangeOptions = [
  { value: '24h', label: '24 jam' },
  { value: '7d', label: '7 hari' },
  { value: '30d', label: '30 hari' },
];
const rangeLabel = computed(() => ({ '24h': '24 jam terakhir', '7d': '7 hari terakhir', '30d': '30 hari terakhir' })[range.value]);
const since = computed(() => coarse.value - RANGE[range.value]);
const tripsInRange = computed(() => fleet.trips.filter((t) => t.startedAt >= since.value));

// ---------------------------------------------------------------- KPI
const statusCount = computed(() => {
  const c = { online: 0, sleeping: 0, offline: 0, unknown: 0 };
  for (const d of fleet.deviceList) c[d.status] = (c[d.status] || 0) + 1;
  return c;
});
const connected = computed(() => statusCount.value.online + statusCount.value.sleeping);
const awaitingSeal = computed(() => fleet.activeTrips.filter((t) => !t.sealedAt && ['VAULT', 'PREPARASI'].includes(t.zone)).length);
const inTransit = computed(() => fleet.activeTrips.filter((t) => t.zone === 'TRANSIT').length);
const alertsInRange = computed(() => fleet.alerts.filter((a) => a.createdAt >= since.value));
const medianAck = computed(() => {
  const xs = alertsInRange.value.filter((a) => a.ackAt).map((a) => a.ackAt - a.createdAt).sort((a, b) => a - b);
  if (!xs.length) return null;
  return xs[Math.floor(xs.length / 2)];
});
const avgScore = computed(() => {
  const ts = tripsInRange.value;
  if (!ts.length) return null;
  return ts.reduce((s, t) => s + t.score, 0) / ts.length;
});
const tierShare = computed(() => {
  const ts = tripsInRange.value;
  const c = { low: 0, medium: 0, high: 0 };
  for (const t of ts) c[t.tier]++;
  const n = Math.max(1, ts.length);
  return { high: c.high / n, medium: c.medium / n, counts: c, total: ts.length };
});

// ---------------------------------------------------------- bucket waktu
const buckets = computed(() => {
  const hourly = range.value === '24h';
  const out = [];
  if (hourly) {
    const end = startOfHour(coarse.value);
    for (let i = 23; i >= 0; i--) {
      const s = end - i * 3600e3;
      out.push({ key: String(s), start: s, end: s + 3600e3, label: fmtTimeShort(s).slice(0, 2), title: `${fmtDate(s)}, ${fmtTimeShort(s)}–${fmtTimeShort(s + 3600e3)}` });
    }
  } else {
    const days = range.value === '7d' ? 7 : 30;
    const today = startOfDayWib(coarse.value);
    for (let i = days - 1; i >= 0; i--) {
      const s = today - i * 86400e3;
      out.push({
        key: String(s),
        start: s,
        end: s + 86400e3,
        label: days === 7 ? fmtWeekday(s) : fmtDate(s).split(' ')[0],
        title: `${fmtWeekday(s)}, ${fmtDate(s)}`,
      });
    }
  }
  return out;
});
const perBucket = computed(() => {
  const B = buckets.value.map((b) => ({ ...b, values: { low: 0, medium: 0, high: 0 }, n: 0, sum: 0, started: 0 }));
  if (!B.length) return B;
  const first = B[0].start;
  const step = B[0].end - B[0].start;
  for (const t of fleet.trips) {
    if (t.startedAt < first) continue;
    const i = Math.floor((t.startedAt - first) / step);
    if (i < 0 || i >= B.length) continue;
    B[i].values[t.tier]++;
    B[i].n++;
    B[i].sum += t.score;
  }
  return B;
});
const tierSegments = [
  { key: 'low', label: 'Rendah', color: 'var(--good)', icon: TIER_META.low.icon },
  { key: 'medium', label: 'Sedang', color: 'var(--warning)', icon: TIER_META.medium.icon },
  { key: 'high', label: 'Tinggi', color: 'var(--critical)', icon: TIER_META.high.icon },
];
const tripSpark = computed(() => perBucket.value.map((b) => b.n));
const scoreSpark = computed(() => perBucket.value.map((b) => (b.n ? Math.round(b.sum / b.n) : 0)));
const sparkLabels = computed(() => perBucket.value.map((b) => b.title));
const showTable = ref(false);

// ------------------------------------------------------- reason code
const codeRank = computed(() => {
  const c = {};
  for (const t of tripsInRange.value) for (const code of sortedCodes(t.codes)) c[code] = (c[code] || 0) + 1;
  const n = Math.max(1, tripsInRange.value.length);
  return ACTIVE_CODES.map((code) => ({
    key: code,
    code,
    label: REASON_CODES[code].short,
    value: c[code] || 0,
    tip: `${code} · ${REASON_CODES[code].title}: ${fmtNum(c[code] || 0)} dari ${fmtNum(tripsInRange.value.length)} trip (${fmtPct((c[code] || 0) / n, 1)})`,
  }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value);
});

// ------------------------------------------------------- trip berjalan
const activeCols = [
  { key: 'probe', label: 'Probe · tujuan' },
  { key: 'zone', label: 'Zona', hide: 'mobile' },
  { key: 'seal', label: 'Seal', hide: 'mobile' },
  { key: 'score', label: 'Skor', sortable: false },
  { key: 'tier', label: 'Tier', hide: 'mobile' },
  { key: 'started', label: 'Mulai', align: 'right', hide: 'xl' },
];
const activeRows = computed(() => [...fleet.activeTrips].sort((a, b) => b.score - a.score || a.startedAt - b.startedAt));

// -------------------------------------------------------- kejadian
const latest = computed(() => fleet.events.slice(-60).reverse().filter((e) => e.type !== 'MOTION' || e.code).slice(0, 7));

// -------------------------------------------------------- kesehatan
const health = computed(() => {
  const out = [];
  const day = coarse.value - 86400e3;
  for (const d of fleet.deviceList) {
    if (d.status === 'offline') out.push({ id: d.id, sev: 3, icon: WifiOff, tone: 'critical', label: 'Offline', detail: 'Last Will diterima', at: d.statusAt });
    else if (d.status === 'unknown') out.push({ id: d.id, sev: 1, icon: CircleDashed, tone: 'neutral', label: 'Belum terlihat', detail: 'Belum ada pesan', at: d.addedAt });
    for (const [s, at] of Object.entries(d.faults || {})) {
      if (at >= day) out.push({ id: d.id, sev: 2, icon: Unplug, tone: 'critical', label: 'Sensor gagal', detail: s, at });
    }
    const bat = d.t?.bat;
    const pct = d.hasBattery ? batteryPct(bat) : null;
    if (pct != null && pct <= 20) out.push({ id: d.id, sev: 2, icon: BatteryLow, tone: 'warning', label: 'Baterai lemah', detail: `${fmtBattery(bat)} ≈ ${pct}%`, at: d.t.at });
    const rssi = d.t?.rssi;
    if (rssi != null && rssi < -75 && d.status !== 'offline') out.push({ id: d.id, sev: 1, icon: SignalLow, tone: 'warning', label: 'Sinyal lemah', detail: `${String(rssi).replace('-', '−')} dBm`, at: d.t.at });
  }
  return out.sort((a, b) => b.sev - a.sev || (b.at ?? 0) - (a.at ?? 0));
});

const alertBanner = computed(() => fleet.openAlerts.slice(0, 3));
function openTrip(row) {
  router.push(`/trip/${row.id}`);
}
const subtitle = computed(() => `${fmtDateLong(now.value)} · ${fmtNum(fleet.deviceList.length)} probe · ${fleet.source === 'sim' && !presentation.video ? 'data simulasi' : 'data MQTT langsung'}`);
</script>

<template>
  <div class="page">
    <header class="page-header">
      <div>
        <h1 class="page-title">Ringkasan</h1>
        <p class="page-subtitle">{{ subtitle }}</p>
      </div>
      <div class="page-actions">
        <UiSegmented v-model="range" :options="rangeOptions" label="Rentang waktu" />
      </div>
    </header>

    <Transition name="fade">
      <section v-if="alertBanner.length" class="alertbar" role="alert">
        <span class="alertbar__icon"><Siren :size="17" :stroke-width="2" /></span>
        <div class="alertbar__text">
          <p class="alertbar__title">{{ fleet.openAlerts.length }} alert Tinggi belum di-acknowledge</p>
          <p class="alertbar__list">
            <template v-for="(a, i) in alertBanner" :key="a.id">
              <span v-if="i" aria-hidden="true"> · </span>
              <button type="button" class="link-btn" @click="router.push(`/trip/${a.tripId}`)">{{ fleet.devices[a.deviceId]?.name ?? a.deviceId }}</button>
              <span class="alertbar__score"> skor {{ fleet.tripById(a.tripId)?.score ?? a.score }}</span>
            </template>
            <span v-if="fleet.openAlerts.length > 3" class="alertbar__score"> · +{{ fleet.openAlerts.length - 3 }} lainnya</span>
          </p>
        </div>
        <div class="alertbar__actions">
          <UiButton size="sm" variant="ghost" @click="router.push({ path: '/kejadian', query: { tab: 'alert' } })">Tinjau</UiButton>
          <UiButton size="sm" variant="danger" @click="ui.openAck(fleet.openAlerts.map((a) => a.id))">Acknowledge</UiButton>
        </div>
      </section>
    </Transition>

    <!-- KPI -->
    <section class="kpis" aria-label="Indikator utama">
      <div class="kpi">
        <p class="kpi__label"><Cpu :size="14" :stroke-width="1.9" /> Probe tersambung</p>
        <p class="kpi__value">{{ connected }}<span class="kpi__of">/{{ fleet.deviceList.length }}</span></p>
        <div class="kpi__statusbar" role="img" :aria-label="`${statusCount.online} online, ${statusCount.sleeping} tidur, ${statusCount.offline} offline`">
          <UiTooltip v-for="s in [['online', 'Online', 'var(--good)'], ['sleeping', 'Tidur (mode Armed)', 'var(--sleep)'], ['offline', 'Offline', 'var(--critical)'], ['unknown', 'Belum terlihat', 'var(--border-strong)']]" :key="s[0]" :text="`${s[1]}: ${statusCount[s[0]]}`" :disabled="!statusCount[s[0]]">
            <span v-show="statusCount[s[0]]" class="kpi__seg" :style="{ flex: statusCount[s[0]], background: s[2] }" tabindex="-1" />
          </UiTooltip>
        </div>
        <p class="kpi__sub">{{ statusCount.online }} online · {{ statusCount.sleeping }} tidur<template v-if="statusCount.offline"> · <span class="is-critical">{{ statusCount.offline }} offline</span></template></p>
      </div>
      <div class="kpi">
        <p class="kpi__label"><RouteIcon :size="14" :stroke-width="1.9" /> Trip berjalan</p>
        <p class="kpi__value">{{ fleet.activeTrips.length }}</p>
        <Sparkline class="kpi__spark" :values="tripSpark" :labels="sparkLabels" unit="trip dimulai" :label="`Trip dimulai per ${range === '24h' ? 'jam' : 'hari'}`" />
        <p class="kpi__sub">{{ inTransit }} di Transit · {{ awaitingSeal }} belum di-seal</p>
      </div>
      <div class="kpi">
        <p class="kpi__label"><BellRing :size="14" :stroke-width="1.9" /> Alert terbuka</p>
        <p class="kpi__value" :class="{ 'is-critical': fleet.openAlerts.length }">{{ fleet.openAlerts.length }}</p>
        <p class="kpi__sub kpi__sub--gap">{{ fmtNum(alertsInRange.length) }} alert dalam {{ rangeLabel }}</p>
        <p class="kpi__sub">Median waktu acknowledge {{ medianAck != null ? fmtDuration(medianAck) : '–' }}</p>
      </div>
      <div class="kpi">
        <p class="kpi__label"><Gauge :size="14" :stroke-width="1.9" /> Skor rata-rata trip</p>
        <p class="kpi__value">{{ avgScore == null ? '–' : fmtNum(avgScore, 1) }}</p>
        <Sparkline class="kpi__spark" :values="scoreSpark" :labels="sparkLabels" unit="skor rata-rata" color="var(--series-1)" :label="`Skor rata-rata per ${range === '24h' ? 'jam' : 'hari'}`" />
        <p class="kpi__sub">Tinggi {{ fmtPct(tierShare.high, 1) }} · Sedang {{ fmtPct(tierShare.medium, 1) }} dari {{ fmtNum(tierShare.total) }} trip</p>
      </div>
    </section>

    <div class="grid grid--main">
      <UiPanel title="Trip berjalan" :description="`${fleet.activeTrips.length} trip · diurutkan dari skor tertinggi`" flush>
        <template #actions>
          <UiButton size="sm" variant="ghost" :icon-right="ArrowRight" to="/trip">Semua trip</UiButton>
        </template>
        <UiTable v-if="activeRows.length" :columns="activeCols" :rows="activeRows" clickable label="Trip berjalan" @row-click="openTrip">
          <template #cell-probe="{ row }"><ProbeLink :id="row.deviceId" :sub="mobile ? `${ZONE_INFO[row.zone]?.label} → ${vt(row.to)}` : `→ ${vt(row.to)}`" class="cell-probe" /></template>
          <template #cell-zone="{ row }"><ZoneStepper :trip="row" compact /></template>
          <template #cell-seal="{ row }">
            <span v-if="row.sealedAt" class="seal is-on">Aktif</span>
            <span v-else-if="row.sealPendingAt" class="seal">Menunggu…</span>
            <span v-else class="seal faint">Belum</span>
          </template>
          <template #cell-score="{ row }"><ScoreMeter :score="row.score" :tier="row.tier" /></template>
          <template #cell-tier="{ row }"><TierBadge :tier="row.tier" size="sm" /></template>
          <template #cell-started="{ row }"><span class="faint"><UiRelTime :t="row.startedAt" /></span></template>
        </UiTable>
        <UiEmpty v-else :icon="RouteIcon" title="Tidak ada trip berjalan" :description="presentation.video ? 'Trip baru dimulai dari zona Vault.' : 'Trip baru dimulai dari zona Vault. Probe contoh memulai trip sendiri bila autopilot aktif.'">
          <UiButton variant="primary" :icon="Play" @click="ui.openNewTrip()">Mulai trip</UiButton>
        </UiEmpty>
      </UiPanel>

      <UiPanel title="Kejadian terbaru" description="Event probe dan server, gerakan rutin disembunyikan" flush>
        <template #actions>
          <UiButton size="sm" variant="ghost" :icon-right="ArrowRight" to="/kejadian">Semua</UiButton>
        </template>
        <EventFeed :events="latest" />
      </UiPanel>
    </div>

    <div class="grid grid--charts">
      <UiPanel :title="range === '24h' ? 'Tier risiko trip per jam' : 'Tier risiko trip per hari'" :description="`Trip dikelompokkan menurut waktu mulai · ${rangeLabel}`">
        <template #actions>
          <UiIconButton :icon="showTable ? ChartColumn : Table2" :label="showTable ? 'Tampilkan grafik' : 'Tampilkan tabel'" :active="showTable" size="sm" @click="showTable = !showTable" />
        </template>
        <StackedBarChart
          :data="perBucket"
          :segments="tierSegments"
          :height="220"
          noun="trip"
          :table="showTable"
          :label="`Jumlah trip per tier risiko, ${rangeLabel}`"
          @bar-click="router.push('/trip')"
        />
      </UiPanel>

      <UiPanel title="Reason code paling sering" :description="`Jumlah trip yang memuat kode · ${rangeLabel}`">
        <RankedBars :items="codeRank" empty-text="Belum ada reason code pada rentang ini">
          <template #label="{ item }"><CodeChip :code="item.code" /> <span class="truncate">{{ item.label }}</span></template>
        </RankedBars>
        <p class="note">Bobot C7–C9 masih usulan (Proposal Revisi 2, 4.3.1). Ubah di Pengaturan › Aturan skor.</p>
      </UiPanel>
    </div>

    <UiPanel title="Kesehatan armada" description="Probe yang perlu dicek: offline, sensor gagal (24 jam), baterai ≤ 20%, sinyal < −75 dBm" :icon="HeartPulse" flush class="section-gap">
      <template #actions>
        <UiButton size="sm" variant="ghost" :icon-right="ArrowRight" to="/perangkat">Perangkat</UiButton>
      </template>
      <ul v-if="health.length" class="health">
        <li v-for="(h, i) in health.slice(0, 8)" :key="h.id + h.label + i" class="health__row">
          <ProbeLink :id="h.id" />
          <UiBadge :tone="h.tone" :icon="h.icon" size="sm">{{ h.label }}</UiBadge>
          <span class="health__detail mono">{{ h.detail }}</span>
          <span class="health__at faint"><UiRelTime :t="h.at" /></span>
        </li>
      </ul>
      <UiEmpty v-else compact :icon="CircleCheck" title="Semua probe sehat" description="Tidak ada probe offline, sensor gagal, baterai lemah, atau sinyal lemah." />
    </UiPanel>
  </div>
</template>

<style scoped>
.alertbar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px 10px 14px;
  margin-bottom: 16px;
  border-radius: var(--r-lg);
  background: var(--critical-soft);
  border: 1px solid color-mix(in srgb, var(--critical) 22%, transparent);
}
.alertbar__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  background: var(--critical);
  color: #fff;
  flex-shrink: 0;
}
.alertbar__text {
  flex: 1;
  min-width: 0;
}
.alertbar__title {
  font-weight: 600;
  color: var(--critical-ink);
}
.alertbar__list {
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.alertbar__list .link-btn {
  color: var(--text);
  font-weight: 550;
}
.alertbar__score {
  color: var(--text-2);
}
.alertbar__actions {
  display: flex;
  gap: 6px;
}
.kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  box-shadow: var(--shadow-xs);
  margin-bottom: 16px;
}
.kpi {
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 16px 18px 15px;
  min-width: 0;
}
.kpi + .kpi {
  border-left: 1px solid var(--border);
}
.kpi__label {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: var(--fs-sm);
  font-weight: 500;
  color: var(--text-2);
}
.kpi__label svg {
  color: var(--text-3);
}
.kpi__value {
  margin-top: 6px;
  font-size: var(--fs-3xl);
  font-weight: 600;
  letter-spacing: -0.03em;
  line-height: 1.1;
  font-variant-numeric: proportional-nums;
}
.kpi__value.is-critical {
  color: var(--critical-ink);
}
.kpi__of {
  font-size: var(--fs-xl);
  color: var(--text-3);
  font-weight: 500;
  letter-spacing: -0.01em;
}
.kpi__spark {
  margin-top: 8px;
}
.kpi__statusbar {
  display: flex;
  gap: 2px;
  height: 6px;
  margin: 14px 0 10px;
}
.kpi__seg {
  border-radius: 2px;
  min-width: 4px;
}
.kpi__sub {
  margin-top: 6px;
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.kpi__sub--gap {
  margin-top: auto;
  padding-top: 12px;
}
.is-critical {
  color: var(--critical-ink);
}
.grid {
  display: grid;
  gap: 16px;
}
.grid--main {
  grid-template-columns: minmax(0, 1.85fr) minmax(300px, 1fr);
}
.grid--charts {
  grid-template-columns: minmax(0, 1.4fr) minmax(300px, 1fr);
  margin-top: 16px;
}
.cell-probe {
  max-width: 190px;
}
.seal {
  font-size: var(--fs-sm);
  white-space: nowrap;
}
.seal.is-on {
  color: var(--good-ink);
  font-weight: 550;
}
.note {
  margin-top: 12px;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.health__row {
  display: grid;
  grid-template-columns: minmax(150px, 1.2fr) auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 14px;
  padding: 9px var(--pad-card);
  border-bottom: 1px solid var(--hairline);
}
.health__row:last-child {
  border-bottom: 0;
}
.health__detail {
  font-size: var(--fs-sm);
  color: var(--text-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.health__at {
  font-size: var(--fs-sm);
}
@media (max-width: 1279px) {
  .grid--main,
  .grid--charts {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 1023px) {
  .kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .kpi:nth-child(3) {
    border-left: 0;
  }
  .kpi:nth-child(n + 3) {
    border-top: 1px solid var(--border);
  }
}
@media (max-width: 639px) {
  .alertbar {
    flex-wrap: wrap;
  }
  .alertbar__actions {
    width: 100%;
    justify-content: flex-end;
  }
  .kpi {
    padding: 14px;
  }
  .kpi__value {
    font-size: var(--fs-2xl);
  }
  .health__row {
    grid-template-columns: 1fr auto;
  }
  .health__detail,
  .health__at {
    display: none;
  }
}
</style>
