<script setup>
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import {
  Search,
  Plus,
  Download,
  Rows3,
  LayoutGrid,
  Activity,
  Play,
  PanelRightOpen,
  Scale,
  Radio,
  Moon,
  RotateCw,
  Ellipsis,
  Cpu,
  CircleDot,
  Building2,
} from '@lucide/vue';
import UiPanel from '../components/ui/UiPanel.vue';
import UiInput from '../components/ui/UiInput.vue';
import UiMultiSelect from '../components/ui/UiMultiSelect.vue';
import UiSegmented from '../components/ui/UiSegmented.vue';
import UiButton from '../components/ui/UiButton.vue';
import UiIconButton from '../components/ui/UiIconButton.vue';
import UiTable from '../components/ui/UiTable.vue';
import UiMenu from '../components/ui/UiMenu.vue';
import UiBadge from '../components/ui/UiBadge.vue';
import UiEmpty from '../components/ui/UiEmpty.vue';
import UiRelTime from '../components/ui/UiRelTime.vue';
import StatusPill from '../components/domain/StatusPill.vue';
import ProbeLink from '../components/domain/ProbeLink.vue';
import SignalBars from '../components/domain/SignalBars.vue';
import BatteryIndicator from '../components/domain/BatteryIndicator.vue';
import ZoneStepper from '../components/domain/ZoneStepper.vue';
import ScoreMeter from '../components/domain/ScoreMeter.vue';
import { useFleet } from '../stores/fleet.js';
import { useUi } from '../stores/ui.js';
import { devicesView as st } from '../stores/viewState.js';
import { useNow } from '../composables/useNow.js';
import { useMedia, BREAKPOINTS } from '../composables/useMedia.js';
import { STATUS_META, MODE_META } from '../domain/uiMeta.js';
import { toCsv, downloadText, stamp } from '../lib/csv.js';
import { fmtNum, fmtBattery, batteryPct } from '../lib/format.js';
import { vt, vfw } from '../lib/presentation.js';

const fleet = useFleet();
const ui = useUi();
const router = useRouter();
const now = useNow();
const mobile = useMedia(BREAKPOINTS.mobile);
const coarse = computed(() => Math.floor(now.value / 10000) * 10000);
const view = computed({ get: () => (mobile.value ? 'grid' : st.view), set: (v) => (st.view = v) });

