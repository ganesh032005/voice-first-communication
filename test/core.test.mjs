import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { analyze, findFillers, describeMetrics } from '../public/js/metrics.js';
import { localFeedback } from '../public/js/feedback.js';
import { recommend, buildInstructions, getScenario, ScriptedCoach } from '../public/js/scenarios.js';

const require = createRequire(import.meta.url);
const { buildRealtimeSession, FEEDBACK_SCHEMA } = require('../server.js');

const t0 = 1_700_000_000_000;
const convo = [
  { role: 'coach', text: 'Tell me about a project you led.', start: t0, end: t0 + 2500 },
  { role: 'user', text: 'Um, so I think I led a, uh, website redesign. Basically we had like three months.', start: t0 + 3500, end: t0 + 9500 },
  { role: 'coach', text: 'What was the result of the redesign?', start: t0 + 10000, end: t0 + 12000 },
  { role: 'user', text: 'First, sign-ups went up 20 percent because the redesign made checkout faster. For example, mobile checkout dropped from five steps to three. What would you have measured?', start: t0 + 13000, end: t0 + 23000 },
];

test('filler detection counts clear fillers and ignores normal "like"', () => {
  const c = findFillers('Um, I like pizza. Uh, it was, like, great. You know?');
  assert.equal(c.um, 1);
  assert.equal(c.uh, 1);
  assert.equal(c.like, 1);
  assert.equal(c['you know'], 1);
});

test('analyze produces objective metrics', () => {
  const m = analyze(convo, { durationMs: 25000, interruptions: 1 });
  assert.equal(m.userTurns, 2);
  assert.ok(m.wordsPerMinute > 80 && m.wordsPerMinute < 250, `wpm ${m.wordsPerMinute}`);
  assert.ok(m.fillerTotal >= 3);
  assert.ok(m.structureMarkers >= 3);
  assert.equal(m.questionsAsked, 1);
  assert.equal(m.avgResponseGapSeconds, 1);
  assert.equal(m.referencedCoachTurns, 1); // second answer reuses "redesign"/"result"
  assert.equal(m.interruptions, 1);
  assert.ok(describeMetrics(m).length >= 6);
});

test('typed turns are excluded from speaking pace', () => {
  const m = analyze([{ role: 'user', text: 'one two three four five six', start: t0, end: t0 + 1000, typed: true }]);
  assert.equal(m.wordsPerMinute, null);
});

test('local feedback has the full shape and suggests rewrites without fillers', () => {
  const m = analyze(convo, { durationMs: 25000 });
  const f = localFeedback(convo, m, ['fillers']);
  for (const k of ['clarity', 'pacing', 'fillers', 'confidence', 'structure', 'listening', 'tone']) {
    assert.ok(f.scores[k].score >= 1 && f.scores[k].score <= 5, k);
  }
  assert.equal(f.strengths.length, 2);
  assert.ok(f.improvements.length >= 1 && f.improvements.length <= 2);
  assert.equal(f.improvements[0].title, 'Replace fillers with short pauses');
  assert.ok(f.rewrites.length >= 1);
  assert.ok(!/\bum\b|\buh\b/i.test(f.rewrites[0].improved), f.rewrites[0].improved);
  assert.ok(f.followUp.title);
});

test('rewrites remove fillers cleanly without stray commas', () => {
  const t = [
    { role: 'user', text: "So, uh, I think I'm basically a designer who, you know, likes solving messy problems." },
    { role: 'user', text: "Um, I'm interviewing for a product designer role, uh, at a fintech company." },
  ];
  const improved = localFeedback(t, analyze(t)).rewrites.map((r) => r.improved);
  assert.deepEqual(improved, ["I'm a designer who likes solving messy problems.", "I'm interviewing for a product designer role at a fintech company."]);
});

test('recommendation follows goals and then follow-ups', () => {
  const p = { goals: ['interview'], minutes: 5, difficulty: 'medium', accent: 'en-GB' };
  const r = recommend(p, []);
  assert.equal(r.modeId, 'interview');
  const withFollow = recommend(p, [{ id: 'a', startedAt: Date.now(), modeId: 'interview', scenarioId: 'general', feedback: { followUp: { title: 'X', instructions: 'Y', minutes: 3 } } }]);
  assert.equal(withFollow.kind, 'followup');
  const { mode, scenario } = getScenario('difficult', 'feedback');
  const ins = buildInstructions({ mode, scenario, profile: p, minutes: 5 });
  assert.match(ins, /British English/);
  assert.match(ins, /Never comment negatively on the user's accent/);
});

test('scripted coach walks through its lines and nudges short answers', () => {
  const { scenario } = getScenario('everyday', 'story');
  const c = new ScriptedCoach('everyday', scenario);
  c.opener();
  const a = c.reply('It was a long trip across the mountains with my family');
  const b = c.reply('Yes');
  assert.notEqual(a, b);
  assert.equal(b, 'Could you say a little more about that?');
});

test('realtime session config is valid and clamps input', () => {
  const s = buildRealtimeSession({ voice: 'nope', speed: 9, difficulty: 'hard', instructions: 'hi', language: 'en' });
  assert.equal(s.type, 'realtime');
  assert.equal(s.audio.output.voice, 'marin');
  assert.equal(s.audio.output.speed, 1.5);
  assert.equal(s.audio.input.turn_detection.type, 'semantic_vad');
  assert.equal(s.audio.input.turn_detection.eagerness, 'high');
  assert.equal(s.audio.input.turn_detection.interrupt_response, true);
  assert.deepEqual(s.audio.input.transcription.languages, ['en']);
  assert.deepEqual(FEEDBACK_SCHEMA.required, ['summary', 'scores', 'strengths', 'improvements', 'rewrites', 'followUp']);
});
