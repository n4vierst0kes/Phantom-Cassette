<script setup>
import { reactive, ref, computed, watch, inject, onBeforeUnmount } from 'vue';
import { RotateCcw, Save, Undo2, Cpu } from '@lucide/vue';
import UiInput from '../../components/ui/UiInput.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiBadge from '../../components/ui/UiBadge.vue';
import { useSettings } from '../../stores/settings.js';
import { useUi } from '../../stores/ui.js';
import { FIRMWARE_DEFAULTS, FIRMWARE_PARAMS, FIRMWARE_GROUPS, fwDisplay, fwStore, validateFirmware } from '../../domain/constants.js';
import { fmtNum } from '../../lib/format.js';

// Ambang firmware untuk probe virtual edisi simulasi. Pola sama dengan Aturan skor:
// draf, validasi, bilah simpan, dan penjaga navigasi bila ada perubahan belum disimpan.
defineOptions({ name: 'ThresholdsSection' });

const settings = useSettings();
const ui = useUi();
const unsaved = inject('settings-unsaved', {});

const savedValues = () => ({ ...FIRMWARE_DEFAULTS, ...settings.sim.firmware });
const toDraft = (values) => Object.fromEntries(FIRMWARE_PARAMS.map((p) => [p.key, fwDisplay(p, values[p.key])]));
const draft = reactive(toDraft(savedValues()));
const saved = computed(() => toDraft(savedValues()));
const defaults = toDraft(FIRMWARE_DEFAULTS);

/** Nilai simpan (ms, detik, pecahan) dari draf; nilai kosong/bukan angka dibiarkan NaN agar ditolak validasi. */
const stored = computed(() => Object.fromEntries(FIRMWARE_PARAMS.map((p) => [p.key, typeof draft[p.key] === 'number' ? fwStore(p, draft[p.key]) : NaN])));
const errors = computed(() => validateFirmware(stored.value));
const valid = computed(() => !Object.keys(errors.value).length);
const dirty = computed(() => FIRMWARE_PARAMS.some((p) => draft[p.key] !== saved.value[p.key]));
const isDefault = computed(() => FIRMWARE_PARAMS.every((p) => draft[p.key] === defaults[p.key]));
const customCount = computed(() => Object.keys(settings.sim.firmware || {}).length);
watch(dirty, (d) => (unsaved.ambang = d), { immediate: true });
// Nilai tersimpan berubah dari luar (Muat konfigurasi, Kembalikan bawaan): draf yang belum diubah ikut diperbarui.
watch(saved, (next, before) => {
  if (FIRMWARE_PARAMS.every((p) => draft[p.key] === before[p.key])) Object.assign(draft, next);
});
onBeforeUnmount(() => (unsaved.ambang = false));

const changed = (k) => draft[k] !== saved.value[k];
const fromDefault = (k) => draft[k] !== defaults[k];
const submitted = ref(false);
const perr = (k) => (submitted.value || changed(k) ? errors.value[k] : '');

const GROUP_DESC = {
  c1: 'Tutup dianggap terbuka bila reed terbuka atau cahaya di dalam kaset melewati ambang (konfirmasi BH1750).',
  c2: 'Dinilai setelah Seal, hanya saat kaset diam dan berat stabil.',
  gerak: 'MOTION dipakai untuk C4 (bergerak saat jendela beku aktif). SHOCK dipakai untuk C5.',
  sensor: 'Sensor yang gagal dibaca berturut-turut memicu SENSOR_FAIL.',
  jaringan: 'Periode kirim data, heartbeat mode Armed (juga batas C8 heartbeat hilang), keepalive untuk Last Will, dan antrean event.',
};
const groups = Object.entries(FIRMWARE_GROUPS).map(([key, label]) => ({ key, label, desc: GROUP_DESC[key], params: FIRMWARE_PARAMS.filter((p) => p.group === key) }));

// Contoh ambang C2 untuk baseline 1.000 g dan noise 1 g, dengan nilai draf (bila valid)
const c2Example = computed(() => {
  const v = valid.value ? stored.value : savedValues();
  return Math.max(v.c2Pct * 1000, v.c2NoiseFactor * 1, v.c2MinG);
});

function save() {
  submitted.value = true;
  if (!valid.value) {
    ui.toast({ tone: 'warning', title: 'Periksa kembali isian', detail: 'Ada nilai di luar rentang yang diizinkan' });
    return;
  }
  const used = settings.setFirmware(stored.value);
  Object.assign(draft, toDraft(savedValues()));
  submitted.value = false;
  const n = Object.keys(used).length;
  ui.toast({
    tone: 'good',
    title: 'Ambang probe virtual disimpan',
    detail: n ? `${fmtNum(n)} nilai berbeda dari firmware. Berlaku langsung untuk semua probe virtual.` : 'Semua nilai sama dengan firmware.',
  });
}
function discard() {
  Object.assign(draft, toDraft(savedValues()));
  submitted.value = false;
}
function fillDefaults() {
  Object.assign(draft, { ...defaults });
  ui.toast({ tone: 'info', title: 'Nilai firmware diisi', detail: 'Klik Simpan ambang untuk menerapkannya.' });
}
</script>

