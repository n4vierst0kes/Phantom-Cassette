<script setup>
import { computed } from 'vue';
import { PackageOpen, Package, Scale, Move, ShieldAlert, ShieldCheck, Sun, Cpu } from '@lucide/vue';
import { useFleet } from '../../stores/fleet.js';
import { c2Threshold } from '../../domain/rules.js';
import { FIRMWARE, SENSORS } from '../../domain/constants.js';
import { fmtNum, fmtSigned } from '../../lib/format.js';

const props = defineProps({ deviceId: { type: String, required: true } });
const fleet = useFleet();
const dev = computed(() => fleet.devices[props.deviceId]);
const t = computed(() => dev.value?.t ?? null);
const trip = computed(() => fleet.activeTrip(props.deviceId));
const fresh = computed(() => dev.value?.status === 'online');

const tiles = computed(() => {
  const x = t.value;
  const tr = trip.value;
  const out = [];
  const lidOpen = !!dev.value?.lid;
  const zoneOk = tr?.zone === 'PREPARASI';
  out.push({
    key: 'lid',
    label: 'Tutup kaset',
    icon: lidOpen ? PackageOpen : Package,
    value: lidOpen ? 'Terbuka' : 'Tertutup',
    sub: x ? `reed ${x.reed ? 'terbuka' : 'tertutup'} · ${fmtNum(x.lux, 0)} lx` : 'menunggu telemetri',
    tone: lidOpen ? (tr && !zoneOk ? 'critical' : 'neutral-on') : 'ok',
    note: lidOpen && tr && !zoneOk ? 'C1 bila terbuka di luar Preparasi' : lidOpen && zoneOk ? 'Diizinkan di Preparasi' : '',
  });
  let wSub = 'belum di-seal';
  let wTone = 'ok';
  if (x?.g == null && x?.cal === 0) {
    wSub = 'belum dikalibrasi: tare lalu cal <gram> di Serial Monitor';
    wTone = 'neutral-on';
  } else if (x?.g == null) {
    wSub = x ? 'HX711 gagal dibaca' : 'menunggu telemetri';
    wTone = x ? 'critical' : 'ok';
  } else if (tr?.sealedAt && tr.baseline != null) {
    const d = x.g - tr.baseline;
    const thr = c2Threshold(tr.baseline, tr.noise);
    wSub = `Δ ${fmtSigned(d, 0)} g dari baseline · ambang ±${fmtNum(thr, 0)} g`;
    if (Math.abs(d) > thr) wTone = zoneOk ? 'neutral-on' : 'critical';
  }
  out.push({ key: 'w', label: 'Berat isi', icon: Scale, value: x?.g == null ? (x?.cal === 0 ? 'Belum kalibrasi' : '–') : `${fmtNum(x.g, 0)} g`, sub: wSub, tone: wTone });
  const dev1 = x?.amag != null ? Math.abs(x.amag - 1) : null;
  const moving = dev1 != null && dev1 > FIRMWARE.motionG;
  out.push({
    key: 'a',
    label: 'Gerakan',
    icon: Move,
    value: x?.amag == null ? '–' : `${fmtNum(x.amag, 2)} g`,
    sub: x?.amag == null ? (x ? 'MPU6050 gagal dibaca' : 'menunggu telemetri') : moving ? `bergerak (deviasi ${fmtNum(dev1, 2)} g)` : 'diam (deviasi ≤ 0,10 g)',
    tone: x && x.amag == null ? 'critical' : moving ? (tr?.freeze ? 'critical' : 'neutral-on') : 'ok',
    note: moving && tr?.freeze ? 'C4: jendela beku aktif' : '',
  });
  out.push({
    key: 'tamper',
    label: 'Kompartemen probe',
    icon: x?.tamper ? ShieldAlert : ShieldCheck,
    value: x ? (x.tamper ? 'Terbuka' : 'Tertutup') : '–',
    sub: x?.tamper ? 'Saklar tamper terbuka (C7)' : 'Saklar tamper tertekan',
    tone: x?.tamper ? 'critical' : 'ok',
  });
  out.push({
    key: 'lux',
    label: 'Cahaya (BH1750)',
    icon: Sun,
    value: x?.lux == null ? '–' : `${fmtNum(x.lux, 1)} lx`,
    sub: `ambang terbuka ${FIRMWARE.luxOpen} lx, histeresis ${FIRMWARE.luxHyst} lx`,
    tone: x?.lux != null && x.lux >= FIRMWARE.luxOpen ? 'neutral-on' : 'ok',
  });
  const recentFaults = Object.entries(dev.value?.faults || {}).filter(([, at]) => Date.now() - at < 30 * 60e3);
  out.push({
    key: 'sens',
    label: 'Kesehatan sensor',
    icon: Cpu,
    value: recentFaults.length ? `${recentFaults.length} gagal` : '3/3 terbaca',
    sub: recentFaults.length ? recentFaults.map(([s]) => SENSORS[s] ?? s).join(', ') : 'MPU6050, HX711, BH1750',
    tone: recentFaults.length ? 'critical' : 'ok',
  });
  return out;
});
</script>

<template>
  <ul class="st" :class="{ 'is-stale': !fresh }">
    <li v-for="tile in tiles" :key="tile.key" class="st__tile" :class="`tone-${tile.tone}`">
      <div class="st__top">
        <span class="st__label">{{ tile.label }}</span>
        <component :is="tile.icon" :size="15" :stroke-width="1.9" class="st__icon" aria-hidden="true" />
      </div>
      <p class="st__value">{{ tile.value }}</p>
      <p class="st__sub">{{ tile.sub }}</p>
      <p v-if="tile.note" class="st__note">{{ tile.note }}</p>
    </li>
  </ul>
</template>

<style scoped>
.st {
  display: grid;
  height: 100%;
  grid-auto-rows: 1fr;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1px;
  background: var(--border);
  border: 1px solid var(--border);
  border-radius: var(--r);
  overflow: hidden;
}
.st__tile {
  position: relative;
  background: var(--surface);
  padding: 12px 13px;
  min-width: 0;
  transition: background var(--t) var(--ease);
}
.st__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.st__label {
  font-size: var(--fs-sm);
  color: var(--text-2);
  font-weight: 500;
}
.st__icon {
  color: var(--text-3);
}
.st__value {
  margin-top: 4px;
  font-size: var(--fs-xl);
  font-weight: 600;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}
.st__sub {
  margin-top: 1px;
  font-size: var(--fs-xs);
  color: var(--text-3);
  overflow: hidden;
  text-overflow: ellipsis;
}
.st__note {
  margin-top: 4px;
  font-size: var(--fs-xs);
  font-weight: 550;
}
.tone-critical {
  background: var(--critical-soft);
}
.tone-critical .st__value,
.tone-critical .st__icon,
.tone-critical .st__note {
  color: var(--critical-ink);
}
.tone-neutral-on .st__icon {
  color: var(--accent-text);
}
.tone-neutral-on .st__note {
  color: var(--text-2);
}
.is-stale .st__value {
  color: var(--text-2);
}
@media (max-width: 1100px) {
  .st {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (max-width: 639px) {
  .st {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
