<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { TooltipProvider, DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription } from 'reka-ui';
import AppSidebar from './components/layout/AppSidebar.vue';
import AppTopbar from './components/layout/AppTopbar.vue';
import BrandMark from './components/layout/BrandMark.vue';
import CommandPalette from './components/layout/CommandPalette.vue';
import ShortcutsDialog from './components/layout/ShortcutsDialog.vue';
import UiToaster from './components/ui/UiToaster.vue';
import UiConfirm from './components/ui/UiConfirm.vue';
import ProbeDrawer from './components/domain/ProbeDrawer.vue';
import EventDrawer from './components/domain/EventDrawer.vue';
import NewTripDialog from './components/domain/NewTripDialog.vue';
import AddProbeDialog from './components/domain/AddProbeDialog.vue';
import AckDialog from './components/domain/AckDialog.vue';
import { useFleet, bus } from './stores/fleet.js';
import { useSettings } from './stores/settings.js';
import { useUi } from './stores/ui.js';
import { useTheme } from './composables/useTheme.js';
import { useMedia, BREAKPOINTS } from './composables/useMedia.js';
import { REASON_CODES } from './domain/constants.js';
import { playAlertSound } from './lib/sound.js';

const fleet = useFleet();
const settings = useSettings();
const ui = useUi();
const router = useRouter();
const route = useRoute();
useTheme();
const tablet = useMedia(BREAKPOINTS.tablet);
const booting = ref(true);
const bootError = ref('');

const collapsed = computed(() => settings.prefs.sidebarCollapsed);
const navOpen = computed({ get: () => ui.mobileNavOpen, set: (v) => (ui.mobileNavOpen = v) });

// ------------------------------------------------------------- notifikasi
function desktopNotify(title, body) {
  if (!settings.prefs.desktopNotify || typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted' || !document.hidden) return;
  try {
    new Notification(title, { body, tag: 'pc-alert' });
  } catch {
    /* abaikan */
  }
}

const offs = [];
function wireBus() {
  offs.push(
    bus.on('alert', ({ alert, trip }) => {
      const name = fleet.devices[trip.deviceId]?.name ?? trip.deviceId;
      const codes = alert.codes.map((c) => `${c} ${REASON_CODES[c]?.short ?? ''}`.trim()).join(', ');
      ui.toast({
        tone: 'critical',
        title: `Alert Tinggi · ${name}`,
        detail: `${trip.id} · skor ${trip.score} · ${codes}`,
        action: { label: 'Tinjau', run: () => router.push(`/trip/${trip.id}`) },
        timeout: 12000,
      });
      if (settings.prefs.sound) playAlertSound();
      desktopNotify(`Alert Tinggi · ${name}`, `${trip.id} · skor ${trip.score} · ${codes}`);
    }),
    bus.on('device-offline', (dev) => {
      ui.toast({ tone: 'warning', title: `${dev.name} offline`, detail: `${dev.id}: Last Will diterima dari broker`, action: { label: 'Detail', run: () => (ui.deviceDrawer = dev.id) } });
    }),
    bus.on('notice', (n) => ui.toast({ tone: n.tone || 'info', title: n.title, detail: n.detail || '' })),
    bus.on('connection', (st) => {
      if (st.state === 'connected') ui.toast({ tone: 'good', title: 'Tersambung ke broker MQTT', detail: st.detail });
      else if (st.state === 'error') ui.toast({ tone: 'warning', title: 'Koneksi MQTT bermasalah', detail: st.detail, action: { label: 'Pengaturan', run: () => router.push('/pengaturan/koneksi') } });
    }),
  );
}

// ---------------------------------------------------------- pintasan
let gAt = 0;
const G_MAP = { o: '/', l: '/live', p: '/perangkat', t: '/trip', k: '/kejadian', s: '/pengaturan' };
function onKey(e) {
  if (e.defaultPrevented || e.isComposing) return;
  const k = e.key;
  if ((e.metaKey || e.ctrlKey) && k.toLowerCase() === 'k') {
    e.preventDefault();
    ui.paletteOpen = !ui.paletteOpen;
    return;
  }
  const t = e.target;
  if (t?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t?.tagName)) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')) return;
  const lk = k.toLowerCase();
  if (gAt && Date.now() - gAt < 1200) {
    gAt = 0;
    if (G_MAP[lk]) {
      e.preventDefault();
      router.push(G_MAP[lk]);
    }
    return;
  }
  if (lk === 'g') gAt = Date.now();
  else if (k === '/') {
    e.preventDefault();
    ui.paletteOpen = true;
  } else if (lk === 'n') {
    e.preventDefault();
    ui.openNewTrip();
  } else if (k === '?') ui.shortcutsOpen = true;
  else if (k === '[') settings.setPref('sidebarCollapsed', !settings.prefs.sidebarCollapsed);
}

