<script setup>
import { computed, watch } from 'vue';
import { useRouter } from 'vue-router';
import { Search, Plus, Download, Cpu, Shield, Hash, Route as RouteIcon } from '@lucide/vue';
import UiPanel from '../components/ui/UiPanel.vue';
import UiInput from '../components/ui/UiInput.vue';
import UiMultiSelect from '../components/ui/UiMultiSelect.vue';
import UiSegmented from '../components/ui/UiSegmented.vue';
import UiTabs from '../components/ui/UiTabs.vue';
import UiButton from '../components/ui/UiButton.vue';
import UiTable from '../components/ui/UiTable.vue';
import UiPagination from '../components/ui/UiPagination.vue';
import UiEmpty from '../components/ui/UiEmpty.vue';
import UiBadge from '../components/ui/UiBadge.vue';
import TierBadge from '../components/domain/TierBadge.vue';
import ScoreMeter from '../components/domain/ScoreMeter.vue';
import ZoneStepper from '../components/domain/ZoneStepper.vue';
import ProbeLink from '../components/domain/ProbeLink.vue';
import CodeChip from '../components/domain/CodeChip.vue';
import { useFleet } from '../stores/fleet.js';
import { useUi } from '../stores/ui.js';
import { tripsView as st } from '../stores/viewState.js';
import { useNow } from '../composables/useNow.js';
import { TIER_META } from '../domain/uiMeta.js';
import { REASON_CODES, ACTIVE_CODES, ZONE_INFO } from '../domain/constants.js';
import { sortedCodes } from '../domain/rules.js';
import { toCsv, downloadText, stamp } from '../lib/csv.js';
import { fmtNum, fmtDateTime, fmtDuration } from '../lib/format.js';
import { vt } from '../lib/presentation.js';

const fleet = useFleet();
const ui = useUi();
const router = useRouter();
const now = useNow();
const coarse = computed(() => Math.floor(now.value / 15000) * 15000);

const RANGE = { '24h': 86400e3, '7d': 7 * 86400e3, '30d': 30 * 86400e3, all: Infinity };
const rangeOptions = [
  { value: '24h', label: '24 jam' },
  { value: '7d', label: '7 hari' },
  { value: '30d', label: '30 hari' },
  { value: 'all', label: 'Semua' },
];
const tierOptions = Object.entries(TIER_META).map(([k, v]) => ({ value: k, label: v.label, icon: v.icon }));
const probeOptions = computed(() => fleet.deviceList.map((d) => ({ value: d.id, label: d.name, hint: d.id })));
const codeOptions = ACTIVE_CODES.map((c) => ({ value: c, label: `${c} · ${REASON_CODES[c].short}` }));

const base = computed(() => {
  const since = coarse.value - RANGE[st.range];
  const q = st.q.trim().toLowerCase();
  return fleet.trips.filter((t) => {
    if (t.status === 'closed' && t.startedAt < since) return false;
    if (st.tiers.length && !st.tiers.includes(t.tier)) return false;
    if (st.probes.length && !st.probes.includes(t.deviceId)) return false;
    if (st.codes.length && !st.codes.some((c) => t.codes[c])) return false;
    if (q && !`${t.id} ${t.deviceId} ${fleet.devices[t.deviceId]?.name ?? ''} ${t.from} ${t.to} ${t.operator}`.toLowerCase().includes(q)) return false;
    return true;
  });
});
const counts = computed(() => ({
  active: base.value.filter((t) => t.status === 'active').length,
  closed: base.value.filter((t) => t.status === 'closed').length,
}));
const tabOptions = computed(() => [
  { value: 'all', label: 'Semua', count: fmtNum(base.value.length) },
  { value: 'active', label: 'Berjalan', count: fmtNum(counts.value.active), tone: counts.value.active ? 'accent' : null },
  { value: 'closed', label: 'Selesai', count: fmtNum(counts.value.closed) },
]);
const durationOf = (t) => (t.closedAt ?? coarse.value) - t.startedAt;
const rows = computed(() => {
  let list = base.value;
  if (st.tab !== 'all') list = list.filter((t) => t.status === st.tab);
  const { key, dir } = st.sort;
  const val = (t) => (key === 'score' ? t.score * 1e13 + t.startedAt : key === 'duration' ? durationOf(t) : key === 'probe' ? t.deviceId : t.startedAt);
  return [...list].sort((a, b) => {
    const x = val(a);
    const y = val(b);
    const c = typeof x === 'string' ? x.localeCompare(y, 'id', { numeric: true }) : x - y;
    return dir === 'asc' ? c : -c;
  });
});
const paged = computed(() => rows.value.slice((st.page - 1) * st.pageSize, st.page * st.pageSize));
watch(
  () => [st.tab, st.q, st.tiers, st.probes, st.codes, st.range, st.sort],
  () => (st.page = 1),
  { deep: true },
);
watch(
  () => rows.value.length,
  (n) => {
    const max = Math.max(1, Math.ceil(n / st.pageSize));
    if (st.page > max) st.page = max;
  },
);

