<script setup>
import { reactive, ref, computed, watch } from 'vue';
import { FlaskConical, RadioTower, PlugZap, Plug, RefreshCw, Copy, TriangleAlert, CircleCheck, CircleX, LoaderCircle, Eye, EyeOff, Info } from '@lucide/vue';
import UiInput from '../../components/ui/UiInput.vue';
import UiField from '../../components/ui/UiField.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiIconButton from '../../components/ui/UiIconButton.vue';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import UiSwitch from '../../components/ui/UiSwitch.vue';
import UiBadge from '../../components/ui/UiBadge.vue';
import UiRelTime from '../../components/ui/UiRelTime.vue';
import { useSettings, isPublicBroker, DEFAULT_CONNECTION } from '../../stores/settings.js';
import { useFleet } from '../../stores/fleet.js';
import { useUi } from '../../stores/ui.js';
import { validateBrokerUrl, testBroker } from '../../transport/mqttTransport.js';
import { COMMANDS, ZONES } from '../../domain/constants.js';
import { copyText } from '../../lib/clipboard.js';
import { fmtNum } from '../../lib/format.js';

const settings = useSettings();
const fleet = useFleet();
const ui = useUi();

const chosen = ref(fleet.source);
watch(
  () => fleet.source,
  (s) => (chosen.value = s),
);

const pick = (o) => ({ url: o.url, username: o.username, password: o.password, rememberPassword: o.rememberPassword, clientId: o.clientId, root: o.root, retainContext: o.retainContext });
const form = reactive(pick(settings.connection));
const showPass = ref(false);
const touched = ref(false);

const errors = computed(() => {
  const e = {};
  const u = validateBrokerUrl(form.url);
  if (u) e.url = u;
  if (!form.root.trim()) e.root = 'Topik root wajib diisi';
  else if (!/^[A-Za-z0-9_-]{1,32}$/.test(form.root.trim())) e.root = 'Hanya huruf, angka, - dan _ (tanpa / + #), maks. 32 karakter';
  if (!form.clientId.trim()) e.clientId = 'Client ID wajib diisi';
  else if (/\s/.test(form.clientId) || form.clientId.length > 64) e.clientId = 'Tanpa spasi, maks. 64 karakter';
  return e;
});
const showErr = (k) => (touched.value ? errors.value[k] : '');
const publicBroker = computed(() => isPublicBroker(form.url));
const dirty = computed(() => JSON.stringify(pick(form)) !== JSON.stringify(pick(settings.connection)));

function regenerateId() {
  form.clientId = 'pc-dashboard-' + Math.random().toString(16).slice(2, 8);
}
function useExample() {
  Object.assign(form, { url: DEFAULT_CONNECTION.url, username: '', password: '', root: 'pc' });
}

// ---------------------------------------------------------- uji koneksi
const testing = ref(false);
const testResult = ref(null);
async function runTest() {
  touched.value = true;
  if (errors.value.url) return;
  testing.value = true;
  testResult.value = null;
  try {
    testResult.value = await testBroker({ url: form.url.trim(), username: form.username, password: form.password });
  } catch (err) {
    testResult.value = { ok: false, message: err?.message || 'Gagal menguji koneksi' };
  } finally {
    testing.value = false;
  }
}
watch(
  () => [form.url, form.username, form.password],
  () => (testResult.value = null),
);

// --------------------------------------------------------------- simpan
function saveAndConnect() {
  touched.value = true;
  if (Object.keys(errors.value).length) {
    ui.toast({ tone: 'warning', title: 'Periksa isian koneksi' });
    return;
  }
  settings.setConnection({ ...pick(form), url: form.url.trim(), root: form.root.trim(), clientId: form.clientId.trim() });
  if (fleet.source !== 'mqtt') fleet.switchSource('mqtt');
  else fleet.reconnect();
  ui.toast({ tone: 'info', title: 'Menyambung ke broker…', detail: form.url.trim() });
}
function switchToSim() {
  fleet.switchSource('sim');
  ui.toast({ tone: 'good', title: 'Beralih ke simulator bawaan', detail: 'Data MQTT tersimpan dan dimuat lagi saat kembali ke mode MQTT' });
}

