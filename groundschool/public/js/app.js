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
let S = { reviews: {}, attempts: [], run: null, outbox: { reviews: [], attempts: [], reset: false } };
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
const inArea = k => B.cards.filter(c => c.area === k);
const count = (cards, st) => cards.filter(c => status(c.id) === st).length;

// ---------- shared pieces ----------
let leave = null; // cleanup for the current view
function show(html) { leave?.(); leave = null; app.innerHTML = html; scrollTo(0, 0); }
let toastTimer;
function toast(t) { toastEl.textContent = t; toastEl.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('on'), 1800); }

const LINK = { FAR: 'Open in eCFR', PHAK: 'Open this page of the PDF', AFH: 'Open this page of the PDF', AIM: 'Open in the AIM', ACS: 'Open the FAA document' };
const NAMES = { PHAK: "Pilot's Handbook of Aeronautical Knowledge, FAA-H-8083-25C", AFH: 'Airplane Flying Handbook, FAA-H-8083-3C', AIM: 'Aeronautical Information Manual', ACS: 'FAA Airman Certification Standards' };
const sources = c => c.sources.map(s => `<div class="src"><b>${esc(s.ref)}</b>
  <span class="small soft">${esc(s.src === 'FAR' || s.src === 'AIM' ? s.title : NAMES[s.src])}</span>
  <blockquote>“${esc(s.text)}”</blockquote>
  <a href="${esc(s.url)}" target="_blank" rel="noopener">${LINK[s.src] || 'Open source'}</a></div>`).join('');
const refs = c => [...new Set(c.sources.map(s => s.ref))].join(', ');
const acs = c => `<p class="small soft"><span class="code">${esc(c.acs)}</span> ${esc(c.acs_text)}</p>`;

let onClose = null;
function openSheet(html, foot, closed) { sheet.innerHTML = `<div class="in">${html}</div><div class="foot">${foot}</div>`; onClose = closed; if (!sheet.open) sheet.showModal(); $('.in', sheet).scrollTop = 0; }
sheet.addEventListener('close', () => { const f = onClose; onClose = null; f?.(); });
sheet.addEventListener('click', e => { if (e.target === sheet || e.target.closest('[data-close]')) sheet.close(); });

/* Follow a finger or mouse on `el`. move(dx, dy) runs while dragging; end(dx, dy, vx, vy) returns true if it used the swipe.
   `axis: 'x'` leaves vertical movement to the browser so a long card can scroll. */
function draggable(el, { axis, target = el, move, end }) {
  let p = null;
  el.addEventListener('pointerdown', e => { if (e.button || p) return; p = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, on: false }; });
  const onMove = e => {
    if (!p || e.pointerId !== p.id) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (!p.on) {
      if (Math.hypot(dx, dy) < 8) return;
      if (axis === 'x' && Math.abs(dy) > Math.abs(dx)) { p = null; return; }
      p.on = true; target.classList.remove('back'); try { el.setPointerCapture(p.id); } catch {}
    }
    target.style.transform = axis === 'x' ? `translateX(${dx}px) rotate(${dx / 28}deg)` : `translate(${dx}px,${dy}px)`;
    move(dx, dy);
  };
  const onUp = e => {
    if (!p || e.pointerId !== p.id) return;
    const { on, x, y, t } = p; p = null;
    if (!on) return;
    addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => removeEventListener('click', stop, true), 50);
    const dx = e.clientX - x, dy = e.clientY - y, dt = Math.max(1, e.timeStamp - t);
    if (e.type === 'pointercancel' || !end(dx, dy, dx / dt, dy / dt)) { target.classList.add('back'); target.style.transform = ''; move(0, 0); }
  };
  const stop = e => { e.stopPropagation(); e.preventDefault(); };
  // Claim the touch once a drag starts. Otherwise the browser may read it as a scroll and swallow the next tap.
  el.addEventListener('touchmove', e => { if (p?.on && e.cancelable) e.preventDefault(); }, { passive: false });
  el.addEventListener('pointermove', onMove); el.addEventListener('pointerup', onUp); el.addEventListener('pointercancel', onUp);
}

