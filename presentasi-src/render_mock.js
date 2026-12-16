const { chromium } = require('/opt/node-tools/node_modules/playwright');
(async () => {
  const [,, src, out] = process.argv;
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });
  await p.goto('file://' + src);
  await p.waitForTimeout(300);
  // report overflow of elements beyond body
  const issues = await p.evaluate(() => {
    const r = [];
    document.querySelectorAll('.card, .tile, td, .zbtn, .btn, .chip, .pill').forEach(el => {
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) r.push(el.className + ': ' + el.textContent.trim().slice(0, 40));
    });
    const c = document.querySelector('.content').getBoundingClientRect();
    document.querySelectorAll('.card').forEach(el => { const b = el.getBoundingClientRect(); if (b.bottom > c.bottom - 4) r.push('card beyond content: ' + el.textContent.trim().slice(0, 30)); });
    return r;
  });
  console.log('issues:', JSON.stringify(issues));
  await p.screenshot({ path: out });
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
