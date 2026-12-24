/* Ground school: swipe to learn, swipe to answer. No framework and no build step.
   Works offline and keeps progress in this browser; when window.GROUND_SCHOOL.api is set it also syncs with Laravel. */
{
const CFG = window.GROUND_SCHOOL || { bank: 'bank.json' };
const app = document.getElementById('app'), sheet = document.getElementById('sheet'), toastEl = document.getElementById('toast');
const TEST = { size: 60, minutes: 120, pass: 70 }; // FAA knowledge test table, October 2024, test code PAR
const DIRS = ['up', 'left', 'right', 'down'];
const ARROW = { up: 'M12 20V5M5 11l7-7 7 7', down: 'M12 4v15M5 13l7 7 7-7', left: 'M20 12H5M11 5l-7 7 7 7', right: 'M4 12h15M13 5l7 7-7 7' };
const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const arrow = d => `<svg viewBox="0 0 24 24" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ARROW[d]}"/></svg>`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16));
const clock = s => `${s / 3600 | 0}:${String((s % 3600) / 60 | 0).padStart(2, '0')}:${String(s % 60 | 0).padStart(2, '0')}`;
const $ = (q, el = app) => el.querySelector(q), $$ = (q, el = app) => [...el.querySelectorAll(q)];

// ---------- saved state ----------
const KEY = 'ground-school-v1';
// struggle: how much trouble each card is giving. round: when the current pass through all the cards began.
let S = { reviews: {}, attempts: [], run: null, struggle: {}, round: 0, outbox: { reviews: [], attempts: [], reset: false } };
try { const saved = JSON.parse(localStorage.getItem(KEY)); if (saved) S = { ...S, ...saved }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };

let syncing = false;
async function call(method, path, body) {
  const xsrf = document.cookie.match(/XSRF-TOKEN=([^;]+)/);
  const r = await fetch(CFG.api + path, { method, credentials: 'same-origin', body: body && JSON.stringify(body),
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(xsrf && { 'X-XSRF-TOKEN': decodeURIComponent(xsrf[1]) }) } });
  if (!r.ok) throw Object.assign(new Error(`${method} ${path}: ${r.status}`), { status: r.status });
  return r.status === 204 ? null : r.json();
}
// Send what was done on this phone, then merge what the server holds. Anything unsent waits for the next try.
async function sync() {
  if (!CFG.api || syncing) return;
  syncing = true;
  const box = S.outbox;
  try {
    const remote = await call('GET', '/state');
    if (box.reset) { await call('DELETE', '/state'); box.reset = false; remote.reviews = {}; remote.attempts = []; save(); }
    while (box.reviews.length) { const batch = box.reviews.slice(0, 500); await call('POST', '/reviews', { reviews: batch }); box.reviews.splice(0, batch.length); save(); }
    while (box.attempts.length) {
      try { await call('POST', '/attempts', box.attempts[0]); }
      catch (e) { if (e.status !== 422 && e.status !== 409) throw e; } // the bank changed since the test: keep the local result
      box.attempts.shift(); save();
    }
    if (box.reset) return;
    for (const [id, r] of Object.entries(remote.reviews)) if (!S.reviews[id] || S.reviews[id].at < r.at) S.reviews[id] = r;
    for (const a of remote.attempts) if (!S.attempts.some(b => b.id === a.id)) S.attempts.push(a);
    S.attempts.sort((a, b) => a.at - b.at); save();
  } catch {} finally { syncing = false; }
}
let syncTimer;
const syncSoon = () => { clearTimeout(syncTimer); syncTimer = setTimeout(sync, 1500); };
addEventListener('online', sync);
document.addEventListener('visibilitychange', () => { if (document.hidden) sync(); });

function review(id, status) {
  const at = Date.now();
  S.reviews[id] = { status, at };
  if (!unseen().length) S.round = at; // every card seen: start counting again, progress stays
  if (CFG.api) S.outbox.reviews.push({ card: id, status, at });
  save(); syncSoon();
}
function unreview(id, before) { // undo a swipe
  if (before) return review(id, before.status);
  delete S.reviews[id]; S.outbox.reviews = S.outbox.reviews.filter(r => r.card !== id); save();
}

// ---------- the bank ----------
let B, cardBy, areaBy, qBy, qByCard;
const status = id => S.reviews[id]?.status;
const within = (c, k) => k === 'acronyms' ? !!c.recall : c.area === k; // 'acronyms' is every card with letters, whatever subject it sits in
const inArea = k => B.cards.filter(c => within(c, k));
const unseen = () => B.cards.filter(c => !(S.reviews[c.id]?.at > S.round));
// A miss or a "learn more" adds one, a right answer or "I understand" takes one away.
const trouble = (id, by) => { const n = Math.max(0, (S.struggle[id] || 0) + by); if (n) S.struggle[id] = n; else delete S.struggle[id]; };
const troubled = id => S.struggle[id] || (status(id) === 'more' ? 1 : 0);
function randomTen() { // one card that needs work, if there is one, and the rest not seen yet
  const hard = B.cards.filter(c => troubled(c.id));
  let r = Math.random() * hard.reduce((n, c) => n + troubled(c.id), 0);
  const one = hard.find(c => (r -= troubled(c.id)) < 0), rest = l => shuffle(l.filter(c => c !== one)), fresh = unseen();
  const others = [...rest(fresh), ...rest(B.cards.filter(c => !fresh.includes(c)))].slice(0, one ? 9 : 10); // seen cards only fill up the last few
  return { cards: shuffle(one ? [one, ...others] : others), hard: one?.id };
}
const count = (cards, st) => cards.filter(c => status(c.id) === st).length;

// ---------- shared pieces ----------
let leave = null; // cleanup for the current view
function show(html) { leave?.(); leave = null; app.innerHTML = html; scrollTo(0, 0); }
let offline = false; // true once the worker has stored every file
let toastTimer;
function toast(t) { toastEl.textContent = t; toastEl.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('on'), 1800); }

