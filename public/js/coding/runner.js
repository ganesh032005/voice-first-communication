// Runs code in a worker. A run that takes too long ends the worker, and the next run starts a fresh one.

const RUN_MS = 6000;

export class CodeRunner {
  constructor() { this.worker = null; this.seq = 0; this.waiting = new Map(); this.ready = new Map(); }

  spawn() {
    if (this.worker) return this.worker;
    const w = (this.worker = new Worker('/js/coding/worker.js', { type: 'module' }));
    w.onmessage = ({ data }) => { const done = this.waiting.get(data.id); if (done) { this.waiting.delete(data.id); done(data); } };
    w.onerror = (e) => { e.preventDefault?.(); this.reset({ ok: false, error: 'The code runner stopped unexpectedly. Try again.' }); };
    return w;
  }

  // Ends the worker and answers every pending request.
  reset(answer) {
    this.worker?.terminate();
    this.worker = null;
    this.ready.clear();
    for (const done of this.waiting.values()) done(answer);
    this.waiting.clear();
  }

  send(message, timeoutMs) {
    const id = ++this.seq;
    const w = this.spawn();
    return new Promise((resolve) => {
      const timer = timeoutMs ? setTimeout(() => this.reset({ ok: false, timedOut: true }), timeoutMs) : 0;
      this.waiting.set(id, (data) => { clearTimeout(timer); resolve(data); });
      w.postMessage({ ...message, id });
    });
  }

  // Python takes a few seconds to load the first time. Start it early, and don't count it against the run.
  warm(language) {
    if (!this.ready.has(language)) {
      const p = this.send({ type: 'warm', language }, 120_000).then((r) => { if (!r.ok) this.ready.delete(language); return r; });
      this.ready.set(language, p);
    }
    return this.ready.get(language);
  }

  // Resolves to { results, logs } or { fatal, logs }, or { error } / { timedOut } when the run itself failed.
  async run({ language, code, fn, tests }) {
    const warm = await this.warm(language);
    if (!warm.ok) return { error: warm.timedOut ? 'Python took too long to load. Check that the page can reach this computer\'s server, then try again.' : `Python could not start: ${warm.error || 'unknown error'}` };
    const r = await this.send({ type: 'run', language, code, fn, tests }, RUN_MS);
    if (r.timedOut) return { timedOut: true };
    if (!r.ok) return { error: r.error };
    return r;
  }

  dispose() { this.reset({ ok: false, error: 'stopped' }); }
}