// ---------------------------------------------------------------- status
const STATE = {
  idle: { label: 'Tidak aktif', tone: 'neutral', icon: Plug },
  connecting: { label: 'Menyambung', tone: 'warning', icon: LoaderCircle },
  reconnecting: { label: 'Menyambung ulang', tone: 'warning', icon: LoaderCircle },
  connected: { label: 'Tersambung', tone: 'good', icon: CircleCheck },
  error: { label: 'Gagal', tone: 'critical', icon: CircleX },
};
const state = computed(() => STATE[fleet.conn.state] ?? STATE.idle);
const dupDropped = computed(() => fleet.deviceList.reduce((n, d) => n + (d.dupDropped || 0), 0));

// ---------------------------------------------------------------- topik
const root = computed(() => (form.root || 'pc').trim() || 'pc');
const retainCtx = computed(() => form.retainContext && !(chosen.value === 'mqtt' && publicBroker.value));
const topics = computed(() => [
  { topic: `${root.value}/{id}/status`, dir: 'Probe → dashboard', qos: 1, retain: 'ya', body: 'online · sleeping · offline (Last Will)' },
  { topic: `${root.value}/{id}/telemetry`, dir: 'Probe → dashboard', qos: 0, retain: 'tidak', body: 'JSON tiap 2 dtk dalam mode Live' },
  { topic: `${root.value}/{id}/event`, dir: 'Probe → dashboard', qos: 1, retain: 'tidak', body: 'JSON event (type, value, seq, up)' },
  { topic: `${root.value}/{id}/cmd`, dir: 'Dashboard → probe', qos: 1, retain: 'tidak', body: COMMANDS.join(' · ') },
  { topic: `${root.value}/ctx/zone`, dir: 'Dashboard → probe', qos: 1, retain: retainCtx.value ? 'ya' : 'tidak', body: ZONES.join(' · ') },
  { topic: `${root.value}/ctx/freeze`, dir: 'Dashboard → probe', qos: 1, retain: retainCtx.value ? 'ya' : 'tidak', body: 'true · false' },
]);

const MOSQ = `# /etc/mosquitto/conf.d/phantomcassette.conf (Mosquitto 2.x)
# Probe ESP32 memakai MQTT biasa di port 1883,
# dashboard di browser memakai MQTT over WebSocket di port 9001.
listener 1883
protocol mqtt

listener 9001
protocol websockets

allow_anonymous false
password_file /etc/mosquitto/passwd
acl_file /etc/mosquitto/acl`;
async function copySnippet() {
  const ok = await copyText(MOSQ);
  ui.toast({ tone: ok ? 'good' : 'warning', title: ok ? 'Konfigurasi disalin' : 'Gagal menyalin, salin manual dari kotak teks' });
}
</script>

