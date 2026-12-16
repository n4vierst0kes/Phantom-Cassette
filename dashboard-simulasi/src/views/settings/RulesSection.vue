<script setup>
import { reactive, ref, computed, watch, inject, onBeforeUnmount } from 'vue';
import { RotateCcw, Save, Undo2, Cpu, Info } from '@lucide/vue';
import UiInput from '../../components/ui/UiInput.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiBadge from '../../components/ui/UiBadge.vue';
import CodeChip from '../../components/domain/CodeChip.vue';
import ScoreMeter from '../../components/domain/ScoreMeter.vue';
import TierBadge from '../../components/domain/TierBadge.vue';
import { useSettings } from '../../stores/settings.js';
import { useFleet } from '../../stores/fleet.js';
import { useUi } from '../../stores/ui.js';
import { REASON_CODES, ACTIVE_CODES, DEFAULT_RULES, FIRMWARE, TIERS } from '../../domain/constants.js';
import { scoreOf, tierOf } from '../../domain/rules.js';
import { TIER_META } from '../../domain/uiMeta.js';
import { fmtNum, fmtMax } from '../../lib/format.js';
import { presentation } from '../../lib/presentation.js';

defineOptions({ name: 'RulesSection' });

const settings = useSettings();
const fleet = useFleet();
const ui = useUi();
const unsaved = inject('settings-unsaved', {});

const clone = (o) => JSON.parse(JSON.stringify(o));
const draft = reactive(clone(settings.rules));
const ROWS = [...ACTIVE_CODES.slice(0, 5), 'C6', ...ACTIVE_CODES.slice(5)];

// ------------------------------------------------------------ validasi
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const errors = computed(() => {
  const e = {};
  for (const c of ACTIVE_CODES) {
    const v = draft.weights[c];
    if (!isInt(v) || v < 0 || v > 100) e[c] = 'Bilangan bulat 0–100';
  }
  if (!isInt(draft.tierMedium) || draft.tierMedium < 1 || draft.tierMedium > 99) e.tierMedium = 'Bilangan bulat 1–99';
  if (!isInt(draft.tierHigh) || draft.tierHigh < 2 || draft.tierHigh > 100) e.tierHigh = 'Bilangan bulat 2–100';
  else if (!e.tierMedium && draft.tierHigh <= draft.tierMedium) e.tierHigh = `Harus lebih besar dari ambang Sedang (${draft.tierMedium})`;
  if (!isInt(draft.c5MaxPerTrip) || draft.c5MaxPerTrip < 1 || draft.c5MaxPerTrip > 5) e.c5MaxPerTrip = 'Bilangan bulat 1–5';
  if (!isInt(draft.checkpointToleranceMin) || draft.checkpointToleranceMin < 0 || draft.checkpointToleranceMin > 60) e.checkpointToleranceMin = 'Bilangan bulat 0–60';
  if (!isInt(draft.heartbeatMissFactor) || draft.heartbeatMissFactor < 1 || draft.heartbeatMissFactor > 10) e.heartbeatMissFactor = 'Bilangan bulat 1–10';
  return e;
});
const valid = computed(() => !Object.keys(errors.value).length);
const dirty = computed(() => JSON.stringify(draft) !== JSON.stringify(settings.rules));
const isDefault = computed(() => JSON.stringify(draft) === JSON.stringify(DEFAULT_RULES));
watch(dirty, (d) => (unsaved.aturan = d), { immediate: true });
// Aturan berubah dari luar (Muat konfigurasi di Pengaturan simulator): draf yang belum diubah ikut diperbarui.
watch(
  () => JSON.stringify(settings.rules),
  (next, before) => {
    if (JSON.stringify(draft) === before) Object.assign(draft, JSON.parse(next));
  },
);
onBeforeUnmount(() => (unsaved.aturan = false));

const changed = (c) => draft.weights[c] !== settings.rules.weights[c];
const fromDefault = (c) => draft.weights[c] !== DEFAULT_RULES.weights[c];