// ---------- home ----------
const chart = `<svg viewBox="0 0 800 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
 <rect width="800" height="400" fill="var(--land)"/>
 <path d="M0 0h330c30 60-40 90-90 130S120 250 0 230z" fill="var(--hill)"/><path d="M800 250c-90-20-140 40-210 60s-90 60-80 90h290z" fill="var(--hill)"/>
 <path d="M620-10c-30 70 40 110 0 170s-120 60-140 130 20 80 0 120h70c10-50-20-70 10-120s110-60 140-130-20-90 10-170z" fill="var(--water)"/>
 <g fill="none" stroke="var(--soft)" stroke-width="2" opacity=".6"><path d="M-10 330 250 300 420 180 810 90"/><path d="M200-10 260 410"/></g>
 <g fill="none" stroke="var(--mag)"><circle cx="235" cy="190" r="70" stroke-width="5"/><circle cx="235" cy="190" r="138" stroke-width="5"/></g>
 <circle cx="235" cy="190" r="13" fill="var(--blue)"/><path d="m228 197 14-14" stroke="var(--card)" stroke-width="4"/>
 <path d="M438 208 810 400M438 208-10 40M438 208 640-10" stroke="var(--blue)" stroke-width="3" opacity=".75"/>
 <g transform="rotate(-9 438 208)" fill="none" stroke="var(--blue)"><circle cx="438" cy="208" r="112" stroke-width="2"/>
  <circle cx="438" cy="208" r="105" stroke-width="12" pathLength="360" stroke-dasharray="1 9" stroke-dashoffset=".5"/><circle cx="438" cy="208" r="108" stroke-width="6" pathLength="360" stroke-dasharray=".8 4.2" stroke-dashoffset=".4"/>
  <path d="M438 78v36" stroke-width="4"/><path d="m428 94 10-18 10 18z" fill="var(--blue)"/></g>
 <path d="m428 191h20l10 17-10 17h-20l-10-17z" fill="var(--card)" stroke="var(--blue)" stroke-width="4"/><circle cx="438" cy="208" r="3.5" fill="var(--blue)"/>
 <circle cx="655" cy="270" r="62" fill="none" stroke="var(--blue)" stroke-width="4" stroke-dasharray="14 8"/><circle cx="655" cy="270" r="12" fill="var(--blue)"/><path d="m646 270h18" stroke="var(--card)" stroke-width="4"/>
</svg>`;

