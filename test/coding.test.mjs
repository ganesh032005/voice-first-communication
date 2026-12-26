// Coding round: the problems' own tests, reading complexity from speech, and scoring.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROBLEMS, LEVELS, testsOf, starterCode, callText, pickProblems, problemById } from '../public/js/coding/problems.js';
import { sameValue, checkResults, parseComplexity, complexityScore, explanationScore, scoreItem, buildCodingReport, codingWithoutWords, showValue } from '../public/js/coding/grade.js';

// A correct solution for every problem. If one of these fails, the problem's expected answers are wrong.
const REFERENCE = {
  'two-sum': (nums, target) => { const seen = new Map(); for (let i = 0; i < nums.length; i++) { if (seen.has(target - nums[i])) return [seen.get(target - nums[i]), i]; seen.set(nums[i], i); } return []; },
  palindrome: (s) => { const t = s.toLowerCase().replace(/[^a-z0-9]/g, ''); return t === [...t].reverse().join(''); },
  brackets: (s) => { const st = [], m = { ')': '(', ']': '[', '}': '{' }; for (const c of s) { if (m[c]) { if (st.pop() !== m[c]) return false; } else st.push(c); } return !st.length; },
  stock: (p) => { let lo = Infinity, best = 0; for (const x of p) { lo = Math.min(lo, x); best = Math.max(best, x - lo); } return best; },
  'first-unique': (s) => { const c = {}; for (const ch of s) c[ch] = (c[ch] || 0) + 1; return [...s].findIndex((ch) => c[ch] === 1); },
  'longest-unique': (s) => { const last = new Map(); let left = 0, best = 0; [...s].forEach((ch, i) => { if (last.get(ch) >= left) left = last.get(ch) + 1; last.set(ch, i); best = Math.max(best, i - left + 1); }); return best; },
  'merge-intervals': (iv) => { const out = []; for (const [a, b] of [...iv].sort((x, y) => x[0] - y[0])) { const l = out[out.length - 1]; if (l && a <= l[1]) l[1] = Math.max(l[1], b); else out.push([a, b]); } return out; },
  'product-except-self': (n) => n.map((_, i) => n.reduce((p, x, j) => (j === i ? p : p * x), 1)),
  'kth-largest': (n, k) => [...n].sort((a, b) => b - a)[k - 1],
  'rain-water': (h) => h.reduce((w, x, i) => w + Math.max(0, Math.min(Math.max(...h.slice(0, i + 1)), Math.max(...h.slice(i))) - x), 0),
  lis: (n) => { const d = n.map(() => 1); n.forEach((x, i) => { for (let j = 0; j < i; j++) if (n[j] < x) d[i] = Math.max(d[i], d[j] + 1); }); return n.length ? Math.max(...d) : 0; },
};

test('every problem is complete, and a correct solution passes all its tests', () => {
  assert.equal(new Set(PROBLEMS.map((p) => p.id)).size, PROBLEMS.length);
  for (const p of PROBLEMS) {
    assert.ok(LEVELS[p.level], p.id);
    assert.ok(p.statement && p.spoken && p.hint && p.topic, p.id);
    assert.ok(p.examples.length >= 2 && p.hidden.length >= 4, p.id);
    assert.ok(p.complexity.time.length && p.complexity.space.length, p.id);
    assert.ok(p.need <= p.concepts.length, p.id);
    assert.match(p.fn.javascript, /^[a-z][A-Za-z]+$/);
    assert.match(p.fn.python, /^[a-z][a-z_]+$/);
    const tests = testsOf(p, true);
    const run = { results: tests.map((t) => ({ got: REFERENCE[p.id](...structuredClone(t.args)) })) };
    checkResults(p, tests, run).forEach((r, i) => assert.ok(r.pass, `${p.id} test ${i + 1}: ${JSON.stringify(tests[i].args)}`));
  }
  for (const level of Object.keys(LEVELS)) assert.ok(PROBLEMS.filter((p) => p.level === level).length >= 2, level);
});

