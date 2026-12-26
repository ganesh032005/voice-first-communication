// Interview logic: question plans, answer analysis, conversation flow and what is stored.
import test from 'node:test';
import assert from 'node:assert/strict';
import { QUESTIONS, CATEGORIES, buildPlan, roleFamily, categorise, mergeTailored } from '../public/js/interview/bank.js';
import { analyzeAnswer, buildReport, applyAiScore } from '../public/js/interview/analysis.js';
import { InterviewFlow, classify, allTurns } from '../public/js/interview/flow.js';
import { withoutWords, hasWords, recentQuestionIds, bestScores } from '../public/js/interview/session.js';
import { pauseAllowance, splitForSpeech } from '../public/js/voice-browser.js';

// A turn spoken at a given pace.
const t0 = 1_700_000_000_000;
const say = (text, wpm = 140) => ({ text, start: t0, end: t0 + (text.split(/\s+/).length / wpm) * 60_000 });
const BEHAVIOURAL = { category: 'behavioural', text: 'Tell me about a time you solved a difficult problem.' };

const STRONG = say('In my final year project we were building a library app for our college and the search page took eight seconds to load. My task was to make it usable before the demo in two weeks. First I measured every query and I found that one of them scanned the whole table. Then I added an index and I rewrote the query so that it only loaded ten books at a time. For example the title search no longer touched the author table. I also asked two classmates to test it on slow phones because most students use those. As a result the page loaded in under one second, we finished the demo on time, and our professor asked us to share the approach with the other groups.');
const WEAK = say('um so yeah i think we just kind of had like some problems you know and uh we sort of fixed it i guess so yeah');

test('every question is complete and plans never repeat one', () => {
  assert.equal(new Set(QUESTIONS.map((q) => q.id)).size, QUESTIONS.length);
  for (const q of QUESTIONS) { assert.ok(CATEGORIES[q.category], q.id); assert.ok(q.text && q.tip, q.id); }
  for (const type of ['mixed', 'behavioural', 'technical', 'hr']) for (const count of [3, 5, 8]) for (const role of ['Java developer', 'Nurse', '']) {
    const plan = buildPlan({ role, type, count });
    assert.equal(plan.length, count);
    assert.equal(new Set(plan.map((q) => q.id)).size, count, `${type} ${count} ${role}`);
    assert.equal(plan[0].category, 'intro');
  }
});

test('plans fit the role and avoid recently used questions', () => {
  assert.equal(roleFamily('Senior Java Developer'), 'software');
  assert.equal(roleFamily('Data analyst'), 'data');
  assert.equal(roleFamily('Business analyst'), 'product');
  assert.equal(roleFamily('Astronaut'), 'general');
  const plan = buildPlan({ role: 'Java developer', type: 'technical', count: 5 });
  assert.ok(plan.filter((q) => q.category === 'technical').every((q) => q.family === 'software'));
  const behavioural = QUESTIONS.filter((q) => q.category === 'behavioural').map((q) => q.id);
  const seen = behavioural.slice(0, -2);
  const next = buildPlan({ type: 'mixed', count: 3, seen }).find((q) => q.category === 'behavioural');
  assert.ok(!seen.includes(next.id));
  // Someone without work experience is never asked why they are leaving their job.
  for (let i = 0; i < 40; i++) assert.ok(!buildPlan({ type: 'hr', level: 'student', count: 8 }).some((q) => /leaving your current role/.test(q.text)));
});

test('tailored questions replace bank questions but keep the opener', () => {
  const plan = buildPlan({ role: 'Java developer', count: 5 });
  const out = mergeTailored(plan, ['Tell me about a time you debugged a production issue?', 'How does the JVM manage memory?']);
  assert.equal(out.length, 5);
  assert.equal(out[0].id, plan[0].id);
  assert.equal(out.filter((q) => q.tailored).length, 2);
  assert.equal(out.find((q) => /debugged/.test(q.text)).category, 'behavioural');
  assert.equal(categorise('Why do you want to work here?'), 'motivation');
  assert.equal(categorise('What would you do if a release failed?'), 'situational');
  assert.equal(mergeTailored(plan, Array(9).fill('How does this work in practice?')).length, 5);
});

