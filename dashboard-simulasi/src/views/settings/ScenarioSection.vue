<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import { useRouter } from 'vue-router';
import { Clapperboard, Upload, Download, Play, Square, StepForward, Activity, CircleCheck, TriangleAlert, CircleX, FileCode2, Video } from '@lucide/vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiSwitch from '../../components/ui/UiSwitch.vue';
import UiKbd from '../../components/ui/UiKbd.vue';
import CodeChip from '../../components/domain/CodeChip.vue';
import TierBadge from '../../components/domain/TierBadge.vue';
import { useSettings } from '../../stores/settings.js';
import { useFleet } from '../../stores/fleet.js';
import { useUi } from '../../stores/ui.js';
import { useScenario } from '../../stores/scenario.js';
import { predictScenario, captionOf, estimateMs, setupMs, endsOffline, lwtS, JSON_FORMAT } from '../../sim/jsonScenario.js';
import { EXAMPLE_TEXT, EXAMPLE_FILE } from '../../sim/contohSkenario.js';
import { presentation } from '../../lib/presentation.js';
import { ZONE_INFO } from '../../domain/constants.js';
import { routeById } from '../../data/fleet.js';
import { downloadText, stamp } from '../../lib/csv.js';
import { fmtNum, fmtDuration } from '../../lib/format.js';
import { useNow } from '../../composables/useNow.js';

defineOptions({ name: 'ScenarioSection' });

const settings = useSettings();
const fleet = useFleet();
const ui = useUi();
const store = useScenario();
const router = useRouter();
const now = useNow();

// ------------------------------------------------------------ mode video
const video = computed({ get: () => settings.prefs.video, set: (v) => settings.setPref('video', v) });

// --------------------------------------------------------------- editor
// Teks disimpan otomatis (jeda singkat setelah berhenti mengetik), termasuk draf yang belum valid.
const draft = ref(store.text);
let saveTimer = null;
function flush() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (draft.value !== store.text) store.setText(draft.value);
}
function onInput(e) {
  draft.value = e.target.value;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 350);
}
watch(
  () => store.text,
  (t) => {
    if (!saveTimer) draft.value = t; // diganti dari luar (muat file, contoh, palet perintah)
  },
);
onBeforeUnmount(flush);

const parsed = computed(() => store.result);
const pending = computed(() => draft.value !== store.text);
const scn = computed(() => (parsed.value.ok ? parsed.value.scenario : null));
const lineCount = computed(() => draft.value.split('\n').length);
const rows = computed(() => Math.min(30, Math.max(14, lineCount.value + 1)));

const fileInput = ref(null);
async function onFile(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  if (file.size > 200_000) {
    ui.toast({ tone: 'warning', title: 'File terlalu besar', detail: 'Skenario JSON maksimal 200 KB.' });
    return;
  }
  const text = await file.text();
  clearTimeout(saveTimer);
  saveTimer = null;
  draft.value = text;
  const r = store.setText(text);
  if (r.ok) ui.toast({ tone: 'good', title: `Skenario dimuat: ${r.scenario.nama}`, detail: `${file.name} · ${fmtNum(r.scenario.langkah.length)} langkah${r.warnings.length ? ` · ${r.warnings.length} peringatan` : ''}` });
  else ui.toast({ tone: 'warning', title: 'Skenario dimuat tetapi belum valid', detail: r.errors[0] });
}
async function useExample() {
  if (draft.value.trim() && draft.value !== EXAMPLE_TEXT) {
    const ok = await ui.ask({
      title: 'Ganti isi editor dengan contoh?',
      message: 'Isi editor sekarang diganti contoh bawaan (gerakan, tutup dibuka, isi berkurang, tutup ditutup, daya dicabut). Unduh dulu bila masih diperlukan.',
      confirmLabel: 'Pakai contoh',
    });
    if (!ok) return;
  }
  clearTimeout(saveTimer);
  saveTimer = null;
  store.useExample();
  draft.value = store.text;
}
function downloadExample() {
  downloadText(EXAMPLE_FILE, EXAMPLE_TEXT, 'application/json;charset=utf-8');
}
function downloadCurrent() {
  flush();
  const slug = (scn.value?.nama || 'skenario')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  downloadText(`skenario-${slug || 'json'}-${stamp()}.json`, draft.value.endsWith('\n') ? draft.value : `${draft.value}\n`, 'application/json;charset=utf-8');
}

