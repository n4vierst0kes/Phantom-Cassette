<script setup>
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  LayoutDashboard,
  Activity,
  Cpu,
  Route,
  Bell,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronsUpDown,
  Keyboard,
  RotateCcw,
  SlidersHorizontal,
  FlaskConical,
  Server,
} from '@lucide/vue';
import BrandMark from './BrandMark.vue';
import UiTooltip from '../ui/UiTooltip.vue';
import UiMenu from '../ui/UiMenu.vue';
import { useFleet } from '../../stores/fleet.js';
import { useSettings } from '../../stores/settings.js';
import { useUi } from '../../stores/ui.js';
import { fmtNum } from '../../lib/format.js';
import { presentation, operatorLabel } from '../../lib/presentation.js';

const props = defineProps({
  collapsed: Boolean,
  sheet: Boolean, // tampil di laci (tablet/ponsel)
});
const emit = defineEmits(['toggle', 'navigate']);
const route = useRoute();
const router = useRouter();
const fleet = useFleet();
const settings = useSettings();
const ui = useUi();

const isCollapsed = computed(() => props.collapsed && !props.sheet);
const onlineCount = computed(() => fleet.deviceList.filter((d) => d.status === 'online' || d.status === 'sleeping').length);
const nav = computed(() => [
  { to: '/', name: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
  { to: '/live', name: 'live', label: 'Pantauan langsung', icon: Activity },
  { to: '/perangkat', name: 'devices', label: 'Perangkat', icon: Cpu, count: `${onlineCount.value}/${fleet.deviceList.length}`, hint: 'probe tersambung' },
  { to: '/trip', name: 'trips', label: 'Trip', icon: Route, count: fleet.activeTrips.length || null, hint: 'trip berjalan' },
  { to: '/kejadian', name: 'events', label: 'Kejadian & alert', icon: Bell, count: fleet.openAlerts.length || null, tone: 'critical', hint: 'alert terbuka' },
]);
const isActive = (item) => route.name === item.name || route.meta.parent === item.name;

// Mode video: tampil seperti dashboard utama yang tersambung ke broker
const conn = computed(() =>
  presentation.video
    ? { tone: 'good', title: 'Broker MQTT', sub: `Tersambung · ${fmtNum(onlineCount.value)}/${fmtNum(fleet.deviceList.length)} probe`, icon: Server, to: '/perangkat' }
    : { tone: 'good', title: 'Simulator bawaan', sub: `${fmtNum(fleet.deviceList.length)} probe · kecepatan ${settings.sim.speed}×`, icon: FlaskConical, to: '/pengaturan/simulator' },
);
const userName = computed(() => operatorLabel(settings.prefs.operatorName));

const initials = computed(() =>
  userName.value
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase(),
);

async function resetDemo() {
  const d = settings.sim.demo;
  const ok = await ui.ask({
    title: 'Buat ulang data simulasi?',
    message: `Riwayat ${d.days} hari untuk ${d.probes} probe (seed ${d.seed}), trip, event, dan alert dibuat ulang dari awal. Pengaturan tidak berubah; parameter data demo diatur di Pengaturan › Simulator.`,
    confirmLabel: 'Buat ulang',
    tone: 'danger',
  });
  if (!ok) return;
  fleet.resetDemo();
  ui.toast({ tone: 'good', title: 'Data demo dibuat ulang', detail: `${d.probes} probe · riwayat ${d.days} hari · seed ${d.seed}` });
}

const userMenu = computed(() =>
  presentation.video
    ? [
        { type: 'label', label: userName.value },
        { label: 'Preferensi', icon: SlidersHorizontal, onSelect: () => go('/pengaturan/preferensi') },
        { label: 'Pintasan keyboard', icon: Keyboard, hint: '?', onSelect: () => (ui.shortcutsOpen = true) },
      ]
    : [
        { type: 'label', label: userName.value },
        { label: 'Preferensi', icon: SlidersHorizontal, onSelect: () => go('/pengaturan/preferensi') },
        { label: 'Pengaturan simulator', icon: FlaskConical, onSelect: () => go('/pengaturan/simulator') },
        { label: 'Pintasan keyboard', icon: Keyboard, hint: '?', onSelect: () => (ui.shortcutsOpen = true) },
        { type: 'separator' },
        { label: 'Buat ulang data demo', icon: RotateCcw, onSelect: resetDemo },
      ],
);

function go(to) {
  router.push(to);
  emit('navigate');
}
</script>

<template>
  <nav class="sb" :class="{ 'is-collapsed': isCollapsed, 'is-sheet': sheet }" aria-label="Navigasi utama">
    <div class="sb__brand">
      <RouterLink to="/" class="sb__logo" aria-label="PhantomCassette, ke Ringkasan" @click="emit('navigate')">
        <BrandMark />
        <span v-if="!isCollapsed" class="sb__name">PhantomCassette<small>{{ presentation.video ? 'Konsol pemantauan' : 'Edisi simulasi' }}</small></span>
      </RouterLink>
      <UiTooltip v-if="!sheet" :text="isCollapsed ? 'Lebarkan sidebar  [' : 'Ciutkan sidebar  ['" side="right">
        <button type="button" class="sb__collapse" :aria-label="isCollapsed ? 'Lebarkan sidebar' : 'Ciutkan sidebar'" @click="emit('toggle')">
          <PanelLeftOpen v-if="isCollapsed" :size="16" :stroke-width="1.8" />
          <PanelLeftClose v-else :size="16" :stroke-width="1.8" />
        </button>
      </UiTooltip>
    </div>

    <div class="sb__scroll">
      <p v-if="!isCollapsed" class="sb__group">Pemantauan</p>
      <ul class="sb__list">
        <li v-for="item in nav" :key="item.name">
          <UiTooltip :text="item.count ? `${item.label} · ${item.count} ${item.hint}` : item.label" side="right" :disabled="!isCollapsed">
            <RouterLink :to="item.to" class="sb__item" :class="{ 'is-active': isActive(item) }" :aria-current="isActive(item) ? 'page' : undefined" @click="emit('navigate')">
              <component :is="item.icon" :size="17" :stroke-width="1.8" class="sb__icon" aria-hidden="true" />
              <span v-if="!isCollapsed" class="sb__label">{{ item.label }}</span>
              <span v-if="item.count && !isCollapsed" class="sb__count" :class="item.tone ? `is-${item.tone}` : ''" :aria-label="`${item.count} ${item.hint}`">{{ item.count }}</span>
              <span v-else-if="item.count && item.tone && isCollapsed" class="sb__pip" aria-hidden="true" />
            </RouterLink>
          </UiTooltip>
        </li>
      </ul>
      <p v-if="!isCollapsed" class="sb__group">Sistem</p>
      <ul class="sb__list" :class="{ 'sb__list--sep': isCollapsed }">
        <li>
          <UiTooltip text="Pengaturan" side="right" :disabled="!isCollapsed">
            <RouterLink to="/pengaturan" class="sb__item" :class="{ 'is-active': route.name === 'settings' }" @click="emit('navigate')">
              <Settings :size="17" :stroke-width="1.8" class="sb__icon" aria-hidden="true" />
              <span v-if="!isCollapsed" class="sb__label">Pengaturan</span>
            </RouterLink>
          </UiTooltip>
        </li>
      </ul>
    </div>

    <div class="sb__foot">
      <UiTooltip :text="`${conn.title} · ${conn.sub}`" side="right" :disabled="!isCollapsed">
        <button type="button" class="sb__conn" @click="go(conn.to)">
          <span class="sb__conn-icon">
            <component :is="conn.icon" :size="15" :stroke-width="1.8" aria-hidden="true" />
            <span class="sb__conn-dot" :class="`is-${conn.tone}`" />
          </span>
          <span v-if="!isCollapsed" class="sb__conn-text">
            <span class="sb__conn-title truncate">{{ conn.title }}</span>
            <span class="sb__conn-sub truncate">{{ conn.sub }}</span>
          </span>
        </button>
      </UiTooltip>
      <UiMenu :items="userMenu" align="start" side="top" :width="230">
        <button type="button" class="sb__user" aria-label="Menu pengguna">
          <span class="sb__avatar">{{ initials }}</span>
          <span v-if="!isCollapsed" class="sb__user-text">
            <span class="sb__user-name truncate">{{ userName }}</span>
            <span class="sb__user-role">{{ presentation.video ? 'Operator · Pusat pemantauan' : 'Operator · simulasi lokal' }}</span>
          </span>
          <ChevronsUpDown v-if="!isCollapsed" :size="14" :stroke-width="1.8" class="sb__user-chev" />
        </button>
      </UiMenu>
    </div>
  </nav>
</template>

<style scoped>
.sb {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: var(--sidebar-w);
  padding: 10px 10px 10px;
  transition: width var(--t-slow) var(--ease);
  overflow: hidden;
}
.sb.is-collapsed {
  width: var(--sidebar-w-collapsed);
  padding-left: 8px;
  padding-right: 8px;
}
.sb.is-sheet {
  width: 100%;
  padding: 12px;
}
.sb__brand {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  height: 44px;
  padding: 0 4px 0 6px;
  margin-bottom: 10px;
}
.is-collapsed .sb__brand {
  flex-direction: column;
  height: auto;
  gap: 10px;
  padding: 4px 0;
}
.sb__logo {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  color: var(--text);
  text-decoration: none !important;
  border-radius: var(--r-sm);
}
.sb__name {
  display: flex;
  flex-direction: column;
  font-weight: 650;
  font-size: var(--fs-base);
  letter-spacing: -0.015em;
  line-height: 1.2;
  white-space: nowrap;
}
.sb__name small {
  font-weight: 450;
  font-size: var(--fs-xs);
  color: var(--text-3);
  letter-spacing: 0;
}
.sb__collapse {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: var(--r-sm);
  color: var(--text-3);
  flex-shrink: 0;
}
.sb__collapse:hover {
  background: var(--surface-hover);
  color: var(--text);
}
.sb__scroll {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  margin: 0 -4px;
  padding: 0 4px;
}
.sb__group {
  padding: 12px 10px 6px;
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-3);
  white-space: nowrap;
}
.sb__list {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.sb__list--sep {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--border);
}
.sb__item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  height: 34px;
  padding: 0 10px;
  border-radius: var(--r);
  color: var(--text-2);
  font-weight: 500;
  text-decoration: none !important;
  white-space: nowrap;
  transition: background var(--t-fast) var(--ease), color var(--t-fast) var(--ease);
}
.is-collapsed .sb__item {
  justify-content: center;
  padding: 0;
  width: 44px;
}
.sb__item:hover {
  background: var(--surface-hover);
  color: var(--text);
}
.sb__item.is-active {
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-xs), 0 0 0 1px var(--border);
}
[data-theme='dark'] .sb__item.is-active {
  background: var(--surface-3);
  box-shadow: none;
}
.sb__icon {
  color: var(--text-3);
  transition: color var(--t-fast);
}
.sb__item:hover .sb__icon,
.sb__item.is-active .sb__icon {
  color: var(--text);
}
.sb__label {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sb__count {
  min-width: 20px;
  height: 18px;
  padding: 0 6px;
  border-radius: 9px;
  font-size: var(--fs-2xs);
  font-weight: 600;
  line-height: 18px;
  text-align: center;
  background: var(--surface-3);
  color: var(--text-2);
  font-variant-numeric: tabular-nums;
}
.sb__count.is-critical {
  background: var(--critical);
  color: #fff;
}
.sb__pip {
  position: absolute;
  top: 7px;
  right: 9px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--critical);
  box-shadow: 0 0 0 2px var(--shell);
}
.sb__foot {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-top: 10px;
  border-top: 1px solid var(--border);
}
.sb__conn,
.sb__user {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 40px;
  padding: 5px 8px;
  border-radius: var(--r);
  text-align: left;
  transition: background var(--t-fast) var(--ease);
}
.is-collapsed .sb__conn,
.is-collapsed .sb__user {
  justify-content: center;
  padding: 5px 0;
}
.sb__conn:hover,
.sb__user:hover,
.sb__user[data-state='open'] {
  background: var(--surface-hover);
}
.sb__conn-icon {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: var(--r-sm);
  background: var(--surface);
  border: 1px solid var(--border);
  color: var(--text-2);
  flex-shrink: 0;
}
.sb__conn-dot {
  position: absolute;
  right: -3px;
  bottom: -3px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  border: 2px solid var(--shell);
  background: var(--text-3);
}
.sb__conn-dot.is-good {
  background: var(--good);
}
.sb__conn-dot.is-warning {
  background: var(--warning);
}
.sb__conn-dot.is-critical {
  background: var(--critical);
}
.sb__conn-text,
.sb__user-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
  line-height: 1.25;
}
.sb__conn-title,
.sb__user-name {
  font-weight: 550;
  font-size: var(--fs-sm);
}
.sb__conn-sub,
.sb__user-role {
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.sb__avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--text);
  color: var(--surface);
  font-size: 11px;
  font-weight: 650;
  flex-shrink: 0;
  letter-spacing: 0.02em;
}
.sb__user-chev {
  color: var(--text-3);
}
</style>
