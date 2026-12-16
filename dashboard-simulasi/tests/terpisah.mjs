// Uji keterpisahan: dashboard utama dan edisi simulasi dibuka bersamaan di satu profil browser.
// Jalankan: node tests/terpisah.mjs
//           DASHBOARD_ASLI=/path/ke/dashboard/dist/index.html node tests/terpisah.mjs
// Bawaan: ../dashboard/dist/index.html (struktur folder phantom-cassette/ di folder proyek).
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { launchBrowser, distFile, expect, outDir } from './harness.mjs';

const asliPath = path.resolve(process.env.DASHBOARD_ASLI || '../dashboard/dist/index.html');
if (!fs.existsSync(asliPath)) {
  console.log(`Dashboard utama tidak ditemukan: ${asliPath}\nAtur DASHBOARD_ASLI ke dist/index.html dashboard utama.`);
  process.exit(2);
}
const asliUrl = pathToFileURL(asliPath).href;
const shots = outDir('terpisah');
fs.mkdirSync(shots, { recursive: true });

const browser = await launchBrowser();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, colorScheme: 'light', acceptDownloads: true });
const issues = [];
let pass = 0;
let fail = 0;

async function open(url, label) {
  const page = await ctx.newPage();
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && issues.push(`[${label}] [${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => issues.push(`[${label}] [pageerror] ${e.message}`));
  await page.goto(url + '#/');
  await page.waitForSelector('.shell', { timeout: 20000 });
  await page.waitForTimeout(800);
  return page;
}
const slug = (t) => t.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 50);
let pages = [];
async function step(name, fn) {
  try {
    await fn();
    pass++;
    console.log('  ✓', name);
  } catch (e) {
    fail++;
    console.log('  ✗', name, '\n     ', String(e.message).split('\n').slice(0, 3).join(' / '));
    for (const [label, p] of pages) await p.screenshot({ path: `${shots}/gagal-${slug(name)}-${label}.png` }).catch(() => {});
  }
}
const keys = (page) => page.evaluate(() => Object.keys(localStorage).sort());
const ls = (page, k) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), k);
const go = async (page, route) => {
  await page.evaluate((r) => (location.hash = '#' + r), route);
  await page.waitForTimeout(400);
};
const deviceIds = (page) =>
  page.evaluate(() => [...new Set((document.querySelector('main')?.innerText.match(/probe\d{2}/g) || []))].sort());
/** Daftar probe di halaman Perangkat; ditunggu sampai jumlahnya sesuai (data bisa masih dimuat) atau batas waktu habis. */
async function waitDeviceIds(page, want, timeout = 12000) {
  const end = Date.now() + timeout;
  let ids = await deviceIds(page);
  while (ids.length !== want && Date.now() < end) {
    await page.waitForTimeout(400);
    ids = await deviceIds(page);
  }
  return ids;
}
/** Pemakaian localStorage dalam MB (UTF-16, 2 byte per karakter, seperti dihitung kuota Chrome). */
const usage = (page) =>
  page.evaluate(() => {
    const r = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      const g = k.split(':')[0];
      r[g] = (r[g] || 0) + ((k.length + localStorage.getItem(k).length) * 2) / 1048576;
    }
    return r;
  });
async function confirm(page) {
  const dlg = page.getByRole('alertdialog');
  await dlg.waitFor({ timeout: 3000 });
  await dlg.locator('.cbtn--primary, .cbtn--danger').click();
}

console.log(`Dashboard utama : ${asliUrl}\nEdisi simulasi  : ${distFile}\n`);

// Profil baru (localStorage kosong), lalu kedua dashboard dibuka berdampingan: dua tab, satu profil
const asli = await open(asliUrl, 'utama');
const sim = await open(distFile, 'simulasi');
pages = [
  ['utama', asli],
  ['simulasi', sim],
];

await step('Judul tab: mode video (bawaan) seperti dashboard utama, tanpa mode video berbeda', async () => {
  const [ta, tv] = [await asli.title(), await sim.title()];
  const bell = (p) => p.evaluate(() => document.querySelector('.nb')?.getAttribute('aria-label'));
  console.log(`     utama: "${ta}" (${await bell(asli)}) · simulasi mode video: "${tv}" (${await bell(sim)})`);
  expect(/PhantomCassette$/.test(ta) && /PhantomCassette$/.test(tv) && !/Simulasi/.test(tv), 'judul mode video tidak sesuai');
  // V lalu V: mode video mati, judul edisi simulasi kembali berbeda dari dashboard utama
  await sim.bringToFront();
  await sim.keyboard.press('v');
  await sim.keyboard.press('v');
  await sim.waitForTimeout(300);
  const ts = await sim.title();
  console.log(`     simulasi tanpa mode video: "${ts}"`);
  expect(/PhantomCassette Simulasi$/.test(ts), 'judul tanpa mode video: ' + ts);
  const prefs = (await ls(sim, 'pc-simulasi:settings'))?.prefs;
  const asliPrefs = (await ls(asli, 'pc-dashboard:settings'))?.prefs;
  expect(prefs?.video === false && (asliPrefs == null || !('video' in asliPrefs)), 'pilihan mode video tidak tersimpan terpisah');
});

let shared = false;
await step('Kunci penyimpanan terpisah (pc-dashboard: dan pc-simulasi:)', async () => {
  await asli.evaluate(() => window.dispatchEvent(new Event('beforeunload')));
  await sim.evaluate(() => window.dispatchEvent(new Event('beforeunload')));
  // Penanda dari tab simulasi; perubahan localStorage antar-tab sampai secara asinkron, jadi ditunggu sebentar
  await sim.evaluate(() => localStorage.setItem('pc-simulasi:__penanda', '1'));
  shared = await asli
    .waitForFunction(() => localStorage.getItem('pc-simulasi:__penanda') === '1', null, { timeout: 4000 })
    .then(() => true)
    .catch(() => false);
  await sim.evaluate(() => localStorage.removeItem('pc-simulasi:__penanda'));
  await asli.waitForTimeout(500);
  const ka = await keys(asli);
  const ks = await keys(sim);
  console.log(`     kunci dilihat dashboard utama: ${ka.join(', ')}`);
  const u = await usage(asli);
  console.log(`     pemakaian localStorage (UTF-16): utama ${(u['pc-dashboard'] || 0).toFixed(2)} MB · simulasi ${(u['pc-simulasi'] || 0).toFixed(2)} MB (terkompresi)`);
  console.log(`     file:// berbagi localStorage di Chrome: ${shared ? 'YA (awalan berbeda mencegah tabrakan)' : 'tidak'}`);
  expect(ka.some((k) => k.startsWith('pc-dashboard:')) && ks.some((k) => k.startsWith('pc-simulasi:')), 'kunci salah satu dashboard tidak ada');
  expect(ks.every((k) => k.startsWith('pc-dashboard:') || k.startsWith('pc-simulasi:')), 'ada kunci lain');
});

