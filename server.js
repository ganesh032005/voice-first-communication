// Clearspeak server: serves the app and talks to the AI provider, so keys never reach the browser.
// Zero dependencies. Requires Node 18+ (built-in fetch, FormData, Blob).
// It keeps no database and does not log what users say.

const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');

const cfg = require('./lib/config');
const { AIError, createRegistry } = require('./lib/providers');
const { SECURITY_HEADERS, HttpError, send, readJson, checkOrigin, createRateLimiter, clientKey } = require('./lib/http');
const interview = require('./lib/interview');
const coding = require('./lib/coding');
const { conversationRequest, cleanReply } = require('./lib/conversation');

const KEY = cfg.openai.key;
const { realtimeModel: REALTIME_MODEL, transcribeModel: TRANSCRIBE_MODEL, feedbackModel: FEEDBACK_MODEL } = cfg.openai;
const registry = createRegistry(cfg);
const limit = createRateLimiter(cfg.RATE_LIMIT);
const startedAt = Date.now();

const VOICES = ['marin', 'cedar', 'coral', 'sage', 'ash', 'verse', 'alloy', 'ballad', 'echo', 'shimmer'];
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm', '.zip': 'application/zip', '.txt': 'text/plain; charset=utf-8',
};
// The code runner needs eval and WebAssembly to run what the candidate types. Only this worker gets them, never the page.
const RUNNER = '/js/coding/worker.js';
const RUNNER_CSP = "default-src 'none'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'; connect-src 'self'";

// Aborts the AI call when the browser goes away, so a cancelled request doesn't keep the model busy.
function abortOnClose(res) {
  const ac = new AbortController();
  res.on('close', () => { if (!res.writableFinished) ac.abort(); });
  return ac.signal;
}

const AI_STATUS = { rate_limited: 429, timeout: 504, unavailable: 503 };
function sendAIError(res, where, e) {
  if (e.code === 'aborted') return;
  console.warn(`[${where}] ${e.code || 'error'}: ${String(e.message).slice(0, 160)}`);
  if (!(e instanceof AIError)) return send(res, 500, { error: 'server' });
  send(res, AI_STATUS[e.code] || 502, { error: e.code, message: e.message.slice(0, 200) }, undefined, e.retryAfter ? { 'Retry-After': String(e.retryAfter) } : {});
}

async function providerFor(body) {
  const p = await registry.resolve(typeof body.provider === 'string' ? body.provider : '');
  if (!p) throw new HttpError(503, 'no_ai', 'No AI provider is available, so the app uses its built-in coach.');
  return p;
}

// ---------- Status ----------
async function handleStatus(req, res) {
  const providers = await registry.list();
  const active = providers.find((p) => p.id === registry.defaultId && p.available);
  send(res, 200, {
    realtime: !!KEY, engine: KEY ? 'realtime' : 'browser',
    models: KEY ? { realtime: REALTIME_MODEL, transcribe: TRANSCRIBE_MODEL, feedback: FEEDBACK_MODEL } : null,
    voices: VOICES,
    ai: { default: active ? active.id : 'none', providers },
  });
}

// ---------- Interview ----------
// Streams one JSON object per line, so questions appear in the app as they are written.
async function handleQuestions(req, res) {
  const body = await readJson(req);
  const provider = await providerFor(body);
  const p = interview.questionsPrompt(body);
  const seen = new Set();
  const parser = interview.createQuestionParser();
  const open = () => { if (!res.headersSent) res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' }); };
  const flush = (line) => {
    const q = interview.cleanQuestion(line);
    const key = q && q.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!q || seen.has(key) || seen.size >= p.count) return;
    seen.add(key);
    open();
    res.write(`${JSON.stringify({ question: q })}\n`);
  };
  try {
    await provider.chat({ ...p, signal: abortOnClose(res), onText(t) { parser.push(t).forEach(flush); } });
    parser.end().forEach(flush);
    open();
    res.end(`${JSON.stringify({ done: true, count: seen.size })}\n`);
  } catch (e) {
    if (!res.headersSent) return sendAIError(res, 'questions', e);
    if (!res.destroyed) res.end(`${JSON.stringify({ done: true, count: seen.size, error: e.code || 'upstream' })}\n`);
  }
}

