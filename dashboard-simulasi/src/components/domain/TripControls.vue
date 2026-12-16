<script setup>
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { ArrowRight, Lock, LockOpen, Flag, ChevronDown, Play, ArrowUpRight, Snowflake, Check } from '@lucide/vue';
import UiButton from '../ui/UiButton.vue';
import UiMenu from '../ui/UiMenu.vue';
import UiSwitch from '../ui/UiSwitch.vue';
import UiTooltip from '../ui/UiTooltip.vue';
import UiEmpty from '../ui/UiEmpty.vue';
import ZoneStepper from './ZoneStepper.vue';
import TierBadge from './TierBadge.vue';
import CodeChip from './CodeChip.vue';
import { useFleet } from '../../stores/fleet.js';
import { useSettings } from '../../stores/settings.js';
import { useUi } from '../../stores/ui.js';
import { ZONES, ZONE_INFO, REASON_CODES } from '../../domain/constants.js';
import { ZONE_META } from '../../domain/uiMeta.js';
import { tripC2Threshold, sortedCodes } from '../../domain/rules.js';
import { fmtNum, fmtTimeShort } from '../../lib/format.js';
import { vt } from '../../lib/presentation.js';

const props = defineProps({ deviceId: { type: String, required: true } });
const fleet = useFleet();
const settings = useSettings();
const ui = useUi();
const router = useRouter();

const trip = computed(() => fleet.activeTrip(props.deviceId));
const nextZone = computed(() => {
  if (!trip.value) return null;
  const i = ZONES.indexOf(trip.value.zone);
  return i >= 0 && i < ZONES.length - 1 ? ZONES[i + 1] : null;
});
const zoneMenu = computed(() =>
  ZONES.map((z) => ({
    label: ZONE_INFO[z].label,
    desc: ZONE_INFO[z].hint,
    icon: ZONE_META[z].icon,
    checked: trip.value?.zone === z,
    disabled: trip.value?.zone === z,
    onSelect: () => setZone(z),
  })),
);
const blocker = computed(() => fleet.sealBlocker(trip.value));
const sealText = computed(() => {
  const t = trip.value;
  if (!t) return '';
  if (t.sealPendingAt) return 'Menunggu konfirmasi probe (telemetri sealed = 1)…';
  if (t.sealedAt) return `Aktif sejak ${fmtTimeShort(t.sealedAt)} · baseline ${fmtNum(t.baseline, 0)} g · ambang C2 ${fmtNum(tripC2Threshold(t), 0)} g`;
  return t.zone === 'VAULT' ? 'Belum di-seal. Pindah ke Preparasi, isi kaset, tutup, lalu Seal.' : t.zone === 'PREPARASI' ? 'Belum di-seal. Tutup kaset lalu tekan Seal.' : 'Trip berjalan tanpa seal: perubahan berat tidak bisa dinilai.';
});
const codes = computed(() => (trip.value ? sortedCodes(trip.value.codes) : []));
const breakdown = computed(() =>
  codes.value.map((c) => {
    const n = trip.value.codes[c];
    const w = settings.rules.weights[c] ?? 0;
    const count = c === 'C5' ? Math.min(n, settings.rules.c5MaxPerTrip) : 1;
    return { code: c, n, w, total: w * count, title: REASON_CODES[c]?.short };
  }),
);
const freeze = computed({
  get: () => !!trip.value?.freeze,
  set: (v) => {
    try {
      fleet.setFreeze(trip.value.id, v);
    } catch (err) {
      ui.toast({ tone: 'warning', title: 'Gagal mengubah jendela beku', detail: err.message });
    }
  },
});