<template>
  <div class="set-section">
    <section class="set-card" aria-labelledby="conn-source">
      <header class="set-card__head">
        <div>
          <h2 id="conn-source" class="set-card__title">Sumber data</h2>
          <p class="set-card__desc">Dashboard bisa memakai probe virtual bawaan atau berlangganan ke broker MQTT tempat probe ESP32 mengirim data.</p>
        </div>
      </header>
      <div class="set-card__body">
        <div class="src" role="radiogroup" aria-labelledby="conn-source">
          <label class="src__opt" :class="{ 'is-checked': chosen === 'sim' }">
            <input v-model="chosen" type="radio" name="source" value="sim" class="sr-only" />
            <span class="src__icon"><FlaskConical :size="18" :stroke-width="1.8" /></span>
            <span class="src__text">
              <span class="src__title">Simulator bawaan <UiBadge v-if="fleet.source === 'sim'" tone="accent" size="sm">aktif</UiBadge></span>
              <span class="src__desc">{{ fmtNum(fleet.deviceList.length) }} probe virtual dengan payload persis seperti firmware. Data contoh, bukan pengukuran.</span>
            </span>
          </label>
          <label class="src__opt" :class="{ 'is-checked': chosen === 'mqtt' }">
            <input v-model="chosen" type="radio" name="source" value="mqtt" class="sr-only" />
            <span class="src__icon"><RadioTower :size="18" :stroke-width="1.8" /></span>
            <span class="src__text">
              <span class="src__title">Broker MQTT <UiBadge v-if="fleet.source === 'mqtt'" tone="accent" size="sm">aktif</UiBadge></span>
              <span class="src__desc">MQTT over WebSocket (ws:// atau wss://) ke Mosquitto atau broker lain. Probe baru terdeteksi otomatis.</span>
            </span>
          </label>
        </div>

        <div class="stat">
          <UiBadge :tone="state.tone" :icon="state.icon" :class="{ 'is-spin': fleet.conn.state === 'connecting' || fleet.conn.state === 'reconnecting' }">{{ state.label }}</UiBadge>
          <span class="stat__detail truncate">{{ fleet.source === 'sim' ? 'Simulator bawaan' : fleet.conn.detail || settings.connection.url }}</span>
          <span class="stat__nums">
            <span><strong class="num">{{ fmtNum(fleet.conn.messages) }}</strong> pesan</span>
            <span>terakhir <UiRelTime :t="fleet.conn.lastMessageAt" /></span>
            <span v-if="fleet.conn.parseErrors" class="stat__warn"><strong class="num">{{ fmtNum(fleet.conn.parseErrors) }}</strong> payload ditolak</span>
            <span v-if="dupDropped"><strong class="num">{{ fmtNum(dupDropped) }}</strong> seq ganda dibuang</span>
          </span>
        </div>
      </div>
      <footer v-if="chosen === 'sim' && fleet.source === 'mqtt'" class="set-card__foot">
        <span class="set-card__foot-note">Data MQTT yang sudah diterima tetap tersimpan di browser.</span>
        <span class="grow" />
        <UiButton variant="primary" :icon="FlaskConical" @click="switchToSim">Beralih ke simulator</UiButton>
      </footer>
    </section>

    <section v-if="chosen === 'mqtt'" class="set-card" aria-labelledby="conn-broker">
      <header class="set-card__head">
        <div>
          <h2 id="conn-broker" class="set-card__title">Broker MQTT</h2>
          <p class="set-card__desc">Browser hanya bisa memakai WebSocket. Untuk Mosquitto di laptop tim, aktifkan listener WebSocket (contoh di bawah).</p>
        </div>
      </header>
      <form class="set-card__body" novalidate @submit.prevent="saveAndConnect">
        <UiField label="URL broker" for="conn-url" :error="showErr('url')" hint="Contoh lokal: ws://192.168.1.10:9001 · contoh publik: wss://broker.hivemq.com:8884/mqtt">
          <UiInput id="conn-url" v-model="form.url" mono :invalid="!!showErr('url')" placeholder="ws://192.168.1.10:9001" autocomplete="url" />
        </UiField>

        <div v-if="publicBroker" class="callout callout--warning pub">
          <TriangleAlert :size="16" :stroke-width="2" aria-hidden="true" />
          <div>
            <p><strong>Broker publik.</strong> Siapa pun bisa membaca dan mengirim ke topik yang sama, dan HiveMQ menyatakan broker ini hanya untuk belajar dan uji coba, bukan produksi. Gunakan ID probe dan topik root yang unik. Retain konteks dimatikan otomatis.</p>
            <p class="pub__note">Port 8884 (WebSocket TLS) sesuai daftar port HiveMQ; path <span class="mono">/mqtt</span> belum diverifikasi dari jaringan tim. Probe Wokwi memakai broker yang sama lewat TCP 1883.</p>
          </div>
        </div>

        <div class="field-row">
          <UiField label="Username" for="conn-user" optional>
            <UiInput id="conn-user" v-model="form.username" autocomplete="username" />
          </UiField>
          <UiField label="Password" for="conn-pass" optional>
            <div class="pass">
              <UiInput id="conn-pass" v-model="form.password" :type="showPass ? 'text' : 'password'" autocomplete="current-password" class="pass__input" />
              <UiIconButton :icon="showPass ? EyeOff : Eye" :label="showPass ? 'Sembunyikan password' : 'Tampilkan password'" size="sm" @click="showPass = !showPass" />
            </div>
          </UiField>
        </div>
        <label class="remember">
          <UiCheckbox id="conn-remember" v-model="form.rememberPassword" />
          <span>Ingat password di browser ini <span class="faint">(disimpan tanpa enkripsi di localStorage)</span></span>
        </label>

        <div class="field-row">
          <UiField label="Client ID" for="conn-cid" :error="showErr('clientId')" hint="Harus unik. Dua klien dengan ID sama akan saling memutus.">
            <div class="pass">
              <UiInput id="conn-cid" v-model="form.clientId" mono :invalid="!!showErr('clientId')" class="pass__input" />
              <UiIconButton :icon="RefreshCw" label="Buat ID acak" size="sm" @click="regenerateId" />
            </div>
          </UiField>
          <UiField label="Topik root" for="conn-root" :error="showErr('root')" hint="Sama dengan TOPIC_ROOT di firmware (bawaan: pc)">
            <UiInput id="conn-root" v-model="form.root" mono :invalid="!!showErr('root')" />
          </UiField>
        </div>

        <div class="retain">
          <UiSwitch
            v-model="form.retainContext"
            :disabled="publicBroker"
            label="Retain konteks zona dan jendela beku"
            :description="publicBroker ? 'Dimatikan di broker publik.' : 'Probe yang baru bangun langsung menerima zona dan status beku terakhir.'"
          />
        </div>

        <div v-if="testResult" class="callout test" :class="testResult.ok ? 'callout--info' : 'callout--critical'" role="status">
          <component :is="testResult.ok ? CircleCheck : CircleX" :size="16" :stroke-width="2" aria-hidden="true" />
          <span>{{ testResult.ok ? 'Broker merespons.' : 'Koneksi gagal.' }} {{ testResult.message }}</span>
        </div>
        <button type="submit" hidden />
      </form>
      <footer class="set-card__foot">
        <button v-if="form.url !== DEFAULT_CONNECTION.url" type="button" class="link-btn" @click="useExample">Isi contoh broker publik</button>
        <span class="grow" />
        <UiButton :icon="PlugZap" :loading="testing" @click="runTest">Uji koneksi</UiButton>
        <UiButton variant="primary" :icon="Plug" @click="saveAndConnect">{{ fleet.source === 'mqtt' ? (dirty ? 'Simpan & sambungkan ulang' : 'Sambungkan ulang') : 'Simpan & sambungkan' }}</UiButton>
      </footer>
    </section>

    <section class="set-card" aria-labelledby="conn-topics">
      <header class="set-card__head">
        <div>
          <h2 id="conn-topics" class="set-card__title">Topik MQTT</h2>
          <p class="set-card__desc">Sesuai Proposal Revisi 2 (4.6) dan sketch.ino. Dashboard berlangganan status, telemetri, dan event semua probe ({{ root }}/+/…).</p>
        </div>
      </header>
      <div class="set-card__body set-card__body--flush">
        <div class="tp-wrap">
          <table class="tp">
            <thead>
              <tr>
                <th scope="col">Topik</th>
                <th scope="col">Arah</th>
                <th scope="col" class="c">QoS</th>
                <th scope="col" class="c">Retain</th>
                <th scope="col" class="hide-mobile">Isi</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="t in topics" :key="t.topic">
                <td class="mono tp__topic">{{ t.topic }}</td>
                <td class="tp__dir">{{ t.dir }}</td>
                <td class="c num">{{ t.qos }}</td>
                <td class="c">{{ t.retain }}</td>
                <td class="tp__body hide-mobile">{{ t.body }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="set-card" aria-labelledby="conn-mosq">
      <header class="set-card__head">
        <div>
          <h2 id="conn-mosq" class="set-card__title">Contoh Mosquitto untuk laptop tim</h2>
          <p class="set-card__desc">Satu broker untuk probe (TCP 1883) dan dashboard (WebSocket 9001). Opsi sesuai manual mosquitto.conf; belum diuji pada laptop tim.</p>
        </div>
        <UiButton size="sm" :icon="Copy" @click="copySnippet">Salin</UiButton>
      </header>
      <div class="set-card__body">
        <pre class="code-block mosq-code">{{ MOSQ }}</pre>
        <p class="mosq__note">
          <Info :size="13" :stroke-width="2" aria-hidden="true" />
          Buat akun dengan <span class="mono">mosquitto_passwd -c /etc/mosquitto/passwd dashboard</span> (opsi <span class="mono">-c</span> menimpa file yang sudah ada, jadi akun probe ditambahkan tanpa <span class="mono">-c</span>), lalu isi URL <span class="mono">ws://&lt;IP laptop&gt;:9001</span> di atas. Contoh isi file ACL ada di README.
        </p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.src {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.src__opt {
  display: flex;
  gap: 12px;
  padding: 14px;
  border-radius: var(--r-lg);
  border: 1px solid var(--border);
  background: var(--surface);
  cursor: pointer;
  transition:
    border-color var(--t-fast) var(--ease),
    box-shadow var(--t-fast) var(--ease),
    background var(--t-fast) var(--ease);
}
.src__opt:hover {
  border-color: var(--border-strong);
}
.src__opt.is-checked {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
  background: var(--accent-soft);
}
.src__opt:focus-within {
  box-shadow: var(--focus-ring);
}
.src__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  border-radius: var(--r);
  background: var(--surface-2);
  color: var(--text-2);
}
.src__opt.is-checked .src__icon {
  background: var(--surface);
  color: var(--accent-text);
}
.src__text {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.src__title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
}
.src__desc {
  font-size: var(--fs-sm);
  color: var(--text-2);
  line-height: 1.45;
}
.stat {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 14px;
  padding: 10px 12px;
  border-radius: var(--r);
  background: var(--surface-2);
  font-size: var(--fs-sm);
}
.stat__detail {
  color: var(--text-2);
  max-width: 340px;
}
.stat__nums {
  display: flex;
  gap: 14px;
  flex-wrap: wrap;
  margin-left: auto;
  color: var(--text-2);
}
.stat__nums strong {
  color: var(--text);
  font-weight: 600;
}
.stat__warn {
  color: var(--warning-ink);
}
.is-spin :deep(svg) {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
.pub {
  margin-top: 12px;
}
.pub p + p {
  margin-top: 4px;
}
.pub__note {
  opacity: 0.9;
}
.field-row {
  margin-top: 14px;
}
.pass {
  display: flex;
  align-items: center;
  gap: 6px;
}
.pass__input {
  flex: 1;
}
.remember {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  font-size: var(--fs-sm);
  cursor: pointer;
}
.retain {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--hairline);
}
.test {
  margin-top: 14px;
}
.tp-wrap {
  overflow-x: auto;
}
.tp {
  width: 100%;
  font-size: var(--fs-sm);
}
.tp th {
  height: 32px;
  padding: 0 12px;
  text-align: left;
  font-size: var(--fs-xs);
  font-weight: 550;
  color: var(--text-3);
  border-bottom: 1px solid var(--border);
  white-space: nowrap;
}
.tp td {
  padding: 9px 12px;
  border-bottom: 1px solid var(--hairline);
}
.tp tr:last-child td {
  border-bottom: 0;
}
.tp th:first-child,
.tp td:first-child {
  padding-left: var(--pad-card);
}
.tp th:last-child,
.tp td:last-child {
  padding-right: var(--pad-card);
}
.tp .c {
  text-align: center;
}
.tp__topic {
  font-size: 12px;
  white-space: nowrap;
}
.tp__dir {
  white-space: nowrap;
  color: var(--text-2);
}
.tp__body {
  color: var(--text-2);
  min-width: 200px;
}
.mosq-code {
  white-space: pre;
  word-break: normal;
  overflow-x: auto;
}
.mosq__note {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 10px;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
@media (max-width: 767px) {
  .src {
    grid-template-columns: 1fr;
  }
  .stat__nums {
    margin-left: 0;
  }
}
</style>
