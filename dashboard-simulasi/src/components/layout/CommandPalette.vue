<script setup>
import { ref, computed, watch, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription } from 'reka-ui';
import {
  Search,
  LayoutDashboard,
  Activity,
  Cpu,
  Route,
  Bell,
  Settings,
  Plus,
  Moon,
  Sun,
  Keyboard,
  FlaskConical,
  CornerDownLeft,
  CheckCheck,
  PackagePlus,
  Clapperboard,
} from '@lucide/vue';
import UiKbd from '../ui/UiKbd.vue';
import { useUi } from '../../stores/ui.js';
import { useFleet } from '../../stores/fleet.js';
import { useSettings } from '../../stores/settings.js';
import { STATUS_META, TIER_META } from '../../domain/uiMeta.js';
import { ZONE_INFO } from '../../domain/constants.js';
import { SCENARIOS } from '../../sim/scenarios.js';
import { useScenario } from '../../stores/scenario.js';
import { presentation } from '../../lib/presentation.js';
import { fmtDateTime } from '../../lib/format.js';

const ui = useUi();
const fleet = useFleet();
const settings = useSettings();
const scenario = useScenario();
const router = useRouter();
const query = ref('');
const active = ref(0);
const inputEl = ref(null);
const listEl = ref(null);

const open = computed({
  get: () => ui.paletteOpen,
  set: (v) => (ui.paletteOpen = v),
});

const go = (to) => () => router.push(to);
// `sim`: khusus edisi simulasi, tidak tampil di mode video.
const ALL_PAGES = [
  { id: 'p-o', label: 'Ringkasan', icon: LayoutDashboard, hint: 'G O', keys: 'dashboard beranda overview', run: go('/') },
  { id: 'p-l', label: 'Pantauan langsung', icon: Activity, hint: 'G L', keys: 'live telemetri sensor', run: go('/live') },
  { id: 'p-p', label: 'Perangkat', icon: Cpu, hint: 'G P', keys: 'probe device armada', run: go('/perangkat') },
  { id: 'p-t', label: 'Trip', icon: Route, hint: 'G T', keys: 'perjalanan rute', run: go('/trip') },
  { id: 'p-k', label: 'Kejadian & alert', icon: Bell, hint: 'G K', keys: 'event alert log', run: go('/kejadian') },
  { id: 'p-s', label: 'Pengaturan', icon: Settings, hint: 'G S', keys: 'setting aturan skor preferensi', run: go('/pengaturan') },
  { id: 'p-sim', label: 'Pengaturan simulator', icon: FlaskConical, keys: 'simulasi kecepatan anomali autopilot data demo seed konfigurasi', run: go('/pengaturan/simulator'), sim: true },
  { id: 'p-amb', label: 'Ambang probe virtual', icon: Cpu, keys: 'ambang firmware threshold lux berat guncangan gerakan telemetri', run: go('/pengaturan/ambang'), sim: true },
  { id: 'p-skn', label: 'Skenario', icon: Clapperboard, keys: 'skenario json video rekaman langkah', run: go('/pengaturan/skenario') },
];
const pages = computed(() => ALL_PAGES.filter((p) => !(p.sim && presentation.video)));

const actions = computed(() => {
  const a = [
    { id: 'a-new', label: 'Mulai trip baru', icon: Plus, hint: 'N', keys: 'trip baru start', run: () => ui.openNewTrip() },
    { id: 'a-add', label: 'Tambah probe', icon: PackagePlus, keys: 'perangkat baru daftarkan', run: () => (ui.addDevice = true) },
  ];
  if (fleet.openAlerts.length)
    a.push({ id: 'a-ack', label: `Acknowledge ${fleet.openAlerts.length} alert terbuka`, icon: CheckCheck, keys: 'ack alert', run: () => ui.openAck(fleet.openAlerts.map((x) => x.id)) });
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  a.push({ id: 'a-theme', label: dark ? 'Ganti ke tema terang' : 'Ganti ke tema gelap', icon: dark ? Sun : Moon, keys: 'tema theme dark light gelap terang', run: () => settings.setPref('theme', dark ? 'light' : 'dark') });
  // Skenario hanya di luar mode video; saat merekam pakai V lalu P.
  const json = scenario.result.ok ? scenario.result.scenario : null;
  if (json && !presentation.video && fleet.devices[json.probe])
    a.push({
      id: 'a-json',
      label: `Jalankan skenario JSON: ${json.nama}`,
      sub: `${json.probe} · ${json.langkah.length} langkah`,
      icon: Clapperboard,
      hint: 'V P',
      keys: 'skenario json video jalankan',
      run: () => {
        const r = scenario.run();
        if (r.ok) router.push(`/live/${json.probe}`);
        else ui.toast({ tone: 'warning', title: 'Skenario tidak bisa dijalankan', detail: r.reason });
      },
    });
  if (fleet.devices.probe01 && !presentation.video) {
    for (const [k, s] of Object.entries(SCENARIOS)) {
      a.push({
        id: 'a-sc-' + k,
        label: `Jalankan skenario ${s.title}`,
        sub: 'probe01 · simulator',
        icon: FlaskConical,
        keys: 'skenario demo simulasi ' + s.description,
        run: () => {
          router.push('/live/probe01');
          fleet.simRunScenario('probe01', k);
        },
      });
    }
  }
  a.push({ id: 'a-keys', label: 'Pintasan keyboard', icon: Keyboard, hint: '?', keys: 'shortcut', run: () => (ui.shortcutsOpen = true) });
  return a;
});