// ------------------------------------------------------------ perkiraan
const plan = computed(() => {
  const s = scn.value;
  if (!s) return null;
  const pred = predictScenario(s, settings.rules);
  let t = 0;
  let gated = false;
  const rows = s.langkah.map((step, i) => {
    if (step.gate) gated = true;
    else t += step.jeda;
    return { step, caption: captionOf(step), at: gated ? null : t, gate: step.gate, out: pred.rows[i]?.out ?? '' };
  });
  return { pred, rows };
});
const probeMissing = computed(() => !!scn.value && !fleet.devices[scn.value.probe]);
const probeName = computed(() => (scn.value ? fleet.devices[scn.value.probe]?.name : null));
const startText = computed(() => {
  const a = scn.value?.awal;
  if (!a) return '';
  if (!a.tripBaru) return 'Tanpa trip baru: langkah memakai trip yang sedang berjalan di probe ini.';
  const r = routeById(a.rute) ?? null;
  const route = r ? `${r.from} → ${r.to}` : 'rute probe';
  return `Trip baru ${route}, operator ${a.operator}, isi ${fmtNum(a.isiGram)} g${a.seal ? ', Seal' : ''}, mulai di zona ${ZONE_INFO[a.zona].label}${a.jendelaBeku ? ' dengan jendela beku aktif' : ''}.`;
});
const at = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

// ------------------------------------------------------------- jalankan
const sc = computed(() => fleet.simUi.scenario);
const jsonRun = computed(() => (sc.value?.json ? sc.value : null));
const otherRun = computed(() => !!sc.value && !sc.value.json && !sc.value.done);
const waitS = computed(() => (jsonRun.value?.nextAt ? Math.max(0, Math.ceil((jsonRun.value.nextAt - now.value) / 1000)) : 0));
const progress = computed(() => {
  const r = jsonRun.value;
  if (!r) return 0;
  return r.done ? 100 : Math.round((Math.min(r.idx, r.total) / r.total) * 100);
});
function run(openLive) {
  flush();
  const r = store.run();
  if (!r.ok) {
    ui.toast({ tone: 'warning', title: 'Skenario tidak bisa dijalankan', detail: r.reason });
    return;
  }
  if (openLive) router.push(`/live/${scn.value.probe}`);
}
</script>

