'use strict';
// AI providers behind one interface: chat({ system, messages, schema, maxTokens, temperature, timeoutMs, signal, onText }) -> string
// Local models also take "opening": the first words of their reply, which keeps a small model on the task,
// and "stop": where to stop writing.
//
//   ollama  free, private, runs on this computer
//   gemini  free tier, needs a key, text is sent to Google
//   groq    free tier, needs a key, text is sent to Groq
//   openai  paid, needs a key, text is sent to OpenAI
//
// A cloud provider is only used when it is chosen explicitly (AI_PROVIDER, or the picker in Settings).

const os = require('os');

class AIError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const HTTP_CODES = { 401: 'bad_key', 403: 'bad_key', 404: 'bad_model', 429: 'rate_limited' };

// One signal that fires on the caller's abort or on a timeout. (AbortSignal.any needs Node 20.)
function withDeadline(outer, ms) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(new AIError('timeout', 'The AI took too long to answer.')), ms);
  const onAbort = () => ac.abort(new AIError('aborted', 'The request was cancelled.'));
  if (outer?.aborted) onAbort(); else outer?.addEventListener('abort', onAbort, { once: true });
  return { signal: ac.signal, done() { clearTimeout(timer); outer?.removeEventListener('abort', onAbort); } };
}

async function guarded(opts, fn) {
  const d = withDeadline(opts.signal, opts.timeoutMs || 30_000);
  try { return await fn(d.signal); } catch (e) {
    if (d.signal.aborted && d.signal.reason instanceof AIError) throw d.signal.reason;
    if (e instanceof AIError) throw e;
    throw new AIError('network', `Could not reach the AI service (${e.cause?.code || e.message}).`);
  } finally { d.done(); }
}

async function failFrom(r) {
  const text = await r.text().catch(() => '');
  let message = text;
  try { const j = JSON.parse(text); const e = Array.isArray(j) ? j[0]?.error : j.error; message = (typeof e === 'string' ? e : e?.message) || text; } catch { /* plain text */ }
  const err = new AIError(HTTP_CODES[r.status] || 'upstream', String(message).slice(0, 300) || `HTTP ${r.status}`);
  err.status = r.status;
  err.retryAfter = Math.ceil(Number(r.headers.get('retry-after'))) || 0;
  return err;
}

// ---------- Ollama ----------
const RECOMMENDED = 'gemma3:1b';

// Picks the most capable installed model that fits in memory. A model that doesn't fit makes the computer
// swap and takes minutes per sentence, which is useless in a live interview.
function pickOllamaModel(models, { wanted = '', memory = os.totalmem() } = {}) {
  const local = (models || []).filter((m) => !m.remote_host && !m.remote_model && !/[:-]cloud$/i.test(m.name)
    && !/embed/i.test(m.name) && (!m.capabilities || m.capabilities.includes('completion')));
  const describe = (m) => ({
    model: m.name, size: m.size, thinking: !!m.capabilities?.includes('thinking'),
    strong: /b$/i.test(m.details?.parameter_size || '') && parseFloat(m.details.parameter_size) >= 3,
  });
  if (wanted) {
    const m = local.find((x) => x.name === wanted || x.name === `${wanted}:latest`);
    return m ? describe(m) : { model: null, reason: `The model "${wanted}" is not installed. Run: ollama pull ${wanted}` };
  }
  if (!local.length) return { model: null, reason: `No chat model is installed. Run: ollama pull ${RECOMMENDED}` };
  const fits = local.filter((m) => m.size <= memory * 0.45).sort((a, b) => b.size - a.size);
  if (!fits.length) return { model: null, reason: `The installed models are too big for this computer's memory. Run: ollama pull ${RECOMMENDED}` };
  return describe(fits[0]);
}