const devices = computed(() =>
  fleet.deviceList.map((d) => {
    const t = fleet.activeTrip(d.id);
    return {
      id: 'd-' + d.id,
      label: d.name,
      sub: `${d.id} · ${STATUS_META[d.status]?.label ?? d.status}${t ? ' · ' + ZONE_INFO[t.zone].label : ''}`,
      icon: Cpu,
      keys: `${d.id} ${d.depot}`,
      run: go(`/live/${d.id}`),
    };
  }),
);

const tripItems = computed(() => {
  const q = query.value.trim().toLowerCase();
  const src = q.length >= 2 ? fleet.trips : fleet.activeTrips;
  const out = [];
  for (const t of src) {
    const hay = `${t.id} ${t.deviceId} ${t.from} ${t.to} ${t.operator}`.toLowerCase();
    if (q.length >= 2 && !q.split(/\s+/).every((w) => hay.includes(w))) continue;
    out.push({
      id: 't-' + t.id,
      label: t.id,
      mono: true,
      sub: `${t.deviceId} · ${t.status === 'active' ? 'berjalan · ' + ZONE_INFO[t.zone].label : fmtDateTime(t.startedAt)} · skor ${t.score} ${TIER_META[t.tier].label}`,
      icon: Route,
      keys: '',
      run: go(`/trip/${t.id}`),
    });
    if (out.length >= 6) break;
  }
  return out;
});

function match(item, q) {
  if (!q) return true;
  const hay = `${item.label} ${item.sub ?? ''} ${item.keys ?? ''}`.toLowerCase();
  return q.split(/\s+/).every((w) => hay.includes(w));
}

const groups = computed(() => {
  const q = query.value.trim().toLowerCase();
  const g = [];
  const nav = pages.value.filter((p) => match(p, q));
  const act = actions.value.filter((p) => match(p, q));
  const dev = devices.value.filter((p) => match(p, q)).slice(0, q ? 8 : 4);
  if (q) {
    if (dev.length) g.push({ label: 'Probe', items: dev });
    if (tripItems.value.length) g.push({ label: 'Trip', items: tripItems.value });
    if (nav.length) g.push({ label: 'Navigasi', items: nav });
    if (act.length) g.push({ label: 'Aksi', items: act });
  } else {
    g.push({ label: 'Navigasi', items: nav });
    g.push({ label: 'Aksi', items: act });
    if (tripItems.value.length) g.push({ label: 'Trip berjalan', items: tripItems.value });
    g.push({ label: 'Probe', items: dev });
  }
  return g;
});
const flat = computed(() => groups.value.flatMap((x) => x.items));

watch(query, () => (active.value = 0));
watch(open, async (o) => {
  if (o) {
    query.value = '';
    active.value = 0;
    await nextTick();
    inputEl.value?.focus();
  }
});

