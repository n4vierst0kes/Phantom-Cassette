// Uji mode MQTT end-to-end: broker lokal (tools/broker-lokal.mjs) + probe tiruan
// (tools/probe-tiruan.mjs) + dashboard dist/index.html di Chrome (Playwright).
// Jalankan setelah `npm run build`:  node tests/mqtt-e2e.mjs
// Memakai port 18830 (MQTT) dan 19001 (WebSocket) agar tidak bentrok dengan broker yang sedang jalan.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { connect } from 'mqtt';
import { startHarness, expect, outDir } from './harness.mjs';

const MQTT_PORT = 18830;
const WS_PORT = 19001;
const LOG_DIR = outDir('mqtt-e2e');
fs.mkdirSync(LOG_DIR, { recursive: true });

function run(name, args) {
  const out = fs.openSync(`${LOG_DIR}/${name}.log`, 'w');
  const child = spawn(process.execPath, args, { stdio: ['ignore', out, out] });
  child.on('exit', (code, sig) => code && console.log(`  (${name} berhenti: ${code ?? sig})`));
  return child;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------ broker + probe tiruan
const broker = run('broker', ['tools/broker-lokal.mjs', '--port', String(MQTT_PORT), '--ws', String(WS_PORT)]);
await sleep(1200);
const probe = run('probe', ['tools/probe-tiruan.mjs', '--url', `mqtt://localhost:${MQTT_PORT}`, '--reset-nvs']);

// Klien pengamat: mencatat semua pesan pc/# dan mengirim aksi uji ke probe tiruan
const msgs = [];
const ctl = connect(`mqtt://localhost:${MQTT_PORT}`, { clientId: 'uji-pengamat', reconnectPeriod: 500 });
await new Promise((resolve, reject) => {
  ctl.once('connect', resolve);
  setTimeout(() => reject(new Error('broker uji tidak bisa dihubungi')), 8000);
});
ctl.subscribe('pc/#', { qos: 1 });
ctl.on('message', (topic, payload, packet) => msgs.push({ t: Date.now(), topic, text: payload.toString(), retain: !!packet.retain }));

const mark = () => msgs.length;
async function waitMsg(from, pred, timeout = 10000, what = 'pesan') {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const m = msgs.slice(from).find(pred);
    if (m) return m;
    await sleep(100);
  }
  throw new Error(`tidak ada ${what} dalam ${timeout / 1000} s`);
}
const isMsg = (topic, text) => (m) => m.topic === topic && (text == null || m.text === text);
const aksi = (text) => new Promise((r) => ctl.publish('sim/probe01/aksi', text, { qos: 1 }, r));

const h = await startHarness({ shotsDir: LOG_DIR });
const { page, step, go, waitToast, closeToasts, hash, confirmDialog } = h;

async function liveStatus(re, timeout = 10000) {
  await page.locator('.live__meta', { hasText: re }).first().waitFor({ timeout });
}
async function scoreText() {
  return (await page.locator('.tc__score-num').innerText()).replace(/\s+/g, '');
}
async function probeCommand(label) {
  await page.getByRole('button', { name: 'Perintah', exact: true }).click();
  await page.getByRole('menuitem', { name: new RegExp(label) }).click();
}

await h.openFresh('/');

console.log('\n[koneksi]');
await step('Uji koneksi ke broker lokal berhasil', async () => {
  await go('/pengaturan/koneksi');
  await page.locator('.src__opt', { hasText: 'Broker MQTT' }).click();
  await page.locator('#conn-url').fill(`ws://localhost:${WS_PORT}`);
  await page.getByRole('button', { name: 'Uji koneksi' }).click();
  await page.locator('.callout.test', { hasText: 'Broker merespons' }).waitFor({ timeout: 10000 });
});
await step('Uji koneksi ke port yang salah gagal dengan pesan jelas', async () => {
  await page.locator('#conn-url').fill(`ws://localhost:${WS_PORT + 1}`);
  await page.getByRole('button', { name: 'Uji koneksi' }).click();
  await page.locator('.callout.test', { hasText: 'Koneksi gagal' }).waitFor({ timeout: 12000 });
  await page.locator('#conn-url').fill(`ws://localhost:${WS_PORT}`);
}, { allowConsole: /ws:\/\/localhost:19002.*ERR_CONNECTION_REFUSED/ }); // Chrome selalu mencatat WebSocket yang ditolak
await step('Simpan & sambungkan: status Tersambung', async () => {
  await page.getByRole('button', { name: 'Simpan & sambungkan' }).click();
  await page.getByText('Tersambung', { exact: true }).first().waitFor({ timeout: 10000 });
  await closeToasts();
});
await step('probe01 terdeteksi otomatis dan berstatus Online', async () => {
  await go('/perangkat');
  await page.locator('tr, .dcard', { hasText: 'probe01' }).filter({ hasText: 'Online' }).first().waitFor({ timeout: 15000 });
});

