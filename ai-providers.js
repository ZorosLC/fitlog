'use strict';
/* AI providers: Claude, Google Gemini, or any OpenAI-style service.
   The browser calls the chosen provider directly with the user's own key. Keys live in their
   own localStorage entry (one per provider) so backups never contain them.
   aiJSON() is the single entry point: it takes Claude-style content blocks and returns parsed JSON. */

const AI_STORE = 'fitlog.ai';
const SDK_URL = 'https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.16.0/+esm';
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/';
const LEVELS_AI = { low: 'Low: fastest, uses the least', medium: 'Medium: good balance', high: 'High: most careful, slowest' };
const flashHike = () => todayStr() >= '2027-01-01'; // Google doubles the 3.8 Flash paid price on this date

// in/out: USD per million tokens (for the usage estimate only)
const PROVIDERS = {
  gemini: {
    name: 'Google Gemini', who: 'Google', keyHint: 'Paste your Gemini key', keyUrl: 'https://aistudio.google.com/api-keys',
    help: 'Free keys work at all three levels, with daily limits set by Google.',
    privacy: 'On a free key, Google may use what you send (photos, diet details) to improve its products. Paid keys are excluded.',
    levels: {
      low: { model: 'gemini-3.5-flash-lite', think: 'LOW', in: 0.3, out: 2.5 },
      medium: { model: 'gemini-3.8-flash', think: 'MEDIUM', get in() { return flashHike() ? 1.5 : 0.75; }, get out() { return flashHike() ? 7.5 : 3.75; } },
      high: { model: 'gemini-4-hydrogen', think: 'HIGH', in: 1.5, out: 7.5 },
    },
  },
  claude: {
    name: 'Claude (Anthropic)', who: 'Anthropic', keyHint: 'sk-ant-…', keyUrl: 'https://console.anthropic.com/settings/keys',
    help: 'Paid. Set a monthly spend limit in the Console.',
    privacy: '',
    levels: {
      low: { model: 'claude-haiku-5-5', effort: 'medium', in: 0.1, out: 0.5, search: 'web_search_20250305', fallbacks: false },
      medium: { model: 'claude-sonnet-5-5', effort: 'medium', in: 2, out: 10, search: 'web_search_20260209', fallbacks: true },
      high: { model: 'claude-opus-5-5', effort: 'high', in: 4, out: 20, search: 'web_search_20260209', fallbacks: true },
    },
  },
  custom: {
    name: 'Other (OpenAI-style)', who: 'the service you entered', keyHint: 'API key', keyUrl: '',
    help: 'For OpenAI, Groq, OpenRouter and similar. Use a model that accepts images if you want photo features.',
    privacy: '', levels: null,
  },
};
const CUSTOM_PRESETS = { OpenAI: 'https://api.openai.com/v1', Groq: 'https://api.groq.com/openai/v1', OpenRouter: 'https://openrouter.ai/api/v1' };

/* ---------- settings ---------- */
function aiCfg() {
  let c;
  try { c = JSON.parse(localStorage.getItem(AI_STORE)) || {}; } catch (e) { c = {}; }
  if (!c.keys) { // first version stored a single Claude key and a model name
    c.keys = {};
    if (c.key) { c.keys.claude = c.key; c.provider = 'claude'; c.level = c.model === 'claude-haiku-5-5' ? 'low' : 'high'; }
    delete c.key; delete c.model; delete c.usage;
  }
  if (!PROVIDERS[c.provider]) c.provider = 'gemini';
  if (!LEVELS_AI[c.level]) c.level = 'medium';
  c.custom = c.custom || { url: '', model: '' };
  return c;
}
function setAiCfg(c) { localStorage.setItem(AI_STORE, JSON.stringify(c)); }
function aiReady() {
  const c = aiCfg();
  return !!c.keys[c.provider] && (c.provider !== 'custom' || !!(c.custom.url && c.custom.model));
}
const aiName = () => PROVIDERS[aiCfg().provider].name;
// Live price search exists only for Gemini and Claude
const aiCanSearch = () => aiCfg().provider !== 'custom';

function trackUsage(provider, lv, inTok, outTok, extraUsd = 0) {
  const c = aiCfg(), month = todayStr().slice(0, 7);
  if (!c.usage || c.usage.month !== month) c.usage = { month, by: {} };
  const u = c.usage.by[provider] = c.usage.by[provider] || { calls: 0, usd: 0 };
  u.calls += 1;
  if (lv) u.usd += (inTok || 0) * lv.in / 1e6 + (outTok || 0) * lv.out / 1e6 + extraUsd;
  setAiCfg(c);
}
function usageLine() {
  const c = aiCfg(), u = c.usage && c.usage.month === todayStr().slice(0, 7) && c.usage.by[c.provider] || { calls: 0, usd: 0 };
  const n = `This month: ${u.calls} request${u.calls === 1 ? '' : 's'}`;
  if (c.provider === 'custom') return n + '.';
  const usd = '$' + u.usd.toFixed(2);
  return c.provider === 'gemini' ? `${n}. Free on a free key; about ${usd} if your key has billing on.` : `${n}, about ${usd}.`;
}

