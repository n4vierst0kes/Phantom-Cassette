<script setup>
import { ref, computed, watch } from 'vue';
import { useRouter } from 'vue-router';
import { Activity, Play, Scale, Radio, Moon, RotateCw, Trash2, Pencil, ArrowUpRight, CircleCheck, Unplug } from '@lucide/vue';
import UiModal from '../ui/UiModal.vue';
import UiButton from '../ui/UiButton.vue';
import UiBadge from '../ui/UiBadge.vue';
import UiField from '../ui/UiField.vue';
import UiInput from '../ui/UiInput.vue';
import UiTextarea from '../ui/UiTextarea.vue';
import UiRelTime from '../ui/UiRelTime.vue';
import UiEmpty from '../ui/UiEmpty.vue';
import StatusPill from './StatusPill.vue';
import SignalBars from './SignalBars.vue';
import BatteryIndicator from './BatteryIndicator.vue';
import ZoneStepper from './ZoneStepper.vue';
import ScoreMeter from './ScoreMeter.vue';
import TierBadge from './TierBadge.vue';
import EventFeed from './EventFeed.vue';
import { useFleet } from '../../stores/fleet.js';
import { useUi } from '../../stores/ui.js';
import { MODE_META } from '../../domain/uiMeta.js';
import { SENSORS } from '../../domain/constants.js';
import { fmtNum, fmtUptime, fmtDateTime } from '../../lib/format.js';
import { presentation, vt, vfw } from '../../lib/presentation.js';

const fleet = useFleet();
const ui = useUi();
const router = useRouter();
const open = computed({ get: () => !!ui.deviceDrawer, set: (v) => !v && (ui.deviceDrawer = null) });
const dev = computed(() => (ui.deviceDrawer ? fleet.devices[ui.deviceDrawer] : null));
const trip = computed(() => (dev.value ? fleet.activeTrip(dev.value.id) : null));
const editing = ref(false);
const form = ref({ name: '', depot: '', notes: '' });

watch(
  () => ui.deviceDrawer,
  () => (editing.value = false),
);
const recent = computed(() => {
  if (!dev.value) return [];
  const out = [];
  const ev = fleet.events;
  for (let i = ev.length - 1; i >= 0 && out.length < 8; i--) if (ev[i].deviceId === dev.value.id) out.push(ev[i]);
  return out;
});
const faults = computed(() => Object.entries(dev.value?.faults || {}).sort((a, b) => b[1] - a[1]));
const t = computed(() => dev.value?.t);
const stale = computed(() => dev.value?.status !== 'online');

function startEdit() {
  form.value = { name: dev.value.name, depot: vt(dev.value.depot), notes: dev.value.notes };
  editing.value = true;
}
function saveEdit() {
  const name = form.value.name.trim();
  if (!name) return;
  fleet.updateDevice(dev.value.id, { name, depot: form.value.depot.trim() || '–', notes: form.value.notes.trim() });
  editing.value = false;
  ui.toast({ tone: 'good', title: 'Data probe disimpan' });
}

