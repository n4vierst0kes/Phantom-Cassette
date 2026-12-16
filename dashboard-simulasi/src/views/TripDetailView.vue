<script setup>
import { ref, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  ArrowLeft,
  Activity,
  Flag,
  Download,
  CheckCheck,
  Play,
  MapPin,
  Lock,
  Terminal,
  Snowflake,
  Siren,
  Wifi,
  Route as RouteIcon,
  Table2,
  ChartLine,
} from '@lucide/vue';
import UiPanel from '../components/ui/UiPanel.vue';
import UiButton from '../components/ui/UiButton.vue';
import UiBadge from '../components/ui/UiBadge.vue';
import UiTable from '../components/ui/UiTable.vue';
import UiEmpty from '../components/ui/UiEmpty.vue';
import UiIconButton from '../components/ui/UiIconButton.vue';
import TierBadge from '../components/domain/TierBadge.vue';
import CodeChip from '../components/domain/CodeChip.vue';
import ProbeLink from '../components/domain/ProbeLink.vue';
import TripTimeline from '../components/charts/TripTimeline.vue';
import TimeSeriesChart from '../components/charts/TimeSeriesChart.vue';
import { useFleet } from '../stores/fleet.js';
import { useSettings } from '../stores/settings.js';
import { useUi } from '../stores/ui.js';
import { useNow } from '../composables/useNow.js';
import { EVENT_META, eventTone, TIER_META } from '../domain/uiMeta.js';
import { ZONE_INFO, REASON_CODES, FIRMWARE } from '../domain/constants.js';
import { tripC2Threshold, sortedCodes } from '../domain/rules.js';
import { describeEvent, eventValueText } from '../domain/payloads.js';
import { toCsv, downloadText } from '../lib/csv.js';
import { fmtNum, fmtTime, fmtTimeShort, fmtDateTime, fmtDuration, fmtDateLong } from '../lib/format.js';
import { presentation, vt, vlog } from '../lib/presentation.js';

const route = useRoute();
const router = useRouter();
const fleet = useFleet();
const settings = useSettings();
const ui = useUi();
const now = useNow();

const trip = computed(() => fleet.tripById(route.params.id));
const dev = computed(() => (trip.value ? fleet.devices[trip.value.deviceId] : null));
const alert = computed(() => (trip.value?.alertId ? fleet.alertById(trip.value.alertId) : null));
const events = computed(() => (trip.value ? fleet.events.filter((e) => e.tripId === trip.value.id) : []));
const scored = computed(() => events.value.filter((e) => e.code && e.counted).length);
const duration = computed(() => (trip.value ? (trip.value.closedAt ?? now.value) - trip.value.startedAt : 0));

const breakdown = computed(() => {
  const t = trip.value;
  if (!t) return [];
  return sortedCodes(t.codes).map((c) => {
    const n = t.codes[c];
    const w = settings.rules.weights[c] ?? 0;
    const count = c === 'C5' ? Math.min(n, settings.rules.c5MaxPerTrip) : 1;
    const hits = t.hits.filter((h) => h.code === c);
    return { code: c, n, w, total: w * count, first: hits[0]?.at ?? null, extra: hits.filter((h) => !h.counted).length };
  });
});
const checkpoints = computed(() => {
  const t = trip.value;
  if (!t) return [];
  const tol = t.toleranceMin * 60e3;
  return t.schedule.map((s) => {
    let state;
    let tone;
    if (s.reachedAt) {
      if (s.reachedAt <= s.due) [state, tone] = ['Tepat waktu', 'good'];
      else if (s.reachedAt <= s.due + tol) [state, tone] = ['Dalam toleransi', 'neutral'];
      else [state, tone] = ['Terlambat', 'critical'];
    } else if (s.missed) [state, tone] = ['Terlewat · C3', 'critical'];
    else if (t.status === 'closed') [state, tone] = ['Tidak tercatat', 'neutral'];
    else [state, tone] = ['Menunggu', 'neutral'];
    return { ...s, state, tone };
  });
});
const LOG_ICON = { start: Play, zone: MapPin, seal: Lock, cmd: Terminal, freeze: Snowflake, alert: Siren, ack: CheckCheck, close: Flag, status: Wifi };
const log = computed(() => (trip.value ? [...trip.value.log].sort((a, b) => b.at - a.at) : []));

