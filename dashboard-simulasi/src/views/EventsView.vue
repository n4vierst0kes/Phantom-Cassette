<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Search, Download, Cpu, Hash, Shapes, X, CheckCheck, Siren, Bell, BellOff, ChartColumn, Table2, ShieldCheck, ArrowUp } from '@lucide/vue';
import UiPanel from '../components/ui/UiPanel.vue';
import UiInput from '../components/ui/UiInput.vue';
import UiMultiSelect from '../components/ui/UiMultiSelect.vue';
import UiSegmented from '../components/ui/UiSegmented.vue';
import UiTabs from '../components/ui/UiTabs.vue';
import UiButton from '../components/ui/UiButton.vue';
import UiIconButton from '../components/ui/UiIconButton.vue';
import UiSwitch from '../components/ui/UiSwitch.vue';
import UiTable from '../components/ui/UiTable.vue';
import UiPagination from '../components/ui/UiPagination.vue';
import UiEmpty from '../components/ui/UiEmpty.vue';
import UiBadge from '../components/ui/UiBadge.vue';
import UiRelTime from '../components/ui/UiRelTime.vue';
import ProbeLink from '../components/domain/ProbeLink.vue';
import CodeChip from '../components/domain/CodeChip.vue';
import ScoreMeter from '../components/domain/ScoreMeter.vue';
import StackedBarChart from '../components/charts/StackedBarChart.vue';
import { useFleet } from '../stores/fleet.js';
import { useUi } from '../stores/ui.js';
import { eventsView as st } from '../stores/viewState.js';
import { useNow } from '../composables/useNow.js';
import { EVENT_META, eventTone } from '../domain/uiMeta.js';
import { EVENT_TYPES, EVENT_TYPE_KEYS, REASON_CODES, ACTIVE_CODES, ZONE_INFO } from '../domain/constants.js';
import { describeEvent, eventValueText } from '../domain/payloads.js';
import { sortedCodes } from '../domain/rules.js';
import { toCsv, downloadText, stamp } from '../lib/csv.js';
import { vt } from '../lib/presentation.js';
import { fmtNum, fmtTime, fmtTimeShort, fmtDate, fmtDateTime, fmtWeekday, startOfDayWib, startOfHour } from '../lib/format.js';

const fleet = useFleet();
const ui = useUi();
const route = useRoute();
const router = useRouter();
const now = useNow();
const coarse = computed(() => Math.floor(now.value / 5000) * 5000);

// ------------------------------------------------------------- tab + URL
const tabFromQuery = () => (route.query.tab === 'alert' ? 'alerts' : route.query.tab === 'event' ? 'events' : null);
if (tabFromQuery()) st.tab = tabFromQuery();
watch(
  () => route.query.tab,
  () => tabFromQuery() && (st.tab = tabFromQuery()),
);
watch(
  () => st.tab,
  (tab) => {
    const want = tab === 'alerts' ? 'alert' : undefined;
    if (route.query.tab !== want) router.replace({ query: { ...route.query, tab: want } });
  },
  { immediate: true },
);

// ---------------------------------------------------------------- event
const RANGE = { '1h': 3600e3, '24h': 86400e3, '7d': 7 * 86400e3, '30d': 30 * 86400e3 };
const rangeOptions = [
  { value: '1h', label: '1 jam' },
  { value: '24h', label: '24 jam' },
  { value: '7d', label: '7 hari' },
  { value: '30d', label: '30 hari' },
];
const typeOptions = EVENT_TYPE_KEYS.map((k) => ({ value: k, label: EVENT_TYPES[k].label, icon: EVENT_META[k]?.icon, hint: EVENT_TYPES[k].source === 'server' ? 'server' : '' }));
const codeOptions = ACTIVE_CODES.map((c) => ({ value: c, label: `${c} · ${REASON_CODES[c].short}` }));
const probeOptions = computed(() => fleet.deviceList.map((d) => ({ value: d.id, label: d.name, hint: d.id })));

