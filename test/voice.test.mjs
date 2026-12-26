// The voice engine, driven by a stand-in for the browser's speech recognition and speech synthesis.
// The stand-in copies how Chrome behaves: interim results first, "end" arriving a little after abort(), and so on.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// ---------- A clock moved by hand, so waits of several seconds take no time ----------
let now = 1_700_000_000_000, timers = [], ids = 0;
Date.now = () => now;
const add = (fn, ms, every) => { timers.push({ id: ++ids, at: now + (ms || 0), fn, every }); return ids; };
globalThis.setTimeout = (fn, ms) => add(fn, ms);
globalThis.setInterval = (fn, ms) => add(fn, ms, ms);
globalThis.clearTimeout = globalThis.clearInterval = (id) => { timers = timers.filter((t) => t.id !== id); };
const settle = () => new Promise((r) => { setImmediate(r); });
async function pass(ms) {
  const end = now + ms;
  for (;;) {
    await settle();
    timers.sort((a, b) => a.at - b.at || a.id - b.id);
    const t = timers[0];
    if (!t || t.at > end) break;
    now = Math.max(now, t.at);
    if (t.every) t.at = now + t.every; else timers.shift();
    t.fn();
  }
  now = end;
  await settle();
}

// ---------- Stand-ins for the browser ----------
let rec, starts = 0, level = 0, micBlocked = false, micPrompt = null, pack = 'unavailable', installs = 0;
class FakeRecognition {
  static async available({ langs, processLocally }) { assert.ok(processLocally && langs.length === 1); return pack; }
  static async install() { installs++; if (pack === 'broken') throw new Error('NetworkError'); pack = 'available'; return true; }
  get processLocally() { return !!this.isLocal; }
  set processLocally(v) { this.isLocal = v; }
  constructor() { rec = this; this.running = false; this.results = []; }
  start() { if (this.running) throw new Error('InvalidStateError'); this.running = true; this.results = []; starts++; }
  abort() { if (this.running && !this.ending) { this.ending = true; setTimeout(() => this.finish(), 30); } }
  stop() { this.abort(); }
  finish(error) { this.running = this.ending = false; if (error) this.onerror?.({ error }); this.onend?.(); }
  hear(text, isFinal = false) {
    if (!this.running) return;
    const r = Object.assign([{ transcript: text }], { isFinal });
    const last = this.results.length - 1;
    if (last >= 0 && !this.results[last].isFinal) this.results[last] = r; else this.results.push(r);
    this.onresult?.({ results: this.results });
  }
}
const synth = {
  speaking: false, pending: false, paused: false, spoken: [],
  getVoices: () => [{ name: 'Google US English', lang: 'en-US' }], addEventListener() {}, resume() {},
  speak(u) { this.speaking = true; this.spoken.push(u.text.trim()); this.timer = setTimeout(() => { this.speaking = false; u.onend?.(); }, u.text.length * 60); },
  cancel() { clearTimeout(this.timer); this.speaking = false; },
};
const track = { enabled: true, stopped: 0, stop() { this.stopped++; } };
Object.assign(globalThis, {
  window: globalThis, webkitSpeechRecognition: FakeRecognition, speechSynthesis: synth,
  SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
  AudioContext: class {
    createAnalyser() { return { getByteTimeDomainData(b) { b.fill(128 + 32 * level); } }; }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    async close() {}
  },
});
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
  userAgent: 'Mozilla/5.0 Chrome/150 Safari/537.36',
  mediaDevices: { async getUserMedia() { await micPrompt; if (micBlocked) throw new Error('NotAllowedError'); return { getTracks: () => [track], getAudioTracks: () => [track] }; } },
} });

const { BrowserEngine, hearingTest, hearingMessage, localSpeech, downloadLocalSpeech } = await import('../public/js/voice-browser.js');
const { InterviewFlow, classify } = await import('../public/js/interview/flow.js');
const { guessSpeechLang, speechLangOf } = await import('../public/js/scenarios.js');

beforeEach(() => { timers = []; starts = 0; level = 0; micBlocked = false; pack = 'unavailable'; installs = 0; synth.speaking = false; synth.spoken = []; });

// Talks like a person: words arrive one by one as interim results and are then confirmed.
async function speak(text, { confirm = true } = {}) {
  const w = text.split(' ');
  for (let i = 1; i <= w.length; i++) { rec.hear(w.slice(0, i).join(' ')); await pass(400); }
  if (confirm) rec.hear(text, true);
}