async function cmd(c) {
  const id = dev.value.id;
  if (c === 'reboot') {
    const ok = await ui.ask({ title: `Reboot ${id}?`, message: 'Probe memulai ulang, sesi MQTT tersambung lagi dalam beberapa detik. Antrean event di RTC hilang bila daya ikut terputus.', confirmLabel: 'Reboot' });
    if (!ok) return;
  }
  if (c === 'tare' && trip.value?.sealedAt) {
    const ok = await ui.ask({ title: 'Tare menghapus seal', message: 'Baseline berat di probe ikut dihapus. Jalankan Seal lagi di zona Preparasi setelah tare.', confirmLabel: 'Tare' });
    if (!ok) return;
  }
  try {
    const res = fleet.command(id, c);
    if (res?.ok === false && !res.queued) ui.toast({ tone: 'warning', title: `Perintah "${c}" ditolak`, detail: res.reason });
    else ui.toast({ tone: res?.queued ? 'info' : 'good', title: `Perintah "${c}" dikirim ke ${id}`, detail: res?.queued ? 'Ditahan broker sampai probe tersambung (QoS 1, sesi persisten)' : `Topik ${fleet.source === 'mqtt' || presentation.video ? '' : '(simulasi) '}pc/${id}/cmd` });
  } catch (err) {
    ui.toast({ tone: 'warning', title: 'Perintah gagal', detail: err.message });
  }
}
async function remove() {
  const id = dev.value.id;
  const ok = await ui.ask({ title: `Hapus ${id}?`, message: 'Probe dihapus dari daftar. Riwayat trip dan event tetap tersimpan. Bila probe masih mengirim pesan, ia akan terdeteksi lagi.', confirmLabel: 'Hapus probe', tone: 'danger' });
  if (!ok) return;
  try {
    fleet.removeDevice(id);
    ui.deviceDrawer = null;
    ui.toast({ tone: 'good', title: `${id} dihapus` });
  } catch (err) {
    ui.toast({ tone: 'warning', title: 'Tidak bisa menghapus', detail: err.message });
  }
}
function goLive() {
  const id = dev.value.id;
  ui.deviceDrawer = null;
  router.push(`/live/${id}`);
}
function goTrip() {
  const id = trip.value.id;
  ui.deviceDrawer = null;
  router.push(`/trip/${id}`);
}
function newTrip() {
  const id = dev.value.id;
  ui.deviceDrawer = null;
  ui.openNewTrip(id);
}
</script>

