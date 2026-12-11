'use strict';

/* ---------- helpers ---------- */
const KEY = 'fitlog.v1';
const $ = (s, r = document) => r.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const z = n => String(n).padStart(2, '0');
const localDate = d => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
const todayStr = () => localDate(new Date());
const shiftDate = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return localDate(d); };
const fmtDate = s => new Date(s + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const shortDate = s => new Date(s + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const r1 = n => Math.round(n * 10) / 10;
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];

/* ---------- exercise library ---------- */
const GROUPS = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Legs', 'Glutes', 'Core', 'Forearms'];
const EQUIP = ['Barbell', 'EZ bar', 'Dumbbell', 'Cable', 'Machine', 'Kettlebell', 'Band', 'Other'];
const EQUIP_FILTER = ['All', 'Bodyweight', ...EQUIP];
const MUSCLE_NAMES = {
  chest: 'Chest', shoulders: 'Shoulders', 'rear-delts': 'Rear delts', biceps: 'Biceps', triceps: 'Triceps',
  forearms: 'Forearms', abs: 'Abs', obliques: 'Obliques', traps: 'Traps', lats: 'Lats', 'lower-back': 'Lower back',
  'middle-back': 'Middle back', glutes: 'Glutes', quads: 'Quads', hamstrings: 'Hamstrings', calves: 'Calves',
  adductors: 'Inner thighs', abductors: 'Outer hips', neck: 'Neck',
};
const LEVELS = { beginner: 'Beginner', intermediate: 'Intermediate', expert: 'Advanced' };
const LIB = new Map(EXERCISES.map(e => [e.n.toLowerCase(), e]));
const info = name => LIB.get(String(name).toLowerCase());
const muscleList = keys => keys.map(k => MUSCLE_NAMES[k] || k).join(', ');
function defaultsFor(name) {
  const e = info(name);
  if (!e) return { sets: 3, reps: '8-12' };
  return { sets: e.c ? 4 : 3, reps: e.r || (e.c ? '6-10' : '10-15') };
}

/* ---------- state ---------- */
const DEFAULT = {
  settings: { cal: 2200, protein: 150, carbs: 220, fat: 70, unit: 'kg', equip: [...EQUIP], equipV: 2, rest: 90 },
  exercises: [], // custom exercise names (library names are always available)
  plans: [],
  workouts: [],
  active: null,
  foods: [],
  weights: [],
  favs: [], // favourite meals (see extras.js)
  shop: { budget: 0, items: [], history: [] }, // shopping list (₹): open items, monthly budget, purchases with prices paid
  profile: null, // diet profile: sex, age, height (cm), weight/target (user unit), activity, pace (kg/wk), meals, diet, avoid, cuisines, auto
};
function normalize(d) {
  const s = { ...structuredClone(DEFAULT), ...d, settings: { ...DEFAULT.settings, ...(d.settings || {}) } };
  // migrate v1 "routines" (list of names) to plans with sets/reps
  if (Array.isArray(d.routines)) {
    d.routines.forEach(r => s.plans.push({ id: r.id, name: r.name, items: r.exercises.map(ex => ({ ex, ...defaultsFor(ex) })) }));
    delete s.routines;
  }
  // equipment types added with the bigger library start switched on
  if (!d.settings || d.settings.equipV !== 2) {
    s.settings.equip = [...new Set([...s.settings.equip, 'EZ bar', 'Band', 'Other'])];
    s.settings.equipV = 2;
  }
  return s;
}
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d) return normalize(d); } catch (e) { /* fall through */ }
  return structuredClone(DEFAULT);
}
let S = load();
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

let tab = 'today';
let foodDate = todayStr();
let progEx = null;
let wv = { v: 'home' };          // workout sub-view: home | library | random | build | plan
let draft = null;                // plan being built/edited
const filt = { g: 'Chest', eq: 'All', q: '' }; // exercise list filters (guide + plan builder)
const rnd = { groups: [], count: 5, items: [] };

/* ---------- derived data ---------- */
const dayTotals = date => S.foods.filter(f => f.date === date)
  .reduce((t, f) => ({ cal: t.cal + f.cal, p: t.p + f.p, c: t.c + f.c, f: t.f + f.f }), { cal: 0, p: 0, c: 0, f: 0 });
const setCount = w => w.exercises.reduce((n, e) => n + e.sets.length, 0);
const volume = w => w.exercises.reduce((v, e) => v + e.sets.reduce((a, s) => a + num(s.weight) * num(s.reps), 0), 0);
const fmtSet = s => num(s.weight) ? `${s.weight}×${s.reps}` : `${s.reps} reps`;
const e1rm = s => { const w = num(s.weight), r = num(s.reps); return !w || !r ? 0 : r === 1 ? w : w * (1 + r / 30); };
const latestWeight = () => S.weights[S.weights.length - 1];
const allExerciseNames = () => [...new Set([...EXERCISES.map(e => e.n), ...S.exercises])].sort((a, b) => a.localeCompare(b));
const planGroups = items => [...new Set(items.map(it => info(it.ex)?.g).filter(Boolean))];

function lastExercise(name) {
  const n = name.toLowerCase();
  for (let k = S.workouts.length - 1; k >= 0; k--) {
    const e = S.workouts[k].exercises.find(x => x.name.toLowerCase() === n);
    if (e && e.sets.length) return e;
  }
  return null;
}
function newExercise(name, sets, reps) {
  const prev = lastExercise(name);
  const count = sets || (prev ? prev.sets.length : 3);
  const out = [];
  for (let j = 0; j < count; j++) {
    const ps = prev ? prev.sets[Math.min(j, prev.sets.length - 1)] : null;
    out.push({ weight: ps ? ps.weight : '', reps: ps ? ps.reps : '', done: false });
  }
  return { name, target: reps ? `${count} × ${reps}` : '', reps: reps || '', sets: out };
}
function addKnown(names) {
  names.forEach(n => { if (!info(n) && !S.exercises.some(x => x.toLowerCase() === n.toLowerCase())) S.exercises.push(n); });
}
function recentFoods() {
  const m = new Map();
  S.foods.forEach(f => m.set(f.name.toLowerCase(), f)); // later entries win
  return m;
}
function defaultMeal() {
  const h = new Date().getHours();
  return h < 11 ? 'Breakfast' : h < 16 ? 'Lunch' : h < 21 ? 'Dinner' : 'Snack';
}

/* ---------- random workout ---------- */
// random picks skip advanced moves so generated workouts stay safe and familiar
const equipOk = e => (e.eq === 'Bodyweight' || S.settings.equip.includes(e.eq)) && e.lvl !== 'expert';
function generate() {
  const used = new Set(), picked = [];
  let gi = 0;
  for (let guard = 0; picked.length < rnd.count && guard < 200; guard++) {
    const g = rnd.groups[gi++ % rnd.groups.length];
    const avail = EXERCISES.filter(e => e.g === g && equipOk(e) && !used.has(e.n));
    if (!avail.length) continue;
    const firstForGroup = !picked.some(it => info(it.ex).g === g);
    const compounds = avail.filter(e => e.c);
    const e = pick(firstForGroup && compounds.length ? compounds : avail);
    used.add(e.n);
    picked.push({ ex: e.n, ...defaultsFor(e.n) });
  }
  // big compound lifts first, then isolation work
  return picked.sort((a, b) => (info(b.ex).c ? 1 : 0) - (info(a.ex).c ? 1 : 0));
}