async function begin(options = {}, settings = {}) {
  const log = { turns: [], notices: [], lost: 0, spoken: 0 };
  let n = 0;
  const engine = new BrowserEngine({ halfDuplex: true, isCommand: (t) => !!classify(t), getReply: async () => `This is line number ${++n}.`, ...options });
  engine.on('turn', (t) => log.turns.push(t));
  engine.on('notice', (m) => log.notices.push(m));
  engine.on('recognition-lost', () => { log.lost++; });
  engine.on('spoken', () => { log.spoken++; });
  const started = engine.start({ silenceMs: 2600, ...settings });
  await pass(100);
  await started;
  return { engine, log, said: () => log.turns.filter((t) => t.role === 'user').map((t) => t.text) };
}
const untilListening = async (engine) => { for (let i = 0; i < 200 && engine.state !== 'listening'; i++) await pass(200); await pass(300); assert.equal(engine.state, 'listening'); };

test('recognition uses the speaker\'s own English, the voice uses the coach\'s accent', async () => {
  assert.equal(guessSpeechLang('en-US', 'Asia/Kolkata'), 'en-IN');
  assert.equal(guessSpeechLang('en-GB', 'Asia/Kolkata'), 'en-GB', 'a deliberate browser setting wins');
  assert.equal(guessSpeechLang('de-DE', 'Europe/Berlin'), 'en-US');
  assert.equal(speechLangOf({ speechLang: 'en-AU', accent: 'en-GB' }), 'en-AU');
  assert.equal(speechLangOf({ speechLang: '', accent: 'en-GB' }), 'en-GB');
  const { engine } = await begin({}, { lang: 'en-IN', accent: 'en-US' });
  assert.equal(rec.lang, 'en-IN');
  assert.equal(engine.voice.lang, 'en-US');
  engine.stop();
});

test('listens only after the interviewer has finished speaking', async () => {
  const { engine, log } = await begin();
  assert.equal(engine.state, 'coach-speaking');
  assert.equal(rec.running, false, 'the interviewer can\'t hear itself');
  await untilListening(engine);
  assert.equal(rec.running, true);
  assert.equal(log.spoken, 1);
  engine.stop();
});

test('a thinking pause does not end the answer, a real pause does', async () => {
  const { engine, said } = await begin();
  await untilListening(engine);
  await speak('I rebuilt the search page of our library app because');
  await pass(4000);
  assert.deepEqual(said(), [], 'still waiting after "because"');
  await speak('the old one was slow and students complained about it');
  await pass(2000);
  assert.deepEqual(said(), []);
  await pass(1000);
  assert.deepEqual(said(), ['I rebuilt the search page of our library app because the old one was slow and students complained about it']);
  await pass(100);
  assert.equal(engine.state, 'coach-speaking');
  engine.stop();
});

test('nothing is lost when recognition stops by itself in the middle of an answer', async () => {
  const { engine, said } = await begin();
  await untilListening(engine);
  await speak('First I measured every query and', { confirm: false });
  const before = starts;
  rec.finish(); // Chrome does this about once a minute
  await pass(400);
  assert.equal(starts, before + 1);
  await speak('then I added an index to the slowest one');
  await pass(3000);
  assert.deepEqual(said(), ['First I measured every query and then I added an index to the slowest one']);
  engine.stop();
});

test('words confirmed after the turn has ended are not taken for a new answer', async () => {
  const { engine, said } = await begin();
  await untilListening(engine);
  await speak('I led a team of four people in my last project', { confirm: false });
  assert.equal(engine.finishTurn(), true);
  rec.hear('I led a team of four people in my last project', true); // the late confirmation
  await untilListening(engine);
  await pass(5000);
  assert.equal(said().length, 1);
  engine.stop();
});

test('pressing Done before the words arrive ends the answer as soon as they do', async () => {
  const { engine, said } = await begin();
  await untilListening(engine);
  assert.equal(engine.finishTurn(), false);
  rec.hear('My greatest strength is patience', true);
  await pass(600);
  assert.deepEqual(said(), ['My greatest strength is patience']);
  engine.stop();
});

test('a request such as "repeat the question" is answered quickly', async () => {
  const { engine, said } = await begin();
  await untilListening(engine);
  await speak('Can you repeat the question please');
  await pass(1100);
  assert.equal(said().length, 1);
  engine.stop();
});

test('pausing in the middle of an answer keeps it open', async () => {
  const { engine, log, said } = await begin();
  await untilListening(engine);
  await speak('In my last job I looked after the payment service');
  engine.setPaused(true);
  await pass(60_000);
  assert.deepEqual(said(), []);
  engine.setPaused(false);
  await pass(400);
  await speak('and I reduced the number of failed payments by half');
  await pass(3000);
  assert.deepEqual(said(), ['In my last job I looked after the payment service and I reduced the number of failed payments by half']);
  const t = log.turns.find((x) => x.role === 'user');
  assert.ok(t.end - t.start < 15_000, 'the paused minute does not count as speaking time');
  engine.stop();
});