const LINK = { FAR: 'Open in eCFR', PHAK: 'Open this page of the PDF', AFH: 'Open this page of the PDF', AIM: 'Open in the AIM', ACS: 'Open the FAA document' };
const NAMES = { PHAK: "Pilot's Handbook of Aeronautical Knowledge, FAA-H-8083-25C", AFH: 'Airplane Flying Handbook, FAA-H-8083-3C', AIM: 'Aeronautical Information Manual', ACS: 'FAA Airman Certification Standards' };
// Quotes from the same place share a box. On an acronym card each one is marked with the letters it explains.
function sources(c, want = () => true, marked = true) {
  const boxes = {};
  c.sources.forEach((s, i) => { if (want(i)) (boxes[s.ref + s.url] ??= []).push(i); });
  const mark = i => { const l = (c.recall?.letters || []).filter(l => l[2] === i).map(l => l[0]); return marked && l.length ? `<b class="for">${esc(l.join(', '))}</b> ` : ''; };
  return Object.values(boxes).map(l => { const s = c.sources[l[0]]; return `<div class="src"><b>${esc(s.ref)}</b>
  <span class="small soft">${esc(s.src === 'FAR' || s.src === 'AIM' ? s.title : NAMES[s.src])}</span>
  ${l.map(i => `<blockquote>${mark(i)}“${esc(c.sources[i].text)}”</blockquote>`).join('')}
  <a href="${esc(s.url)}" target="_blank" rel="noopener">${LINK[s.src] || 'Open source'}</a></div>`; }).join('');
}
const refs = c => { const l = [...new Set(c.sources.map(s => s.ref))].map(r => `<span class="ref">${esc(r)}</span>`); return l.length > 4 ? `${l.slice(0, 3).join(', ')} and ${l.length - 3} more` : l.join(', '); };
// What each letter stands for. Covered, every row is a button that uncovers it. Keys too long for a column go above.
function letters(c, covered) {
  const long = Math.max(...c.recall.letters.map(l => l[0].length)), row = (k, m) => `<b>${esc(k)}</b><span>${esc(m)}</span>`;
  return `<ol class="recall${long > 6 ? ' tall' : ''}" style="--k:${long}">${c.recall.letters.map(([k, m]) => `<li>${covered ? `<button aria-expanded="false">${row(k, m)}</button>` : `<div>${row(k, m)}</div>`}</li>`).join('')}</ol>`;
}
const lesson = c => `${c.recall ? letters(c) : ''}<p>${esc(c.body)}</p>${c.recall?.seen ? `<p class="small soft">Pilots made up this memory aid. It is not in the FAA books this app quotes, but what each part stands for is. <a href="${esc(c.recall.seen[1])}" target="_blank" rel="noopener">See it used: ${esc(c.recall.seen[0])}</a></p>` : ''}`;
const acs = c => `<p class="small soft"><span class="num">${esc(c.acs)}</span> ${esc(c.acs_text)}</p>`;

let onClose = null;
function openSheet(html, foot, closed) { sheet.innerHTML = `<div class="in">${html}</div><div class="foot">${foot}</div>`; onClose = closed; if (!sheet.open) sheet.showModal(); $('.in', sheet).scrollTop = 0; }
sheet.addEventListener('close', () => { const f = onClose; onClose = null; f?.(); });
sheet.addEventListener('click', e => { if (e.target === sheet || e.target.closest('[data-close]')) sheet.close(); });