function home() {
  const known = count(B.cards, 'known'), more = count(B.cards, 'more'), left = B.cards.length - known - more, run = S.run;
  const tests = S.attempts.filter(a => a.mode === 'test').slice(-5).reverse();
  show(`<header class="hero">${chart}<div class="wrap"><h1>Ground school</h1></div></header>
  <div class="home"><div class="wrap">
   <p>Private pilot airplane knowledge test. ${known ? `You understand ${known} of ${B.cards.length} cards.` : `${B.cards.length} cards and ${B.questions.length} questions, each quoted from the FAA source.`}</p>
   <div class="modes">
    ${run ? `<button class="btn mag wide" id="resume"><b>Resume your ${run.mode === 'test' ? 'test' : 'practice'}</b><span>${run.answers.filter(a => a != null).length} of ${run.items.length} answered${run.mode === 'test' ? `, ${clock(remaining()).slice(0, 4)} left on the clock` : ''}</span></button>` : ''}
    <button class="btn blue" id="learn"><b>Learn</b><span>${left ? `${left} new` : 'All seen'}${more ? `, ${more} to review` : ''}</span></button>
    <button class="btn" id="test"><b>Take the test</b><span>${TEST.size} questions, 2 hours, pass at ${TEST.pass}%</span></button>
    ${more ? `<button class="btn short" id="review">Review ${plural(more, 'card')}</button>` : ''}
    <button class="btn short${more ? '' : ' wide'}" id="practice">Practice 10 questions</button>
   </div>
   <h2>Subjects</h2>
   <ul class="subjects">${B.areas.map(a => { const c = inArea(a.key), k = count(c, 'known'), m = count(c, 'more');
     return `<li><button data-area="${esc(a.key)}"><b>${esc(a.name)}</b><span class="small">${k}/${c.length}</span><span class="small soft" style="grid-column:1/-1">${esc(a.blurb)}</span>
     <span class="bar" aria-hidden="true"><i style="width:${100 * k / c.length}%"></i><i style="width:${100 * m / c.length}%"></i></span></button></li>`; }).join('')}</ul>
   ${tests.length ? `<section><h2>Your tests</h2><ul class="tests">${tests.map(a => { const p = Math.round(100 * a.correct / a.total);
     return `<li><span>${new Date(a.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${a.correct} of ${a.total}</span><b>${p}% ${p >= TEST.pass ? 'pass' : 'below 70'}</b></li>`; }).join('')}</ul></section>` : ''}
   <section><h2>Where this comes from</h2>
    <p style="margin-top:8px">Every card and answer carries word-for-word quotes from the Pilot's Handbook of Aeronautical Knowledge (FAA-H-8083-25C), the Airplane Flying Handbook (FAA-H-8083-3C), the AIM, the ACS (FAA-S-ACS-6C) and the regulations in 14 CFR and 49 CFR part 830, with a link to each.</p>
    <p style="margin-top:12px">The questions were written for this app from those sources. They are not real FAA test questions, and this app is not from or endorsed by the FAA. Sources were read in December 2026; regulations change, so check the link before you rely on one.</p>
    ${known + more + S.attempts.length ? '<button class="btn" id="reset" style="margin-top:16px">Erase my progress</button>' : ''}</section>
  </div></div>`);
  const on = (id, f) => { const b = document.getElementById(id); if (b) b.onclick = f; };
  on('learn', () => learn(null)); on('review', () => learn('more')); on('practice', () => startRun('practice')); on('resume', () => ask());
  on('test', () => run?.mode === 'test' ? confirmSheet('Start a new test?', 'Your unfinished test will be discarded.', 'Start new test', () => testIntro()) : testIntro());
  on('reset', () => confirmSheet('Erase your progress?', 'This removes every card you have sorted and every test result.', 'Erase', () => {
    S.reviews = {}; S.attempts = []; S.run = null; S.outbox = { reviews: [], attempts: [], reset: !!CFG.api }; save(); sync(); home(); }));
  $$('[data-area]').forEach(b => b.onclick = () => learn(b.dataset.area));
}
function confirmSheet(title, text, yes, fn) {
  openSheet(`<h2 id="sheet-title">${title}</h2><p>${text}</p>`, `<button class="btn mag" id="yes">${yes}</button><button class="btn" data-close>Cancel</button>`);
  document.getElementById('yes').onclick = () => { sheet.close(); fn(); };
}