<template>
  <div class="set-section">
    <div class="callout callout--info">
      <Cpu :size="16" :stroke-width="2" aria-hidden="true" />
      <p>
        Ambang di halaman ini hanya dipakai probe virtual edisi simulasi. Firmware alat fisik dan Wokwi tidak berubah. Untuk memakai nilai hasil percobaan di alat,
        ubah konstanta dengan nama yang sama di <span class="mono">phantomcassette_probe.ino</span> (atau <span class="mono">sketch.ino</span>) lalu flash ulang.
        <template v-if="customCount"> Saat ini <strong>{{ fmtNum(customCount) }} nilai</strong> berbeda dari firmware.</template>
      </p>
    </div>

    <section v-for="g in groups" :key="g.key" class="set-card" :aria-labelledby="`fw-${g.key}`">
      <header class="set-card__head">
        <div>
          <h2 :id="`fw-${g.key}`" class="set-card__title">{{ g.label }}</h2>
          <p class="set-card__desc">
            {{ g.desc }}
            <template v-if="g.key === 'c2'">Contoh: baseline 1.000 g dan noise 1 g → ambang C2 <strong class="num">{{ fmtNum(c2Example, 1) }} g</strong>.</template>
          </p>
        </div>
      </header>
      <div class="set-card__body">
        <div v-for="p in g.params" :key="p.key" class="set-row">
          <div class="set-row__text">
            <p class="set-row__label th__label">
              {{ p.label }}
              <UiBadge v-if="settings.sim.firmware[p.key] !== undefined" size="sm" tone="warning">disesuaikan</UiBadge>
            </p>
            <p class="set-row__desc">{{ p.desc }} <span class="mono th__name">{{ p.name }}</span></p>
            <p v-if="perr(p.key)" class="th__err" role="alert">{{ perr(p.key) }}</p>
          </div>
          <div class="set-row__control th__control">
            <UiInput
              v-model="draft[p.key]"
              type="number"
              :min="p.min"
              :max="p.max"
              :step="p.step"
              inputmode="decimal"
              size="sm"
              :suffix="p.unit"
              class="th__num"
              :class="{ 'is-changed': changed(p.key) }"
              :invalid="!!perr(p.key)"
              :label="`${p.label} (${p.unit})`"
            />
            <span v-if="fromDefault(p.key)" class="th__hint">firmware {{ fmtNum(defaults[p.key], p.step < 1 ? 2 : 0) }}</span>
          </div>
        </div>
      </div>
    </section>

    <div class="save-bar" :class="{ 'is-dirty': dirty }" role="region" aria-label="Simpan ambang">
      <span v-if="dirty" class="save-bar__note">Perubahan belum disimpan</span>
      <span v-else class="save-bar__note">Ambang tersimpan berlaku langsung untuk semua probe virtual.</span>
      <span class="grow" />
      <UiButton variant="ghost" :icon="RotateCcw" :disabled="isDefault" @click="fillDefaults">Isi nilai firmware</UiButton>
      <UiButton v-if="dirty" :icon="Undo2" @click="discard">Batalkan</UiButton>
      <UiButton variant="primary" :icon="Save" :disabled="!dirty" @click="save">Simpan ambang</UiButton>
    </div>
  </div>
</template>

<style scoped>
.th__label {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.th__name {
  font-size: var(--fs-2xs);
  color: var(--text-3);
  white-space: nowrap;
}
.th__control {
  flex-direction: column;
  align-items: flex-end;
  gap: 3px;
}
.th__num {
  width: 140px;
}
.th__num.is-changed :deep(.control),
.th__num.is-changed.control {
  border-color: var(--warning);
}
.th__hint {
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.th__err {
  margin-top: 4px;
  font-size: var(--fs-xs);
  color: var(--critical-ink);
}
.save-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 10px 12px 10px 16px;
  border-radius: var(--r-lg);
  border: 1px solid var(--border);
  background: var(--surface-2);
  transition:
    background var(--t) var(--ease),
    box-shadow var(--t) var(--ease),
    border-color var(--t) var(--ease);
}
.save-bar .grow {
  flex: 1;
}
.save-bar__note {
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.save-bar.is-dirty {
  position: sticky;
  bottom: 12px;
  z-index: 5;
  background: var(--surface);
  border-color: var(--warning);
  box-shadow: var(--shadow-pop);
}
.save-bar.is-dirty .save-bar__note {
  color: var(--warning-ink);
  font-weight: 550;
}
@media (max-width: 639px) {
  .th__control {
    align-items: flex-start;
  }
}
</style>
