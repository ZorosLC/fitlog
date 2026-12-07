'use strict';
/* Favourite meals, the Start workout picker and the rest timer.
   Loaded after app.js and reuses its globals (S, ACTS, FIELDS, showSheet…). */

/* ---------- favourite meals ----------
   S.favs: { id, name, items: [{ name, cal, p, c, f }], recipe?: { mins, ingredients, steps }, used } */
const favFind = name => S.favs.find(x => x.name.toLowerCase() === String(name).toLowerCase());
const favTotal = fav => fav.items.reduce((t, i) => ({ cal: t.cal + i.cal, p: t.p + i.p }), { cal: 0, p: 0 });
const favSorted = () => [...S.favs].sort((a, b) => (b.used || 0) - (a.used || 0) || a.name.localeCompare(b.name));
const favStar = (name, act, attrs) => {
  const on = !!favFind(name);
  return `<button type="button" class="icon star ${on ? 'on' : ''}" data-act="${act}" ${attrs} aria-pressed="${on}" aria-label="${on ? 'Remove from favourites' : 'Add to favourites'}">${on ? '★' : '☆'}</button>`;
};
let favMeal = null; // meal picked in the favourites sheet

// Returns false if the user backed out of removing one
function favToggle(name, make) {
  const cur = favFind(name);
  if (cur) {
    if ((cur.recipe || cur.items.length > 1) && !confirm(`Remove "${cur.name}" from your favourites?`)) return false;
    S.favs = S.favs.filter(x => x !== cur); toast('Removed from favourites');
  } else { S.favs.push({ id: uid(), used: 0, name, ...make() }); toast(`★ ${name} saved`); }
  commit(); return true;
}
function favLog(fav, meal) {
  fav.items.forEach(i => S.foods.push({ ...i, id: uid(), date: foodDate, meal }));
  fav.used = (fav.used || 0) + 1;
  commit(); toast(`Logged ${fav.name} to ${meal}`);
}
function favCard() {
  const list = favSorted(), dm = defaultMeal();
  return `<section class="card">
    <div class="head"><h2>Favourite meals</h2>${list.length ? `<button class="btn sm" data-act="favOpen">See all (${list.length})</button>` : ''}</div>
    ${list.length ? `<p class="muted small">Tap to log to ${dm}.</p>
      <div class="chips">${list.slice(0, 5).map(x => `<button class="chip" data-act="favQuick" data-id="${x.id}">★ ${esc(x.name)} <span class="sub">${Math.round(favTotal(x).cal)}</span></button>`).join('')}</div>`
      : '<p class="muted small">Tap ☆ on any food you log, or on a meal idea, to save it here and log it again in one tap.</p>'}
  </section>`;
}
function favSheet(keep) {
  const list = favSorted();
  favMeal = favMeal || defaultMeal();
  showSheet('Favourite meals', list.length ? `
    <label class="field">Log to<select data-field="favMeal">${MEALS.map(m => `<option ${m === favMeal ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
    ${list.map(x => {
      const t = favTotal(x);
      return `<div class="item favrow"><div class="grow"><b>${esc(x.name)}</b>
          <div class="muted small">${Math.round(t.cal)} kcal · ${Math.round(t.p)} g protein${x.items.length > 1 ? ` · ${x.items.map(i => esc(i.name)).join(', ')}` : ''}</div>
          ${x.recipe ? `<details><summary class="small">Recipe (${x.recipe.mins} min)</summary>
            <p class="small">${x.recipe.ingredients.map(i => esc(`${i.item} ${i.qty || ''}`.trim())).join(' · ')}</p>
            <ol class="steps small">${x.recipe.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></details>` : ''}</div>
        ${favStar(x.name, 'favRemove', `data-id="${x.id}"`)}
        <button class="btn sm primary" data-act="favLogOne" data-id="${x.id}">Log</button></div>`;
    }).join('')}` : '<p class="muted">No favourites yet.</p>', keep);
}

/* ---------- start workout ---------- */
function startSheet() {
  if (S.active) return go('workout');
  showSheet('Start workout', `
    <h4>Saved workouts</h4>
    ${S.plans.length ? S.plans.map(p => `<div class="item"><div class="grow"><b>${esc(p.name)}</b>
        <div class="muted small">${p.items.length} exercises · ${planGroups(p.items).join(', ') || 'Custom'}</div></div>
        <button class="btn sm primary" data-act="startPlan" data-id="${p.id}">Start</button></div>`).join('')
      : '<p class="muted small">None yet. Build one below and it will be saved here.</p>'}
    <h4>Or start something new</h4>
    <div class="startnew">
      <button class="btn" data-act="startBuild">＋ Build a new workout</button>
      <button class="btn" data-act="startRandom">🎲 Random workout</button>
      <button class="btn" data-act="startEmpty">Empty workout, add as I go</button>
    </div>
    <label class="field">Rest between sets${restSelect('restDefault', S.settings.rest)}</label>`);
}

/* ---------- rest timer ----------
   Stored on the workout as an end time, so it stays right if the app is reloaded or in the background. */
const REST_OPTS = [30, 45, 60, 90, 120, 150, 180, 240, 300];
const mmss = s => `${Math.floor(s / 60)}:${z(s % 60)}`;
const restName = s => s ? mmss(s) : 'Off';
function restSelect(field, cur, i) {
  const own = i !== undefined, pre = field === 'exRest' ? 'Rest ' : ''; // per-exercise selects can follow the default
  return `<select class="restsel" data-field="${field}" ${own ? `data-i="${i}"` : ''} aria-label="Rest time">
    ${own ? `<option value="" ${cur == null ? 'selected' : ''}>${pre ? pre + restName(S.settings.rest) : 'Default'}</option>` : ''}
    ${[0, ...REST_OPTS].map(s => `<option value="${s}" ${cur === s ? 'selected' : ''}>${pre}${restName(s)}</option>`).join('')}</select>`;
}
let audio_ = null, wake_ = null, restShown = '';
function unlockAudio() { // phones only allow sound that was set up during a tap
  try { audio_ = audio_ || new (window.AudioContext || window.webkitAudioContext)(); if (audio_.state !== 'running') audio_.resume(); } catch (e) { audio_ = null; }
}
function restAlert() {
  if (navigator.vibrate) navigator.vibrate([250, 120, 250]);
  if (!audio_) return;
  [0, 0.25, 0.5].forEach(t => {
    const o = audio_.createOscillator(), g = audio_.createGain(), at = audio_.currentTime + t;
    o.frequency.value = t === 0.5 ? 1175 : 880; o.connect(g); g.connect(audio_.destination);
    g.gain.setValueAtTime(0.3, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
    o.start(at); o.stop(at + 0.22);
  });
}
async function keepAwake(on) { // a locked phone can't sound the alert, so keep the screen on while resting
  try {
    if (on && !wake_ && navigator.wakeLock && !document.hidden) {
      wake_ = 'pending';
      const w = await navigator.wakeLock.request('screen');
      wake_ = w; w.addEventListener('release', () => { if (wake_ === w) wake_ = null; });
      if (!S.active || !S.active.rest) keepAwake(false);
    } else if (!on && wake_ && wake_ !== 'pending') { const w = wake_; wake_ = null; await w.release(); }
  } catch (e) { wake_ = null; }
}
function restStart(sec, next, key) {
  if (!sec || !S.active) return;
  S.active.rest = { end: Date.now() + sec * 1000, total: sec, next, key };
  save(); restTick();
}
function restStop() { if (S.active && S.active.rest) { delete S.active.rest; save(); } restTick(); }
function restTick() {
  const r = S.active && S.active.rest, box = $('#rest');
  if (!r) {
    if (!box.hidden) { box.hidden = true; restShown = ''; document.body.classList.remove('resting'); }
    keepAwake(false); return;
  }
  const left = Math.ceil((r.end - Date.now()) / 1000);
  if (left <= 0 && !r.rang) { r.rang = true; save(); if (left > -60) restAlert(); }
  if (left < -10) return restStop(); // "go" message has been up long enough
  keepAwake(left > 0);
  const over = left <= 0, label = over ? 'Go!' : mmss(left);
  const shape = `${over}|${r.next}`;
  if (box.hidden || restShown !== shape) { // rebuild only when the layout changes, so taps on the buttons aren't lost
    restShown = shape; box.hidden = false; document.body.classList.add('resting');
    box.classList.toggle('over', over);
    box.innerHTML = `<div class="rest-in"><div class="grow"><b id="restTime"></b><div class="small rest-next">${over ? 'Rest over' : 'Rest'}${r.next ? ` · next: ${esc(r.next)}` : ''}</div></div>
      ${over ? '' : '<button class="btn sm" data-act="restAdj" data-n="-15" aria-label="15 seconds less">−15</button><button class="btn sm" data-act="restAdj" data-n="15" aria-label="15 seconds more">+15</button>'}
      <button class="btn sm ${over ? '' : 'primary'}" data-act="restSkip">${over ? 'OK' : 'Skip'}</button></div><i id="restBar"></i>`;
  }
  $('#restTime').textContent = label;
  $('#restBar').style.width = `${over ? 100 : Math.min(100, (r.end - Date.now()) / 10 / r.total)}%`;
}
setInterval(restTick, 250);
document.addEventListener('visibilitychange', () => { if (!document.hidden) restTick(); });

// What comes after set j of exercise i: the next unticked set there, else the first one left in the workout
function nextSetLabel(i) {
  const ex = S.active.exercises, order = [i, ...ex.map((_, k) => k).filter(k => k > i), ...ex.map((_, k) => k).filter(k => k < i)];
  for (const k of order) { const j = ex[k].sets.findIndex(s => !s.done); if (j >= 0) return `${ex[k].name}, set ${j + 1}`; }
  return '';
}
function toggleSet(i, j) {
  const e = S.active.exercises[i], st = e.sets[j], key = `${i}-${j}`;
  st.done = !st.done;
  if (!st.done) { if (S.active.rest && S.active.rest.key === key) restStop(); return commit(); }
  if (!num(st.reps)) { // sets without reps aren't saved, so start from the target
    const t = parseInt(e.reps, 10);
    if (t) st.reps = t; else toast('Enter the reps so this set is saved', 3000);
  }
  commit();
  const next = nextSetLabel(i);
  if (next) { unlockAudio(); restStart(e.rest == null ? S.settings.rest : e.rest, next, key); }
  else { restStop(); toast('All sets done. Tap Finish workout to save', 3000); }
}

/* ---------- actions ---------- */
Object.assign(ACTS, {
  favOpen: () => { favMeal = null; favSheet(); },
  favQuick: el => favLog(S.favs.find(x => x.id === el.dataset.id), defaultMeal()),
  favLogOne: el => favLog(S.favs.find(x => x.id === el.dataset.id), favMeal),
  favRemove: el => { const x = S.favs.find(y => y.id === el.dataset.id); if (x && favToggle(x.name)) favSheet(true); },
  favFood: el => {
    const f = S.foods.find(x => x.id === el.dataset.id);
    favToggle(f.name, () => ({ items: [{ name: f.name, cal: f.cal, p: f.p, c: f.c, f: f.f }] }));
  },
  favGroup: el => {
    const meal = el.dataset.m, list = S.foods.filter(f => f.date === foodDate && f.meal === meal);
    const name = (prompt('Name this meal', `My ${meal.toLowerCase()}`) || '').trim();
    if (!name) return;
    if (favFind(name)) return toast('You already have a favourite with that name', 3000);
    favToggle(name, () => ({ items: list.map(f => ({ name: f.name, cal: f.cal, p: f.p, c: f.c, f: f.f })) }));
  },
  favIdea: el => {
    const m = flow.result.meals[+el.dataset.i];
    favToggle(m.name, () => ({
      items: [{ name: m.name, cal: num(m.kcal), p: num(m.protein_g), c: num(m.carbs_g), f: num(m.fat_g) }],
      recipe: { mins: m.prep_minutes, ingredients: m.ingredients.map(x => ({ item: x.item, qty: x.qty })), steps: m.steps },
    }));
    renderFlow();
  },

  startSheet: () => startSheet(),
  startBuild: () => { closeSheet(); tab = 'workout'; ACTS.newPlan(); },
  startRandom: () => { closeSheet(); tab = 'workout'; wgo({ v: 'random' }); },
  saveStart: () => { const p = persistDraft(); if (p) startWorkout(p.name, p.items); },
  toggleSet: el => toggleSet(+el.dataset.i, +el.dataset.j),
  restAdj: el => {
    const r = S.active && S.active.rest; if (!r) return;
    r.end = Math.max(Date.now(), r.end + el.dataset.n * 1000);
    r.total = Math.max(r.total, Math.ceil((r.end - Date.now()) / 1000));
    save(); restTick();
  },
  restSkip: () => restStop(),
});
const setRest = (o, v) => { if (v === '') delete o.rest; else o.rest = +v; };
Object.assign(FIELDS, {
  favMeal: el => { favMeal = el.value; },
  restDefault: el => { S.settings.rest = +el.value; save(); if ($('#sheet').hidden) render(); },
  exRest: el => { setRest(S.active.exercises[+el.dataset.i], el.value); save(); },
  prest: el => setRest(draft.items[+el.dataset.i], el.value),
});