<template>
  <UiModal v-model:open="open" drawer :width="480" :title="dev ? dev.name : 'Probe'">
    <template #header>
      <template v-if="dev">
        <p class="pd__eyebrow mono">{{ dev.id }}</p>
        <h2 class="sheet-title">{{ dev.name }}</h2>
        <div class="pd__badges">
          <StatusPill :status="dev.status" />
          <UiBadge v-if="dev.mode" :icon="MODE_META[dev.mode]?.icon">{{ MODE_META[dev.mode]?.label }}</UiBadge>
          <UiBadge v-if="dev.discovered" tone="accent">Terdeteksi otomatis</UiBadge>
        </div>
      </template>
    </template>

    <template v-if="dev">
      <dl class="pd__stats">
        <div><dt>Terakhir terlihat</dt><dd><UiRelTime :t="dev.lastSeenAt" /></dd></div>
        <div><dt>Uptime</dt><dd class="num">{{ t?.up != null ? fmtUptime(t.up) : '–' }}</dd></div>
        <div><dt>Daya</dt><dd><BatteryIndicator :mv="t?.bat ?? null" :has-battery="dev.hasBattery" /></dd></div>
        <div><dt>Sinyal Wi-Fi</dt><dd><SignalBars :rssi="t?.rssi ?? null" :stale="stale" show-value /></dd></div>
        <div><dt>Firmware</dt><dd class="mono">{{ vfw(dev.fw) }}</dd></div>
        <div><dt>Depo</dt><dd>{{ vt(dev.depot) }}</dd></div>
      </dl>

      <section class="pd__section">
        <h3 class="section-title">Trip</h3>
        <div v-if="trip" class="pd__trip">
          <div class="pd__trip-head">
            <button type="button" class="link-btn mono" @click="goTrip">{{ trip.id }}</button>
            <TierBadge :tier="trip.tier" size="sm" />
          </div>
          <p class="pd__trip-route">{{ vt(trip.from) }} → {{ vt(trip.to) }}</p>
          <ZoneStepper :trip="trip" />
          <div class="pd__trip-score">
            <span class="muted">Skor risiko</span>
            <ScoreMeter :score="trip.score" :tier="trip.tier" />
          </div>
        </div>
        <UiEmpty v-else compact title="Tidak ada trip berjalan" description="Mulai trip untuk menilai event probe ini.">
          <UiButton size="sm" :icon="Play" @click="newTrip">Mulai trip</UiButton>
        </UiEmpty>
      </section>

      <section class="pd__section">
        <h3 class="section-title">Pembacaan terakhir <span v-if="t" class="pd__at">· <UiRelTime :t="t.at" /></span></h3>
        <dl v-if="t" class="pd__read">
          <div><dt>Tutup kaset</dt><dd :class="{ 'is-alert': t.lid }">{{ t.lid ? 'Terbuka' : 'Tertutup' }}</dd></div>
          <div><dt>Reed</dt><dd>{{ t.reed ? 'Terbuka' : 'Tertutup' }}</dd></div>
          <div><dt>Cahaya</dt><dd class="num">{{ fmtNum(t.lux, 1) }} lx</dd></div>
          <div><dt>Berat</dt><dd class="num">{{ t.g == null ? (t.cal === 0 ? 'belum dikalibrasi' : 'gagal baca') : fmtNum(t.g, 1) + ' g' }}</dd></div>
          <div><dt>Akselerasi |a|</dt><dd class="num">{{ t.amag == null ? '–' : fmtNum(t.amag, 2) + ' g' }}</dd></div>
          <div><dt>Tamper</dt><dd :class="{ 'is-alert': t.tamper }">{{ t.tamper ? 'Terbuka' : 'Tertutup' }}</dd></div>
          <div><dt>Seal</dt><dd>{{ t.sealed ? 'Aktif' : 'Tidak aktif' }}</dd></div>
          <div><dt>Seq telemetri</dt><dd class="num">{{ t.seq ?? '–' }}</dd></div>
        </dl>
        <p v-else class="faint">Belum ada telemetri dari probe ini.</p>
        <div class="pd__health">
          <template v-if="faults.length">
            <p v-for="[s, at] in faults" :key="s" class="pd__fault"><Unplug :size="14" :stroke-width="2" /> {{ SENSORS[s] ?? s }} gagal dibaca · {{ fmtDateTime(at) }}</p>
          </template>
          <p v-else class="pd__ok"><CircleCheck :size="14" :stroke-width="2" /> Tidak ada sensor yang gagal tercatat</p>
        </div>
      </section>

      <section class="pd__section">
        <h3 class="section-title">Perintah ke probe</h3>
        <div class="pd__cmds">
          <UiButton size="sm" :icon="Scale" @click="cmd('tare')">Tare</UiButton>
          <UiButton size="sm" :icon="Radio" :disabled="dev.mode === 'live' && dev.status === 'online'" @click="cmd('mode live')">Mode live</UiButton>
          <UiButton size="sm" :icon="Moon" :disabled="dev.mode === 'armed'" @click="cmd('mode armed')">Mode armed</UiButton>
          <UiButton size="sm" :icon="RotateCw" @click="cmd('reboot')">Reboot</UiButton>
        </div>
        <p class="field__hint">Seal dijalankan dari trip (zona Preparasi). Perintah lain ditolak firmware.</p>
      </section>

      <section class="pd__section">
        <div class="pd__section-head">
          <h3 class="section-title">Data perangkat</h3>
          <button v-if="!editing" type="button" class="link-btn pd__edit" @click="startEdit"><Pencil :size="13" /> Ubah</button>
        </div>
        <form v-if="editing" class="pd__form" @submit.prevent="saveEdit">
          <UiField label="Nama tampilan" for="pd-name" :error="!form.name.trim() ? 'Nama wajib diisi' : ''">
            <UiInput id="pd-name" v-model="form.name" maxlength="40" />
          </UiField>
          <UiField label="Depo / lokasi" for="pd-depot">
            <UiInput id="pd-depot" v-model="form.depot" maxlength="60" />
          </UiField>
          <UiField label="Catatan" for="pd-notes" optional>
            <UiTextarea id="pd-notes" v-model="form.notes" :rows="2" maxlength="200" />
          </UiField>
          <div class="pd__form-actions">
            <UiButton size="sm" variant="ghost" @click="editing = false">Batal</UiButton>
            <UiButton size="sm" variant="primary" type="submit" :disabled="!form.name.trim()">Simpan</UiButton>
          </div>
        </form>
        <dl v-else class="dl">
          <dt>Catatan</dt>
          <dd>{{ dev.notes || '–' }}</dd>
          <dt>Event diterima</dt>
          <dd class="num">{{ fmtNum(dev.eventsTotal) }}</dd>
          <dt>Seq ganda dibuang</dt>
          <dd class="num">{{ fmtNum(dev.dupDropped) }}</dd>
          <dt>Last Will usang diabaikan</dt>
          <dd class="num">{{ fmtNum(dev.staleWills) }}</dd>
        </dl>
      </section>

      <section class="pd__section pd__section--flush">
        <h3 class="section-title pd__pad">Event terbaru</h3>
        <EventFeed v-if="recent.length" :events="recent" :show-probe="false" dense />
        <p v-else class="faint pd__pad">Belum ada event.</p>
      </section>

      <section class="pd__section">
        <UiButton variant="ghost" size="sm" :icon="Trash2" class="pd__danger" :disabled="!!trip" @click="remove">Hapus probe</UiButton>
        <p v-if="trip" class="field__hint">Tutup trip berjalan sebelum menghapus probe.</p>
      </section>
    </template>

    <template #footer>
      <UiButton v-if="dev && !trip" :icon="Play" @click="newTrip">Mulai trip</UiButton>
      <UiButton v-if="trip" :icon="ArrowUpRight" @click="goTrip">Buka trip</UiButton>
      <UiButton variant="primary" :icon="Activity" @click="goLive">Pantau langsung</UiButton>
    </template>
  </UiModal>