// Halaman > 1: daftar dibekukan supaya baris tidak bergeser saat event baru masuk.
const frozenAt = ref(null);
const mountedAt = Date.now();

const searchCache = new WeakMap();
function searchText(e) {
  let s = searchCache.get(e);
  if (!s) {
    s = `${describeEvent(e).title} ${EVENT_TYPES[e.type]?.label ?? ''} ${e.type} ${e.deviceId} ${fleet.devices[e.deviceId]?.name ?? ''} ${e.tripId ?? ''} ${e.code ?? ''} ${e.reason ?? ''} ${e.seq ?? ''}`.toLowerCase();
    searchCache.set(e, s);
  }
  return s;
}
const isScored = (e) => !!(e.code && e.counted && (e.weight ?? 0) > 0);

/** Event dalam rentang + filter (tanpa filter bucket), dipakai grafik volume. */
const inRange = computed(() => {
  const since = coarse.value - RANGE[st.range];
  const until = frozenAt.value ?? Infinity;
  const q = st.q.trim().toLowerCase();
  const types = st.types.length ? new Set(st.types) : null;
  const codes = st.codes.length ? new Set(st.codes) : null;
  const probes = st.probes.length ? new Set(st.probes) : null;
  const out = [];
  const list = fleet.events;
  for (let i = list.length - 1; i >= 0; i--) {
    const e = list[i];
    if (e.at < since) break; // events tersimpan berurutan waktu
    if (e.at > until) continue;
    if (types && !types.has(e.type)) continue;
    if (codes && !codes.has(e.code)) continue;
    if (probes && !probes.has(e.deviceId)) continue;
    if (st.scoredOnly && !isScored(e)) continue;
    if (q && !searchText(e).includes(q)) continue;
    out.push(e);
  }
  return out;
});
const newSinceFreeze = computed(() => {
  if (frozenAt.value == null) return 0;
  let n = 0;
  const list = fleet.events;
  for (let i = list.length - 1; i >= 0 && list[i].at > frozenAt.value; i--) n++;
  return n;
});

// Grafik volume
const buckets = computed(() => {
  const out = [];
  const end = coarse.value;
  if (st.range === '1h') {
    const step = 5 * 60e3;
    const last = Math.floor(end / step) * step;
    for (let i = 11; i >= 0; i--) {
      const s = last - i * step;
      out.push({ key: String(s), start: s, end: s + step, label: fmtTimeShort(s), title: `${fmtTimeShort(s)}–${fmtTimeShort(s + step)}` });
    }
  } else if (st.range === '24h') {
    const last = startOfHour(end);
    for (let i = 23; i >= 0; i--) {
      const s = last - i * 3600e3;
      out.push({ key: String(s), start: s, end: s + 3600e3, label: fmtTimeShort(s).slice(0, 2), title: `${fmtDate(s)}, ${fmtTimeShort(s)}–${fmtTimeShort(s + 3600e3)}` });
    }
  } else {
    const days = st.range === '7d' ? 7 : 30;
    const today = startOfDayWib(end);
    for (let i = days - 1; i >= 0; i--) {
      const s = today - i * 86400e3;
      out.push({ key: String(s), start: s, end: s + 86400e3, label: days === 7 ? fmtWeekday(s) : fmtDate(s).split(' ')[0], title: `${fmtWeekday(s)}, ${fmtDate(s)}` });
    }
  }
  return out;
});
const volume = computed(() => {
  const B = buckets.value.map((b) => ({ ...b, values: { scored: 0, other: 0 } }));
  if (!B.length) return B;
  for (const e of inRange.value) {
    let i = B.length - 1;
    while (i >= 0 && e.at < B[i].start) i--;
    if (i < 0) continue;
    B[i].values[isScored(e) ? 'scored' : 'other']++;
  }
  return B;
});
const volSegments = [
  { key: 'scored', label: 'Menambah skor', color: 'var(--series-1)' },
  { key: 'other', label: 'Tidak menambah skor', color: 'var(--chart-muted)' },
];
const bucketNoun = computed(() => ({ '1h': 'per 5 menit', '24h': 'per jam', '7d': 'per hari', '30d': 'per hari' })[st.range]);
const scoredCount = computed(() => inRange.value.reduce((n, e) => n + (isScored(e) ? 1 : 0), 0));
const showVolTable = ref(false);
function onBarClick(b) {
  if (st.bucket && st.bucket.start === b.start) st.bucket = null;
  else st.bucket = { start: b.start, end: b.end, title: b.title };
}
watch(
  () => st.range,
  () => (st.bucket = null),
);

