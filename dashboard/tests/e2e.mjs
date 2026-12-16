// Uji interaksi end-to-end pada dist/index.html (Playwright + Chrome).
// Jalankan: node tests/e2e.mjs            (semua)
//           node tests/e2e.mjs ack,rules   (hanya grup tertentu)
import fs from 'node:fs';
import { startHarness, expect } from './harness.mjs';

const only = (process.argv[2] || '').split(',').filter(Boolean);
const h = await startHarness({ only });
const { page, step, group, go, lastToast, closeToasts, hash, confirmDialog, pickMulti } = h;

// --------------------------------------------------------------- mulai
await h.openFresh('/');

if (group('shell')) {
  await step('Ringkasan tampil dengan KPI dan banner alert', async () => {
    await page.waitForSelector('.kpis');
    expect(await page.locator('.kpis').isVisible(), 'KPI tidak tampil');
  });
  await step('Palet perintah: Ctrl+K, cari, Enter pindah halaman', async () => {
    await page.keyboard.press('Control+k');
    const dlg = page.getByRole('dialog');
    await dlg.waitFor();
    await page.keyboard.type('perangkat');
    await page.waitForTimeout(150);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    expect((await hash()).startsWith('#/perangkat'), 'tidak pindah ke /perangkat: ' + (await hash()));
  });
  await step('Pintasan G lalu T ke daftar trip', async () => {
    await page.locator('body').click({ position: { x: 5, y: 890 } }).catch(() => {});
    await page.keyboard.press('g');
    await page.keyboard.press('t');
    await page.waitForTimeout(300);
    expect((await hash()) === '#/trip', 'hash ' + (await hash()));
  });
  await step('Pintasan ? membuka daftar pintasan, Escape menutup', async () => {
    await page.keyboard.press('Shift+/');
    await page.getByRole('dialog').waitFor({ timeout: 2000 });
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 2000 });
  });
  await step('Menu tema: pilih Gelap lalu Terang', async () => {
    await page.getByRole('button', { name: 'Tema tampilan' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Gelap' }).or(page.getByRole('menuitem', { name: 'Gelap' })).first().click();
    await page.waitForTimeout(200);
    expect((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'tema tidak gelap');
    await page.getByRole('button', { name: 'Tema tampilan' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Terang' }).or(page.getByRole('menuitem', { name: 'Terang' })).first().click();
    await page.waitForTimeout(200);
    expect((await page.evaluate(() => document.documentElement.dataset.theme)) === 'light', 'tema tidak terang');
  });
  await step('Sidebar diciutkan dan dilebarkan', async () => {
    await page.getByRole('button', { name: 'Ciutkan sidebar' }).click();
    await page.waitForTimeout(250);
    expect(await page.locator('.sb.is-collapsed').count(), 'sidebar tidak ciut');
    await page.getByRole('button', { name: 'Lebarkan sidebar' }).click();
    await page.waitForTimeout(250);
    expect(!(await page.locator('.sb.is-collapsed').count()), 'sidebar tidak lebar');
  });
  await step('Lonceng notifikasi membuka daftar alert', async () => {
    await page.locator('.nb').click();
    await page.waitForSelector('.popover', { timeout: 2000 });
    await page.keyboard.press('Escape');
  });
  await step('Rute tidak dikenal menampilkan halaman 404', async () => {
    await go('/tidak-ada');
    expect(await page.getByText('Halaman tidak ditemukan').count(), '404 tidak tampil');
  });
}

if (group('overview')) {
  await step('Ringkasan: rentang 7 dan 30 hari, tabel grafik', async () => {
    await go('/');
    for (const r of ['7 hari', '30 hari', '24 jam']) {
      await page.locator('[aria-label="Rentang waktu"] .seg__item', { hasText: r }).first().click();
      await page.waitForTimeout(200);
    }
    await page.getByRole('button', { name: 'Tampilkan tabel' }).first().click();
    await page.waitForSelector('.sbc__table table');
    await page.getByRole('button', { name: 'Tampilkan grafik' }).first().click();
  });
  await step('Ringkasan: tombol Tinjau pada banner alert ke tab alert', async () => {
    const b = page.getByRole('button', { name: 'Tinjau' }).first();
    if (!(await b.count())) return console.log('     (tidak ada banner alert, dilewati)');
    await b.click();
    await page.waitForTimeout(300);
    expect((await hash()).includes('tab=alert'), 'hash ' + (await hash()));
    expect(await page.getByRole('tab', { name: /Alert/, selected: true }).count(), 'tab alert tidak aktif');
  });
  await step('Palet: cari probe05 membuka detail probe', async () => {
    await page.keyboard.press('Control+k');
    await page.getByRole('dialog').waitFor();
    await page.keyboard.type('probe05');
    await page.waitForTimeout(150);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    const drawer = await page.locator('.drawer').count();
    const h = await hash();
    expect(drawer || h.includes('probe05'), 'tidak membuka probe05');
    if (drawer) await page.keyboard.press('Escape');
  });
  await step('Laci probe: ubah nama, kirim tare, tutup', async () => {
    await go('/perangkat');
    await page.locator('table tbody tr', { hasText: 'probe07' }).first().click();
    const d = page.locator('.drawer');
    await d.waitFor();
    const edit = d.getByRole('button', { name: /Ubah/ }).first();
    await edit.click();
    await d.locator('#pd-name').fill('Kaset KD-07 (uji)');
    await d.getByRole('button', { name: 'Simpan' }).click();
    await page.waitForTimeout(200);
    expect((await d.innerText()).includes('Kaset KD-07 (uji)'), 'nama tidak berubah');
    await d.getByRole('button', { name: 'Tare' }).click();
    // Bila probe sedang di-seal, tare meminta konfirmasi lebih dulu
    if (await page.getByRole('alertdialog').count()) await confirmDialog(true);
    const t = await lastToast();
    expect(/tare/i.test(t), 'toast: ' + t);
    await closeToasts();
    await page.keyboard.press('Escape');
    await d.waitFor({ state: 'detached' });
  });
  await step('Pantauan langsung: menu Perintah mengirim mode armed', async () => {
    await go('/live/probe01');
    await page.getByRole('button', { name: /Perintah/ }).click();
    const item = page.getByRole('menuitem', { name: /Mode armed/ });
    if (await item.isDisabled().catch(() => false)) {
      await page.keyboard.press('Escape');
      return console.log('     (probe01 sudah armed, dilewati)');
    }
    await item.click();
    const t = await lastToast();
    expect(/mode armed|armed/i.test(t), 'toast: ' + t);
    await closeToasts();
    await page.getByRole('button', { name: /Perintah/ }).click();
    await page.getByRole('menuitem', { name: /Mode live/ }).click();
    await closeToasts();
  });
  await step('Navigasi ponsel: buka lembar navigasi dan pindah halaman', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: 'Buka navigasi' }).click();
    await page.locator('.navsheet').waitFor({ timeout: 2000 });
    await page.locator('.navsheet .sb__item', { hasText: 'Trip' }).first().click();
    await page.waitForTimeout(400);
    expect((await hash()) === '#/trip', 'hash ' + (await hash()));
    expect(!(await page.locator('.navsheet').isVisible().catch(() => false)), 'lembar navigasi tidak tertutup');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(300);
  });
}

if (group('devices')) {
  await step('Perangkat: cari "KD-03" menyisakan 1 baris', async () => {
    await go('/perangkat');
    await page.getByLabel('Cari perangkat').fill('KD-03');
    await page.waitForTimeout(250);
    const n = await page.locator('table tbody tr').count();
    expect(n === 1, 'baris: ' + n);
    await page.getByLabel('Cari perangkat').fill('');
  });
  await step('Perangkat: filter status lalu reset', async () => {
    await pickMulti('Status', 'Online');
    const n = await page.locator('table tbody tr').count();
    expect(n >= 1, 'tidak ada baris online');
    const reset = page.getByRole('button', { name: 'Reset filter' }).first();
    if (await reset.count()) await reset.click();
  });
  await step('Perangkat: urutkan kolom', async () => {
    const sortBtns = page.locator('th .tbl__sort');
    expect((await sortBtns.count()) > 0, 'tidak ada kolom yang bisa diurutkan');
    await sortBtns.nth(1).click();
    await page.waitForTimeout(150);
    expect(await page.locator('th[aria-sort="ascending"], th[aria-sort="descending"]').count(), 'aria-sort tidak berubah');
  });
  await step('Perangkat: tampilan kartu dan kembali ke tabel', async () => {
    const seg = page.getByRole('group', { name: 'Tampilan' }).or(page.locator('[aria-label="Tampilan"]'));
    const items = seg.first().locator('.seg__item');
    if ((await items.count()) >= 2) {
      await items.nth(1).click();
      await page.waitForTimeout(250);
      await items.nth(0).click();
    } else throw new Error('toggle tampilan tidak ditemukan');
  });
  await step('Perangkat: klik baris membuka laci detail probe', async () => {
    await page.locator('table tbody tr').first().click();
    await page.locator('.drawer').waitFor({ timeout: 3000 });
    await page.keyboard.press('Escape');
    await page.locator('.drawer').waitFor({ state: 'detached', timeout: 3000 });
  });
  await step('Tambah probe: validasi lalu berhasil', async () => {
    const add = page.getByRole('button', { name: /Tambah probe/ }).first();
    await add.click();
    const dlg = page.getByRole('dialog');
    await dlg.waitFor();
    await dlg.locator('#ap-id').fill('');
    await dlg.getByRole('button', { name: 'Tambah probe' }).click();
    await page.waitForTimeout(150);
    expect(await dlg.locator('.field__error').count(), 'tidak ada pesan validasi');
    await dlg.locator('#ap-id').fill('probe13');
    await dlg.locator('#ap-name').fill('Kaset Uji 13');
    await dlg.getByRole('button', { name: 'Tambah probe' }).click();
    await dlg.waitFor({ state: 'detached', timeout: 3000 });
    const t = await lastToast();
    expect(/probe13|Kaset Uji 13|ditambahkan/i.test(t), 'toast: ' + t);
    await closeToasts();
  });
}

if (group('devices')) {
  await step('Hapus probe13 lewat laci dengan konfirmasi', async () => {
    await go('/perangkat');
    await page.locator('table tbody tr', { hasText: 'probe13' }).first().click();
    const d = page.locator('.drawer');
    await d.waitFor();
    await d.getByRole('button', { name: 'Hapus probe' }).click();
    await confirmDialog(true);
    await page.waitForTimeout(300);
    expect(!(await page.locator('table tbody tr', { hasText: 'probe13' }).count()), 'probe13 masih ada');
    await closeToasts();
  });
}

if (group('trips')) {
  await step('Trip: tab Berjalan dan filter tier', async () => {
    await go('/trip');
    await page.getByRole('tab', { name: /Berjalan/ }).click();
    await page.waitForTimeout(200);
    await page.getByRole('tab', { name: /Semua/ }).click();
    await pickMulti('Tier', 'Tinggi');
    await page.waitForTimeout(200);
    const rows = await page.locator('table tbody tr').count();
    expect(rows >= 1, 'tidak ada trip Tinggi');
    await page.getByRole('button', { name: 'Reset filter' }).first().click();
  });
  await step('Trip: rentang 30 hari memunculkan paginasi', async () => {
    await page.locator('[aria-label="Rentang waktu mulai trip"] .seg__item', { hasText: '30 hari' }).click();
    await page.waitForTimeout(250);
    expect(await page.locator('.pager').count(), 'paginasi tidak ada');
    await page.getByRole('button', { name: 'Halaman berikutnya' }).click();
    await page.waitForTimeout(150);
    expect((await page.locator('.pager__pages').innerText()).includes('2'), 'halaman tidak pindah');
  });
  await step('Trip: urutkan skor', async () => {
    await page.locator('th .tbl__sort', { hasText: 'Skor' }).click();
    await page.waitForTimeout(150);
    const first = await page.locator('table tbody tr').first().innerText();
    expect(first.length > 0, 'tabel kosong');
  });
  await step('Trip: klik baris membuka detail trip dan kembali', async () => {
    await page.locator('table tbody tr').first().click();
    await page.waitForTimeout(400);
    expect((await hash()).startsWith('#/trip/TRP-'), 'hash ' + (await hash()));
    await page.waitForSelector('.td-stats');
    await page.getByRole('link', { name: /Semua trip/ }).click();
    await page.waitForTimeout(300);
    expect((await hash()) === '#/trip', 'tidak kembali');
  });
  await step('Trip: ekspor CSV mengunduh file', async () => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.getByRole('button', { name: 'Ekspor CSV' }).click()]);
    expect(/^trip-.*\.csv$/.test(dl.suggestedFilename()), dl.suggestedFilename());
    await closeToasts();
  });
}

