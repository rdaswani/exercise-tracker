/* Exercise Stamp Card
 * Your exercises live in exercises.json in the GitHub repository.
 * The Settings screen edits them and saves straight back to GitHub with a
 * fine-grained token kept on this device. Daily stamps, history and the
 * sound setting are kept in this browser (localStorage).
 */
(() => {
'use strict';

/* ---------------------------------------------------------------- utils */
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, lo, hi, d) => { const n = parseInt(v, 10); return isNaN(n) ? d : Math.min(hi, Math.max(lo, n)); };
const newId = () => 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const dayKey = d => d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const fmtClock = s => s >= 60 ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : String(s);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};

/* "0:42", "42", "1:02:03" -> seconds; '' -> null; anything else -> NaN */
function parseTime(str) {
  const t = String(str || '').trim();
  if (!t) return null;
  if (!/^\d+(:\d{1,2}){0,2}$/.test(t)) return NaN;
  return t.split(':').reduce((a, p) => a * 60 + parseInt(p, 10), 0);
}
const showTime = s => s == null ? '' : Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');

/* YouTube id from watch, youtu.be, shorts, embed and live links */
function ytId(url) {
  const u = String(url || '').trim();
  if (!u) return null;
  const m = u.match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([\w-]{11})/);
  return m ? m[1] : null;
}
const ytThumb = id => 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg';
const ytWatch = ex => 'https://www.youtube.com/watch?v=' + ex.yt + (ex.start ? '&t=' + ex.start + 's' : '');

/* ---------------------------------------------------------------- config */
const KEYS = { cache: 'et.cfgCache', draft: 'et.draft', gh: 'et.gh', prog: 'et.progress' };

function normEx(x) {
  const id = typeof x.id === 'string' && /^[\w-]{1,40}$/.test(x.id) ? x.id : newId();
  const yt = String(x.youtube || '').trim();
  const start = parseTime(x.start), end = parseTime(x.end);
  return {
    id, name: String(x.name || '').trim().slice(0, 80),
    area: typeof x.area === 'string' && /^[a-z]{1,20}$/.test(x.area) ? x.area : '',
    mode: x.mode === 'time' ? 'time' : 'reps',
    amount: clamp(x.amount, 1, 600, 10), sets: clamp(x.sets, 1, 10, 3), rest: clamp(x.rest, 0, 600, 20),
    secsPerRep: clamp(x.secsPerRep, 0, 120, 0),
    youtube: /^https?:\/\//i.test(yt) ? yt : '',
    start: Number.isFinite(start) ? start : null, end: Number.isFinite(end) ? end : null
  };
}
function normCfg(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const seen = new Set();
  const exercises = (Array.isArray(r.exercises) ? r.exercises : []).slice(0, 20).map(normEx).filter(e => {
    if (!e.name || seen.has(e.id)) return false;
    seen.add(e.id); return true;
  });
  return { restBetween: clamp(r.restBetween, 0, 600, 30), exercises };
}
/* what gets written to exercises.json: readable times, no derived fields */
function toFile(cfg) {
  return {
    restBetween: cfg.restBetween,
    exercises: cfg.exercises.map(e => {
      const o = { id: e.id, name: e.name, mode: e.mode, amount: e.amount, sets: e.sets, rest: e.rest, youtube: e.youtube };
      if (e.mode === 'reps' && e.secsPerRep > 0) o.secsPerRep = e.secsPerRep;
      if (e.area) o.area = e.area;
      if (e.start != null) o.start = showTime(e.start);
      if (e.end != null) o.end = showTime(e.end);
      return o;
    })
  };
}
const withYt = e => Object.assign({}, e, { yt: ytId(e.youtube) });
const copy = o => JSON.parse(JSON.stringify(o));
const sameCfg = (a, b) => JSON.stringify(toFile(a)) === JSON.stringify(toFile(b));

let CFG = { restBetween: 30, exercises: [] };

/* ---------------------------------------------------------------- exercise library
   exercise-library.json lists exercise names by body area, with other names
   people use. It feeds the Body area list and the suggestions under Name. */
let LIB = {
  areas: [['neck', 'Neck'], ['shoulders', 'Shoulders'], ['upperback', 'Upper back'], ['chest', 'Chest'], ['arms', 'Arms and elbows'], ['wrists', 'Wrists and hands'], ['core', 'Core'], ['lowerback', 'Lower back'], ['hips', 'Hips'], ['knees', 'Knees'], ['ankles', 'Ankles and feet']].map(([id, label]) => ({ id, label })),
  exercises: []
};
const areaLabel = id => (LIB.areas.find(a => a.id === id) || {}).label || id;
async function loadLibrary() {
  try {
    const r = await fetch('exercise-library.json', { cache: 'no-cache' });
    if (!r.ok) return;
    const j = await r.json();
    const areas = (Array.isArray(j.areas) ? j.areas : []).filter(a => a && typeof a.id === 'string' && /^[a-z]{1,20}$/.test(a.id) && typeof a.label === 'string').map(a => ({ id: a.id, label: a.label.slice(0, 40) }));
    if (areas.length) LIB.areas = areas;
    LIB.exercises = (Array.isArray(j.exercises) ? j.exercises : []).filter(x => x && typeof x.name === 'string' && x.name.trim()).map(x => ({
      name: x.name.trim().slice(0, 80), area: typeof x.area === 'string' ? x.area : '',
      aka: (Array.isArray(x.aka) ? x.aka : []).filter(a => typeof a === 'string').map(a => a.slice(0, 80))
    }));
  } catch (e) {}
}
const fold = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/* ranks library entries for what was typed; the chosen body area comes first */
function suggest(q, area, taken) {
  const t = fold(q);
  const out = [];
  for (const x of LIB.exercises) {
    if (taken.has(fold(x.name)) && fold(x.name) !== t) continue;
    const n = fold(x.name);
    let score = null, via = '';
    if (!t) { if (area && x.area === area) score = 0; }
    else if (n.startsWith(t)) score = 0;
    else if (n.split(' ').some(w => w.startsWith(t))) score = 1;
    else if (n.includes(t)) score = 2;
    else {
      const hit = x.aka.find(a => fold(a).startsWith(t) || fold(a).split(' ').some(w => w.startsWith(t)) || fold(a).includes(t));
      if (hit) { score = 3; via = hit; }
      else if (fold(areaLabel(x.area)).split(' ').some(w => w.startsWith(t))) score = 4;
    }
    if (score == null) continue;
    out.push({ x, via, rank: (area && x.area !== area ? 10 : 0) + score });
  }
  out.sort((a, b) => a.rank - b.rank || a.x.name.localeCompare(b.x.name));
  return out.slice(0, 12);
}
let SHA = null;