const calm = matchMedia('(prefers-reduced-motion: reduce)'), clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const pose = (x, y, r) => `translate(${x}px,${y}px) rotate(${r}deg)`, SETTLE = 'cubic-bezier(.2,.8,.3,1)';
// Let go early: a damped spring carries the card home, starting at the speed the finger had. Velocities are px per ms.
function springBack(el, { x, y, r, vx, vy }) {
  if (calm.matches) return;
  const frames = [], v = { x: vx * 1000, y: vy * 1000, r: 0 }, at = { x, y, r }, dt = 1 / 120;
  for (let n = 0; n < 84; n++) {
    if (n % 2 === 0) frames.push({ transform: pose(at.x, at.y, at.r) });
    for (const k in at) { v[k] += (-340 * at[k] - 27 * v[k]) * dt; at[k] += v[k] * dt; }
  }
  el.animate([...frames, { transform: 'none' }], { duration: 700 });
}
// Let it fly: a copy leaves the screen with the flick's own speed, turning and dropping as it goes, so the next card is usable at once.
function throwCard(el, d, from) {
  if (calm.matches) return;
  const { x, y, r, vx, vy } = from || { x: 0, y: 0, r: 0, vx: 0, vy: 0 };
  el.getAnimations().forEach(a => a.cancel()); el.style.transform = '';
  const box = el.getBoundingClientRect(), ghost = el.cloneNode(true), sky = document.createElement('div');
  ghost.removeAttribute('id'); ghost.querySelectorAll('[id]').forEach(n => n.removeAttribute('id')); ghost.classList.remove('live');
  const inner = el.querySelector('.scroll');
  Object.assign(ghost.style, { position: 'absolute', inset: 'auto', left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`, fontSize: getComputedStyle(el).fontSize });
  sky.className = 'sky'; sky.inert = true; sky.append(ghost); document.body.append(sky);
  if (inner) ghost.querySelector('.scroll').scrollTop = inner.scrollTop;
  const ux = { left: -1, right: 1 }[d] || 0, uy = { up: -1, down: 1 }[d] || 0;
  const far = ux ? innerWidth / 2 + box.width * .75 : uy < 0 ? box.bottom + 40 : innerHeight - box.top + 40;
  const speed = clamp(Math.abs(ux ? vx : vy), 1.3, 4), togo = Math.max(80, far - Math.abs(ux ? x : y)), time = from ? clamp(1.7 * togo / speed, 260, 520) : 420;
  const drift = clamp(ux ? vy : vx, -1.2, 1.2) * time * .5, turn = ux ? (Math.sign(r) || ux) * 16 : (Math.sign(r) || 1) * 7, frames = [];
  for (let n = 0; n <= 20; n++) {
    const t = n / 20, go = from ? 1 - (1 - t) ** 1.7 : t ** 1.8, side = drift * go, drop = ux ? 90 * t * t : 0; // a tap has no speed yet, so it gathers some
    frames.push({ transform: pose(ux ? x + ux * togo * go : x + side, uy ? y + uy * togo * go : y + side + drop, r + turn * go), opacity: t < .7 ? 1 : (1 - t) / .3 });
  }
  const done = () => sky.remove();
  ghost.animate(frames, { duration: time, fill: 'forwards' }).finished.then(done, done);
}

/* Follow a finger or mouse on `el`. move(dx, dy) runs while dragging; end(dx, dy, vx, vy, from) returns true if it used the swipe.
   `axis: 'x'` leaves vertical movement to the browser so a long card can scroll. */
function draggable(el, { axis, target = el, move, end }) {
  let p = null;
  el.addEventListener('pointerdown', e => {
    if (e.button || p) return;
    const box = target.getBoundingClientRect();
    p = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, trail: [], wide: box.width, grip: e.clientY > box.top + box.height * .6 ? -1 : 1 }; // held low, a card tips the other way
  });
  const tilt = dx => calm.matches ? 0 : p.grip * 15 * Math.tanh(dx / p.wide * 1.4);
  const onMove = e => {
    if (!p || e.pointerId !== p.id) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.trail.push([e.timeStamp, e.clientX, e.clientY]); if (p.trail.length > 12) p.trail.shift();
    if (!p.on) {
      if (Math.hypot(dx, dy) < 8) return;
      if (axis === 'x' && Math.abs(dy) > Math.abs(dx)) { p = null; return; }
      p.on = true; target.getAnimations().forEach(a => a.cancel()); target.classList.add('held'); try { el.setPointerCapture(p.id); } catch {}
    }
    target.style.transform = pose(dx, dy, tilt(dx));
    move(dx, dy);
  };
  const onUp = e => {
    if (!p || e.pointerId !== p.id) return;
    if (!p.on) { p = null; return; }
    addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => removeEventListener('click', stop, true), 50);
    // Speed over the last tenth of a second, so a slow drag that ends in a flick still counts as one.
    const dx = e.clientX - p.x, dy = e.clientY - p.y, near = p.trail.filter(t => e.timeStamp - t[0] < 100), a = near[0], b = near.at(-1), dt = Math.max(8, a ? b[0] - a[0] : 8);
    const vx = a ? clamp((b[1] - a[1]) / dt, -4, 4) : 0, vy = a ? clamp((b[2] - a[2]) / dt, -4, 4) : 0, from = { x: dx, y: dy, r: tilt(dx), vx, vy };
    p = null; target.classList.remove('held');
    const back = Math.hypot(vx, vy) > .3 && vx * dx + vy * dy < 0; // pulled back at the last moment: a change of mind
    if (e.type === 'pointercancel' || back || !end(dx, dy, vx, vy, from)) { target.style.transform = ''; springBack(target, from); move(0, 0); }
  };
  const stop = e => { e.stopPropagation(); e.preventDefault(); };
  // Claim the touch once a drag starts. Otherwise the browser may read it as a scroll and swallow the next tap.
  el.addEventListener('touchmove', e => { if (p?.on && e.cancelable) e.preventDefault(); }, { passive: false });
  el.addEventListener('pointermove', onMove); el.addEventListener('pointerup', onUp); el.addEventListener('pointercancel', onUp);
}

// ---------- home ----------
function home() {
  const known = count(B.cards, 'known'), more = count(B.cards, 'more'), left = B.cards.length - known - more, run = S.run;
  const tests = S.attempts.filter(a => a.mode === 'test').slice(-5).reverse(), score = a => Math.floor(100 * a.correct / a.total);
  const flag = p => `<span class="flag${p >= TEST.pass ? '' : ' bad'}">${p >= TEST.pass ? 'Pass' : 'Below 70'}</span>`;
  show(`<div class="home"><div class="wrap">
   <header><h1>Ground school</h1><p class="micro">Private pilot knowledge test</p><p class="micro" id="offline" style="color:var(--accent)">${offline ? 'Saved, works offline' : ''}</p></header>
   <div class="panel status"><p class="micro">Cards understood</p>
    <p class="big">${known}<small>of ${B.cards.length}</small></p>
    <div class="reads"><div><span class="micro">New</span><b>${left}</b></div><div><span class="micro">To review</span><b${more ? ' style="color:var(--warn)"' : ''}>${more}</b></div><div><span class="micro">Last test</span><b>${tests[0] ? score(tests[0]) + '%' : 'None'}</b></div></div></div>
   ${run ? `<button class="resume" id="resume"><span class="micro">${run.mode === 'test' ? 'Test' : 'Practice'} in progress</span><b>Resume at question ${run.at + 1} of ${run.items.length}</b>${run.mode === 'test' ? `<span class="num">, ${clock(remaining()).slice(0, 4)} left</span>` : ''}</button>` : ''}
   <div class="modes">
    <button class="btn main" id="learn">Learn</button><button class="btn go" id="test">Take the test</button>
    <button class="btn" id="random">Random 10<small>${plural(unseen().length, 'card')} not seen</small></button><button class="btn" id="practice">Practice 10<small>Quick questions</small></button>
    <button class="btn${more ? '' : ' wide'}" id="acronyms">Acronyms<small>${count(inArea('acronyms'), 'known')} of ${inArea('acronyms').length} understood</small></button>${more ? `<button class="btn more" id="review">Review<small>${plural(more, 'card')}</small></button>` : ''}
   </div>
   <section><h2>Subjects</h2>
   <ul class="panel rows">${B.areas.map(a => { const c = inArea(a.key), k = count(c, 'known'), m = count(c, 'more');
     return `<li><button data-area="${esc(a.key)}"><b>${esc(a.name)}</b><span class="val">${k}<small>/${c.length}</small></span><span class="small soft" style="grid-column:1/-1">${esc(a.blurb)}</span>
     <span class="bar" aria-hidden="true"><i style="width:${100 * k / c.length}%"></i><i style="width:${100 * m / c.length}%"></i></span></button></li>`; }).join('')}</ul></section>
   ${tests.length ? `<section><h2>Your tests</h2><ul class="panel rows">${tests.map(a =>
     `<li class="row"><span>${new Date(a.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} <span class="soft">${a.correct} of ${a.total}</span></span><span class="val">${score(a)}% ${flag(score(a))}</span></li>`).join('')}</ul></section>` : ''}
   <section class="about"><h2>Sources</h2>
    <p style="margin-top:8px">Every card and answer carries word-for-word quotes from the Pilot's Handbook of Aeronautical Knowledge (FAA-H-8083-25C), the Airplane Flying Handbook (FAA-H-8083-3C), the AIM, the ACS (FAA-S-ACS-6C) and the regulations in 14 CFR and 49 CFR part 830, with a link to each.</p>
    <p>Pilots made up most of the acronyms, such as ARROW. Those cards say so and link a page that uses the acronym. What each letter stands for is quoted from the FAA like everything else.</p>
    <p>The questions were written for this app from those sources. They are not real FAA test questions, and this app is not from or endorsed by the FAA. Sources were read in December 2026; regulations change, so check the link before you rely on one.</p>
    ${known + more + S.attempts.length ? '<button class="btn" id="reset" style="margin-top:16px">Erase my progress</button>' : ''}</section>
  </div></div>`);
  const on = (id, f) => { const b = document.getElementById(id); if (b) b.onclick = f; };
  on('learn', () => learn(null)); on('random', () => learn('random')); on('review', () => learn('more')); on('acronyms', acronyms); on('practice', () => startRun('practice')); on('resume', () => ask());
  on('test', () => run?.mode === 'test' ? confirmSheet('Start a new test?', 'Your unfinished test will be discarded.', 'Start new test', () => testIntro()) : testIntro());
  on('reset', () => confirmSheet('Erase your progress?', 'This removes every card you have sorted and every test result.', 'Erase', () => {
    S.reviews = {}; S.attempts = []; S.run = null; S.struggle = {}; S.round = 0; S.outbox = { reviews: [], attempts: [], reset: !!CFG.api }; save(); sync(); home(); }));
  $$('[data-area]').forEach(b => b.onclick = () => learn(b.dataset.area));
}
function confirmSheet(title, text, yes, fn) {
  openSheet(`<h2 id="sheet-title">${title}</h2><p>${text}</p>`, `<button class="btn more" id="yes">${yes}</button><button class="btn" data-close>Cancel</button>`);
  document.getElementById('yes').onclick = () => { sheet.close(); fn(); };
}

// ---------- acronyms ----------
function acronyms() { // all of them in one place, to learn as a deck or to look one up
  const all = inArea('acronyms'), known = count(all, 'known');
  const mark = c => ({ known: '<span class="flag">Understood</span>', more: '<span class="flag warn">Learn more</span>' })[status(c.id)] || '';
  const list = by => `<ul class="panel rows">${all.filter(c => c.recall.by === by).map(c => `<li><button data-card="${esc(c.id)}"><b>${esc(c.title)}</b><span>${mark(c)}</span><span class="small soft" style="grid-column:1/-1">${esc(c.recall.use)}</span></button></li>`).join('')}</ul>`;
  show(`<div class="page"><div class="wrap"><div class="top"><button id="back">Close</button><span>${known} of ${all.length} understood</span></div>
   <h1 style="margin-top:16px">Acronyms</h1><p style="margin:10px 0 16px">Say what each letter stands for, then tap to check. These cards also turn up in their own subjects and in Random 10.</p>
   <button class="btn main" id="go">Learn the acronyms</button><button class="btn" id="quiz">Practice 10 questions</button>
   <section><h2>From the FAA handbooks</h2>${list('faa')}</section>
   <section><h2>Pilot shorthand</h2><p class="small soft" style="margin-top:6px">Made up by pilots and instructors. What the letters stand for comes from the FAA.</p>${list('pilots')}</section></div></div>`);
  $('#back').onclick = home; $('#go').onclick = () => learn('acronyms'); $('#quiz').onclick = () => startRun('practice', 'acronyms');
  $$('[data-card]').forEach(b => b.onclick = () => detail(cardBy[b.dataset.card], '<button class="btn" data-close>Back to the list</button>'));
}

// ---------- learn ----------
function learn(scope) { // null: everything, 'more': cards marked for review, 'random': ten at random, 'acronyms': every card with letters, otherwise a subject key
  const ten = scope === 'random' ? randomTen() : null, round = S.round;
  const pool = ten ? ten.cards : scope === 'more' ? B.cards.filter(c => status(c.id) === 'more') : scope ? inArea(scope) : B.cards;
  const fresh = pool.filter(c => !status(c.id)), again = shuffle(pool.filter(c => status(c.id) === 'more'));
  let queue = (ten ? pool : [...again, ...fresh]).map(c => c.id);
  if (!queue.length) queue = shuffle(pool).map(c => c.id); // everything understood: go round again
  const total = queue.length, out = scope === 'acronyms' ? acronyms : home, name = ten ? 'Random 10' : scope === 'more' ? 'Review' : scope ? areaBy[scope].name : 'All subjects';
  let done = 0, last = null, busy = false;
  if (!total) return out();

  const face = c => `<div class="scroll"><p class="micro">${esc(areaBy[c.area].name)}</p>${c.id === ten?.hard ? '<span class="flag warn">Needs work</span>' : ''}<h2>${esc(c.title)}</h2>${c.recall ? `<h3>${esc(c.recall.use)}</h3><p class="micro">Say each one, then tap to check</p>${letters(c, true)}` : ''}<p class="body">${esc(c.body)}</p></div>
    <div class="cite"><span class="soft">${c.recall?.by === 'pilots' ? 'Pilot shorthand. Items from' : 'Source:'} ${refs(c)}</span><div class="acts"><button data-more>Read the FAA text</button>${c.recall ? '<button data-all>Show all</button>' : ''}</div></div>`;
  const lift = k => `translateY(${10 * (1 - k)}px) scale(${.95 + .05 * k})`; // the next card rises as the top one leaves
  let raised = 0;
  function draw(enter) {
    if (!queue.length) return finished();
    const c = cardBy[queue[0]], n = queue[1] && cardBy[queue[1]];
    busy = false;
    show(`<div class="stage"><div class="top"><button id="back">Close</button><span>${esc(name)}, ${plural(queue.length, 'card')} left</span><button id="undo" ${last ? '' : 'disabled style="opacity:.35"'}>Undo</button></div>
     <div class="track"><i style="width:${100 * done / total}%"></i></div>
     <div class="deck">${n ? `<div class="card under" aria-hidden="true">${face(n)}</div>` : ''}
      <article class="card live bracket" id="live"><span class="stamp known">I understand</span><span class="stamp more">Learn more</span>${face(c)}</article></div>
     <div class="pair"><button class="btn go" id="known">${arrow('left')} I understand</button><button class="btn more" id="more">Learn more ${arrow('right')}</button></div></div>`);
    $('.under')?.setAttribute('inert', '');
    if (enter && !calm.matches) {
      if (enter === 'next') $('#live').animate([{ transform: lift(raised), transformOrigin: '50% 100%' }, { transform: 'none', transformOrigin: '50% 100%' }], { duration: 260, easing: SETTLE });
      else $('#live').animate([{ transform: pose(enter * innerWidth, 60, enter * 16) }, { transform: 'none' }], { duration: 360, easing: SETTLE });
      if (enter === 'next') $('.under')?.animate([{ transform: 'translateY(10px) scale(.9)', opacity: 0 }, {}], { duration: 260, easing: SETTLE });
    }
    raised = 0;
    const live = $('#live'), k = $('.stamp.known'), m = $('.stamp.more');
    draggable(live, { axis: 'x', move: dx => { raised = calm.matches ? 0 : Math.min(1, Math.abs(dx) / 160); const u = $('.under'); if (u) { u.style.transition = dx ? 'none' : ''; u.style.transform = dx ? lift(raised) : ''; }
      k.style.opacity = Math.min(1, Math.max(0, -dx - 15) / 70); m.style.opacity = Math.min(1, Math.max(0, dx - 15) / 70); },
      end: (dx, dy, vx, vy, from) => { if (Math.abs(dx) > 90 || Math.abs(dx) > 35 && Math.abs(vx) > .5) { decide(dx < 0 ? 'known' : 'more', from); return true; } } });
    $('#known').onclick = () => decide('known'); $('#more').onclick = () => decide('more');
    $('#back').onclick = out; $('#undo').onclick = undo;
    $('.live [data-more]').onclick = () => detail(c, '<button class="btn" data-close>Back to the card</button>');
    if (c.recall) uncover(live);
    const key = e => { if (sheet.open) return; if (e.key === 'ArrowLeft') decide('known'); else if (e.key === 'ArrowRight') decide('more'); };
    addEventListener('keydown', key); leave = () => removeEventListener('keydown', key);
  }
  function uncover(live) { // tap a letter to see what it stands for, or anywhere on the card for the next one
    const rows = $$('.recall button', live), all = $('[data-all]', live), covered = b => b.getAttribute('aria-expanded') === 'false';
    const set = (l, open) => { l.forEach(b => b.setAttribute('aria-expanded', open)); all.textContent = rows.some(covered) ? 'Show all' : 'Cover all'; };
    all.onclick = () => set(rows, rows.some(covered));
    live.addEventListener('click', e => {
      if (e.target.closest('.cite')) return;
      const hit = e.target.closest('.recall button'), b = hit && covered(hit) ? hit : rows.find(covered);
      if (b) { set([b], true); b.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }); }
    });
  }
  function decide(st, from) {
    if (busy) return; busy = true;
    const id = queue[0], live = $('#live');
    last = { queue: [...queue], done, id, before: S.reviews[id], hard: S.struggle[id] };
    trouble(id, st === 'more' ? 1 : -1); review(id, st); queue.shift();
    if (st === 'known') done++; else queue.splice(Math.min(5, queue.length), 0, id); // comes back a few cards later
    $(st === 'known' ? '.stamp.known' : '.stamp.more').style.opacity = 1; $(st === 'known' ? '.stamp.more' : '.stamp.known').style.opacity = 0;
    throwCard(live, st === 'known' ? 'left' : 'right', from);
    if (st === 'known') { draw('next'); busy = true; setTimeout(() => busy = false, 180); return; } // a double tap must not sort two cards
    live.style.visibility = 'hidden'; const u = $('.under'); if (u) { u.style.transition = ''; u.style.transform = 'none'; }
    setTimeout(() => detail(cardBy[id], '<button class="btn main" data-close>Next card</button>', () => draw()), 260);
  }
  function undo() { if (!last || busy) return; const side = status(last.id) === 'more' ? 1 : -1; ({ queue, done } = last); trouble(last.id, -Infinity); trouble(last.id, last.hard || 0); unreview(last.id, last.before); last = null; draw(side); }
  function finished() {
    const pr = scope && scope !== 'more' && !ten;
    show(`<div class="page"><div class="wrap"><div class="top"><button id="back">Close</button></div><h1 style="margin-top:24px">You understand all ${plural(total, 'card')}</h1>
     <p style="margin-top:12px">Check it with questions${pr ? ` on ${esc(name.toLowerCase())}` : ''}.</p>
     ${ten ? `<p style="margin:12px 0 16px">${S.round > round ? `You have now seen every card, so the count starts again at ${unseen().length}.` : `${plural(unseen().length, 'card')} not seen yet.`}</p><button class="btn main" id="ten">Another random 10</button>` : ''}
     <button class="btn${ten ? '' : ' main'}" id="go">Practice questions</button><button class="btn" id="hm">${scope === 'acronyms' ? 'Back to the list' : 'Back to subjects'}</button></div></div>`);
    $('#back').onclick = $('#hm').onclick = out; if (ten) $('#ten').onclick = () => learn('random'); $('#go').onclick = () => startRun('practice', pr ? scope : null);
  }
  draw();
}
function detail(c, foot, closed) {
  const q = qByCard[c.id]?.[0], r = c.recall;
  openSheet(`<div><p class="micro" style="margin-bottom:6px">${esc(areaBy[c.area].name)}</p><h2 id="sheet-title">${esc(c.title)}</h2>${r ? `<h3 style="margin-top:6px">${esc(r.use)}</h3>` : ''}</div>${lesson(c)}
   <h3>What the FAA says</h3>${sources(c)}
   ${q ? `<div><h3>Check yourself</h3><p style="margin-top:6px">${esc(q.stem)}</p><details><summary>Show the answer</summary><p><b>${esc(q.correct)}</b></p>${q.why ? `<p>${esc(q.why)}</p>` : ''}</details></div>` : ''}
   <div><h3>Where it sits in the ACS</h3>${acs(c)}</div>`, foot, closed);
}

// ---------- test ----------
// Share the questions out by subject in proportion to the bank, at least one each, and never two from one card.
function pick(n, area) {
  const seen = new Set(), one = shuffle(B.questions).filter(q => (!area || within(cardBy[q.card], area)) && !seen.has(q.card) && seen.add(q.card));
  if (area || n < B.areas.length) {
    const rank = q => ({ more: 0, known: 2 })[status(q.card)] ?? 1; // practice favours cards you are still learning
    return one.map((q, i) => [rank(q) + i / one.length * 2, q]).sort((a, b) => a[0] - b[0]).slice(0, n).map(x => x[1]);
  }
  const by = B.areas.map(a => one.filter(q => cardBy[q.card].area === a.key)), all = one.length;
  const share = by.map(l => Math.max(1, Math.floor(n * l.length / all)));
  const rest = by.map((l, i) => [n * l.length / all - share[i], i]).sort((a, b) => b[0] - a[0]);
  for (let i = 0; share.reduce((a, b) => a + b) < n; i++) share[rest[i % rest.length][1]]++;
  return shuffle(by.flatMap((l, i) => l.slice(0, share[i])));
}
function startRun(mode, area, feedback = true) { // feedback: show the answer and its sources after each question
  const items = pick(mode === 'test' ? TEST.size : 10, area).map(q => ({ q: q.id, opts: shuffle([q.correct, ...q.wrong]) }));
  S.run = { id: uuid(), mode, feedback, area: area || null, items, answers: items.map(() => null), at: 0, start: Date.now() }; save(); ask();
}
function testIntro() {
  show(`<div class="page"><div class="wrap"><div class="top"><button id="back">Close</button></div><h1 style="margin-top:20px">Practice knowledge test</h1>
   <p style="margin-top:14px">${TEST.size} multiple choice questions in 2 hours. You need ${TEST.pass}% to pass. Those are the FAA's numbers for the private pilot airplane test.</p>
   <div style="margin-top:16px"><button class="btn main" id="go">Start the test</button><button class="btn" id="exam">Hide answers until the end</button></div>
   <h2 style="margin-top:28px">Answer by swiping</h2>
   <p style="margin:8px 0 14px">Each answer sits next to an arrow. Swipe anywhere in that direction to choose it, or tap it. If you leave, your answers are kept but the clock keeps running.</p>
   <div class="rose">${DIRS.map(d => `<div class="ans" data-d="${d}">${arrow(d)}<span>Swipe ${d}</span></div>`).join('')}</div>
   <h2 style="margin-top:28px">See why as you go</h2>
   <p style="margin:8px 0 0">After each answer you see whether it was right, with the FAA text behind it. The clock stops while you read. Once you have seen the answer you cannot change yours.</p>
   <p class="small soft" style="margin-top:14px">Every question has four choices, one for each direction. The mix of subjects follows this app's question bank, not a published FAA formula. Test facts: ACS Knowledge Test Table, October 2024.</p></div></div>`);
  $('#back').onclick = home; $('#go').onclick = () => startRun('test'); $('#exam').onclick = () => startRun('test', null, false);
}
// run.paused is when the open answer was opened. It is saved, so closing the app on an answer keeps the clock stopped.
const remaining = () => Math.max(0, TEST.minutes * 60 - ((S.run.paused || Date.now()) - S.run.start) / 1000);
const unpause = run => { if (run.paused) run.start += Date.now() - run.paused; run.paused = null; };

let dealing = false; // the next question rises into place, others just appear
function ask() {
  const run = S.run, i = run.at, it = run.items[i], q = qBy[it?.q];
  if (!q || run.items.some(x => !qBy[x.q])) { S.run = null; save(); toast('The question bank was updated. Please start again.'); return home(); }
  if (run.mode === 'test' && !remaining()) { toast('Time is up'); return finish(); }
  const test = run.mode === 'test', chosen = run.answers[i], opt = Object.fromEntries(DIRS.map((d, k) => [d, it.opts[k]]));
  const feedback = !test || run.feedback, locked = feedback && chosen != null, last = i + 1 === run.items.length;
  let busy = locked; const dealt = dealing; dealing = false;
  show(`<div class="stage"><div class="top"><button id="quit">${test ? 'Exit' : 'Close'}</button><span>Question ${i + 1} of ${run.items.length}</span>${test ? '<span id="clock" class="clock"></span>' : '<span style="width:48px"></span>'}</div>
   <div class="track"><i style="width:${100 * i / run.items.length}%"></i></div>
   <div class="ask"><div class="stem panel bracket" id="stem"><span>${esc(q.stem)}</span></div>
    <div class="rose">${DIRS.map(d => `<button class="ans${opt[d] === chosen ? ' picked' : ''}" data-d="${d}" aria-label="Swipe ${d}: ${esc(opt[d])}">${arrow(d)}<span>${esc(opt[d])}</span></button>`).join('')}</div></div>
   ${locked ? `<div class="trio" style="margin-top:12px"><button class="btn" id="prev" ${i ? '' : 'disabled'}>Previous</button><button class="btn go" id="why">Source</button><button class="btn" id="next">${last ? 'Finish' : 'Next'}</button></div>`
    : test ? `<div class="pair" style="margin-top:12px"><button class="btn" id="prev" ${i ? '' : 'disabled style="opacity:.35"'}>Previous</button><button class="btn" id="over">Overview</button></div>` : ''}</div>`);
  const box = $('.ask'), stem = $('#stem'), tiles = $$('.ans');
  if (dealt && !calm.matches) stem.animate([{ transform: 'translateY(10px) scale(.94)', opacity: 0 }, {}], { duration: 260, easing: SETTLE });
  // Long questions step the type down until everything fits: this view must not scroll, because up and down are answers.
  const fit = () => { for (const s of ['', 's1', 's2', 's3', 's4']) { box.className = `ask ${s}`; if (stem.scrollHeight <= stem.clientHeight + 1 && box.scrollHeight <= box.clientHeight + 1) break; } };
  fit(); document.fonts?.ready.then(() => box.isConnected && fit()); addEventListener('resize', fit);

  const dir = (dx, dy) => Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 'right' : 'left' : dy > 0 ? 'down' : 'up';
  const heat = d => tiles.forEach(t => t.classList.toggle('hot', t.dataset.d === d));
  const next = () => { if (!last) { run.at = i + 1; save(); dealing = true; ask(); } else if (test && (!feedback || run.answers.includes(null))) overview(); else finish(); };
  const mark = () => tiles.forEach(t => { const o = opt[t.dataset.d], right = o === q.correct, wrong = !right && o === run.answers[i];
    t.disabled = true; t.classList.remove('hot', 'picked'); t.classList.toggle('right-one', right); t.classList.toggle('wrong-one', wrong);
    t.setAttribute('aria-label', `${right ? 'Correct answer' : wrong ? 'Your answer, wrong' : 'Not chosen'}: ${o}`); });
  function explain() {
    mark(); run.paused ||= Date.now(); save();
    openSheet(answer(q, run.answers[i], run.answers[i] === q.correct), `<button class="btn main" data-close>${last ? 'Continue' : 'Next question'}</button>`,
      () => { if (S.run !== run) return; unpause(run); save(); next(); });
  }
  function choose(d, from) {
    if (busy) return; busy = true; heat(d);
    run.answers[i] = opt[d]; if (feedback) trouble(q.card, opt[d] === q.correct ? -1 : 1); save();
    throwCard(stem, d, from); stem.style.visibility = 'hidden';
    setTimeout(() => {
      if (!feedback) return next();
      explain();
    }, 240);
  }
  if (locked) { mark(); $('#why').onclick = explain; $('#next').onclick = next; if (run.paused) explain();
    draggable(box, { target: stem, move: () => {}, end: (dx, dy) => { if (Math.hypot(dx, dy) > 60) explain(); } }); } // nothing left to choose, so a swipe reopens the answer
  else draggable(box, { target: stem, move: (dx, dy) => heat(Math.hypot(dx, dy) > 40 ? dir(dx, dy) : null),
    end: (dx, dy, vx, vy, from) => { const far = Math.hypot(dx, dy); if (far > 80 || far > 35 && Math.hypot(vx, vy) > .5) { choose(dir(dx, dy), from); return true; } } });
  tiles.forEach(t => t.onclick = () => choose(t.dataset.d));
  $('#quit').onclick = () => { if (!test) { S.run = null; save(); } home(); };
  if ($('#prev')) $('#prev').onclick = () => { run.at--; save(); ask(); };
  if ($('#over')) $('#over').onclick = overview;
  const key = e => { if (KEYS[e.key] && !sheet.open) { e.preventDefault(); choose(KEYS[e.key]); } };
  addEventListener('keydown', key);
  const tick = () => { if (!test) return; const s = remaining(); $('#clock').textContent = clock(s); if (!s) { toast('Time is up'); finish(); } };
  const timer = setInterval(tick, 1000);
  leave = () => { clearInterval(timer); removeEventListener('keydown', key); removeEventListener('resize', fit); };
  tick();
}
function answer(q, given, ok) { // an acronym card has many quotes, so the one that backs the answer comes first
  const c = cardBy[q.card], own = i => i === q.source, more = c.recall && sources(c, i => !own(i));
  return `<div><h2 id="sheet-title" style="color:var(${ok ? '--accent' : '--danger'})">${ok ? 'Correct' : 'Not quite'}</h2><p style="margin-top:8px">${esc(q.stem)}</p></div>
  <div class="item" style="padding:0;border:0"><p class="r">${esc(q.correct)}</p>${ok ? '' : `<p class="w">You chose: ${esc(given)}</p>`}</div>${q.why ? `<p>${esc(q.why)}</p>` : ''}
  ${c.recall ? `<h3>What the FAA says</h3>${sources(c, own, false)}<div><h2 style="font-size:26px">${esc(c.title)}</h2><h3 style="margin-top:4px">${esc(c.recall.use)}</h3></div>${lesson(c)}${more && `<h3>More from the FAA</h3>${more}`}`
    : `<div><h3>${esc(c.title)}</h3><p style="margin-top:4px">${esc(c.body)}</p></div><h3>What the FAA says</h3>${sources(c)}`}`;
}

function overview() {
  const run = S.run, blank = run.answers.filter(a => a == null).length;
  const bad = (a, i) => run.feedback && a !== qBy[run.items[i].q].correct;
  show(`<div class="page"><div class="wrap"><div class="top"><button id="back">Back to question ${run.at + 1}</button><span id="clock" class="clock"></span></div>
   <h1 style="margin-top:16px">${blank ? `${plural(blank, 'question')} left` : 'All questions answered'}</h1><p style="margin-top:10px">Tap a number to go back to it. ${blank ? 'Dimmed questions have no answer and count as wrong.' : ''}</p>
   <div class="grid60">${run.answers.map((a, i) => `<button data-i="${i}" class="${a == null ? 'blank' : bad(a, i) ? 'bad' : ''}" aria-label="Question ${i + 1}, ${a == null ? 'not answered' : bad(a, i) ? 'wrong' : run.feedback ? 'correct' : 'answered'}">${i + 1}</button>`).join('')}</div>
   <button class="btn main" id="end">Finish and see my score</button></div></div>`);
  $('#back').onclick = ask;
  $$('[data-i]').forEach(b => b.onclick = () => { run.at = +b.dataset.i; save(); ask(); });
  $('#end').onclick = () => blank ? confirmSheet('Finish now?', `${plural(blank, 'question')} will count as wrong.`, 'Finish', finish) : finish();
  const tick = () => { const s = remaining(); $('#clock').textContent = clock(s); if (!s) { toast('Time is up'); finish(); } };
  const timer = setInterval(tick, 1000); leave = () => clearInterval(timer); tick();
}

function finish() {
  const run = S.run; if (sheet.open) { onClose = null; sheet.close(); }
  const rows = run.items.map((it, i) => ({ q: qBy[it.q], given: run.answers[i], ok: run.answers[i] === qBy[it.q].correct }));
  if (run.mode === 'test' && !run.feedback) rows.forEach(r => { if (r.given != null) trouble(r.q.card, r.ok ? -1 : 1); }); // otherwise counted as each was answered
  const right = rows.filter(r => r.ok).length, wrong = rows.filter(r => !r.ok), pct = 100 * right / rows.length, now = Date.now(), test = run.mode === 'test';
  const seconds = Math.min(Math.round((now - run.start) / 1000), test ? TEST.minutes * 60 : 86400);
  S.attempts.push({ id: run.id, mode: run.mode, total: rows.length, correct: right, seconds, at: now });
  if (CFG.api) S.outbox.attempts.push({ id: run.id, mode: run.mode, seconds, at: now, answers: rows.map(r => ({ question: r.q.id, answer: r.given })) });
  S.run = null; save(); syncSoon();
  const areas = B.areas.map(a => { const l = rows.filter(r => cardBy[r.q.card].area === a.key); return { a, n: l.length, k: l.filter(r => r.ok).length }; }).filter(x => x.n).sort((x, y) => x.k / x.n - y.k / y.n);
  const codes = [...new Map(wrong.map(r => [cardBy[r.q.card].acs, cardBy[r.q.card]])).values()];
  const item = r => `<div class="item"><h3>${esc(r.q.stem)}</h3><p class="r">${esc(r.q.correct)}</p>${r.ok ? '' : `<p class="w">${r.given == null ? 'You did not answer' : `You chose: ${esc(r.given)}`}</p>`}${r.q.why ? `<p>${esc(r.q.why)}</p>` : ''}${sources(cardBy[r.q.card], i => r.q.source == null || i === r.q.source, false)}</div>`;
  show(`<div class="page"><div class="wrap"><div class="top"><button id="back">Close</button><span>${test ? `Time used ${clock(seconds)}` : ''}</span></div>
   <div class="panel bracket result${pct >= TEST.pass || !test ? '' : ' fail'}"><p class="micro">${test ? 'Practice knowledge test' : 'Practice'}</p>
    <p class="score${pct >= TEST.pass || !test ? '' : ' fail'}">${Math.floor(pct)}%</p>
    <h1 style="font-size:34px;margin-top:8px">${test ? pct >= TEST.pass ? 'Passed' : `Below the ${TEST.pass}% to pass` : 'Practice done'}</h1><p style="margin-top:4px">${right} of ${rows.length} correct</p></div>
   ${wrong.length ? `<button class="btn more" id="study">Study the ${plural(new Set(wrong.map(r => r.q.card)).size, 'card')} you missed</button>` : ''}
   <button class="btn" id="again">${test ? 'Take another test' : 'Practice 10 more'}</button>
   <section><h2>By subject</h2><ul class="panel rows">${areas.map(x => `<li class="row"><b>${esc(x.a.name)}</b><span class="val">${x.k}<small>/${x.n}</small></span><span class="bar" aria-hidden="true"><i style="width:${100 * x.k / x.n}%"></i></span></li>`).join('')}</ul></section>
   ${codes.length ? `<section><h2>ACS codes to study</h2><div class="panel codes">${codes.map(acs).join('')}</div></section>` : ''}
   ${wrong.length ? `<section><h2>What you missed</h2>${wrong.map(item).join('')}</section>` : ''}
   ${right ? `<section><details><summary>Show the ${plural(right, 'question')} you got right</summary>${rows.filter(r => r.ok).map(item).join('')}</details></section>` : ''}</div></div>`);
  $('#back').onclick = home; $('#again').onclick = () => test ? testIntro() : startRun('practice', run.area);
  if (wrong.length) $('#study').onclick = () => { new Set(wrong.map(r => r.q.card)).forEach(id => review(id, 'more')); learn('more'); };
}

// ---------- start ----------
(async () => {
  try {
    const r = await fetch(CFG.bank); if (!r.ok) throw new Error(r.status);
    B = await r.json();
  } catch { app.innerHTML = '<p class="loading">The cards could not be loaded. Check your connection and reload the page.</p>'; return; }
  cardBy = Object.fromEntries(B.cards.map(c => [c.id, c])); areaBy = Object.fromEntries(B.areas.map(a => [a.key, a])); areaBy.acronyms = { name: 'Acronyms' };
  qBy = Object.fromEntries(B.questions.map(q => [q.id, q])); qByCard = {}; B.questions.forEach(q => (qByCard[q.card] ??= []).push(q));
  home();
  if (CFG.api) { await sync(); if ($('.home') && !sheet.open) home(); }
  if (CFG.worker && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register(CFG.worker).catch(() => {});
    if (CFG.offline) {
      navigator.storage?.persist?.().catch(() => {});
      await navigator.serviceWorker.ready; offline = true;
      const el = $('#offline'); if (el) el.textContent = 'Saved, works offline';
    }
  }
})();
}