// ------------------------------------------------------- pratinjau skor
const sample = reactive({ C1: 0, C2: 0, C3: 0, C4: 0, C5: 2, C7: 0, C8: 0, C9: 0 });
sample.C1 = 1;
function toggleSample(c) {
  const max = c === 'C5' ? Math.max(1, draft.c5MaxPerTrip || 1) : 1;
  sample[c] = sample[c] >= max ? 0 : sample[c] + 1;
}
const sampleCodes = computed(() => Object.fromEntries(Object.entries(sample).filter(([, n]) => n > 0)));
const previewRules = computed(() => (valid.value ? draft : settings.rules));
const preview = computed(() => {
  const r = previewRules.value;
  const { raw, score } = scoreOf(sampleCodes.value, r);
  return { raw, score, tier: tierOf(score, r) };
});
const previewSaved = computed(() => {
  const { score } = scoreOf(sampleCodes.value, settings.rules);
  return { score, tier: tierOf(score, settings.rules) };
});

// Skala tier 0–100
const scale = computed(() => {
  const m = valid.value ? draft.tierMedium : settings.rules.tierMedium;
  const h = valid.value ? draft.tierHigh : settings.rules.tierHigh;
  return [
    { key: 'low', from: 0, to: m, label: `${TIERS.low.label} · 0–${m - 1}` },
    { key: 'medium', from: m, to: h, label: `${TIERS.medium.label} · ${m}–${h - 1}` },
    { key: 'high', from: h, to: 100, label: `${TIERS.high.label} · ${h}–100` },
  ];
});
const affected = computed(() => fleet.activeTrips.length);

// ---------------------------------------------------------------- aksi
const submitted = ref(false);
function save() {
  submitted.value = true;
  if (!valid.value) {
    ui.toast({ tone: 'warning', title: 'Periksa kembali isian', detail: 'Ada nilai di luar rentang yang diizinkan' });
    return;
  }
  const before = new Map(fleet.activeTrips.map((t) => [t.id, t.score]));
  settings.setRules(draft);
  fleet.recomputeActive();
  const moved = fleet.activeTrips.filter((t) => before.get(t.id) !== t.score).length;
  submitted.value = false;
  ui.toast({
    tone: 'good',
    title: 'Aturan skor disimpan',
    detail: affected.value ? `${fmtNum(affected.value)} trip berjalan dihitung ulang, ${fmtNum(moved)} berubah skor. Trip selesai tidak diubah.` : 'Berlaku untuk event berikutnya.',
  });
}
function discard() {
  Object.assign(draft, clone(settings.rules));
  submitted.value = false;
}
function fillDefaults() {
  Object.assign(draft, clone(DEFAULT_RULES));
  ui.toast({ tone: 'info', title: 'Nilai bawaan diisi', detail: 'Klik Simpan aturan untuk menerapkannya.' });
}
const err = (k) => (submitted.value || draft[k] !== settings.rules[k] ? errors.value[k] : '');
const fwCustom = computed(() => Object.keys(settings.sim.firmware || {}).length > 0);
const werr = (c) => (submitted.value || changed(c) ? errors.value[c] : '');
</script>