await step('Kuota bersama: dashboard utama tetap bisa menyimpan datanya', async () => {
  // Kuota localStorage Chrome ±10 MiB dipakai bersama semua file://. Edisi simulasi menyimpan data terkompresi,
  // jadi dashboard utama (±5 MB JSON) tetap muat. Simpan dari kedua tab, lalu periksa snapshot dashboard utama.
  await sim.evaluate(() => window.dispatchEvent(new Event('beforeunload')));
  const t0 = Date.now();
  await asli.evaluate(() => window.dispatchEvent(new Event('beforeunload')));
  const snap = await asli.evaluate(() => {
    const j = JSON.parse(localStorage.getItem('pc-dashboard:data:sim') || 'null');
    return j && { savedAt: j.savedAt, devices: j.devices?.length, events: j.events?.length };
  });
  const u = await usage(asli);
  const total = Object.values(u).reduce((a, b) => a + b, 0);
  console.log(`     snapshot utama: ${snap?.devices} probe, ${snap?.events} event · total terpakai ${total.toFixed(2)} dari 10 MB`);
  expect(snap && snap.savedAt >= t0 - 1000 && snap.devices === 12, 'dashboard utama gagal menyimpan snapshot terbaru');
  expect((u['pc-simulasi'] || 0) < 1, `data simulasi terlalu besar: ${(u['pc-simulasi'] || 0).toFixed(2)} MB`);
  expect(total < 8, `total pemakaian ${total.toFixed(2)} MB terlalu dekat dengan kuota`);
});