// ---------- learn ----------
function learn(scope) { // null: everything, 'more': cards marked for review, otherwise a subject key
  const pool = scope === 'more' ? B.cards.filter(c => status(c.id) === 'more') : scope ? inArea(scope) : B.cards;
  const fresh = pool.filter(c => !status(c.id)), again = shuffle(pool.filter(c => status(c.id) === 'more'));
  let queue = [...again, ...fresh].map(c => c.id);
  if (!queue.length) queue = shuffle(pool).map(c => c.id); // everything understood: go round again
  const total = queue.length, name = scope === 'more' ? 'Review' : scope ? areaBy[scope].name : 'All subjects';
  let done = 0, last = null, busy = false;
  if (!total) return home();

  const face = c => `<div class="scroll"><p class="small soft">${esc(areaBy[c.area].name)}</p><h2>${esc(c.title)}</h2><p class="body">${esc(c.body)}</p></div>
    <div class="cite"><span class="soft">Source: ${esc(refs(c))}</span><br><button data-more>Read the FAA text</button></div>`;
  function draw() {
    if (!queue.length) return finished();
    const c = cardBy[queue[0]], n = queue[1] && cardBy[queue[1]];
    busy = false;
    show(`<div class="stage"><div class="top"><button id="back">Close</button><span>${esc(name)}, ${plural(queue.length, 'card')} left</span><button id="undo" ${last ? '' : 'disabled style="opacity:.35"'}>Undo</button></div>
     <div class="track"><i style="width:${100 * done / total}%"></i></div>
     <div class="deck">${n ? `<div class="card under" aria-hidden="true">${face(n)}</div>` : ''}
      <article class="card live" id="live"><span class="stamp known">I understand</span><span class="stamp more">Learn more</span>${face(c)}</article></div>
     <div class="pair"><button class="btn blue" id="known">← I understand</button><button class="btn mag" id="more">Learn more →</button></div></div>`);
    $('.under')?.setAttribute('inert', '');
    const live = $('#live'), k = $('.stamp.known'), m = $('.stamp.more');
    draggable(live, { axis: 'x', move: dx => { k.style.opacity = Math.min(1, Math.max(0, -dx - 15) / 70); m.style.opacity = Math.min(1, Math.max(0, dx - 15) / 70); },
      end: (dx, dy, vx) => { if (Math.abs(dx) > 90 || Math.abs(dx) > 35 && Math.abs(vx) > .5) { decide(dx < 0 ? 'known' : 'more'); return true; } } });
    $('#known').onclick = () => decide('known'); $('#more').onclick = () => decide('more');
    $('#back').onclick = home; $('#undo').onclick = undo;
    $('.live [data-more]').onclick = () => detail(c, '<button class="btn" data-close>Back to the card</button>');
    const key = e => { if (sheet.open) return; if (e.key === 'ArrowLeft') decide('known'); else if (e.key === 'ArrowRight') decide('more'); };
    addEventListener('keydown', key); leave = () => removeEventListener('keydown', key);
  }
  function decide(st) {
    if (busy) return; busy = true;
    const id = queue[0], live = $('#live');
    last = { queue: [...queue], done, id, before: S.reviews[id] };
    review(id, st); queue.shift();
    if (st === 'known') done++; else queue.splice(Math.min(5, queue.length), 0, id); // comes back a few cards later
    live.classList.add('fly'); live.style.transform = `translateX(${st === 'known' ? -130 : 130}%) rotate(${st === 'known' ? -14 : 14}deg)`;
    setTimeout(() => st === 'known' ? draw() : detail(cardBy[id], '<button class="btn blue" data-close>Next card</button>', draw), 200);
  }
  function undo() { if (!last || busy) return; ({ queue, done } = last); unreview(last.id, last.before); last = null; draw(); }
  function finished() {
    const pr = scope && scope !== 'more';
    show(`<div class="page"><div class="wrap"><div class="top"><button id="back">Close</button></div><h1 style="margin-top:24px">You understand all ${plural(total, 'card')}</h1>
     <p style="margin-top:12px">Check it with questions${pr ? ` on ${esc(name.toLowerCase())}` : ''}.</p>
     <button class="btn blue" id="go">Practice questions</button><button class="btn" id="hm">Back to subjects</button></div></div>`);
    $('#back').onclick = $('#hm').onclick = home; $('#go').onclick = () => startRun('practice', pr ? scope : null);
  }
  draw();
}
function detail(c, foot, closed) {
  const q = qByCard[c.id]?.[0];
  openSheet(`<div><p class="small soft">${esc(areaBy[c.area].name)}</p><h2 id="sheet-title">${esc(c.title)}</h2></div><p>${esc(c.body)}</p>
   <h3>What the FAA says</h3>${sources(c)}
   ${q ? `<div><h3>Check yourself</h3><p style="margin-top:6px">${esc(q.stem)}</p><details><summary style="padding:12px 0;font-weight:700;color:var(--blue);cursor:pointer">Show the answer</summary><p><b>${esc(q.correct)}</b></p>${q.why ? `<p>${esc(q.why)}</p>` : ''}</details></div>` : ''}
   <div><h3>Where it sits in the ACS</h3>${acs(c)}</div>`, foot, closed);
}