test('a complete answer scores far higher than a vague one', () => {
  const strong = analyzeAnswer(BEHAVIOURAL, [STRONG]);
  const weak = analyzeAnswer(BEHAVIOURAL, [WEAK]);
  assert.deepEqual(strong.missing, []);
  assert.ok(strong.overall >= 80, `strong ${strong.overall}`);
  assert.ok(weak.overall <= 50, `weak ${weak.overall}`);
  assert.ok(weak.fixes.length >= 1);
  assert.ok(strong.wpm > 130 && strong.wpm < 150);
  assert.ok(strong.strengths.length >= 2);
});

test('missing results and team-only answers get specific advice', () => {
  const noResult = analyzeAnswer(BEHAVIOURAL, [say('In my last internship there was a problem with the login page and I was asked to look at it. I checked the logs and I talked to the backend team and I wrote a small script to reproduce the bug because nobody could see it happen on their own machine.')]);
  assert.ok(noResult.missing.some((m) => m.id === 'result'));
  assert.equal(noResult.fixes[0].id, 'result');
  const team = analyzeAnswer(BEHAVIOURAL, [say('During our project we had a deadline and we split the work and we built the app and we tested it and our team worked every night and we finished it on time and our professor was happy with what we made together as a group.')]);
  assert.ok(team.fixes.some((f) => f.id === 'ownership'));
});

test('typed, skipped and very short answers are handled', () => {
  const typed = analyzeAnswer(BEHAVIOURAL, [{ ...STRONG, typed: true }]);
  assert.equal(typed.scores.delivery, null);
  assert.equal(typed.wpm, null);
  assert.ok(typed.overall > 70);
  const skipped = analyzeAnswer(BEHAVIOURAL, []);
  assert.equal(skipped.skipped, true);
  assert.equal(skipped.overall, 0);
  assert.ok(analyzeAnswer(BEHAVIOURAL, [say('I fixed a bug once')]).overall <= 30);
});

test('reports average answers, count skips and rank priorities', () => {
  const items = [{ id: 'a', analysis: analyzeAnswer(BEHAVIOURAL, [STRONG]) }, { id: 'b', analysis: analyzeAnswer(BEHAVIOURAL, [WEAK]) }, { id: 'c', analysis: analyzeAnswer(BEHAVIOURAL, []) }];
  const r = buildReport(items);
  assert.equal(r.answered, 2);
  assert.equal(r.skipped, 1);
  assert.equal(r.bestId, 'a');
  assert.ok(r.overall < items[0].analysis.overall);
  assert.ok(r.priorities.length >= 1 && r.priorities.length <= 3);
  const boosted = applyAiScore(items[1].analysis, 5);
  assert.ok(boosted.scores.content > items[1].analysis.scores.content);
  assert.equal(applyAiScore(boosted, 1), boosted, 'an AI score is applied once');
});

test('praise never contradicts the advice beside it', () => {
  // One clean answer and one full of fillers: "few filler words" must not appear next to "swap fillers for pauses".
  const items = [STRONG, WEAK, say(`um ${WEAK.text} um uh you know basically um`)].map((t, i) => ({ id: String(i), analysis: analyzeAnswer(BEHAVIOURAL, [t]) }));
  const r = buildReport(items);
  assert.ok(items[0].analysis.strengths.some((s) => s.id === 'fillers'));
  assert.ok(r.priorities.some((p) => p.id === 'fillers'), r.priorities.map((p) => p.id).join());
  assert.ok(!r.strengths.some((line) => /filler/.test(line)));
  assert.ok(r.strengths.every((line) => typeof line === 'string'));
  const short = analyzeAnswer(BEHAVIOURAL, [say(STRONG.text.split(' ').slice(0, 60).join(' '))]);
  assert.match(short.fixes.find((f) => f.id === 'short').how, /You spoke for 0:26\..*aim for 1:15 to 2:30/);
  assert.match(analyzeAnswer(BEHAVIOURAL, [{ text: STRONG.text.split(' ').slice(0, 60).join(' '), typed: true }]).fixes.find((f) => f.id === 'short').how, /takes about 0:26 to say/);
});

test('interviews saved by another version of the app still open', () => {
  const analysis = analyzeAnswer(BEHAVIOURAL, [WEAK]);
  const old = { ...analysis, strengths: ['You used numbers.'], fixes: [...analysis.fixes, { id: 'retired-advice', title: 'Old', how: 'Old', weight: 99 }] };
  const r = buildReport([{ id: 'a', analysis: old }, { id: 'b', analysis }]);
  assert.equal(r.answered, 2);
  assert.ok(!r.priorities.some((p) => p.id === 'retired-advice'));
});