async function handleLine(req, res) {
  const body = await readJson(req);
  if (body.kind === 'next') return handleNext(body, res);
  const p = interview.linePrompt(body.kind, body);
  if (!p) throw new HttpError(400, 'bad_request', 'Unknown kind of line.');
  const provider = await providerFor(body);
  try {
    const signal = abortOnClose(res);
    const small = body.kind === 'followup' && !(await provider.info()).strong;
    const text = interview.cleanLine(body.kind, small ? `${await provider.chat({ ...interview.smallFollowup(body), signal })}?` : await provider.chat({ ...p, signal }));
    if (!text) return send(res, 422, { error: 'unusable', message: 'The AI answer was not usable.' });
    send(res, 200, { text, provider: provider.id });
  } catch (e) { sendAIError(res, 'line', e); }
}

// A capable AI leads the interview: it reacts to the answer and decides what to ask next.
async function handleNext(body, res) {
  const provider = await providerFor(body);
  try {
    const next = interview.cleanNext(await provider.chat({ ...interview.nextPrompt(body), signal: abortOnClose(res) }), body);
    if (!next) return send(res, 422, { error: 'unusable', message: 'The AI answer was not usable.' });
    send(res, 200, { ...next, provider: provider.id });
  } catch (e) { sendAIError(res, 'next', e); }
}

async function handleEvaluate(req, res) {
  const body = await readJson(req);
  if (!interview.clip(body.question, 500) || !interview.clip(body.answer, 4000)) throw new HttpError(400, 'bad_request', 'A question and an answer are required.');
  const provider = await providerFor(body);
  const { strong } = await provider.info();
  try {
    const signal = abortOnClose(res);
    let review;
    if (strong) review = interview.cleanEvaluation(await provider.chat({ ...interview.evaluatePrompt(body), signal }), body);
    else {
      const tip = await provider.chat({ ...interview.tipPrompt(body), signal });
      review = interview.cleanNotes(tip, await provider.chat({ ...interview.rewritePrompt(body), signal }), body);
    }
    if (!review) return send(res, 422, { error: 'unusable', message: 'The AI review was not usable.' });
    send(res, 200, { ...review, provider: provider.id, model: (await provider.info()).model });
  } catch (e) { sendAIError(res, 'evaluate', e); }
}

// The candidate asked for a review of one coding problem: their code, the test results and what they said.
async function handleCodeReview(req, res) {
  const body = await readJson(req);
  if (!String(body.code || '').trim() || String(body.code).length > 20_000 || !interview.clip(body.title, 120)) throw new HttpError(400, 'bad_request', 'The code and the problem are required.');
  const provider = await providerFor(body);
  try {
    const review = coding.cleanReview(await provider.chat({ ...coding.reviewPrompt(body), signal: abortOnClose(res) }));
    if (!review) return send(res, 422, { error: 'unusable', message: 'The AI review was not usable.' });
    send(res, 200, { ...review, provider: provider.id, model: (await provider.info()).model });
  } catch (e) { sendAIError(res, 'code-review', e); }
}

// ---------- Realtime (WebRTC SDP relay) ----------
function buildRealtimeSession(opts) {
  const voice = VOICES.includes(opts.voice) ? opts.voice : 'marin';
  const speed = Math.min(1.5, Math.max(0.25, Number(opts.speed) || 1));
  const eagerness = ({ easy: 'low', medium: 'auto', hard: 'high' })[opts.difficulty] || 'auto';
  const transcription = { model: TRANSCRIBE_MODEL };
  // gpt-live-transcribe takes `languages`; other models take `language`.
  if (opts.language) {
    if (TRANSCRIBE_MODEL === 'gpt-live-transcribe') transcription.languages = [opts.language];
    else transcription.language = opts.language;
  }
  return {
    type: 'realtime',
    model: REALTIME_MODEL,
    instructions: String(opts.instructions || '').slice(0, 12000),
    audio: {
      input: {
        noise_reduction: { type: 'near_field' },
        transcription,
        turn_detection: { type: 'semantic_vad', eagerness, create_response: true, interrupt_response: true },
      },
      output: { voice, speed },
    },
  };
}

