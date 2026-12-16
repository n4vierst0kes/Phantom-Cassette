<script setup>
import { computed } from 'vue';
import { Menu, Search, Plus, Sun, Moon, Monitor, Keyboard } from '@lucide/vue';
import BrandMark from './BrandMark.vue';
import NotificationsMenu from './NotificationsMenu.vue';
import UiButton from '../ui/UiButton.vue';
import UiIconButton from '../ui/UiIconButton.vue';
import UiMenu from '../ui/UiMenu.vue';
import UiKbd from '../ui/UiKbd.vue';
import UiTooltip from '../ui/UiTooltip.vue';
import { useUi } from '../../stores/ui.js';
import { useSettings } from '../../stores/settings.js';
import { useFleet } from '../../stores/fleet.js';
import { useNow } from '../../composables/useNow.js';
import { useMedia, BREAKPOINTS } from '../../composables/useMedia.js';
import { fmtTime, fmtDateLong } from '../../lib/format.js';
import { presentation } from '../../lib/presentation.js';

const ui = useUi();
const settings = useSettings();
const fleet = useFleet();
const now = useNow();
const tablet = useMedia(BREAKPOINTS.tablet);
const mobile = useMedia(BREAKPOINTS.mobile);
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

const themeIcon = computed(() => ({ light: Sun, dark: Moon, system: Monitor })[settings.prefs.theme] || Monitor);
const themeItems = computed(() => [
  { type: 'label', label: 'Tema' },
  { label: 'Terang', icon: Sun, checked: settings.prefs.theme === 'light', onSelect: () => settings.setPref('theme', 'light') },
  { label: 'Gelap', icon: Moon, checked: settings.prefs.theme === 'dark', onSelect: () => settings.setPref('theme', 'dark') },
  { label: 'Ikuti sistem', icon: Monitor, checked: settings.prefs.theme === 'system', onSelect: () => settings.setPref('theme', 'system') },
  { type: 'separator' },
  { label: 'Tampilan rapat', checked: settings.prefs.density === 'compact', onSelect: () => settings.setPref('density', settings.prefs.density === 'compact' ? 'comfortable' : 'compact') },
]);
const simBadge = computed(() => fleet.source === 'sim' && !presentation.video); // mode video: tanpa chip simulasi
</script>

<template>
  <header class="tb">
    <template v-if="tablet">
      <UiIconButton :icon="Menu" label="Buka navigasi" :tooltip="false" @click="ui.mobileNavOpen = true" />
      <RouterLink v-if="mobile" to="/" class="tb__brand" aria-label="Ke Ringkasan"><BrandMark /></RouterLink>
    </template>

    <button type="button" class="tb__search" :class="{ 'is-icon': mobile }" aria-label="Cari probe, trip, atau perintah" @click="ui.paletteOpen = true">
      <Search :size="15" :stroke-width="1.8" aria-hidden="true" />
      <span v-if="!mobile" class="tb__search-text">Cari probe, trip, atau perintah…</span>
      <span v-if="!mobile" class="tb__search-kbd"><UiKbd>{{ isMac ? '⌘' : 'Ctrl' }}</UiKbd><UiKbd>K</UiKbd></span>
    </button>

    <div class="tb__right">
      <UiTooltip v-if="simBadge && !mobile" text="Edisi simulasi: semua data berasal dari probe virtual, bukan probe fisik, dan dashboard ini tidak tersambung ke broker. Atur di Pengaturan › Simulator.">
        <RouterLink to="/pengaturan/simulator" class="tb__mode">Mode simulasi</RouterLink>
      </UiTooltip>
      <UiTooltip v-if="!tablet" :text="fmtDateLong(now)">
        <span class="tb__clock" tabindex="0">{{ fmtTime(now) }} <small>WIB</small></span>
      </UiTooltip>
      <UiButton variant="primary" size="sm" :icon="Plus" class="tb__new" @click="ui.openNewTrip()">
        <span v-if="!mobile">Trip baru</span>
      </UiButton>
      <NotificationsMenu />
      <UiMenu :items="themeItems" :width="210">
        <UiIconButton :icon="themeIcon" label="Tema tampilan" />
      </UiMenu>
      <UiIconButton v-if="!tablet" :icon="Keyboard" label="Pintasan keyboard  (?)" @click="ui.shortcutsOpen = true" />
    </div>
  </header>
</template>

<style scoped>
.tb {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 10px;
  height: var(--topbar-h);
  padding: 0 16px 0 20px;
  background: color-mix(in srgb, var(--bg) 88%, transparent);
  backdrop-filter: saturate(160%) blur(10px);
  -webkit-backdrop-filter: saturate(160%) blur(10px);
  border-bottom: 1px solid var(--border);
}
.tb__brand {
  display: inline-flex;
}
.tb__search {
  display: flex;
  align-items: center;
  gap: 9px;
  height: 34px;
  width: min(420px, 40vw);
  padding: 0 8px 0 11px;
  border-radius: var(--r);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-3);
  box-shadow: var(--shadow-xs);
  transition: border-color var(--t-fast) var(--ease), color var(--t-fast);
}
.tb__search:hover {
  border-color: var(--border-strong);
  color: var(--text-2);
}
.tb__search.is-icon {
  width: 34px;
  padding: 0;
  justify-content: center;
  border-color: transparent;
  background: transparent;
  box-shadow: none;
  margin-left: auto;
}
.tb__search-text {
  flex: 1;
  text-align: left;
  font-size: var(--fs-base);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tb__search-kbd {
  display: inline-flex;
  gap: 3px;
}
.tb__right {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
}
.tb__search.is-icon + .tb__right {
  margin-left: 0;
}
.tb__mode {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 9px;
  margin-right: 6px;
  border-radius: var(--r-pill);
  border: 1px dashed var(--border-strong);
  color: var(--text-2);
  font-size: var(--fs-xs);
  font-weight: 550;
  white-space: nowrap;
  text-decoration: none !important;
}
.tb__mode:hover {
  color: var(--text);
  border-color: var(--text-3);
}
.tb__clock {
  margin-right: 8px;
  font-variant-numeric: tabular-nums;
  font-size: var(--fs-sm);
  font-weight: 500;
  color: var(--text-2);
  white-space: nowrap;
  border-radius: var(--r-xs);
}
.tb__clock small {
  color: var(--text-3);
  font-size: inherit;
}
.tb__new {
  margin-right: 6px;
}
@media (max-width: 1023px) {
  .tb {
    padding: 0 10px;
  }
  .tb__search {
    width: auto;
    flex: 1;
    max-width: 420px;
  }
}
</style>
