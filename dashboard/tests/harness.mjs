// Alat bantu bersama untuk uji browser (Playwright + Chrome) pada dist/index.html.
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

export const distFile = pathToFileURL(path.resolve('dist/index.html')).href;
/** Folder hasil uji (screenshot gagal, log): <temp>/pc-dashboard-uji/<nama> */
export const outDir = (name) => path.join(os.tmpdir(), 'pc-dashboard-uji', name);

export const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

/** Playwright dari dependensi proyek (npm i -D playwright); bila tidak ada, instalasi global lingkungan uji. */
async function loadChromium() {
  for (const spec of ['playwright', '/opt/node-tools/node_modules/playwright/index.mjs']) {
    try {
      return (await import(spec)).chromium;
    } catch {
      /* coba berikutnya */
    }
  }
  throw new Error('Playwright belum terpasang. Jalankan: npm i -D playwright && npx playwright install chromium');
}

/** Chrome sistem bila ada (atau CHROME_PATH), selain itu Chromium bawaan Playwright. */
export async function launchBrowser() {
  const chromium = await loadChromium();
  const executablePath = process.env.CHROME_PATH || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
  const args = process.getuid?.() === 0 ? ['--no-sandbox'] : []; // Chrome menolak berjalan sebagai root tanpa ini
  return chromium.launch({ executablePath, args });
}

export async function startHarness({ only = [], viewport = { width: 1440, height: 900 }, shotsDir = outDir('e2e') } = {}) {
  fs.mkdirSync(shotsDir, { recursive: true });
  const browser = await launchBrowser();
  const ctx = await browser.newContext({ viewport, colorScheme: 'light', acceptDownloads: true });
  const page = await ctx.newPage();
  const consoleIssues = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') consoleIssues.push(`[${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => consoleIssues.push('[pageerror] ' + e.message));

  let pass = 0;
  let fail = 0;
  const slug = (s) => s.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 60);

  /** `allowConsole`: pola pesan konsol yang memang diharapkan di langkah ini (mis. koneksi ditolak). */
  async function step(name, fn, { allowConsole = null } = {}) {
    const before = consoleIssues.length;
    try {
      await fn();
      if (allowConsole) {
        for (let i = consoleIssues.length - 1; i >= before; i--) if (allowConsole.test(consoleIssues[i])) consoleIssues.splice(i, 1);
      }
      if (consoleIssues.length > before) throw new Error('Konsol: ' + consoleIssues.slice(before).join(' | '));
      pass++;
      console.log('  ✓', name);
      return true;
    } catch (e) {
      fail++;
      console.log('  ✗', name, '\n     ', String(e.message).split('\n').slice(0, 3).join(' / '));
      await page.screenshot({ path: `${shotsDir}/fail-${slug(name)}.png` }).catch(() => {});
      // Bersihkan overlay yang mungkin masih terbuka supaya langkah berikutnya tidak ikut gagal
      for (let i = 0; i < 3; i++) await page.keyboard.press('Escape').catch(() => {});
      await page.waitForTimeout(300);
      return false;
    }
  }
  function group(name) {
    if (only.length && !only.includes(name)) return false;
    console.log(`\n[${name}]`);
    return true;
  }
  async function go(route) {
    await page.evaluate((r) => (location.hash = '#' + r), route);
    await page.waitForTimeout(350);
  }
  async function lastToast() {
    await page.waitForSelector('.toast', { timeout: 4000 });
    return page.locator('.toast .toast__title').last().innerText();
  }
  async function waitToast(re, timeout = 8000) {
    const loc = page.locator('.toast .toast__title', { hasText: re });
    await loc.first().waitFor({ timeout });
    return loc.first().innerText();
  }
  async function closeToasts() {
    for (const b of await page.locator('.toast__close').all()) await b.click().catch(() => {});
  }
  const hash = () => page.evaluate(() => location.hash);
  async function confirmDialog(accept = true) {
    const dlg = page.getByRole('alertdialog');
    await dlg.waitFor({ timeout: 3000 });
    await dlg.locator(accept ? '.cbtn--primary, .cbtn--danger' : '.cbtn--secondary').click();
    await dlg.waitFor({ state: 'detached', timeout: 3000 });
  }
  async function pickMulti(label, optionText) {
    await page.locator('.ms-trigger', { hasText: label }).first().click();
    await page.locator('.ms__opt', { hasText: optionText }).first().click();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
  }
  async function selectOption(triggerSel, optionText) {
    await page.locator(triggerSel).click();
    await page.getByRole('option', { name: optionText }).first().click();
  }
  /** Buka dashboard dengan localStorage kosong. */
  async function openFresh(route = '/') {
    await page.goto(distFile + '#' + route);
    await page.evaluate(() => localStorage.clear());
    await page.goto(distFile + '#' + route);
    await page.reload();
    await page.waitForSelector('.shell', { timeout: 20000 });
    await page.waitForTimeout(800);
  }
  async function finish(extra) {
    console.log(`\nLulus ${pass}, gagal ${fail}. Masalah konsol total: ${consoleIssues.length}`);
    for (const c of consoleIssues.slice(0, 20)) console.log('  ', c);
    await extra?.();
    await browser.close();
    process.exit(fail ? 1 : 0);
  }

  return { browser, ctx, page, consoleIssues, step, group, go, lastToast, waitToast, closeToasts, hash, confirmDialog, pickMulti, selectOption, openFresh, finish };
}
