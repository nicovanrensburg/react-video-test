/* Checks that the serverless build opens and works with no connection, and picks up a new version.
   python3 tools/static.py web && node tests/Browser/offline.cjs [live url] */
const { chromium } = require('playwright');
const assert = require('node:assert'), http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const live = process.argv[2], root = path.join(__dirname, '../../build/web');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const step = m => console.log('ok', m);

(async () => {
  let update = false;
  const server = http.createServer((q, r) => {
    const url = q.url.split('?')[0], f = path.join(root, url === '/' ? 'index.html' : url);
    if (!fs.existsSync(f)) return r.writeHead(404).end();
    let body = fs.readFileSync(f);
    if (update && url === '/') body = String(body).replace('<html lang="en">', '<html lang="en" data-new>');
    if (update && url === '/sw.js') body = String(body).replace(/ground-school-web-\w+/, 'ground-school-web-next');
    r.writeHead(200, { 'content-type': types[path.extname(f)] || 'text/plain' }).end(body);
  });
  await new Promise(ok => server.listen(0, ok));
  const base = live || `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  let page = await ctx.newPage(); const errors = [];
  const watch = p => p.on('pageerror', e => errors.push(e.message)); watch(page);
  const saved = p => p.waitForFunction(() => /works offline/.test(document.querySelector('#offline')?.textContent), null, { timeout: 20000 });

  await page.goto(base); await saved(page); step('one visit saves the app');
  await page.close(); if (!live) { server.closeAllConnections(); await new Promise(ok => server.close(ok)); }
  await ctx.setOffline(true); page = await ctx.newPage(); watch(page);
  const failed = []; page.on('requestfailed', r => failed.push(r.url()));
  await page.goto(base); await page.waitForSelector('.home'); step('opens in a new tab with no connection');
  assert(await page.evaluate(async () => { await document.fonts.ready; return ['16px "Bebas Neue"', '16px Inter', '600 16px Inter'].every(f => document.fonts.check(f)) && document.fonts.size === [...document.fonts].filter(f => f.status === 'loaded').length; })); step('fonts are there');
  await page.tap('#learn'); await page.waitForSelector('#known'); await page.tap('#known'); await page.waitForTimeout(500);
  await page.tap('#more'); await page.waitForSelector('#sheet[open] blockquote'); step('learn shows the FAA quotes');
  await page.goto(base + '/?from=homescreen'); await page.waitForSelector('.home');
  const s = await page.evaluate(() => JSON.parse(localStorage.getItem('ground-school-v1'))); assert.equal(Object.keys(s.reviews).length, 2); step('progress survives closing it');
  await page.tap('#test'); await page.tap('#go');
  for (let i = 0; i < 60; i++) { await page.waitForFunction(n => document.querySelector('.top')?.textContent.includes(`Question ${n} of 60`), i + 1); await page.tap('.ans[data-d=up]'); await page.waitForSelector('#sheet[open] blockquote'); await page.tap('#sheet [data-close]'); }
  await page.waitForSelector('.score'); step('a whole test can be taken and scored: ' + await page.textContent('.score'));
  assert.deepEqual(failed, []); assert.deepEqual(errors, []); step('nothing was asked of the network');

  if (!live) {
    update = true; await new Promise(ok => server.listen(new URL(base).port, ok)); await ctx.setOffline(false);
    await page.goto(base); 
    for (let i = 0; await page.evaluate(async () => (await caches.keys()).join()) !== 'ground-school-web-next'; i++) { assert(i < 60, 'the update never installed'); await page.waitForTimeout(250); }
    await page.reload(); assert(await page.evaluate(() => 'new' in document.documentElement.dataset));
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('ground-school-v1')).attempts.length), 1); step('a new version arrives and keeps progress');
  }
  await browser.close(); server.closeAllConnections(); server.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
