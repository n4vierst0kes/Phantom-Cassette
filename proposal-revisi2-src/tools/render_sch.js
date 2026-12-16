// Usage: node render_sch.js <input.html> <output.png>
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [inp, out] = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 800, height: 1000 }, deviceScaleFactor: 2 });
  await page.goto('file://' + path.resolve(inp), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const issues = await page.evaluate(() => {
    const res = [];
    const svg = document.querySelector('svg');
    const vb = svg.viewBox.baseVal;
    for (const t of svg.querySelectorAll('text')) {
      const b = t.getBBox();
      const id = t.getAttribute('data-claude-text-id');
      if (b.x < 0 || b.x + b.width > vb.width - 4 || b.y + b.height > vb.height) res.push(`${id}: outside viewBox (${b.x.toFixed(0)}..${(b.x + b.width).toFixed(0)}, bottom ${(b.y + b.height).toFixed(0)})`);
      const g = t.closest('g[data-claude-anchor]');
      const r = g && g.querySelector(':scope > rect');
      if (r) {
        const rx = +r.getAttribute('x'), rw = +r.getAttribute('width');
        if (b.x < rx + 2 || b.x + b.width > rx + rw - 4) res.push(`${id}: outside its box (${b.x.toFixed(0)}..${(b.x + b.width).toFixed(0)} vs ${rx}..${rx + rw})`);
      }
    }
    // pairwise overlap of texts
    const ts = [...svg.querySelectorAll('text')].map(t => ({ id: t.getAttribute('data-claude-text-id'), b: t.getBBox() }));
    for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) {
      const a = ts[i].b, c = ts[j].b;
      if (a.x < c.x + c.width && c.x < a.x + a.width && a.y < c.y + c.height && c.y < a.y + a.height) res.push(`overlap: ${ts[i].id} / ${ts[j].id}`);
    }
    return res;
  });
  console.log(issues.length ? issues.join('\n') : 'no text issues');
  await page.locator('svg').screenshot({ path: out });
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