test('requests to the interviewer are told apart from answers', () => {
  assert.equal(classify('Could you repeat the question please?'), 'repeat');
  assert.equal(classify('Sorry, I don\'t understand the question'), 'rephrase');
  assert.equal(classify('Give me a moment to think'), 'think');
  assert.equal(classify('Can we skip this one'), 'skip');
  assert.equal(classify('I don\'t know'), 'unsure');
  assert.equal(classify('Do you mean at college or at work'), 'clarify');
  assert.equal(classify('Can I talk about a college project'), 'clarify');
  assert.equal(classify('I was responsible for the next release and I had to repeat the tests every single night before we could ship it'), null);
  assert.equal(classify('My greatest strength is patience'), null);
});

// Plays one user turn and speaks the reply, as the voice engine does.
async function turn(flow, text, extra = {}) {
  flow.recordTurn({ ...say(text), ...extra });
  const line = await flow.reply();
  line.commit();
  return line.text;
}
const plan = [{ id: 'x1', category: 'intro', text: 'Tell me about yourself.' }, { id: 'x2', category: 'behavioural', text: 'Describe a hard problem you solved.' }, { id: 'x3', category: 'strengths', text: 'What is your greatest strength?' }];
const INTRO = 'I am a final year student and I have built two web projects, one of them for my college library, and I worked as an intern last summer. I am looking for this role because I enjoy building useful tools for people.';

