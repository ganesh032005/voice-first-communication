// Scores a coding round: whether the code passes the tests, how well the approach was explained out loud,
// and whether the time and space complexity were stated correctly. Pure functions, so they can be tested in Node.
import { words } from '../metrics.js';

// ---------- Comparing results ----------
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
export function sameValue(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return a === b || Math.abs(a - b) < 1e-6;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => sameValue(x, b[i]));
  if (isObj(a) && isObj(b)) { const ka = Object.keys(a); return ka.length === Object.keys(b).length && ka.every((k) => sameValue(a[k], b[k])); }
  return a === b;
}
const sorted = (v) => (Array.isArray(v) ? [...v].sort((x, y) => JSON.stringify(x).localeCompare(JSON.stringify(y))) : v);

// One result per test: { pass, got, error, ms }.
export function checkResults(problem, tests, run) {
  if (run.fatal || run.error || run.timedOut) {
    const error = run.timedOut ? 'Time limit exceeded: the code ran for more than 6 seconds. Look for a loop that never ends.' : run.fatal || run.error;
    return tests.map(() => ({ pass: false, error }));
  }
  return tests.map((t, i) => {
    const r = run.results?.[i] || { error: 'No result.' };
    if (r.error) return { pass: false, error: r.error };
    const pass = problem.unordered ? sameValue(sorted(r.got), sorted(t.expected)) : sameValue(r.got, t.expected);
    return { pass, got: r.got, ms: r.ms };
  });
}

export function showValue(v, language = 'javascript') {
  if (v && typeof v === 'object' && v.undefined) return 'undefined';
  if (v && typeof v === 'object' && v.none) return 'None';
  if (language === 'python') {
    if (v === true) return 'True';
    if (v === false) return 'False';
    if (v === null) return 'None';
  }
  return JSON.stringify(v);
}

// ---------- Complexity ----------
// Spoken or typed: "O(n log n)", "oh of n", "linear time", "n squared", "constant space".
const BIG_O = String.raw`(?:big\s*)?(?:o|oh)\s*(?:of\s*|\(\s*)?`;
const KINDS = [
  ['nlogk', new RegExp(String.raw`(?:${BIG_O})?\bn\s*(?:\*|times\s*)?\s*log\s*(?:of\s*)?\(?\s*k\b\)?`, 'g')],
  ['nlogn', new RegExp(String.raw`(?:${BIG_O})?\bn\s*(?:\*|times\s*)?\s*log\s*(?:of\s*)?\(?\s*n\b\)?|\blinearithmic\b`, 'g')],
  ['n^2', new RegExp(String.raw`(?:${BIG_O})?\bn\s*(?:\^\s*2|²|squared|square|to the (?:power of )?(?:two|2)|\*\s*n)\b\)?|\bquadratic\b`, 'g')],
  ['2^n', new RegExp(String.raw`(?:${BIG_O})?\b2\s*\^\s*n\b\)?|\bexponential\b`, 'g')],
  ['logn', new RegExp(String.raw`(?:${BIG_O})?\blog\s*(?:of\s*)?\(?\s*n\b\)?|\blogarithmic\b`, 'g')],
  ['n', new RegExp(String.raw`\b${BIG_O}n\b\s*\)?|\blinear\b|\border\s*(?:of\s*)?n\b`, 'g')],
  ['k', new RegExp(String.raw`\b${BIG_O}k\b\s*\)?`, 'g')],
  ['1', new RegExp(String.raw`\b${BIG_O}(?:1|one)\b\s*\)?|\bconstant\b`, 'g')],
];
const KEY = /\b(time|run ?time|runtime|space|memory|extra)\b/g;
const kindOf = (word) => (/^(space|memory|extra)$/.test(word) ? 'space' : 'time');

export function parseComplexity(text) {
  let s = ` ${String(text || '').toLowerCase().replace(/[’]/g, '\'')} `;
  const found = [];
  for (const [kind, re] of KINDS) {
    s = s.replace(re, (m, ...rest) => {
      const at = rest[rest.length - 2];
      found.push({ kind, start: at, end: at + m.length });
      return ' '.repeat(m.length); // so that "n log n" isn't also read as "log n" and "n"
    });
  }
  found.sort((a, b) => a.start - b.start);
  if (!found.length) return { time: null, space: null };
  const keys = [...s.matchAll(KEY)].map((m) => ({ word: m[1], at: m.index }));
  const between = (from, to) => keys.filter((k) => k.at >= from && k.at < to);
  // "O(n) time and O(1) space" names the kind after the value; "time is O(n), space is O(1)" before it.
  const after = (f, next) => between(f.end, next ? next.start : s.length)[0];
  const firstAfter = keys.find((k) => k.at >= found[0].end);
  const postfix = !!firstAfter && /^\s*(?:complexity\s*)?$/.test(s.slice(found[0].end, firstAfter.at));
  const out = { time: null, space: null };
  found.forEach((f, i) => {
    const prev = found[i - 1], next = found[i + 1];
    const key = postfix ? after(f, next) : between(prev ? prev.end : 0, f.start).pop();
    const kind = key ? kindOf(key.word) : !out.time ? 'time' : 'space';
    if (!out[kind]) out[kind] = f.kind;
  });
  return out;
}

export const BIG_O_TEXT = { 1: 'O(1)', logn: 'O(log n)', n: 'O(n)', k: 'O(k)', nlogn: 'O(n log n)', nlogk: 'O(n log k)', 'n^2': 'O(n²)', '2^n': 'O(2ⁿ)' };
export const bigO = (kind) => BIG_O_TEXT[kind] || '–';