if (group('newtrip')) {
  await step('Trip baru: dialog, pilih probe, mulai, pindah ke pantauan langsung', async () => {
    await go('/');
    await page.getByRole('button', { name: 'Trip baru' }).first().click();
    const dlg = page.getByRole('dialog');
    await dlg.waitFor();
    await dlg.getByRole('button', { name: 'Mulai trip' }).click();
    await dlg.waitFor({ state: 'detached', timeout: 4000 });
    await page.waitForTimeout(400);
    expect((await hash()).startsWith('#/live/'), 'hash ' + (await hash()));
    await closeToasts();
  });
  await step('Pantauan langsung: zona Preparasi lalu jendela beku', async () => {
    await page.getByRole('button', { name: /Zona Preparasi/ }).click();
    await page.waitForTimeout(300);
    await page.getByRole('switch', { name: 'Jendela beku' }).click();
    await page.waitForTimeout(200);
    expect((await page.getByRole('switch', { name: 'Jendela beku' }).getAttribute('data-state')) === 'checked', 'freeze tidak aktif');
    await page.getByRole('switch', { name: 'Jendela beku' }).click();
  });
  await step('Pantauan langsung: tabel grafik dan jeda', async () => {
    await page.getByRole('button', { name: 'Tampilkan tabel' }).first().click();
    await page.waitForTimeout(200);
    await page.getByRole('button', { name: 'Tampilkan grafik' }).first().click();
    await page.getByRole('button', { name: 'Jeda pembaruan' }).click();
    await page.getByRole('button', { name: 'Lanjutkan pembaruan' }).click();
  });
  await step('Pantauan langsung: tutup trip dengan konfirmasi', async () => {
    await page.getByRole('button', { name: 'Tutup trip' }).first().click();
    await confirmDialog(true);
    const t = await lastToast();
    expect(/ditutup/.test(t), 'toast: ' + t);
    await closeToasts();
  });
}

