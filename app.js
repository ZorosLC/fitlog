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
const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];

/* ---------- state ---------- */
const DEFAULT = {
  settings: { cal: 2200, protein: 150, carbs: 220, fat: 70, unit: 'kg' },
  exercises: ['Bench Press', 'Squat', 'Deadlift', 'Overhead Press', 'Barbell Row', 'Pull-up', 'Lat Pulldown',
    'Incline Dumbbell Press', 'Dumbbell Curl', 'Tricep Pushdown', 'Leg Press', 'Romanian Deadlift', 'Lateral Raise', 'Leg Curl'],
  routines: [],
  workouts: [],
  active: null,
  foods: [],
  weights: [],
};
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d) return { ...structuredClone(DEFAULT), ...d, settings: { ...DEFAULT.settings, ...d.settings } };
  } catch (e) { /* fall through */ }
  return structuredClone(DEFAULT);
}
let S = load();
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

let tab = 'today';
let foodDate = todayStr();
let progEx = null;
let editing = null; // routine being edited

/* ---------- derived data ---------- */
const dayTotals = date => S.foods.filter(f => f.date === date)
  .reduce((t, f) => ({ cal: t.cal + f.cal, p: t.p + f.p, c: t.c + f.c, f: t.f + f.f }), { cal: 0, p: 0, c: 0, f: 0 });
const setCount = w => w.exercises.reduce((n, e) => n + e.sets.length, 0);
const volume = w => w.exercises.reduce((v, e) => v + e.sets.reduce((a, s) => a + num(s.weight) * num(s.reps), 0), 0);
const fmtSet = s => num(s.weight) ? `${s.weight}×${s.reps}` : `${s.reps} reps`;
const e1rm = s => { const w = num(s.weight), r = num(s.reps); return !w || !r ? 0 : r === 1 ? w : w * (1 + r / 30); };
const latestWeight = () => S.weights[S.weights.length - 1];