console.log('\n[trip]');
await step('Trip baru untuk probe01 mengirim zona VAULT ke pc/ctx/zone', async () => {
  const m0 = mark();
  await go('/');
  await page.getByRole('button', { name: 'Trip baru' }).first().click();
  const dlg = page.getByRole('dialog');
  await dlg.waitFor();
  await dlg.getByRole('button', { name: 'Mulai trip' }).click();
  await dlg.waitFor({ state: 'detached', timeout: 4000 });
  await page.waitForTimeout(400);
  expect((await hash()).startsWith('#/live/probe01'), 'hash ' + (await hash()));
  await waitMsg(m0, isMsg('pc/ctx/zone', 'VAULT'), 5000, 'zona VAULT');
  await waitMsg(m0, isMsg('pc/ctx/freeze', 'false'), 5000, 'freeze false');
  await closeToasts();
});
await step('Zona Preparasi dipublikasikan', async () => {
  const m0 = mark();
  await page.getByRole('button', { name: 'Zona Preparasi' }).click();
  await waitMsg(m0, isMsg('pc/ctx/zone', 'PREPARASI'), 5000, 'zona PREPARASI');
});
await step('Seal: perintah ke probe, dikonfirmasi lewat telemetri sealed = 1', async () => {
  const m0 = mark();
  await page.getByRole('button', { name: 'Seal', exact: true }).click();
  await waitMsg(m0, isMsg('pc/probe01/cmd', 'seal'), 5000, 'perintah seal');
  await page.locator('.tc__row-sub', { hasText: 'Aktif sejak' }).waitFor({ timeout: 10000 });
  await waitToast(/Seal dikonfirmasi probe/, 6000);
  await closeToasts();
});
await step('Zona Transit dipublikasikan', async () => {
  const m0 = mark();
  await page.getByRole('button', { name: 'Zona Transit' }).click();
  await waitMsg(m0, isMsg('pc/ctx/zone', 'TRANSIT'), 5000, 'zona TRANSIT');
});
await step('Tutup dibuka saat Transit: event LID_OPEN, C1, skor 60, alert', async () => {
  const m0 = mark();
  await aksi('buka');
  await waitMsg(m0, (m) => m.topic === 'pc/probe01/event' && m.text.includes('"LID_OPEN"'), 6000, 'event LID_OPEN');
  await page.waitForFunction(() => document.querySelector('.tc__score-num')?.textContent.trim().startsWith('60'), null, { timeout: 6000 });
  await waitToast(/Alert/, 6000);
  await closeToasts();
});
await step('Tutup lagi lalu isi diambil 150 g: C2, skor 100', async () => {
  const m0 = mark();
  await aksi('tutup');
  await waitMsg(m0, (m) => m.topic === 'pc/probe01/event' && m.text.includes('"LID_CLOSE"'), 6000, 'event LID_CLOSE');
  await aksi('ambil 150');
  await waitMsg(m0, (m) => m.topic === 'pc/probe01/event' && m.text.includes('"WEIGHT_DELTA"'), 10000, 'event WEIGHT_DELTA');
  await page.waitForFunction(() => document.querySelector('.tc__score-num')?.textContent.trim().startsWith('100'), null, { timeout: 6000 });
  const codes = await page.locator('.tc__codes').innerText();
  expect(/C1/.test(codes) && /C2/.test(codes), 'kode skor: ' + codes);
});
await step('Kejadian dan alert dari MQTT tampil dengan payload JSON asli', async () => {
  await go('/kejadian');
  await page.locator('tr', { hasText: 'Tutup dibuka' }).first().click();
  await page.locator('.code-block', { hasText: /"type":\s*"LID_OPEN"/ }).first().waitFor({ timeout: 4000 });
  await page.keyboard.press('Escape');
  await go('/kejadian?tab=alert');
  await page.locator('tr', { hasText: 'probe01' }).filter({ hasText: 'Terbuka' }).first().waitFor({ timeout: 4000 });
});