const evColumns = [
  { key: 'at', label: 'Waktu' },
  { key: 'type', label: 'Event' },
  { key: 'value', label: 'Nilai', hide: 'tablet' },
  { key: 'zone', label: 'Zona', hide: 'mobile' },
  { key: 'code', label: 'Kode' },
  { key: 'weight', label: 'Bobot', align: 'right', hide: 'mobile' },
];
const evRows = computed(() => [...events.value].reverse());

// Telemetri hanya tersedia untuk 30 menit terakhir (buffer di browser)
const telTable = ref(false);
const hover = ref(null);
const telemetry = computed(() => {
  const t = trip.value;
  if (!t) return null;
  void fleet.telemetryRev[t.deviceId];
  const end = t.closedAt ?? now.value;
  const buf = fleet.telemetryOf(t.deviceId).filter((p) => p.t >= t.startedAt && p.t <= end);
  if (buf.length < 3) return null;
  return {
    from: Math.max(t.startedAt, buf[0].t),
    to: t.status === 'active' ? now.value : end,
    g: buf.map((p) => ({ t: p.t, v: p.g })),
    lux: buf.map((p) => ({ t: p.t, v: p.lux })),
    a: buf.map((p) => ({ t: p.t, v: p.amag })),
    partial: buf[0].t - t.startedAt > 60e3,
  };
});
const weightBand = computed(() => {
  const t = trip.value;
  if (!t?.sealedAt || t.baseline == null) return { bands: [], thresholds: [] };
  const thr = tripC2Threshold(t);
  return { bands: [{ from: t.baseline - thr, to: t.baseline + thr }], thresholds: [{ value: t.baseline, label: `baseline ${fmtNum(t.baseline)} g` }] };
});
const markersFor = (types) =>
  events.value
    .filter((e) => types.includes(e.type))
    .map((e) => ({ t: e.at, id: e.id, tone: { critical: 'critical', serious: 'serious' }[eventTone(e)] || 'neutral', label: describeEvent(e).title + (e.code ? ` · ${e.code}` : '') }));

async function closeTrip() {
  const t = trip.value;
  const early = t.zone !== 'ATM';
  const ok = await ui.ask({
    title: `Tutup trip ${t.id}?`,
    message: `${early ? `Trip belum sampai zona ATM (sekarang ${ZONE_INFO[t.zone].label}). ` : ''}Skor akhir ${t.score} (${TIER_META[t.tier].label}).`,
    confirmLabel: 'Tutup trip',
    tone: early ? 'danger' : 'default',
  });
  if (!ok) return;
  fleet.closeTrip(t.id);
  ui.toast({ tone: 'good', title: `Trip ${t.id} ditutup`, detail: `Skor akhir ${t.score}` });
}
function exportCsv() {
  const t = trip.value;
  const cols = [
    { label: 'Waktu (ISO)', value: (e) => new Date(e.at).toISOString() },
    { label: 'Probe', value: (e) => e.deviceId },
    { label: 'Seq', value: (e) => e.seq ?? '' },
    { label: 'Tipe', value: (e) => e.type },
    { label: 'Nilai', value: (e) => eventValueText(e) },
    { label: 'Zona', value: (e) => e.zone ?? '' },
    { label: 'Jendela beku', value: (e) => (e.freeze ? 'ya' : 'tidak') },
    { label: 'Kode', value: (e) => e.code ?? '' },
    { label: 'Dihitung', value: (e) => (e.code ? (e.counted ? 'ya' : 'tidak') : '') },
    { label: 'Bobot', value: (e) => e.weight ?? 0 },
    { label: 'Alasan', value: (e) => e.reason },
    { label: 'Sumber', value: (e) => e.source },
  ];
  downloadText(`${t.id}-event.csv`, toCsv(events.value, cols));
  ui.toast({ tone: 'good', title: `${events.value.length} event ${t.id} diekspor` });
}
</script>