test('a whole interview runs from greeting to goodbye without AI', async () => {
  const flow = new InterviewFlow({ setup: { role: 'Java developer' }, questions: plan, name: 'Sam' });
  assert.match(flow.opener(), /Hi Sam, I'm Alex.*3 questions for the Java developer role.*Tell me about yourself\.$/);
  assert.match(await turn(flow, INTRO), /Describe a hard problem you solved\.$/);
  const follow = await turn(flow, 'There was a problem with the server in my project and I checked the logs and I changed the settings because the memory was too low for the number of users we had.');
  assert.match(follow, /turn out|result/i);
  assert.equal(flow.items[1].followUps.length, 1);
  assert.match(await turn(flow, 'In the end it was twice as fast.'), /Last question\. What is your greatest strength\?$/);
  assert.match(await turn(flow, STRONG.text), /any questions for me\?$/);
  assert.equal(flow.phase, 'closing');
  assert.match(await turn(flow, 'What does the team look like?'), /Anything else/);
  assert.match(await turn(flow, 'No, thank you.'), /Thank you for your time, Sam/);
  assert.equal(flow.phase, 'done');
  assert.equal(allTurns(flow.items[1]).length, 2);
});

test('the AI is never asked about pay and other facts it cannot know', async () => {
  const sent = [];
  const flow = new InterviewFlow({ questions: plan.slice(0, 1), hasAI: true, ask: async (kind, { answer }) => { sent.push(answer); return 'You would pair with a senior developer first.'; } });
  flow.phase = 'closing';
  assert.match(await turn(flow, 'What is the salary for this role?'), /ask the hiring manager/);
  assert.deepEqual(sent, []);
  assert.match(await turn(flow, 'What would my first month look like?'), /^You would pair with a senior developer/);
  assert.equal(sent.length, 1);
});

test('repeat, think, unsure and skip behave like a real interviewer', async () => {
  const flow = new InterviewFlow({ questions: plan });
  assert.equal(await turn(flow, 'Can you repeat that?'), 'Of course. Tell me about yourself.');
  assert.match(await turn(flow, 'Let me think'), /take your time/);
  assert.match(await turn(flow, 'I don\'t know'), /That's okay\. Think of anything/);
  assert.equal(flow.index, 0);
  assert.match(await turn(flow, 'I don\'t know'), /move on\. Describe a hard problem/);
  assert.match(await turn(flow, 'Skip'), /Last question/);
  assert.equal(allTurns(flow.items[0]).length + allTurns(flow.items[1]).length, 0, 'requests are not stored as answers');
});

test('a reply that is never spoken leaves the interview where it was', async () => {
  const flow = new InterviewFlow({ questions: plan });
  flow.recordTurn(say(INTRO));
  await flow.reply(); // dropped: the candidate started talking again
  assert.equal(flow.index, 0);
  flow.recordTurn(say('And I also enjoy teaching other students how to code.'));
  (await flow.reply()).commit();
  assert.equal(flow.index, 1);
  assert.equal(flow.items[0].turns.length, 2);
  assert.equal(flow.items[1].turns.length, 0);
});

test('AI words the follow-up, and failures fall back to built-in lines', async () => {
  const asked = [];
  const ai = new InterviewFlow({ questions: plan.slice(1), hasAI: true, ask: async (kind, p) => { asked.push([kind, p.gap]); return 'Which settings did you change?'; } });
  assert.equal(await turn(ai, 'There was a server problem.'), 'Which settings did you change?');
  assert.deepEqual(asked, [['followup', 'short']]);
  assert.equal(ai.lastAsked, 'Which settings did you change?');
  for (const ask of [async () => null, async () => { throw new Error('offline'); }]) {
    const flow = new InterviewFlow({ questions: plan.slice(1), hasAI: true, ask });
    assert.match(await turn(flow, 'There was a server problem.'), /tell me a bit more|expand/i);
  }
});

test('difficulty changes how often the interviewer follows up', async () => {
  const count = async (difficulty) => {
    const flow = new InterviewFlow({ questions: plan.slice(1), difficulty });
    for (let i = 0; i < 4 && flow.index === 0; i++) await turn(flow, STRONG.text);
    return flow.items[0].followUps.length;
  };
  assert.equal(await count('easy'), 0);
  assert.equal(await count('hard'), 1);
});

test('a single question ends after the answer', async () => {
  const flow = new InterviewFlow({ questions: [plan[1]], drill: true });
  assert.match(flow.opener(), /Let's practise one question/);
  await turn(flow, STRONG.text);
  assert.equal(flow.phase, 'done');
});

test('turning transcripts off removes every trace of what was said', () => {
  const secret = 'zanzibar';
  const item = { id: 'q1', questionId: 'intro-1', question: 'Q', turns: [{ text: secret }], followUps: [{ question: `Why ${secret}?`, turns: [{ text: secret }] }],
    analysis: { overall: 50 }, ai: { strength: `You mentioned ${secret}`, improve: 'More', stronger: `I like ${secret}` },
    attempts: [{ id: 'a', turns: [{ text: secret }], analysis: { overall: 70 }, ai: { stronger: secret } }] };
  const session = { id: 's', kind: 'interview', report: {}, items: [item], transcript: [{ text: secret }] };
  assert.equal(hasWords(session), true);
  const clean = withoutWords(session);
  assert.ok(!JSON.stringify(clean).includes(secret));
  assert.equal(hasWords(clean), false);
  assert.equal(clean.items[0].analysis.overall, 50, 'scores are kept');
  assert.ok(JSON.stringify(session).includes(secret), 'the original is not modified');
  assert.equal(bestScores([clean]).get('intro-1'), 70);
  assert.deepEqual(recentQuestionIds([clean]), ['intro-1']);
});

test('the pause allowance grows when someone is clearly not finished', () => {
  const done = 'I finished the project on time and the client was happy with it';
  assert.equal(pauseAllowance(done, 2600), 2600);
  assert.ok(pauseAllowance(`${done} because`, 2600) > 4000);
  assert.ok(pauseAllowance('Well', 2600) > 2600);
});

test('long speech is split without losing a character', () => {
  const text = `Hi Sam, I'm Alex. ${'This is a rather long sentence, with several parts, '.repeat(8)}and an end. Ready?`;
  const pieces = splitForSpeech(text);
  assert.equal(pieces.map((p) => p.text).join(''), text);
  for (const p of pieces) { assert.ok(p.text.length <= 221); assert.equal(text.slice(p.at, p.at + p.text.length), p.text); }
});

test('coaching notes wait while they are on hold, and none are lost', async () => {
  const { ReviewQueue } = await import('../public/js/interview/ai.js');
  const sent = [], realFetch = globalThis.fetch;
  let stuck = false;
  globalThis.fetch = (url, { body, signal }) => {
    const { answer } = JSON.parse(body);
    sent.push(answer);
    if (stuck) return new Promise((ok, no) => signal.addEventListener('abort', () => no(new Error('aborted'))));
    return Promise.resolve(new Response(JSON.stringify({ improve: 'Say more.', stronger: '' })));
  };
  try {
    const queue = new ReviewQueue({ provider: { id: 'ollama' }, setup: {}, held: true });
    const done = [];
    queue.on('done', ({ id }) => done.push(id));
    const settle = () => new Promise((r) => setTimeout(r, 20));
    queue.add({ id: 'q1', question: 'Q', answer: 'one' });
    queue.add({ id: 'q2', question: 'Q', answer: 'two' });
    await settle();
    assert.deepEqual(sent, []);
    stuck = true; queue.resume(); await settle();
    queue.hold(); await settle(); // interrupted halfway through the first one
    assert.deepEqual([sent, done, queue.pending], [['one'], [], 2]);
    stuck = false; queue.resume(); await settle();
    assert.deepEqual([sent, done, queue.pending], [['one', 'one', 'two'], ['q1', 'q2'], 0]);
  } finally { globalThis.fetch = realFetch; }
});

test('the interviewer says back what the candidate said, in their own words', async () => {
  const { echo } = await import('../public/js/interview/echo.js');
  assert.equal(echo('I read the logs and I found the cause so I added a connection pool for my team'), 'So you added a connection pool for your team.');
  assert.equal(echo('last summer I worked as an intern I build four services and I cut the response time by 30% I want this role', { n: 1 }), 'You said you cut the response time by 30%.');
  assert.equal(echo('I read the logs and I found that we opened a new connection for every order and so I added a connection pool As a result failures dropped'), 'So you added a connection pool.');
  assert.doesNotMatch(echo('I found that we opened a new connection for every order'), /^So you opened/, 'finding a mistake is not making it');
  assert.equal(echo('I read about your payment platform and I built it'), 'So you read about our payment platform.');
  for (const nothing of ['yes it was good', 'I don\'t know much about that but I can learn', 'I think so', '']) assert.equal(echo(nothing), '');
  const used = new Set(), text = 'I added a connection pool';
  assert.notEqual(echo(text, { used }), '');
  assert.equal(echo(text, { used }), '', 'never the same thing twice');
});

test('with AI, a complete answer gets a reaction and a follow-up before the next question', async () => {
  const asked = [];
  const flow = new InterviewFlow({ questions: plan, hasAI: true, ask: async (kind, p) => { asked.push([kind, p.echo, p.turns.length]); return `${p.echo} What was the hardest part?`; } });
  assert.match(await turn(flow, INTRO), /^So you .+\. What was the hardest part\?$/);
  assert.equal(flow.lastAsked, 'What was the hardest part?', 'Repeat says only the question');
  assert.match(await turn(flow, 'The search was slow because of the database so I added an index and I tested it with twelve students in the library.'), /^You said you .+\. Good, thank you\. Let's talk about something else\. Describe a hard problem you solved\.$/);
  assert.deepEqual([asked.length, asked[0][0], asked[0][2]], [1, 'followup', 2]);
  assert.match(await turn(flow, 'Can I talk about a college project'), /^Yes, that's fine\./);
  assert.match(await turn(flow, 'Do you mean at college or at work'), /^Either is fine/);
  assert.equal(flow.items[1].turns.length, 0, 'asking back is not an answer');
  flow.phase = 'closing';
  assert.match(await turn(flow, 'I read about your payment platform and it was interesting'), /anything you'd like to ask me\?$/);
});

test('a capable AI leads: each question comes from the answers, within the length of the interview', async () => {
  const asked = [];
  let step = (p) => ({ reaction: `Reaction ${asked.length}.`, move: p.move === 'follow_up' ? 'follow_up' : 'new_topic', question: `Led question ${asked.length}?` });
  const flow = new InterviewFlow({ setup: { resume: 'My résumé' }, questions: plan, difficulty: 'medium', hasAI: true, strong: true,
    ask: async (kind, p) => { asked.push([kind, p]); return kind === 'next' ? step(p) : kind === 'react' ? 'That makes sense.' : null; } });
  assert.match(flow.opener(), /ask more about what you tell me/);

  assert.equal(await turn(flow, INTRO), 'Reaction 1. Led question 1?');
  assert.deepEqual([asked[0][1].move, asked[0][1].resume, asked[0][1].turns.map((t) => t.role)], ['follow_up', 'My résumé', ['coach', 'user']]);
  assert.equal(flow.lastAsked, 'Led question 1?', 'Repeat says only the question');
  assert.match(await turn(flow, 'Can you repeat the question'), /Led question 1\?$/);

  assert.equal(await turn(flow, 'I chose it because the logs showed where the time went, and the cache was the quickest thing to add before the demo.'), 'Reaction 2. Led question 2?');
  assert.equal(asked[1][1].turns.length, 4, 'a request to repeat is not part of the conversation');
  assert.deepEqual([flow.index, flow.items[1].question, flow.items[1].tailored], [1, 'Led question 2?', true], 'the next topic is the one the AI asked');

  // Not knowing gets help. If the AI then fails, or asks the same thing again, a built-in line is used.
  await turn(flow, 'I don\'t know');
  assert.deepEqual([asked[2][1].unsure, asked[2][1].move], [true, plan.length > 2 ? 'either' : 'follow_up']);
  step = () => null;
  assert.match(await turn(flow, 'I once fixed a slow search in our college library app.'), /\?$/);
  step = () => ({ reaction: '', move: 'follow_up', question: 'Led question 1?' });
  assert.doesNotMatch(await turn(flow, 'I added an index and then I measured it again with my friends.'), /Led question 1/);

  // It always ends.
  step = () => ({ reaction: 'Okay.', move: 'follow_up', question: `Another question number ${asked.length}?` });
  for (let i = 0; i < 30 && flow.phase === 'question'; i++) await turn(flow, 'I measured it and then I explained the numbers to my team.');
  assert.equal(flow.phase, 'closing');
  assert.ok(flow.items.every((i) => i.followUps.length <= 3));
});

test('the candidate is told once when the AI cannot lead, and a usage limit does not switch it off', async () => {
  const { createAsker } = await import('../public/js/interview/ai.js');
  const real = globalThis.fetch;
  let status = 429, sent = 0;
  globalThis.fetch = async () => { sent++; return new Response(JSON.stringify({ question: 'Why?', text: 'x' }), { status }); };
  try {
    const told = [];
    const ask = createAsker({ provider: { id: 'groq' }, setup: {}, onTrouble: (limited) => told.push(limited) });
    for (let i = 0; i < 4; i++) assert.equal(await ask('next', {}), null);
    status = 200;
    assert.equal((await ask('next', {})).question, 'Why?');
    assert.deepEqual([sent, told], [5, [true]]);

    const other = [];
    const ask2 = createAsker({ provider: { id: 'groq' }, setup: {}, onTrouble: (limited) => other.push(limited) });
    status = 422;
    await ask2('next', {});
    assert.deepEqual(other, []);
    await ask2('next', {});
    assert.deepEqual(other, [false]);

    let switches = 0;
    const ask3 = createAsker({ provider: { id: 'groq' }, setup: {}, onSwitch: () => { switches++; } });
    globalThis.fetch = async () => new Response(JSON.stringify({ question: 'Why?', provider: 'gemini' }));
    await ask3('next', {}); await ask3('next', {});
    assert.equal(switches, 1);
  } finally { globalThis.fetch = real; }
});

// A ZIP archive with one uncompressed file, as Word would name it.
function zipOf(name, text) {
  const n = new TextEncoder().encode(name), d = new TextEncoder().encode(text);
  const local = new DataView(new ArrayBuffer(30)), entry = new DataView(new ArrayBuffer(46)), end = new DataView(new ArrayBuffer(22));
  local.setUint32(0, 0x04034b50, true); local.setUint16(26, n.length, true);
  entry.setUint32(0, 0x02014b50, true); entry.setUint32(20, d.length, true); entry.setUint16(28, n.length, true);
  end.setUint32(0, 0x06054b50, true); end.setUint16(10, 1, true); end.setUint32(16, 30 + n.length + d.length, true);
  return new Blob([local.buffer, n, d, entry.buffer, n, end.buffer]);
}

test('a Word résumé is read, and contact details are removed', async () => {
  const { readResume, tidyResume, ResumeError } = await import('../public/js/resume.js');
  const p = (t) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
  const xml = `<w:document>${p('Priya Sample')}${p('priya@example.com | +91 98765 43210 | linkedin.com/in/priya')}${p('Java Intern, Quick &amp; Bite, 2021 - 2025')}${p('Cut the menu response time by 30% with a Redis cache')}${p('LibTrack, a library app for four hundred students at my college')}<w:instrText>PAGE</w:instrText></w:document>`;
  const text = await readResume(zipOf('word/document.xml', xml));
  assert.equal(text, 'Priya Sample\nJava Intern, Quick & Bite, 2021 - 2025\nCut the menu response time by 30% with a Redis cache\nLibTrack, a library app for four hundred students at my college');
  assert.equal(tidyResume('Worked 2019 - 2021, 2021 - 2023\nCall (044) 2345-6789 0'), 'Worked 2019 - 2021, 2021 - 2023\nCall');

  const fails = (blob, why) => assert.rejects(readResume(blob), (e) => e instanceof ResumeError && why.test(e.message));
  await fails(zipOf('other.xml', 'x'), /could not be read/);
  await fails(new Blob([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1])]), /older Word file/);
  await fails(new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0])]), /can't be read/);
  await fails(new Blob(['Priya']), /No text was found/);
});