if (group('scenario')) {
  await step('Skenario B di probe01 menghasilkan skor 100 dan alert', async () => {
    await go('/live/probe01');
    await page.getByRole('tab', { name: /Skenario/ }).click();
    const before = await page.evaluate(() => document.querySelector('.nb')?.getAttribute('aria-label'));
    await page.locator('.sim__scenarios li', { hasText: 'B · Trip mencurigakan' }).getByRole('button', { name: 'Jalankan' }).click();
    await page.waitForSelector('.sim__run.is-done', { timeout: 90000 });
    const cap = await page.locator('.sim__caption').innerText();
    expect(/skor 100/.test(cap), 'caption: ' + cap);
    const score = await page.locator('.tc__score').innerText().catch(() => '');
    const after = await page.evaluate(() => document.querySelector('.nb')?.getAttribute('aria-label'));
    expect(before !== after, `jumlah alert tidak berubah (${before} → ${after})`);
    console.log('     skor panel:', score.replace(/\s+/g, ' ').slice(0, 80));
    await closeToasts();
  });
}

if (group('scenario')) {
  await step('Skenario A (trip normal) di probe01: skor 0', async () => {
    await go('/live/probe01');
    await page.getByRole('tab', { name: /Skenario/ }).click();
    const done = page.locator('.sim__run.is-done');
    if (await done.count()) {
      await page.locator('.sim__run').getByRole('button', { name: 'Tutup' }).click();
      await page.locator('.sim__run').waitFor({ state: 'detached', timeout: 3000 });
    }
    await page.locator('.sim__scenarios li', { hasText: 'A · Trip normal' }).getByRole('button', { name: 'Jalankan' }).click();
    await page.waitForSelector('.sim__run.is-done', { timeout: 120000 });
    const cap = await page.locator('.sim__caption').innerText();
    expect(/skor 0/i.test(cap), 'caption: ' + cap);
    await closeToasts();
  });
  await step('Skenario D (sabotase) di probe01: C7 C8 C9', async () => {
    await page.locator('.sim__run').getByRole('button', { name: 'Tutup' }).click();
    await page.locator('.sim__run').waitFor({ state: 'detached', timeout: 3000 });
    await page.locator('.sim__scenarios li', { hasText: 'D · Sabotase probe' }).getByRole('button', { name: 'Jalankan' }).click();
    await page.waitForSelector('.sim__run.is-done', { timeout: 150000 });
    const cap = await page.locator('.sim__caption').innerText();
    console.log('     caption D:', cap.trim().slice(0, 120));
    await closeToasts();
  });
}