</template>

<style scoped>
.pd__eyebrow {
  font-size: 11.5px;
  color: var(--text-3);
  margin-bottom: 2px;
}
.pd__badges {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 8px;
}
.pd__stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1px;
  background: var(--border);
  border: 1px solid var(--border);
  border-radius: var(--r);
  overflow: hidden;
}
.pd__stats > div {
  background: var(--surface);
  padding: 10px 12px;
  min-width: 0;
}
.pd__stats dt {
  font-size: var(--fs-xs);
  color: var(--text-3);
  margin-bottom: 3px;
}
.pd__stats dd {
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pd__section {
  margin-top: 22px;
}
.pd__section--flush {
  margin-left: -20px;
  margin-right: -20px;
}
.pd__pad {
  padding: 0 20px;
}
.pd__section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}
.pd__edit {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--fs-sm);
}
.pd__at {
  text-transform: none;
  letter-spacing: 0;
  font-weight: 450;
}
.pd__trip {
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: var(--r);
  display: grid;
  gap: 12px;
}
.pd__trip-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.pd__trip-route {
  margin-top: -8px;
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.pd__trip-score {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 10px;
  border-top: 1px solid var(--hairline);
  font-size: var(--fs-sm);
}
.pd__read {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 16px;
  font-size: var(--fs-base);
}
.pd__read > div {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--hairline);
}
.pd__read dt {
  color: var(--text-2);
}
.pd__read dd {
  font-weight: 500;
}
.pd__read dd.is-alert {
  color: var(--critical-ink);
}
.pd__health {
  margin-top: 12px;
  font-size: var(--fs-sm);
}
.pd__fault,
.pd__ok {
  display: flex;
  align-items: center;
  gap: 6px;
}
.pd__fault {
  color: var(--critical-ink);
}
.pd__ok {
  color: var(--good-ink);
}
.pd__cmds {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}
.pd__form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 12px;
}
.pd__danger {
  color: var(--critical-ink);
  margin-left: -10px;
}
</style>