/* ---------------------------------------------------------------- GitHub */
function ghDefaults() {
  const host = location.hostname;
  if (host.endsWith('.github.io')) {
    const owner = host.split('.')[0];
    const seg = location.pathname.split('/').filter(Boolean)[0];
    return { owner, repo: seg || host, branch: 'main' };
  }
  return { owner: 'rdaswani', repo: 'exercise-tracker', branch: 'main' };
}
let GH = Object.assign(ghDefaults(), store.get(KEYS.gh, {}));
const ghReady = () => !!(GH.token && GH.owner && GH.repo);
const ghBase = () => 'https://api.github.com/repos/' + encodeURIComponent(GH.owner) + '/' + encodeURIComponent(GH.repo);
const ghHeaders = () => ({ Authorization: 'Bearer ' + GH.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' });

function ghError(status, what) {
  if (status === 401) return 'GitHub did not accept the token. It may have expired or been mistyped.';
  if (status === 403) return 'The token is not allowed to ' + what + '. It needs Contents: Read and write on this repository.';
  if (status === 404) return 'Repository not found. Check the owner and repository name, and that the token includes this repository.';
  if (status === 409 || status === 422) return 'GitHub rejected the save because the file changed elsewhere. Reload from GitHub and try again.';
  return 'GitHub returned an error (' + status + ') while trying to ' + what + '.';
}
function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function b64decode(b64) {
  const bin = atob(String(b64).replace(/\s/g, ''));
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(u);
}
async function ghRepoCheck() {
  const r = await fetch(ghBase(), { headers: ghHeaders(), cache: 'no-store' });
  if (!r.ok) throw new Error(ghError(r.status, 'read the repository'));
  return r.json();
}
/* returns {cfg, sha} or {cfg:null, sha:null} when the file does not exist yet */
async function ghGet() {
  const r = await fetch(ghBase() + '/contents/exercises.json?ref=' + encodeURIComponent(GH.branch || 'main'), { headers: ghHeaders(), cache: 'no-store' });
  if (r.status === 404) { await ghRepoCheck(); return { cfg: null, sha: null }; }
  if (!r.ok) throw new Error(ghError(r.status, 'read exercises.json'));
  const j = await r.json();
  return { cfg: normCfg(JSON.parse(b64decode(j.content))), sha: j.sha };
}
async function ghPut(cfg) {
  const body = {
    message: 'Update exercises from the app',
    content: b64encode(JSON.stringify(toFile(cfg), null, 2) + '\n'),
    branch: GH.branch || 'main'
  };
  if (SHA) body.sha = SHA;
  const r = await fetch(ghBase() + '/contents/exercises.json', { method: 'PUT', headers: Object.assign({ 'Content-Type': 'application/json' }, ghHeaders()), body: JSON.stringify(body) });
  if (!r.ok) throw new Error(ghError(r.status, 'save exercises.json'));
  const j = await r.json();
  SHA = j.content && j.content.sha;
}

/* ---------------------------------------------------------------- loading */
function banner(t, draftActions) {
  $('bannerText').textContent = t || '';
  $('banner').hidden = !t;
  $('bannerActions').hidden = !draftActions;
}
function draftBanner() {
  if (!dirty()) { if (!$('bannerActions').hidden) banner(''); return; }
  banner(ghReady()
    ? 'You have unsaved exercise changes on this device. Save them to GitHub in Settings, or discard them.'
    : 'You have exercise changes on this device that were never saved to GitHub. To keep them, tap Save them and connect your token. Otherwise discard them.', true);
}

async function loadConfig() {
  if (ghReady()) {
    try {
      const g = await ghGet();
      SHA = g.sha;
      CFG = g.cfg || { restBetween: 30, exercises: [] };
      store.set(KEYS.cache, CFG);
      return 'github';
    } catch (e) { banner(e.message + ' Showing the published copy instead.'); }
  }
  try {
    const r = await fetch('exercises.json?t=' + Date.now(), { cache: 'no-store' });
    if (r.ok) { CFG = normCfg(await r.json()); store.set(KEYS.cache, CFG); return 'site'; }
  } catch (e) {}
  const cached = store.get(KEYS.cache, null);
  if (cached) { CFG = normCfg(cached); banner('You seem to be offline. Showing the last copy loaded on this device.'); return 'cache'; }
  banner('Could not load exercises.json.');
  return 'none';
}

/* ---------------------------------------------------------------- progress */
let PROG = Object.assign({ marks: {}, logged: false, log: [], sound: true }, store.get(KEYS.prog, {}));
const saveProg = () => store.set(KEYS.prog, PROG);
const ex = id => CFG.exercises.find(e => e.id === id);
/* Focus: which body area the home page shows ('all' or an area id).
   The card, Up next, Start workout and DONE all follow it. */
let FOCUS = store.get('et.focus', 'all');
const usedAreas = () => LIB.areas.map(a => a.id).filter(id => CFG.exercises.some(e => e.area === id));
const focusNow = () => FOCUS !== 'all' && CFG.exercises.some(e => e.area === FOCUS) ? FOCUS : 'all';
const visible = () => { const f = focusNow(); return f === 'all' ? CFG.exercises : CFG.exercises.filter(e => e.area === f); };

/* sessions are kept as {t: time, f: focus}; older entries are plain times */
const logT = x => typeof x === 'number' ? x : x && x.t;
if (!PROG.loggedFor) {
  PROG.loggedFor = {};
  if (PROG.logged && PROG.log.length) PROG.loggedFor.all = logT(PROG.log[PROG.log.length - 1]);
}
const total = () => visible().reduce((a, e) => a + e.sets, 0);
const count = () => visible().reduce((a, e) => { for (let j = 0; j < e.sets; j++) if (PROG.marks[e.id + '|' + j]) a++; return a; }, 0);
const stamp = k => { PROG.marks[k] = Math.round(Math.random() * 40 - 20) || 7; };
function check() {
  const f = focusNow();
  const complete = total() > 0 && count() === total();
  if (complete && !PROG.loggedFor[f]) { const t = Date.now(); PROG.log.push({ t, f }); PROG.loggedFor[f] = t; buzz(80); }
  if (!complete && PROG.loggedFor[f]) { const t = PROG.loggedFor[f]; PROG.log = PROG.log.filter(x => logT(x) !== t); delete PROG.loggedFor[f]; }
  if (PROG.log.length > 500) PROG.log = PROG.log.slice(-500);
}
function buzz(ms) { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} }

/* ---------------------------------------------------------------- card view */
const stampSvg = '<svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="22" fill="none" stroke="currentColor" stroke-width="4"/><circle cx="26" cy="26" r="17" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2 3"/><path d="M16 27l7 7 13-15" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const playSvg = '<span class="play"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.5l7 4.5-7 4.5z"/></svg></span>';
const paced = e => e.mode === 'reps' && e.secsPerRep > 0;
const planText = e => e.sets + ' × ' + (e.mode === 'time' ? e.amount + 's' : e.amount + ' reps' + (paced(e) ? ' (' + e.secsPerRep + 's each)' : '')) + (e.rest ? ' · rest ' + e.rest + 's' : '');

function renderCard() {
  $('date').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  renderFocus();
  const list = visible().map(withYt);
  $('emptyCard').hidden = list.length > 0;
  $('rows').innerHTML = list.map(e => {
    let slots = '', full = true;
    for (let j = 0; j < e.sets; j++) {
      const k = e.id + '|' + j, on = PROG.marks[k];
      if (!on) full = false;
      slots += '<button type="button" class="slot' + (on ? ' on' : '') + '" data-k="' + esc(k) + '" style="--r:' + (+on || 0) + 'deg" aria-pressed="' + !!on + '" aria-label="' + esc(e.name) + ', set ' + (j + 1) + '">' + (on ? stampSvg : (j + 1)) + '</button>';
    }
    const thumb = '<button type="button" class="thumb" data-id="' + esc(e.id) + '" aria-label="Show demo of ' + esc(e.name) + '">'
      + (e.yt ? '<img src="' + esc(ytThumb(e.yt)) + '" alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'">' + playSvg : esc(e.name.charAt(0).toUpperCase())) + '</button>';
    return '<li class="' + (full ? 'full' : '') + '">' + thumb + '<div><span class="name">' + esc(e.name) + '</span><span class="plan">' + esc(planText(e)) + '</span></div><span class="slots">' + slots + '</span></li>';
  }).join('');
  const complete = total() > 0 && count() === total();
  $('card').classList.toggle('complete', complete);
  $('start').disabled = complete || !list.length;
  $('start').textContent = complete ? 'Card complete' : (count() ? 'Continue workout' : 'Start workout');
  renderStats();
  renderNext();
}

/* ---------------------------------------------------------------- up next demo
   One large looping demo on the card: the next exercise with an open set,
   or the one whose thumbnail was tapped. The player is only rebuilt when
   the exercise (or its video settings) changes, not on every stamp. */
let pinnedId = null, previewKey = null;
function nextUp() {
  for (const e of visible()) for (let j = 0; j < e.sets; j++) if (!PROG.marks[e.id + '|' + j]) return e;
  return null;
}
function stopNext() { unmount($('nextVideo')); previewKey = null; }
function renderNext() {
  if (location.hash === '#settings' || !$('player').hidden) return;
  const up = nextUp();
  const e = (pinnedId && ex(pinnedId)) || up;
  if (!e) { $('nextPanel').hidden = true; stopNext(); return; }
  const showing = !!pinnedId && e !== up;
  $('nextPanel').hidden = false;
  $('nextLabel').textContent = showing ? 'Showing' : 'Up next';
  $('nextBack').hidden = !showing || !up;
  $('nextName').textContent = e.name;
  $('nextPlan').textContent = planText(e);
  document.querySelectorAll('.thumb').forEach(t => t.classList.toggle('showing', t.dataset.id === e.id));
  const key = e.id + '|' + e.youtube + '|' + e.start + '|' + e.end;
  if (previewKey !== key) { previewKey = key; mountLoop($('nextVideo'), withYt(e)); }
}
$('nextBack').addEventListener('click', () => { pinnedId = null; renderNext(); });
function renderStats() {
  const today = dayKey(new Date());
  const days = new Set(PROG.log.map(x => dayKey(new Date(logT(x)))));
  $('today').textContent = PROG.log.filter(x => dayKey(new Date(logT(x))) === today).length;
  let streak = 0;
  const d = new Date();
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
  while (days.has(dayKey(d))) { streak++; d.setDate(d.getDate() - 1); }
  $('streak').textContent = streak;
  const recent = PROG.log.slice(-12).reverse();
  $('log').innerHTML = recent.length ? recent.map(r => {
    const x = new Date(logT(r));
    const f = r && r.f && r.f !== 'all' ? ' \u00b7 ' + areaLabel(r.f) : '';
    return '<li>' + esc(x.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })) + ' <span>at ' + esc(x.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })) + esc(f) + '</span></li>';
  }).join('') : '<li class="empty">Fill the whole card and your session appears here.</li>';
}