/* ---------- body map ---------- */
const BODY_FRONT = [
  ['circle cx="50" cy="15" r="10"'], ['rect x="45" y="24" width="10" height="8" rx="2"'],
  ['ellipse cx="31" cy="41" rx="7" ry="8"', ['shoulders']], ['ellipse cx="69" cy="41" rx="7" ry="8"', ['shoulders']],
  ['path d="M49 35 L38 37 Q33 44 37 52 Q44 56 49 53 Z"', ['chest']], ['path d="M51 35 L62 37 Q67 44 63 52 Q56 56 51 53 Z"', ['chest']],
  ['ellipse cx="28" cy="60" rx="5" ry="10"', ['biceps']], ['ellipse cx="72" cy="60" rx="5" ry="10"', ['biceps']],
  ['ellipse cx="25" cy="83" rx="4.5" ry="11"', ['forearms']], ['ellipse cx="75" cy="83" rx="4.5" ry="11"', ['forearms']],
  ['circle cx="23" cy="99" r="3.5"'], ['circle cx="77" cy="99" r="3.5"'],
  ['rect x="44" y="55" width="12" height="30" rx="4"', ['abs']],
  ['path d="M38 55 L42.5 56 L42.5 84 L39 82 Q35.5 70 38 55 Z"', ['obliques']], ['path d="M62 55 L57.5 56 L57.5 84 L61 82 Q64.5 70 62 55 Z"', ['obliques']],
  ['path d="M38 87 L62 87 L64 98 L50 104 L36 98 Z"'],
  ['ellipse cx="42" cy="120" rx="7" ry="19"', ['quads']], ['ellipse cx="58" cy="120" rx="7" ry="19"', ['quads']],
  ['ellipse cx="47.5" cy="110" rx="2.6" ry="9"', ['adductors']], ['ellipse cx="52.5" cy="110" rx="2.6" ry="9"', ['adductors']],
  ['ellipse cx="41" cy="159" rx="4.5" ry="14"', ['calves']], ['ellipse cx="59" cy="159" rx="4.5" ry="14"', ['calves']],
  ['ellipse cx="41" cy="178" rx="4" ry="3"'], ['ellipse cx="59" cy="178" rx="4" ry="3"'],
];
const BODY_BACK = [
  ['circle cx="50" cy="15" r="10"'], ['rect x="45" y="24" width="10" height="8" rx="2"'],
  ['ellipse cx="31" cy="41" rx="7" ry="8"', ['shoulders', 'rear-delts']], ['ellipse cx="69" cy="41" rx="7" ry="8"', ['shoulders', 'rear-delts']],
  ['path d="M38 45 L47 52 L47 74 L41 72 Q35 60 38 45 Z"', ['lats']], ['path d="M62 45 L53 52 L53 74 L59 72 Q65 60 62 45 Z"', ['lats']],
  ['path d="M47 56 L53 56 L55 86 L45 86 Z"', ['lower-back']],
  ['path d="M50 26 L39 36 L50 51 L61 36 Z"', ['traps', 'neck']],
  ['path d="M50 40 L44 47 L50 58 L56 47 Z"', ['middle-back']],
  ['ellipse cx="28" cy="60" rx="5" ry="10"', ['triceps']], ['ellipse cx="72" cy="60" rx="5" ry="10"', ['triceps']],
  ['ellipse cx="25" cy="83" rx="4.5" ry="11"', ['forearms']], ['ellipse cx="75" cy="83" rx="4.5" ry="11"', ['forearms']],
  ['circle cx="23" cy="99" r="3.5"'], ['circle cx="77" cy="99" r="3.5"'],
  ['ellipse cx="43.5" cy="95" rx="7" ry="9"', ['glutes', 'abductors']], ['ellipse cx="56.5" cy="95" rx="7" ry="9"', ['glutes', 'abductors']],
  ['ellipse cx="42" cy="123" rx="6.5" ry="16"', ['hamstrings']], ['ellipse cx="58" cy="123" rx="6.5" ry="16"', ['hamstrings']],
  ['ellipse cx="41" cy="157" rx="5.5" ry="13"', ['calves']], ['ellipse cx="59" cy="157" rx="5.5" ry="13"', ['calves']],
  ['ellipse cx="41" cy="178" rx="4" ry="3"'], ['ellipse cx="59" cy="178" rx="4" ry="3"'],
];
function bodyMap(primary = [], secondary = []) {
  const cls = keys => !keys ? 'mb' : keys.some(k => primary.includes(k)) ? 'mp' : keys.some(k => secondary.includes(k)) ? 'ms' : 'mb';
  const draw = shapes => shapes.map(([el, keys]) => `<${el} class="${cls(keys)}"/>`).join('');
  return `<svg class="body" viewBox="0 0 200 196" role="img" aria-label="Muscles worked">
    <g>${draw(BODY_FRONT)}</g><g transform="translate(100 0)">${draw(BODY_BACK)}</g>
    <text x="50" y="194" text-anchor="middle">Front</text><text x="150" y="194" text-anchor="middle">Back</text>
  </svg>`;
}
const legend = '<div class="legend"><span><i class="lg p"></i>Main target</span><span><i class="lg s"></i>Also works</span></div>';

// Two photos (start and finish position) alternate to animate the movement. Tap to pause.
const demo = e => e.img ? `
  <div class="demo" data-act="toggleDemo" role="img" aria-label="Animation of ${esc(e.n)}: start and finish positions">
    <img src="${IMG_BASE}${e.img}/0.jpg" alt="" loading="lazy">
    <img class="f2" src="${IMG_BASE}${e.img}/1.jpg" alt="" loading="lazy">
    <span class="demo-badge">Tap to pause</span>
  </div>` : '';
const thumb = e => e && e.img ? `<img class="thumb" src="${IMG_BASE}${e.img}/0.jpg" alt="" loading="lazy">` : '<span class="thumb"></span>';

function exGuide(e) {
  return `${demo(e)}
    <div class="guide-cols">
      ${bodyMap(e.p, e.s)}
      <div class="muscles">
        <div><i class="lg p"></i><b>Target:</b> ${muscleList(e.p)}</div>
        ${e.s.length ? `<div><i class="lg s"></i><b>Also works:</b> ${muscleList(e.s)}</div>` : ''}
        <div class="muted small">${e.eq}${e.c ? ' · Compound' : ''}${e.lvl ? ` · ${LEVELS[e.lvl]}` : ''}</div>
      </div>
    </div>
    <h4>How to do it</h4>
    <ol class="steps">${e.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
    ${e.tip ? `<p class="tip"><b>Tip:</b> ${esc(e.tip)}</p>` : ''}
    <a class="ytlink" href="https://www.youtube.com/results?search_query=${encodeURIComponent(`${e.n} exercise form`)}" target="_blank" rel="noopener">More videos on YouTube ↗</a>`;
}

/* searchable exercise list shared by the guide and the plan builder */
function exFiltered() {
  const q = filt.q.trim().toLowerCase();
  return EXERCISES.filter(e => (q ? (e.n + ' ' + muscleList(e.p)).toLowerCase().includes(q) : e.g === filt.g)
    && (filt.eq === 'All' || e.eq === filt.eq));
}
function exRows(mode) {
  const list = exFiltered(), shown = list.slice(0, 150);
  if (!list.length) return '<p class="muted">No exercises match. Try another muscle group or equipment.</p>';
  const head = `<p class="muted small">${list.length} exercise${list.length > 1 ? 's' : ''}${filt.q ? ' across all muscle groups' : ''}${list.length > shown.length ? ' · showing the first 150, search to narrow it down' : ''}</p>`;
  return head + shown.map(e => {
    if (mode === 'lib') return `<div class="item clickable" data-act="info" data-ex="${esc(e.n)}">${thumb(e)}
      <div class="grow"><b>${esc(e.n)}</b><div class="muted small">${exMeta(e.n)}</div></div><span class="chev">›</span></div>`;
    const added = draft.items.some(it => it.ex === e.n);
    return `<div class="item">${thumb(e)}
      <div class="grow">${infoBtn(e.n)}<div class="muted small">${exMeta(e.n)}</div></div>
      <button class="btn sm ${added ? '' : 'primary'}" data-act="pAdd" data-ex="${esc(e.n)}" ${added ? 'disabled' : ''}>${added ? 'Added' : '+ Add'}</button></div>`;
  }).join('');
}
const exFilters = () => `
  <input class="search" type="search" data-field="exq" value="${esc(filt.q)}" placeholder="Search ${EXERCISES.length} exercises…" aria-label="Search exercises" autocomplete="off">
  <div class="flabel">Muscle group</div>${chips(GROUPS, g => g === filt.g && !filt.q, 'filtGroup')}
  <div class="flabel">Equipment</div>${chips(EQUIP_FILTER, x => x === filt.eq, 'filtEq')}`;
const exMeta = name => { const e = info(name); return e ? `${muscleList(e.p)} · ${e.eq}` : 'Custom exercise'; };
const infoBtn = name => `<button class="link" data-act="info" data-ex="${esc(name)}">${esc(name)} <span class="ib">ⓘ</span></button>`;
const chips = (list, isOn, act) => `<div class="chips">${list.map(x =>
  `<button class="chip ${isOn(x) ? 'on' : ''}" data-act="${act}" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>`;

/* ---------- UI pieces ---------- */
/* Line icons (24×24, drawn with currentColor) */
const ICONS = {
  home: '<path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z"/>',
  dumbbell: '<path d="M3 9.5v5M6 7v10M18 7v10M21 9.5v5M6 12h12"/>',
  food: '<path d="M7 3v8M5 3v4.5a2 2 0 0 0 4 0V3M7 11v10M16.5 21V3c-2 1.2-3 3.8-3 7 0 1.7.9 3 3 3"/>',
  chart: '<path d="M4 20h16M7 16v-4M12 16V8M17 16v-7"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M5.6 18.4l1.6-1.6M16.8 7.2l1.6-1.6"/>',
  scale: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 10a3 3 0 0 1 6 0M12 10l1.5-1.5"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  flame: '<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.6-5.6 3.8-8.8 2.3 1.6 3 3.7 3 5.6 1-.7 1.6-1.9 1.8-3.1 1.9 1.6 3.4 3.9 3.4 6.5 0 3.5-2.6 6-5.5 6z"/>',
};
const icon = (n, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[n]}</svg>`;

function bar(label, val, target, unit = '', cls = 'cal') {
  const pct = target ? Math.min(100, (val / target) * 100) : 0;
  return `<div class="bar ${cls}"><div class="bar-top"><span>${label}</span><span>${Math.round(val)}${unit} / ${target}${unit}</span></div>
    <div class="track"><div class="fill ${target && val > target ? 'over' : ''}" style="width:${pct}%"></div></div></div>`;
}
const macroBars = (t, s) => bar('Calories', t.cal, s.cal) + bar('Protein', t.p, s.protein, 'g', 'pro') + bar('Carbs', t.c, s.carbs, 'g', 'carb') + bar('Fat', t.f, s.fat, 'g', 'fat');