<template>
  <div class="set-section">
    <section class="set-card" aria-labelledby="scn-video">
      <header class="set-card__head">
        <div>
          <h2 id="scn-video" class="set-card__title">Mode video</h2>
          <p class="set-card__desc">Untuk rekaman layar: dashboard tampil seperti konsol pemantauan yang menerima data probe lewat broker MQTT. Data, aturan skor, dan cara kerjanya tetap sama.</p>
        </div>
      </header>
      <div class="set-card__body">
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Mode video</p>
            <p class="set-row__desc">Aktif sejak dashboard pertama dibuka. Bisa diubah dari halaman mana pun dengan <UiKbd>V</UiKbd> lalu <UiKbd>V</UiKbd>.</p>
          </div>
          <div class="set-row__control"><UiSwitch v-model="video" aria-label="Mode video" /></div>
        </div>
        <ul class="vid">
          <li>Judul dan ikon tab seperti dashboard utama, sidebar menampilkan status broker MQTT.</li>
          <li>Chip mode, panel kendali probe di Pantauan langsung, dan pengaturan khusus probe (kecepatan, anomali, ambang) disembunyikan.</li>
          <li>Nama contoh diganti nama netral (Lab IoT, Petugas lapangan, Operator Jaga), firmware tampil hw-v1.0.</li>
          <li>Pesan mulai/selesai skenario tidak muncul. Galat tetap muncul.</li>
        </ul>
        <dl class="keys" aria-label="Pintasan skenario dan mode video">
          <div>
            <dt><UiKbd>V</UiKbd> lalu <UiKbd>V</UiKbd></dt>
            <dd>Mode video nyala/mati</dd>
          </div>
          <div>
            <dt><UiKbd>V</UiKbd> lalu <UiKbd>P</UiKbd></dt>
            <dd>Jalankan skenario JSON di bawah, atau hentikan bila sedang berjalan</dd>
          </div>
          <div>
            <dt><UiKbd>V</UiKbd> lalu <UiKbd>L</UiKbd></dt>
            <dd>Lanjutkan langkah yang menunggu tombol (<span class="mono">"tunggu_tombol": true</span>)</dd>
          </div>
        </dl>
      </div>
    </section>

    <section class="set-card" aria-labelledby="scn-json">
      <header class="set-card__head">
        <div>
          <h2 id="scn-json" class="set-card__title">Skenario JSON</h2>
          <p class="set-card__desc">
            Urutan kejadian fisik pada satu probe, masing-masing dengan jeda dalam detik. Kejadian dijalankan pada probe dengan logika firmware yang sama, jadi event, skor, alert, dan status offline
            muncul lewat jalur yang biasa. Format <span class="mono">{{ JSON_FORMAT }}</span> dijelaskan di README.
          </p>
        </div>
        <div class="hstack">
          <input ref="fileInput" type="file" accept="application/json,.json" class="sr-only" tabindex="-1" aria-hidden="true" data-testid="scn-file" @change="onFile" />
          <UiButton size="sm" :icon="Upload" @click="fileInput?.click()">Muat file…</UiButton>
          <UiButton size="sm" variant="ghost" :icon="Download" @click="downloadExample">Unduh contoh</UiButton>
        </div>
      </header>
      <div class="set-card__body">
        <div class="run" :class="{ 'is-active': jsonRun && !jsonRun.done, 'is-done': jsonRun?.done }" data-testid="scn-run">
          <div class="run__head">
            <span class="run__title">
              <Clapperboard :size="15" :stroke-width="1.9" aria-hidden="true" />
              <span class="truncate">{{ jsonRun ? jsonRun.title : scn ? scn.nama : 'Skenario belum valid' }}</span>
            </span>
            <span class="run__btns">
              <template v-if="jsonRun && !jsonRun.done">
                <UiButton v-if="jsonRun.gate" size="sm" variant="primary" :icon="StepForward" @click="store.next()">{{ waitS > 0 ? `Lanjut (siap ${waitS} dtk)` : 'Lanjut' }}</UiButton>
                <UiButton size="sm" :icon="Activity" @click="router.push(`/live/${jsonRun.id}`)">Pantauan langsung</UiButton>
                <UiButton size="sm" variant="danger" :icon="Square" @click="store.stop()">Hentikan</UiButton>
              </template>
              <template v-else>
                <UiButton v-if="jsonRun?.done" size="sm" variant="ghost" @click="store.stop()">Tutup</UiButton>
                <UiButton size="sm" :icon="Activity" :disabled="!scn || probeMissing" @click="run(true)">Jalankan &amp; buka Pantauan</UiButton>
                <UiButton size="sm" variant="primary" :icon="Play" :disabled="!scn || probeMissing" @click="run(false)">Jalankan</UiButton>
              </template>
            </span>
          </div>
          <template v-if="jsonRun">
            <div class="run__bar" role="progressbar" :aria-valuenow="progress" aria-valuemin="0" aria-valuemax="100" aria-label="Kemajuan skenario">
              <span :style="{ width: progress + '%' }" />
            </div>
            <p class="run__caption" role="status">
              <CircleCheck v-if="jsonRun.done" :size="14" :stroke-width="2" aria-hidden="true" />
              <span>{{ jsonRun.caption }}</span>
              <span v-if="!jsonRun.done" class="faint">· langkah {{ Math.min(jsonRun.idx, jsonRun.total) }} dari {{ jsonRun.total }}<template v-if="jsonRun.gate"> · menunggu tombol Lanjut</template></span>
            </p>
          </template>
          <p v-else-if="scn" class="run__meta">
            <span class="mono">{{ scn.probe }}</span><template v-if="probeName"> ({{ probeName }})</template> · {{ fmtNum(scn.langkah.length) }} langkah · ±{{ fmtDuration(estimateMs(scn)) }}
            <template v-if="otherRun"> · skenario lain yang sedang berjalan akan dihentikan</template>
          </p>
          <p v-if="probeMissing" class="run__err" role="alert">Probe {{ scn.probe }} tidak ada di armada. Ganti nilai "probe" atau tambahkan probe itu di halaman Perangkat.</p>
        </div>

        <label class="ed__label" for="scn-editor">
          <FileCode2 :size="14" :stroke-width="1.9" aria-hidden="true" />
          Isi skenario
          <span class="faint ed__save" aria-live="polite">{{ pending ? 'Menyimpan…' : 'Tersimpan di browser ini' }}</span>
        </label>
        <div class="control control--textarea ed" :class="{ 'is-invalid': !parsed.ok }">
          <textarea
            id="scn-editor"
            :value="draft"
            :rows="rows"
            spellcheck="false"
            autocomplete="off"
            autocapitalize="off"
            wrap="off"
            data-testid="scn-editor"
            @input="onInput"
            @blur="flush"
          />
        </div>

        <div v-if="!parsed.ok" class="callout callout--critical msgs" role="alert">
          <CircleX :size="16" :stroke-width="2" aria-hidden="true" />
          <div>
            <p class="msgs__title">{{ parsed.errors.length === 1 ? 'Ada 1 galat' : `Ada ${parsed.errors.length} galat` }}. Skenario belum bisa dijalankan.</p>
            <ul>
              <li v-for="(e, i) in parsed.errors.slice(0, 12)" :key="i">{{ e }}</li>
              <li v-if="parsed.errors.length > 12">dan {{ parsed.errors.length - 12 }} galat lain</li>
            </ul>
          </div>
        </div>
        <div v-if="parsed.warnings.length" class="callout callout--warning msgs">
          <TriangleAlert :size="16" :stroke-width="2" aria-hidden="true" />
          <div>
            <p class="msgs__title">Peringatan (skenario tetap bisa dijalankan)</p>
            <ul>
              <li v-for="(w, i) in parsed.warnings.slice(0, 12)" :key="i">{{ w }}</li>
              <li v-if="parsed.warnings.length > 12">dan {{ parsed.warnings.length - 12 }} peringatan lain</li>
            </ul>
          </div>
        </div>
      </div>
      <footer class="set-card__foot">
        <UiButton variant="ghost" @click="useExample">Pakai contoh</UiButton>
        <span class="grow" />
        <UiButton :icon="Download" :disabled="!draft.trim()" @click="downloadCurrent">Unduh JSON ini</UiButton>
      </footer>
    </section>

    <section v-if="plan" class="set-card" aria-labelledby="scn-plan">
      <header class="set-card__head">
        <div>
          <h2 id="scn-plan" class="set-card__title">Perkiraan hasil</h2>
          <p class="set-card__desc">
            {{ scn.keterangan || scn.nama }}
          </p>
          <p class="set-card__desc">
            {{ startText }} Persiapan ±{{ fmtDuration(setupMs(scn.awal)) }}, lalu langkah di bawah (kolom Waktu dihitung sejak persiapan selesai)<template v-if="endsOffline(scn)">, lalu ±{{ lwtS() }} dtk sampai broker mengirim Last Will (status offline)</template>.
          </p>
        </div>
      </header>
      <div class="set-card__body set-card__body--flush">
        <div class="plan" role="table" aria-label="Langkah skenario dan perkiraan hasil">
          <div class="plan__row plan__row--head" role="row">
            <span role="columnheader">#</span>
            <span role="columnheader">Waktu</span>
            <span role="columnheader">Kejadian</span>
            <span role="columnheader">Perkiraan di dashboard</span>
          </div>
          <div v-for="r in plan.rows" :key="r.step.n" class="plan__row" role="row">
            <span class="plan__n num" role="cell">{{ r.step.n }}</span>
            <span class="plan__t num" role="cell">
              <template v-if="r.gate">tombol</template>
              <template v-else-if="r.at != null">{{ at(r.at) }}</template>
              <template v-else>+{{ r.step.jeda }} dtk</template>
            </span>
            <span class="plan__what" role="cell">{{ r.caption }}</span>
            <span class="plan__out" role="cell">{{ r.out }}</span>
          </div>
        </div>
      </div>
      <footer class="set-card__foot">
        <span class="plan__sum">
          <span class="set-card__foot-note">Akhir trip:</span>
          <template v-if="plan.pred.known">
            <strong class="num">skor {{ plan.pred.score }}</strong>
            <TierBadge :tier="plan.pred.tier" size="sm" />
            <CodeChip v-for="c in plan.pred.codes" :key="c" :code="c" />
          </template>
          <span v-else class="set-card__foot-note">tergantung trip yang sedang berjalan</span>
        </span>
        <span class="grow" />
        <span class="set-card__foot-note">Perkiraan dengan aturan skor sekarang. Hasil nyata mengikuti pembacaan sensor.</span>
      </footer>
    </section>

    <div v-if="!presentation.video" class="callout callout--info">
      <Video :size="16" :stroke-width="2" aria-hidden="true" />
      <p>
        Untuk rekaman yang bersih: atur Tingkat anomali di Pengaturan › Simulator ke Kustom 0 % (atau matikan autopilot armada) supaya probe lain tidak memunculkan alert, lalu nyalakan mode video.
        Last Will bisa dipercepat dengan memperkecil Keepalive MQTT di Ambang probe (Last Will = 1,5 × keepalive).
      </p>
    </div>
  </div>