await step('Tema gelap di simulasi tidak mengubah tema dashboard utama', async () => {
  await go(sim, '/pengaturan/preferensi');
  await sim.locator('[aria-label="Tema"] .seg__item', { hasText: 'Gelap' }).click();
  await sim.waitForTimeout(200);
  expect((await sim.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'simulasi tidak gelap');
  await asli.reload();
  await asli.waitForSelector('.shell', { timeout: 20000 });
  expect((await asli.evaluate(() => document.documentElement.dataset.theme)) === 'light', 'dashboard utama ikut gelap');
  expect((await ls(sim, 'pc-simulasi:settings'))?.prefs?.theme === 'dark', 'tema simulasi tidak tersimpan');
  expect((await ls(asli, 'pc-dashboard:settings'))?.prefs?.theme !== 'dark', 'tema dashboard utama berubah');
});

await step('Data demo simulasi dibuat ulang (4 probe): dashboard utama tetap 12 probe', async () => {
  await go(sim, '/pengaturan/simulator');
  const inp = sim.getByLabel('Jumlah probe demo');
  await inp.fill('4');
  await inp.press('Enter');
  await sim.getByRole('button', { name: 'Buat ulang data demo' }).click();
  await confirm(sim);
  await sim.locator('.toast', { hasText: 'Data demo dibuat ulang' }).first().waitFor({ timeout: 20000 });
  await go(sim, '/perangkat');
  const idsSim = await waitDeviceIds(sim, 4);
  await asli.reload();
  await asli.waitForSelector('.shell', { timeout: 20000 });
  await go(asli, '/perangkat');
  const idsAsli = await waitDeviceIds(asli, 12);
  const restored = await asli.evaluate(() => JSON.parse(localStorage.getItem('pc-dashboard:data:sim') || 'null')?.devices?.length);
  console.log(`     simulasi: ${idsSim.length} probe · utama: ${idsAsli.length} probe (snapshot utama: ${restored} probe)`);
  expect(idsSim.length === 4 && idsAsli.length === 12 && restored === 12, 'jumlah probe tidak sesuai');
});

await step('Ambang probe virtual hanya tersimpan di simulasi', async () => {
  await go(sim, '/pengaturan/ambang');
  await sim.getByLabel('Ambang cahaya tutup terbuka (lx)').fill('80');
  await sim.getByRole('button', { name: 'Simpan ambang' }).click();
  await sim.waitForTimeout(300);
  expect((await ls(sim, 'pc-simulasi:settings'))?.sim?.firmware?.luxOpen === 80, 'ambang tidak tersimpan');
  const a = await ls(asli, 'pc-dashboard:settings');
  expect(!a?.sim?.firmware, 'pengaturan dashboard utama memuat ambang simulasi');
  await asli.screenshot({ path: `${shots}/utama.png` });
  await sim.screenshot({ path: `${shots}/simulasi.png` });
});

await step('Hapus semua data di simulasi: data dashboard utama tetap ada', async () => {
  const before = (await keys(asli)).filter((k) => k.startsWith('pc-dashboard:'));
  await go(sim, '/pengaturan/data');
  await sim.getByRole('button', { name: 'Hapus semua' }).click();
  await Promise.all([sim.waitForEvent('load', { timeout: 15000 }), confirm(sim)]);
  await sim.waitForSelector('.shell', { timeout: 20000 });
  const after = (await keys(asli)).filter((k) => k.startsWith('pc-dashboard:'));
  expect(before.length > 0 && before.every((k) => after.includes(k)), `kunci utama hilang: ${before.filter((k) => !after.includes(k)).join(', ')}`);
  expect((await sim.evaluate(() => document.documentElement.dataset.theme)) === 'light', 'pengaturan simulasi tidak terhapus');
});

await step('Hapus semua data di dashboard utama: data simulasi tetap ada', async () => {
  await sim.evaluate(() => window.dispatchEvent(new Event('beforeunload')));
  const before = (await keys(sim)).filter((k) => k.startsWith('pc-simulasi:'));
  await go(asli, '/pengaturan/data');
  await asli.getByRole('button', { name: 'Hapus semua' }).click();
  await Promise.all([asli.waitForEvent('load', { timeout: 15000 }), confirm(asli)]);
  await asli.waitForSelector('.shell', { timeout: 20000 });
  const after = (await keys(sim)).filter((k) => k.startsWith('pc-simulasi:'));
  expect(before.length > 0 && before.every((k) => after.includes(k)), `kunci simulasi hilang: ${before.filter((k) => !after.includes(k)).join(', ')}`);
});

console.log(`\nLulus ${pass}, gagal ${fail}. Masalah konsol: ${issues.length}`);
for (const i of issues.slice(0, 20)) console.log('  ', i);
console.log(`Hasil keterpisahan: localStorage file:// ${shared ? 'dipakai bersama oleh kedua dashboard' : 'tidak dipakai bersama'} di browser uji.`);
await browser.close();
process.exit(fail || issues.length ? 1 : 0);