<template>
  <div class="page">
    <template v-if="trip">
      <RouterLink to="/trip" class="td-back"><ArrowLeft :size="15" :stroke-width="1.9" /> Semua trip</RouterLink>
      <header class="page-header td-header">
        <div class="td-titles">
          <h1 class="page-title td-title">
            <span class="mono">{{ trip.id }}</span>
            <TierBadge :tier="trip.tier" />
            <UiBadge :tone="trip.status === 'active' ? 'accent' : 'neutral'" :dot="trip.status === 'active'" :pulse="trip.status === 'active'">{{ trip.status === 'active' ? 'Berjalan' : 'Selesai' }}</UiBadge>
          </h1>
          <p class="page-subtitle td-sub">
            <ProbeLink :id="trip.deviceId" :dot="false" class="td-probe" />
            <span class="faint">·</span> {{ vt(trip.from) }} → {{ vt(trip.to) }} <span class="faint">·</span> {{ vt(trip.operator) }} <span class="faint">·</span> {{ fmtDateLong(trip.startedAt) }}
          </p>
        </div>
        <div class="page-actions">
          <UiButton :icon="Download" @click="exportCsv">Ekspor event</UiButton>
          <UiButton v-if="alert?.status === 'open'" variant="danger" :icon="CheckCheck" @click="ui.openAck(alert.id)">Acknowledge alert</UiButton>
          <template v-if="trip.status === 'active'">
            <UiButton :icon="Flag" @click="closeTrip">Tutup trip</UiButton>
            <UiButton variant="primary" :icon="Activity" :to="`/live/${trip.deviceId}`">Pantau langsung</UiButton>
          </template>
        </div>
      </header>

      <section class="td-stats" aria-label="Ringkasan trip">
        <div class="td-stat">
          <p class="td-stat__label">Skor risiko</p>
          <p class="td-stat__value" :class="`is-${trip.tier}`">{{ trip.score }}<small>/100</small></p>
          <p class="td-stat__sub">{{ trip.rawScore > 100 ? `Jumlah bobot ${trip.rawScore}, dibatasi 100` : TIER_META[trip.tier].action }}</p>
        </div>
        <div class="td-stat">
          <p class="td-stat__label">Durasi</p>
          <p class="td-stat__value">{{ fmtDuration(duration, { short: true }) }}</p>
          <p class="td-stat__sub">{{ fmtTimeShort(trip.startedAt) }} – {{ trip.closedAt ? fmtTimeShort(trip.closedAt) : 'sekarang' }}</p>
        </div>
        <div class="td-stat">
          <p class="td-stat__label">Event</p>
          <p class="td-stat__value">{{ fmtNum(events.length) }}</p>
          <p class="td-stat__sub">{{ scored }} dinilai · {{ events.length - scored }} tidak menambah skor</p>
        </div>
        <div class="td-stat">
          <p class="td-stat__label">Seal</p>
          <p class="td-stat__value">{{ trip.baseline != null && trip.sealedAt ? fmtNum(trip.baseline) + ' g' : '–' }}</p>
          <p class="td-stat__sub">{{ trip.sealedAt ? `ambang C2 ±${fmtNum(tripC2Threshold(trip))} g · ${fmtTimeShort(trip.sealedAt)}` : 'Tidak di-seal' }}</p>
        </div>
        <div class="td-stat">
          <p class="td-stat__label">Alert</p>
          <p class="td-stat__value td-stat__value--sm">
            <UiBadge v-if="alert" :tone="alert.status === 'open' ? 'critical' : 'good'" :solid="alert.status === 'open'">{{ alert.status === 'open' ? 'Terbuka' : 'Ditangani' }}</UiBadge>
            <span v-else class="faint">Tidak ada</span>
          </p>
          <p class="td-stat__sub">
            <template v-if="alert?.status === 'acked'">{{ vt(alert.ackBy) }} · {{ fmtDuration(alert.ackAt - alert.createdAt) }} setelah dibuat</template>
            <template v-else-if="alert">{{ alert.id }} · dibuat {{ fmtTimeShort(alert.createdAt) }}</template>
            <template v-else>Alert dibuat bila skor ≥ {{ settings.rules.tierHigh }}</template>
          </p>
        </div>
      </section>

      <UiPanel title="Linimasa" description="Zona, jendela beku, event, dan batas checkpoint. Titik oranye/merah = event yang menambah skor." class="section-gap">
        <TripTimeline :trip="trip" :events="events" :now="now" @event-click="(e) => (ui.eventDrawer = e.id)" />
      </UiPanel>

      <div class="td-grid section-gap">
        <UiPanel title="Rincian skor" :description="`Skor = min(100, jumlah bobot kode unik). C5 dihitung maksimal ${settings.rules.c5MaxPerTrip}× per trip.`">
          <table v-if="breakdown.length" class="td-break">
            <thead>
              <tr>
                <th scope="col">Kode</th>
                <th scope="col">Arti</th>
                <th scope="col" class="r">Pertama</th>
                <th scope="col" class="r">Bobot</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="b in breakdown" :key="b.code">
                <td><CodeChip :code="b.code" :count="b.n" /></td>
                <td>
                  {{ REASON_CODES[b.code].title }}
                  <span v-if="b.extra" class="faint"> · {{ b.extra }}× tidak dihitung lagi</span>
                </td>
                <td class="r num faint">{{ b.first ? fmtTime(b.first) : '–' }}</td>
                <td class="r num strong">+{{ b.total }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td colspan="3">Total{{ trip.rawScore > 100 ? ' (dibatasi 100)' : '' }}</td>
                <td class="r num strong">{{ trip.score }}</td>
              </tr>
            </tfoot>
          </table>
          <UiEmpty v-else compact title="Tidak ada reason code" description="Trip ini tidak memicu aturan apa pun. Skor 0, tier Rendah." />
        </UiPanel>

        <UiPanel title="Jadwal checkpoint" :description="`Toleransi ${trip.toleranceMin} menit. Zona yang tidak tercatat sampai batas + toleransi menambah C3.`">
          <ul class="td-cps">
            <li v-for="c in checkpoints" :key="c.zone">
              <span class="td-cp__zone">{{ ZONE_INFO[c.zone].label }}</span>
              <span class="td-cp__times num">
                batas {{ fmtTimeShort(c.due) }}
                <span class="faint">· {{ c.reachedAt ? `tercatat ${fmtTimeShort(c.reachedAt)}` : 'belum tercatat' }}</span>
              </span>
              <UiBadge :tone="c.tone" size="sm">{{ c.state }}</UiBadge>
            </li>
          </ul>
        </UiPanel>
      </div>

      <UiPanel title="Telemetri selama trip" class="section-gap" :description="telemetry ? (telemetry.partial ? 'Sebagian: browser menyimpan telemetri 30 menit terakhir' : 'Dari buffer telemetri di browser (30 menit terakhir)') : ''">
        <template v-if="telemetry" #actions>
          <UiIconButton :icon="telTable ? ChartLine : Table2" :label="telTable ? 'Tampilkan grafik' : 'Tampilkan tabel'" :active="telTable" size="sm" @click="telTable = !telTable" />
        </template>
        <div v-if="telemetry" class="td-charts">
          <section>
            <h3 class="td-chart-title">Berat isi <span class="faint">(g)</span></h3>
            <TimeSeriesChart v-model:hover="hover" :series="[{ key: 'g', label: 'Berat', color: 'var(--series-1)', points: telemetry.g, area: true }]" :from="telemetry.from" :to="telemetry.to" :height="130" unit="g" :bands="weightBand.bands" :thresholds="weightBand.thresholds" :markers="markersFor(['WEIGHT_DELTA'])" :table="telTable" label="Berat isi selama trip" @marker-click="(id) => (ui.eventDrawer = id)" />
          </section>
          <section>
            <h3 class="td-chart-title">Cahaya <span class="faint">(lx)</span></h3>
            <TimeSeriesChart v-model:hover="hover" :series="[{ key: 'lux', label: 'Cahaya', color: 'var(--series-1)', points: telemetry.lux, area: true }]" :from="telemetry.from" :to="telemetry.to" :height="120" unit="lx" :digits="1" include-zero :thresholds="[{ value: FIRMWARE.luxOpen, label: `ambang ${FIRMWARE.luxOpen} lx`, tone: 'critical' }]" :markers="markersFor(['LID_OPEN', 'LID_CLOSE'])" :table="telTable" label="Cahaya selama trip" @marker-click="(id) => (ui.eventDrawer = id)" />
          </section>
          <section>
            <h3 class="td-chart-title">Akselerasi |a| <span class="faint">(g)</span></h3>
            <TimeSeriesChart v-model:hover="hover" :series="[{ key: 'a', label: '|a|', color: 'var(--series-1)', points: telemetry.a }]" :from="telemetry.from" :to="telemetry.to" :height="130" unit="g" :digits="2" :y-min="0.8" :thresholds="[{ value: FIRMWARE.shockG, label: `ambang guncangan ${fmtNum(FIRMWARE.shockG, 1)} g`, tone: 'critical' }]" :markers="markersFor(['MOTION', 'SHOCK'])" :table="telTable" label="Akselerasi selama trip" @marker-click="(id) => (ui.eventDrawer = id)" />
          </section>
        </div>
        <UiEmpty v-else compact :icon="ChartLine" title="Telemetri tidak tersedia" description="Browser hanya menyimpan telemetri 30 menit terakhir. Untuk trip lama, gunakan linimasa dan tabel event (data dari event probe)." />
      </UiPanel>

      <div class="td-grid td-grid--bottom section-gap">
        <UiPanel title="Event trip" :description="`${events.length} event · klik untuk melihat payload`" flush>
          <UiTable :columns="evColumns" :rows="evRows" clickable label="Event trip" @row-click="(e) => (ui.eventDrawer = e.id)">
            <template #cell-at="{ row }"><span class="num">{{ fmtTime(row.at) }}</span></template>
            <template #cell-type="{ row }">
              <span class="td-ev">
                <component :is="EVENT_META[row.type]?.icon" :size="15" :stroke-width="1.9" class="td-ev__icon" :class="`tone-${eventTone(row)}`" />
                <span class="truncate">{{ describeEvent(row).title }}</span>
              </span>
            </template>
            <template #cell-value="{ row }"><span class="mono td-val">{{ eventValueText(row) }}</span></template>
            <template #cell-zone="{ row }">{{ row.zone ? ZONE_INFO[row.zone]?.label : '–' }}<span v-if="row.freeze" class="faint"> · beku</span></template>
            <template #cell-code="{ row }"><CodeChip v-if="row.code" :code="row.code" :counted="row.counted" /><span v-else class="faint">–</span></template>
            <template #cell-weight="{ row }"><span :class="row.weight ? 'strong' : 'faint'">{{ row.weight ? `+${row.weight}` : '0' }}</span></template>
            <template #empty><UiEmpty compact title="Belum ada event" description="Event probe selama trip akan muncul di sini." /></template>
          </UiTable>
        </UiPanel>

        <UiPanel title="Log operator" description="Aksi operator, perintah, dan perubahan status">
          <ol class="td-log">
            <li v-for="(l, i) in log" :key="i">
              <span class="td-log__icon"><component :is="LOG_ICON[l.kind] || Terminal" :size="13" :stroke-width="2" /></span>
              <div class="td-log__body">
                <p>{{ vlog(l.text) }}</p>
                <p class="td-log__meta num">{{ fmtDateTime(l.at) }}<template v-if="l.by"> · {{ vt(l.by) }}</template></p>
              </div>
            </li>
          </ol>
        </UiPanel>
      </div>
    </template>
    <UiEmpty v-else :icon="RouteIcon" title="Trip tidak ditemukan" :description="presentation.video ? `Tidak ada trip dengan ID ${route.params.id}.` : `Tidak ada trip dengan ID ${route.params.id}. Mungkin data demo sudah dibuat ulang.`">
      <UiButton variant="primary" @click="router.push('/trip')">Ke daftar trip</UiButton>
    </UiEmpty>
  </div>
</template>

<style scoped>
.td-back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 12px;
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.td-back:hover {
  color: var(--text);
  text-decoration: none;
}
.td-title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
.td-title .mono {
  font-size: 0.92em;
  letter-spacing: -0.02em;
}
.td-sub {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.td-probe {
  font-size: var(--fs-base);
}
.td-stats {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  box-shadow: var(--shadow-xs);
}
.td-stat {
  padding: 14px 16px;
  min-width: 0;
}
.td-stat + .td-stat {
  border-left: 1px solid var(--border);
}
.td-stat__label {
  font-size: var(--fs-sm);
  color: var(--text-2);
  font-weight: 500;
}
.td-stat__value {
  margin-top: 4px;
  font-size: var(--fs-2xl);
  font-weight: 600;
  letter-spacing: -0.025em;
  line-height: 1.2;
  white-space: nowrap;
}
.td-stat__value small {
  font-size: var(--fs-sm);
  color: var(--text-3);
  font-weight: 500;
  letter-spacing: 0;
}
.td-stat__value.is-high {
  color: var(--critical-ink);
}
.td-stat__value.is-medium {
  color: var(--warning-ink);
}
.td-stat__value--sm {
  display: flex;
  align-items: center;
  height: 30px;
  font-size: var(--fs-base);
}
.td-stat__sub {
  margin-top: 4px;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.td-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(300px, 1fr);
  gap: 16px;
  align-items: start;
}
.td-break {
  width: 100%;
  font-size: var(--fs-base);
}
.td-break th {
  text-align: left;
  font-size: var(--fs-xs);
  font-weight: 550;
  color: var(--text-3);
  padding: 0 8px 8px 0;
  border-bottom: 1px solid var(--border);
}
.td-break td {
  padding: 9px 8px 9px 0;
  border-bottom: 1px solid var(--hairline);
  vertical-align: middle;
}
.td-break tfoot td {
  border-bottom: 0;
  padding-top: 11px;
  font-weight: 600;
}
.td-break .r {
  text-align: right;
}
.strong {
  font-weight: 600;
}
.td-cps {
  display: grid;
}
.td-cps li {
  display: grid;
  grid-template-columns: 90px 1fr auto;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid var(--hairline);
}
.td-cps li:last-child {
  border-bottom: 0;
}
.td-cp__zone {
  font-weight: 550;
}
.td-cp__times {
  font-size: var(--fs-sm);
}
.td-charts {
  display: grid;
  gap: 16px;
}
.td-chart-title {
  font-size: var(--fs-sm);
  font-weight: 550;
  margin-bottom: 4px;
}
.td-ev {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: 260px;
}
.td-ev__icon {
  color: var(--text-3);
}
.td-ev__icon.tone-serious {
  color: var(--serious-ink);
}
.td-ev__icon.tone-critical {
  color: var(--critical-ink);
}
.td-val {
  font-size: 11.5px;
  color: var(--text-2);
}
.td-log {
  display: flex;
  flex-direction: column;
  max-height: 520px;
  overflow-y: auto;
}
.td-log li {
  position: relative;
  display: flex;
  gap: 10px;
  padding-bottom: 14px;
}
.td-log li:not(:last-child)::before {
  content: '';
  position: absolute;
  left: 11px;
  top: 24px;
  bottom: 2px;
  width: 1px;
  background: var(--border);
}
.td-log__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 23px;
  height: 23px;
  border-radius: 50%;
  background: var(--surface-3);
  color: var(--text-2);
  flex-shrink: 0;
}
.td-log__body {
  min-width: 0;
  font-size: var(--fs-sm);
  padding-top: 2px;
}
.td-log__meta {
  color: var(--text-3);
  font-size: var(--fs-xs);
}
@media (max-width: 1279px) {
  .td-stats {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .td-stat:nth-child(4) {
    border-left: 0;
  }
  .td-stat:nth-child(n + 4) {
    border-top: 1px solid var(--border);
  }
  .td-stat:nth-child(5):last-child {
    grid-column: span 2;
  }
}
@media (max-width: 1100px) {
  .td-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 639px) {
  .td-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .td-stat:nth-child(odd) {
    border-left: 0;
  }
  .td-stat:nth-child(4) {
    border-left: 1px solid var(--border);
  }
  .td-stat:nth-child(n + 3) {
    border-top: 1px solid var(--border);
  }
  .td-cps li {
    grid-template-columns: 1fr auto;
  }
  .td-cp__times {
    grid-column: 1 / -1;
    grid-row: 2;
  }
}
</style>
