'use strict';
/* AI features and the shopping list.
   AI calls go straight from the browser to the Claude API with the user's own key
   (official SDK in browser mode). The key is kept in its own localStorage entry so
   backups never contain it. Loaded after app.js and reuses its globals (S, ACTS, FIELDS…). */

const AI_STORE = 'fitlog.ai';
const SDK_URL = 'https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.16.0/+esm';
const AI_MODELS = {
  'claude-opus-5-5': { label: 'Claude Opus 5.5: best results, about 3–5¢ per request', in: 4, out: 20, search: 'web_search_20260209', fallbacks: true },
  'claude-haiku-5-5': { label: 'Claude Haiku 5.5: cheapest, under 1¢, less accurate', in: 0.1, out: 0.5, search: 'web_search_20250305', fallbacks: false },
};
const SEARCH_USD = 0.01; // web search: $10 per 1,000 searches
const MEAL_OPTS = MEALS;

function aiCfg() { try { return JSON.parse(localStorage.getItem(AI_STORE)) || {}; } catch (e) { return {}; } }
function setAiCfg(c) { localStorage.setItem(AI_STORE, JSON.stringify(c)); }
const aiReady = () => !!aiCfg().key;
const inr = n => '₹' + Math.round(n || 0).toLocaleString('en-IN');
const monthKey = (d = todayStr()) => d.slice(0, 7);

let Anthropic_ = null, aiClient_ = null, aiClientKey_ = null;
async function aiClient() {
  const c = aiCfg();
  if (!c.key) throw new Error('Add your Anthropic API key in Settings first.');
  if (!Anthropic_) Anthropic_ = (await import(SDK_URL)).default;
  if (!aiClient_ || aiClientKey_ !== c.key) {
    aiClient_ = new Anthropic_({ apiKey: c.key, dangerouslyAllowBrowser: true });
    aiClientKey_ = c.key;
  }
  return aiClient_;
}

function trackUsage(model, usage) {
  const c = aiCfg(), m = AI_MODELS[model] || AI_MODELS['claude-opus-5-5'];
  const inTok = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) * 1.25 + (usage.cache_read_input_tokens || 0) * 0.1;
  const usd = inTok * m.in / 1e6 + (usage.output_tokens || 0) * m.out / 1e6
    + ((usage.server_tool_use && usage.server_tool_use.web_search_requests) || 0) * SEARCH_USD;
  if (!c.usage || c.usage.month !== monthKey()) c.usage = { month: monthKey(), usd: 0, calls: 0 };
  c.usage.usd += usd; c.usage.calls += 1;
  setAiCfg(c);
}

function friendlyError(e) {
  const A = Anthropic_;
  if (A && e instanceof A.AuthenticationError) return 'Your API key was rejected. Check it in Settings.';
  if (A && e instanceof A.PermissionDeniedError) return 'This API key isn\'t allowed to use that model.';
  if (A && e instanceof A.RateLimitError) return 'Too many requests or out of credit. Check your Anthropic Console billing, then try again.';
  if (A && e instanceof A.APIConnectionError) return 'Couldn\'t reach the AI. Check your internet connection.';
  if (A && e instanceof A.APIError) return `The AI service returned an error (${e.status}). Try again in a moment.`;
  return e && e.message ? e.message : 'Something went wrong.';
}

/* One request that must come back as JSON. With web search on, the schema is described
   in the prompt instead (search results come back with citations, which strict JSON output
   doesn't allow), and the JSON is pulled out of the reply text. */
async function aiJSON({ system, content, schema, web = false, effort = 'medium' }) {
  const client = await aiClient();
  const model = aiCfg().model || 'claude-opus-5-5', m = AI_MODELS[model] || AI_MODELS['claude-opus-5-5'];
  const params = {
    model, max_tokens: 16000, system,
    messages: [{ role: 'user', content }],
    output_config: { effort },
  };
  if (m.fallbacks) { params.betas = ['server-side-fallback-2026-07-01']; params.fallbacks = 'default'; }
  if (web) {
    params.tools = [{ type: m.search, name: 'web_search', max_uses: 5 }];
    params.messages[0].content = [...(Array.isArray(content) ? content : [{ type: 'text', text: content }]),
      { type: 'text', text: 'When you have the answer, reply with ONLY one JSON object matching this JSON schema, no other text:\n' + JSON.stringify(schema) }];
  } else {
    params.output_config.format = { type: 'json_schema', schema };
  }
  let res;
  for (let turn = 0; turn < 4; turn++) {
    res = params.betas ? await client.beta.messages.create(params) : await client.messages.create(params);
    trackUsage(model, res.usage || {});
    if (res.stop_reason !== 'pause_turn') break;
    params.messages = [...params.messages, { role: 'assistant', content: res.content }]; // let a long web search continue
  }
  if (res.stop_reason === 'refusal') throw new Error('The AI declined this request. Try a different photo or wording.');
  if (res.stop_reason === 'max_tokens') throw new Error('The AI reply was cut off. Try again with fewer items.');
  const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('\n');
  try { return JSON.parse(web ? text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1) : text); }
  catch (e) { throw new Error('Couldn\'t read the AI reply. Please try again.'); }
}