const columns = [
  { key: 'id', label: 'Trip' },
  { key: 'probe', label: 'Probe', sortable: true, defaultDir: 'asc', hide: 'mobile' },
  { key: 'route', label: 'Rute', hide: 'wide' },
  { key: 'state', label: 'Zona / status', hide: 'mobile' },
  { key: 'score', label: 'Skor', sortable: true },
  { key: 'codes', label: 'Kode', hide: 'mobile' },
  { key: 'startedAt', label: 'Mulai', sortable: true, hide: 'mobile' },
  { key: 'duration', label: 'Durasi', sortable: true, align: 'right', hide: 'xl' },
  { key: 'operator', label: 'Operator', hide: 'xl' },
];
const filtered = computed(() => st.q || st.tiers.length || st.probes.length || st.codes.length);
function clearFilters() {
  st.q = '';
  st.tiers = [];
  st.probes = [];
  st.codes = [];
}
function exportCsv() {
  const cols = [
    { label: 'ID trip', value: (t) => t.id },
    { label: 'Probe', value: (t) => t.deviceId },
    { label: 'Dari', value: (t) => vt(t.from) },
    { label: 'Ke', value: (t) => vt(t.to) },
    { label: 'Operator', value: (t) => vt(t.operator) },
    { label: 'Status', value: (t) => (t.status === 'active' ? 'berjalan' : 'selesai') },
    { label: 'Zona', value: (t) => t.zone },
    { label: 'Mulai (ISO)', value: (t) => new Date(t.startedAt).toISOString() },
    { label: 'Selesai (ISO)', value: (t) => (t.closedAt ? new Date(t.closedAt).toISOString() : '') },
    { label: 'Durasi (menit)', value: (t) => Math.round(durationOf(t) / 60e3) },
    { label: 'Skor', value: (t) => t.score },
    { label: 'Tier', value: (t) => TIER_META[t.tier].label },
    { label: 'Kode', value: (t) => sortedCodes(t.codes).join(' ') },
    { label: 'Baseline (g)', value: (t) => t.baseline ?? '' },
    { label: 'Alert', value: (t) => t.alertId ?? '' },
  ];
  downloadText(`trip-${stamp()}.csv`, toCsv(rows.value, cols));
  ui.toast({ tone: 'good', title: `${fmtNum(rows.value.length)} trip diekspor ke CSV` });
}
</script>