$('rows').addEventListener('click', e => {
  const t = e.target.closest('.thumb');
  if (t) {
    const up = nextUp();
    pinnedId = up && up.id === t.dataset.id ? null : t.dataset.id;
    renderNext();
    $('nextPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  const b = e.target.closest('.slot');
  if (!b) return;
  const k = b.dataset.k;
  if (PROG.marks[k]) delete PROG.marks[k]; else { stamp(k); buzz(15); }
  pinnedId = null;
  check(); saveProg(); renderCard();
  const again = [...document.querySelectorAll('.slot')].find(x => x.dataset.k === k);
  if (again) again.focus();
});
/* Reset clears the stamps of the exercises on show; finished sessions stay in the log */
$('reset').addEventListener('click', () => {
  const f = focusNow();
  if (f === 'all') { PROG.marks = {}; PROG.loggedFor = {}; }
  else {
    for (const e of visible()) for (let j = 0; j < e.sets; j++) delete PROG.marks[e.id + '|' + j];
    delete PROG.loggedFor[f]; delete PROG.loggedFor.all;
  }
  pinnedId = null; saveProg(); renderCard();
});

function renderFocus() {
  const areas = usedAreas();
  const bar = $('focusBar');
  bar.hidden = !areas.length;
  if (!areas.length) return;
  const f = focusNow();
  const n = id => id === 'all' ? CFG.exercises.length : CFG.exercises.filter(e => e.area === id).length;
  bar.innerHTML = ['all'].concat(areas).map(id => '<button type="button" class="chip" data-f="' + esc(id) + '" aria-pressed="' + (id === f) + '">'
    + esc(id === 'all' ? 'All' : areaLabel(id)) + ' <span>' + n(id) + '</span></button>').join('');
}
$('focusBar').addEventListener('click', ev => {
  const b = ev.target.closest('.chip');
  if (!b) return;
  FOCUS = b.dataset.f;
  store.set('et.focus', FOCUS);
  pinnedId = null;
  renderCard();
});

/* ---------------------------------------------------------------- YouTube loops */
let ytApi = null;
function loadYtApi() {
  if (ytApi) return ytApi;
  ytApi = new Promise((res, rej) => {
    if (window.YT && window.YT.Player) { res(window.YT); return; }
    const timer = setTimeout(() => rej(new Error('timeout')), 10000);
    window.onYouTubeIframeAPIReady = () => { clearTimeout(timer); res(window.YT); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { clearTimeout(timer); rej(new Error('blocked')); };
    document.head.appendChild(s);
  });
  ytApi.catch(() => { ytApi = null; });
  return ytApi;
}
const players = new Map();
function unmount(box) {
  const p = players.get(box);
  if (p) { try { p.destroy(); } catch (e) {} players.delete(box); }
  box._token = null;
  box.innerHTML = '';
}
/* plays e.start..e.end on a silent loop inside box */
async function mountLoop(box, e) {
  unmount(box);
  if (!e.yt) { box.innerHTML = '<p class="novid">No demo video yet. Add a YouTube link in Settings.</p>'; return; }
  box.innerHTML = '<div class="fallback"><img src="' + esc(ytThumb(e.yt)) + '" alt="" onerror="this.style.visibility=\'hidden\'"><a href="' + esc(ytWatch(e)) + '" target="_blank" rel="noopener">Loading demo...</a></div>';
  const token = Symbol();
  box._token = token;
  try {
    const YT = await loadYtApi();
    if (box._token !== token) return;
    const host = document.createElement('div');
    box.innerHTML = '';
    box.appendChild(host);
    const start = e.start || 0;
    const vars = { autoplay: 1, mute: 1, controls: 0, playsinline: 1, rel: 0, modestbranding: 1, start };
    if (e.end && e.end > start) vars.end = e.end;
    const p = new YT.Player(host, {
      videoId: e.yt, host: 'https://www.youtube-nocookie.com', playerVars: vars,
      events: {
        onReady: ev => { ev.target.mute(); ev.target.playVideo(); },
        onStateChange: ev => { if (ev.data === YT.PlayerState.ENDED) { ev.target.seekTo(start, true); ev.target.playVideo(); } }
      }
    });
    players.set(box, p);
  } catch (err) {
    if (box._token !== token) return;
    const a = box.querySelector('.fallback a');
    if (a) a.textContent = 'Watch on YouTube';
  }
}

/* ---------------------------------------------------------------- demo popup */
function openDemo(e) {
  $('demoName').textContent = e.name;
  const range = e.start != null || e.end != null ? ' · loops ' + showTime(e.start || 0) + (e.end != null ? '–' + showTime(e.end) : ' onwards') : '';
  $('demoPlan').textContent = planText(e) + range;
  $('demoYt').hidden = !e.yt;
  if (e.yt) $('demoYt').href = ytWatch(e);
  $('demo').hidden = false;
  mountLoop($('demoVideo'), e);
  $('demoClose').focus();
}
function closeDemo() { unmount($('demoVideo')); $('demo').hidden = true; }
$('demoClose').addEventListener('click', closeDemo);
$('demo').addEventListener('click', e => { if (e.target === $('demo')) closeDemo(); });

/* ---------------------------------------------------------------- settings: GitHub */
function renderGh() {
  $('ghOwner').value = GH.owner || '';
  $('ghRepo').value = GH.repo || '';
  $('ghBranch').value = GH.branch || 'main';
  $('ghToken').value = '';
  $('ghToken').placeholder = GH.token ? 'Token saved on this device' : 'github_pat_...';
  $('ghState').textContent = GH.token ? 'Connected on this device to ' + GH.owner + '/' + GH.repo + '. Changes you save go straight to GitHub.' : 'For the owner of this app: connect with your GitHub token to edit the exercises from this device.';
  $('ghForget').hidden = !GH.token;
}
$('ghConnect').addEventListener('click', async () => {
  const next = {
    owner: $('ghOwner').value.trim(), repo: $('ghRepo').value.trim(), branch: $('ghBranch').value.trim() || 'main',
    token: $('ghToken').value.trim() || GH.token || ''
  };
  if (!next.owner || !next.repo || !next.token) { $('ghState').textContent = 'Fill in the owner, repository and token first.'; return; }
  const old = GH;
  GH = next;
  $('ghConnect').disabled = true;
  $('ghState').textContent = 'Checking...';
  try {
    const g = await ghGet();
    store.set(KEYS.gh, GH);
    SHA = g.sha;
    if (g.cfg) { CFG = g.cfg; store.set(KEYS.cache, CFG); }
    if (!dirty()) DRAFT = copy(CFG);
    applyRole(); renderGh(); renderCfg(); renderCard();
    $('ghState').textContent = 'Connected to ' + GH.owner + '/' + GH.repo + '. ' + (g.cfg ? 'Loaded ' + plural(g.cfg.exercises.length, 'exercise') + '.' : 'exercises.json will be created when you first save.');
    banner('');
  } catch (e) {
    GH = old;
    $('ghState').textContent = e.message || 'Could not reach GitHub.';
  }
  $('ghConnect').disabled = false;
});
$('ghForget').addEventListener('click', () => {
  GH = Object.assign({}, GH, { token: '' });
  store.set(KEYS.gh, GH);
  applyRole(); renderGh();
});

/* ---------------------------------------------------------------- settings: exercises editor */
let DRAFT = store.get(KEYS.draft, null);
DRAFT = DRAFT ? normCfg(DRAFT) : null;
const dirty = () => DRAFT && !sameCfg(DRAFT, CFG);
const persistDraft = () => { if (dirty()) store.set(KEYS.draft, DRAFT); else store.del(KEYS.draft); renderSaveState(); };

function exRow(e, i, n) {
  const id = ytId(e.youtube);
  const num = (f, lo, hi, label) => '<label>' + label + '<input type="number" data-f="' + f + '" min="' + lo + '" max="' + hi + '" inputmode="numeric" value="' + esc(e[f]) + '"></label>';
  return '<li class="ex" data-id="' + esc(e.id) + '">'
    + '<div class="exhead"><span class="exnum">' + (i + 1) + '</span>'
    + '<label>Body area<select data-f="area"><option value="">Choose a body area</option>'
    + LIB.areas.map(a => '<option value="' + esc(a.id) + '"' + (a.id === e.area ? ' selected' : '') + '>' + esc(a.label) + '</option>').join('')
    + (e.area && !LIB.areas.some(a => a.id === e.area) ? '<option value="' + esc(e.area) + '" selected>' + esc(e.area) + '</option>' : '')
    + '</select></label>'
    + '<span class="exbtns">'
    + '<button type="button" class="icon" data-a="up" aria-label="Move up"' + (i === 0 ? ' disabled' : '') + '>&uarr;</button>'
    + '<button type="button" class="icon" data-a="down" aria-label="Move down"' + (i === n - 1 ? ' disabled' : '') + '>&darr;</button>'
    + '<button type="button" class="icon del" data-a="del" aria-label="Remove exercise">&times;</button>'
    + '</span></div>'
    + '<div class="namewrap"><label>Exercise name<input type="text" data-f="name" value="' + esc(e.name) + '" placeholder="Start typing, e.g. neck or shoulder" maxlength="80" autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="false"></label>'
    + '<div class="sugg" role="listbox" hidden></div></div>'
    + '<div class="exfields">'
    + '<label>Type<select data-f="mode"><option value="reps"' + (e.mode === 'reps' ? ' selected' : '') + '>Reps</option><option value="time"' + (e.mode === 'time' ? ' selected' : '') + '>Timed</option></select></label>'
    + num('amount', 1, 600, '<span data-unit>' + (e.mode === 'time' ? 'Seconds' : 'Reps') + '</span>')
    + num('sets', 1, 10, 'Sets')
    + num('rest', 0, 600, 'Rest (s)')
    + '<label data-pace' + (e.mode === 'time' ? ' hidden' : '') + '>Secs per rep<input type="number" data-f="secsPerRep" min="1" max="120" inputmode="numeric" placeholder="tap Done" value="' + (e.secsPerRep > 0 ? esc(e.secsPerRep) : '') + '"></label>'
    + '</div>'
    + '<div class="ytrow">'
    + '<label>YouTube link<input type="url" data-f="youtube" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://youtu.be/..." value="' + esc(e.youtube) + '"></label>'
    + '<label>Start<input type="text" data-f="start" inputmode="numeric" placeholder="m:ss" value="' + esc(showTime(e.start)) + '"></label>'
    + '<label>End<input type="text" data-f="end" inputmode="numeric" placeholder="m:ss" value="' + esc(showTime(e.end)) + '"></label>'
    + '</div>'
    + '<div class="ytfoot">' + (id ? '<img src="' + esc(ytThumb(id)) + '" alt="">' : '')
    + '<span class="ytmsg' + (e.youtube && !id ? ' bad' : '') + '">' + (e.youtube && !id ? 'That does not look like a YouTube video link.' : id ? 'Video found.' : 'No video yet.') + '</span>'
    + '<button type="button" class="btn small" data-a="preview"' + (id ? '' : ' disabled') + '>Preview loop</button></div>'
    + '</li>';
}
function renderCfg(focusId, focusField) {
  if (!DRAFT) DRAFT = copy(CFG);
  const n = DRAFT.exercises.length;
  $('cfgList').innerHTML = n ? DRAFT.exercises.map((e, i) => exRow(e, i, n)).join('') : '<li class="hint">No exercises yet. Tap Add exercise to start.</li>';
  $('restBetween').value = DRAFT.restBetween;
  $('soundOn').checked = PROG.sound;
  if (focusId) {
    const el = $('cfgList').querySelector('.ex[data-id="' + focusId + '"] [data-f="' + (focusField || 'name') + '"]');
    if (el) el.focus();
  }
  renderSaveState();
}
let saveMsg = '';
function renderSaveState() {
  const s = $('saveState');
  if (dirty()) { s.textContent = 'You have unsaved changes.' + (ghReady() ? '' : ' Connect GitHub above to save them.'); s.className = 'savestate dirty'; }
  else { s.textContent = saveMsg || 'All changes saved.'; s.className = 'savestate'; }
  $('discard').disabled = !dirty();
  if (!dirty() && !$('bannerActions').hidden) banner('');
}
function updateYtFoot(li, e) {
  const id = ytId(e.youtube);
  const foot = li.querySelector('.ytfoot');
  foot.querySelector('img') && foot.querySelector('img').remove();
  if (id) { const img = document.createElement('img'); img.src = ytThumb(id); img.alt = ''; foot.prepend(img); }
  const msg = foot.querySelector('.ytmsg');
  msg.className = 'ytmsg' + (e.youtube && !id ? ' bad' : '');
  msg.textContent = e.youtube && !id ? 'That does not look like a YouTube video link.' : id ? 'Video found.' : 'No video yet.';
  foot.querySelector('[data-a=preview]').disabled = !id;
}
function onField(ev) {
  const li = ev.target.closest('.ex');
  const f = ev.target.dataset.f;
  if (!li || !f) return;
  const e = DRAFT.exercises.find(x => x.id === li.dataset.id);
  if (!e) return;
  const v = ev.target.value;
  if (f === 'name') { e.name = v; if (ev.type === 'input') showSugg(li); }
  else if (f === 'area') {
    e.area = v;
    const nm = li.querySelector('[data-f=name]');
    if (v && !e.name.trim()) { nm.focus(); showSugg(li); }
  }
  else if (f === 'mode') { e.mode = v === 'time' ? 'time' : 'reps'; li.querySelector('[data-unit]').textContent = e.mode === 'time' ? 'Seconds' : 'Reps'; li.querySelector('[data-pace]').hidden = e.mode === 'time'; }
  else if (f === 'amount') e.amount = clamp(v, 1, 600, e.amount);
  else if (f === 'sets') e.sets = clamp(v, 1, 10, e.sets);
  else if (f === 'rest') e.rest = clamp(v, 0, 600, e.rest);
  else if (f === 'secsPerRep') e.secsPerRep = String(v).trim() === '' ? 0 : clamp(v, 1, 120, e.secsPerRep);
  else if (f === 'youtube') { e.youtube = v.trim(); updateYtFoot(li, e); }
  else if (f === 'start' || f === 'end') {
    const t = parseTime(v);
    ev.target.classList.toggle('bad', Number.isNaN(t));
    if (!Number.isNaN(t)) e[f] = t;
  }
  persistDraft();
}
/* ---- suggestions under the Name box ---- */
function hideSugg(li) {
  const box = li && li.querySelector('.sugg');
  if (!box || box.hidden) return;
  box.hidden = true; box.innerHTML = '';
  li.querySelector('[data-f=name]').setAttribute('aria-expanded', 'false');
}
function showSugg(li) {
  const e = DRAFT.exercises.find(x => x.id === li.dataset.id);
  const input = li.querySelector('[data-f=name]');
  const box = li.querySelector('.sugg');
  if (!e || !input || !box) return;
  const taken = new Set(DRAFT.exercises.filter(x => x !== e).map(x => fold(x.name)));
  const list = suggest(input.value, e.area, taken);
  if (!list.length || (list.length === 1 && fold(list[0].x.name) === fold(input.value))) { hideSugg(li); return; }
  box.innerHTML = list.map((s, k) => '<button type="button" class="opt' + (k === 0 ? ' active' : '') + '" role="option" tabindex="-1" data-k="' + k + '">'
    + esc(s.x.name) + '<small>' + esc(areaLabel(s.x.area)) + (s.via ? ' \u00b7 also called ' + esc(s.via) : '') + '</small></button>').join('');
  box._list = list;
  box.hidden = false;
  input.setAttribute('aria-expanded', 'true');
}
function pickSugg(li, k) {
  const box = li.querySelector('.sugg');
  const s = box._list && box._list[k];
  const e = DRAFT.exercises.find(x => x.id === li.dataset.id);
  if (!s || !e) return;
  e.name = s.x.name;
  li.querySelector('[data-f=name]').value = s.x.name;
  if (!e.area && s.x.area) { e.area = s.x.area; li.querySelector('[data-f=area]').value = s.x.area; }
  hideSugg(li);
  persistDraft();
  const next = li.querySelector('[data-f=amount]');
  if (next) next.focus();
}
$('cfgList').addEventListener('focusin', ev => { if (ev.target.dataset.f === 'name') showSugg(ev.target.closest('.ex')); });
$('cfgList').addEventListener('focusout', ev => {
  if (ev.target.dataset.f !== 'name') return;
  const li = ev.target.closest('.ex');
  setTimeout(() => { if (!li.contains(document.activeElement) || document.activeElement.dataset.f !== 'name') hideSugg(li); }, 150);
});
$('cfgList').addEventListener('mousedown', ev => { if (ev.target.closest('.opt')) ev.preventDefault(); });
$('cfgList').addEventListener('keydown', ev => {
  if (ev.target.dataset.f !== 'name') return;
  const li = ev.target.closest('.ex');
  const box = li.querySelector('.sugg');
  if (box.hidden) { if (ev.key === 'ArrowDown') showSugg(li); return; }
  const opts = [...box.querySelectorAll('.opt')];
  let i = opts.findIndex(o => o.classList.contains('active'));
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    ev.preventDefault();
    i = (i + (ev.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length;
    opts.forEach((o, k) => o.classList.toggle('active', k === i));
    opts[i].scrollIntoView({ block: 'nearest' });
  } else if (ev.key === 'Enter') { ev.preventDefault(); pickSugg(li, Math.max(0, i)); }
  else if (ev.key === 'Escape') { hideSugg(li); }
});

$('cfgList').addEventListener('input', onField);
$('cfgList').addEventListener('change', onField);
$('cfgList').addEventListener('click', ev => {
  const o = ev.target.closest('.opt');
  if (o) { pickSugg(o.closest('.ex'), +o.dataset.k); return; }
  const b = ev.target.closest('button[data-a]');
  if (!b) return;
  const li = b.closest('.ex');
  const i = DRAFT.exercises.findIndex(x => x.id === li.dataset.id);
  const list = DRAFT.exercises;
  if (b.dataset.a === 'up' && i > 0) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; persistDraft(); renderCfg(); }
  else if (b.dataset.a === 'down' && i < list.length - 1) { [list[i + 1], list[i]] = [list[i], list[i + 1]]; persistDraft(); renderCfg(); }
  else if (b.dataset.a === 'del') {
    if (!b.classList.contains('arm')) {
      b.classList.add('arm'); b.textContent = 'Remove?';
      setTimeout(() => { if (b.isConnected) { b.classList.remove('arm'); b.innerHTML = '&times;'; } }, 3000);
      return;
    }
    list.splice(i, 1); persistDraft(); renderCfg();
  } else if (b.dataset.a === 'preview') {
    const e = list[i];
    openDemo(withYt(e));
  }
});
$('addEx').addEventListener('click', () => {
  if (DRAFT.exercises.length >= 20) { $('saveState').textContent = 'The card holds up to 20 exercises.'; return; }
  const e = { id: newId(), name: '', area: '', mode: 'reps', amount: 10, sets: 3, rest: 20, secsPerRep: 0, youtube: '', start: null, end: null };
  DRAFT.exercises.push(e);
  persistDraft(); renderCfg(e.id, 'area');
});
$('restBetween').addEventListener('input', () => { DRAFT.restBetween = clamp($('restBetween').value, 0, 600, DRAFT.restBetween); persistDraft(); });
$('soundOn').addEventListener('change', () => { PROG.sound = $('soundOn').checked; saveProg(); });

function validate(cfg) {
  const errs = [];
  cfg.exercises.forEach((e, i) => {
    const n = i + 1;
    if (!e.name.trim()) errs.push('Exercise ' + n + ' needs a name.');
    if (e.youtube && !ytId(e.youtube)) errs.push((e.name || 'Exercise ' + n) + ': the YouTube link is not a video link.');
    if (e.start != null && e.end != null && e.end <= e.start) errs.push((e.name || 'Exercise ' + n) + ': the end time must be after the start time.');
  });
  if ($('cfgList').querySelector('input.bad')) errs.push('Fix the times marked in red: use minutes:seconds, like 0:42.');
  return errs;
}
$('saveGh').addEventListener('click', async () => {
  if (!ghReady()) { $('saveState').textContent = 'Connect GitHub above first, then save.'; $('ghPanel').scrollIntoView({ behavior: 'smooth' }); return; }
  DRAFT.exercises.forEach(e => { e.name = e.name.trim(); });
  const errs = validate(DRAFT);
  if (errs.length) { $('saveState').textContent = errs.join(' '); $('saveState').className = 'savestate dirty'; return; }
  $('saveGh').disabled = true;
  $('saveState').textContent = 'Saving to GitHub...';
  try {
    await ghPut(DRAFT);
    CFG = normCfg(toFile(DRAFT));
    DRAFT = copy(CFG);
    store.set(KEYS.cache, CFG);
    store.del(KEYS.draft);
    const ids = new Set(CFG.exercises.map(e => e.id));
    for (const k of Object.keys(PROG.marks)) if (!ids.has(k.split('|')[0])) delete PROG.marks[k];
    saveProg();
    saveMsg = 'Saved to GitHub at ' + new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) + '. Other devices see it after a reload; the public site can take a minute.';
    renderCfg(); renderCard();
  } catch (e) {
    $('saveState').textContent = e.message || 'Could not save to GitHub. Your changes are kept on this device; try again.';
    $('saveState').className = 'savestate dirty';
  }
  $('saveGh').disabled = false;
});
$('discard').addEventListener('click', () => { DRAFT = copy(CFG); store.del(KEYS.draft); saveMsg = 'Changes discarded.'; renderCfg(); });
$('reloadGh').addEventListener('click', async () => {
  if (dirty()) { $('saveState').textContent = 'Save or discard your changes before reloading.'; return; }
  $('saveState').textContent = 'Reloading...';
  await loadConfig();
  DRAFT = copy(CFG);
  saveMsg = 'Reloaded ' + plural(CFG.exercises.length, 'exercise') + '.';
  renderCfg(); renderCard();
});

$('bannerClose').addEventListener('click', () => { $('banner').hidden = true; });
$('bannerDiscard').addEventListener('click', () => {
  const b = $('bannerDiscard');
  if (!b.classList.contains('arm')) {
    b.classList.add('arm'); b.textContent = 'Tap again to discard';
    setTimeout(() => { if (b.classList.contains('arm')) { b.classList.remove('arm'); b.textContent = 'Discard changes'; } }, 4000);
    return;
  }
  b.classList.remove('arm'); b.textContent = 'Discard changes';
  DRAFT = copy(CFG); store.del(KEYS.draft); saveMsg = 'Changes discarded.';
  banner('');
  if (location.hash === '#settings') renderCfg();
});

/* ---------------------------------------------------------------- views */
/* Editing is only shown on a device that holds a token. Everyone else
   (friends you share the link with) sees just the card and the workout. */
function applyRole() {
  const owner = !!GH.token;
  $('toSettings').hidden = !owner;
  $('emptyAdd').hidden = !owner;
  $('ownerNote').hidden = !owner;
  $('exPanel').hidden = !owner;
}
function route() {
  applyRole();
  const settings = location.hash === '#settings';
  $('viewSettings').hidden = !settings;
  $('viewCard').hidden = settings;
  if (settings) { stopNext(); if (!$('bannerActions').hidden) banner(''); renderGh(); renderCfg(); }
  else { renderCard(); if (DRAFT) draftBanner(); }
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
$('home').addEventListener('click', ev => { ev.preventDefault(); location.hash = ''; });

/* ---------------------------------------------------------------- workout player */
const P = { steps: [], idx: 0, phase: 'ready', endAt: 0, startAt: 0, pausedAt: 0, paused: false, timer: null, lastBeep: null, shown: null };
let ac = null, wakeLock = null;

function beep(freq, dur) {
  if (!PROG.sound || !ac) return;
  try {
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.value = freq; o.connect(g); g.connect(ac.destination);
    g.gain.setValueAtTime(0.25, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    o.start(); o.stop(ac.currentTime + dur);
  } catch (e) {}
}
function keepAwake() { try { navigator.wakeLock && navigator.wakeLock.request('screen').then(l => { wakeLock = l; }).catch(() => {}); } catch (e) {} }
const cur = () => P.steps[P.idx];
const workSecs = id => { const e = ex(id); return !e ? 0 : e.mode === 'time' ? e.amount : paced(e) ? e.amount * e.secsPerRep : 0; };

/* the phone's built-in voice counts reps out loud; falls back to a beep */
const canSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
function say(text) {
  if (!PROG.sound) return;
  if (!canSpeak) { beep(700, 0.12); return; }
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.05;
    speechSynthesis.speak(u);
  } catch (e) { beep(700, 0.12); }
}

function startWorkout() {
  P.steps = [];
  visible().forEach(e => { for (let j = 0; j < e.sets; j++) if (!PROG.marks[e.id + '|' + j]) P.steps.push({ id: e.id, j }); });
  if (!P.steps.length) return;
  stopNext();
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch (e) { ac = null; }
  /* phones only allow speech that starts from a tap, so unlock it here */
  try { if (canSpeak) { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } } catch (e) {}
  keepAwake();
  P.idx = 0; P.shown = null;
  $('player').hidden = false;
  document.body.style.overflow = 'hidden';
  $('pbody').hidden = false; $('pctl').hidden = false; $('pfin').hidden = true;
  updateSoundBtn();
  setPhase('ready', 5);
  clearInterval(P.timer);
  P.timer = setInterval(tick, 200);
}
function stopWorkout() {
  clearInterval(P.timer);
  unmount($('pmedia'));
  $('player').hidden = true;
  document.body.style.overflow = '';
  try { wakeLock && wakeLock.release(); } catch (e) {}
  wakeLock = null;
  renderCard();
}
function setPhase(phase, secs) {
  P.phase = phase; P.paused = false; P.lastBeep = null; P.lastRep = 0;
  P.startAt = Date.now();
  P.endAt = secs ? Date.now() + secs * 1000 : 0;
  $('player').dataset.phase = phase;
  $('ppause').textContent = 'Pause';
  const pe = cur() && ex(cur().id);
  if (phase === 'work' && !(pe && paced(pe))) beep(880, 0.35);
  draw();
}
function draw() {
  const st = cur(), e = st && ex(st.id);
  if (!e) return;
  const done = P.steps.filter(s => PROG.marks[s.id + '|' + s.j]).length;
  $('pprog').style.width = Math.round(done / P.steps.length * 100) + '%';
  $('pphase').textContent = { ready: 'Get ready', work: 'Go', rest: 'Rest' }[P.phase];
  $('pname').textContent = (P.phase === 'work' ? '' : 'Next: ') + e.name;
  $('pset').textContent = 'Set ' + (st.j + 1) + ' of ' + e.sets + ' · ' + (e.mode === 'time' ? e.amount + ' seconds' : e.amount + ' reps' + (paced(e) ? ', ' + e.secsPerRep + 's each' : ''));
  if (P.shown !== st.id) { P.shown = st.id; mountLoop($('pmedia'), withYt(e)); }
  const repWork = P.phase === 'work' && e.mode === 'reps' && !paced(e);
  $('pdone').hidden = !repWork;
  $('pskip').hidden = repWork;
  tick();
}
function tick() {
  const st = cur(), e = st && ex(st.id);
  if (!e || $('player').hidden || !$('pfin').hidden) return;
  const now = P.paused ? P.pausedAt : Date.now();
  if (P.phase === 'work' && paced(e)) {
    const el = Math.max(0, now - P.startAt);
    const per = e.secsPerRep * 1000;
    const rep = Math.min(e.amount, Math.floor(el / per) + 1);
    const repLeft = Math.max(1, Math.ceil((per - (el % per)) / 1000));
    const left = Math.max(0, Math.ceil((P.endAt - now) / 1000));
    $('pbig').innerHTML = 'Rep ' + esc(rep) + ' <small>of ' + esc(e.amount) + '</small>';
    $('psub').textContent = (P.paused ? 'Paused \u00b7 ' : '') + repLeft + 's in this rep \u00b7 ' + fmtClock(left) + (left >= 60 ? '' : 's') + ' left';
    if (P.paused) return;
    if (rep !== P.lastRep && Date.now() < P.endAt) { P.lastRep = rep; say(String(rep)); }
    if (Date.now() >= P.endAt) advance(true);
    return;
  }
  if (P.phase === 'work' && e.mode === 'reps') {
    $('pbig').innerHTML = esc(e.amount) + ' <small>reps</small>';
    $('psub').textContent = (P.paused ? 'Paused · ' : '') + 'Tap Done when you finish · ' + fmtClock(Math.floor((now - P.startAt) / 1000)) + 's';
    return;
  }
  const left = Math.max(0, Math.ceil((P.endAt - now) / 1000));
  $('pbig').textContent = fmtClock(left);
  $('psub').textContent = P.paused ? 'Paused' : P.phase === 'work' ? 'Keep going' : P.phase === 'rest' ? 'Breathe. The next set starts by itself' : 'Starting soon';
  if (P.paused) return;
  if (left >= 1 && left <= 3 && P.lastBeep !== left) { P.lastBeep = left; beep(520, 0.12); }
  if (P.endAt && Date.now() >= P.endAt) advance(true);
}
function advance(completed) {
  const st = cur();
  if (P.phase === 'ready' || P.phase === 'rest') { setPhase('work', workSecs(st.id)); return; }
  if (completed) { stamp(st.id + '|' + st.j); buzz(30); }
  check(); saveProg(); renderCard();
  P.idx++;
  if (P.idx >= P.steps.length) { finish(); return; }
  const nx = cur();
  const rest = nx.id === st.id ? ex(st.id).rest : CFG.restBetween;
  if (rest > 0) setPhase('rest', rest); else setPhase('work', workSecs(nx.id));
}
function finish() {
  clearInterval(P.timer);
  unmount($('pmedia'));
  check(); saveProg(); renderCard();
  beep(660, 0.2); setTimeout(() => beep(990, 0.4), 220);
  $('pprog').style.width = '100%';
  $('pphase').textContent = 'Finished';
  $('player').dataset.phase = 'ready';
  $('pbody').hidden = true; $('pctl').hidden = true; $('pdone').hidden = true;
  $('pfinText').textContent = count() === total() ? 'Every set stamped. Great work.' : 'Workout finished. Skipped sets are left open on the card.';
  $('pfin').hidden = false;
  $('pclose').focus();
}
$('start').addEventListener('click', startWorkout);
$('pclose').addEventListener('click', stopWorkout);
$('pend').addEventListener('click', stopWorkout);
$('pdone').addEventListener('click', () => advance(true));
$('pskip').addEventListener('click', () => advance(P.phase !== 'work'));
$('pback').addEventListener('click', () => {
  const st = cur();
  if (P.phase === 'work' && Date.now() - P.startAt > 3000) { setPhase('work', workSecs(st.id)); return; }
  if (P.idx > 0) {
    P.idx--;
    const pv = cur();
    delete PROG.marks[pv.id + '|' + pv.j];
    check(); saveProg(); renderCard();
    setPhase('work', workSecs(pv.id));
  } else setPhase('ready', 5);
});
$('ppause').addEventListener('click', () => {
  if (!P.paused) { P.paused = true; P.pausedAt = Date.now(); $('ppause').textContent = 'Resume'; }
  else { const gap = Date.now() - P.pausedAt; P.startAt += gap; if (P.endAt) P.endAt += gap; P.paused = false; $('ppause').textContent = 'Pause'; }
  tick();
});
function updateSoundBtn() { $('psound').textContent = PROG.sound ? 'Sound on' : 'Sound off'; $('psound').setAttribute('aria-pressed', String(PROG.sound)); }
$('psound').addEventListener('click', () => { PROG.sound = !PROG.sound; saveProg(); updateSoundBtn(); });

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!$('demo').hidden) closeDemo();
  else if (!$('player').hidden) stopWorkout();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('player').hidden) keepAwake(); });

/* ---------------------------------------------------------------- start */
(async () => {
  renderCard();
  await Promise.all([loadConfig(), loadLibrary()]);
  if (DRAFT && !dirty()) { DRAFT = null; store.del(KEYS.draft); }
  draftBanner();
  route();
})();
})();