function lineChart(pts) {
  if (pts.length < 2) return `<p class="muted small">Log at least two entries to see a chart.</p>`;
  const W = 340, H = 170, L = 40, R = 12, T = 12, B = 24;
  const ts = pts.map(p => Date.parse(p.x + 'T12:00:00'));
  const t0 = Math.min(...ts), t1 = Math.max(...ts);
  const ys = pts.map(p => p.y);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  const X = (t, i) => t1 === t0 ? L + i * (W - L - R) / (pts.length - 1) : L + (t - t0) * (W - L - R) / (t1 - t0);
  const Y = v => T + (hi - v) * (H - T - B) / (hi - lo);
  const xy = pts.map((p, i) => [X(ts[i], i), Y(p.y)]);
  const d = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const ticks = [lo + pad, (lo + hi) / 2, hi - pad];
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">
    ${ticks.map(v => `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${r1(v)}</text>`).join('')}
    <path class="area" d="${d} L${xy[xy.length - 1][0].toFixed(1)} ${H - B} L${xy[0][0].toFixed(1)} ${H - B} Z"/>
    <path class="line" d="${d}"/>
    ${pts.length <= 40 ? xy.map(([x, y]) => `<circle class="dot" cx="${x}" cy="${y}" r="3"/>`).join('') : ''}
    <text x="${L}" y="${H - 6}">${shortDate(pts[0].x)}</text>
    <text x="${W - R}" y="${H - 6}" text-anchor="end">${shortDate(pts[pts.length - 1].x)}</text>
  </svg>`;
}
function barChart(days, target) {
  const W = 340, H = 170, L = 40, R = 12, T = 12, B = 24;
  const hi = Math.max(target * 1.15, ...days.map(d => d.y)) || 1;
  const bw = (W - L - R) / days.length;
  const Y = v => T + (hi - v) * (H - T - B) / hi;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">
    <line class="grid" x1="${L}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}"/>
    ${days.map((d, i) => d.y ? `<rect class="${d.y > target ? 'barover' : 'barfill'}" x="${L + i * bw + bw * 0.15}" y="${Y(d.y)}" width="${bw * 0.7}" height="${Y(0) - Y(d.y)}" rx="2"/>` : '').join('')}
    <line class="target" x1="${L}" x2="${W - R}" y1="${Y(target)}" y2="${Y(target)}"/>
    <text x="${L - 6}" y="${Y(target) + 4}" text-anchor="end">${target}</text>
    <text x="${L}" y="${H - 6}">${shortDate(days[0].x)}</text>
    <text x="${W - R}" y="${H - 6}" text-anchor="end">${shortDate(days[days.length - 1].x)}</text>
  </svg>`;
}

/* ---------- workout sub-views ---------- */
const WVIEWS = {
  home() {
    const u = S.settings.unit;
    return `
    <button class="btn primary block big-start" data-act="startSheet">${icon('play', 'fillico')}Start workout</button>
    <div class="tiles">
      <button class="tile" data-act="wgo" data-v="random"><span class="ti">🎲</span>Random workout</button>
      <button class="tile" data-act="newPlan"><span class="ti">＋</span>Build a plan</button>
      <button class="tile" data-act="wgo" data-v="library"><span class="ti">📖</span>Exercise guide</button>
    </div>
    <section class="card">
      <h2>My plans</h2>
      ${S.plans.map(p => `
        <div class="item clickable" data-act="openPlan" data-id="${p.id}">
          <div><b>${esc(p.name)}</b><div class="muted small">${p.items.length} exercises · ${planGroups(p.items).join(', ') || 'Custom'}</div></div>
          <button class="btn sm primary" data-act="startPlan" data-id="${p.id}">Start</button>
        </div>`).join('')}
      ${!S.plans.length ? '<p class="muted">No plans yet. Build one, or generate a random workout and save it.</p>' : ''}
    </section>
    <section class="card">
      <h2>History</h2>
      ${S.workouts.length ? [...S.workouts].reverse().slice(0, 60).map(w => `
        <details class="hist">
          <summary><span>${fmtDate(w.date)}</span><b>${esc(w.name)}</b><span class="muted small">${setCount(w)} sets · ${Math.round(volume(w)).toLocaleString()} ${u}</span></summary>
          ${w.exercises.map(e => `<div class="small"><b>${esc(e.name)}</b>: ${e.sets.map(fmtSet).join(', ')}</div>`).join('')}
          <button class="btn sm danger" data-act="delWorkout" data-id="${w.id}">Delete</button>
        </details>`).join('') : '<p class="muted">Finished workouts show up here.</p>'}
    </section>`;
  },

  library() {
    return `
    <section class="card">${exFilters()}</section>
    <section class="card" id="exList">${exRows('lib')}</section>`;
  },

  random() {
    const eq = S.settings.equip;
    return `
    <section class="card">
      <h3>Muscle groups</h3>
      ${chips(GROUPS, g => rnd.groups.includes(g), 'rndGroup')}
      <h3>Number of exercises</h3>
      <div class="stepper">
        <button class="btn sm" data-act="rndCount" data-n="-1" aria-label="Fewer">−</button>
        <b>${rnd.count}</b>
        <button class="btn sm" data-act="rndCount" data-n="1" aria-label="More">+</button>
      </div>
      <h3>Equipment I have</h3>
      ${chips(EQUIP, x => eq.includes(x), 'equip')}
      <p class="muted small">Bodyweight exercises are always included.</p>
      <button class="btn primary block" data-act="generate">🎲 ${rnd.items.length ? 'Shuffle again' : 'Generate workout'}</button>
    </section>
    ${rnd.items.length ? `
    <section class="card">
      <div class="head"><h2>Your workout</h2><span class="muted small">${planGroups(rnd.items).join(', ')}</span></div>
      ${rnd.items.map((it, i) => `
        <div class="item">
          <div class="grow">${i + 1}. ${infoBtn(it.ex)}<div class="muted small">${it.sets} × ${esc(it.reps)} · ${exMeta(it.ex)}</div></div>
          <button class="icon" data-act="rndSwap" data-i="${i}" aria-label="Swap for another exercise" title="Swap">⟳</button>
          <button class="icon" data-act="rndRemove" data-i="${i}" aria-label="Remove">✕</button>
        </div>`).join('')}
    </section>
    <div class="row">
      <button class="btn primary grow" data-act="rndStart">Start workout</button>
      <button class="btn" data-act="rndView">View guide</button>
      <button class="btn" data-act="rndSave">Save as plan</button>
    </div>` : ''}`;
  },

  build() {
    const d = draft;
    return `
    <section class="card">
      <input data-field="pname" value="${esc(d.name)}" placeholder="Plan name (e.g. Upper body A)" aria-label="Plan name">
    </section>
    <section class="card">
      <div class="head"><h2>Exercises</h2><span class="muted small">${d.items.length}</span></div>
      ${d.items.length ? d.items.map((it, i) => `
        <div class="pitem">
          <div class="grow">${infoBtn(it.ex)}<div class="muted small">${exMeta(it.ex)}</div></div>
          <div class="pctl">
            <label>Sets<input type="number" inputmode="numeric" min="1" data-field="psets" data-i="${i}" value="${it.sets}"></label>
            <label>Reps<input data-field="preps" data-i="${i}" value="${esc(it.reps)}"></label>
            <label>Rest${restSelect('prest', it.rest, i)}</label>
            <button class="icon" data-act="pMove" data-i="${i}" data-n="-1" aria-label="Move up" ${i ? '' : 'disabled'}>↑</button>
            <button class="icon" data-act="pMove" data-i="${i}" data-n="1" aria-label="Move down" ${i < d.items.length - 1 ? '' : 'disabled'}>↓</button>
            <button class="icon" data-act="pRemove" data-i="${i}" aria-label="Remove">✕</button>
          </div>
        </div>`).join('') : '<p class="muted">Pick a muscle group below and add exercises.</p>'}
    </section>
    <section class="card">
      <h2>Add exercises</h2>
      ${exFilters()}
      <div id="exList">${exRows('pick')}</div>
      <form data-form="pCustom" class="row" style="margin-top:8px">
        <input name="ex" placeholder="Or add your own exercise" autocomplete="off" required>
        <button class="btn">Add</button>
      </form>
    </section>
    <div class="row"><button class="btn primary grow" data-act="saveStart">Save & start</button><button class="btn" data-act="savePlan">Save</button><button class="btn" data-act="back">Cancel</button></div>`;
  },

  plan() {
    const p = wv.id === 'random' ? { id: 'random', name: 'Random workout', items: rnd.items } : S.plans.find(x => x.id === wv.id);
    if (!p) { wv = { v: 'home' }; return WVIEWS.home(); }
    const prim = new Set(), sec = new Set();
    p.items.forEach(it => { const e = info(it.ex); if (e) { e.p.forEach(m => prim.add(m)); e.s.forEach(m => sec.add(m)); } });
    const isRandom = p.id === 'random';
    return `
    <section class="card">
      <div class="muted small">${p.items.length} exercises · ${planGroups(p.items).join(', ') || 'Custom'}</div>
      ${bodyMap([...prim], [...sec].filter(m => !prim.has(m)))}
      ${legend}
      <div class="row">
        <button class="btn primary grow" data-act="${isRandom ? 'rndStart' : 'startPlan'}" data-id="${p.id}">Start workout</button>
        ${isRandom ? '<button class="btn" data-act="rndSave">Save as plan</button>'
          : `<button class="btn" data-act="editPlan" data-id="${p.id}">Edit</button><button class="btn danger" data-act="delPlan" data-id="${p.id}">Delete</button>`}
      </div>
    </section>
    ${p.items.map((it, i) => {
      const e = info(it.ex);
      return `<section class="card">
        <div class="head"><h3>${i + 1}. ${esc(it.ex)}</h3><span class="tag">${it.sets} × ${esc(it.reps)}${it.rest == null ? '' : ` · rest ${restName(it.rest)}`}</span></div>
        ${e ? exGuide(e) : '<p class="muted small">Custom exercise, so there\'s no guide for it.</p>'}
      </section>`;
    }).join('')}`;
  },
};
const WTITLES = { library: 'Exercise guide', random: 'Random workout', build: () => draft && draft.id ? 'Edit plan' : 'New plan',
  plan: () => wv.id === 'random' ? 'Random workout' : (S.plans.find(x => x.id === wv.id)?.name || 'Plan') };