function setZone(z) {
  try {
    fleet.setZone(trip.value.id, z);
  } catch (err) {
    ui.toast({ tone: 'warning', title: 'Zona tidak bisa diubah', detail: err.message });
  }
}
function seal() {
  try {
    const res = fleet.seal(trip.value.id);
    ui.toast({ tone: 'info', title: 'Perintah seal dikirim', detail: res?.queued ? 'Ditahan broker sampai probe tersambung' : 'Menunggu probe mengambil baseline berat' });
  } catch (err) {
    ui.toast({ tone: 'warning', title: 'Seal tidak bisa dijalankan', detail: err.message });
  }
}
async function closeTrip() {
  const t = trip.value;
  const early = t.zone !== 'ATM';
  const ok = await ui.ask({
    title: `Tutup trip ${t.id}?`,
    message: `${early ? `Trip belum sampai zona ATM (sekarang ${ZONE_INFO[t.zone].label}). ` : ''}Skor akhir ${t.score} (${{ low: 'Rendah', medium: 'Sedang', high: 'Tinggi' }[t.tier]}). Event setelah trip ditutup tidak dinilai lagi.`,
    confirmLabel: 'Tutup trip',
    tone: early ? 'danger' : 'default',
  });
  if (!ok) return;
  fleet.closeTrip(t.id);
  ui.toast({ tone: 'good', title: `Trip ${t.id} ditutup`, detail: `Skor akhir ${t.score}`, action: { label: 'Lihat', run: () => router.push(`/trip/${t.id}`) } });
}
</script>

<template>
  <div v-if="trip" class="tc">
    <div class="tc__head">
      <div class="tc__titles">
        <p class="tc__eyebrow">Trip berjalan</p>
        <h2 class="tc__id">
          <RouterLink :to="`/trip/${trip.id}`" class="mono">{{ trip.id }}</RouterLink>
          <TierBadge :tier="trip.tier" size="sm" />
        </h2>
        <p class="tc__route">{{ vt(trip.from) }} → {{ vt(trip.to) }} · {{ vt(trip.operator) }}</p>
      </div>
      <UiButton size="sm" variant="ghost" :icon-right="ArrowUpRight" :to="`/trip/${trip.id}`">Detail</UiButton>
    </div>

    <ZoneStepper :trip="trip" class="tc__stepper" />

    <div class="tc__actions">
      <div class="tc__zone">
        <UiButton v-if="nextZone" variant="primary" :icon-right="ArrowRight" @click="setZone(nextZone)">Zona {{ ZONE_INFO[nextZone].label }}</UiButton>
        <UiMenu :items="zoneMenu" align="start" :width="260">
          <UiButton :icon-right="ChevronDown" :aria-label="'Pilih zona'">{{ nextZone ? 'Zona lain' : 'Ubah zona' }}</UiButton>
        </UiMenu>
      </div>
      <UiTooltip :text="blocker && !trip.sealedAt ? blocker : ''" :disabled="!blocker || !!trip.sealedAt">
        <span class="tc__seal-wrap">
          <UiButton :icon="trip.sealedAt ? Check : Lock" :disabled="!!blocker" :loading="!!trip.sealPendingAt" @click="seal">{{ trip.sealedAt ? 'Seal ulang' : 'Seal' }}</UiButton>
        </span>
      </UiTooltip>
      <UiButton variant="ghost" :icon="Flag" class="tc__close" @click="closeTrip">Tutup trip</UiButton>
    </div>

    <div class="tc__rows">
      <div class="tc__row">
        <span class="tc__row-icon" :class="{ 'is-on': trip.sealedAt }"><component :is="trip.sealedAt ? Lock : LockOpen" :size="15" :stroke-width="1.9" /></span>
        <div class="tc__row-text">
          <p class="tc__row-label">Seal</p>
          <p class="tc__row-sub">{{ sealText }}</p>
        </div>
      </div>
      <div class="tc__row">
        <span class="tc__row-icon" :class="{ 'is-on': trip.freeze }"><Snowflake :size="15" :stroke-width="1.9" /></span>
        <div class="tc__row-text">
          <p class="tc__row-label">Jendela beku</p>
          <p class="tc__row-sub">{{ trip.freeze ? 'Aktif: gerakan dinilai C4 (+' + settings.rules.weights.C4 + ')' : 'Nonaktif: gerakan tidak dinilai' }}</p>
        </div>
        <UiSwitch v-model="freeze" aria-label="Jendela beku" />
      </div>
    </div>

    <div class="tc__score">
      <div class="tc__score-head">
        <p class="tc__row-label">Skor risiko</p>
        <p class="tc__score-num" :class="`is-${trip.tier}`">{{ trip.score }}<span>/100</span></p>
      </div>
      <div class="tc__score-bar" role="img" :aria-label="`Skor ${trip.score} dari 100`">
        <span class="tc__score-fill" :class="`is-${trip.tier}`" :style="{ width: Math.min(100, trip.score) + '%' }" />
        <span class="tc__tick" :style="{ left: settings.rules.tierMedium + '%' }"><small>{{ settings.rules.tierMedium }}</small></span>
        <span class="tc__tick" :style="{ left: settings.rules.tierHigh + '%' }"><small>{{ settings.rules.tierHigh }}</small></span>
      </div>
      <ul v-if="breakdown.length" class="tc__codes">
        <li v-for="b in breakdown" :key="b.code">
          <CodeChip :code="b.code" :count="b.n" />
          <span class="tc__code-title">{{ b.title }}</span>
          <span class="tc__code-w">+{{ b.total }}</span>
        </li>
        <li v-if="trip.rawScore > 100" class="tc__cap">Total {{ trip.rawScore }}, dibatasi 100</li>
      </ul>
      <p v-else class="tc__row-sub">Belum ada reason code. Skor = jumlah bobot kode unik, maksimal 100.</p>
    </div>
  </div>
  <UiEmpty v-else :icon="Play" title="Probe ini tidak sedang menjalani trip" description="Mulai trip agar event probe dinilai dengan aturan zona dan menghasilkan skor risiko.">
    <UiButton variant="primary" :icon="Play" @click="ui.openNewTrip(deviceId)">Mulai trip</UiButton>
  </UiEmpty>