const statusOptions = Object.entries(STATUS_META).map(([k, v]) => ({ value: k, label: v.label }));
const depotOptions = computed(() => [...new Set(fleet.deviceList.map((d) => d.depot))].sort().map((d) => ({ value: d, label: vt(d) })));
const ev24 = computed(() => {
  const since = coarse.value - 86400e3;
  const m = {};
  const ev = fleet.events;
  for (let i = ev.length - 1; i >= 0 && ev[i].at >= since; i--) {
    if (ev[i].source === 'probe') m[ev[i].deviceId] = (m[ev[i].deviceId] || 0) + 1;
  }
  return m;
});
const STATUS_ORDER = { offline: 0, unknown: 1, sleeping: 2, online: 3 };
const rows = computed(() => {
  const q = st.q.trim().toLowerCase();
  let list = fleet.deviceList.filter((d) => {
    if (st.status.length && !st.status.includes(d.status)) return false;
    if (st.depot.length && !st.depot.includes(d.depot)) return false;
    if (q && !`${d.id} ${d.name} ${d.depot} ${d.notes}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const { key, dir } = st.sort;
  const val = (d) => {
    switch (key) {
      case 'name':
        return d.name.toLowerCase();
      case 'status':
        return STATUS_ORDER[d.status] ?? 9;
      case 'battery':
        return d.hasBattery && d.t?.bat > 500 ? d.t.bat : 99999;
      case 'rssi':
        return d.t?.rssi ?? -999;
      case 'events':
        return ev24.value[d.id] || 0;
      case 'seen':
        return d.lastSeenAt ?? 0;
      case 'score':
        return fleet.activeTrip(d.id)?.score ?? -1;
      default:
        return d.id;
    }
  };
  list = [...list].sort((a, b) => {
    const x = val(a);
    const y = val(b);
    const c = typeof x === 'string' ? x.localeCompare(y, 'id', { numeric: true }) : x - y;
    return dir === 'asc' ? c : -c;
  });
  return list;
});
const columns = [
  { key: 'probe', label: 'Probe', sortable: true, defaultDir: 'asc' },
  { key: 'status', label: 'Status', sortable: true },
  { key: 'mode', label: 'Mode', hide: 'wide' },
  { key: 'trip', label: 'Trip berjalan' },
  { key: 'score', label: 'Skor', sortable: true, hide: 'mobile' },
  { key: 'battery', label: 'Daya', sortable: true, defaultDir: 'asc', hide: 'mobile' },
  { key: 'rssi', label: 'Sinyal', sortable: true, hide: 'wide' },
  { key: 'events', label: 'Event 24 jam', sortable: true, align: 'right', hide: 'xl' },
  { key: 'seen', label: 'Terakhir terlihat', sortable: true, align: 'right', hide: 'wide' },
  { key: 'actions', label: '', width: 44 },
];
const sort = computed({
  get: () => ({ ...st.sort, key: st.sort.key === 'id' ? 'probe' : st.sort.key }),
  set: (v) => (st.sort = { key: v.key === 'probe' ? 'id' : v.key, dir: v.dir }),
});
const counts = computed(() => {
  const c = { online: 0, sleeping: 0, offline: 0, unknown: 0 };
  for (const d of fleet.deviceList) c[d.status]++;
  return c;
});
const filtered = computed(() => st.q || st.status.length || st.depot.length);
function clearFilters() {
  st.q = '';
  st.status = [];
  st.depot = [];
}

async function cmd(id, c) {
  if (c === 'reboot') {
    const ok = await ui.ask({ title: `Reboot ${id}?`, message: 'Probe memulai ulang dan tersambung lagi dalam beberapa detik.', confirmLabel: 'Reboot' });
    if (!ok) return;
  }
  try {
    const res = fleet.command(id, c);
    if (res?.ok === false && !res.queued) ui.toast({ tone: 'warning', title: `Perintah "${c}" ditolak`, detail: res.reason });
    else ui.toast({ tone: 'good', title: `Perintah "${c}" dikirim ke ${id}`, detail: res?.queued ? 'Ditahan broker sampai probe tersambung' : '' });
  } catch (err) {
    ui.toast({ tone: 'warning', title: 'Perintah gagal', detail: err.message });
  }
}
function rowMenu(d) {
  const trip = fleet.activeTrip(d.id);
  return [
    { label: 'Pantau langsung', icon: Activity, onSelect: () => router.push(`/live/${d.id}`) },
    { label: 'Detail probe', icon: PanelRightOpen, onSelect: () => (ui.deviceDrawer = d.id) },
    trip ? { label: `Buka ${trip.id}`, icon: CircleDot, onSelect: () => router.push(`/trip/${trip.id}`) } : { label: 'Mulai trip', icon: Play, onSelect: () => ui.openNewTrip(d.id) },
    { type: 'separator' },
    { type: 'label', label: 'Perintah' },
    { label: 'Tare', icon: Scale, onSelect: () => cmd(d.id, 'tare') },
    { label: 'Mode live', icon: Radio, disabled: d.mode === 'live' && d.status === 'online', onSelect: () => cmd(d.id, 'mode live') },
    { label: 'Mode armed', icon: Moon, disabled: d.mode === 'armed', onSelect: () => cmd(d.id, 'mode armed') },
    { label: 'Reboot', icon: RotateCw, onSelect: () => cmd(d.id, 'reboot') },
  ];
}
function exportCsv() {
  const cols = [
    { label: 'ID', value: (d) => d.id },
    { label: 'Nama', value: (d) => d.name },
    { label: 'Depo', value: (d) => vt(d.depot) },
    { label: 'Status', value: (d) => STATUS_META[d.status]?.label },
    { label: 'Mode', value: (d) => d.mode ?? '' },
    { label: 'Daya', value: (d) => (d.hasBattery ? fmtBattery(d.t?.bat) : 'USB') },
    { label: 'RSSI (dBm)', value: (d) => d.t?.rssi ?? '' },
    { label: 'Terakhir terlihat (ISO)', value: (d) => (d.lastSeenAt ? new Date(d.lastSeenAt).toISOString() : '') },
    { label: 'Trip berjalan', value: (d) => fleet.activeTrip(d.id)?.id ?? '' },
    { label: 'Zona', value: (d) => fleet.activeTrip(d.id)?.zone ?? '' },
    { label: 'Skor', value: (d) => fleet.activeTrip(d.id)?.score ?? '' },
    { label: 'Event 24 jam', value: (d) => ev24.value[d.id] || 0 },
    { label: 'Firmware', value: (d) => vfw(d.fw) },
  ];
  downloadText(`perangkat-${stamp()}.csv`, toCsv(rows.value, cols));
  ui.toast({ tone: 'good', title: `${rows.value.length} probe diekspor ke CSV` });
}
const lowBat = (d) => d.hasBattery && batteryPct(d.t?.bat) != null && batteryPct(d.t?.bat) <= 20;
</script>

<template>
  <div class="page">
    <header class="page-header">
      <div>
        <h1 class="page-title">Perangkat</h1>
        <p class="page-subtitle">
          {{ fleet.deviceList.length }} probe terdaftar · {{ counts.online }} online · {{ counts.sleeping }} tidur<template v-if="counts.offline"> · {{ counts.offline }} offline</template>
        </p>
      </div>
      <div class="page-actions">
        <UiButton :icon="Download" @click="exportCsv">Ekspor CSV</UiButton>
        <UiButton variant="primary" :icon="Plus" @click="ui.addDevice = true">Tambah probe</UiButton>
      </div>
    </header>

    <div class="filter-row">
      <UiInput v-model="st.q" :icon="Search" placeholder="Cari nama, ID, atau depo" clearable label="Cari perangkat" class="filter-search" />
      <UiMultiSelect v-model="st.status" :options="statusOptions" label="Status" :icon="CircleDot" />
      <UiMultiSelect v-model="st.depot" :options="depotOptions" label="Depo" :icon="Building2" />
      <button v-if="filtered" type="button" class="link-btn" @click="clearFilters">Reset filter</button>
      <span class="grow" />
      <UiSegmented
        v-if="!mobile"
        v-model="view"
        :options="[
          { value: 'table', icon: Rows3, title: 'Tampilan tabel' },
          { value: 'grid', icon: LayoutGrid, title: 'Tampilan kartu' },
        ]"
        size="sm"
        label="Tampilan"
      />
    </div>

    <UiPanel v-if="view === 'table'" flush>
      <UiTable v-model:sort="sort" :columns="columns" :rows="rows" clickable label="Daftar probe" @row-click="(d) => (ui.deviceDrawer = d.id)">
        <template #cell-probe="{ row }">
          <span class="dv-probe">
            <ProbeLink :id="row.id" :dot="false" />
            <span class="dv-depot">{{ vt(row.depot) }}</span>
          </span>
        </template>
        <template #cell-status="{ row }"><StatusPill :status="row.status" size="sm" /></template>
        <template #cell-mode="{ row }">
          <span v-if="row.mode" class="dv-mode"><component :is="MODE_META[row.mode].icon" :size="13" :stroke-width="1.9" /> {{ MODE_META[row.mode].label }}</span>
          <span v-else class="faint">–</span>
        </template>
        <template #cell-trip="{ row }">
          <RouterLink v-if="fleet.activeTrip(row.id)" :to="`/trip/${fleet.activeTrip(row.id).id}`" class="dv-trip" data-no-row-click @click.stop>
            <ZoneStepper :trip="fleet.activeTrip(row.id)" compact />
          </RouterLink>
          <span v-else class="faint">Tidak ada</span>
        </template>
        <template #cell-score="{ row }">
          <ScoreMeter v-if="fleet.activeTrip(row.id)" :score="fleet.activeTrip(row.id).score" :tier="fleet.activeTrip(row.id).tier" />
          <span v-else class="faint">–</span>
        </template>
        <template #cell-battery="{ row }"><BatteryIndicator :mv="row.t?.bat ?? null" :has-battery="row.hasBattery" /></template>
        <template #cell-rssi="{ row }"><SignalBars :rssi="row.t?.rssi ?? null" :stale="row.status !== 'online'" show-value /></template>
        <template #cell-events="{ row }">{{ fmtNum(ev24[row.id] || 0) }}</template>
        <template #cell-seen="{ row }"><span class="faint"><UiRelTime :t="row.lastSeenAt" /></span></template>
        <template #cell-actions="{ row }">
          <UiMenu :items="rowMenu(row)" :width="230">
            <UiIconButton :icon="Ellipsis" :label="`Aksi untuk ${row.id}`" size="sm" :tooltip="false" data-no-row-click />
          </UiMenu>
        </template>
        <template #empty>
          <UiEmpty :icon="Cpu" title="Tidak ada probe yang cocok" description="Ubah kata kunci atau filter.">
            <UiButton size="sm" @click="clearFilters">Reset filter</UiButton>
          </UiEmpty>
        </template>
      </UiTable>
    </UiPanel>

    <template v-else>
      <div v-if="rows.length" class="dv-grid">
        <article v-for="d in rows" :key="d.id" class="dv-card" :class="`is-${d.status}`" tabindex="0" @click="ui.deviceDrawer = d.id" @keydown.enter="ui.deviceDrawer = d.id">
          <header class="dv-card__head">
            <div class="dv-card__titles">
              <p class="dv-card__name">{{ d.name }}</p>
              <p class="dv-card__id mono">{{ d.id }} · {{ vt(d.depot) }}</p>
            </div>
            <StatusPill :status="d.status" size="sm" :tooltip="false" />
          </header>
          <div class="dv-card__trip">
            <template v-if="fleet.activeTrip(d.id)">
              <ZoneStepper :trip="fleet.activeTrip(d.id)" compact />
              <ScoreMeter :score="fleet.activeTrip(d.id).score" :tier="fleet.activeTrip(d.id).tier" />
            </template>
            <span v-else class="faint">Tidak ada trip berjalan</span>
          </div>
          <dl class="dv-card__read">
            <div><dt>Berat</dt><dd>{{ d.t?.g == null ? (d.t?.cal === 0 ? 'belum kalibrasi' : '–') : fmtNum(d.t.g, 0) + ' g' }}</dd></div>
            <div><dt>Cahaya</dt><dd>{{ d.t?.lux == null ? '–' : fmtNum(d.t.lux, 0) + ' lx' }}</dd></div>
            <div><dt>Tutup</dt><dd :class="{ 'is-alert': d.lid }">{{ d.lid ? 'Terbuka' : 'Tertutup' }}</dd></div>
          </dl>
          <footer class="dv-card__foot">
            <BatteryIndicator :mv="d.t?.bat ?? null" :has-battery="d.hasBattery" />
            <SignalBars :rssi="d.t?.rssi ?? null" :stale="d.status !== 'online'" />
            <UiBadge v-if="lowBat(d)" tone="warning" size="sm">Baterai lemah</UiBadge>
            <span class="dv-card__seen faint"><UiRelTime :t="d.lastSeenAt" /></span>
          </footer>
        </article>
      </div>
      <UiPanel v-else>
        <UiEmpty :icon="Cpu" title="Tidak ada probe yang cocok" description="Ubah kata kunci atau filter.">
          <UiButton size="sm" @click="clearFilters">Reset filter</UiButton>
        </UiEmpty>
      </UiPanel>
    </template>
  </div>
</template>

<style scoped>
.filter-search {
  width: 280px;
}
.dv-probe {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.dv-depot {
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.dv-mode {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.dv-trip {
  display: inline-flex;
  color: inherit;
  text-decoration: none !important;
  padding: 3px 6px;
  margin: -3px -6px;
  border-radius: var(--r-sm);
}
.dv-trip:hover {
  background: var(--surface-active);
}
.dv-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 12px;
}
.dv-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 15px 16px;
  border-radius: var(--r-lg);
  background: var(--surface);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-xs);
  cursor: pointer;
  transition: border-color var(--t-fast) var(--ease), box-shadow var(--t-fast) var(--ease), transform var(--t-fast) var(--ease);
}
.dv-card:hover {
  border-color: var(--border-strong);
  box-shadow: var(--shadow-sm);
}
.dv-card.is-offline {
  box-shadow: inset 3px 0 0 var(--critical), var(--shadow-xs);
}
.dv-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}
.dv-card__titles {
  min-width: 0;
}
.dv-card__name {
  font-weight: 600;
}
.dv-card__id {
  font-size: 11.5px;
  color: var(--text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dv-card__trip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 24px;
  font-size: var(--fs-sm);
}
.dv-card__read {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  padding: 10px 0;
  border-top: 1px solid var(--hairline);
  border-bottom: 1px solid var(--hairline);
}
.dv-card__read dt {
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.dv-card__read dd {
  font-weight: 550;
  font-variant-numeric: tabular-nums;
}
.dv-card__read dd.is-alert {
  color: var(--critical-ink);
}
.dv-card__foot {
  display: flex;
  align-items: center;
  gap: 12px;
}
.dv-card__seen {
  margin-left: auto;
  font-size: var(--fs-sm);
}
@media (max-width: 639px) {
  .filter-search {
    width: 100%;
  }
}
</style>