</template>

<style scoped>
.vid {
  list-style: disc;
  margin: 14px 0 0;
  padding: 12px 0 0 18px;
  border-top: 1px solid var(--hairline);
  font-size: var(--fs-sm);
  color: var(--text-2);
  line-height: 1.55;
}
.keys {
  margin: 14px 0 0;
  padding-top: 12px;
  border-top: 1px solid var(--hairline);
  display: grid;
  gap: 8px;
}
.keys > div {
  display: grid;
  grid-template-columns: 120px minmax(0, 1fr);
  gap: 12px;
  align-items: baseline;
  font-size: var(--fs-sm);
}
.keys dt {
  color: var(--text-2);
  white-space: nowrap;
}
.keys dd {
  margin: 0;
}
.run {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  margin-bottom: 16px;
  border: 1px solid var(--border);
  border-radius: var(--r);
  background: var(--surface-2);
}
.run.is-active {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  background: var(--accent-soft);
}
.run.is-done {
  border-color: color-mix(in srgb, var(--good) 45%, var(--border));
}
.run__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.run__title {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-weight: 600;
  min-width: 0;
  flex: 1 1 220px;
}
.run__btns {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
}
.run__meta,
.run__caption {
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.run__caption {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  color: var(--text);
}
.run__err {
  font-size: var(--fs-sm);
  color: var(--critical-ink);
}
.run__bar {
  height: 6px;
  border-radius: 999px;
  background: var(--surface-3);
  overflow: hidden;
}
.run__bar span {
  display: block;
  height: 100%;
  background: var(--accent);
  border-radius: inherit;
  transition: width 0.4s var(--ease);
}
.run.is-done .run__bar span {
  background: var(--good);
}
.ed__label {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
  font-weight: 550;
  font-size: var(--fs-sm);
}
.ed__save {
  margin-left: auto;
  font-weight: 400;
}
.ed textarea {
  font-family: var(--font-mono);
  font-size: 12.5px;
  line-height: 1.55;
  white-space: pre;
  overflow-x: auto;
  tab-size: 2;
  min-height: 240px;
}
.msgs {
  margin-top: 12px;
}
.msgs__title {
  font-weight: 600;
  margin-bottom: 4px;
}
.msgs ul {
  margin: 0;
  padding-left: 18px;
}
.msgs li + li {
  margin-top: 2px;
}
.plan {
  display: flex;
  flex-direction: column;
}
.plan__row {
  display: grid;
  grid-template-columns: 36px 64px minmax(0, 1fr) minmax(0, 1.25fr);
  gap: 12px;
  align-items: baseline;
  padding: 9px var(--pad-card);
  border-top: 1px solid var(--hairline);
  font-size: var(--fs-sm);
}
.plan__row--head {
  border-top: 0;
  padding-top: 4px;
  padding-bottom: 6px;
  font-size: var(--fs-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-3);
}
.plan__n,
.plan__t {
  color: var(--text-2);
}
.plan__what {
  font-weight: 500;
}
.plan__out {
  color: var(--text-2);
}
.plan__sum {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
@media (max-width: 767px) {
  .plan__row {
    grid-template-columns: 28px 52px minmax(0, 1fr);
  }
  .plan__out {
    grid-column: 3;
  }
  .plan__row--head span:last-child {
    display: none;
  }
  .keys > div {
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
  }
}
</style>