export function complexityScore(problem, said) {
  const time = said.time ? (problem.complexity.time.includes(said.time) ? 60 : 10) : 0;
  const space = said.space ? (problem.complexity.space.includes(said.space) ? 40 : 5) : 0;
  return time + space;
}

// ---------- Explanation ----------
export function explanationScore(problem, text) {
  const n = words(text).length;
  const hit = problem.concepts.filter(([, re]) => re.test(text)).map(([label]) => label);
  const miss = problem.concepts.filter(([, re]) => !re.test(text)).map(([label]) => label);
  if (n < 6) return { score: 0, words: n, hit, miss };
  const coverage = Math.min(1, hit.length / (problem.need || problem.concepts.length));
  return { score: Math.round(100 * (0.8 * coverage + 0.2 * Math.min(1, n / 60))), words: n, hit, miss };
}

// ---------- Scores ----------
export const CODING_DIMENSIONS = [
  { id: 'correctness', label: 'Correctness', about: 'Share of tests your final code passes, hidden tests included.' },
  { id: 'approach', label: 'Explanation', about: 'How fully you talked through your approach, before and while coding.' },
  { id: 'complexity', label: 'Complexity', about: 'Whether you stated the right time and space complexity.' },
];

// item: { problem, results, explanation, thinkAloud, complexityAnswer, hintUsed, seconds, limitSeconds, ai }
export function scoreItem(problem, item) {
  const total = item.results?.length || 0;
  const passed = (item.results || []).filter((r) => r.pass).length;
  const correctness = total ? Math.round((100 * passed) / total) : 0;
  const explained = explanationScore(problem, [item.explanation, item.thinkAloud].filter(Boolean).join(' '));
  let approach = explained.score;
  const aiScore = Math.round(Number(item.ai?.score));
  if (aiScore >= 1 && aiScore <= 5) approach = Math.round(0.5 * approach + 0.5 * (aiScore - 1) * 25);
  const said = parseComplexity(item.complexityAnswer);
  const complexity = complexityScore(problem, said);
  const overall = Math.max(0, Math.round(0.6 * correctness + 0.25 * approach + 0.15 * complexity) - (item.hintUsed ? 10 : 0));
  return { passed, total, correctness, approach, complexity, overall, said, hit: explained.hit, miss: explained.miss, words: explained.words };
}

export function verdict(score) {
  if (score >= 75) return { label: 'Likely to clear a first screen', tone: 'good', line: 'Working code, explained well. Try a harder level next.' };
  if (score >= 55) return { label: 'Borderline', tone: 'mid', line: 'Close to the bar. The first priority below makes the biggest difference.' };
  return { label: 'Not there yet', tone: 'low', line: 'Below a typical screening bar today. Practise one problem at a time and explain as you go.' };
}

const avg = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);

export function buildCodingReport(items) {
  const scored = items.map((it) => it.score);
  const overall = avg(scored.map((s) => s.overall));
  const scores = Object.fromEntries(CODING_DIMENSIONS.map((d) => [d.id, avg(scored.map((s) => s[d.id]))]));
  const priorities = [], strengths = [];
  const key = (x) => (typeof x === 'string' ? x : x.title);
  const add = (list, x) => { if (!list.some((y) => key(y) === key(x))) list.push(x); };
  for (const it of items) {
    const s = it.score;
    const examples = it.results.slice(0, it.exampleCount);
    if (s.correctness < 100) {
      if (examples.every((r) => r.pass)) add(priorities, { title: 'Handle edge cases', how: 'Your code passed the examples but not every hidden test. Before submitting, try an empty input, one element, duplicates and negative numbers.' });
      else add(priorities, { title: 'Get the examples passing first', how: 'Run your code early and often. Trace one example by hand, line by line, to find where it goes wrong.' });
    }
    if (s.approach < 60) add(priorities, { title: 'Explain your approach before you code', how: `Say the idea in two or three sentences first, then think aloud while you type.${s.miss.length ? ` Here, mention ideas like ${s.miss.slice(0, 2).join(' and ')}.` : ''}` });
    if (s.complexity < 100) add(priorities, { title: 'State time and space complexity', how: 'Say both, with a reason. For example: "O(n) time, because I loop once, and O(n) space for the map."' });
    if (it.hintUsed) add(priorities, { title: 'Solve it without the hint', how: 'Try the same kind of problem again. Say what you know first: inputs, outputs, and a slow but correct idea.' });
    if (it.seconds > 0.85 * it.limitSeconds) add(priorities, { title: 'Get to working code sooner', how: 'Write a simple correct version first, then improve it. A working slower answer beats an unfinished fast one.' });
    if (s.correctness === 100) add(strengths, 'Your final code passed every test, including the hidden ones.');
    if (s.approach >= 75) add(strengths, 'You explained your approach clearly before and while coding.');
    if (s.complexity === 100) add(strengths, 'You stated the right time and space complexity.');
    if (s.correctness === 100 && it.seconds < 0.5 * it.limitSeconds) add(strengths, 'You finished well within the time limit.');
  }
  return { overall, scores, verdict: verdict(overall), priorities: priorities.slice(0, 3), strengths: strengths.slice(0, 4) };
}

// "Don't keep my words": keeps the code, tests and scores, removes what was said.
export function codingWithoutWords(session) {
  return { ...session, items: session.items.map((it) => ({ ...it, explanation: '', thinkAloud: '', complexityAnswer: '', ai: null })) };
}