/* ---------- errors ---------- */
class AiError extends Error { constructor(msg, status) { super(msg); this.status = status; } }
function friendlyError(e) {
  const c = aiCfg(), who = PROVIDERS[c.provider].name, s = e && e.status;
  if (e instanceof AiError && !s) return e.message;
  const text = String(e && e.message || '');
  if (s === 401 || /api[_ ]key[_ ](not[_ ]valid|invalid)/i.test(text)) return `${who} rejected your API key. Check it in Settings.`;
  if (s === 402) return `Your ${who} account is out of credit.`;
  if (s === 403) return `Your key isn't allowed to use this ${who} model. Try another level in Settings.`;
  if (s === 404) return `${who} couldn't find that model. Try another level or model name in Settings.`;
  if (s === 413) return 'Those photos are too large. Try fewer.';
  if (s === 429) return `You've hit ${who}'s request limit or run out of credit. Wait a bit, or try another level in Settings.`;
  if (s >= 500) return `${who} is busy right now. Try again in a moment.`;
  if (s) return `${who} returned an error (${s}): ${text.slice(0, 160)}`;
  if (e instanceof TypeError || (e && e.name === 'APIConnectionError')) return `Couldn't reach ${who}. Check your internet connection.`;
  return text || 'Something went wrong.';
}

/* ---------- helpers ---------- */
const asBlocks = content => Array.isArray(content) ? content : [{ type: 'text', text: content }];
const schemaNote = schema => 'Reply with ONLY one JSON object matching this JSON schema, no other text:\n' + JSON.stringify(schema);
function parseJSON(text) {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  try { return JSON.parse(text.slice(a, b + 1)); } catch (e) { throw new AiError('Couldn\'t read the AI reply. Please try again.'); }
}
async function postJSON(url, headers, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = data && (Array.isArray(data) ? data[0] && data[0].error : data.error);
    throw new AiError((err && err.message) || res.statusText || 'Request failed', res.status);
  }
  return data;
}

/* ---------- Gemini ---------- */
async function geminiJSON(c, { system, content, schema, web }) {
  const lv = PROVIDERS.gemini.levels[c.level];
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: asBlocks(content).map(b => b.type === 'image'
      ? { inlineData: { mimeType: b.source.media_type, data: b.source.data } } : { text: b.text }) }],
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, maxOutputTokens: 16000, thinkingConfig: { thinkingLevel: lv.think } },
  };
  if (web) body.tools = [{ googleSearch: {} }];
  const res = await postJSON(`${GEMINI_URL}${lv.model}:generateContent`, { 'x-goog-api-key': c.keys.gemini }, body);
  const u = res.usageMetadata || {};
  trackUsage('gemini', lv, (u.promptTokenCount || 0) + (u.toolUsePromptTokenCount || 0), (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0));
  const cand = res.candidates && res.candidates[0];
  if (!cand || (res.promptFeedback && res.promptFeedback.blockReason)) throw new AiError('Gemini declined this request. Try a different photo or wording.');
  if (cand.finishReason === 'MAX_TOKENS') throw new AiError('The AI reply was cut off. Try again with fewer items.');
  const text = ((cand.content && cand.content.parts) || []).filter(p => p.text && !p.thought).map(p => p.text).join('');
  if (!text) throw new AiError('Gemini declined this request. Try a different photo or wording.');
  return parseJSON(text);
}

/* ---------- Claude (official SDK, loaded on first use) ---------- */
let Anthropic_ = null;
async function claudeJSON(c, { system, content, schema, web }) {
  if (!Anthropic_) Anthropic_ = (await import(SDK_URL)).default;
  const client = new Anthropic_({ apiKey: c.keys.claude, dangerouslyAllowBrowser: true });
  const lv = PROVIDERS.claude.levels[c.level];
  const params = { model: lv.model, max_tokens: 16000, system, messages: [{ role: 'user', content: asBlocks(content) }], output_config: { effort: lv.effort } };
  if (lv.fallbacks) { params.betas = ['server-side-fallback-2026-07-01']; params.fallbacks = 'default'; }
  if (web) { // search replies carry citations, which strict JSON output doesn't allow
    params.tools = [{ type: lv.search, name: 'web_search', max_uses: 5 }];
    params.messages[0].content.push({ type: 'text', text: schemaNote(schema) });
  } else params.output_config.format = { type: 'json_schema', schema };
  let res;
  for (let turn = 0; turn < 4; turn++) {
    res = params.betas ? await client.beta.messages.create(params) : await client.messages.create(params);
    const u = res.usage || {};
    trackUsage('claude', lv, (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) * 1.25 + (u.cache_read_input_tokens || 0) * 0.1,
      u.output_tokens, ((u.server_tool_use && u.server_tool_use.web_search_requests) || 0) * 0.01);
    if (res.stop_reason !== 'pause_turn') break;
    params.messages = [...params.messages, { role: 'assistant', content: res.content }]; // let a long search continue
  }
  if (res.stop_reason === 'refusal') throw new AiError('The AI declined this request. Try a different photo or wording.');
  if (res.stop_reason === 'max_tokens') throw new AiError('The AI reply was cut off. Try again with fewer items.');
  return parseJSON(res.content.filter(b => b.type === 'text').map(b => b.text).join('\n'));
}

