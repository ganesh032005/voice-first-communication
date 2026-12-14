// Checks the server's OpenAI relays against a mock upstream (no real key or network needed).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';

const seen = [];
const mock = http.createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  seen.push({ url: req.url, headers: req.headers, body });
  if (req.url === '/v1/realtime/calls') {
    res.writeHead(201, { 'Content-Type': 'application/sdp', Location: '/v1/realtime/calls/rtc_123' });
    return res.end('v=0\r\no=- answer\r\n');
  }
  if (req.url === '/v1/responses') {
    const parsed = JSON.parse(body);
    const isFeedback = !!parsed.text?.format;
    const out = isFeedback ? JSON.stringify({
      summary: 'Good.', strengths: ['a', 'b'], improvements: [{ title: 't', why: 'w', how: 'h' }],
      rewrites: [], followUp: { title: 'f', instructions: 'i', minutes: 3 },
      scores: Object.fromEntries(['clarity', 'pacing', 'fillers', 'confidence', 'structure', 'listening', 'tone'].map((k) => [k, { score: 4, observation: 'o' }])),
    }) : 'Sure, tell me more.';
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ output_text: out }));
  }
  res.writeHead(404); res.end();
});

await new Promise((r) => mock.listen(0, '127.0.0.1', r));
process.env.OPENAI_BASE_URL = `http://127.0.0.1:${mock.address().port}/v1`;
process.env.OPENAI_API_KEY = 'sk-test-not-real';
const { server } = createRequire(import.meta.url)('../server.js');
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

test.after(() => { server.close(); mock.close(); });

test('status reports realtime when a key is configured', async () => {
  const s = await (await fetch(`${base}/api/status`)).json();
  assert.equal(s.realtime, true);
  assert.equal(s.models.realtime, 'gpt-realtime-2.1');
});

test('session relay posts multipart sdp + session and returns the SDP answer', async () => {
  const r = await fetch(`${base}/api/session`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sdp: 'v=0\r\no=- offer\r\n', options: { voice: 'cedar', speed: 1.1, difficulty: 'easy', instructions: 'Be kind.', language: 'en' } }),
  });
  assert.equal(r.status, 200);
  assert.match(await r.text(), /o=- answer/);
  const up = seen.find((s) => s.url === '/v1/realtime/calls');
  assert.equal(up.headers.authorization, 'Bearer sk-test-not-real');
  assert.match(up.headers['content-type'], /multipart\/form-data/);
  assert.match(up.body, /name="sdp"[\s\S]*o=- offer/);
  const sessionJson = JSON.parse(up.body.match(/name="session"\r\n(?:Content-Type:[^\r]*\r\n)?\r\n([\s\S]*?)\r\n--/)[1]);
  assert.equal(sessionJson.audio.output.voice, 'cedar');
  assert.equal(sessionJson.audio.input.turn_detection.eagerness, 'low');
  assert.equal(sessionJson.instructions, 'Be kind.');
});

test('session relay rejects a malformed offer', async () => {
  const r = await fetch(`${base}/api/session`, { method: 'POST', body: JSON.stringify({ sdp: 'nope' }) });
  assert.equal(r.status, 400);
});

test('feedback relay uses strict json_schema and returns parsed feedback', async () => {
  const r = await fetch(`${base}/api/feedback`, {
    method: 'POST', body: JSON.stringify({ transcript: [{ role: 'user', text: 'hello there' }], metrics: { userWords: 2 }, scenario: 'x', goals: 'y' }),
  });
  assert.equal(r.status, 200);
  const f = await r.json();
  assert.equal(f.scores.clarity.score, 4);
  const up = JSON.parse(seen.filter((s) => s.url === '/v1/responses').pop().body);
  assert.equal(up.text.format.type, 'json_schema');
  assert.equal(up.text.format.strict, true);
  assert.match(up.input[0].content, /Never penalise accent/);
});

test('reply relay returns coach text', async () => {
  const r = await fetch(`${base}/api/reply`, { method: 'POST', body: JSON.stringify({ instructions: 'x', history: [{ role: 'user', text: 'hi' }] }) });
  assert.deepEqual(await r.json(), { text: 'Sure, tell me more.' });
});

test('static files cannot escape the public folder', async () => {
  const r = await fetch(`${base}/..%2fserver.js`);
  assert.notEqual(r.status, 200);
});
