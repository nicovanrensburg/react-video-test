/* Drives the running app the way a thumb does, using real touch events, at phone sizes.
   php artisan serve --port=8123 & node tests/Browser/phone.cjs http://localhost:8123 [screenshot dir]
   PART=flow, random, recall or fit runs one part, so they can run side by side. */
const { chromium } = require('playwright');
const assert = require('node:assert');
const base = process.argv[2] || 'http://localhost:8123', shots = process.argv[3], runs = part => !process.env.PART || process.env.PART === part;

(async () => {
  const browser = await chromium.launch();
  const open = async (width, height, scheme = 'light') => {
    const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, colorScheme: scheme });
    const page = await ctx.newPage(); page.setDefaultTimeout(8000); const cdp = await ctx.newCDPSession(page);
    page.errors = []; page.on('pageerror', e => page.errors.push(e.message)); page.on('console', m => m.type() === 'error' && page.errors.push(m.text()));
    page.swipe = async (dx, dy, sel = '.live, .ask') => {
      const b = await page.locator(sel).first().boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 3;
      const at = (type, k) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx * k, y: y + dy * k }] });
      await at('touchStart', 0); for (let i = 1; i <= 8; i++) await at('touchMove', i / 8); await at('touchEnd', 1); await page.waitForTimeout(350);
    };
    const tap = page.tap.bind(page); page.tap = async sel => { await tap(sel); await page.waitForTimeout(60); }; // the click follows the touch
    page.shot = n => shots && page.screenshot({ path: `${shots}/${n}.png` });
    page.state = () => page.evaluate(() => JSON.parse(localStorage.getItem('ground-school-v1')));
    await page.goto(base); await page.waitForSelector('.home'); await page.waitForTimeout(400);
    return page;
  };
  const step = m => console.log('ok', m);

  let p = await open(390, 844);
  if (runs('flow')) {
  await p.shot('home');
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); step('home fits the width');

  // Learn: left = understood, right = needs more
  await p.tap('#learn'); await p.shot('learn');
  const first = await p.textContent('.live h2');
  await p.swipe(-30, 0); assert.equal(await p.textContent('.live h2'), first); step('a short nudge does nothing');
  const cdp = await p.context().newCDPSession(p), pt = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const angle = () => p.evaluate(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.live')).transform); return Math.atan2(m.b, m.a) * 57.3; });
  for (const [y, sign] of [[200, -1], [650, 1]]) { await pt('touchStart', 250, y); for (let i = 1; i <= 6; i++) await pt('touchMove', 250 - 20 * i, y); assert(Math.sign(await angle()) === sign && Math.abs(await angle()) > 3); if (sign < 0) await p.shot('drag');
    for (let i = 5; i >= 3; i--) await pt('touchMove', 250 - 20 * i, y); await pt('touchEnd'); await p.waitForTimeout(800); assert.equal(await p.textContent('.live h2'), first); assert(Math.abs(await angle()) < .1); }
  step('a card tilts from where it is held, and pulling it back cancels');
  await p.swipe(-200, 10); let s = await p.state();
  assert.deepEqual(Object.values(s.reviews).map(r => r.status), ['known']); assert.notEqual(await p.textContent('.live h2'), first); step('left marks a card understood');
  await p.tap('#undo'); assert.equal(await p.textContent('.live h2'), first); assert.deepEqual((await p.state()).reviews, {}); step('undo'); await p.waitForTimeout(400); // it flies back in
  await p.swipe(-200, 0);
  const second = await p.textContent('.live h2');
  await p.swipe(200, 10); assert(await p.locator('#sheet[open] .src a').first().isVisible()); await p.shot('learn-more');
  assert.deepEqual(Object.values((await p.state()).reviews).map(r => r.status), ['known', 'more']); step('right opens the FAA text and marks it for review');
  await p.tap('#sheet [data-close]'); await p.waitForTimeout(100);
  let seen = 0; while (await p.textContent('.live h2') !== second && seen < 9) { await p.swipe(-200, 0); seen++; }
  assert.equal(seen, 5); step('the card comes back five cards later');
  await p.waitForTimeout(2200); // sync
  await p.tap('#back');
  assert.equal(await p.evaluate(() => fetch('/api/state').then(r => r.json()).then(j => Object.keys(j.reviews).length)), 7); step('swipes reach the server');
  await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForSelector('#review'); step('progress comes back from the server');

  // Test: four directions
  await p.tap('#test'); await p.shot('test-intro'); await p.tap('#exam'); await p.shot('test');
  for (const [d, dx, dy] of [['up', 5, -160], ['left', -160, 5], ['right', 160, 5], ['down', 5, 160]]) {
    const text = await p.textContent(`.ans[data-d=${d}] span`), i = (await p.state()).run.at;
    await p.swipe(dx, dy); s = await p.state(); assert.equal(s.run.answers[i], text); assert.equal(s.run.at, i + 1);
  }
  step('each direction picks its own answer');
  await p.tap('.ans[data-d=down]'); await p.waitForTimeout(300); assert.equal((await p.state()).run.at, 5); step('tapping works too');
  await p.tap('#prev'); assert.equal(await p.locator('.ans.picked').count(), 1); step('previous shows the earlier answer');
  await p.reload(); await p.waitForSelector('#resume'); await p.shot('home-used'); await p.tap('#resume'); assert.match(await p.textContent('.top'), /Question 5 of 60/); step('a test survives a reload');
  await p.tap('#over'); await p.shot('overview'); await p.tap('#back');
  for (let i = 4; i < 60; i++) { // answer the rest, 80% right, from the bank
    const want = await p.evaluate(async i => { window.bank ??= await (await fetch('/api/bank')).json(); const it = JSON.parse(localStorage.getItem('ground-school-v1')).run.items[i], q = bank.questions.find(q => q.id === it.q); return i % 5 ? q.correct : q.wrong[0]; }, i);
    const d = await p.$$eval('.ans', (l, w) => l.find(t => t.querySelector('span').textContent === w).dataset.d, want);
    await p.tap(`.ans[data-d=${d}]`); await p.waitForTimeout(240);
  }
  await p.tap('#end'); await p.waitForSelector('.score'); await p.shot('results');
  s = await p.state(); assert.equal(s.attempts[0].total, 60); step(`finished: ${await p.textContent('.score')}`);
  await p.waitForTimeout(2200);
  const srv = await p.evaluate(() => fetch('/api/state').then(r => r.json())); assert.equal(srv.attempts[0].correct, s.attempts[0].correct); step('the server marks the test the same');
  await p.tap('#study'); await p.waitForSelector('.live'); step('missed cards go to review'); await p.tap('#back');

  // The normal test shows each answer with its sources, stops the clock meanwhile, and locks it
  await p.tap('#test'); await p.tap('#go');
  const bankOf = i => p.evaluate(async i => { window.bank ??= await (await fetch('/api/bank')).json(); const it = JSON.parse(localStorage.getItem('ground-school-v1')).run.items[i], q = bank.questions.find(q => q.id === it.q); return { correct: q.correct, wrong: q.wrong[0] }; }, i);
  const give = async want => { const d = await p.$$eval('.ans', (l, w) => l.find(t => t.querySelector('span').textContent === w).dataset.d, want), [x, y] = { up: [5, -160], down: [5, 160], left: [-160, 5], right: [160, 5] }[d]; await p.swipe(x, y); await p.waitForSelector('#sheet[open]'); };
  let b = await bankOf(0); await give(b.wrong);
  assert.equal(await p.textContent('#sheet-title'), 'Not quite'); assert.equal(await p.textContent('#sheet .r'), b.correct); assert(await p.locator('#sheet .src blockquote').count() > 0); assert.match(await p.locator('#sheet .src a').first().getAttribute('href'), /^https:/); await p.shot('test-wrong');
  step('a wrong answer shows the right one with its FAA quotes and links');
  const t0 = await p.textContent('#clock'); await p.waitForTimeout(2300); assert.equal(await p.textContent('#clock'), t0);
  await p.reload(); await p.waitForTimeout(1500); await p.tap('#resume'); await p.waitForSelector('#sheet[open]'); assert.equal(await p.textContent('#clock'), t0); step('the clock stops while you read, even if the app is closed');
  await p.tap('#sheet [data-close]'); assert.match(await p.textContent('.top'), /Question 2 of 60/); await p.waitForTimeout(2300); assert.notEqual(await p.textContent('#clock'), t0); step('the clock runs again on the next question');
  b = await bankOf(1); await give(b.correct); assert.equal(await p.textContent('#sheet-title'), 'Correct'); await p.shot('test-right'); await p.tap('#sheet [data-close]');
  await p.tap('#prev'); await p.tap('#prev'); await p.shot('test-locked'); assert.equal(await p.locator('.wrong-one').count(), 1); const held = JSON.stringify((await p.state()).run.answers); await p.swipe(0, -160); await p.waitForSelector('#sheet[open] .src'); assert.equal(JSON.stringify((await p.state()).run.answers), held); await p.tap('#sheet [data-close]');
  await p.tap('#why'); await p.waitForSelector('#sheet[open] .src'); await p.tap('#sheet [data-close]'); assert.match(await p.textContent('.top'), /Question 3 of 60/);
  await p.tap('#prev'); await p.tap('#next'); step('seen answers are locked and can be read again');
  await p.tap('#over'); assert.equal(await p.locator('.grid60 .bad').count(), 1); await p.shot('overview-marked'); await p.tap('#end'); await p.tap('#yes'); await p.waitForSelector('.score'); await p.waitForTimeout(2200);
  s = await p.state(); assert.equal(s.attempts.at(-1).correct, 1); assert.equal(s.outbox.attempts.length, 0); step('it scores and reaches the server'); await p.tap('#back');

  // Practice gives feedback after each answer
  await p.tap('#practice'); await p.swipe(0, -160); await p.shot('practice-answer'); assert(await p.locator('#sheet .src').first().isVisible()); await p.tap('#sheet [data-close]'); await p.waitForTimeout(100);
  assert.match(await p.textContent('.top'), /Question 2 of 10/); step('practice shows the cited answer, then moves on');

  // Offline
  await p.tap('#quit'); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForSelector('.home'); await p.waitForTimeout(500);
  await p.context().setOffline(true); await p.reload(); await p.waitForSelector('.home'); await p.tap('#learn'); await p.swipe(-200, 0); step('works offline');
  await p.context().setOffline(false); await p.waitForTimeout(2500); assert.equal((await p.state()).outbox.reviews.length, 0); step('offline swipes sync afterwards');
  const errs = p.errors.filter(e => !/ERR_INTERNET_DISCONNECTED|Failed to fetch/.test(e)); assert.deepEqual(errs, []);

  }

  // Random 10
  if (runs('random')) {
    p = await open(390, 844); await p.route('**/api/state', r => r.abort());
    const cards = await p.evaluate(async () => (await (await fetch('/api/bank')).json()).cards), ids = cards.map(c => c.id), byTitle = Object.fromEntries(cards.map(c => [c.title, c.id]));
    assert.equal(Object.keys(byTitle).length, ids.length);
    const start = async st => { await p.evaluate(st => localStorage.setItem('ground-school-v1', JSON.stringify(st)), st); await p.reload(); await p.waitForSelector('#random'); };
    const left = async () => parseInt((await p.textContent('#random small')));
    const known = l => Object.fromEntries(l.map(id => [id, { status: 'known', at: 1000 }]));
    const deal = async () => { const got = [], flagged = []; await p.tap('#random');
      while (await p.locator('.live').count()) { const t = byTitle[await p.textContent('.live h2')]; got.push(t); if (await p.locator('.live .flag').count()) flagged.push(t); await p.tap('#known'); await p.waitForTimeout(230); }
      return { got, flagged }; };

    await start({}); assert.equal(await left(), ids.length); await p.shot('home-random');
    const one = await deal(); await p.shot('random-done'); assert.equal(new Set(one.got).size, 10); assert.deepEqual(one.flagged, []);
    await p.tap('#ten'); await p.tap('#back'); assert.equal(await left(), ids.length - 10);
    const two = await deal(); assert(!two.got.some(id => one.got.includes(id))); step('random 10 deals ten new cards each time');

    const seen = ids.slice(0, 100); await start({ reviews: known(seen), struggle: { [seen[3]]: 2 } });
    const three = await deal(); assert.deepEqual(three.flagged, [seen[3]]); assert.equal(three.got.length, 10); assert.equal(three.got.filter(id => seen.includes(id)).length, 1); assert.equal((await p.state()).struggle[seen[3]], 1); step('one of the ten is a card you struggle with');
    await start({ reviews: { ...known(seen), [seen[5]]: { status: 'more', at: 1000 } } }); assert.deepEqual((await deal()).flagged, [seen[5]]); step('cards already marked learn more count');

    await start({ reviews: known(ids.slice(4)) }); assert.equal(await left(), 4);
    const last = await deal(); assert.equal(last.got.length, 10); assert(ids.slice(0, 4).every(id => last.got.includes(id))); assert.match(await p.textContent('.page'), /seen every card/); await p.shot('random-reset');
    await p.tap('#hm'); const after = await left(); assert(after > ids.length - 10 && after <= ids.length); assert.equal(Object.keys((await p.state()).reviews).length, ids.length); step(`after the last card the count starts again (${after}) and progress stays`);

    // Misses in a test, both ways of taking it, and learn more swipes with undo
    await start({}); await p.tap('#random'); await p.tap('#more'); await p.waitForSelector('#sheet[open]'); await p.tap('#sheet [data-close]'); assert.deepEqual(Object.values((await p.state()).struggle), [1]);
    await p.tap('#undo'); assert.deepEqual((await p.state()).struggle, {}); step('learn more counts, and undo takes it back');
    for (const how of ['#go', '#exam']) {
      await start({}); await p.tap('#test'); await p.tap(how);
      const it = (await p.state()).run.items[0], q = await p.evaluate(async id => (await (await fetch('/api/bank')).json()).questions.find(q => q.id === id), it.q);
      await p.tap(`.ans[data-d=${['up', 'left', 'right', 'down'][it.opts.indexOf(q.wrong[0])]}]`);
      if (how === '#go') { await p.waitForSelector('#sheet[open]'); await p.tap('#sheet [data-close]'); }
      await p.waitForTimeout(300); await p.tap('#over'); await p.tap('#end'); await p.tap('#yes'); await p.waitForSelector('.score');
      assert.deepEqual((await p.state()).struggle, { [q.card]: 1 }); await p.tap('#back'); if (how === '#go') { await p.tap('#random'); for (let i = 0; i < 10 && !await p.locator('.live .flag').count(); i++) { await p.tap('#known'); await p.waitForTimeout(230); } await p.shot('random-hard'); assert.equal(byTitle[await p.textContent('.live h2')], q.card); }
    }
    step('a missed test question brings its card back, counted once'); assert.deepEqual(p.errors.filter(e => !/Failed to|ERR_FAILED/.test(e)), []);
  }

  // Acronyms
  if (runs('recall')) {
    p = await open(390, 844); await p.route('**/api/state', r => r.abort());
    const bank = await p.evaluate(async () => (await fetch('/api/bank')).json()), acronyms = bank.cards.filter(c => c.recall), titles = by => acronyms.filter(c => c.recall.by === by).map(c => c.title);
    const shown = () => p.$$eval('.live .recall button', l => l.map(b => getComputedStyle(b.querySelector('span')).visibility === 'visible'));
    assert.match(await p.textContent('#acronyms'), new RegExp(`0 of ${acronyms.length} understood`)); await p.tap('#acronyms'); await p.shot('acronyms');
    assert.deepEqual(await p.$$eval('.rows', l => l.map(u => [...u.querySelectorAll('b')].map(b => b.textContent))), [titles('faa'), titles('pilots')]); step('every acronym is listed once, the FAA\'s apart from the pilots\'');
    for (const [title, own] of [['IMSAFE', true], ['ARROW', false]]) {
      const c = acronyms.find(c => c.title === title); await p.tap(`[data-card="${c.id}"]`);
      assert.deepEqual(await p.$$eval('#sheet .recall span', l => l.map(s => s.textContent)), c.recall.letters.map(l => l[1])); assert.equal(await p.locator('#sheet .src blockquote').count(), c.sources.length);
      assert.equal(await p.getByText('Pilots made up this memory aid').count(), own ? 0 : 1); await p.shot(`acronym-${title}`); await p.tap('#sheet [data-close]');
    }
    step('one opens with its letters, its quotes and whose it is');

    await p.tap('#go'); assert.equal(await p.textContent('.live h2'), 'ARROW'); assert.deepEqual(await shown(), [false, false, false, false, false]); await p.shot('recall');
    await p.swipe(-30, 0); assert(!(await shown()).includes(true)); step('letters start covered, and a nudge does not uncover them');
    await p.tap('.live .recall li:nth-child(3) button'); assert.deepEqual(await shown(), [false, false, true, false, false]);
    await p.tap('.live h2'); await p.tap('.live .recall li:nth-child(3) button'); assert.deepEqual(await shown(), [true, true, true, false, false]); await p.waitForTimeout(250); await p.shot('recall-some'); step('a tap uncovers that letter, or the next one');
    await p.tap('.live [data-all]'); assert(!(await shown()).includes(false)); await p.tap('.live [data-all]'); assert(!(await shown()).includes(true)); step('show all and cover all');
    await p.swipe(-200, 0); assert.equal(await p.textContent('.live h2'), acronyms[1].title); assert(!(await shown()).includes(true));
    for (let i = 0; i < acronyms[1].recall.letters.length; i++) await p.tap('.live h2'); // more letters than fit: the card scrolls along
    await p.waitForTimeout(600); assert(!(await shown()).includes(false)); const [row, box] = await Promise.all(['.live .recall li:last-child', '.live .scroll'].map(s => p.locator(s).boundingBox())); assert(row.y + row.height <= box.y + box.height + 1); step('a long one scrolls to each letter');
    await p.swipe(200, 0); await p.waitForSelector('#sheet[open] .recall'); await p.tap('#sheet [data-close]'); await p.tap('#back');
    assert.equal(await p.locator('.rows .flag').count(), 2); assert.match(await p.textContent('.top'), new RegExp(`1 of ${acronyms.length} understood`)); step('swipes sort them, and closing goes back to the list');

    await p.tap('#quiz'); const { items } = (await p.state()).run, card = Object.fromEntries(acronyms.map(c => [c.id, c])), q = bank.questions.find(q => q.id === items[0].q);
    assert.equal(items.length, 10); assert(items.every(it => card[bank.questions.find(q => q.id === it.q).card])); await p.swipe(0, -160); await p.waitForSelector('#sheet[open]');
    assert.equal(await p.locator('#sheet .src blockquote').first().textContent(), `“${card[q.card].sources[q.source].text}”`); assert.equal(await p.locator('#sheet .src blockquote').count(), card[q.card].sources.length); await p.shot('recall-answer'); step('practice asks about them, and the quote behind the answer comes first');

    // Every one of them fits a narrow phone from side to side
    p = await open(360, 560); await p.route('**/api/state', r => r.abort()); await p.tap('#acronyms'); await p.tap('#go'); const wide = [];
    for (const c of acronyms) { assert.equal(await p.textContent('.live h2'), c.title); await p.tap('.live [data-all]');
      if (await p.evaluate(() => [document.documentElement, ...document.querySelectorAll('.live .scroll, .live .cite, .live .recall b, .live .recall span')].some(e => e.scrollWidth > e.clientWidth + 1))) wide.push(c.title);
      await p.tap('#known'); await p.waitForTimeout(200); }
    assert.deepEqual(wide, []); assert.match(await p.textContent('h1'), new RegExp(`all ${acronyms.length} cards`)); step(`all ${acronyms.length} fit a narrow phone`); assert.deepEqual(p.errors.filter(e => !/Failed to|ERR_FAILED/.test(e)), []);
  }

  // Every question must fit on small phones without scrolling
  if (!runs('fit')) return browser.close();
  const bank = await p.evaluate(async () => (await fetch('/api/bank')).json()), PARTS = 2;
  const check = async (w, h, part) => {
    const page = await open(w, h), qs = bank.questions.filter((_, i) => i % PARTS === part), tight = [];
    // Shortest answers up and down, longest side by side in the narrow tiles, is the worst case.
    const items = qs.map(q => { const o = [q.correct, ...q.wrong].sort((a, b) => a.length - b.length); return { q: q.id, opts: [o[0], o[2], o[3], o[1]] }; });
    await page.evaluate(items => localStorage.setItem('ground-school-v1', JSON.stringify({ run: { id: 'x', mode: 'test', items, answers: items.map(() => null), at: 0, start: Date.now() } })), items);
    await page.reload(); await page.tap('#resume');
    for (let i = 0; i < qs.length; i++) {
      const bad = await page.evaluate(() => { const a = document.querySelector('.ask'), q = document.querySelector('.stem'); return q.scrollHeight > q.clientHeight + 1 || a.scrollHeight > a.clientHeight + 1 || document.documentElement.scrollWidth > innerWidth; });
      if (bad) tight.push(qs[i].stem);
      if (i < qs.length - 1) { await page.evaluate(() => document.querySelector('.ans').click()); await page.waitForFunction(n => document.querySelector('.top').textContent.includes(`Question ${n} of`), i + 2); }
    }
    await page.context().close(); return tight;
  };
  await Promise.all([[390, 664], [375, 553], [360, 560]].map(async ([w, h]) => {
    const tight = (await Promise.all([...Array(PARTS).keys()].map(k => check(w, h, k)))).flat();
    console.log(tight.length ? 'NOT OK' : 'ok', `${w}x${h}: ${bank.questions.length - tight.length} of ${bank.questions.length} questions fit`, tight); if (tight.length) process.exitCode = 1;
  }));
  p = await open(1280, 800); await p.shot('desktop');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