</template>

<style scoped>
.tc {
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.tc__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.tc__eyebrow {
  font-size: var(--fs-xs);
  color: var(--text-3);
  font-weight: 550;
}
.tc__id {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--fs-lg);
  margin-top: 2px;
}
.tc__id a {
  color: var(--text);
}
.tc__route {
  margin-top: 2px;
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.tc__stepper {
  padding: 4px 0;
}
.tc__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.tc__zone {
  display: flex;
  gap: 6px;
}
.tc__seal-wrap {
  display: inline-flex;
}
.tc__close {
  margin-left: auto;
}
.tc__rows {
  display: grid;
  gap: 0;
  border: 1px solid var(--border);
  border-radius: var(--r);
}
.tc__row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 12px;
}
.tc__row + .tc__row {
  border-top: 1px solid var(--border);
}
.tc__row-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--surface-3);
  color: var(--text-3);
  flex-shrink: 0;
}
.tc__row-icon.is-on {
  background: var(--accent-soft);
  color: var(--accent-text);
}
.tc__row-text {
  flex: 1;
  min-width: 0;
}
.tc__row-label {
  font-weight: 550;
}
.tc__row-sub {
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.tc__score-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}
.tc__score-num {
  font-size: var(--fs-2xl);
  font-weight: 650;
  letter-spacing: -0.03em;
}
.tc__score-num span {
  font-size: var(--fs-sm);
  font-weight: 500;
  color: var(--text-3);
  letter-spacing: 0;
}
.tc__score-num.is-high {
  color: var(--critical-ink);
}
.tc__score-num.is-medium {
  color: var(--warning-ink);
}
.tc__score-bar {
  position: relative;
  height: 8px;
  margin: 8px 0 22px;
  border-radius: 4px;
  background: var(--surface-3);
}
.tc__score-fill {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: 4px;
  background: var(--good);
  transition: width var(--t-slow) var(--ease);
}
.tc__score-fill.is-medium {
  background: var(--warning);
}
.tc__score-fill.is-high {
  background: var(--critical);
}
.tc__tick {
  position: absolute;
  top: -2px;
  bottom: -2px;
  width: 2px;
  margin-left: -1px;
  background: var(--surface);
}
.tc__tick small {
  position: absolute;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  font-size: 10px;
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}
.tc__codes {
  display: grid;
  gap: 6px;
}
.tc__codes li {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--fs-sm);
}
.tc__code-title {
  flex: 1;
  color: var(--text-2);
}
.tc__code-w {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.tc__cap {
  justify-content: flex-end;
  color: var(--text-3);
  font-size: var(--fs-xs) !important;
}
@media (max-width: 639px) {
  .tc__close {
    margin-left: 0;
  }
}
</style>