/* ---------- OpenAI-style services ---------- */
async function customJSON(c, { system, content, schema }) {
  const res = await postJSON(c.custom.url.replace(/\/+$/, '') + '/chat/completions', { authorization: 'Bearer ' + c.keys.custom }, {
    model: c.custom.model,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system + '\n' + schemaNote(schema) },
      { role: 'user', content: asBlocks(content).map(b => b.type === 'image'
        ? { type: 'image_url', image_url: { url: `data:${b.source.media_type};base64,${b.source.data}` } } : { type: 'text', text: b.text }) },
    ],
  });
  trackUsage('custom', null);
  const ch = res.choices && res.choices[0];
  if (ch && ch.finish_reason === 'length') throw new AiError('The AI reply was cut off. Try again with fewer items.');
  return parseJSON((ch && ch.message && ch.message.content) || '');
}

/* ---------- entry points ---------- */
async function aiJSON(req) {
  if (!aiReady()) throw new AiError('Add an API key in Settings first.');
  const c = aiCfg();
  return { gemini: geminiJSON, claude: claudeJSON, custom: customJSON }[c.provider](c, req);
}
/* Search-backed request. Free Gemini keys don't include Google Search, so if the search version
   is refused, ask again without it. Returns { data, searched }. */
async function aiSearchJSON(build) {
  if (aiCfg().web && aiCanSearch()) {
    try { return { data: await aiJSON({ ...build(true), web: true }), searched: true }; }
    catch (e) { if (aiCfg().provider !== 'gemini' || ![400, 403, 429].includes(e.status) || /api key/i.test(e.message)) throw e; }
  }
  return { data: await aiJSON({ ...build(false), web: false }), searched: false };
}
const aiPing = () => aiJSON({
  system: 'You are a connection test.', content: 'Return ok = true.',
  schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false },
});

/* ---------- settings card ---------- */
function aiSettingsCard() {
  const c = aiCfg(), p = PROVIDERS[c.provider], key = c.keys[c.provider] || '';
  const opt = (v, l, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`;
  return `<form data-form="aiSettings" class="card">
    <h2>AI assistant</h2>
    <p class="muted small">Powers photo logging, meal ideas and shopping-list prices. Each provider keeps its own key.</p>
    <label class="field">Provider<select name="provider" data-field="aiProvider">${Object.entries(PROVIDERS).map(([id, x]) => opt(id, x.name, c.provider)).join('')}</select></label>
    <p class="muted small">${p.help}${p.keyUrl ? ` <a class="aili" href="${p.keyUrl}" target="_blank" rel="noopener">Get a key ↗</a>` : ''}</p>
    ${c.provider === 'custom' ? `
      <label class="field">Service address<input name="url" type="url" list="aiurls" value="${esc(c.custom.url)}" placeholder="https://api.openai.com/v1" required></label>
      <datalist id="aiurls">${Object.entries(CUSTOM_PRESETS).map(([n, u]) => `<option value="${u}">${n}</option>`).join('')}</datalist>
      <label class="field">Model name<input name="model" value="${esc(c.custom.model)}" placeholder="Copy it from the provider's site" autocapitalize="off" required></label>` : ''}
    <label class="field">API key<input name="key" type="password" autocomplete="off" value="${esc(key)}" placeholder="${p.keyHint}"></label>
    ${p.levels ? `<label class="field">Usage level<select name="level">${Object.entries(LEVELS_AI).map(([id, l]) => opt(id, l, c.level)).join('')}</select></label>` : ''}
    <div class="row" style="margin-top:8px"><button class="btn primary">Save</button>${key ? '<button type="button" class="btn" data-act="aiTest">Test key</button><button type="button" class="btn danger" data-act="aiForget">Remove key</button>' : ''}</div>
    <p class="small">${usageLine()}</p>
    <p class="muted small">Keys stay on this device and are never in backups. Photos and diet details you use with AI are sent to ${p.who}. ${p.privacy}</p>
  </form>`;
}