<template>
  <div class="page">
    <header class="page-header">
      <div>
        <h1 class="page-title">Trip</h1>
        <p class="page-subtitle">Satu trip = satu perjalanan kaset dari Vault sampai ATM. Skor dihitung dari reason code selama trip.</p>
      </div>
      <div class="page-actions">
        <UiButton :icon="Download" :disabled="!rows.length" @click="exportCsv">Ekspor CSV</UiButton>
        <UiButton variant="primary" :icon="Plus" @click="ui.openNewTrip()">Trip baru</UiButton>
      </div>
    </header>

    <UiTabs v-model="st.tab" :options="tabOptions" label="Status trip" class="tr-tabs" />

    <div class="filter-row">
      <UiInput v-model="st.q" :icon="Search" placeholder="Cari ID trip, probe, rute, operator" clearable label="Cari trip" class="filter-search" />
      <UiMultiSelect v-model="st.tiers" :options="tierOptions" label="Tier" :icon="Shield" />
      <UiMultiSelect v-model="st.probes" :options="probeOptions" label="Probe" :icon="Cpu" />
      <UiMultiSelect v-model="st.codes" :options="codeOptions" label="Kode" :icon="Hash" />
      <button v-if="filtered" type="button" class="link-btn" @click="clearFilters">Reset filter</button>
      <span class="grow" />
      <UiSegmented v-model="st.range" :options="rangeOptions" size="sm" label="Rentang waktu mulai trip" />
    </div>

    <UiPanel flush>
      <UiTable v-model:sort="st.sort" :columns="columns" :rows="paged" clickable label="Daftar trip" :min-width="0" @row-click="(t) => router.push(`/trip/${t.id}`)">
        <template #cell-id="{ row }">
          <span class="tr-idcell">
            <span class="tr-id">
              <RouterLink :to="`/trip/${row.id}`" class="mono tr-id__link">{{ row.id }}</RouterLink>
              <UiBadge v-if="row.alertId && fleet.alertById(row.alertId)?.status === 'open'" tone="critical" size="sm" solid>Alert</UiBadge>
            </span>
            <span class="tr-meta">{{ fleet.devices[row.deviceId]?.name ?? row.deviceId }} · {{ row.status === 'active' ? ZONE_INFO[row.zone]?.label : 'Selesai' }}</span>
          </span>
        </template>
        <template #cell-probe="{ row }"><ProbeLink :id="row.deviceId" /></template>
        <template #cell-route="{ row }">
          <span class="tr-route"><span class="truncate">{{ vt(row.from) }}</span><span class="faint">→ {{ vt(row.to) }}</span></span>
        </template>
        <template #cell-state="{ row }">
          <ZoneStepper v-if="row.status === 'active'" :trip="row" compact />
          <span v-else class="tr-closed">Selesai</span>
        </template>
        <template #cell-score="{ row }">
          <span class="tr-score"><ScoreMeter :score="row.score" :tier="row.tier" /><TierBadge :tier="row.tier" size="sm" class="tr-tier" /></span>
        </template>
        <template #cell-codes="{ row }">
          <span class="tr-codes">
            <CodeChip v-for="c in sortedCodes(row.codes)" :key="c" :code="c" :count="row.codes[c]" />
            <span v-if="!sortedCodes(row.codes).length" class="faint">–</span>
          </span>
        </template>
        <template #cell-startedAt="{ row }"><span class="num">{{ fmtDateTime(row.startedAt) }}</span></template>
        <template #cell-duration="{ row }"><span class="num faint">{{ fmtDuration(durationOf(row), { short: true }) }}</span></template>
        <template #cell-operator="{ row }"><span class="truncate tr-op">{{ vt(row.operator) }}</span></template>
        <template #empty>
          <UiEmpty :icon="RouteIcon" title="Tidak ada trip yang cocok" :description="st.tab === 'active' ? 'Tidak ada trip berjalan dengan filter ini.' : 'Ubah filter atau perluas rentang waktu.'">
            <UiButton v-if="filtered" size="sm" @click="clearFilters">Reset filter</UiButton>
            <UiButton v-else-if="st.range !== 'all'" size="sm" @click="st.range = 'all'">Tampilkan semua waktu</UiButton>
          </UiEmpty>
        </template>
      </UiTable>
      <UiPagination v-if="rows.length > 25" v-model:page="st.page" v-model:page-size="st.pageSize" :total="rows.length" noun="trip" />
    </UiPanel>
  </div>
</template>

<style scoped>
.tr-tabs {
  margin-bottom: 14px;
}
.filter-search {
  width: 300px;
}
.tr-id {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  white-space: nowrap;
}
.tr-idcell {
  display: inline-flex;
  flex-direction: column;
  line-height: 1.35;
}
.tr-meta {
  display: none;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.tr-id__link {
  color: var(--text);
  font-weight: 550;
  font-size: 12.5px;
}
.tr-route {
  display: flex;
  flex-direction: column;
  max-width: 230px;
  font-size: var(--fs-sm);
  line-height: 1.3;
}
.tr-closed {
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.tr-score {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}
.tr-codes {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 3px;
  max-width: 180px;
}
.tr-op {
  display: inline-block;
  max-width: 140px;
  color: var(--text-2);
  font-size: var(--fs-sm);
}
@media (max-width: 1279px) {
  .tr-tier {
    display: none;
  }
}
@media (max-width: 639px) {
  .filter-search {
    width: 100%;
  }
  .tr-meta {
    display: block;
  }
}
</style>