/* ---------- main views ---------- */
const TITLES = { today: 'Today', workout: 'Workout', food: 'Food', progress: 'Progress', settings: 'Settings' };

const VIEWS = {
  today() {
    const d = todayStr(), t = dayTotals(d), s = S.settings, left = s.cal - t.cal, over = left < 0;
    const done = S.workouts.filter(w => w.date === d), lw = latestWeight();
    // calorie ring
    const R = 54, C = 2 * Math.PI * R, frac = s.cal ? Math.min(1, t.cal / s.cal) : 0;
    const ring = `<svg class="ring" viewBox="0 0 140 140" role="img" aria-label="${Math.round(t.cal)} of ${s.cal} kcal eaten">
      <circle class="ring-bg" cx="70" cy="70" r="${R}"/>
      <circle class="ring-fg ${over ? 'over' : ''}" cx="70" cy="70" r="${R}" stroke-dasharray="${(C * frac).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 70 70)"/>
      <text x="70" y="70" class="ring-num">${Math.abs(Math.round(left)).toLocaleString()}</text>
      <text x="70" y="91" class="ring-sub">${over ? 'kcal over' : 'kcal left'}</text></svg>`;
    const macro = (label, v, goal, cls) => {
      const rest = Math.round(goal - v);
      return `<div class="mac ${cls}"><div class="mac-top"><span>${label}</span><b>${Math.abs(rest)}g <small>${rest >= 0 ? 'left' : 'over'}</small></b></div>
        <div class="track"><div class="fill" style="width:${goal ? Math.min(100, v / goal * 100) : 0}%"></div></div>
        <div class="mac-sub">${Math.round(v)} / ${goal}g</div></div>`;
    };
    // this week, Monday first
    const wd = (new Date(d + 'T12:00:00').getDay() + 6) % 7, mon = shiftDate(d, -wd);
    const days = Array.from({ length: 7 }, (_, i) => shiftDate(mon, i));
    const trained = new Set(S.workouts.map(w => w.date));
    const weekCount = days.filter(x => trained.has(x)).length;
    const next = S.plans.length ? S.plans[(S.workouts.length) % S.plans.length] : null;
    // weight sparkline
    const ws = S.weights.slice(-10), wv = ws.map(w => w.value);
    let spark = '';
    if (ws.length > 1) {
      const lo = Math.min(...wv), hi = Math.max(...wv), span = hi - lo || 1;
      const pts = ws.map((w, i) => `${(i * 100 / (ws.length - 1)).toFixed(1)},${(4 + (hi - w.value) * 32 / span).toFixed(1)}`).join(' ');
      spark = `<svg class="spark" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}"/></svg>`;
    }
    const wchg = ws.length > 1 ? r1(ws[ws.length - 1].value - ws[0].value) : null;
    return `
    <section class="card hero">
      <div class="hero-top">${ring}
        <div class="macs">${macro('Protein', t.p, s.protein, 'pro')}${macro('Carbs', t.c, s.carbs, 'carb')}${macro('Fat', t.f, s.fat, 'fat')}</div>
      </div>
      <div class="hero-foot"><span>Eaten <b>${Math.round(t.cal).toLocaleString()}</b></span><span>Goal <b>${s.cal.toLocaleString()}</b></span>
        <button class="btn sm" data-act="go" data-tab="food">${icon('plus')}Log food</button></div>
    </section>

    <section class="card">
      <div class="head"><h2>Training</h2><span class="muted small">${weekCount} this week</span></div>
      <div class="week">${days.map((x, i) => `<div class="wday ${trained.has(x) ? 'on' : ''} ${x === d ? 'today' : ''}"><span>${'MTWTFSS'[i]}</span><i>${trained.has(x) ? '✓' : ''}</i></div>`).join('')}</div>
      ${S.active ? `<div class="cta"><div><div class="muted small">In progress</div><b>${esc(S.active.name)}</b></div><button class="btn primary" data-act="go" data-tab="workout">Continue</button></div>`
        : done.length ? `<div class="cta"><div><div class="muted small">Done today</div><b>${done.map(w => esc(w.name)).join(', ')}</b> <span class="muted small">· ${done.reduce((n, w) => n + setCount(w), 0)} sets</span></div><button class="btn" data-act="go" data-tab="workout">View</button></div>`
        : `<div class="cta"><div><div class="muted small">${next ? 'Up next' : 'Nothing logged today'}</div><b>${next ? esc(next.name) : 'Ready when you are'}</b></div>
            <button class="btn primary" data-act="${next ? 'startPlan' : 'startSheet'}" ${next ? `data-id="${next.id}"` : ''}>${icon('play', 'fillico')}Start</button></div>
          ${next ? '<button class="link small" data-act="startSheet">Choose a different workout ›</button>' : ''}`}
    </section>

    <section class="card">
      <div class="head"><h2>Body weight</h2><button class="link small" data-act="weightHistory">History ›</button></div>
      ${lw ? `<div class="wrow"><div><span class="wnum">${r1(lw.value)}</span> <span class="muted">${s.unit}</span>
          ${wchg !== null ? `<div class="small ${!wchg || !S.profile ? 'muted' : (wchg < 0) === (S.profile.target < lw.value) ? 'down' : 'upn'}">${wchg > 0 ? '+' : ''}${wchg} ${s.unit} since ${shortDate(ws[0].date)}</div>` : `<div class="muted small">${fmtDate(lw.date)}</div>`}</div>${spark}</div>` : ''}
      <form data-form="weight" class="row">
        <input name="w" type="number" step="0.1" inputmode="decimal" placeholder="Today's weight (${s.unit})" required aria-label="Today's weight">
        <button class="btn primary">Save</button>
      </form>
    </section>`;
  },

  workout() {
    if (S.active) return activeView();
    return WVIEWS[wv.v]();
  },

  food() {
    if (fv === 'profile') return profileView();
    if (fv === 'shop') return shopView();
    const d = foodDate, t = dayTotals(d), s = S.settings, isToday = d === todayStr();
    const plan = calcTargets(), mt = plan ? Object.fromEntries(mealTargets(plan).map(m => [m.m, m])) : {};
    const entries = S.foods.filter(f => f.date === d);
    const recent = [...recentFoods().values()];
    const dm = defaultMeal();
    return `
    <div class="datenav">
      <button class="icon" data-act="foodDay" data-n="-1" aria-label="Previous day">‹</button>
      <b>${isToday ? 'Today' : fmtDate(d)}</b>
      <button class="icon" data-act="foodDay" data-n="1" aria-label="Next day" ${isToday ? 'disabled' : ''}>›</button>
    </div>
    ${plan ? `<button class="card plancard" data-act="openProfile">
        <span><b>${goalLine(plan)}</b><span class="muted small">${S.profile.auto === false ? 'Custom targets · ' : ''}${S.profile.diet}${S.profile.avoid ? ` · avoiding ${esc(S.profile.avoid)}` : ''}</span></span><span class="chev">›</span>
      </button>`
      : `<section class="card"><h2>Set your diet goals</h2>
        <p class="muted small">Add your height, weight and target weight to get personal calorie, protein, carb and fat targets, split across your meals.</p>
        <button class="btn primary" data-act="openProfile">Set up diet profile</button></section>`}
    <section class="card">${macroBars(t, s)}</section>
    ${isToday ? aiFoodCard() : ''}
    ${favCard()}
    <form data-form="food" class="card grid">
      <input class="s6" name="fname" list="foodlist" placeholder="Food (e.g. Chicken breast 200g)" autocomplete="off" required>
      <select class="s3" name="meal">${MEALS.map(m => `<option ${m === dm ? 'selected' : ''}>${m}</option>`).join('')}</select>
      <input class="s3" name="cal" type="number" step="any" inputmode="decimal" placeholder="kcal" required>
      <input class="s2" name="p" type="number" step="any" inputmode="decimal" placeholder="Protein g">
      <input class="s2" name="c" type="number" step="any" inputmode="decimal" placeholder="Carbs g">
      <input class="s2" name="fat" type="number" step="any" inputmode="decimal" placeholder="Fat g">
      <button class="btn primary s6">Add food</button>
    </form>
    <datalist id="foodlist">${recent.map(f => `<option value="${esc(f.name)}">${Math.round(f.cal)} kcal</option>`).join('')}</datalist>
    ${MEALS.map(m => {
      const list = entries.filter(e => e.meal === m);
      if (!list.length) return '';
      return `<section class="card">
        <div class="head"><h3>${m}</h3><span class="muted small">${Math.round(list.reduce((a, e) => a + e.cal, 0))}${mt[m] ? ` / ${mt[m].cal}` : ''} kcal · ${Math.round(list.reduce((a, e) => a + e.p, 0))}${mt[m] ? ` / ${mt[m].p}` : ''} g protein</span></div>
        ${list.map(e => `<div class="item"><div>${esc(e.name)}<div class="muted small">${Math.round(e.cal)} kcal · P ${r1(e.p)} · C ${r1(e.c)} · F ${r1(e.f)}</div></div>
          <span class="nowrap">${favStar(e.name, 'favFood', `data-id="${e.id}"`)}<button class="icon" data-act="delFood" data-id="${e.id}" aria-label="Delete">✕</button></span></div>`).join('')}
        ${list.length > 1 ? `<button class="btn sm" data-act="favGroup" data-m="${m}">☆ Save this meal as a favourite</button>` : ''}
      </section>`;
    }).join('')}
    ${!entries.length ? `<p class="muted center">Nothing logged ${isToday ? 'today' : 'this day'}.</p>
      ${S.foods.some(f => f.date === shiftDate(d, -1)) ? '<button class="btn block" data-act="copyPrev">Copy previous day</button>' : ''}` : ''}`;
  },

  progress() {
    const u = S.settings.unit, today = todayStr();
    const exNames = [...new Set(S.workouts.flatMap(w => w.exercises.map(e => e.name)))].sort((a, b) => a.localeCompare(b));
    if (!progEx || !exNames.includes(progEx)) progEx = exNames[0] || null;

    let exPts = [], metric = '', best = 0;
    if (progEx) {
      const sessions = S.workouts.map(w => ({ date: w.date, e: w.exercises.find(x => x.name === progEx) })).filter(x => x.e);
      const weighted = sessions.some(x => x.e.sets.some(s => num(s.weight) > 0));
      const score = s => weighted ? e1rm(s) : num(s.reps);
      exPts = sessions.map(x => ({ x: x.date, y: r1(Math.max(0, ...x.e.sets.map(score))) })).filter(p => p.y);
      best = exPts.length ? Math.max(...exPts.map(p => p.y)) : 0;
      metric = weighted ? `Estimated 1-rep max (${u})` : 'Most reps in a set';
    }

    const w30 = S.weights.filter(w => w.date >= shiftDate(today, -30));
    const delta = w30.length > 1 ? r1(w30[w30.length - 1].value - w30[0].value) : null;
    const days = Array.from({ length: 14 }, (_, i) => { const d = shiftDate(today, i - 13); return { x: d, y: dayTotals(d).cal }; });
    const logged = days.filter(d => d.y);
    const avg = logged.length ? Math.round(logged.reduce((a, d) => a + d.y, 0) / logged.length) : 0;
    const wk = S.workouts.filter(w => w.date > shiftDate(today, -7)).length;
    const mo = S.workouts.filter(w => w.date > shiftDate(today, -30)).length;

    return `
    <section class="card">
      <div class="head"><h2>Body weight</h2>${delta !== null ? `<span class="muted small">${delta > 0 ? '+' : ''}${delta} ${u} in 30 days</span>` : ''}</div>
      ${lineChart(S.weights.slice(-120).map(w => ({ x: w.date, y: w.value })))}
    </section>
    <section class="card">
      <h2>Strength</h2>
      ${progEx ? `<select id="progEx">${exNames.map(n => `<option value="${esc(n)}" ${n === progEx ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
        <p class="muted small">${metric} · Best: <b>${best}</b></p>${lineChart(exPts)}`
        : '<p class="muted">Finish a workout to see strength trends.</p>'}
    </section>
    <section class="card">
      <div class="head"><h2>Calories · 14 days</h2>${avg ? `<span class="muted small">avg ${avg} on logged days</span>` : ''}</div>
      ${barChart(days, S.settings.cal)}
    </section>
    <section class="card">
      <h2>Consistency</h2>
      <p><b>${wk}</b> workouts in the last 7 days · <b>${mo}</b> in 30 days</p>
    </section>`;
  },

  settings() {
    const s = S.settings;
    const f = (k, label) => `<label class="field s3">${label}<input name="${k}" type="number" inputmode="numeric" value="${s[k]}" required></label>`;
    return `
    <form data-form="settings" class="card grid">
      <h2 class="s6">Daily targets</h2>
      <p class="muted small s6">${S.profile ? (S.profile.auto === false ? 'You\'ve set these by hand. ' : 'Calculated from your diet profile. Changing them here switches to custom targets. ')
        : ''}<button type="button" class="link small" data-act="openProfileFromSettings">${S.profile ? 'Open diet profile' : 'Calculate them from your height and weight'} ›</button></p>
      ${f('cal', 'Calories (kcal)')}${f('protein', 'Protein (g)')}${f('carbs', 'Carbs (g)')}${f('fat', 'Fat (g)')}
      <label class="field s6">Weight unit<select name="unit">${['kg', 'lb'].map(x => `<option ${x === s.unit ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <button class="btn primary s6">Save targets</button>
    </form>
    ${aiSettingsCard()}
    <section class="card">
      <h2>Your data</h2>
      <p class="muted small">Everything is stored only on this device. Export a backup now and then, and use it to move your data to another device.</p>
      <div class="row">
        <button class="btn" data-act="exportData">Export backup</button>
        <label class="btn">Import backup<input id="importFile" type="file" accept="application/json,.json" hidden></label>
        <button class="btn danger" data-act="eraseAll">Erase all</button>
      </div>
    </section>
    <section class="card">
      <h2>Install on your phone</h2>
      <p class="muted small">iPhone (Safari): Share → Add to Home Screen. Android (Chrome): ⋮ menu → Install app. It then opens full-screen and works offline.</p>
    </section>`;
  },
};

function activeView() {
  const a = S.active, u = S.settings.unit;
  return `
  <section class="card">
    <input class="title-input" data-field="wname" value="${esc(a.name)}" aria-label="Workout name">
    <div class="muted small">Started ${new Date(a.started).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</div>
    <label class="restline"><span>Rest timer<span class="muted small"> starts when you tick a set</span></span>${restSelect('restDefault', S.settings.rest)}</label>
  </section>
  ${a.exercises.map((e, i) => {
    const last = lastExercise(e.name);
    return `<section class="card">
      <div class="head"><h3>${info(e.name) ? infoBtn(e.name) : esc(e.name)}</h3><button class="icon" data-act="rmEx" data-i="${i}" aria-label="Remove exercise">✕</button></div>
      ${e.target ? `<div class="muted small">Target: ${esc(e.target)}</div>` : ''}
      ${last ? `<div class="muted small">Last time: ${last.sets.map(fmtSet).join(', ')}</div>` : ''}
      <div class="set hdr"><span>Set</span><span class="center">${u}</span><span class="center">Reps</span><span></span></div>
      ${e.sets.map((st, j) => `
      <div class="set ${st.done ? 'done' : ''}">
        <span>${j + 1}</span>
        <input type="number" step="any" inputmode="decimal" data-field="w" data-i="${i}" data-j="${j}" value="${st.weight ?? ''}" aria-label="Weight">
        <input type="number" inputmode="numeric" data-field="r" data-i="${i}" data-j="${j}" value="${st.reps ?? ''}" placeholder="${esc(e.reps || '')}" aria-label="Reps">
        <button class="check" data-act="toggleSet" data-i="${i}" data-j="${j}" aria-label="Mark set done">✓</button>
      </div>`).join('')}
      <div class="row"><button class="btn sm" data-act="addSet" data-i="${i}">+ Set</button>${e.sets.length ? `<button class="btn sm" data-act="rmSet" data-i="${i}">− Set</button>` : ''}${restSelect('exRest', e.rest, i)}</div>
    </section>`;
  }).join('')}
  <form data-form="addEx" class="card row">
    <input name="ex" list="exlist" placeholder="Add exercise…" autocomplete="off" required>
    <button class="btn primary">Add</button>
  </form>
  <datalist id="exlist">${allExerciseNames().map(x => `<option value="${esc(x)}">`).join('')}</datalist>
  <div class="row"><button class="btn primary grow" data-act="finish">Finish workout</button><button class="btn danger" data-act="discard">Discard</button></div>`;
}

/* ---------- diet profile & targets ---------- */
const ACTIVITY = [
  { k: 'sedentary', f: 1.2, label: 'Sedentary', hint: 'desk job, little exercise' },
  { k: 'light', f: 1.375, label: 'Lightly active', hint: 'exercise 1–3 days a week' },
  { k: 'moderate', f: 1.55, label: 'Moderately active', hint: 'exercise 3–5 days a week' },
  { k: 'very', f: 1.725, label: 'Very active', hint: 'hard exercise 6–7 days a week' },
  { k: 'extra', f: 1.9, label: 'Extremely active', hint: 'physical job plus training' },
];
const PACES = [[0.25, 'gentle'], [0.5, 'steady, recommended'], [0.75, 'faster'], [1, 'aggressive']]; // kg per week
const DIETS = ['Anything', 'Vegetarian', 'Vegan', 'Pescatarian', 'Eggetarian'];
const MEAL_SPLIT = { 3: { Breakfast: 0.3, Lunch: 0.35, Dinner: 0.35 }, 4: { Breakfast: 0.25, Lunch: 0.35, Dinner: 0.3, Snack: 0.1 } };
const toKg = (v, u = S.settings.unit) => u === 'lb' ? v * 0.453592 : v;
const fromKg = (v, u = S.settings.unit) => u === 'lb' ? v / 0.453592 : v;
/* Switch units: convert every stored weight, not just the label.
   Two decimals are kept, and values that land next to a round number (0.1 for body weight,
   0.25 for lifts) snap to it, so switching there and back returns the original numbers. */
function convertUnits(to) {
  const from = S.settings.unit; if (to === from) return;
  const tol = (to === 'lb' ? 0.012 : toKg(0.012, 'lb')) + 1e-9; // the same real weight in both directions
  const conv = (v, grid) => {
    if (v === '' || v == null || !num(v)) return v;
    const x = fromKg(toKg(num(v), from), to), g = Math.round(x / grid) * grid;
    return Math.round((Math.abs(x - g) <= tol ? g : x) * 100) / 100;
  };
  S.weights.forEach(w => { w.value = conv(w.value, 0.1); });
  [...S.workouts, ...(S.active ? [S.active] : [])].forEach(w => w.exercises.forEach(e => e.sets.forEach(s => { s.weight = conv(s.weight, 0.25); })));
  if (S.profile) { S.profile.weight = conv(S.profile.weight, 0.1); S.profile.target = conv(S.profile.target, 0.1); }
  S.settings.unit = to;
}
let fv = 'log'; // food sub-view: log | profile

// Mifflin-St Jeor BMR × activity, then a deficit/surplus from the weekly pace (7700 kcal ≈ 1 kg).
function calcTargets(p = S.profile) {
  if (!p) return null;
  const lw = latestWeight();
  const nowU = lw ? lw.value : p.weight;
  const w = toKg(nowU), tgt = toKg(p.target), h = p.height, male = p.sex === 'male';
  const bmr = 10 * w + 6.25 * h - 5 * p.age + (male ? 5 : -161);
  const act = ACTIVITY.find(x => x.k === p.activity) || ACTIVITY[2];
  const tdee = bmr * act.f;
  const diff = tgt - w;
  const goal = Math.abs(diff) < 1 ? 'maintain' : diff < 0 ? 'lose' : 'gain';
  const notes = [];
  let pace = goal === 'maintain' ? 0 : p.pace;
  if (goal === 'lose' && pace > w * 0.01) { pace = w * 0.01; notes.push('Weekly loss is capped at 1% of your body weight.'); }
  if (goal === 'gain' && pace > 0.5) { pace = 0.5; notes.push('Weight gain is capped at 0.5 kg a week to keep it mostly muscle.'); }
  let cal = tdee + (goal === 'lose' ? -1 : goal === 'gain' ? 1 : 0) * pace * 7700 / 7;
  const floor = Math.max(male ? 1500 : 1200, bmr);
  if (goal === 'lose' && cal < floor) { cal = floor; notes.push('Calories are held at a safe minimum, so you\'ll lose a bit slower than the pace you picked.'); }
  cal = Math.round(cal / 10) * 10;
  // protein: 1.8 g per kg (goal weight when losing, so it isn't inflated by extra body fat)
  const protein = Math.round(1.8 * (goal === 'lose' ? tgt : w) / 5) * 5;
  const fat = Math.round(Math.max(cal * 0.27 / 9, 0.6 * w));
  const carbs = Math.max(0, Math.round((cal - protein * 4 - fat * 9) / 4));
  const weekly = (cal - tdee) * 7 / 7700; // kg/week at this intake
  const weeks = goal === 'maintain' || !weekly ? 0 : Math.ceil(Math.abs(diff / weekly));
  const bmi = w / (h / 100) ** 2, tbmi = tgt / (h / 100) ** 2;
  if (tbmi < 18.5) notes.push(`Your target weight is a BMI of ${r1(tbmi)}, below the healthy range (18.5–25). Consider checking it with a doctor.`);
  return { bmr: Math.round(bmr), tdee: Math.round(tdee), cal, protein, fat, carbs, goal, weekly, weeks, notes,
    fiber: Math.round(cal / 1000 * 14), water: r1(w * 0.035), bmi: r1(bmi), tbmi: r1(tbmi), nowU, act };
}
function syncTargets() {
  if (!S.profile || S.profile.auto === false) return;
  const t = calcTargets();
  Object.assign(S.settings, { cal: t.cal, protein: t.protein, carbs: t.carbs, fat: t.fat });
}
const fmtW = kg => `${r1(fromKg(kg))} ${S.settings.unit}`;
function goalLine(t, p = S.profile) {
  if (t.goal === 'maintain') return `Maintain around ${r1(p.target)} ${S.settings.unit}`;
  const verb = t.goal === 'lose' ? 'Lose' : 'Gain';
  return `${verb} ${fmtW(Math.abs(t.weekly))}/week → ${r1(p.target)} ${S.settings.unit}`;
}
function mealTargets(t, p = S.profile) {
  const split = MEAL_SPLIT[p.meals] || MEAL_SPLIT[3];
  return Object.entries(split).map(([m, f]) => ({ m, cal: Math.round(t.cal * f / 10) * 10, p: Math.round(t.protein * f), c: Math.round(t.carbs * f), f: Math.round(t.fat * f) }));
}

function profileView() {
  const p = S.profile || {}, u = S.settings.unit, lw = latestWeight();
  const cm = p.height || '', totalIn = cm ? Math.round(cm / 2.54) : 0;
  const ft = cm ? Math.floor(totalIn / 12) : '', inch = cm ? totalIn % 12 : '';
  const sel = (name, opts, cur) => `<select name="${name}">${opts.map(([v, l]) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const paceOpts = PACES.map(([kg, l]) => [kg, `${r1(fromKg(kg))} ${u} a week (${l})`]);
  const t = calcTargets();
  return `
  <form data-form="profile" class="card grid">
    <h2 class="s6">About you</h2>
    <label class="field s3">Sex${sel('sex', [['male', 'Male'], ['female', 'Female']], p.sex || 'male')}</label>
    <label class="field s3">Age<input name="age" type="number" inputmode="numeric" min="14" max="99" value="${p.age || ''}" required></label>
    ${u === 'lb'
      ? `<label class="field s3">Height (ft)<input name="ft" type="number" inputmode="numeric" min="3" max="8" value="${ft}" required></label>
         <label class="field s3">Height (in)<input name="in" type="number" inputmode="numeric" min="0" max="11" value="${inch}" required></label>`
      : `<label class="field s6">Height (cm)<input name="cm" type="number" inputmode="numeric" min="120" max="230" value="${cm}" required></label>`}
    <label class="field s3">Current weight (${u})<input name="weight" type="number" step="0.1" inputmode="decimal" value="${lw ? r1(lw.value) : p.weight ? r1(p.weight) : ''}" required></label>
    <label class="field s3">Target weight (${u})<input name="target" type="number" step="0.1" inputmode="decimal" value="${p.target ? r1(p.target) : ''}" required></label>
    <label class="field s6">Activity level${sel('activity', ACTIVITY.map(a => [a.k, `${a.label}: ${a.hint}`]), p.activity || 'moderate')}</label>
    <label class="field s6">Pace toward your target${sel('pace', paceOpts, p.pace || 0.5)}</label>
    <label class="field s6">Meals per day${sel('meals', [[3, '3 meals'], [4, '3 meals + a snack']], p.meals || 3)}</label>
    <h2 class="s6" style="margin-top:8px">Food preferences</h2>
    <label class="field s6">Diet${sel('diet', DIETS.map(d => [d, d]), p.diet || 'Anything')}</label>
    <label class="field s6">Allergies or foods to avoid<input name="avoid" value="${esc(p.avoid || '')}" placeholder="e.g. peanuts, mushrooms, lactose"></label>
    <label class="field s6">Cuisines you enjoy<input name="cuisines" value="${esc(p.cuisines || '')}" placeholder="e.g. Indian, Mexican, Mediterranean"></label>
    <button class="btn primary s6">${S.profile ? 'Recalculate' : 'Calculate my targets'}</button>
  </form>
  ${t ? resultsCard(t) : ''}`;
}

function resultsCard(t) {
  const p = S.profile, u = S.settings.unit;
  const eta = t.weeks ? new Date(Date.now() + t.weeks * 7 * 864e5).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : '';
  const synced = p.auto !== false;
  return `
  <section class="card">
    <h2>Your daily targets</h2>
    <p class="muted small">${goalLine(t)}${eta ? ` · about ${t.weeks} weeks, around ${eta}` : ''}</p>
    <div class="stats four">
      <div><span class="muted small">Calories</span><b>${t.cal}</b><span class="muted small">kcal</span></div>
      <div><span class="muted small">Protein</span><b>${t.protein} g</b><span class="muted small">${t.protein * 4} kcal</span></div>
      <div><span class="muted small">Carbs</span><b>${t.carbs} g</b><span class="muted small">${t.carbs * 4} kcal</span></div>
      <div><span class="muted small">Fat</span><b>${t.fat} g</b><span class="muted small">${t.fat * 9} kcal</span></div>
    </div>
    <p class="small">Also aim for about <b>${t.fiber} g fibre</b> and <b>${t.water} L water</b> a day.</p>
    ${t.notes.map(n => `<p class="tip">${esc(n)}</p>`).join('')}
    <h4>Per meal</h4>
    <div class="mealtbl">
      <span class="muted small">Meal</span><span class="muted small">kcal</span><span class="muted small">Protein</span><span class="muted small">Carbs</span><span class="muted small">Fat</span>
      ${mealTargets(t).map(m => `<b>${m.m}</b><span>${m.cal}</span><span>${m.p} g</span><span>${m.c} g</span><span>${m.f} g</span>`).join('')}
    </div>
    <h4>How this is worked out</h4>
    <p class="muted small">Your body burns about <b>${t.bmr} kcal</b> at rest (BMR, Mifflin-St Jeor formula) and about <b>${t.tdee} kcal</b> a day with your activity level.
      ${t.goal === 'lose' ? `Eating ${t.tdee - t.cal} kcal less than that` : t.goal === 'gain' ? `Eating ${t.cal - t.tdee} kcal more than that` : 'Eating about that much'}
      ${t.goal === 'maintain' ? 'keeps your weight steady.' : `changes your weight by roughly ${fmtW(Math.abs(t.weekly))} a week.`}
      Protein is set at 1.8 g per kg of ${t.goal === 'lose' ? 'goal' : 'body'} weight, fat at about 27% of calories, and carbs fill the rest.
      BMI now ${t.bmi}, at target ${t.tbmi}.</p>
    ${synced ? `<p class="small">✓ Your daily targets follow this plan and update whenever you log a new weight.</p>`
      : `<button class="btn block" data-act="useTargets">Use these as my daily targets</button>`}
    <p class="muted small">These are estimates for healthy adults, not medical advice. If you're pregnant, have a medical condition or a history of disordered eating, check with a doctor or dietitian first.</p>
  </section>`;
}

/* ---------- render ---------- */
function render() {
  const wsub = tab === 'workout' && !S.active && wv.v !== 'home';
  const fsub = tab === 'food' && fv !== 'log';
  const sub = wsub || fsub;
  const wt = WTITLES[wv.v];
  $('#title').textContent = fsub ? (fv === 'shop' ? 'Shopping list' : 'Diet profile') : wsub ? (typeof wt === 'function' ? wt() : wt) : TITLES[tab];
  $('#back').hidden = !sub;
  $('#subtitle').textContent = tab === 'today' ? new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }) : '';
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('#view').innerHTML = VIEWS[tab]();
}
function go(t) {
  if (t === 'workout' && tab === 'workout') { wv = { v: 'home' }; draft = null; }
  if (t === 'food' && tab === 'food') fv = 'log';
  tab = t; render(); window.scrollTo(0, 0);
}
function wgo(view) { wv = view; render(); window.scrollTo(0, 0); }
function toast(msg, ms = 1800) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), ms);
}
const commit = () => { save(); render(); };

function showSheet(title, html, keepScroll) {
  const panel = $('.sheet-panel'), top = panel.scrollTop;
  $('#sheetTitle').textContent = title;
  $('#sheetBody').innerHTML = html;
  $('#sheet').hidden = false;
  panel.scrollTop = keepScroll ? top : 0;
  document.body.classList.add('noscroll');
}
function openSheet(name) {
  const e = info(name); if (!e) return;
  showSheet(e.n, `<div class="muted small">${e.g}</div>${exGuide(e)}${exHistory(e.n)}`);
}
function exHistory(name) {
  const n = name.toLowerCase(), rows = [];
  for (let k = S.workouts.length - 1; k >= 0 && rows.length < 6; k--) {
    const e = S.workouts[k].exercises.find(x => x.name.toLowerCase() === n);
    if (e) rows.push(`<div class="item"><span class="muted small">${fmtDate(S.workouts[k].date)}</span><span class="small">${e.sets.map(fmtSet).join(', ')}</span></div>`);
  }
  return rows.length ? `<h4>Your recent sets</h4>${rows.join('')}` : '';
}
function weightChange() {
  const ws = S.weights; if (ws.length < 2) return '';
  const d = r1(ws[ws.length - 1].value - ws[ws.length - 2].value);
  return d ? ` · ${d > 0 ? '+' : ''}${d} since last` : ' · no change';
}
function weightSheet(keepScroll) {
  const u = S.settings.unit, ws = S.weights;
  let summary = '';
  if (ws.length > 1) {
    const vals = ws.map(w => r1(w.value)), total = r1(ws[ws.length - 1].value - ws[0].value);
    summary = `<div class="stats">
      <div><span class="muted small">Change</span><b>${total > 0 ? '+' : ''}${total} ${u}</b><span class="muted small">since ${shortDate(ws[0].date)}</span></div>
      <div><span class="muted small">Lowest</span><b>${Math.min(...vals)} ${u}</b></div>
      <div><span class="muted small">Highest</span><b>${Math.max(...vals)} ${u}</b></div>
    </div>`;
  }
  const rows = [...ws].reverse().map((w, i, arr) => {
    const prev = arr[i + 1], d = prev ? r1(w.value - prev.value) : null;
    return `<div class="item">
      <div><b>${r1(w.value)} ${u}</b>${d ? ` <span class="muted small">${d > 0 ? '+' : ''}${d}</span>` : ''}<div class="muted small">${fmtDate(w.date)}</div></div>
      <button class="icon" data-act="delWeight" data-date="${w.date}" aria-label="Delete entry">✕</button>
    </div>`;
  }).join('');
  showSheet('Weight history', `
    ${ws.length > 1 ? lineChart(ws.slice(-120).map(w => ({ x: w.date, y: w.value }))) : ''}
    ${summary}
    <h4>Add or correct an entry</h4>
    <form data-form="pastWeight" class="row">
      <input name="d" type="date" max="${todayStr()}" value="${todayStr()}" required aria-label="Date">
      <input name="w" type="number" step="0.1" inputmode="decimal" placeholder="${u}" required aria-label="Weight">
      <button class="btn primary">Save</button>
    </form>
    <h4>All entries</h4>
    ${rows || '<p class="muted">No entries yet.</p>'}`, keepScroll);
}
function saveWeight(date, v) {
  S.weights = S.weights.filter(x => x.date !== date);
  S.weights.push({ date, value: v });
  S.weights.sort((a, b) => a.date.localeCompare(b.date));
  syncTargets();
  commit();
}
function closeSheet() { $('#sheet').hidden = true; document.body.classList.remove('noscroll'); }

function startWorkout(name, items) {
  S.active = { id: uid(), date: todayStr(), name, started: Date.now(), exercises: items.map(it => ({ ...newExercise(it.ex, it.sets, it.reps), ...(it.rest == null ? {} : { rest: it.rest }) })) };
  closeSheet();
  wv = { v: 'home' };
  tab = 'workout';
  commit(); window.scrollTo(0, 0);
}
function persistDraft() { // validate and store the plan being built; null if something is missing
  const name = draft.name.trim();
  if (!name) { toast('Give the plan a name'); $('[data-field=pname]').focus(); return null; }
  if (!draft.items.length) { toast('Add at least one exercise'); return null; }
  draft.items.forEach(it => { it.sets = Math.max(1, Math.round(num(it.sets)) || 1); it.reps = String(it.reps).trim() || '8-12'; });
  const plan = { id: draft.id || uid(), name, items: draft.items };
  const i = S.plans.findIndex(p => p.id === plan.id);
  if (i >= 0) S.plans[i] = plan; else S.plans.push(plan);
  draft = null; save();
  return plan;
}
function randomName() {
  const g = planGroups(rnd.items);
  return g.length ? g.join(' & ') : 'Random workout';
}

/* ---------- actions ---------- */
const ACTS = {
  go: el => go(el.dataset.tab),
  back: () => {
    if (tab === 'food') { fv = 'log'; render(); window.scrollTo(0, 0); return; }
    const from = wv.from; draft = null; wgo(from || { v: 'home' });
  },
  openProfile: () => { fv = 'profile'; render(); window.scrollTo(0, 0); },
  openProfileFromSettings: () => { tab = 'food'; fv = 'profile'; render(); window.scrollTo(0, 0); },
  useTargets: () => { S.profile.auto = true; syncTargets(); commit(); toast('Daily targets updated'); },
  wgo: el => wgo({ v: el.dataset.v }),
  info: (el, e) => { e.stopPropagation(); openSheet(el.dataset.ex); },
  closeSheet: () => closeSheet(),
  weightHistory: () => weightSheet(),
  delWeight: el => {
    if (!confirm(`Delete the entry for ${fmtDate(el.dataset.date)}?`)) return;
    S.weights = S.weights.filter(w => w.date !== el.dataset.date); commit(); weightSheet(true);
  },

  startEmpty: () => startWorkout('Workout', []),
  openPlan: el => wgo({ v: 'plan', id: el.dataset.id }),
  startPlan: (el, e) => { e.stopPropagation(); const p = S.plans.find(x => x.id === el.dataset.id); if (p) startWorkout(p.name, p.items); },
  newPlan: () => { draft = { id: null, name: '', items: [] }; wgo({ v: 'build' }); },
  editPlan: el => { draft = structuredClone(S.plans.find(x => x.id === el.dataset.id)); wgo({ v: 'build', from: { v: 'plan', id: draft.id } }); },
  delPlan: el => {
    if (!confirm('Delete this plan? Your workout history is kept.')) return;
    S.plans = S.plans.filter(p => p.id !== el.dataset.id); save(); wgo({ v: 'home' });
  },
  filtGroup: el => { filt.g = el.dataset.v; filt.q = ''; render(); },
  filtEq: el => { filt.eq = el.dataset.v; render(); },
  toggleDemo: el => el.classList.toggle('paused'),
  pAdd: el => { draft.items.push({ ex: el.dataset.ex, ...defaultsFor(el.dataset.ex) }); render(); toast(`Added ${el.dataset.ex}`); },
  pRemove: el => { draft.items.splice(+el.dataset.i, 1); render(); },
  pMove: el => {
    const i = +el.dataset.i, j = i + +el.dataset.n, it = draft.items;
    if (j < 0 || j >= it.length) return;
    [it[i], it[j]] = [it[j], it[i]]; render();
  },
  savePlan: () => { const plan = persistDraft(); if (plan) { wgo({ v: 'plan', id: plan.id }); toast('Plan saved'); } },

  rndGroup: el => {
    const g = el.dataset.v;
    rnd.groups = rnd.groups.includes(g) ? rnd.groups.filter(x => x !== g) : [...rnd.groups, g];
    render();
  },
  rndCount: el => { rnd.count = Math.min(10, Math.max(2, rnd.count + +el.dataset.n)); render(); },
  equip: el => {
    const x = el.dataset.v, eq = S.settings.equip;
    S.settings.equip = eq.includes(x) ? eq.filter(y => y !== x) : [...eq, x];
    commit();
  },
  generate: () => {
    if (!rnd.groups.length) return toast('Pick at least one muscle group');
    rnd.items = generate();
    if (rnd.items.length < rnd.count) toast(`Only ${rnd.items.length} exercises match your equipment`);
    render();
  },
  rndSwap: el => {
    const i = +el.dataset.i, cur = info(rnd.items[i].ex);
    const avail = EXERCISES.filter(e => e.g === cur.g && equipOk(e) && !rnd.items.some(it => it.ex === e.n));
    if (!avail.length) return toast(`No other ${cur.g.toLowerCase()} exercises for your equipment`);
    const e = pick(avail);
    rnd.items[i] = { ex: e.n, ...defaultsFor(e.n) }; render();
  },
  rndRemove: el => { rnd.items.splice(+el.dataset.i, 1); render(); },
  rndStart: () => startWorkout(randomName(), rnd.items),
  rndView: () => wgo({ v: 'plan', id: 'random', from: { v: 'random' } }),
  rndSave: () => {
    const name = prompt('Name this plan', randomName());
    if (name === null) return;
    const plan = { id: uid(), name: name.trim() || randomName(), items: structuredClone(rnd.items) };
    S.plans.push(plan); save(); wgo({ v: 'plan', id: plan.id }); toast('Plan saved');
  },

  rmEx: el => {
    const i = +el.dataset.i;
    if (!confirm(`Remove ${S.active.exercises[i].name} from this workout?`)) return;
    S.active.exercises.splice(i, 1); commit();
  },
  addSet: el => {
    const e = S.active.exercises[+el.dataset.i], p = e.sets[e.sets.length - 1];
    e.sets.push({ weight: p ? p.weight : '', reps: p ? p.reps : '', done: false }); commit();
  },
  rmSet: el => { S.active.exercises[+el.dataset.i].sets.pop(); commit(); },
  finish: () => {
    const a = S.active;
    const exercises = a.exercises
      .map(e => ({ name: e.name, sets: e.sets.filter(s => num(s.reps) > 0).map(s => ({ weight: num(s.weight), reps: num(s.reps) })) }))
      .filter(e => e.sets.length);
    if (!exercises.length) {
      if (confirm('No sets with reps were entered. Discard this workout?')) { S.active = null; commit(); }
      return;
    }
    S.workouts.push({ id: a.id, date: a.date, name: a.name.trim() || 'Workout', started: a.started, ended: Date.now(), exercises });
    S.workouts.sort((x, y) => x.date.localeCompare(y.date) || (x.started || 0) - (y.started || 0));
    S.active = null; commit(); toast('Workout saved 💪');
  },
  discard: () => { if (confirm('Discard this workout? Nothing will be saved.')) { S.active = null; commit(); } },
  delWorkout: el => {
    if (!confirm('Delete this workout from history?')) return;
    S.workouts = S.workouts.filter(w => w.id !== el.dataset.id); commit();
  },

  foodDay: el => { foodDate = shiftDate(foodDate, +el.dataset.n); render(); },
  delFood: el => { S.foods = S.foods.filter(f => f.id !== el.dataset.id); commit(); },
  copyPrev: () => {
    const prev = shiftDate(foodDate, -1);
    const copies = S.foods.filter(f => f.date === prev).map(f => ({ ...f, id: uid(), date: foodDate }));
    S.foods.push(...copies); commit(); toast(`Copied ${copies.length} items`);
  },
  exportData: () => {
    const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `fitlog-backup-${todayStr()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  eraseAll: () => {
    if (!confirm('Erase ALL workouts, plans, food and weight data on this device? This cannot be undone.')) return;
    S = structuredClone(DEFAULT); draft = null; wv = { v: 'home' }; commit(); toast('All data erased');
  },
};

const FORMS = {
  weight: f => {
    const v = num(f.elements.w.value); if (!v) return;
    saveWeight(todayStr(), v); toast('Weight saved');
  },
  pastWeight: f => {
    const v = num(f.elements.w.value), d = f.elements.d.value;
    if (!v || !d) return;
    if (d > todayStr()) return toast('That date is in the future');
    saveWeight(d, v); weightSheet(true); toast('Weight saved');
  },
  addEx: f => {
    const n = f.elements.ex.value.trim(); if (!n) return;
    const name = allExerciseNames().find(x => x.toLowerCase() === n.toLowerCase()) || n;
    S.active.exercises.push(newExercise(name)); addKnown([name]); commit();
  },
  pCustom: f => {
    const n = f.elements.ex.value.trim(); if (!n) return;
    const name = allExerciseNames().find(x => x.toLowerCase() === n.toLowerCase()) || n;
    draft.items.push({ ex: name, ...defaultsFor(name) }); addKnown([name]); save(); render(); toast(`Added ${name}`);
  },
  food: f => {
    const el = f.elements;
    S.foods.push({
      id: uid(), date: foodDate, meal: el.meal.value, name: el.fname.value.trim(),
      cal: num(el.cal.value), p: num(el.p.value), c: num(el.c.value), f: num(el.fat.value),
    });
    commit(); toast('Food added');
  },
  settings: f => {
    const el = f.elements;
    const s = S.settings, manual = ['cal', 'protein', 'carbs', 'fat'].some(k => num(el[k].value) !== s[k]);
    Object.assign(s, { cal: num(el.cal.value), protein: num(el.protein.value), carbs: num(el.carbs.value), fat: num(el.fat.value) });
    const switched = el.unit.value !== s.unit;
    convertUnits(el.unit.value);
    if (manual && S.profile) S.profile.auto = false; // hand-edited targets stop following the profile
    commit(); toast(switched ? `Saved. All your weights are now in ${s.unit}` : 'Targets saved', switched ? 3000 : 1800);
  },
  profile: f => {
    const el = f.elements, u = S.settings.unit;
    const old = S.profile || {}, inches = u === 'lb' ? num(el.ft.value) * 12 + num(el.in.value) : 0;
    const height = u !== 'lb' ? num(el.cm.value) : old.height && Math.round(old.height / 2.54) === inches ? old.height : Math.round(inches * 2.54);
    const target = num(el.target.value);
    const p = {
      sex: el.sex.value, age: num(el.age.value), height, weight: num(el.weight.value), target: old.target && r1(old.target) === target ? old.target : target,
      activity: el.activity.value, pace: num(el.pace.value), meals: num(el.meals.value),
      diet: el.diet.value, avoid: el.avoid.value.trim(), cuisines: el.cuisines.value.trim(), auto: true,
    };
    if (height < 100 || height > 250) return toast('Check your height');
    if (!p.weight || !p.target || !p.age) return toast('Fill in age, weight and target');
    S.profile = p;
    const lw = latestWeight();
    if (!lw || r1(lw.value) !== p.weight) saveWeight(todayStr(), p.weight); // also logs today's weigh-in
    syncTargets(); commit();
    toast('Targets calculated');
    setTimeout(() => $('#view section.card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  },
};

const FIELDS = {
  wname: el => { S.active.name = el.value; save(); },
  w: el => { S.active.exercises[+el.dataset.i].sets[+el.dataset.j].weight = el.value === '' ? '' : num(el.value); save(); },
  r: el => { S.active.exercises[+el.dataset.i].sets[+el.dataset.j].reps = el.value === '' ? '' : num(el.value); save(); },
  pname: el => { draft.name = el.value; },
  psets: el => { draft.items[+el.dataset.i].sets = el.value; },
  preps: el => { draft.items[+el.dataset.i].reps = el.value; },
  exq: el => {
    // only redraw the list so the search box keeps focus while typing
    filt.q = el.value;
    $('#exList').innerHTML = exRows(wv.v === 'build' ? 'pick' : 'lib');
    document.querySelectorAll('[data-act=filtGroup]').forEach(b => b.classList.toggle('on', !filt.q && b.dataset.v === filt.g));
  },
};

function importData(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const d = JSON.parse(reader.result);
      if (!Array.isArray(d.workouts) || !Array.isArray(d.foods)) throw new Error('bad file');
      if (!confirm('Replace all data on this device with this backup?')) return;
      S = normalize(d); wv = { v: 'home' };
      commit(); toast('Backup restored');
    } catch (e) { alert('That file is not a FitLog backup.'); }
  };
  reader.readAsText(file);
}

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el && ACTS[el.dataset.act]) ACTS[el.dataset.act](el, e);
});
document.addEventListener('submit', e => {
  const f = e.target;
  if (!f.dataset.form) return;
  e.preventDefault();
  FORMS[f.dataset.form](f);
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.field && FIELDS[el.dataset.field]) FIELDS[el.dataset.field](el);
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.id === 'progEx') { progEx = el.value; render(); }
  else if (el.id === 'importFile') { importData(el.files[0]); el.value = ''; }
  else if (el.name === 'fname') {
    const m = recentFoods().get(el.value.trim().toLowerCase());
    if (m) { const f = el.form.elements; f.cal.value = m.cal; f.p.value = m.p; f.c.value = m.c; f.fat.value = m.f; }
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet(); });

document.querySelectorAll('[data-ico]').forEach(el => { el.innerHTML = icon(el.dataset.ico); });
if (S.routines) { S = normalize(S); save(); }
render();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js');
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