// ---------- test ----------
// Share the questions out by subject in proportion to the bank, at least one each, and never two from one card.
function pick(n, area) {
  const seen = new Set(), one = shuffle(B.questions).filter(q => (!area || cardBy[q.card].area === area) && !seen.has(q.card) && seen.add(q.card));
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
function startRun(mode, area) {
  const items = pick(mode === 'test' ? TEST.size : 10, area).map(q => ({ q: q.id, opts: shuffle([q.correct, ...q.wrong]) }));
  S.run = { id: uuid(), mode, area: area || null, items, answers: items.map(() => null), at: 0, start: Date.now() }; save(); ask();
}
function testIntro() {
  show(`<div class="page"><div class="wrap"><div class="top"><button id="back">Close</button></div><h1 style="margin-top:20px">Practice knowledge test</h1>
   <p style="margin-top:14px">${TEST.size} multiple choice questions in 2 hours. You need ${TEST.pass}% to pass. Those are the FAA's numbers for the private pilot airplane test.</p>
   <h2 style="margin-top:28px">Answer by swiping</h2>
   <p style="margin:8px 0 14px">Each answer sits next to an arrow. Swipe anywhere in that direction to choose it, or tap it. You can go back and change an answer until you finish. If you leave, your answers are kept but the clock keeps running.</p>
   <div class="rose">${DIRS.map(d => `<div class="ans" data-d="${d}">${arrow(d)}<span>Swipe ${d}</span></div>`).join('')}</div>
   <p class="small soft" style="margin-top:14px">Every question has four choices, one for each direction. The mix of subjects follows this app's question bank, not a published FAA formula. Test facts: ACS Knowledge Test Table, October 2024.</p>
   <button class="btn blue" id="go">Start the test</button></div></div>`);
  $('#back').onclick = home; $('#go').onclick = () => startRun('test');
}
const remaining = () => Math.max(0, TEST.minutes * 60 - (Date.now() - S.run.start) / 1000);

function ask() {
  const run = S.run, i = run.at, it = run.items[i], q = qBy[it?.q];
  if (!q || run.items.some(x => !qBy[x.q])) { S.run = null; save(); toast('The question bank was updated. Please start again.'); return home(); }
  if (run.mode === 'test' && !remaining()) { toast('Time is up'); return finish(); }
  const test = run.mode === 'test', chosen = run.answers[i], opt = Object.fromEntries(DIRS.map((d, k) => [d, it.opts[k]]));
  let busy = false;
  show(`<div class="stage"><div class="top"><button id="quit">${test ? 'Exit' : 'Close'}</button><span>Question ${i + 1} of ${run.items.length}</span>${test ? '<span id="clock" class="code"></span>' : '<span style="width:48px"></span>'}</div>
   <div class="track"><i style="width:${100 * i / run.items.length}%"></i></div>
   <div class="ask"><div class="stem" id="stem"><span>${esc(q.stem)}</span></div>
    <div class="rose">${DIRS.map(d => `<button class="ans${opt[d] === chosen ? ' picked' : ''}" data-d="${d}" aria-label="Swipe ${d}: ${esc(opt[d])}">${arrow(d)}<span>${esc(opt[d])}</span></button>`).join('')}</div></div>
   ${test ? `<div class="pair" style="margin-top:12px"><button class="btn" id="prev" ${i ? '' : 'disabled style="opacity:.35"'}>Previous</button><button class="btn" id="over">Overview</button></div>` : ''}</div>`);
  const box = $('.ask'), stem = $('#stem'), tiles = $$('.ans');
  // Long questions step the type down until everything fits: this view must not scroll, because up and down are answers.
  const fit = () => { for (const s of ['', 's1', 's2', 's3', 's4']) { box.className = `ask ${s}`; if (stem.scrollHeight <= stem.clientHeight + 1 && box.scrollHeight <= box.clientHeight + 1) break; } };
  fit(); document.fonts?.ready.then(() => box.isConnected && fit()); addEventListener('resize', fit);

  const dir = (dx, dy) => Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 'right' : 'left' : dy > 0 ? 'down' : 'up';
  const heat = d => tiles.forEach(t => t.classList.toggle('hot', t.dataset.d === d));
  function choose(d) {
    if (busy) return; busy = true; heat(d);
    run.answers[i] = opt[d]; save();
    stem.classList.add('fly'); stem.style.transform = `translate(${{ left: -120, right: 120 }[d] || 0}%,${{ up: -160, down: 160 }[d] || 0}%)`; stem.style.opacity = 0;
    setTimeout(() => {
      if (test) { const next = i + 1; if (next < run.items.length) { run.at = next; save(); ask(); } else overview(); return; }
      const ok = opt[d] === q.correct;
      tiles.forEach(t => { t.classList.remove('hot'); t.disabled = true; if (opt[t.dataset.d] === q.correct) t.classList.add('right-one'); else if (t.dataset.d === d) t.classList.add('wrong-one'); });
      openSheet(answer(q, opt[d], ok), `<button class="btn blue" data-close>${i + 1 < run.items.length ? 'Next question' : 'See the results'}</button>`,
        () => { if (S.run !== run) return; if (i + 1 < run.items.length) { run.at = i + 1; save(); ask(); } else finish(); });
    }, 200);
  }
  draggable(box, { target: stem, move: (dx, dy) => heat(Math.hypot(dx, dy) > 40 ? dir(dx, dy) : null),
    end: (dx, dy, vx, vy) => { const far = Math.hypot(dx, dy); if (far > 80 || far > 35 && Math.hypot(vx, vy) > .5) { choose(dir(dx, dy)); return true; } } });
  tiles.forEach(t => t.onclick = () => choose(t.dataset.d));
  $('#quit').onclick = () => { if (!test) { S.run = null; save(); } home(); };
  if (test) { $('#prev').onclick = () => { run.at--; save(); ask(); }; $('#over').onclick = overview; }
  const key = e => { if (KEYS[e.key] && !sheet.open) { e.preventDefault(); choose(KEYS[e.key]); } };
  addEventListener('keydown', key);
  const tick = () => { if (!test) return; const s = remaining(); $('#clock').textContent = clock(s); if (!s) { toast('Time is up'); finish(); } };
  const timer = setInterval(tick, 1000);
  leave = () => { clearInterval(timer); removeEventListener('keydown', key); removeEventListener('resize', fit); };
  tick();
}
const answer = (q, given, ok) => `<div><h2 id="sheet-title" style="color:var(${ok ? '--good' : '--mag'})">${ok ? 'Correct' : 'Not quite'}</h2><p style="margin-top:8px">${esc(q.stem)}</p></div>
  <div class="item" style="padding:0;border:0"><p class="r">${esc(q.correct)}</p>${ok ? '' : `<p class="w">You chose: ${esc(given)}</p>`}</div>${q.why ? `<p>${esc(q.why)}</p>` : ''}<h3>What the FAA says</h3>${sources(cardBy[q.card])}`;

function overview() {
  const run = S.run, blank = run.answers.filter(a => a == null).length;
  show(`<div class="page"><div class="wrap"><div class="top"><button id="back">Back to question ${run.at + 1}</button><span id="clock" class="code"></span></div>
   <h1 style="margin-top:16px">${blank ? `${plural(blank, 'question')} left` : 'All questions answered'}</h1><p style="margin-top:10px">Tap a number to go back to it. ${blank ? 'Questions with a dashed outline have no answer and count as wrong.' : ''}</p>
   <div class="grid60">${run.answers.map((a, i) => `<button data-i="${i}" class="${a == null ? 'blank' : ''}" aria-label="Question ${i + 1}, ${a == null ? 'not answered' : 'answered'}">${i + 1}</button>`).join('')}</div>
   <button class="btn blue" id="end">Finish and see my score</button></div></div>`);
  $('#back').onclick = ask;
  $$('[data-i]').forEach(b => b.onclick = () => { run.at = +b.dataset.i; save(); ask(); });
  $('#end').onclick = () => blank ? confirmSheet('Finish now?', `${plural(blank, 'question')} will count as wrong.`, 'Finish', finish) : finish();
  const tick = () => { const s = remaining(); $('#clock').textContent = clock(s); if (!s) { toast('Time is up'); finish(); } };
  const timer = setInterval(tick, 1000); leave = () => clearInterval(timer); tick();
}

function finish() {
  const run = S.run; if (sheet.open) { onClose = null; sheet.close(); }
  const rows = run.items.map((it, i) => ({ q: qBy[it.q], given: run.answers[i], ok: run.answers[i] === qBy[it.q].correct }));
  const right = rows.filter(r => r.ok).length, wrong = rows.filter(r => !r.ok), pct = 100 * right / rows.length, now = Date.now(), test = run.mode === 'test';
  const seconds = Math.min(Math.round((now - run.start) / 1000), test ? TEST.minutes * 60 : 86400);
  S.attempts.push({ id: run.id, mode: run.mode, total: rows.length, correct: right, seconds, at: now });
  if (CFG.api) S.outbox.attempts.push({ id: run.id, mode: run.mode, seconds, at: now, answers: rows.map(r => ({ question: r.q.id, answer: r.given })) });
  S.run = null; save(); syncSoon();
  const areas = B.areas.map(a => { const l = rows.filter(r => cardBy[r.q.card].area === a.key); return { a, n: l.length, k: l.filter(r => r.ok).length }; }).filter(x => x.n).sort((x, y) => x.k / x.n - y.k / y.n);
  const codes = [...new Map(wrong.map(r => [cardBy[r.q.card].acs, cardBy[r.q.card]])).values()];
  const item = r => `<div class="item"><h3>${esc(r.q.stem)}</h3><p class="r">${esc(r.q.correct)}</p>${r.ok ? '' : `<p class="w">${r.given == null ? 'You did not answer' : `You chose: ${esc(r.given)}`}</p>`}${r.q.why ? `<p>${esc(r.q.why)}</p>` : ''}${sources(cardBy[r.q.card])}</div>`;
  show(`<div class="page"><div class="wrap"><div class="top"><button id="back">Close</button><span>${test ? `Time used ${clock(seconds)}` : ''}</span></div>
   <p class="score" style="color:var(${pct >= TEST.pass ? '--good' : '--mag'})">${Math.floor(pct)}%</p>
   <h1 style="font-size:26px">${test ? pct >= TEST.pass ? 'You passed this practice test' : `Below the ${TEST.pass}% needed to pass` : `${right} of ${rows.length} correct`}</h1>
   ${test ? `<p style="margin-top:8px">${right} of ${rows.length} correct.</p>` : ''}
   ${wrong.length ? `<button class="btn mag" id="study">Study the ${plural(new Set(wrong.map(r => r.q.card)).size, 'card')} you missed</button>` : ''}
   <button class="btn" id="again">${test ? 'Take another test' : 'Practice 10 more'}</button>
   <section><h2>By subject</h2><ul class="weak">${areas.map(x => `<li><span>${esc(x.a.name)}</span><b>${x.k}/${x.n}</b><span class="bar" aria-hidden="true"><i style="width:${100 * x.k / x.n}%"></i></span></li>`).join('')}</ul></section>
   ${codes.length ? `<section><h2>ACS codes to study</h2><div style="display:grid;gap:10px;margin-top:10px">${codes.map(acs).join('')}</div></section>` : ''}
   ${wrong.length ? `<section><h2>What you missed</h2>${wrong.map(item).join('')}</section>` : ''}
   ${right ? `<section><details><summary style="padding:12px 0;font-weight:700;color:var(--blue);cursor:pointer">Show the ${plural(right, 'question')} you got right</summary>${rows.filter(r => r.ok).map(item).join('')}</details></section>` : ''}</div></div>`);
  $('#back').onclick = home; $('#again').onclick = () => test ? testIntro() : startRun('practice', run.area);
  if (wrong.length) $('#study').onclick = () => { new Set(wrong.map(r => r.q.card)).forEach(id => review(id, 'more')); learn('more'); };
}

// ---------- start ----------
(async () => {
  try {
    const r = await fetch(CFG.bank); if (!r.ok) throw new Error(r.status);
    B = await r.json();
  } catch { app.innerHTML = '<p class="loading">The cards could not be loaded. Check your connection and reload the page.</p>'; return; }
  cardBy = Object.fromEntries(B.cards.map(c => [c.id, c])); areaBy = Object.fromEntries(B.areas.map(a => [a.key, a]));
  qBy = Object.fromEntries(B.questions.map(q => [q.id, q])); qByCard = {}; B.questions.forEach(q => (qByCard[q.card] ??= []).push(q));
  home();
  if (CFG.api) { await sync(); if ($('.home') && !sheet.open) home(); }
  if (CFG.worker && 'serviceWorker' in navigator) navigator.serviceWorker.register(CFG.worker).catch(() => {});
})();
}