test('pausing while the interviewer speaks says the line again afterwards', async () => {
  const { engine } = await begin();
  engine.setPaused(true);
  await pass(5000);
  assert.deepEqual(synth.spoken, ['This is line number 1.']);
  engine.setPaused(false);
  await untilListening(engine);
  assert.deepEqual(synth.spoken, ['This is line number 1.', 'This is line number 1.']);
  engine.stop();
});

test('asking to hear the question again does not lose what was already said', async () => {
  const { engine, log, said } = await begin();
  await untilListening(engine);
  await speak('Well I once had to learn a new framework');
  engine.repeat('This is line number 1.');
  await pass(3000);
  await speak('in two weeks and I did it by building a small project');
  await pass(3200);
  assert.deepEqual(said(), ['Well I once had to learn a new framework in two weeks and I did it by building a small project']);
  assert.equal(log.turns.filter((t) => t.role === 'coach').length <= 2, true, 'the repeated line is not stored twice');
  engine.stop();
});

test('without a connection it says so, stops retrying and offers typing', async () => {
  const { engine, log } = await begin();
  await untilListening(engine);
  for (let i = 0; i < 4; i++) { rec.finish('network'); await pass(5000); }
  assert.equal(log.lost, 1);
  assert.match(log.notices.at(-1), /internet connection/);
  const before = starts;
  await pass(60_000);
  assert.equal(starts, before);
  engine.stop();
});

test('hearing sound but no words restarts recognition, then warns', async () => {
  const { engine, log, said } = await begin();
  await untilListening(engine);
  const before = starts;
  level = 0.4;
  await pass(4600);
  assert.equal(starts, before + 1, 'restarted once');
  assert.deepEqual(log.notices, []);
  await pass(5000);
  assert.equal(log.lost, 1);
  assert.match(log.notices[0], /no words are coming back/);
  await speak('Now it works and I can answer the question');
  await pass(6000); // the room is still noisy, so it waits a little longer
  assert.equal(said().length, 1);
  engine.stop();
});

test('a silent room is not reported as a problem while someone thinks', async () => {
  const { engine, log } = await begin();
  await untilListening(engine);
  await pass(20_000);
  assert.deepEqual(log.notices, []);
  engine.stop();
});

test('in open conversation the coach can be interrupted, but not by its own voice', async () => {
  const { engine, log } = await begin({ halfDuplex: false, isCommand: null, getReply: async () => 'Welcome to the practice session about your weekend plans.' });
  await pass(500);
  assert.equal(engine.state, 'coach-speaking');
  rec.hear('welcome to the practice session');
  assert.equal(engine.speaking, true, 'its own voice is ignored');
  rec.hear('sorry can I ask something first');
  assert.equal(engine.speaking, false);
  assert.equal(engine.interruptions, 1);
  assert.equal(log.turns[0].interrupted, true);
  engine.stop();
});

test('an unfinished answer is kept when the interview is ended', async () => {
  const { engine, said } = await begin();
  await untilListening(engine);
  await speak('I was about to explain how I fixed it', { confirm: false });
  engine.stop();
  assert.deepEqual(said(), ['I was about to explain how I fixed it']);
  const before = starts;
  await pass(10_000);
  assert.equal(starts, before);
});