watch(
  () => [route.meta.title, fleet.openAlerts.length],
  ([title, n]) => {
    document.title = `${n ? `(${n}) ` : ''}${title || 'Konsol'} · PhantomCassette`;
  },
  { immediate: true },
);
watch(
  () => route.fullPath,
  () => (ui.mobileNavOpen = false),
);

onMounted(() => {
  wireBus();
  window.addEventListener('keydown', onKey);
  // Beri kesempatan layar muat tergambar dulu; riwayat dan pemanasan simulator butuh ±0,3 dtk
  setTimeout(() => {
    try {
      fleet.init();
    } catch (err) {
      console.error(err);
      bootError.value = err?.message || String(err);
    }
    booting.value = false;
  }, 30);
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey);
  offs.forEach((off) => off());
});
</script>

<template>
  <TooltipProvider :delay-duration="350" :skip-delay-duration="250">
    <div v-if="booting || bootError" class="boot" role="status" aria-live="polite">
      <BrandMark />
      <p class="boot__title">PhantomCassette</p>
      <p v-if="!bootError" class="boot__sub">Menyiapkan data dan simulator…</p>
      <p v-else class="boot__err">Dashboard gagal dimuat: {{ bootError }}</p>
      <span v-if="!bootError" class="boot__bar"><span /></span>
    </div>
    <div v-else class="shell" :class="{ 'is-collapsed': collapsed && !tablet }">
      <aside v-if="!tablet" class="shell__side">
        <AppSidebar :collapsed="collapsed" @toggle="settings.setPref('sidebarCollapsed', !collapsed)" />
      </aside>
      <div class="shell__main">
        <div id="main" class="shell__scroll">
          <AppTopbar />
          <main class="shell__content">
            <RouterView v-slot="{ Component, route: r }">
              <Transition name="page" mode="out-in">
                <component :is="Component" :key="r.name === 'trip' || r.name === 'live' ? r.fullPath : r.name" />
              </Transition>
            </RouterView>
          </main>
        </div>
      </div>

      <DialogRoot v-if="tablet" v-model:open="navOpen">
        <DialogPortal>
          <DialogOverlay class="overlay" />
          <DialogContent class="navsheet">
            <DialogTitle class="sr-only">Navigasi</DialogTitle>
            <DialogDescription class="sr-only">Menu navigasi utama</DialogDescription>
            <AppSidebar sheet @navigate="navOpen = false" />
          </DialogContent>
        </DialogPortal>
      </DialogRoot>

      <ProbeDrawer />
      <EventDrawer />
      <NewTripDialog />
      <AddProbeDialog />
      <AckDialog />
      <CommandPalette />
      <ShortcutsDialog />
    </div>
    <UiToaster />
    <UiConfirm />
  </TooltipProvider>
</template>

<style>
.shell {
  display: flex;
  height: 100vh;
  height: 100dvh;
  background: var(--shell);
}
.shell__side {
  flex-shrink: 0;
  height: 100%;
}
.shell__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  margin: var(--shell-gap) var(--shell-gap) var(--shell-gap) 0;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--r-xl);
  box-shadow: var(--shadow-xs);
  overflow: hidden;
}
.shell__scroll {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  scroll-behavior: smooth;
}
.shell__content {
  min-height: calc(100% - var(--topbar-h));
}
.navsheet {
  position: fixed;
  z-index: 71;
  top: 0;
  left: 0;
  bottom: 0;
  width: min(300px, 86vw);
  background: var(--shell);
  box-shadow: var(--shadow-modal);
  animation: nav-in 240ms var(--ease);
}
.navsheet[data-state='closed'] {
  animation: nav-out 160ms ease-in forwards;
}
@keyframes nav-in {
  from {
    transform: translateX(-100%);
  }
}
@keyframes nav-out {
  to {
    transform: translateX(-100%);
  }
}
@media (max-width: 1023px) {
  .shell__main {
    margin: 0;
    border: 0;
    border-radius: 0;
    box-shadow: none;
  }
}
.boot {
  height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  background: var(--bg);
}
.boot .brandmark {
  width: 40px;
  height: 40px;
  margin-bottom: 8px;
}
.boot__title {
  font-weight: 650;
  font-size: var(--fs-lg);
  letter-spacing: -0.015em;
}
.boot__sub {
  color: var(--text-2);
  font-size: var(--fs-sm);
}
.boot__err {
  color: var(--critical-ink);
  font-size: var(--fs-sm);
  max-width: 420px;
  text-align: center;
}
.boot__bar {
  position: relative;
  width: 160px;
  height: 3px;
  margin-top: 14px;
  border-radius: 2px;
  background: var(--surface-3);
  overflow: hidden;
}
.boot__bar span {
  position: absolute;
  inset: 0;
  width: 40%;
  border-radius: 2px;
  background: var(--accent);
  animation: boot-slide 1s var(--ease-in-out) infinite;
}
@keyframes boot-slide {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(260%);
  }
}
</style>