console.log('\n[sesi]');
await step('Reboot dari menu Perintah: Last Will sesi lama diabaikan, tetap Online', async () => {
  await go('/live/probe01');
  const m0 = mark();
  await probeCommand('Reboot');
  await confirmDialog(true);
  await waitMsg(m0, isMsg('pc/probe01/cmd', 'reboot'), 5000, 'perintah reboot');
  const will = await waitMsg(m0, isMsg('pc/probe01/status', 'offline'), 10000, 'Last Will sesi lama');
  await waitMsg(m0, (m) => m.topic === 'pc/probe01/status' && m.text === 'online' && m.t >= will.t, 6000, 'status online sesi baru');
  await page.waitForTimeout(6500); // lebih lama dari jeda penundaan Last Will (5 s)
  await liveStatus(/Online/, 1000);
  await page.getByRole('button', { name: 'Detail probe' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.waitFor();
  const txt = await drawer.innerText();
  expect(/Last Will usang diabaikan\s*1\b/.test(txt), 'hitungan Last Will usang tidak naik');
  await page.keyboard.press('Escape');
  await drawer.waitFor({ state: 'detached', timeout: 3000 });
});
await step('Koneksi putus paksa: Offline setelah jeda, lalu Online lagi', async () => {
  const m0 = mark();
  await aksi('putus');
  const will = await waitMsg(m0, isMsg('pc/probe01/status', 'offline'), 5000, 'Last Will');
  await liveStatus(/Offline/, 9000);
  const shownAfter = Date.now() - will.t;
  expect(shownAfter >= 4500, `offline ditampilkan terlalu cepat (${shownAfter} ms)`);
  await liveStatus(/Online/, 20000);
});
let lwtDelay = null;
await step('Zona ATM lalu daya mati: Last Will setelah keepalive, C8 tercatat', async () => {
  await page.getByRole('button', { name: 'Zona ATM' }).click();
  await page.waitForTimeout(500);
  const lastSeen = Math.max(...msgs.filter((m) => m.topic.startsWith('pc/probe01/')).map((m) => m.t));
  const m0 = mark();
  await aksi('daya mati');
  const will = await waitMsg(m0, isMsg('pc/probe01/status', 'offline'), 70000, 'Last Will setelah keepalive');
  lwtDelay = Math.round((will.t - lastSeen) / 1000);
  expect(lwtDelay >= 30 && lwtDelay <= 60, `Last Will terkirim ${lwtDelay} s setelah pesan terakhir`);
  await liveStatus(/Offline/, 4000);
  await page.waitForFunction(() => /C8/.test(document.querySelector('.tc__codes')?.textContent || ''), null, { timeout: 4000 });
});
await step('Daya nyala: probe boot dan Online lagi', async () => {
  await aksi('daya nyala');
  await liveStatus(/Online/, 15000);
});

console.log('\n[perintah]');
await step('Mode armed: probe tidur (status Tidur)', async () => {
  const m0 = mark();
  await probeCommand('Mode armed');
  await waitMsg(m0, isMsg('pc/probe01/cmd', 'mode armed'), 5000, 'perintah mode armed');
  await waitMsg(m0, isMsg('pc/probe01/status', 'sleeping'), 15000, 'status sleeping');
  await liveStatus(/Tidur/, 5000);
  await closeToasts();
});
await step('Tare saat probe tidur ditahan broker, dijalankan saat probe bangun', async () => {
  const m0 = mark();
  await probeCommand('Tare');
  await confirmDialog(true); // trip sudah di-seal: konfirmasi hapus seal
  await waitMsg(m0, isMsg('pc/probe01/cmd', 'tare'), 5000, 'perintah tare');
  // Dashboard langsung menghapus seal trip; probe baru menjalankan tare saat bangun
  await page.waitForFunction(() => !/Aktif sejak/.test(document.querySelector('.tc__rows')?.textContent || ''), null, { timeout: 3000 });
  await page.waitForTimeout(800);
  await aksi('angkat');
  await waitMsg(m0, isMsg('pc/probe01/status', 'online'), 10000, 'probe bangun');
  await waitMsg(m0, isMsg('pc/probe01/status', 'sleeping'), 15000, 'probe tidur lagi');
  await closeToasts();
});
await step('Mode live dikirim, probe kembali Live setelah bangun', async () => {
  const m0 = mark();
  await probeCommand('Mode live');
  await waitMsg(m0, isMsg('pc/probe01/cmd', 'mode live'), 5000, 'perintah mode live');
  await page.waitForTimeout(500);
  await aksi('angkat');
  // Telemetri berikutnya: mode live dan sealed 0 (tare yang ditahan broker sudah dijalankan)
  await waitMsg(m0, (m) => m.topic === 'pc/probe01/telemetry' && m.text.includes('"mode":"live"') && m.text.includes('"sealed":0'), 15000, 'telemetri mode live tanpa seal');
  await liveStatus(/Online/, 5000);
  await closeToasts();
});
await step('Tutup trip dengan konfirmasi', async () => {
  await page.getByRole('button', { name: 'Tutup trip' }).first().click();
  await confirmDialog(true);
  await waitToast(/ditutup/, 5000);
  await closeToasts();
});

console.log('\n[sumber data]');
await step('Beralih ke simulator lalu kembali ke MQTT: data MQTT tetap ada', async () => {
  await go('/pengaturan/koneksi');
  await page.locator('.src__opt', { hasText: 'Simulator bawaan' }).click();
  await page.getByRole('button', { name: 'Beralih ke simulator' }).click();
  await page.waitForTimeout(1500);
  await go('/perangkat');
  const simRows = await page.locator('tbody tr').count();
  expect(simRows > 5, 'armada simulasi tidak kembali: ' + simRows);
  await go('/pengaturan/koneksi');
  await page.locator('.src__opt', { hasText: 'Broker MQTT' }).click();
  await page.getByRole('button', { name: /sambungkan/ }).click();
  await page.getByText('Tersambung', { exact: true }).first().waitFor({ timeout: 10000 });
  await go('/trip');
  await page.locator('tr', { hasText: 'probe01' }).first().waitFor({ timeout: 4000 });
  await closeToasts();
});

await h.finish(async () => {
  if (lwtDelay != null) console.log(`Last Will setelah daya mati: ${lwtDelay} s (keepalive 30 s × 1,5 = 45 s)`);
  ctl.end(true);
  probe.kill('SIGINT');
  await sleep(300);
  broker.kill('SIGINT');
  await sleep(300);
});