/* ---------- prompts & schemas ---------- */
const AI_SYSTEM = `You are the nutrition assistant inside a personal fitness and diet app. The user lives in Mumbai, India, so think in Indian foods, Indian portion sizes and ingredients that are easy to buy in Mumbai, while respecting their stated preferences.
Be realistic and practical. Nutrition values are estimates: give your best single number for each, never ranges, and mention key assumptions briefly.
Never suggest foods that conflict with the user's diet type or the foods they avoid.`;

const obj = props => ({ type: 'object', properties: props, required: Object.keys(props), additionalProperties: false });
const NUTR = { kcal: { type: 'number' }, protein_g: { type: 'number' }, carbs_g: { type: 'number' }, fat_g: { type: 'number' } };
const PHOTO_SCHEMA = obj({
  meal_name: { type: 'string' },
  items: { type: 'array', items: obj({ name: { type: 'string' }, portion: { type: 'string' }, ...NUTR }) },
  confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
  notes: { type: 'string' },
});
const MEAL_SCHEMA = obj({
  name: { type: 'string' }, why: { type: 'string' }, prep_minutes: { type: 'integer' }, ...NUTR,
  ingredients: { type: 'array', items: obj({ item: { type: 'string' }, qty: { type: 'string' }, have: { type: 'boolean' } }) },
  steps: { type: 'array', items: { type: 'string' } },
});
const MEALS_SCHEMA = obj({ ingredients_seen: { type: 'array', items: { type: 'string' } }, meals: { type: 'array', items: MEAL_SCHEMA } });
const PRICE_SCHEMA = obj({ prices: { type: 'array', items: obj({ name: { type: 'string' }, price_inr: { type: 'number' }, source: { type: 'string' } }) } });
const LIST_SCHEMA = obj({
  items: { type: 'array', items: obj({ name: { type: 'string' }, qty: { type: 'string' }, price_inr: { type: 'number' }, category: { type: 'string' } }) },
  note: { type: 'string' },
});

function dietContext(meal) {
  const p = S.profile, s = S.settings, t = p ? calcTargets() : null, eaten = dayTotals(todayStr());
  const left = { cal: s.cal - eaten.cal, p: s.protein - eaten.p, c: s.carbs - eaten.c, f: s.fat - eaten.f };
  const recent = [...new Set([...S.foods].reverse().map(f => f.name))].slice(0, 15);
  const mt = t && meal ? mealTargets(t).find(m => m.m === meal) : null;
  return [
    p ? `Diet type: ${p.diet}. Foods to avoid: ${p.avoid || 'none'}. Cuisines they enjoy: ${p.cuisines || 'any'}. Goal: ${goalLine(t)}.` : 'No diet profile set.',
    `Daily targets: ${s.cal} kcal, ${s.protein} g protein, ${s.carbs} g carbs, ${s.fat} g fat.`,
    `Eaten so far today: ${Math.round(eaten.cal)} kcal, ${Math.round(eaten.p)} g protein, ${Math.round(eaten.c)} g carbs, ${Math.round(eaten.f)} g fat.`,
    `Left for today: ${Math.round(left.cal)} kcal, ${Math.round(left.p)} g protein, ${Math.round(left.c)} g carbs, ${Math.round(left.f)} g fat.`,
    mt ? `Target for ${meal}: about ${mt.cal} kcal and ${mt.p} g protein.` : '',
    recent.length ? `Foods they often log: ${recent.join(', ')}.` : '',
  ].filter(Boolean).join('\n');
}

/* ---------- images ---------- */
function imageToB64(file, max = 1280) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      const d = cv.toDataURL('image/jpeg', 0.82);
      resolve({ data: d.split(',')[1], preview: d });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Couldn\'t open that image.')); };
    img.src = url;
  });
}
const imgBlock = im => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: im.data } });

/* ---------- AI sheet flows ---------- */
let flow = null; // { kind: 'log'|'fridge'|'suggest'|'prices'|'list', imgs, note, meal, busy, error, result, ... }
const FLOW_TITLES = { log: 'Log a meal from a photo', fridge: 'Cook with what you have', suggest: 'Meal ideas', offline: 'Meal ideas', list: 'Build a shopping list' };
function startOffline(meal = defaultMeal(), why = '') {
  flow = { kind: 'offline', meal, imgs: [], why, result: { ingredients_seen: [], meals: offlineIdeas(meal) } };
  renderFlow(false);
}
const offlineBtn = () => '<button class="btn block" data-act="aiOffline" style="margin-top:8px">Show offline ideas instead</button>';

function mealSelect(cur) {
  return `<select data-field="aiMeal">${MEAL_OPTS.map(m => `<option ${m === cur ? 'selected' : ''}>${m}</option>`).join('')}</select>`;
}
function busyBox(msg) { return `<div class="aibusy"><span class="spin"></span>${esc(msg)}</div>`; }
function errBox() { return flow.error ? `<p class="tip err">${esc(flow.error)}</p>` : ''; }
const previews = () => flow.imgs && flow.imgs.length ? `<div class="previews">${flow.imgs.map(im => `<img src="${im.preview}" alt="">`).join('')}</div>` : '';