function run(item) {
  open.value = false;
  setTimeout(() => item.run(), 10);
}
function onKey(e) {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    active.value = (active.value + 1) % Math.max(1, flat.value.length);
    scrollActive();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    active.value = (active.value - 1 + flat.value.length) % Math.max(1, flat.value.length);
    scrollActive();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const it = flat.value[active.value];
    if (it) run(it);
  }
}
async function scrollActive() {
  await nextTick();
  listEl.value?.querySelector('.cp__item.is-active')?.scrollIntoView({ block: 'nearest' });
}
const indexOf = (item) => flat.value.indexOf(item);
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="overlay" />
      <DialogContent class="modal cp" style="--modal-w: 600px" @open-auto-focus.prevent="inputEl?.focus()">
        <DialogTitle class="sr-only">Palet perintah</DialogTitle>
        <DialogDescription class="sr-only">Cari probe, trip, halaman, atau aksi. Gunakan panah atas/bawah dan Enter.</DialogDescription>
        <div class="cp__search">
          <Search :size="17" :stroke-width="1.8" aria-hidden="true" />
          <input
            ref="inputEl"
            v-model="query"
            type="text"
            placeholder="Ketik nama probe, ID trip, atau perintah…"
            aria-label="Cari"
            role="combobox"
            aria-expanded="true"
            aria-controls="cp-list"
            :aria-activedescendant="flat[active] ? 'cp-' + flat[active].id : undefined"
            spellcheck="false"
            autocomplete="off"
            @keydown="onKey"
          />
          <UiKbd>Esc</UiKbd>
        </div>
        <div id="cp-list" ref="listEl" class="cp__list" role="listbox" aria-label="Hasil">
          <template v-for="g in groups" :key="g.label">
            <p class="cp__group">{{ g.label }}</p>
            <button
              v-for="it in g.items"
              :id="'cp-' + it.id"
              :key="it.id"
              type="button"
              role="option"
              class="cp__item"
              :class="{ 'is-active': indexOf(it) === active }"
              :aria-selected="indexOf(it) === active"
              @pointermove="active = indexOf(it)"
              @click="run(it)"
            >
              <component :is="it.icon" :size="16" :stroke-width="1.8" class="cp__icon" aria-hidden="true" />
              <span class="cp__text">
                <span class="cp__label" :class="{ mono: it.mono }">{{ it.label }}</span>
                <span v-if="it.sub" class="cp__sub">{{ it.sub }}</span>
              </span>
              <span v-if="it.hint" class="cp__hint">{{ it.hint }}</span>
              <CornerDownLeft v-if="indexOf(it) === active" :size="14" class="cp__enter" aria-hidden="true" />
            </button>
          </template>
          <p v-if="!flat.length" class="cp__none">Tidak ada hasil untuk “{{ query }}”</p>
        </div>
        <div class="cp__foot">
          <span><UiKbd>↑</UiKbd><UiKbd>↓</UiKbd> pilih</span>
          <span><UiKbd>Enter</UiKbd> buka</span>
          <span><UiKbd>Esc</UiKbd> tutup</span>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.cp {
  top: 10vh;
  overflow: hidden;
  max-height: 72vh;
}
.cp__search {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 52px;
  padding: 0 14px 0 16px;
  border-bottom: 1px solid var(--border);
  color: var(--text-3);
}
.cp__search input {
  flex: 1;
  height: 100%;
  border: 0;
  outline: 0;
  background: transparent;
  font-size: var(--fs-md);
  color: var(--text);
}
.cp__search input::placeholder {
  color: var(--text-3);
}
.cp__list {
  flex: 1;
  overflow-y: auto;
  padding: 4px 8px 8px;
  overscroll-behavior: contain;
}
.cp__group {
  padding: 10px 8px 4px;
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-3);
}
.cp__item {
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  min-height: 40px;
  padding: 6px 10px;
  border-radius: var(--r);
  text-align: left;
}
.cp__item.is-active {
  background: var(--surface-hover);
}
.cp__icon {
  color: var(--text-3);
}
.cp__item.is-active .cp__icon {
  color: var(--text);
}
.cp__text {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  line-height: 1.3;
}
.cp__label {
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cp__sub {
  font-size: var(--fs-sm);
  color: var(--text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cp__hint {
  font-size: var(--fs-xs);
  color: var(--text-3);
  letter-spacing: 0.06em;
}
.cp__enter {
  color: var(--text-3);
}
.cp__none {
  padding: 30px 10px;
  text-align: center;
  color: var(--text-3);
}
.cp__foot {
  display: flex;
  gap: 16px;
  padding: 9px 16px;
  border-top: 1px solid var(--border);
  font-size: var(--fs-xs);
  color: var(--text-3);
  background: var(--surface-2);
}
.cp__foot span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
@media (max-width: 639px) {
  .cp {
    top: 0;
    bottom: auto;
    max-height: 85vh;
    border-radius: 0 0 var(--r-xl) var(--r-xl);
  }
  .cp__foot {
    display: none;
  }
}
</style>
