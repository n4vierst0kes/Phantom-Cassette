// Screenshot semua halaman edisi simulasi pada beberapa ukuran layar dan tema, plus cek overflow horizontal.
// Jalankan: node tests/shots.mjs [light,dark] [1440,1024,768,390] [rute,...]
// Putaran kedua memakai mode video (nama file mode-video-*): rute VIDEO_ROUTES, plus cek kata yang
// menandai simulasi di setiap halaman kecuali Pengaturan › Skenario. MODE=biasa|video untuk satu putaran saja.
import { launchBrowser, outDir, distFile as file } from './harness.mjs';
import path from 'node:path';
import fs from 'node:fs';

const themes = (process.argv[2] || 'light,dark').split(',');
const widths = (process.argv[3] || '1440,1024,768,390').split(',').map(Number);
const HEIGHT = { 1440: 900, 1280: 800, 1024: 768, 768: 1024, 390: 844 };
const ROUTES = (process.argv[4] || '/,/live,/perangkat,/trip,TRIP,/kejadian,/kejadian?tab=alert,/pengaturan/aturan,/pengaturan/simulator,/pengaturan/ambang,/pengaturan/skenario,/pengaturan/preferensi,/pengaturan/data').split(',');
const VIDEO_ROUTES = (process.env.VIDEO_ROUTES || '/,/live/probe01,/perangkat,/trip,TRIP,/kejadian,/pengaturan/aturan,/pengaturan/skenario').split(',');
const MODES = process.env.MODE ? [process.env.MODE] : ['biasa', 'video'];
const FORBIDDEN = /simulasi|simulator|virtual|autopilot|demo|tiruan/i;
const out = process.env.SHOTS_DIR || outDir('layar');
fs.mkdirSync(out, { recursive: true });

const browser = await launchBrowser();
const problems = [];
const tableScroll = [];
for (const mode of MODES) for (const theme of themes) {
  for (const w of widths) {
    const h = HEIGHT[w] || 900;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, deviceScaleFactor: 1 });
    // Mode video aktif bawaan; putaran biasa mematikannya sebelum halaman dimuat
    await ctx.addInitScript((video) => {
      const k = 'pc-simulasi:settings';
      if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ prefs: { video } }));
    }, mode === 'video');
    const page = await ctx.newPage();
    const issues = [];
    page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && issues.push(m.text()));
    page.on('pageerror', (e) => issues.push(e.message));
    await page.goto(file + '#/');
    await page.waitForSelector('.shell', { timeout: 20000 });
    await page.waitForTimeout(600);
    let tripId = null;
    for (const r0 of mode === 'video' ? VIDEO_ROUTES : ROUTES) {
      let r = r0;
      if (r0 === 'TRIP') {
        tripId ??= await page.evaluate(() => {
          // trip dengan skor tertinggi yang punya event (tampilan detail paling lengkap)
          const app = document.querySelector('#app').__vue_app__;
          const fleet = app.config.globalProperties.$pinia._s.get('fleet');
          const t = [...fleet.trips].filter((x) => x.status === 'closed').sort((a, b) => b.score - a.score)[0];
          return t?.id;
        });
        r = '/trip/' + tripId;
      }
      await page.setViewportSize({ width: w, height: h });
      await page.evaluate((x) => (location.hash = '#' + x), r);
      await page.waitForTimeout(900);
      const m = await page.evaluate(() => {
        const el = document.getElementById('main');
        return { sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, dw: document.documentElement.scrollWidth, iw: window.innerWidth };
      });
      if (m.sw > m.cw + 1 || m.dw > m.iw + 1) problems.push(`${theme} ${w} ${r}: overflow horizontal main ${m.sw}/${m.cw}, doc ${m.dw}/${m.iw}`);
      const wraps = await page.evaluate(() =>
        [...document.querySelectorAll('.tbl-wrap, .tp-wrap')]
          .filter((el) => el.offsetParent && el.scrollWidth > el.clientWidth + 1)
          .map((el) => `${el.querySelector('table')?.getAttribute('aria-label') || el.className} ${el.scrollWidth}/${el.clientWidth}`),
      );
      if (wraps.length) tableScroll.push(`${theme} ${w} ${r}: ${wraps.join('; ')}`);
      if (mode === 'video' && r0 !== '/pengaturan/skenario') {
        const line = (await page.evaluate(() => document.body.innerText)).split('\n').find((l) => FORBIDDEN.test(l));
        if (line) problems.push(`video ${theme} ${w} ${r}: kata simulasi tampil: "${line.trim().slice(0, 90)}"`);
      }
      const fullH = Math.min(6000, Math.max(h, m.sh + (h - (await page.evaluate(() => document.getElementById('main').clientHeight)))));
      await page.setViewportSize({ width: w, height: fullH });
      await page.waitForTimeout(350);
      const name = (mode === 'video' ? 'mode-video-' : '') + (r0 === 'TRIP' ? 'trip-detail' : r0.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'ringkasan') + `-${theme}-${w}.png`;
      await page.screenshot({ path: path.join(out, name) });
    }
    if (issues.length) problems.push(`${mode} ${theme} ${w}: konsol ${issues.length}: ${issues.slice(0, 3).join(' | ')}`);
    await ctx.close();
  }
}
await browser.close();
console.log(problems.length ? 'MASALAH:\n' + problems.join('\n') : 'Tidak ada overflow horizontal atau error konsol.');
console.log(tableScroll.length ? 'Tabel bergulir horizontal:\n' + [...new Set(tableScroll)].join('\n') : 'Tidak ada tabel yang bergulir horizontal.');