test('starter code and calls look like the language', () => {
  const p = problemById('two-sum');
  assert.equal(starterCode(p, 'python'), 'def two_sum(nums, target):\n    # Write your solution here\n    pass\n');
  assert.match(starterCode(p, 'javascript'), /^function twoSum\(nums, target\) \{/);
  assert.equal(callText(problemById('palindrome'), 'python', ['it\'s']), 'is_palindrome(\'it\\\'s\')');
  assert.equal(callText(p, 'javascript', [[1, 2], 3]), 'twoSum([1,2], 3)');
  assert.equal(showValue(true, 'python'), 'True');
  assert.equal(showValue({ none: true }, 'python'), 'None');
  assert.equal(showValue({ undefined: true }), 'undefined');
});

test('rounds prefer unseen problems and mix topics', () => {
  const seen = PROBLEMS.filter((p) => p.level === 'easy').map((p) => p.id).slice(0, 3);
  for (let i = 0; i < 20; i++) {
    const [a, b] = pickProblems({ level: 'easy', count: 2, seen });
    assert.ok(!seen.includes(a.id) && !seen.includes(b.id));
    assert.notEqual(a.topic, b.topic);
  }
  assert.equal(pickProblems({ level: 'hard', count: 2 }).length, 2);
});

test('results are compared by value, and in any order where the problem allows it', () => {
  assert.ok(sameValue([[1, 6], [8, 10]], [[1, 6], [8, 10]]));
  assert.ok(!sameValue([1, 2], [1, 2, 3]));
  assert.ok(sameValue(0.1 + 0.2, 0.3));
  assert.ok(!sameValue('1', 1));
  const p = problemById('two-sum'), tests = testsOf(p);
  assert.deepEqual(checkResults(p, tests, { results: [{ got: [1, 0] }, { got: [2, 1] }] }).map((r) => r.pass), [true, true]);
  const merge = problemById('merge-intervals');
  assert.equal(checkResults(merge, testsOf(merge), { results: [{ got: [[8, 10], [1, 6], [15, 18]] }, { got: [[1, 5]] }] })[0].pass, false);
  const fatal = checkResults(p, tests, { fatal: 'SyntaxError: x' });
  assert.ok(fatal.every((r) => !r.pass && r.error === 'SyntaxError: x'));
  assert.match(checkResults(p, tests, { timedOut: true })[0].error, /Time limit/);
});

test('complexity is understood however it is said', () => {
  const cases = [
    ['O(n) time and O(1) space', { time: 'n', space: '1' }],
    ['The time complexity is O of n and the space complexity is O of n', { time: 'n', space: 'n' }],
    ['it is n log n because of the sort, and space is linear', { time: 'nlogn', space: 'n' }],
    ['linear time, constant space', { time: 'n', space: '1' }],
    ['oh of n squared', { time: 'n^2', space: null }],
    ['time is O(n log k) and memory is O(k)', { time: 'nlogk', space: 'k' }],
    ['Big O of n time, big O of 1 extra space', { time: 'n', space: '1' }],
    ['space is constant and time is linear', { time: 'n', space: '1' }],
    ['quadratic', { time: 'n^2', space: null }],
    ['I am not sure', { time: null, space: null }],
    ['so the space is n and log of n time', { time: 'logn', space: null }],
  ];
  for (const [text, want] of cases) assert.deepEqual(parseComplexity(text), want, text);
  const p = problemById('two-sum');
  assert.equal(complexityScore(p, { time: 'n', space: 'n' }), 100);
  assert.equal(complexityScore(p, { time: 'n^2', space: null }), 10);
  assert.equal(complexityScore(p, { time: null, space: null }), 0);
});

test('explanations are scored on the ideas they mention', () => {
  const p = problemById('two-sum');
  const good = explanationScore(p, 'I will use a hash map from each number to its index. For every number I check whether target minus the number is already in the map, so it is a single pass. If the array is empty there is no answer.');
  assert.ok(good.score >= 90, good.score);
  assert.equal(good.miss.length, 0);
  const vague = explanationScore(p, 'I will just loop over the numbers with two loops and check every pair of numbers.');
  assert.ok(vague.score < 40, vague.score);
  assert.equal(explanationScore(p, 'ok').score, 0);
});

test('a round report weighs tests, explanation and complexity', () => {
  const p = problemById('stock');
  const tests = testsOf(p, true);
  const all = tests.map(() => ({ pass: true }));
  const strong = { problemId: p.id, results: all, exampleCount: 2, explanation: 'I keep the minimum price so far and the best profit from selling today, in one pass. An empty list gives zero.', complexityAnswer: 'O(n) time and O(1) space', seconds: 200, limitSeconds: 900 };
  strong.score = scoreItem(p, strong);
  assert.equal(strong.score.correctness, 100);
  assert.equal(strong.score.complexity, 100);
  assert.ok(strong.score.overall >= 90, strong.score.overall);

  const weak = { problemId: p.id, results: tests.map((_, i) => ({ pass: i < 2 })), exampleCount: 2, explanation: '', complexityAnswer: '', hintUsed: true, seconds: 880, limitSeconds: 900 };
  weak.score = scoreItem(p, weak);
  assert.ok(weak.score.overall < 40, weak.score.overall);

  const report = buildCodingReport([strong, weak]);
  assert.equal(report.overall, Math.round((strong.score.overall + weak.score.overall) / 2));
  assert.deepEqual(report.priorities.map((x) => x.title), ['Handle edge cases', 'Explain your approach before you code', 'State time and space complexity']);
  assert.ok(report.strengths.length >= 3);
  assert.equal(buildCodingReport([strong]).verdict.label, 'Likely to clear a first screen');

  const ai = scoreItem(p, { ...strong, ai: { score: 1 } });
  assert.ok(ai.approach < strong.score.approach);
});

test('"don\'t keep my words" removes what was said but keeps the code', () => {
  const s = { id: 'x', kind: 'coding', items: [{ code: 'def f(): pass', explanation: 'I use a stack', thinkAloud: 'now I loop', complexityAnswer: 'O(n)', ai: { strength: 'x' } }] };
  const kept = codingWithoutWords(s).items[0];
  assert.equal(kept.code, 'def f(): pass');
  assert.equal(kept.explanation + kept.thinkAloud + kept.complexityAnswer, '');
  assert.equal(kept.ai, null);
});

test('deleting transcripts also covers coding rounds', async () => {
  const { hasWords, withoutWords } = await import('../public/js/interview/session.js');
  const s = { kind: 'coding', items: [{ code: 'x', explanation: 'I use a map', thinkAloud: '', complexityAnswer: '', ai: null }] };
  assert.equal(hasWords(s), true);
  assert.equal(hasWords(withoutWords(s)), false);
  assert.equal(withoutWords(s).items[0].code, 'x');
});