const evRows = computed(() => {
  let list = inRange.value;
  const b = st.bucket;
  if (b) list = list.filter((e) => e.at >= b.start && e.at < b.end);
  const { key, dir } = st.sort;
  if (key === 'at' && dir === 'desc') return list;
  const val = (e) => (key === 'weight' ? (e.counted ? e.weight ?? 0 : 0) * 1e13 + e.at : key === 'probe' ? e.deviceId : e.at);
  return [...list].sort((a, c) => {
    const x = val(a);
    const y = val(c);
    const r = typeof x === 'string' ? x.localeCompare(y, 'id', { numeric: true }) || a.at - c.at : x - y;
    return dir === 'asc' ? r : -r;
  });
});
const evPaged = computed(() => evRows.value.slice((st.page - 1) * st.pageSize, st.page * st.pageSize));
watch(
  () => [st.q, st.types, st.codes, st.probes, st.range, st.scoredOnly, st.sort, st.bucket],
  () => (st.page = 1),
  { deep: true },
);
watch(
  () => st.page,
  (p) => {
    if (p > 1 && frozenAt.value == null) frozenAt.value = Date.now();
    if (p === 1) frozenAt.value = null;
  },
  { immediate: true },
);
watch(
  () => evRows.value.length,
  (n) => {
    const max = Math.max(1, Math.ceil(n / st.pageSize));
    if (st.page > max) st.page = max;
  },
);
function showLatest() {
  st.page = 1;
  frozenAt.value = null;
}

const evColumns = [
  { key: 'at', label: 'Waktu', sortable: true },
  { key: 'probe', label: 'Probe', sortable: true, defaultDir: 'asc', hide: 'mobile' },
  { key: 'type', label: 'Kejadian' },
  { key: 'value', label: 'Nilai', hide: 'wide' },
  { key: 'zone', label: 'Zona', hide: 'mobile' },
  { key: 'code', label: 'Kode' },
  { key: 'weight', label: 'Bobot', align: 'right', sortable: true, hide: 'mobile' },
  { key: 'trip', label: 'Trip', hide: 'xl' },
  { key: 'source', label: 'Sumber', hide: 'xl' },
];
const today = computed(() => startOfDayWib(coarse.value));
const rowClass = (e) => (e.at > mountedAt && now.value - e.at < 2500 ? 'is-new' : '');
const evFiltered = computed(() => !!(st.q || st.types.length || st.codes.length || st.probes.length || st.scoredOnly || st.bucket));
function clearEventFilters() {
  st.q = '';
  st.types = [];
  st.codes = [];
  st.probes = [];
  st.scoredOnly = false;
  st.bucket = null;
}