function lastExercise(name) {
  const n = name.toLowerCase();
  for (let k = S.workouts.length - 1; k >= 0; k--) {
    const e = S.workouts[k].exercises.find(x => x.name.toLowerCase() === n);
    if (e && e.sets.length) return e;
  }
  return null;
}
function newExercise(name) {
  const prev = lastExercise(name);
  const sets = prev ? prev.sets.map(s => ({ weight: s.weight, reps: s.reps, done: false }))
    : [0, 1, 2].map(() => ({ weight: '', reps: '', done: false }));
  return { name, sets };
}
function addKnown(names) {
  names.forEach(n => { if (!S.exercises.some(x => x.toLowerCase() === n.toLowerCase())) S.exercises.push(n); });
  S.exercises.sort((a, b) => a.localeCompare(b));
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

/* ---------- UI pieces ---------- */
function bar(label, val, target, unit = '') {
  const pct = target ? Math.min(100, (val / target) * 100) : 0;
  return `<div class="bar"><div class="bar-top"><span>${label}</span><span>${Math.round(val)}${unit} / ${target}${unit}</span></div>
    <div class="track"><div class="fill ${target && val > target ? 'over' : ''}" style="width:${pct}%"></div></div></div>`;
}
const macroBars = (t, s) => bar('Calories', t.cal, s.cal) + bar('Protein', t.p, s.protein, 'g') + bar('Carbs', t.c, s.carbs, 'g') + bar('Fat', t.f, s.fat, 'g');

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

/* ---------- views ---------- */
const TITLES = { today: 'Today', workout: 'Workout', food: 'Food', progress: 'Progress', settings: 'Settings' };

const VIEWS = {
  today() {
    const d = todayStr(), t = dayTotals(d), s = S.settings, left = s.cal - t.cal;
    const done = S.workouts.filter(w => w.date === d);
    const lw = latestWeight();
    return `
    <section class="card">
      <div class="big"><span class="num ${left < 0 ? 'neg' : ''}">${Math.abs(Math.round(left))}</span>kcal ${left < 0 ? 'over' : 'left'}</div>
      ${macroBars(t, s)}
      <button class="btn" data-act="go" data-tab="food">Log food</button>
    </section>
    <section class="card">
      <h2>Workout</h2>
      ${S.active ? `<p>In progress: <b>${esc(S.active.name)}</b></p><button class="btn primary" data-act="go" data-tab="workout">Continue</button>`
        : done.length ? done.map(w => `<p>✓ <b>${esc(w.name)}</b> <span class="muted">· ${w.exercises.length} exercises, ${setCount(w)} sets</span></p>`).join('')
          + `<button class="btn" data-act="go" data-tab="workout">Workouts</button>`
        : `<p class="muted">No workout logged today.</p><button class="btn primary" data-act="go" data-tab="workout">Start a workout</button>`}
    </section>
    <section class="card">
      <h2>Body weight</h2>
      ${lw ? `<p>Latest: <b>${lw.value} ${s.unit}</b> <span class="muted small">(${fmtDate(lw.date)})</span></p>` : ''}
      <form data-form="weight" class="row">
        <input name="w" type="number" step="0.1" inputmode="decimal" placeholder="Today's weight (${s.unit})" required>
        <button class="btn primary">Save</button>
      </form>
    </section>`;
  },

  workout() {
    if (S.active) return activeView();
    const u = S.settings.unit;
    return `
    <button class="btn primary block" data-act="startEmpty">Start empty workout</button>
    <section class="card">
      <div class="head"><h2>Routines</h2>${editing ? '' : '<button class="btn sm" data-act="newRoutine">+ New</button>'}</div>
      ${editing ? routineForm() : ''}
      ${S.routines.map(r => `
        <div class="item">
          <div><b>${esc(r.name)}</b><div class="muted small">${r.exercises.map(esc).join(' · ')}</div></div>
          <div class="row">
            <button class="btn sm" data-act="editRoutine" data-id="${r.id}">Edit</button>
            <button class="btn sm primary" data-act="startRoutine" data-id="${r.id}">Start</button>
          </div>
        </div>`).join('')}
      ${!S.routines.length && !editing ? '<p class="muted">No routines yet. Save one like “Push day” to start it in one tap.</p>' : ''}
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

  food() {
    const d = foodDate, t = dayTotals(d), s = S.settings, isToday = d === todayStr();
    const entries = S.foods.filter(f => f.date === d);
    const recent = [...recentFoods().values()];
    const dm = defaultMeal();
    return `
    <div class="datenav">
      <button class="icon" data-act="foodDay" data-n="-1" aria-label="Previous day">‹</button>
      <b>${isToday ? 'Today' : fmtDate(d)}</b>
      <button class="icon" data-act="foodDay" data-n="1" aria-label="Next day" ${isToday ? 'disabled' : ''}>›</button>
    </div>
    <section class="card">${macroBars(t, s)}</section>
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
        <div class="head"><h3>${m}</h3><span class="muted small">${Math.round(list.reduce((a, e) => a + e.cal, 0))} kcal</span></div>
        ${list.map(e => `<div class="item"><div>${esc(e.name)}<div class="muted small">${Math.round(e.cal)} kcal · P ${r1(e.p)} · C ${r1(e.c)} · F ${r1(e.f)}</div></div>
          <button class="icon" data-act="delFood" data-id="${e.id}" aria-label="Delete">✕</button></div>`).join('')}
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
      ${f('cal', 'Calories (kcal)')}${f('protein', 'Protein (g)')}${f('carbs', 'Carbs (g)')}${f('fat', 'Fat (g)')}
      <label class="field s6">Weight unit<select name="unit">${['kg', 'lb'].map(x => `<option ${x === s.unit ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <button class="btn primary s6">Save targets</button>
    </form>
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
  </section>
  ${a.exercises.map((e, i) => {
    const last = lastExercise(e.name);
    return `<section class="card">
      <div class="head"><h3>${esc(e.name)}</h3><button class="icon" data-act="rmEx" data-i="${i}" aria-label="Remove exercise">✕</button></div>
      ${last ? `<div class="muted small">Last time: ${last.sets.map(fmtSet).join(', ')}</div>` : ''}
      <div class="set hdr"><span>Set</span><span class="center">${u}</span><span class="center">Reps</span><span></span></div>
      ${e.sets.map((st, j) => `
      <div class="set ${st.done ? 'done' : ''}">
        <span>${j + 1}</span>
        <input type="number" step="any" inputmode="decimal" data-field="w" data-i="${i}" data-j="${j}" value="${st.weight ?? ''}" aria-label="Weight">
        <input type="number" inputmode="numeric" data-field="r" data-i="${i}" data-j="${j}" value="${st.reps ?? ''}" aria-label="Reps">
        <button class="check" data-act="toggleSet" data-i="${i}" data-j="${j}" aria-label="Mark set done">✓</button>
      </div>`).join('')}
      <div class="row"><button class="btn sm" data-act="addSet" data-i="${i}">+ Set</button>${e.sets.length ? `<button class="btn sm" data-act="rmSet" data-i="${i}">− Set</button>` : ''}</div>
    </section>`;
  }).join('')}
  <form data-form="addEx" class="card row">
    <input name="ex" list="exlist" placeholder="Add exercise…" autocomplete="off" required>
    <button class="btn primary">Add</button>
  </form>
  <datalist id="exlist">${S.exercises.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
  <div class="row"><button class="btn primary grow" data-act="finish">Finish workout</button><button class="btn danger" data-act="discard">Discard</button></div>`;
}

function routineForm() {
  return `<form data-form="routine" class="sub">
    <input name="rname" placeholder="Routine name (e.g. Push day)" value="${esc(editing.name)}" required>
    <textarea name="ex" rows="6" placeholder="One exercise per line, e.g.&#10;Bench Press&#10;Overhead Press&#10;Tricep Pushdown">${esc(editing.exercises.join('\n'))}</textarea>
    <div class="row">
      <button class="btn primary">Save routine</button>
      <button type="button" class="btn" data-act="cancelRoutine">Cancel</button>
      ${editing.id ? '<button type="button" class="btn danger" data-act="delRoutine">Delete</button>' : ''}
    </div>
  </form>`;
}

/* ---------- render ---------- */
function render() {
  $('#title').textContent = TITLES[tab];
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('#view').innerHTML = VIEWS[tab]();
}
function go(t) { tab = t; render(); window.scrollTo(0, 0); }
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 1800);
}
const commit = () => { save(); render(); };

function startWorkout(name, exercises) {
  S.active = { id: uid(), date: todayStr(), name, started: Date.now(), exercises: exercises.map(newExercise) };
  commit();
}

/* ---------- actions ---------- */
const ACTS = {
  go: el => go(el.dataset.tab),
  startEmpty: () => startWorkout('Workout', []),
  startRoutine: el => { const r = S.routines.find(x => x.id === el.dataset.id); if (r) startWorkout(r.name, r.exercises); },
  newRoutine: () => { editing = { id: null, name: '', exercises: [] }; render(); },
  editRoutine: el => { const r = S.routines.find(x => x.id === el.dataset.id); editing = { ...r, exercises: [...r.exercises] }; render(); },
  cancelRoutine: () => { editing = null; render(); },
  delRoutine: () => {
    if (!confirm('Delete this routine?')) return;
    S.routines = S.routines.filter(r => r.id !== editing.id); editing = null; commit();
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
  toggleSet: el => { const st = S.active.exercises[+el.dataset.i].sets[+el.dataset.j]; st.done = !st.done; commit(); },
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
    if (!confirm('Erase ALL workouts, food and weight data on this device? This cannot be undone.')) return;
    S = structuredClone(DEFAULT); editing = null; commit(); toast('All data erased');
  },
};

const FORMS = {
  weight: f => {
    const v = num(f.elements.w.value); if (!v) return;
    const d = todayStr();
    S.weights = S.weights.filter(x => x.date !== d);
    S.weights.push({ date: d, value: v });
    S.weights.sort((a, b) => a.date.localeCompare(b.date));
    commit(); toast('Weight saved');
  },
  routine: f => {
    const name = f.elements.rname.value.trim();
    const ex = f.elements.ex.value.split('\n').map(s => s.trim()).filter(Boolean);
    if (!ex.length) return toast('Add at least one exercise');
    if (editing.id) Object.assign(S.routines.find(r => r.id === editing.id), { name, exercises: ex });
    else S.routines.push({ id: uid(), name, exercises: ex });
    addKnown(ex); editing = null; commit(); toast('Routine saved');
  },
  addEx: f => {
    const n = f.elements.ex.value.trim(); if (!n) return;
    const name = S.exercises.find(x => x.toLowerCase() === n.toLowerCase()) || n;
    S.active.exercises.push(newExercise(name)); addKnown([name]); commit();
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
    S.settings = { cal: num(el.cal.value), protein: num(el.protein.value), carbs: num(el.carbs.value), fat: num(el.fat.value), unit: el.unit.value };
    commit(); toast('Targets saved');
  },
};

const FIELDS = {
  wname: el => { S.active.name = el.value; },
  w: el => { S.active.exercises[+el.dataset.i].sets[+el.dataset.j].weight = el.value === '' ? '' : num(el.value); },
  r: el => { S.active.exercises[+el.dataset.i].sets[+el.dataset.j].reps = el.value === '' ? '' : num(el.value); },
};

function importData(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const d = JSON.parse(reader.result);
      if (!Array.isArray(d.workouts) || !Array.isArray(d.foods)) throw new Error('bad file');
      if (!confirm('Replace all data on this device with this backup?')) return;
      S = { ...structuredClone(DEFAULT), ...d, settings: { ...DEFAULT.settings, ...d.settings } };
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
  if (el.dataset.field && S.active) { FIELDS[el.dataset.field](el); save(); }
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

render();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js');
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