// Most models carry on from the opening, and some of them leave out the space. Others start afresh, with a capital letter.
function joinOpening(opening, text) {
  if (!opening || /^["“]?\p{Lu}/u.test(text)) return text;
  const inWord = opening === 'I' && /^[nfts]\b/.test(text); // "In", "If", "It", "Is"
  return opening + (/^\p{L}/u.test(text) && !inWord ? ' ' : '') + text;
}

function ollama(cfg) {
  let cache = { at: 0, value: null };
  async function detect() {
    const age = Date.now() - cache.at;
    if (cache.value && age < (cache.value.model ? 60_000 : 5000)) return cache.value;
    let value;
    try {
      const r = await fetch(`${cfg.base}/api/tags`, { signal: AbortSignal.timeout(4000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      value = pickOllamaModel((await r.json()).models, { wanted: cfg.model });
    } catch (e) {
      // A busy computer answers late. That is not the same as Ollama being closed, so keep using the model we know.
      if (e.name === 'TimeoutError' && cache.value?.model) return cache.value;
      value = { model: null, reason: e.name === 'TimeoutError' ? 'Ollama is not answering. The computer may be busy.' : 'Ollama is not running on this computer.' };
    }
    cache = { at: Date.now(), value };
    return value;
  }
  return {
    id: 'ollama', label: 'On this computer (Ollama)', local: true, note: 'Free and private. The AI runs on this computer.',
    async info() { const m = await detect(); return { available: !!m.model, model: m.model, strong: !!m.strong, reason: m.reason }; },
    chat(opts) {
      return guarded(opts, async (signal) => {
        const m = await detect();
        if (!m.model) throw new AIError('unavailable', m.reason);
        const r = await fetch(`${cfg.base}/api/chat`, {
          method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: m.model, stream: true, keep_alive: '10m',
            messages: [{ role: 'system', content: opts.system }, ...opts.messages, ...(opts.opening ? [{ role: 'assistant', content: opts.opening }] : [])],
            options: { num_ctx: 4096, num_predict: opts.maxTokens || 300, temperature: opts.temperature ?? 0.5, repeat_penalty: 1.12, ...(opts.stop ? { stop: opts.stop } : {}) },
            ...(opts.schema ? { format: opts.schema } : {}),
            ...(m.thinking ? { think: false } : {}),
          }),
        });
        if (!r.ok) throw await failFrom(r);
        let text = '', buffer = '';
        const decoder = new TextDecoder();
        for await (const chunk of r.body) {
          buffer += decoder.decode(chunk, { stream: true });
          let nl;
          while ((nl = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, nl).trim();
            buffer = buffer.slice(nl + 1);
            if (!line) continue;
            const ev = JSON.parse(line);
            if (ev.error) throw new AIError('upstream', String(ev.error).slice(0, 300));
            if (ev.message?.content) { text += ev.message.content; opts.onText?.(ev.message.content); }
          }
        }
        if (!text.trim()) throw new AIError('empty', 'The AI returned an empty answer.');
        return joinOpening(opts.opening, text);
      });
    },
  };
}

// ---------- OpenAI-compatible chat completions (Gemini, Groq) ----------
function compatible({ id, label, note, cfg }) {
  // "High demand" (503) often passes within a second, so it gets one more try.
  async function request(opts, signal, useSchema) {
    try { return await send(opts, signal, useSchema); } catch (e) {
      if (e.status !== 503) throw e;
      await new Promise((r) => { setTimeout(r, 500); });
      return send(opts, signal, useSchema);
    }
  }
  async function send(opts, signal, useSchema) {
    const system = opts.schema && !useSchema
      ? `${opts.system}\n\nReturn only JSON that matches this schema: ${JSON.stringify(opts.schema)}` : opts.system;
    const r = await fetch(`${cfg.base}/chat/completions`, {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify({
        model: cfg.model,
        messages: [{ role: 'system', content: system }, ...opts.messages],
        max_tokens: (opts.maxTokens || 300) + (opts.thinking ?? 1000), // these models also spend tokens on hidden reasoning
        temperature: opts.temperature ?? 0.5,
        reasoning_effort: 'low',
        ...(useSchema ? { response_format: { type: 'json_schema', json_schema: { name: opts.schemaName || 'result', strict: true, schema: opts.schema } } } : {}),
      }),
    });
    if (!r.ok) throw await failFrom(r);
    const text = (await r.json()).choices?.[0]?.message?.content;
    if (typeof text !== 'string' || !text.trim()) throw new AIError('empty', 'The AI returned an empty answer.');
    return text;
  }
  return {
    id, label, note, local: false,
    async info() { return { available: !!cfg.key, model: cfg.key ? cfg.model : null, strong: true, reason: cfg.key ? undefined : `Add ${id.toUpperCase()}_API_KEY to .env to use it.` }; },
    chat(opts) {
      return guarded(opts, async (signal) => {
        if (!cfg.key) throw new AIError('unavailable', `${label} has no API key.`);
        let text;
        try { text = await request(opts, signal, !!opts.schema); } catch (e) {
          // Some models reject strict schemas: ask for the same JSON in the prompt instead.
          if (!(opts.schema && e.status === 400)) throw e;
          text = await request(opts, signal, false);
        }
        opts.onText?.(text);
        return text;
      });
    },
  };
}

// ---------- OpenAI (Responses API) ----------
function openai(cfg) {
  return {
    id: 'openai', label: 'OpenAI', local: false, note: 'Paid. Your answers are sent to OpenAI.',
    async info() { return { available: !!cfg.key, model: cfg.key ? cfg.replyModel : null, strong: true, reason: cfg.key ? undefined : 'Add OPENAI_API_KEY to .env to use it.' }; },
    chat(opts) {
      return guarded(opts, async (signal) => {
        if (!cfg.key) throw new AIError('unavailable', 'OpenAI has no API key.');
        const r = await fetch(`${cfg.base}/responses`, {
          method: 'POST', signal,
          headers: { Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: opts.schema ? cfg.feedbackModel : cfg.replyModel,
            input: [{ role: 'system', content: opts.system }, ...opts.messages],
            ...(opts.schema ? { text: { format: { type: 'json_schema', name: opts.schemaName || 'result', schema: opts.schema, strict: true } } } : { max_output_tokens: opts.maxTokens || 300 }),
          }),
        });
        if (!r.ok) throw await failFrom(r);
        const data = await r.json();
        let text = typeof data.output_text === 'string' ? data.output_text : '';
        if (!text) for (const item of data.output || []) for (const c of item.content || []) {
          if (c.type === 'refusal') throw new AIError('refusal', 'The AI declined to answer.');
          if (typeof c.text === 'string') text += c.text;
        }
        if (!text.trim()) throw new AIError('empty', 'The AI returned an empty answer.');
        opts.onText?.(text);
        return text;
      });
    },
  };
}

// The chosen online AI, with another one that takes over while it is over its usage limit.
// id, label and info() always describe the one that gave the last answer.
const limitedUntil = new Map();
function withBackup(first, backup) {
  let now = Date.now() < (limitedUntil.get(first) || 0) ? backup : first;
  return {
    get id() { return now.id; }, get label() { return now.label; }, local: false,
    info: () => now.info(),
    async chat(opts) {
      try { return await now.chat(opts); } catch (e) {
        if (e.code !== 'rate_limited' || now === backup) throw e;
        limitedUntil.set(first, Date.now() + Math.min(e.retryAfter || 30, 600) * 1000); // then the first one gets another chance
        now = backup;
        return now.chat(opts);
      }
    },
  };
}

function createRegistry(cfg) {
  const all = {
    ollama: ollama(cfg.ollama),
    gemini: compatible({ id: 'gemini', label: 'Google Gemini', note: 'Free tier. Your answers are sent to Google, which may use free-tier content to improve its products.', cfg: cfg.gemini }),
    groq: compatible({ id: 'groq', label: 'Groq', note: 'Free tier with a small daily limit. Your answers are sent to Groq.', cfg: cfg.groq }),
    openai: openai(cfg.openai),
  };
  const defaultId = cfg.AI_PROVIDER === 'auto' ? 'ollama' : cfg.AI_PROVIDER;
  async function backupFor(p) {
    const b = Object.hasOwn(all, cfg.AI_BACKUP || '') ? all[cfg.AI_BACKUP] : null;
    return b && !b.local && !p.local && b !== p && (await b.info()).available ? b : null;
  }
  return {
    get: (id) => all[id] || null,
    defaultId: all[defaultId] ? defaultId : 'none',
    async list() {
      return Promise.all(Object.values(all).map(async (p) => {
        const b = await backupFor(p);
        return { id: p.id, label: p.label, note: p.note, local: p.local, ...(await p.info()), ...(b ? { backup: { id: b.id, label: b.label, note: b.note } } : {}) };
      }));
    },
    // Returns the chosen provider, or null for the built-in rules. A local one is never swapped for another,
    // so a local-only user can't end up sending answers to a cloud service because Ollama stopped.
    async resolve(requested) {
      const p = Object.hasOwn(all, requested || '') ? all[requested] : requested ? null : all[defaultId];
      if (!p || !(await p.info()).available) return null;
      const b = await backupFor(p);
      return b ? withBackup(p, b) : p;
    },
  };
}

module.exports = { AIError, createRegistry, pickOllamaModel, joinOpening };