function renderFlow(keepScroll = true) {
  if (!flow) return;
  const f = flow;
  let html = '';
  if (f.kind === 'log') {
    html = previews();
    if (!f.result) {
      html += `<label class="field">Anything the photo doesn't show? (optional)<input data-field="aiNote" value="${esc(f.note || '')}" placeholder="e.g. cooked in ghee, 2 rotis, half eaten"></label>
        <label class="field">Meal${mealSelect(f.meal)}</label>
        ${errBox()}
        ${f.busy ? busyBox('Looking at your meal…') : '<button class="btn primary block" data-act="aiRunLog">Estimate nutrition</button>'}`;
    } else {
      const r = f.result, tot = r.items.reduce((a, it) => ({ k: a.k + num(it.kcal), p: a.p + num(it.protein_g), c: a.c + num(it.carbs_g), f: a.f + num(it.fat_g) }), { k: 0, p: 0, c: 0, f: 0 });
      html += `<p><b>${esc(r.meal_name)}</b> <span class="tag">${esc(r.confidence)} confidence</span></p>
        ${r.notes ? `<p class="muted small">${esc(r.notes)}</p>` : ''}
        <p class="muted small">Check the numbers and fix anything that looks off before logging.</p>
        ${r.items.map((it, i) => `
          <div class="airow">
            <div class="airow-top"><input data-field="aiItem" data-i="${i}" data-k="name" value="${esc(it.name)}" aria-label="Food name"><button class="icon" data-act="aiDropItem" data-i="${i}" aria-label="Remove">✕</button></div>
            <div class="muted small">${esc(it.portion)}</div>
            <div class="airow-nums">
              ${[['kcal', 'kcal'], ['protein_g', 'P g'], ['carbs_g', 'C g'], ['fat_g', 'F g']].map(([k, l]) =>
                `<label>${l}<input type="number" step="any" inputmode="decimal" data-field="aiItem" data-i="${i}" data-k="${k}" value="${Math.round(num(it[k]))}"></label>`).join('')}
            </div>
          </div>`).join('')}
        <p class="small"><b>Total:</b> ${Math.round(tot.k)} kcal · P ${Math.round(tot.p)} g · C ${Math.round(tot.c)} g · F ${Math.round(tot.f)} g</p>
        <label class="field">Log to${mealSelect(f.meal)}</label>
        <div class="row"><button class="btn primary grow" data-act="aiLogItems" ${r.items.length ? '' : 'disabled'}>Log ${r.items.length} item${r.items.length === 1 ? '' : 's'}</button><button class="btn" data-act="aiRetry">Redo</button></div>`;
    }
  } else if (f.kind === 'fridge' || f.kind === 'suggest' || f.kind === 'offline') {
    html = previews();
    if (f.kind === 'offline') {
      html += `${f.why ? `<p class="muted small">${esc(f.why)}</p>` : ''}
        <label class="field">For${mealSelect(f.meal)}</label>
        <p class="muted small">From the built-in list of home-style meals (no internet needed). ✓ = usually already in your kitchen.</p>
        ${f.result.meals.length ? '' : '<p class="muted">No saved meals match your diet and avoid list for this meal. Try another meal.</p>'}`;
    }
    if (!f.result) {
      html += `<label class="field">${f.kind === 'fridge' ? 'Anything else you have? (optional)' : 'Anything you feel like or want to avoid today? (optional)'}
          <input data-field="aiNote" value="${esc(f.note || '')}" placeholder="${f.kind === 'fridge' ? 'e.g. rice, dal, basic spices, curd' : 'e.g. something quick, high protein, no rice'}"></label>
        <label class="field">For${mealSelect(f.meal)}</label>
        ${errBox()}
        ${f.busy ? busyBox(f.kind === 'fridge' ? 'Checking your ingredients…' : 'Planning meals for you…') : `<button class="btn primary block" data-act="aiRunMeals">${f.kind === 'fridge' ? 'Suggest meals from these' : 'Suggest meals with AI'}</button>`}
        ${!f.busy && (f.error || f.kind === 'suggest') ? (f.error ? offlineBtn() : '<button class="btn block" data-act="aiOffline" style="margin-top:8px">Quick offline ideas (free)</button>') : ''}`;
    } else {
      const r = f.result;
      if (r.ingredients_seen && r.ingredients_seen.length) html += `<p class="small"><b>Spotted:</b> ${r.ingredients_seen.map(esc).join(', ')}</p>`;
      html += r.meals.map((m, i) => {
        const missing = m.ingredients.filter(x => !x.have);
        return `<div class="mealcard">
          <div class="head"><h3>${esc(m.name)}</h3><span class="muted small">${m.prep_minutes} min</span></div>
          <p class="small">${Math.round(m.kcal)} kcal · P ${Math.round(m.protein_g)} g · C ${Math.round(m.carbs_g)} g · F ${Math.round(m.fat_g)} g</p>
          <p class="muted small">${esc(m.why)}</p>
          <div class="small ingr">${m.ingredients.map(x => `<span class="${x.have ? 'have' : 'need'}">${x.have ? '✓' : '+'} ${esc(x.item)} <span class="muted">${esc(x.qty)}</span></span>`).join('')}</div>
          <details><summary class="small">How to make it</summary><ol class="steps small">${m.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></details>
          <div class="row"><button class="btn sm primary" data-act="aiLogMeal" data-i="${i}">Log as ${esc(f.meal)}</button>
            ${missing.length ? `<button class="btn sm" data-act="aiShopMissing" data-i="${i}">Add ${missing.length} to shopping list</button>` : ''}</div>
        </div>`;
      }).join('');
      html += f.kind === 'offline'
        ? `<button class="btn block" data-act="aiShuffle" style="margin-top:8px">Shuffle ideas</button>`
        : `<button class="btn block" data-act="aiRetry" style="margin-top:8px">Different ideas</button>`;
    }
  } else if (f.kind === 'list') {
    const left = shopBudgetLeft();
    if (!f.result) {
      html = `<p class="muted small">Builds a grocery list for your diet profile with estimated Mumbai prices${S.shop.budget ? `, keeping within the ${inr(left)} left in this month's budget` : ''}.</p>
        <label class="field">How many days?<select data-field="aiDays">${[3, 7, 14].map(d => `<option value="${d}" ${d === (f.days || 7) ? 'selected' : ''}>${d} days</option>`).join('')}</select></label>
        <label class="field">People eating<select data-field="aiPeople">${[1, 2, 3, 4].map(d => `<option ${d === (f.people || 1) ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
        <label class="field">Anything specific? (optional)<input data-field="aiNote" value="${esc(f.note || '')}" placeholder="e.g. already have rice and atta, prefer DMart"></label>
        ${errBox()}
        ${f.busy ? busyBox('Building your list…') : '<button class="btn primary block" data-act="aiRunList">Build list</button>'}`;
    } else {
      const r = f.result, total = r.items.reduce((a, x) => a + num(x.price_inr), 0);
      html = `<p class="small"><b>${r.items.length} items · about ${inr(total)}</b>${S.shop.budget ? ` · ${inr(left)} left in budget` : ''}</p>
        ${r.note ? `<p class="muted small">${esc(r.note)}</p>` : ''}
        ${r.items.map((x, i) => `<div class="item"><div class="grow">${esc(x.name)} <span class="muted small">${esc(x.qty)} · ${esc(x.category)}</span></div><span class="small">${inr(x.price_inr)}</span><button class="icon" data-act="aiDropListItem" data-i="${i}" aria-label="Remove">✕</button></div>`).join('')}
        <div class="row" style="margin-top:8px"><button class="btn primary grow" data-act="aiAddList">Add all to shopping list</button><button class="btn" data-act="aiRetry">Redo</button></div>`;
    }
  }
  showSheet(FLOW_TITLES[f.kind], html, keepScroll);
}

function startFlow(kind, extra = {}) {
  if (!aiReady()) { toast('Add your API key in Settings first'); return; }
  flow = { kind, meal: defaultMeal(), note: '', imgs: [], ...extra };
  renderFlow(false);
}
async function runFlow(fn) {
  flow.busy = true; flow.error = ''; renderFlow();
  const mine = flow;
  try { const r = await fn(); if (flow === mine) { flow.result = r; } }
  catch (e) { if (flow === mine) flow.error = friendlyError(e); }
  if (flow === mine) { flow.busy = false; if (!$('#sheet').hidden) renderFlow(); }
}

/* ---------- shopping list ---------- */
const UNIT_RE = /([\d.]+)\s*(kg|g|gm|gms|l|ltr|litre|liter|ml|pcs?|pieces?|dozen|pack|packet|bunch)?/i;
function perUnit(qty, price) {
  const m = UNIT_RE.exec(qty || ''); if (!m || !num(m[1]) || !price) return null;
  let n = num(m[1]), u = (m[2] || 'pc').toLowerCase();
  if (/^(g|gm|gms)$/.test(u)) { n /= 1000; u = 'kg'; } else if (u === 'ml') { n /= 1000; u = 'L'; }
  else if (/^(l|ltr|litre|liter)$/.test(u)) u = 'L'; else if (u === 'dozen') { n *= 12; u = 'pc'; } else if (/^(pcs?|pieces?)$/.test(u)) u = 'pc';
  return { v: price / n, u };
}
const shopSpent = (m = monthKey()) => S.shop.history.filter(h => h.date.slice(0, 7) === m).reduce((a, h) => a + num(h.price), 0);
const shopBudgetLeft = () => Math.max(0, num(S.shop.budget) - shopSpent());
function priceStats(name) {
  const hs = S.shop.history.filter(h => h.name.toLowerCase() === name.toLowerCase()).sort((a, b) => a.date.localeCompare(b.date));
  if (!hs.length) return null;
  const last = hs[hs.length - 1], lu = perUnit(last.qty, last.price);
  const prev = [...hs].reverse().slice(1).find(h => { const pu = perUnit(h.qty, h.price); return pu && lu && pu.u === lu.u; });
  const pu = prev && perUnit(prev.qty, prev.price);
  return { hs, last, lu, change: lu && pu ? (lu.v - pu.v) / pu.v * 100 : null };
}

function shopView() {
  const sh = S.shop, spent = shopSpent(), open = sh.items, estOpen = open.reduce((a, x) => a + num(x.est), 0);
  const month = new Date().toLocaleDateString(undefined, { month: 'long' });
  const boughtThisMonth = sh.history.filter(h => h.date.slice(0, 7) === monthKey()).slice().reverse();
  const tracked = [...new Set(sh.history.map(h => h.name.toLowerCase()))].map(n => priceStats(n)).filter(Boolean)
    .sort((a, b) => b.last.date.localeCompare(a.last.date));
  const ai = aiReady();
  return `
  <section class="card">
    <div class="head"><h2>${month} budget</h2><button class="btn sm" data-act="shopBudget">${sh.budget ? 'Edit' : 'Set budget'}</button></div>
    ${sh.budget ? `${bar('Spent', spent, sh.budget, '').replace(/(\d[\d,]*) \/ (\d[\d,]*)/, () => `${inr(spent)} / ${inr(sh.budget)}`)}
      <p class="small"><b>${inr(Math.max(0, sh.budget - spent))}</b> left this month${estOpen ? ` · list still to buy ≈ <b>${inr(estOpen)}</b>` : ''}</p>
      ${estOpen > sh.budget - spent ? '<p class="tip err">Your list costs more than what\'s left in the budget.</p>' : ''}`
      : `<p class="muted small">Set a monthly grocery budget to track spending. Spent so far in ${month}: ${inr(spent)}.</p>`}
  </section>
  <form data-form="shopAdd" class="card grid">
    <input class="s6" name="sname" list="shoplist" placeholder="Item (e.g. Paneer)" autocomplete="off" required>
    <input class="s3" name="sqty" placeholder="Qty (e.g. 200 g)">
    <input class="s3" name="sest" type="number" step="any" inputmode="decimal" placeholder="Est. ₹ (optional)">
    <button class="btn primary s6">Add to list</button>
  </form>
  <datalist id="shoplist">${[...new Set(sh.history.map(h => h.name))].map(n => `<option value="${esc(n)}">`).join('')}</datalist>
  ${ai ? `<section class="card">
    <h2>AI help</h2>
    <div class="row">
      <button class="btn" data-act="aiPrices" ${open.length ? '' : 'disabled'}>💰 Estimate Mumbai prices</button>
      <button class="btn" data-act="aiList">🗓️ Build a list for my diet</button>
    </div>
    <label class="check"><input type="checkbox" data-field="aiWeb" ${aiCfg().web ? 'checked' : ''}> Search grocery sites for today's prices (slower, adds about 5–20¢)</label>
    <p class="muted small">Without search, prices are the AI's typical Mumbai estimates and can be out of date. The prices you actually pay are tracked below and are the most reliable.</p>
  </section>` : `<p class="muted small center">Add your API key in Settings to get AI price estimates and diet-based shopping lists.</p>`}
  <section class="card">
    <div class="head"><h2>To buy</h2><span class="muted small">${open.length} items${estOpen ? ` · ≈ ${inr(estOpen)}` : ''}</span></div>
    ${open.length ? open.map(x => {
      const st = priceStats(x.name);
      return `<div class="item">
        <button class="check sm" data-act="shopBuy" data-id="${x.id}" aria-label="Mark ${esc(x.name)} bought"></button>
        <div class="grow">${esc(x.name)} <span class="muted small">${esc(x.qty || '')}</span>
          <div class="muted small">${x.est ? `≈ ${inr(x.est)}${x.src ? ` · ${esc(x.src)}` : ''}` : 'no price yet'}${st ? ` · last paid ${inr(st.last.price)}${st.last.qty ? ` for ${esc(st.last.qty)}` : ''}` : ''}</div></div>
        <button class="icon" data-act="shopDel" data-id="${x.id}" aria-label="Remove">✕</button>
      </div>`;
    }).join('') : '<p class="muted">Your list is empty.</p>'}
  </section>
  ${boughtThisMonth.length ? `<section class="card">
    <div class="head"><h2>Bought this month</h2><span class="muted small">${inr(spent)}</span></div>
    ${boughtThisMonth.slice(0, 30).map(h => `<div class="item"><div class="grow">${esc(h.name)} <span class="muted small">${esc(h.qty || '')}</span><div class="muted small">${fmtDate(h.date)}${h.store ? ` · ${esc(h.store)}` : ''}</div></div><span class="small">${inr(h.price)}</span></div>`).join('')}
  </section>` : ''}
  ${tracked.length ? `<section class="card">
    <h2>Price tracker</h2>
    <p class="muted small">What you've paid, per kg, litre or piece, and how it changed since last time.</p>
    ${tracked.map(t => `<div class="item clickable" data-act="shopHistory" data-name="${esc(t.last.name)}">
      <div class="grow"><b>${esc(t.last.name)}</b><div class="muted small">${t.hs.length} purchase${t.hs.length > 1 ? 's' : ''} · last ${fmtDate(t.last.date)}</div></div>
      <span class="small">${t.lu ? `${inr(t.lu.v)}/${t.lu.u}` : inr(t.last.price)}${t.change !== null && Math.abs(t.change) >= 1 ? ` <span class="${t.change > 0 ? 'up' : 'down'}">${t.change > 0 ? '▲' : '▼'}${Math.abs(Math.round(t.change))}%</span>` : ''}</span>
    </div>`).join('')}
  </section>` : ''}`;
}

function buySheet(item) {
  const stores = [...new Set(S.shop.history.map(h => h.store).filter(Boolean))];
  showSheet(`Bought ${item.name}`, `
    <form data-form="shopBought" data-id="${item.id}" class="grid">
      <label class="field s3">Price paid (₹)<input name="price" type="number" step="any" inputmode="decimal" value="${item.est ? Math.round(item.est) : ''}" required></label>
      <label class="field s3">Quantity<input name="qty" value="${esc(item.qty || '')}" placeholder="e.g. 1 kg"></label>
      <label class="field s6">Store (optional)<input name="store" list="storelist" placeholder="e.g. DMart, Blinkit, local market"></label>
      <datalist id="storelist">${stores.map(s => `<option value="${esc(s)}">`).join('')}</datalist>
      <button class="btn primary s6">Save purchase</button>
    </form>`);
}
function historySheet(name) {
  const st = priceStats(name); if (!st) return;
  const pts = st.hs.map(h => ({ x: h.date, y: (perUnit(h.qty, h.price) || {}).v })).filter(p => p.y && (perUnit(st.last.qty, 1) || {}).u);
  showSheet(name, `
    ${pts.length > 1 ? lineChart(pts.map(p => ({ x: p.x, y: Math.round(p.y) }))) : ''}
    ${[...st.hs].reverse().map(h => { const pu = perUnit(h.qty, h.price); return `<div class="item"><div class="grow">${inr(h.price)} <span class="muted small">${esc(h.qty || '')}</span><div class="muted small">${fmtDate(h.date)}${h.store ? ` · ${esc(h.store)}` : ''}</div></div><span class="small muted">${pu ? `${inr(pu.v)}/${pu.u}` : ''}</span></div>`; }).join('')}`);
}

/* ---------- views used by app.js ---------- */
function aiFoodCard() {
  const ready = aiReady();
  return `<section class="card">
    <div class="aibtns">
      <button class="tile" data-act="${ready ? 'aiPhotoLog' : 'aiNeedKey'}"><span class="ti">📷</span>Log from photo</button>
      <button class="tile" data-act="${ready ? 'aiFridge' : 'aiNeedKey'}"><span class="ti">🧊</span>Cook with what I have</button>
      <button class="tile" data-act="aiSuggest"><span class="ti">✨</span>Meal ideas</button>
      <button class="tile" data-act="openShop"><span class="ti">🛒</span>Shopping list${S.shop.items.length ? ` (${S.shop.items.length})` : ''}</button>
    </div>
    ${ready ? '' : '<p class="muted small" style="margin:8px 0 0">📷 and 🧊 need AI: add your Anthropic API key in Settings. ✨ Meal ideas works offline from a built-in list.</p>'}
    <input id="photoLogFile" type="file" accept="image/*" hidden>
    <input id="fridgeFile" type="file" accept="image/*" multiple hidden>
  </section>`;
}
function aiSettingsCard() {
  const c = aiCfg(), u = c.usage && c.usage.month === monthKey() ? c.usage : { usd: 0, calls: 0 };
  return `<form data-form="aiSettings" class="card">
    <h2>AI assistant</h2>
    <p class="muted small">Powers photo logging, meal ideas and shopping-list prices. Get a key at console.anthropic.com (API keys), and set a monthly spend limit there.</p>
    <label class="field">Anthropic API key<input name="key" type="password" autocomplete="off" value="${esc(c.key || '')}" placeholder="sk-ant-…"></label>
    <label class="field">Model<select name="model">${Object.entries(AI_MODELS).map(([id, m]) => `<option value="${id}" ${id === (c.model || 'claude-opus-5-5') ? 'selected' : ''}>${m.label}</option>`).join('')}</select></label>
    <div class="row" style="margin-top:8px"><button class="btn primary">Save</button>${c.key ? '<button type="button" class="btn" data-act="aiTest">Test key</button><button type="button" class="btn danger" data-act="aiForget">Remove key</button>' : ''}</div>
    <p class="small">This month: ${u.calls} request${u.calls === 1 ? '' : 's'}, about $${u.usd.toFixed(2)}.</p>
    <p class="muted small">Your key stays on this device only and is never included in backups. Photos and your diet details are sent to Anthropic to get answers.</p>
  </form>`;
}

/* ---------- actions ---------- */
Object.assign(ACTS, {
  aiNeedKey: () => { toast('Add your API key in Settings to use AI'); },
  openShop: () => { fv = 'shop'; render(); window.scrollTo(0, 0); },
  aiPhotoLog: () => { $('#photoLogFile').value = ''; $('#photoLogFile').click(); },
  aiFridge: () => { $('#fridgeFile').value = ''; $('#fridgeFile').click(); },
  aiSuggest: () => {
    if (!navigator.onLine) return startOffline(defaultMeal(), 'You\'re offline, so here are ideas from the built-in list.');
    if (!aiReady()) return startOffline(defaultMeal(), 'Add an API key in Settings for AI ideas tailored to your day. Meanwhile, here are home-style options.');
    startFlow('suggest');
  },
  aiOffline: () => startOffline(flow ? flow.meal : defaultMeal()),
  aiShuffle: () => {
    const shown = flow.result.meals.map(x => x.name);
    let next = offlineIdeas(flow.meal, 3, shown);
    if (!next.length) next = offlineIdeas(flow.meal, 3); // pool exhausted: start over
    flow.result.meals = next; renderFlow();
  },
  aiList: () => startFlow('list', { days: 7, people: 1 }),
  aiRetry: () => { flow.result = null; flow.error = ''; renderFlow(); },
  aiDropItem: el => { flow.result.items.splice(+el.dataset.i, 1); renderFlow(); },
  aiDropListItem: el => { flow.result.items.splice(+el.dataset.i, 1); renderFlow(); },

  aiRunLog: () => runFlow(() => aiJSON({
    system: AI_SYSTEM, schema: PHOTO_SCHEMA,
    content: [...flow.imgs.map(imgBlock), { type: 'text', text:
      `Identify each food and drink in this photo and estimate its portion and nutrition for the whole portion shown.${flow.note ? `\nThe user adds: ${flow.note}` : ''}\nList each distinct item separately (e.g. rice, dal, sabzi, roti) so they can edit them.` }],
  })),
  aiRunMeals: () => runFlow(() => aiJSON({
    system: AI_SYSTEM, schema: MEALS_SCHEMA,
    content: [...flow.imgs.map(imgBlock), { type: 'text', text: [
      dietContext(flow.meal),
      flow.kind === 'fridge'
        ? `The photo${flow.imgs.length > 1 ? 's show' : ' shows'} ingredients they have. List what you can see in ingredients_seen, then suggest 3 healthy ${flow.meal.toLowerCase()} options that mainly use those ingredients plus common Indian pantry staples. Mark have=true for ingredients seen or mentioned, false for anything they'd need to buy.`
        : `Suggest 3 healthy ${flow.meal.toLowerCase()} options. Leave ingredients_seen empty. Mark have=true only for common Indian pantry staples (oil, salt, spices, onion, tomato, rice, atta, dal); everything else have=false.`,
      'Each meal should fit the target for this meal and help them hit their remaining protein. Keep steps short and practical for a home kitchen.',
      flow.note ? `They add: ${flow.note}` : '',
    ].filter(Boolean).join('\n') }],
  })),
  aiRunList: () => runFlow(() => aiJSON({
    system: AI_SYSTEM, schema: LIST_SCHEMA, web: !!aiCfg().web,
    content: [
      dietContext(),
      `Build a grocery shopping list for ${flow.days} days for ${flow.people} ${flow.people > 1 ? 'people' : 'person'} that supports this diet and goal, mostly whole foods and good protein sources.`,
      S.shop.budget ? `They have ${inr(shopBudgetLeft())} left in this month's grocery budget; keep the total comfortably under it.` : '',
      'For each item give a practical quantity to buy (e.g. "1 kg", "500 g", "12 pcs", "1 L") and the estimated total price in rupees for that quantity at typical Mumbai prices (supermarket or quick-commerce like DMart, BigBasket, Blinkit). Category is e.g. Vegetables, Fruit, Dairy, Protein, Grains, Pantry.',
      aiCfg().web ? 'Search current Mumbai grocery prices for the main items before answering.' : '',
      flow.note ? `They add: ${flow.note}` : '',
    ].filter(Boolean).join('\n'),
  })),
  aiPrices: async () => {
    const items = S.shop.items; if (!items.length) return;
    const web = !!aiCfg().web;
    toast(web ? 'Searching current prices… this can take a minute' : 'Estimating prices…');
    const paid = S.shop.history.slice(-20).map(h => `${h.name} ${h.qty || ''}: ₹${h.price} (${h.date}${h.store ? ', ' + h.store : ''})`);
    try {
      const r = await aiJSON({
        system: AI_SYSTEM, schema: PRICE_SCHEMA, web,
        content: [
          'Estimate the current retail price in Mumbai, in rupees, for each item at the quantity given (if no quantity, assume a typical pack size and say so in source). Return the prices in the same order as the list.',
          web ? 'Search Mumbai grocery and quick-commerce sites (e.g. BigBasket, Blinkit, Zepto, JioMart, DMart) for current prices. In source, name the site.' : 'In source, write "AI estimate" plus any assumption.',
          'Items:\n' + items.map((x, i) => `${i + 1}. ${x.name}${x.qty ? ' — ' + x.qty : ''}`).join('\n'),
          paid.length ? 'For reference, recent prices this user actually paid:\n' + paid.join('\n') : '',
        ].filter(Boolean).join('\n'),
      });
      r.prices.forEach((p, i) => { const x = items[i]; if (x && num(p.price_inr) > 0) { x.est = Math.round(num(p.price_inr)); x.src = p.source; } });
      commit(); toast('Prices updated');
    } catch (e) { toast(friendlyError(e)); }
  },
  aiAddList: () => {
    flow.result.items.forEach(x => S.shop.items.push({ id: uid(), name: x.name, qty: x.qty, est: Math.round(num(x.price_inr)), src: 'AI estimate', added: todayStr() }));
    const n = flow.result.items.length; flow = null; closeSheet(); commit(); toast(`Added ${n} items`);
  },
  aiLogItems: () => {
    const meal = flow.meal;
    flow.result.items.forEach(it => S.foods.push({ id: uid(), date: foodDate, meal, name: it.name, cal: num(it.kcal), p: num(it.protein_g), c: num(it.carbs_g), f: num(it.fat_g) }));
    const n = flow.result.items.length; flow = null; closeSheet(); commit(); toast(`Logged ${n} item${n === 1 ? '' : 's'} to ${meal}`);
  },
  aiLogMeal: el => {
    const m = flow.result.meals[+el.dataset.i];
    S.foods.push({ id: uid(), date: foodDate, meal: flow.meal, name: m.name, cal: num(m.kcal), p: num(m.protein_g), c: num(m.carbs_g), f: num(m.fat_g) });
    commit(); toast(`Logged ${m.name}`);
  },
  aiShopMissing: el => {
    const m = flow.result.meals[+el.dataset.i];
    const have = new Set(S.shop.items.map(x => x.name.toLowerCase()));
    const add = m.ingredients.filter(x => !x.have && !have.has(x.item.toLowerCase()));
    add.forEach(x => S.shop.items.push({ id: uid(), name: x.item, qty: x.qty, est: 0, added: todayStr() }));
    save(); toast(add.length ? `Added ${add.length} to your shopping list` : 'Already on your list');
  },
  aiTest: async () => {
    toast('Testing key…');
    try {
      const client = await aiClient(), c = aiCfg();
      const res = await client.messages.create({ model: c.model || 'claude-opus-5-5', max_tokens: 64, output_config: { effort: 'low' }, messages: [{ role: 'user', content: 'Reply with just: OK' }] });
      trackUsage(res.model, res.usage || {});
      toast('Key works ✓'); render();
    } catch (e) { toast(friendlyError(e)); }
  },
  aiForget: () => {
    if (!confirm('Remove your API key from this device?')) return;
    const c = aiCfg(); delete c.key; setAiCfg(c); aiClient_ = null; render(); toast('Key removed');
  },

  shopBudget: () => {
    const v = prompt('Monthly grocery budget in ₹', S.shop.budget || '');
    if (v === null) return;
    S.shop.budget = Math.max(0, Math.round(num(v))); commit();
  },
  shopDel: el => { S.shop.items = S.shop.items.filter(x => x.id !== el.dataset.id); commit(); },
  shopBuy: el => { const it = S.shop.items.find(x => x.id === el.dataset.id); if (it) buySheet(it); },
  shopHistory: el => historySheet(el.dataset.name),
});

Object.assign(FORMS, {
  shopAdd: f => {
    const el = f.elements, name = el.sname.value.trim(); if (!name) return;
    const name2 = S.shop.history.find(h => h.name.toLowerCase() === name.toLowerCase())?.name || name;
    S.shop.items.push({ id: uid(), name: name2, qty: el.sqty.value.trim(), est: Math.round(num(el.sest.value)), added: todayStr() });
    commit(); toast('Added');
    setTimeout(() => $('[name=sname]')?.focus(), 0);
  },
  shopBought: f => {
    const el = f.elements, it = S.shop.items.find(x => x.id === f.dataset.id); if (!it) return;
    S.shop.history.push({ name: it.name, qty: el.qty.value.trim(), price: num(el.price.value), store: el.store.value.trim(), date: todayStr() });
    S.shop.items = S.shop.items.filter(x => x.id !== it.id);
    closeSheet(); commit(); toast(`${it.name}: ${inr(num(el.price.value))} saved`);
  },
  aiSettings: f => {
    const el = f.elements, c = aiCfg();
    c.key = el.key.value.trim(); c.model = el.model.value;
    if (c.key && !/^sk-ant-/.test(c.key)) toast('That doesn\'t look like an Anthropic key (they start with sk-ant-)');
    setAiCfg(c); aiClient_ = null; render(); if (c.key) toast('AI settings saved');
  },
});

Object.assign(FIELDS, {
  aiNote: el => { flow.note = el.value; },
  aiMeal: el => {
    flow.meal = el.value;
    if (flow.kind === 'offline') flow.result.meals = offlineIdeas(flow.meal);
    if (flow.result && flow.kind !== 'log') renderFlow();
  },
  aiDays: el => { flow.days = +el.value; },
  aiPeople: el => { flow.people = +el.value; },
  aiItem: el => { const it = flow.result.items[+el.dataset.i]; it[el.dataset.k] = el.dataset.k === 'name' ? el.value : num(el.value); },
  aiWeb: el => { const c = aiCfg(); c.web = el.checked; setAiCfg(c); },
});

document.addEventListener('change', async e => {
  const el = e.target;
  if (el.id !== 'photoLogFile' && el.id !== 'fridgeFile') return;
  const files = [...el.files].slice(0, 4); if (!files.length) return;
  try {
    const imgs = await Promise.all(files.map(f => imageToB64(f)));
    startFlow(el.id === 'photoLogFile' ? 'log' : 'fridge', { imgs });
  } catch (err) { toast(err.message); }
});