// ---------------------------------------------------------------- alert
const alertStatusOptions = computed(() => [
  { value: 'open', label: `Terbuka${fleet.openAlerts.length ? ` · ${fleet.openAlerts.length}` : ''}` },
  { value: 'acked', label: 'Ditangani' },
  { value: 'all', label: 'Semua' },
]);
const alertRows = computed(() => {
  const q = st.alertQ.trim().toLowerCase();
  let list = fleet.alerts.filter((a) => {
    if (st.alertStatus !== 'all' && a.status !== st.alertStatus) return false;
    if (q && !`${a.id} ${a.tripId} ${a.deviceId} ${fleet.devices[a.deviceId]?.name ?? ''} ${a.codes.join(' ')} ${a.ackBy ?? ''} ${a.note}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const { key, dir } = st.alertSort;
  const val = (a) => (key === 'score' ? scoreOf(a) * 1e13 + a.createdAt : a.createdAt);
  list = [...list].sort((a, b) => (dir === 'asc' ? val(a) - val(b) : val(b) - val(a)));
  return list;
});
const alertPaged = computed(() => alertRows.value.slice((st.alertPage - 1) * 25, st.alertPage * 25));
watch(
  () => [st.alertStatus, st.alertQ, st.alertSort],
  () => (st.alertPage = 1),
  { deep: true },
);
const tripOf = (a) => fleet.tripById(a.tripId);
const scoreOf = (a) => tripOf(a)?.score ?? a.score;
const tierOf = (a) => tripOf(a)?.tier ?? 'high';
const codesOf = (a) => {
  const t = tripOf(a);
  return t ? sortedCodes(t.codes) : a.codes;
};

const selected = ref([]);
const selectable = computed(() => st.alertStatus !== 'acked');
const selectedOpen = computed(() => selected.value.filter((id) => fleet.alertById(id)?.status === 'open'));
watch(
  () => [fleet.openAlerts.length, st.alertStatus, st.alertQ],
  () => {
    const visible = new Set(alertRows.value.filter((a) => a.status === 'open').map((a) => a.id));
    selected.value = selected.value.filter((id) => visible.has(id));
  },
);

const alertColumns = [
  { key: 'id', label: 'Alert' },
  { key: 'probe', label: 'Probe', hide: 'mobile' },
  { key: 'trip', label: 'Trip', hide: 'wide' },
  { key: 'score', label: 'Skor trip', sortable: true, hide: 'mobile' },
  { key: 'codes', label: 'Kode', hide: 'wide' },
  { key: 'createdAt', label: 'Dibuat', sortable: true, hide: 'mobile' },
  { key: 'status', label: 'Status' },
  { key: 'ack', label: 'Tindak lanjut', hide: 'wide' },
  { key: 'actions', label: '', align: 'right', hide: 'mobile' },
];
const alertFiltered = computed(() => !!st.alertQ);

// ---------------------------------------------------------------- tab
const tabOptions = computed(() => [
  { value: 'events', label: 'Semua kejadian', count: fmtNum(inRange.value.length) },
  { value: 'alerts', label: 'Alert', count: fmtNum(fleet.openAlerts.length), tone: fleet.openAlerts.length ? 'critical' : null },
]);

function exportCsv() {
  if (st.tab === 'events') {
    const cols = [
      { label: 'Waktu (ISO)', value: (e) => new Date(e.at).toISOString() },
      { label: 'Probe', value: (e) => e.deviceId },
      { label: 'Seq', value: (e) => e.seq ?? '' },
      { label: 'Tipe', value: (e) => e.type },
      { label: 'Kejadian', value: (e) => describeEvent(e).title },
      { label: 'Nilai', value: (e) => eventValueText(e) },
      { label: 'Zona', value: (e) => e.zone ?? '' },
      { label: 'Jendela beku', value: (e) => (e.freeze ? 'ya' : 'tidak') },
      { label: 'Kode', value: (e) => e.code ?? '' },
      { label: 'Dihitung', value: (e) => (e.code ? (e.counted ? 'ya' : 'tidak') : '') },
      { label: 'Bobot', value: (e) => (e.counted ? e.weight ?? 0 : 0) },
      { label: 'Alasan', value: (e) => e.reason ?? '' },
      { label: 'Trip', value: (e) => e.tripId ?? '' },
      { label: 'Sumber', value: (e) => e.source },
    ];
    downloadText(`kejadian-${stamp()}.csv`, toCsv(evRows.value, cols));
    ui.toast({ tone: 'good', title: `${fmtNum(evRows.value.length)} kejadian diekspor ke CSV` });
  } else {
    const cols = [
      { label: 'ID alert', value: (a) => a.id },
      { label: 'Probe', value: (a) => a.deviceId },
      { label: 'Trip', value: (a) => a.tripId },
      { label: 'Dibuat (ISO)', value: (a) => new Date(a.createdAt).toISOString() },
      { label: 'Skor saat alert', value: (a) => a.score },
      { label: 'Skor trip sekarang', value: (a) => scoreOf(a) },
      { label: 'Kode', value: (a) => codesOf(a).join(' ') },
      { label: 'Status', value: (a) => (a.status === 'open' ? 'terbuka' : 'ditangani') },
      { label: 'Ditangani oleh', value: (a) => vt(a.ackBy) ?? '' },
      { label: 'Waktu ditangani (ISO)', value: (a) => (a.ackAt ? new Date(a.ackAt).toISOString() : '') },
      { label: 'Catatan', value: (a) => a.note ?? '' },
    ];
    downloadText(`alert-${stamp()}.csv`, toCsv(alertRows.value, cols));
    ui.toast({ tone: 'good', title: `${fmtNum(alertRows.value.length)} alert diekspor ke CSV` });
  }
}
const exportCount = computed(() => (st.tab === 'events' ? evRows.value.length : alertRows.value.length));

onMounted(() => {
  if (st.page > 1 && frozenAt.value == null) frozenAt.value = Date.now();
});
</script>

<template>
  <div class="page">
    <header class="page-header">
      <div>
        <h1 class="page-title">Kejadian &amp; alert</h1>
        <p class="page-subtitle">Event dari probe dan server beserta reason code. Alert tier Tinggi wajib di-acknowledge.</p>
      </div>
      <div class="page-actions">
        <UiButton :icon="Download" :disabled="!exportCount" @click="exportCsv">Ekspor CSV</UiButton>
      </div>
    </header>

    <UiTabs v-model="st.tab" :options="tabOptions" label="Jenis daftar" class="ev-tabs" />

    <!-- ============================== Semua kejadian ============================== -->
    <template v-if="st.tab === 'events'">
      <div class="filter-row">
        <UiInput v-model="st.q" :icon="Search" placeholder="Cari kejadian, probe, trip, kode" clearable label="Cari kejadian" class="filter-search" />
        <UiMultiSelect v-model="st.types" :options="typeOptions" label="Tipe" :icon="Shapes" />
        <UiMultiSelect v-model="st.codes" :options="codeOptions" label="Kode" :icon="Hash" />
        <UiMultiSelect v-model="st.probes" :options="probeOptions" label="Probe" :icon="Cpu" />
        <UiSwitch v-model="st.scoredOnly" label="Hanya yang menambah skor" size="sm" class="ev-scored" />
        <button v-if="evFiltered" type="button" class="link-btn" @click="clearEventFilters">Reset filter</button>
        <span class="grow" />
        <UiSegmented v-model="st.range" :options="rangeOptions" size="sm" label="Rentang waktu" />
      </div>

      <UiPanel flush>
        <div class="ev-vol">
          <div class="ev-vol__head">
            <p class="ev-vol__stat">
              <strong>{{ fmtNum(inRange.length) }}</strong> kejadian
              <span class="faint">· {{ fmtNum(scoredCount) }} menambah skor · {{ bucketNoun }}</span>
            </p>
            <div class="ev-vol__actions">
              <span v-if="st.bucket" class="ev-chip">
                {{ st.bucket.title }}
                <button type="button" class="ev-chip__x" aria-label="Hapus filter rentang grafik" @click="st.bucket = null"><X :size="12" :stroke-width="2.2" /></button>
              </span>
              <span v-else class="ev-vol__hint hide-mobile">Klik batang untuk menyaring tabel</span>
              <UiIconButton :icon="showVolTable ? ChartColumn : Table2" :label="showVolTable ? 'Tampilkan grafik' : 'Tampilkan tabel'" :active="showVolTable" size="sm" @click="showVolTable = !showVolTable" />
            </div>
          </div>
          <StackedBarChart
            :data="volume"
            :segments="volSegments"
            :height="112"
            noun="kejadian"
            :table="showVolTable"
            :active-key="st.bucket ? String(st.bucket.start) : null"
            :bucket-label="st.range === '1h' || st.range === '24h' ? 'Waktu' : 'Tanggal'"
            :label="`Jumlah kejadian ${bucketNoun}`"
            @bar-click="onBarClick"
          />
        </div>

        <div v-if="frozenAt" class="ev-frozen" role="status">
          <span>Daftar dijeda di halaman ini supaya baris tidak bergeser.</span>
          <button type="button" class="link-btn" @click="showLatest">
            <ArrowUp :size="13" :stroke-width="2.2" />
            {{ newSinceFreeze ? `${fmtNum(newSinceFreeze)} kejadian baru · ke terbaru` : 'Ke halaman terbaru' }}
          </button>
        </div>

        <UiTable v-model:sort="st.sort" :columns="evColumns" :rows="evPaged" clickable :row-class="rowClass" label="Daftar kejadian" @row-click="(e) => (ui.eventDrawer = e.id)">
          <template #cell-at="{ row }">
            <span class="ev-time num">
              {{ fmtTime(row.at) }}
              <span v-if="row.at < today" class="faint">{{ fmtDate(row.at) }}</span>
            </span>
          </template>
          <template #cell-probe="{ row }"><ProbeLink :id="row.deviceId" /></template>
          <template #cell-type="{ row }">
            <span class="ev-type">
              <component :is="EVENT_META[row.type]?.icon" :size="15" :stroke-width="1.9" class="ev-type__icon" :class="`tone-${eventTone(row)}`" aria-hidden="true" />
              <span class="ev-type__text">
                <span class="truncate">{{ describeEvent(row).title }}</span>
                <span class="ev-type__probe">{{ fleet.devices[row.deviceId]?.name ?? row.deviceId }}</span>
              </span>
            </span>
          </template>
          <template #cell-value="{ row }"><span class="mono ev-val">{{ eventValueText(row) }}</span></template>
          <template #cell-zone="{ row }">
            <span class="ev-zone">{{ row.zone ? ZONE_INFO[row.zone]?.label : '–' }}<span v-if="row.freeze" class="faint"> · beku</span></span>
          </template>
          <template #cell-code="{ row }">
            <CodeChip v-if="row.code" :code="row.code" :counted="row.counted" />
            <span v-else class="faint">–</span>
          </template>
          <template #cell-weight="{ row }">
            <span :class="row.counted && row.weight ? 'strong' : 'faint'">{{ row.counted && row.weight ? `+${row.weight}` : '0' }}</span>
          </template>
          <template #cell-trip="{ row }">
            <RouterLink v-if="row.tripId" :to="`/trip/${row.tripId}`" class="mono ev-trip">{{ row.tripId }}</RouterLink>
            <span v-else class="faint">–</span>
          </template>
          <template #cell-source="{ row }">
            <span class="ev-src">{{ row.source === 'server' ? 'Server' : `Probe · seq ${row.seq}` }}</span>
          </template>
          <template #empty>
            <UiEmpty :icon="BellOff" title="Tidak ada kejadian yang cocok" :description="evFiltered ? 'Ubah atau reset filter untuk melihat kejadian lain.' : 'Belum ada kejadian pada rentang ini.'">
              <UiButton v-if="evFiltered" size="sm" @click="clearEventFilters">Reset filter</UiButton>
              <UiButton v-else-if="st.range !== '30d'" size="sm" @click="st.range = '30d'">Tampilkan 30 hari</UiButton>
            </UiEmpty>
          </template>
        </UiTable>
        <UiPagination v-if="evRows.length > 25" v-model:page="st.page" v-model:page-size="st.pageSize" :total="evRows.length" noun="kejadian" />
      </UiPanel>
    </template>

    <!-- ================================== Alert ================================== -->
    <template v-else>
      <div class="filter-row">
        <UiSegmented v-model="st.alertStatus" :options="alertStatusOptions" size="sm" label="Status alert" />
        <UiInput v-model="st.alertQ" :icon="Search" placeholder="Cari alert, probe, trip, catatan" clearable label="Cari alert" class="filter-search" />
        <span class="grow" />
        <template v-if="selectedOpen.length">
          <span class="ev-selected">{{ selectedOpen.length }} dipilih</span>
          <button type="button" class="link-btn" @click="selected = []">Batal pilih</button>
          <UiButton variant="danger" size="sm" :icon="CheckCheck" @click="ui.openAck(selectedOpen)">Acknowledge {{ selectedOpen.length }}</UiButton>
        </template>
      </div>

      <UiPanel flush>
        <UiTable
          v-model:sort="st.alertSort"
          v-model:selected="selected"
          :columns="alertColumns"
          :rows="alertPaged"
          :selectable="selectable"
          clickable
          :row-class="(a) => (a.status === 'open' ? 'is-open' : '')"
          label="Daftar alert"
          @row-click="(a) => router.push(`/trip/${a.tripId}`)"
        >
          <template #cell-id="{ row }">
            <span class="ev-alert">
              <span class="mono ev-alert-id">{{ row.id }}</span>
              <span class="ev-alert__meta">{{ fleet.devices[row.deviceId]?.name ?? row.deviceId }} · skor {{ scoreOf(row) }} · <UiRelTime :t="row.createdAt" /></span>
            </span>
          </template>
          <template #cell-probe="{ row }"><ProbeLink :id="row.deviceId" /></template>
          <template #cell-trip="{ row }"><RouterLink :to="`/trip/${row.tripId}`" class="mono ev-trip">{{ row.tripId }}</RouterLink></template>
          <template #cell-score="{ row }"><ScoreMeter :score="scoreOf(row)" :tier="tierOf(row)" /></template>
          <template #cell-codes="{ row }">
            <span class="ev-codes"><CodeChip v-for="c in codesOf(row)" :key="c" :code="c" /></span>
          </template>
          <template #cell-createdAt="{ row }">
            <span class="ev-created">
              <span class="num">{{ fmtDateTime(row.createdAt) }}</span>
              <UiRelTime :t="row.createdAt" class="faint" />
            </span>
          </template>
          <template #cell-status="{ row }">
            <UiBadge v-if="row.status === 'open'" tone="critical" :icon="Siren">Terbuka</UiBadge>
            <UiBadge v-else tone="good" :icon="CheckCheck">Ditangani</UiBadge>
          </template>
          <template #cell-ack="{ row }">
            <span v-if="row.status === 'acked'" class="ev-ack">
              <span>{{ vt(row.ackBy) }} <span class="faint num">· {{ fmtDateTime(row.ackAt) }}</span></span>
              <span v-if="row.note" class="faint truncate ev-ack__note">{{ row.note }}</span>
            </span>
            <span v-else class="faint">Menunggu peninjauan</span>
          </template>
          <template #cell-actions="{ row }">
            <UiButton v-if="row.status === 'open'" size="sm" variant="danger" @click="ui.openAck(row.id)">Acknowledge</UiButton>
          </template>
          <template #empty>
            <UiEmpty v-if="st.alertStatus === 'open' && !alertFiltered" :icon="ShieldCheck" title="Tidak ada alert terbuka" description="Semua alert tier Tinggi sudah ditinjau. Alert baru muncul di sini dan di lonceng notifikasi.">
              <UiButton size="sm" @click="st.alertStatus = 'all'">Lihat riwayat alert</UiButton>
            </UiEmpty>
            <UiEmpty v-else :icon="Bell" title="Tidak ada alert yang cocok" description="Ubah kata kunci atau status.">
              <UiButton v-if="alertFiltered" size="sm" @click="st.alertQ = ''">Hapus pencarian</UiButton>
            </UiEmpty>
          </template>
        </UiTable>
        <UiPagination v-if="alertRows.length > 25" v-model:page="st.alertPage" :page-size="25" :sizes="[25]" :total="alertRows.length" noun="alert" />
      </UiPanel>
    </template>
  </div>
</template>

<style scoped>
.ev-tabs {
  margin-bottom: 14px;
}
.filter-search {
  width: 280px;
}
.ev-scored {
  padding: 0 4px;
}
.ev-vol {
  padding: 14px var(--pad-card) 12px;
  border-bottom: 1px solid var(--border);
}
.ev-vol__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
  min-height: 28px;
}
.ev-vol__stat {
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.ev-vol__stat strong {
  color: var(--text);
  font-size: var(--fs-md);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.ev-vol__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.ev-vol__hint {
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.ev-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 4px 0 9px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent-text);
  font-size: var(--fs-xs);
  font-weight: 550;
  white-space: nowrap;
}
.ev-chip__x {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  color: inherit;
}
.ev-chip__x:hover {
  background: var(--accent-soft-2);
}
.ev-frozen {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 8px var(--pad-card);
  background: var(--surface-2);
  border-bottom: 1px solid var(--border);
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.ev-frozen .link-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.ev-time {
  display: inline-flex;
  flex-direction: column;
  line-height: 1.25;
  white-space: nowrap;
}
.ev-time .faint {
  font-size: var(--fs-xs);
}
.ev-type {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: 260px;
}
.ev-type__icon {
  flex-shrink: 0;
  color: var(--text-3);
}
.ev-type__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.3;
}
.ev-type__probe {
  display: none;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.ev-type__icon.tone-serious {
  color: var(--serious-ink);
}
.ev-type__icon.tone-critical {
  color: var(--critical-ink);
}
.ev-val {
  font-size: 11.5px;
  color: var(--text-2);
  white-space: nowrap;
}
.ev-zone {
  white-space: nowrap;
}
.strong {
  font-weight: 600;
}
.ev-trip {
  font-size: 12px;
  color: var(--text-2);
  white-space: nowrap;
}
.ev-trip:hover {
  color: var(--accent-text);
}
.ev-src {
  font-size: var(--fs-sm);
  color: var(--text-2);
  white-space: nowrap;
}
.ev-selected {
  font-size: var(--fs-sm);
  font-weight: 550;
}
.ev-alert {
  display: inline-flex;
  flex-direction: column;
  line-height: 1.35;
}
.ev-alert-id {
  font-size: 12.5px;
  font-weight: 550;
  white-space: nowrap;
}
.ev-alert__meta {
  display: none;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.ev-codes {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 3px;
  max-width: 200px;
}
.ev-created {
  display: inline-flex;
  flex-direction: column;
  line-height: 1.3;
  white-space: nowrap;
}
.ev-created .faint {
  font-size: var(--fs-xs);
}
.ev-ack {
  display: inline-flex;
  flex-direction: column;
  line-height: 1.3;
  max-width: 260px;
  font-size: var(--fs-sm);
}
.ev-ack__note {
  font-size: var(--fs-xs);
}
:deep(tr.is-open td:first-child) {
  box-shadow: inset 2px 0 0 var(--critical);
}
@media (max-width: 1023px) {
  .ev-vol__hint {
    display: none;
  }
}
@media (max-width: 639px) {
  .filter-search {
    width: 100%;
  }
  .ev-vol__head {
    align-items: flex-start;
  }
  .ev-type {
    max-width: 200px;
  }
  .ev-type__probe,
  .ev-alert__meta {
    display: block;
  }
}
</style>
