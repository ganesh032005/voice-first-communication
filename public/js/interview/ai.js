// Browser side of the interview AI. Every call can fail safely: callers always have a built-in alternative.
import { Emitter } from '../util.js';

// The provider in use, or null for the built-in coach. If the chosen one is unavailable the answer is null:
// the app never switches to a different provider without being told to.
export function activeProvider(status, profile) {
  const ai = status?.ai;
  if (!ai) return null;
  const id = profile?.aiProvider || ai.default;
  return ai.providers.find((p) => p.id === id && p.available) || null;
}

async function post(path, body, { signal, timeoutMs = 30_000 } = {}) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  const onAbort = () => ac.abort();
  if (signal?.aborted) onAbort(); else signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ac.signal });
    const data = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, data, retryAfter: Number(r.headers.get('retry-after')) || 0 };
  } catch {
    return { ok: false, status: 0, data: {}, aborted: !!signal?.aborted };
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); }
}

// Loads a local model before it is needed and lets it read the conversation so far, so that its next reply comes quickly.
export function warmUp(provider, conversation = {}) {
  if (provider?.local) post('/api/warmup', { provider: provider.id, ...conversation }, { timeoutMs: 60_000 });
}

const context = (setup, style) => ({ role: setup.role, company: setup.company, level: setup.level, style });

// What the interviewer says next. After two failures in a row it stops trying, so a struggling model can't slow the interview.
// A usage limit is different: it answers at once and may be over by the next question. onTrouble(limited) is called the first time.
// If the backup AI answers instead, onSwitch is called once.
export function createAsker({ provider, setup, style, onTrouble = () => {}, onSwitch = () => {} }) {
  let failures = 0, unusable = 0, told = false, switched = false;
  const tell = (limited) => { if (!told) { told = true; onTrouble(limited); } };
  return async (kind, payload) => {
    if (!provider || failures >= 2) return null;
    const r = await post('/api/interview/line', { ...context(setup, style), provider: provider.id, kind, ...payload }, { timeoutMs: provider.local ? 14_000 : 8000 });
    if (r.ok && !switched && r.data.provider && r.data.provider !== provider.id) { switched = true; onSwitch(); }
    if (r.ok) { failures = unusable = 0; return kind === 'next' ? r.data : r.data.text; }
    if (r.status === 422) { if (++unusable >= 2) tell(false); return null; } // one bad reply can happen
    if (r.status !== 429) failures++;
    tell(r.status === 429);
    return null;
  };
}

// Calls onQuestion for each tailored question as soon as it is written.
export async function streamQuestions({ provider, setup, count, signal, onQuestion }) {
  try {
    const r = await fetch('/api/interview/questions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
      body: JSON.stringify({ provider: provider.id, ...context(setup), type: setup.type, jd: setup.jd, resume: setup.resume, count }),
    });
    if (!r.ok || !r.body) return;
    const reader = r.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl); buffer = buffer.slice(nl + 1);
        if (!line.trim()) continue;
        const ev = JSON.parse(line);
        if (ev.question) onQuestion(ev.question);
      }
    }
  } catch { /* cancelled or offline: the question bank is already in place */ }
}

// Writes coaching notes one answer at a time, in the background. It steps aside (hold) when the interviewer needs the AI,
// and starts on hold if the notes have to wait until after the interview.
export class ReviewQueue extends Emitter {
  constructor({ provider, setup, held = false }) {
    super();
    Object.assign(this, { provider, setup, jobs: [], results: new Map(), failed: new Set(), running: null, held });
  }
  get pending() { return this.jobs.length + (this.running ? 1 : 0); }
  isPending(id) { return this.running?.id === id || this.jobs.some((j) => j.id === id); }

  add({ id, question, answer, missing }) {
    if (!this.provider || this.results.has(id) || this.isPending(id)) return;
    this.failed.delete(id);
    this.jobs.push({ id, question, answer, missing, tries: 0 });
    this.run();
  }
  hold() { this.held = true; this.abort?.abort(); }
  resume() { this.held = false; this.run(); }
  stop() { this.stopped = true; this.jobs = []; this.abort?.abort(); clearTimeout(this.timer); }

  async run() {
    if (this.running || this.held || this.stopped || !this.jobs.length) return;
    const job = (this.running = this.jobs.shift());
    this.abort = new AbortController();
    const r = await post('/api/interview/evaluate', { ...context(this.setup), provider: this.provider.id, question: job.question, answer: job.answer, missing: job.missing },
      { signal: this.abort.signal, timeoutMs: 100_000 });
    this.running = null;
    if (this.stopped) return;
    if (r.ok) {
      const { strength, improve, stronger, score, model, provider } = r.data;
      const review = { strength, improve, stronger, score, model, provider };
      this.results.set(job.id, review);
      this.emit('done', { id: job.id, review });
    } else if (r.aborted) {
      this.jobs.unshift(job); // held: try again later, and don't count it as a failure
    } else if (++job.tries < 3 && (r.status === 429 || job.tries < 2)) {
      this.jobs.unshift(job);
      if (r.status === 429) { this.timer = setTimeout(() => this.run(), Math.min(60, r.retryAfter || 20) * 1000); return; }
    } else {
      this.failed.add(job.id);
      this.emit('failed', { id: job.id });
    }
    this.run();
  }
}