if (group('events')) {
  await step('Kejadian: filter tipe dan kode', async () => {
    await go('/kejadian');
    await page.getByRole('tab', { name: /Semua kejadian/ }).click();
    await pickMulti('Tipe', 'Gerakan');
    await page.waitForTimeout(200);
    const txt = await page.locator('table tbody').innerText();
    expect(!/Tutup dibuka/.test(txt), 'filter tipe tidak bekerja');
    await page.getByRole('button', { name: 'Reset filter' }).first().click();
  });
  await step('Kejadian: hanya yang menambah skor', async () => {
    await page.getByRole('switch', { name: 'Hanya yang menambah skor' }).click();
    await page.waitForTimeout(200);
    const weights = await page.locator('table tbody tr td:nth-child(7)').allInnerTexts();
    expect(weights.every((w) => w.trim().startsWith('+')) || !weights.length, 'ada bobot 0: ' + weights.slice(0, 5));
    await page.getByRole('switch', { name: 'Hanya yang menambah skor' }).click();
  });
  await step('Kejadian: klik batang grafik menyaring tabel, chip menghapus', async () => {
    await page.locator('[aria-label="Rentang waktu"] .seg__item', { hasText: '24 jam' }).click();
    const hits = page.locator('.sbc__hit');
    const n = await hits.count();
    expect(n === 24, 'batang: ' + n);
    await hits.nth(n - 1).click();
    await page.waitForTimeout(200);
    expect(await page.locator('.ev-chip').count(), 'chip filter tidak muncul');
    await page.getByRole('button', { name: 'Hapus filter rentang grafik' }).click();
    expect(!(await page.locator('.ev-chip').count()), 'chip tidak hilang');
  });
  await step('Kejadian: halaman 2 membekukan daftar', async () => {
    await page.locator('[aria-label="Rentang waktu"] .seg__item', { hasText: '7 hari' }).click();
    await page.waitForTimeout(250);
    await page.getByRole('button', { name: 'Halaman berikutnya' }).click();
    await page.waitForSelector('.ev-frozen', { timeout: 2000 });
    await page.locator('.ev-frozen .link-btn').click();
    await page.waitForTimeout(200);
    expect(!(await page.locator('.ev-frozen').count()), 'jeda tidak hilang');
  });
  await step('Kejadian: klik baris membuka laci event dengan payload', async () => {
    await page.locator('table tbody tr', { hasText: 'Probe · seq' }).first().click();
    await page.locator('.drawer').waitFor({ timeout: 3000 });
    expect(await page.locator('.drawer .code-block').count(), 'payload tidak tampil');
    await page.keyboard.press('Escape');
    await page.locator('.drawer').waitFor({ state: 'detached', timeout: 3000 });
  });
  await step('Kejadian: ekspor CSV', async () => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.getByRole('button', { name: 'Ekspor CSV' }).click()]);
    expect(/^kejadian-.*\.csv$/.test(dl.suggestedFilename()), dl.suggestedFilename());
    const p = await dl.path();
    const text = fs.readFileSync(p, 'utf8');
    expect(text.split('\n').length > 2 && text.includes('Waktu (ISO);Probe;Seq'), 'isi CSV aneh');
    await closeToasts();
  });
}