async function handleSession(req, res) {
  if (!KEY) return send(res, 503, { error: 'no_key', message: 'OPENAI_API_KEY is not set on the server.' });
  const body = await readJson(req);
  if (typeof body.sdp !== 'string' || !body.sdp.startsWith('v=')) return send(res, 400, { error: 'bad_sdp' });
  const session = buildRealtimeSession(body.options || {});
  const form = new FormData();
  form.set('sdp', body.sdp);
  form.set('session', JSON.stringify(session));
  try {
    const r = await fetch(`${cfg.openai.base}/realtime/calls`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${KEY}`, Accept: 'application/sdp' },
      body: form,
      signal: AbortSignal.timeout(20_000),
    });
    const text = await r.text();
    if (!r.ok) {
      console.warn(`[realtime] OpenAI returned ${r.status}`);
      return send(res, 502, { error: 'upstream', status: r.status, message: safeUpstreamMessage(text) });
    }
    send(res, 200, text, 'application/sdp');
  } catch (e) {
    console.warn('[realtime] network error:', e.message);
    send(res, 502, { error: 'network', message: 'Could not reach OpenAI.' });
  }
}

function safeUpstreamMessage(text) {
  try { return JSON.parse(text).error.message.slice(0, 300); } catch { return String(text).slice(0, 300); }
}

// ---------- Conversation practice ----------
// With an OpenAI key these keep using OpenAI unless another provider is asked for.
const conversationProvider = (body) => (!body.provider && KEY ? registry.get('openai') : providerFor(body));

// Loads the local model and lets it read the conversation so far, so that its next reply comes quickly.
async function handleWarmup(req, res) {
  const body = await readJson(req);
  const provider = await providerFor(body);
  if (!provider.local) return send(res, 200, { ok: true });
  const { strong } = await provider.info();
  try {
    await provider.chat({ ...conversationRequest(body, { strong, ahead: 1 }), maxTokens: 1, timeoutMs: 60_000, signal: abortOnClose(res) });
  } catch (e) { if (e.code !== 'empty') return sendAIError(res, 'warmup', e); }
  send(res, 200, { ok: true });
}

// Text turn for the browser-speech engine.
async function handleReply(req, res) {
  const body = await readJson(req);
  if (!Array.isArray(body.history)) return send(res, 400, { error: 'bad_request' });
  const provider = await conversationProvider(body);
  const { strong } = await provider.info();
  try {
    const text = cleanReply(await provider.chat({ ...conversationRequest(body, { strong }), maxTokens: strong ? 300 : 70, timeoutMs: 20_000, signal: abortOnClose(res) }));
    if (!text) return send(res, 422, { error: 'unusable', message: 'The AI answer was not usable.' });
    send(res, 200, { text });
  } catch (e) { sendAIError(res, 'reply', e); }
}

const SKILLS = ['clarity', 'pacing', 'fillers', 'confidence', 'structure', 'listening', 'tone'];
const FEEDBACK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'scores', 'strengths', 'improvements', 'rewrites', 'followUp'],
  properties: {
    summary: { type: 'string' },
    scores: {
      type: 'object', additionalProperties: false, required: SKILLS,
      properties: Object.fromEntries(SKILLS.map((s) => [s, {
        type: 'object', additionalProperties: false, required: ['score', 'observation'],
        properties: { score: { type: 'integer' }, observation: { type: 'string' } },
      }])),
    },
    strengths: { type: 'array', items: { type: 'string' } },
    improvements: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['title', 'why', 'how'],
        properties: { title: { type: 'string' }, why: { type: 'string' }, how: { type: 'string' } } },
    },
    rewrites: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['original', 'improved', 'reason'],
        properties: { original: { type: 'string' }, improved: { type: 'string' }, reason: { type: 'string' } } },
    },
    followUp: {
      type: 'object', additionalProperties: false, required: ['title', 'instructions', 'minutes'],
      properties: { title: { type: 'string' }, instructions: { type: 'string' }, minutes: { type: 'integer' } },
    },
  },
};

const FEEDBACK_SYSTEM = `You are an expert, warm communication coach reviewing a practice conversation.
Score each skill 1-5 (5 = excellent) for the USER only: clarity, pacing, fillers (5 = very few filler words), confidence, structure, listening, tone.
Rules:
- Base every score on evidence in the transcript and the measured metrics provided. Each "observation" must be a factual, neutral description of what happened (quote briefly where useful), not advice.
- Never penalise accent, dialect, non-native grammar that does not hurt understanding, regional vocabulary, or a calm/quiet speaking style. Different is not worse. Transcription errors are likely; do not blame the speaker for them.
- Give exactly 2 specific strengths, and 1 or 2 improvements (choose the highest-impact). "how" must be a concrete technique they can try next time.
- Give 1-3 rewrites: quote a real user line (short) as "original", and a better version as "improved" that keeps their voice and meaning.
- followUp is a single short spoken exercise (2-5 minutes) targeting the top improvement.
- Address the user as "you". Be encouraging but honest. Keep each string under 300 characters.
- If the user said very little, say so kindly and score conservatively around 3.`;

async function handleFeedback(req, res) {
  const body = await readJson(req);
  if (!Array.isArray(body.transcript)) return send(res, 400, { error: 'bad_request' });
  const provider = await conversationProvider(body);
  // Seven skills in one pass is too much for a very small model; the app's own analysis is more reliable there.
  if (!(await provider.info()).strong) return send(res, 503, { error: 'model_too_small', message: 'This local model is too small for a full review.' });
  const lines = body.transcript.slice(-120).map((t) => `${t?.role === 'coach' ? 'AI' : 'USER'}: ${String(t?.text || '').slice(0, 1500)}`).join('\n');
  const user = `Scenario: ${String(body.scenario || '').slice(0, 600)}
User's goals: ${String(body.goals || '').slice(0, 300)}
Measured metrics (objective, computed by the app): ${JSON.stringify(body.metrics || {}).slice(0, 2000)}

Transcript:
${lines}`;
  try {
    const text = await provider.chat({
      system: FEEDBACK_SYSTEM, messages: [{ role: 'user', content: user }],
      schema: FEEDBACK_SCHEMA, schemaName: 'coaching_feedback', maxTokens: 1500, timeoutMs: 90_000, signal: abortOnClose(res),
    });
    const feedback = interview.parseJson(text);
    if (!feedback) return send(res, 422, { error: 'unusable', message: 'The AI review was not usable.' });
    send(res, 200, feedback);
  } catch (e) { sendAIError(res, 'feedback', e); }
}

// ---------- Static files ----------
function serveStatic(req, res, pathname) {
  let urlPath;
  try { urlPath = decodeURIComponent(pathname); } catch { return send(res, 400, 'Bad request', 'text/plain'); }
  if (urlPath === '/') urlPath = '/index.html';
  const file = path.normalize(path.join(cfg.PUBLIC, urlPath));
  if (urlPath.includes('\0') || !file.startsWith(cfg.PUBLIC + path.sep)) return send(res, 403, 'Forbidden', 'text/plain');
  fs.readFile(file, (err, data) => {
    if (err) {
      // SPA fallback for unknown non-asset paths.
      if (!path.extname(urlPath)) return fs.readFile(path.join(cfg.PUBLIC, 'index.html'), (e2, html) => (e2 ? send(res, 404, 'Not found', 'text/plain') : writeFile(req, res, html, '.html')));
      return send(res, 404, 'Not found', 'text/plain');
    }
    writeFile(req, res, data, path.extname(file), urlPath);
  });
}

function writeFile(req, res, data, ext, urlPath = '') {
  const type = MIME[ext] || 'application/octet-stream';
  const headers = { ...SECURITY_HEADERS, 'Content-Type': type, 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding' };
  if (urlPath === RUNNER) headers['Content-Security-Policy'] = RUNNER_CSP;
  // Bundled libraries never change for a given version, and Python's are large.
  if (urlPath.startsWith('/vendor/')) headers['Cache-Control'] = 'public, max-age=604800';
  if (data.length > 1024 && /text|json|svg/.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    data = zlib.gzipSync(data);
    headers['Content-Encoding'] = 'gzip';
  }
  headers['Content-Length'] = data.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : data);
}

const POST_ROUTES = {
  '/api/interview/questions': handleQuestions,
  '/api/interview/line': handleLine,
  '/api/interview/evaluate': handleEvaluate,
  '/api/coding/review': handleCodeReview,
  '/api/session': handleSession,
  '/api/warmup': handleWarmup,
  '/api/reply': handleReply,
  '/api/feedback': handleFeedback,
};

const server = http.createServer(async (req, res) => {
  try {
    let pathname;
    try { ({ pathname } = new URL(req.url, 'http://x')); } catch { return send(res, 400, 'Bad request', 'text/plain'); }
    if (pathname === '/healthz') return send(res, 200, { ok: true, app: 'clearspeak', uptimeSeconds: Math.round((Date.now() - startedAt) / 1000) });
    if (pathname.startsWith('/api/')) {
      checkOrigin(req, { host: cfg.HOST, allowedHosts: cfg.ALLOWED_HOSTS });
      if (pathname === '/api/status' && req.method === 'GET') return await handleStatus(req, res);
      const route = Object.hasOwn(POST_ROUTES, pathname) ? POST_ROUTES[pathname] : null;
      if (!route) return send(res, 404, { error: 'not_found' });
      if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' }, undefined, { Allow: 'POST' });
      const { ok, retryAfter } = limit(clientKey(req, cfg.TRUST_PROXY));
      if (!ok) return send(res, 429, { error: 'rate_limited', message: 'Too many requests. Please wait a moment.' }, undefined, { 'Retry-After': String(retryAfter) });
      return await route(req, res);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain', { Allow: 'GET, HEAD' });
    serveStatic(req, res, pathname);
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.code, message: e.message });
    console.error('[server]', e.message);
    send(res, 500, { error: 'server' });
  }
});
server.requestTimeout = 30_000;
server.headersTimeout = 15_000;

// "node server.js --open" also opens the app. On Windows it prefers Chrome, which can recognise speech on the computer itself,
// and otherwise uses the default browser.
function browserCommand(address, { platform = process.platform, env = process.env, exists = fs.existsSync } = {}) {
  if (platform === 'darwin') return ['open', [address]];
  if (platform !== 'win32') return ['xdg-open', [address]];
  const chrome = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean)
    .map((dir) => path.win32.join(dir, 'Google', 'Chrome', 'Application', 'chrome.exe')).find((file) => exists(file));
  return chrome ? [chrome, [address]] : ['cmd', ['/c', 'start', '', address]];
}
// Detached, because Windows would otherwise close the browser together with the app.
function openBrowser(address) {
  const [cmd, args] = browserCommand(address);
  spawn(cmd, args, { stdio: 'ignore', windowsHide: true, detached: true }).on('error', () => {}).unref();
}

async function alreadyRunning() {
  try { return (await (await fetch(`http://127.0.0.1:${cfg.PORT}/healthz`, { signal: AbortSignal.timeout(2000) })).json()).app === 'clearspeak'; } catch { return false; }
}

// Ends once everything is printed and the browser has been asked to open. The timer is only a backstop.
function leave(code) {
  process.exitCode = code;
  setTimeout(() => process.exit(code), 5000).unref();
}

function start() {
  server.on('error', async (e) => {
    const taken = e.code === 'EADDRINUSE';
    if (taken && await alreadyRunning()) {
      // Starting it twice is an easy slip, so show the app that is already there.
      const address = `http://localhost:${cfg.PORT}`;
      console.log(`Clearspeak is already running at ${address}`);
      if (process.argv.includes('--open')) openBrowser(address);
      return leave(0);
    }
    console.error(taken ? `Port ${cfg.PORT} is used by another program. Set a different PORT in the .env file, for example PORT=3001.` : `Could not start the server: ${e.message}`);
    leave(1);
  });
  server.listen(cfg.PORT, cfg.HOST, async () => {
    const address = `http://localhost:${server.address().port}`;
    console.log(`Clearspeak running at ${address}`);
    if (process.argv.includes('--open')) openBrowser(address);
    const providers = await registry.list();
    const active = providers.find((p) => p.id === registry.defaultId);
    console.log(active?.available
      ? `Interview AI: ${active.label}, model ${active.model}`
      : `Interview AI: built-in coach only. ${active?.reason || ''}`);
    console.log(KEY ? `Conversation voice: OpenAI Realtime (${REALTIME_MODEL})` : 'Voice: your browser\'s built-in speech');
    if (!['127.0.0.1', 'localhost', '::1'].includes(cfg.HOST) && !cfg.ALLOWED_HOSTS.length) {
      console.warn('Warning: listening beyond this computer without ALLOWED_HOSTS. Set it to your domain name.');
    }
  });
  const stop = () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections?.();
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

if (require.main === module) start();

module.exports = { buildRealtimeSession, FEEDBACK_SCHEMA, server, browserCommand };