<template>
  <div class="set-section">
    <section class="set-card" aria-labelledby="rules-weights">
      <header class="set-card__head">
        <div>
          <h2 id="rules-weights" class="set-card__title">Bobot reason code</h2>
          <p class="set-card__desc">
            Skor trip = jumlah bobot kode unik, maksimal 100 (Proposal Revisi 2, 4.3.2). Bobot C7–C9 masih usulan dan bisa diubah setelah disepakati tim.
          </p>
        </div>
      </header>
      <div class="set-card__body set-card__body--flush">
        <table class="rw">
          <thead>
            <tr>
              <th scope="col">Kode</th>
              <th scope="col">Kondisi</th>
              <th scope="col" class="rw__src hide-mobile">Sumber</th>
              <th scope="col" class="rw__w">Bobot</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in ROWS" :key="c" :class="{ 'is-reserved': REASON_CODES[c].reserved }">
              <td><CodeChip :code="c" :counted="!REASON_CODES[c].reserved" /></td>
              <td>
                <span class="rw__title">
                  {{ REASON_CODES[c].title }}
                  <UiBadge v-if="REASON_CODES[c].proposed" size="sm" tone="neutral">usulan</UiBadge>
                </span>
                <span v-if="c === 'C5'" class="rw__sub">Dihitung maksimal {{ draft.c5MaxPerTrip || '–' }}× per trip</span>
                <span v-else-if="!REASON_CODES[c].reserved" class="rw__sub">Dihitung sekali per trip</span>
                <span v-else class="rw__sub">Belum didefinisikan; tidak dinilai</span>
              </td>
              <td class="rw__src hide-mobile">{{ REASON_CODES[c].source ?? '–' }}</td>
              <td class="rw__w">
                <template v-if="!REASON_CODES[c].reserved">
                  <UiInput
                    v-model="draft.weights[c]"
                    type="number"
                    :min="0"
                    :max="100"
                    :step="1"
                    inputmode="numeric"
                    size="sm"
                    class="set-num rw__input"
                    :class="{ 'is-changed': changed(c) }"
                    :invalid="!!werr(c)"
                    :label="`Bobot ${c}`"
                  />
                  <span v-if="werr(c)" class="rw__err" role="alert">{{ werr(c) }}</span>
                  <span v-else-if="fromDefault(c)" class="rw__hint">bawaan {{ DEFAULT_RULES.weights[c] }}</span>
                </template>
                <span v-else class="faint">–</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="set-card" aria-labelledby="rules-tier">
      <header class="set-card__head">
        <div>
          <h2 id="rules-tier" class="set-card__title">Tier risiko dan batas waktu</h2>
          <p class="set-card__desc">Tier menentukan tindakan: Rendah dicatat, Sedang dicermati, Tinggi membuat alert yang wajib di-acknowledge (4.3.3).</p>
        </div>
      </header>
      <div class="set-card__body">
        <div class="tier-scale" role="img" :aria-label="scale.map((s) => s.label).join(', ')">
          <div v-for="s in scale" :key="s.key" class="tier-scale__seg" :class="`is-${s.key}`" :style="{ flexGrow: Math.max(1, s.to - s.from) }">
            <span class="tier-scale__bar" />
            <span class="tier-scale__label"><component :is="TIER_META[s.key].icon" :size="13" :stroke-width="2" aria-hidden="true" />{{ s.label }}</span>
          </div>
        </div>

        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Ambang tier Sedang</p>
            <p class="set-row__desc">Skor mulai dari nilai ini masuk tier Sedang.</p>
            <p v-if="err('tierMedium')" class="rw__err" role="alert">{{ err('tierMedium') }}</p>
          </div>
          <div class="set-row__control">
            <UiInput v-model="draft.tierMedium" type="number" :min="1" :max="99" size="sm" class="set-num" :invalid="!!err('tierMedium')" label="Ambang tier Sedang" />
          </div>
        </div>
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Ambang tier Tinggi</p>
            <p class="set-row__desc">Skor mulai dari nilai ini membuat alert.</p>
            <p v-if="err('tierHigh')" class="rw__err" role="alert">{{ err('tierHigh') }}</p>
          </div>
          <div class="set-row__control">
            <UiInput v-model="draft.tierHigh" type="number" :min="2" :max="100" size="sm" class="set-num" :invalid="!!err('tierHigh')" label="Ambang tier Tinggi" />
          </div>
        </div>
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Batas hitung C5 per trip</p>
            <p class="set-row__desc">Guncangan berulang dihitung paling banyak sekian kali dalam satu trip.</p>
            <p v-if="err('c5MaxPerTrip')" class="rw__err" role="alert">{{ err('c5MaxPerTrip') }}</p>
          </div>
          <div class="set-row__control">
            <UiInput v-model="draft.c5MaxPerTrip" type="number" :min="1" :max="5" size="sm" suffix="×" class="set-num" :invalid="!!err('c5MaxPerTrip')" label="Batas hitung C5 per trip" />
          </div>
        </div>
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Toleransi checkpoint (C3)</p>
            <p class="set-row__desc">C3 dibuat bila zona berikutnya belum tercatat setelah jadwal ditambah toleransi ini. Berlaku untuk trip baru; trip berjalan memakai toleransi saat dibuat.</p>
            <p v-if="err('checkpointToleranceMin')" class="rw__err" role="alert">{{ err('checkpointToleranceMin') }}</p>
          </div>
          <div class="set-row__control">
            <UiInput v-model="draft.checkpointToleranceMin" type="number" :min="0" :max="60" size="sm" suffix="menit" class="set-num set-num--wide" :invalid="!!err('checkpointToleranceMin')" label="Toleransi checkpoint dalam menit" />
          </div>
        </div>
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Heartbeat hilang (C8)</p>
            <p class="set-row__desc">
              Probe yang tidur dianggap offline bila tidak ada kabar lebih dari faktor × interval heartbeat firmware ({{ FIRMWARE.heartbeatS / 60 }} menit) =
              <strong>{{ valid ? draft.heartbeatMissFactor * (FIRMWARE.heartbeatS / 60) : '–' }} menit</strong>.
            </p>
            <p v-if="err('heartbeatMissFactor')" class="rw__err" role="alert">{{ err('heartbeatMissFactor') }}</p>
          </div>
          <div class="set-row__control">
            <UiInput v-model="draft.heartbeatMissFactor" type="number" :min="1" :max="10" size="sm" suffix="×" class="set-num" :invalid="!!err('heartbeatMissFactor')" label="Faktor heartbeat hilang" />
          </div>
        </div>
      </div>
    </section>

    <section class="set-card" aria-labelledby="rules-preview">
      <header class="set-card__head">
        <div>
          <h2 id="rules-preview" class="set-card__title">Coba aturan</h2>
          <p class="set-card__desc">Pilih kode yang terjadi dalam satu trip untuk melihat skor dan tier dengan aturan di atas{{ dirty ? ' (belum disimpan)' : '' }}.</p>
        </div>
      </header>
      <div class="set-card__body">
        <div class="pv">
          <div class="pv__codes" role="group" aria-label="Kode yang terjadi">
            <button
              v-for="c in ACTIVE_CODES"
              :key="c"
              type="button"
              class="pv__code"
              :class="{ 'is-on': sample[c] > 0 }"
              :aria-pressed="sample[c] > 0"
              @click="toggleSample(c)"
            >
              <span class="mono">{{ c }}</span>
              <span v-if="c === 'C5' && sample[c] > 0" class="pv__n">×{{ sample[c] }}</span>
              <span class="pv__w">+{{ (previewRules.weights[c] ?? 0) * (c === 'C5' ? Math.max(1, sample[c]) : 1) }}</span>
            </button>
          </div>
          <div class="pv__result" aria-live="polite">
            <ScoreMeter :score="preview.score" :tier="preview.tier" size="lg" />
            <TierBadge :tier="preview.tier" />
            <span class="pv__raw">
              <template v-if="preview.raw > 100">jumlah {{ preview.raw }}, dibatasi 100</template>
              <template v-else-if="dirty && valid && (previewSaved.score !== preview.score || previewSaved.tier !== preview.tier)">sebelumnya {{ previewSaved.score }} ({{ TIER_META[previewSaved.tier].label }})</template>
              <template v-else>{{ TIERS[preview.tier].action }}</template>
            </span>
          </div>
        </div>
      </div>
    </section>

    <div class="save-bar" :class="{ 'is-dirty': dirty }" role="region" aria-label="Simpan aturan">
      <span v-if="dirty" class="save-bar__note">Perubahan belum disimpan<template v-if="affected"> · {{ affected }} trip berjalan akan dihitung ulang</template></span>
      <span v-else class="save-bar__note">Aturan tersimpan berlaku sejak event berikutnya.</span>
      <span class="grow" />
      <UiButton variant="ghost" :icon="RotateCcw" :disabled="isDefault" @click="fillDefaults">Isi nilai bawaan</UiButton>
      <UiButton v-if="dirty" :icon="Undo2" @click="discard">Batalkan</UiButton>
      <UiButton variant="primary" :icon="Save" :disabled="!dirty" @click="save">Simpan aturan</UiButton>
    </div>

    <section class="set-card" aria-labelledby="rules-fw">
      <header class="set-card__head">
        <div>
          <h2 v-if="presentation.video" id="rules-fw" class="set-card__title">Ambang di firmware</h2>
          <h2 v-else id="rules-fw" class="set-card__title">Ambang probe virtual <UiBadge v-if="fwCustom" size="sm" tone="warning">disesuaikan</UiBadge></h2>
          <p v-if="presentation.video" class="set-card__desc">Dibaca dari bagian 4 firmware alat fisik (hw-v1.0). Hanya untuk referensi: mengubahnya harus di firmware lalu di-flash ulang ke probe.</p>
          <p v-else class="set-card__desc">
            Ambang yang sedang dipakai probe virtual. Nilai bawaan sama dengan bagian 4 firmware Wokwi (sim-v1.0) dan firmware alat fisik (hw-v1.0).
            Ubah di <RouterLink to="/pengaturan/ambang" class="link-btn">Pengaturan › Ambang probe</RouterLink>; perubahan hanya berlaku di edisi simulasi ini.
          </p>
        </div>
        <Cpu :size="18" :stroke-width="1.7" class="fw__icon" aria-hidden="true" />
      </header>
      <div class="set-card__body">
        <dl class="fw">
          <div><dt>Tutup terbuka (cahaya)</dt><dd>&gt; {{ FIRMWARE.luxOpen }} lx, histeresis {{ FIRMWARE.luxHyst }} lx</dd></div>
          <div><dt>Ambang berat C2</dt><dd>maks({{ fmtMax(FIRMWARE.c2Pct * 100) }}% baseline, {{ fmtMax(FIRMWARE.c2NoiseFactor) }}× noise, {{ fmtMax(FIRMWARE.c2MinG) }} g), diam {{ fmtMax(FIRMWARE.stillMs / 1000) }} dtk</dd></div>
          <div><dt>Gerakan</dt><dd>Δ|a| ≥ {{ fmtNum(FIRMWARE.motionG, 2) }} g, jeda antar-event {{ fmtMax(FIRMWARE.motionGapMs / 1000) }} dtk</dd></div>
          <div><dt>Guncangan C5</dt><dd>{{ FIRMWARE.shockN }} puncak ≥ {{ fmtNum(FIRMWARE.shockG, 1) }} g dalam {{ fmtMax(FIRMWARE.shockWindowMs / 1000) }} dtk (re-arm {{ fmtNum(FIRMWARE.shockRearmG, 1) }} g)</dd></div>
          <div><dt>Sensor gagal C9</dt><dd>{{ FIRMWARE.failN }}× gagal baca berturut-turut</dd></div>
          <div><dt>Telemetri / heartbeat</dt><dd>tiap {{ fmtMax(FIRMWARE.telemetryMs / 1000) }} dtk (Live) / {{ FIRMWARE.heartbeatS / 60 }} menit (Armed), keepalive {{ FIRMWARE.keepaliveS }} dtk</dd></div>
          <div><dt>Antrean event</dt><dd>{{ FIRMWARE.eventQueue }} event di RTC, kirim ulang tiap {{ fmtMax(FIRMWARE.resendMs / 1000) }} dtk (QoS 1)</dd></div>
          <div><dt>Debounce reed/tamper</dt><dd>{{ FIRMWARE.debounceMs }} ms</dd></div>
        </dl>
        <p v-if="!presentation.video" class="fw__note"><Info :size="13" :stroke-width="2" aria-hidden="true" /> Nilai bawaan firmware belum diuji pada perangkat fisik (lihat T1–T7 di proposal). Kirim ulang dan debounce tidak dimodelkan probe virtual.</p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.rw {
  width: 100%;
  font-size: var(--fs-base);
}
.rw th {
  height: 32px;
  padding: 0 12px;
  text-align: left;
  font-size: var(--fs-xs);
  font-weight: 550;
  color: var(--text-3);
  border-bottom: 1px solid var(--border);
}
.rw td {
  padding: 9px 12px;
  border-bottom: 1px solid var(--hairline);
  vertical-align: middle;
}
.rw tr:last-child td {
  border-bottom: 0;
}
.rw th:first-child,
.rw td:first-child {
  padding-left: var(--pad-card);
  width: 64px;
}
.rw th:last-child,
.rw td:last-child {
  padding-right: var(--pad-card);
}
.rw__title {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.rw__sub {
  display: block;
  font-size: var(--fs-xs);
  color: var(--text-3);
  margin-top: 1px;
}
.rw__src {
  color: var(--text-2);
  font-size: var(--fs-sm);
  white-space: nowrap;
}
.rw__w {
  width: 150px;
}
.rw td.rw__w {
  white-space: nowrap;
}
.rw__input {
  display: inline-flex;
}
.rw__input.is-changed :deep(.control),
.rw__input.is-changed.control {
  border-color: var(--warning);
}
.rw__hint {
  display: block;
  margin-top: 3px;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.rw__err {
  display: block;
  margin-top: 4px;
  font-size: var(--fs-xs);
  color: var(--critical-ink);
}
.is-reserved td {
  color: var(--text-3);
}
.set-num--wide {
  width: 120px;
}

.tier-scale {
  display: flex;
  gap: 2px;
  margin-bottom: 18px;
}
.tier-scale__seg {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  flex-basis: 0;
  transition: flex-grow var(--t) var(--ease);
}
.tier-scale__bar {
  height: 8px;
  background: var(--good);
}
.tier-scale__seg:first-child .tier-scale__bar {
  border-radius: 4px 0 0 4px;
}
.tier-scale__seg:last-child .tier-scale__bar {
  border-radius: 0 4px 4px 0;
}
.tier-scale__seg.is-medium .tier-scale__bar {
  background: var(--warning);
}
.tier-scale__seg.is-high .tier-scale__bar {
  background: var(--critical);
}
.tier-scale__label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: var(--fs-xs);
  color: var(--text-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tier-scale__seg.is-low .tier-scale__label svg {
  color: var(--good-ink);
}
.tier-scale__seg.is-medium .tier-scale__label svg {
  color: var(--warning-ink);
}
.tier-scale__seg.is-high .tier-scale__label svg {
  color: var(--critical-ink);
}

.pv {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.pv__codes {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.pv__code {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border-radius: var(--r);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-2);
  font-size: var(--fs-sm);
  font-weight: 550;
  transition:
    background var(--t-fast) var(--ease),
    border-color var(--t-fast) var(--ease),
    color var(--t-fast) var(--ease);
}
.pv__code:hover {
  border-color: var(--border-strong);
  color: var(--text);
}
.pv__code.is-on {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--accent-text);
}
.pv__w,
.pv__n {
  font-weight: 450;
  font-variant-numeric: tabular-nums;
  opacity: 0.85;
}
.pv__result {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px 14px;
  border-radius: var(--r);
  background: var(--surface-2);
}
.pv__raw {
  font-size: var(--fs-sm);
  color: var(--text-2);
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
.fw__icon {
  color: var(--text-3);
  flex-shrink: 0;
}
.fw {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 24px;
}
.fw dt {
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.fw dd {
  margin-top: 2px;
  font-size: var(--fs-sm);
  font-variant-numeric: tabular-nums;
}
.fw__note {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 14px;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
@media (max-width: 639px) {
  .fw {
    grid-template-columns: 1fr;
  }
  .rw__w {
    width: 104px;
  }
  .rw th:first-child,
  .rw td:first-child {
    width: 52px;
    padding-right: 4px;
  }
  .rw td {
    padding-left: 8px;
    padding-right: 8px;
  }
  .tier-scale__label {
    font-size: var(--fs-2xs);
  }
}
</style>