test('speech recognition on this computer never falls back to the online service', async () => {
  const run = async (local) => {
    const engine = new BrowserEngine({ halfDuplex: true, getReply: async () => 'Hello there.' }), notices = [];
    let lost = 0;
    engine.on('notice', (n) => notices.push(n)); engine.on('recognition-lost', () => lost++);
    const started = engine.start({ silenceMs: 2600, lang: 'en-IN', local });
    await pass(3000); await started;
    return { engine, notices, lost: () => lost };
  };
  pack = 'available';
  let r = await run(true);
  assert.equal(rec.processLocally, true);
  assert.ok(starts > 0);
  assert.equal(r.lost(), 0);
  r.engine.stop();

  r = await run(false);
  assert.equal(rec.processLocally, false, 'online unless chosen');
  r.engine.stop();

  // The download is missing: say so and let the user type. Going online anyway would send their voice away.
  pack = 'downloadable'; starts = 0;
  r = await run(true);
  assert.equal(starts, 0);
  assert.equal(r.lost(), 1);
  assert.match(r.notices[0], /isn't downloaded/);
  r.engine.stop();
});

test('speech recognition can be downloaded, and a failed download is reported', async () => {
  assert.equal(await localSpeech('en-IN'), 'unavailable');
  pack = 'downloadable';
  assert.equal(await downloadLocalSpeech('en-IN'), true);
  assert.equal(installs, 1);
  assert.equal(await downloadLocalSpeech('en-IN'), true);
  assert.equal(installs, 1, 'only once');
  pack = 'broken';
  assert.equal(await downloadLocalSpeech('en-IN'), false);
  const sound = { result: 'sound', text: '' };
  assert.match(hearingMessage(sound), /internet connection/);
  assert.match(hearingMessage(sound, { canSwitch: true }), /online speech service isn't answering/);
  assert.doesNotMatch(hearingMessage(sound, { local: true }), /internet|online/);
  const check = hearingTest({ lang: 'en-IN', local: true });
  await pass(200);
  rec.finish('language-not-supported');
  await pass(200);
  const heard = await check;
  assert.equal(heard.result, 'missing');
  assert.match(hearingMessage(heard, { local: true }), /isn't downloaded/);
});

test('leaving while the microphone prompt is open turns everything off', async () => {
  let allow;
  micPrompt = new Promise((r) => { allow = r; });
  const engine = new BrowserEngine({ halfDuplex: true, getReply: async () => 'Hello there.' });
  const started = engine.start({ silenceMs: 2600 });
  await pass(500);
  engine.stop();
  const before = track.stopped;
  allow(); micPrompt = null;
  await pass(5000);
  await started;
  assert.equal(track.stopped, before + 1, 'the microphone is released');
  assert.deepEqual(synth.spoken, []);
  assert.equal(starts, 0);
});

test('a whole interview by voice', async () => {
  const questions = [{ id: 'a', category: 'intro', text: 'Tell me about yourself.' }, { id: 'b', category: 'behavioural', text: 'Describe a hard problem you solved.' }];
  const flow = new InterviewFlow({ setup: { role: 'Java developer' }, questions, name: 'Sam' });
  let first = true;
  const { engine, log } = await begin({
    isCommand: (t) => (flow.phase === 'question' ? !!classify(t) : t.split(' ').length <= 5),
    getReply: async () => { if (first) { first = false; return flow.opener(); } return flow.reply(); },
  });
  engine.on('turn', (t) => { if (t.role === 'user') flow.recordTurn(t); });
  const answer = async (text) => { await untilListening(engine); await speak(text); await pass(5000); };
  await answer('Hi Alex nice to meet you');
  assert.equal(flow.index, 0);
  assert.ok(synth.spoken.includes('Nice to meet you too.'));
  await answer('I am a final year student and I have built two web projects one of them for my college library because I enjoy making useful tools for other people around me');
  assert.equal(flow.index, 1);
  await answer('Our server kept crashing so I checked the logs and I found that the memory was too low and I changed the settings and I tested it again for a week');
  assert.equal(flow.items[1].followUps.length, 1, 'asks for the missing result');
  await answer('As a result it has not crashed since then and users noticed');
  assert.equal(flow.phase, 'closing');
  await answer('No thank you');
  await pass(15_000);
  assert.equal(flow.phase, 'done');
  assert.match(synth.spoken.join(' '), /Thank you for your time, Sam/);
  assert.equal(log.turns.filter((t) => t.role === 'user').length, 5);
  assert.deepEqual(log.notices, []);
  engine.stop();
});

test('the microphone check tells words, sound, silence and a blocked microphone apart', async () => {
  const run = async (during) => { const p = hearingTest({ lang: 'en-US' }); await pass(200); await during?.(); await pass(9100); const r = await p; return [r.result, hearingMessage(r)]; };
  assert.deepEqual(await run(() => rec.hear('I am ready', true)), ['words', 'Ready. We heard: “I am ready”']);
  level = 0.5;
  assert.match((await run()).join(), /^sound,.*no words came back/);
  level = 0;
  assert.match((await run()).join(), /^silence,/);
  micBlocked = true;
  assert.match((await run()).join(), /^blocked,/);
});

test('a word or two fills the wait for a slow reply, and is not part of the conversation', async () => {
  let wait = 0;
  const { engine, log } = await begin({ filler: () => 'I see.', getReply: () => new Promise((r) => { setTimeout(() => r('What did you learn from it?'), wait); }) });
  await untilListening(engine);
  wait = 3000;
  await speak('I built four services in Java for a food delivery company');
  await pass(2600 + 1500);
  assert.equal(synth.spoken.at(-1), 'I see.');
  assert.equal(rec.running, true, 'listening again while the reply is prepared');
  await untilListening(engine);
  assert.equal(synth.spoken.at(-1), 'What did you learn from it?');
  assert.ok(!log.turns.some((t) => t.text === 'I see.'));

  wait = 100; // a quick reply needs no filler
  const before = synth.spoken.length;
  await speak('I learned to measure before I change anything in the code');
  await pass(2600 + 500);
  await untilListening(engine);
  assert.deepEqual(synth.spoken.slice(before), ['What did you learn from it?']);

  wait = 5000; // still talking: the interviewer stays quiet
  await speak('My strongest skill is explaining hard things in simple words');
  await pass(2600 + 200);
  const count = synth.spoken.length;
  await speak('and I also enjoy teaching other people');
  assert.equal(synth.spoken.length, count);
  engine.stop();
});