if (group('ack')) {
  await step('Alert: validasi catatan, lalu acknowledge', async () => {
    await go('/kejadian?tab=alert');
    await page.waitForTimeout(300);
    const open = await page.locator('table tbody tr.is-open').count();
    expect(open >= 1, 'tidak ada alert terbuka');
    await page.locator('table tbody tr.is-open').first().getByRole('button', { name: 'Acknowledge' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.waitFor();
    await dlg.getByRole('button', { name: 'Acknowledge' }).click();
    await page.waitForTimeout(150);
    expect(await dlg.locator('.field__error').count(), 'validasi catatan tidak muncul');
    await dlg.locator('.ack__chip').first().click();
    await dlg.getByRole('button', { name: 'Acknowledge' }).click();
    await dlg.waitFor({ state: 'detached', timeout: 3000 });
    const t = await lastToast();
    expect(/acknowledge/.test(t), 'toast: ' + t);
    await closeToasts();
  });
  await step('Alert: tab Ditangani menampilkan catatan', async () => {
    await page.locator('[aria-label="Status alert"] .seg__item', { hasText: 'Ditangani' }).click();
    await page.waitForTimeout(200);
    const txt = await page.locator('table tbody').innerText();
    expect(/Sudah dicek|Diteruskan|Uji coba/.test(txt), 'catatan tidak tampil');
  });
  await step('Alert: pilih banyak lalu acknowledge massal (bila ada)', async () => {
    await page.locator('[aria-label="Status alert"] .seg__item', { hasText: 'Terbuka' }).click();
    await page.waitForTimeout(200);
    const rows = await page.locator('table tbody tr.is-open').count();
    if (!rows) return console.log('     (tidak ada alert terbuka lagi, dilewati)');
    await page.getByRole('checkbox', { name: 'Pilih semua baris di halaman ini' }).click();
    await page.getByRole('button', { name: /^Acknowledge \d+$/ }).click();
    const dlg = page.getByRole('dialog');
    await dlg.waitFor();
    await dlg.locator('#ack-note').fill('Uji massal dari skrip e2e.');
    await dlg.getByRole('button', { name: 'Acknowledge' }).click();
    await dlg.waitFor({ state: 'detached', timeout: 3000 });
    await closeToasts();
  });
}

if (group('rules')) {
  await step('Aturan: ubah bobot C1, penjaga navigasi, simpan', async () => {
    await go('/pengaturan/aturan');
    const c1 = page.getByLabel('Bobot C1');
    await c1.fill('70');
    await page.waitForTimeout(150);
    expect(await page.locator('.save-bar.is-dirty').count(), 'bar simpan tidak aktif');
    expect(await page.locator('.set__nav-dot').count(), 'titik belum disimpan tidak ada');
    await page.locator('.sb__item', { hasText: 'Ringkasan' }).first().click();
    await confirmDialog(false);
    expect((await hash()).startsWith('#/pengaturan'), 'tetap di pengaturan');
    await page.getByRole('button', { name: 'Simpan aturan' }).click();
    const t = await lastToast();
    expect(/disimpan/.test(t), 'toast: ' + t);
    await closeToasts();
  });
  await step('Aturan: validasi ambang tier', async () => {
    await page.getByLabel('Ambang tier Tinggi').fill('20');
    await page.waitForTimeout(150);
    expect(await page.getByText('Harus lebih besar dari ambang Sedang').count(), 'validasi tier tidak muncul');
    await page.getByRole('button', { name: 'Batalkan' }).click();
  });
  await step('Aturan: pratinjau skor merespons kode', async () => {
    const before = await page.locator('.pv__result').innerText();
    await page.locator('.pv__code', { hasText: 'C2' }).click();
    await page.waitForTimeout(150);
    const after = await page.locator('.pv__result').innerText();
    expect(before !== after, 'pratinjau tidak berubah');
  });
  await step('Aturan: isi nilai bawaan lalu simpan', async () => {
    await page.getByRole('button', { name: 'Isi nilai bawaan' }).click();
    await page.getByRole('button', { name: 'Simpan aturan' }).click();
    await closeToasts();
    expect((await page.getByLabel('Bobot C1').inputValue()) === '60', 'C1 bukan 60');
  });
}

if (group('connection')) {
  await step('Koneksi: pilih MQTT memunculkan form dan validasi URL', async () => {
    await go('/pengaturan/koneksi');
    await page.locator('.src__opt', { hasText: 'Broker MQTT' }).click();
    await page.locator('#conn-url').fill('http://salah');
    await page.getByRole('button', { name: 'Uji koneksi' }).click();
    await page.waitForTimeout(150);
    expect(await page.locator('.field__error').count(), 'validasi URL tidak muncul');
    await page.locator('#conn-url').fill('wss://broker.hivemq.com:8884/mqtt');
    expect(await page.locator('.pub').count(), 'peringatan broker publik tidak muncul');
  });
  await step('Koneksi: salin konfigurasi Mosquitto', async () => {
    await page.getByRole('button', { name: 'Salin' }).click();
    const t = await lastToast();
    expect(/disalin|menyalin/i.test(t), 'toast: ' + t);
    await closeToasts();
  });
}

if (group('prefs')) {
  await step('Preferensi: tema gelap lewat segmented, kepadatan padat', async () => {
    await go('/pengaturan/preferensi');
    await page.locator('[aria-label="Tema"] .seg__item', { hasText: 'Gelap' }).click();
    await page.waitForTimeout(200);
    expect((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'bukan gelap');
    await page.locator('[aria-label="Kepadatan"] .seg__item', { hasText: 'Padat' }).click();
    expect((await page.evaluate(() => document.documentElement.dataset.density)) === 'compact', 'bukan padat');
    await page.locator('[aria-label="Kepadatan"] .seg__item', { hasText: 'Nyaman' }).click();
    await page.locator('[aria-label="Tema"] .seg__item', { hasText: 'Terang' }).click();
  });
  await step('Preferensi: nama operator divalidasi dan disimpan', async () => {
    const inp = page.getByLabel('Nama operator');
    await inp.fill('A');
    expect(await page.getByText('Minimal 2 karakter').count(), 'validasi nama tidak muncul');
    await inp.fill('Operator Uji');
    await page.getByRole('button', { name: 'Simpan', exact: true }).click();
    await page.waitForSelector('.op__ok', { timeout: 2000 });
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('pc-dashboard:settings')).prefs.operatorName);
    expect(stored === 'Operator Uji', 'tersimpan: ' + stored);
  });
  await step('Preferensi: bunyi alert dinyalakan dan dites', async () => {
    await page.getByRole('switch', { name: 'Bunyi alert' }).click();
    await page.getByRole('button', { name: 'Tes bunyi' }).click();
    await page.getByRole('switch', { name: 'Bunyi alert' }).click();
  });
}

if (group('simsettings')) {
  await step('Simulator: kecepatan, anomali, autopilot per probe', async () => {
    await go('/pengaturan/simulator');
    await page.locator('[aria-label="Kecepatan autopilot"] .seg__item', { hasText: '5×' }).click();
    await page.locator('[aria-label="Tingkat anomali"] .seg__item', { hasText: 'Tinggi' }).click();
    const sw = page.getByRole('switch', { name: 'Autopilot Kaset KD-05' });
    const st0 = await sw.getAttribute('data-state');
    await sw.click();
    await page.waitForTimeout(150);
    expect((await sw.getAttribute('data-state')) !== st0, 'autopilot tidak berubah');
    await sw.click();
    await page.locator('[aria-label="Kecepatan autopilot"] .seg__item', { hasText: '1×' }).click();
    await page.locator('[aria-label="Tingkat anomali"] .seg__item', { hasText: 'Normal' }).click();
  });
}

if (group('data')) {
  await step('Data: unduh snapshot JSON', async () => {
    await go('/pengaturan/data');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.getByRole('button', { name: 'Unduh JSON' }).click()]);
    const j = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    expect(Array.isArray(j.trips) && Array.isArray(j.events) && j.events.length > 100, 'isi snapshot aneh');
    const withRaw = j.events.filter((e) => e.raw).length;
    expect(withRaw > 0, 'event tanpa payload JSON');
    await closeToasts();
  });
  await step('Data: hapus semua data lokal memuat ulang ke keadaan awal', async () => {
    await page.getByRole('button', { name: 'Hapus semua' }).click();
    await Promise.all([page.waitForEvent('load', { timeout: 15000 }), confirmDialog(true)]);
    await page.waitForSelector('.shell', { timeout: 20000 });
    await page.waitForTimeout(800);
    const s = await page.evaluate(() => JSON.parse(localStorage.getItem('pc-dashboard:settings') || '{}'));
    expect(!s.prefs || s.prefs.operatorName !== 'Operator Uji', 'pengaturan tidak terhapus');
  });
}

await h.finish();
