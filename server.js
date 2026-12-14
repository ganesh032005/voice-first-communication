// Clearspeak server: serves the app and relays to OpenAI so the API key never reaches the browser.
// Zero dependencies. Requires Node 18+ (built-in fetch, FormData, Blob).
// It keeps no database and does not log what users say.

const http = require('http');
const fs = require('fs');
const path = require('path');

loadDotEnv();

const PORT = Number(process.env.PORT) || 3000;
const KEY = process.env.OPENAI_API_KEY || '';
const REALTIME_MODEL = process.env.REALTIME_MODEL || 'gpt-realtime-2.1';
const TRANSCRIBE_MODEL = process.env.TRANSCRIBE_MODEL || 'gpt-live-transcribe';
const FEEDBACK_MODEL = process.env.FEEDBACK_MODEL || 'gpt-6.1-terra';
const REPLY_MODEL = process.env.REPLY_MODEL || FEEDBACK_MODEL;
const PUBLIC = path.join(__dirname, 'public');
const OPENAI = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');

const VOICES = ['marin', 'cedar', 'coral', 'sage', 'ash', 'verse', 'alloy', 'ballad', 'echo', 'shimmer'];
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
};

function loadDotEnv() {
  const file = path.join(__dirname, '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

function send(res, status, body, type = 'application/json') {
  const data = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(data);
}

function readBody(req, limit = 2_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function readJson(req) {
  try { return JSON.parse(await readBody(req) || '{}'); } catch { return null; }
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
  if (!body || typeof body.sdp !== 'string' || !body.sdp.startsWith('v=')) return send(res, 400, { error: 'bad_sdp' });
  const session = buildRealtimeSession(body.options || {});
  const form = new FormData();
  form.set('sdp', body.sdp);
  form.set('session', JSON.stringify(session));
  try {
    const r = await fetch(`${OPENAI}/realtime/calls`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${KEY}`, Accept: 'application/sdp' },
      body: form,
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

// ---------- Responses API helpers ----------
async function callResponses(payload) {
  const r = await fetch(`${OPENAI}/responses`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data?.error?.message || `HTTP ${r.status}`), { status: r.status });
  if (typeof data.output_text === 'string') return data.output_text;
  // Fall back to walking the output array.
  for (const item of data.output || []) {
    for (const c of item.content || []) {
      if (c.type === 'refusal') throw new Error('refusal');
      if (typeof c.text === 'string') return c.text;
    }
  }
  throw new Error('empty response');
}

// Text turn for the browser-speech fallback engine.
async function handleReply(req, res) {
  if (!KEY) return send(res, 503, { error: 'no_key' });
  const body = await readJson(req);
  if (!body || !Array.isArray(body.history)) return send(res, 400, { error: 'bad_request' });
  const input = [
    { role: 'system', content: String(body.instructions || '').slice(0, 12000) +
      '\n\nYou are speaking out loud through text-to-speech. Reply in 1-3 short spoken sentences. No lists, no markdown, no emojis.' },
    ...body.history.slice(-30).map((t) => ({ role: t.role === 'coach' ? 'assistant' : 'user', content: String(t.text || '').slice(0, 2000) })),
  ];
  try {
    const text = await callResponses({ model: REPLY_MODEL, input, max_output_tokens: 300 });
    send(res, 200, { text: text.trim() });
  } catch (e) {
    console.warn('[reply] failed:', e.message);
    send(res, 502, { error: 'upstream', message: e.message.slice(0, 200) });
  }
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
  if (!KEY) return send(res, 503, { error: 'no_key' });
  const body = await readJson(req);
  if (!body || !Array.isArray(body.transcript)) return send(res, 400, { error: 'bad_request' });
  const lines = body.transcript.slice(-120).map((t) => `${t.role === 'coach' ? 'AI' : 'USER'}: ${String(t.text || '').slice(0, 1500)}`).join('\n');
  const user = `Scenario: ${String(body.scenario || '').slice(0, 600)}
User's goals: ${String(body.goals || '').slice(0, 300)}
Measured metrics (objective, computed by the app): ${JSON.stringify(body.metrics || {}).slice(0, 2000)}

Transcript:
${lines}`;
  try {
    const text = await callResponses({
      model: FEEDBACK_MODEL,
      input: [{ role: 'system', content: FEEDBACK_SYSTEM }, { role: 'user', content: user }],
      text: { format: { type: 'json_schema', name: 'coaching_feedback', schema: FEEDBACK_SCHEMA, strict: true } },
    });
    send(res, 200, JSON.parse(text));
  } catch (e) {
    console.warn('[feedback] failed:', e.message);
    send(res, 502, { error: 'upstream', message: e.message.slice(0, 200) });
  }
}

// ---------- Static files ----------
function serveStatic(req, res) {
  let urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (urlPath === '/') urlPath = '/index.html';
  const file = path.normalize(path.join(PUBLIC, urlPath));
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'Forbidden', 'text/plain');
  fs.readFile(file, (err, data) => {
    if (err) {
      // SPA fallback for unknown non-asset paths.
      if (!path.extname(urlPath)) return fs.readFile(path.join(PUBLIC, 'index.html'), (e2, html) => e2 ? send(res, 404, 'Not found', 'text/plain') : send(res, 200, html, MIME['.html']));
      return send(res, 404, 'Not found', 'text/plain');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, 'http://x');
    if (pathname === '/api/status' && req.method === 'GET') {
      return send(res, 200, { realtime: !!KEY, engine: KEY ? 'realtime' : 'browser', models: KEY ? { realtime: REALTIME_MODEL, transcribe: TRANSCRIBE_MODEL, feedback: FEEDBACK_MODEL } : null, voices: VOICES });
    }
    if (req.method === 'POST' && pathname === '/api/session') return await handleSession(req, res);
    if (req.method === 'POST' && pathname === '/api/reply') return await handleReply(req, res);
    if (req.method === 'POST' && pathname === '/api/feedback') return await handleFeedback(req, res);
    if (pathname.startsWith('/api/')) return send(res, 404, { error: 'not_found' });
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain');
    serveStatic(req, res);
  } catch (e) {
    console.error('[server]', e.message);
    if (!res.headersSent) send(res, 500, { error: 'server' });
  }
});

if (require.main === module) {
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Clearspeak running at http://localhost:${PORT}`);
    console.log(KEY ? `Voice engine: OpenAI Realtime (${REALTIME_MODEL})` : 'Voice engine: browser speech (no OPENAI_API_KEY set). Add a key for the full realtime experience.');
  });
}

module.exports = { buildRealtimeSession, FEEDBACK_SCHEMA, server };
