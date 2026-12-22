// Measures one interview answer and turns the measurements into scores and advice.
// It runs on the device, needs no AI, and doesn't rely on punctuation, because speech recognition often leaves it out.
import { words, findFillers, countPhrase, HEDGES, STRUCTURE_MARKERS } from '../metrics.js';
import { CATEGORIES } from './bank.js';

export const DIMENSIONS = [
  { id: 'content', label: 'Content', about: 'Covers the parts this type of question needs', weight: 35 },
  { id: 'evidence', label: 'Evidence', about: 'Examples, numbers and your own contribution', weight: 20 },
  { id: 'structure', label: 'Structure', about: 'Easy to follow, and a good length', weight: 15 },
  { id: 'delivery', label: 'Delivery', about: 'Pace and filler words', weight: 15 },
  { id: 'confidence', label: 'Confidence', about: 'Direct wording, strong start and finish', weight: 15 },
];

const VERBS = 'built|created|made|wrote|designed|developed|implemented|fixed|solved|organi[sz]ed|led|managed|planned|analy[sz]ed|tested|talked|spoke|asked|called|met|proposed|suggested|decided|chose|started|set up|moved|changed|rewrote|added|removed|optimi[sz]ed|improved|reduced|taught|trained|helped|explained|presented|researched|learned|found|identified|prioriti[sz]ed|divided|split|scheduled|contacted|worked|used|took|broke|checked|measured|automated|refactored|debugged|negotiated|listened|coordinated|delegated|documented|reviewed|introduced|wrote|ran|launched|collected|cleaned|prepared|practi[sc]ed|read|studied|joined|handled';
const ACTION = new RegExp(`\\b(i|i've|i have)( \\w+ly| also| then| first| finally| personally| immediately| just| and)*( had)? (${VERBS})\\b`, 'i');
const EXAMPLE = /\b(for example|for instance|such as|one time|once|when i (was|worked|did|had|joined|started)|in my (last|previous|current|final|first|second|third|college|recent)|last (year|month|week|semester|summer)|during (my|the|our|a)|at my (last|previous|current|college|job|internship)|recently|project|internship)\b/i;
const RESULT = /\b(as a result|result(ed|s)?|in the end|at the end|eventually|ended up|outcome|impact|finally we|which (led|meant|helped|saved|reduced|increased|improved|made)|(we|i|it|they|that) (\w+ )?(delivered|finished|completed|launched|shipped|won|achieved|succeeded|passed|saved|increased|decreased|reduced|improved|grew|cut|doubled|halved)|on time|successful(ly)?|percent|positive feedback|got (better|faster|selected|promoted)|went (up|down|from|live|well)|dropped (from|to|by)|i learn(ed|t))\b|%/i;
const REASON = /\b(because|since|so that|the reason|that's why|that is why|which means|due to|therefore)\b/i;

// What a good answer contains, by question category.
const EXPECTED = {
  intro: [
    { id: 'present', label: 'Who you are now', re: /\b(i am|i'm|i work|currently|right now|at the moment|studying|student|graduate|final year|my name)\b/i },
    { id: 'past', label: 'Relevant experience', re: new RegExp(`${ACTION.source}|\\b(experience|internship|project|previously|before that|years?|graduated|degree)\\b`, 'i') },
    { id: 'future', label: 'Why this role', re: /\b(this (role|position|job|company|opportunity)|your (company|team)|looking for|looking forward|excited|interested in|next step|i want to|i would like|i'd like|i'd love|hoping|that's why|goal)\b/i },
  ],
  motivation: [
    { id: 'reason', label: 'A clear reason', re: new RegExp(`${REASON.source}|\\b(i (really )?(like|love|enjoy|want|admire|believe)|interest(s|ed)|excit(es|ed)|attract(s|ed)|motivat(es|ed))\\b`, 'i') },
    { id: 'link', label: 'A link to this role or company', re: /\b(this (role|position|job|company|work|field)|your (company|team|product|products|work|mission)|the (role|company|team|job)|you (are|have|do|build|make))\b/i },
    { id: 'example', label: 'Proof from your experience', re: new RegExp(`${EXAMPLE.source}|${ACTION.source}|\\bexperience\\b`, 'i') },
  ],
  behavioural: [
    { id: 'situation', label: 'Situation', re: /\b(when (i|we)|in my|at (my|our|the)|during|while|last (year|month|week|semester|summer)|there (was|were)|(we|i) (was|were) (working|building|doing|in|part)|our (team|client|company|project|app|group|manager)|my (team|manager|company|college|project|group|friend|colleague)|the project|a project|once)\b/i },
    { id: 'task', label: 'Task', re: /\b((i|we) (had|needed|have) to|(i|we) was (responsible|asked|assigned|given|tasked)|i was (responsible|asked|assigned|given|tasked|in charge)|(i|we) (was|were) (the |a )?(team |project |group )?(lead|leader|captain|owner|coordinator|organi[sz]er|head|manager)|(i|we) (had )?(promised|wanted to|agreed to)|my (job|task|role|goal|responsibility|part)|the (goal|challenge|problem|issue|aim|deadline|task|target)|problem|deadline|responsible for|supposed to)\b/i },
    { id: 'action', label: 'Action', re: ACTION },
    { id: 'result', label: 'Result', re: RESULT },
  ],
  strengths: [
    { id: 'claim', label: 'A clear point', re: /\b(strength|weakness|good at|better at|strong|skill|i am (a |an |very |quite )?\w+|i'm (a |an |very |quite )?\w+|i can|i tend to|i (used to )?struggle|would say|describe me|i stay|i handle)\b/i },
    { id: 'example', label: 'A real example', re: new RegExp(`${EXAMPLE.source}|${ACTION.source}`, 'i') },
    { id: 'result', label: 'What came of it', re: new RegExp(`${RESULT.source}|\\b(now i|since then|working on|i have been|i've been|which is why|this helps?|helps? me|because of (this|that))\\b`, 'i') },
  ],
  situational: [
    { id: 'step', label: 'A first step', re: /\b(first|firstly|start(ing)? (by|with)|begin|i would|i'd|initially|before anything)\b/i },
    { id: 'reason', label: 'Your reasoning', re: new RegExp(`${REASON.source}|\\b(depends|priorit\\w+|important|urgent|impact|to understand|to make sure|to see|based on)\\b`, 'i') },
    { id: 'people', label: 'Who you would involve', re: /\b(manager|team|teammate|colleague|client|customer|stakeholder|talk|speak|ask|tell|communicate|inform|discuss|them|people|let (him|her|them|everyone))\b/i },
    { id: 'outcome', label: 'How it ends', re: /\b(then|finally|after that|so that|make sure|ensure|follow up|agree|result|outcome|deliver|finish|complete|next)\b/i },
  ],
  technical: [
    { id: 'approach', label: 'A clear explanation', re: new RegExp(`\\b(is|are|means|works by|refers to|uses?|used (to|for|when)|stores?|describes?|provides?|allows?|lets? (you|us|the)|turns?|first|start (by|with)|i would|i'd|the main|basically|step)\\b|${ACTION.source}`, 'i') },
    { id: 'reason', label: 'Reasoning or trade-offs', re: new RegExp(`${REASON.source}|\\b(trade-?offs?|instead of|rather than|compared|whereas|while|but|however|depends|advantage|faster|slower|better|easier|more|less)\\b`, 'i') },
    { id: 'example', label: 'An example', re: new RegExp(`${EXAMPLE.source}|${ACTION.source}|\\b(like a|imagine|let's say|say you|if you)\\b`, 'i') },
  ],
};

const NUMBER = /(?:\d[\d,.]*\s?%?|\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|lakh|crore|half|double|twice|percent)\b)/gi;
const WEAK_OPENING = /^\W*(um+|uh+|er+|hmm+|so (yeah|um|uh|basically)|well (um|uh|i guess)|i don'?t (really )?know|i'?m not (really )?sure|okay so|sorry)\b/i;
const WEAK_ENDING = /\b(so yeah|yeah|that'?s (it|all|about it|pretty much it)|i guess|i think that'?s it|or something( like that)?|and stuff|and all|and so on|you know)\W*$/i;
const APOLOGY = /\b(sorry|i'?m not (very |really |that )?good at|i don'?t have (much|any) experience|i only|this might (be|sound) (silly|stupid|wrong)|i'?m nervous)\b/gi;

const FIXES = {
  short: ['Take more time', 'Short answers leave the interviewer guessing. Add detail about what you did and why.'],
  long: ['Tighten it up', 'Long answers lose the listener. Give your main point first, then one example, then stop.'],
  situation: ['Set the scene first', 'Start with one sentence of context: where you were, and what was going on.'],
  task: ['Say what you had to do', 'Make the goal or the problem clear before you explain what you did.'],
  action: ['Describe your actions', 'Walk through two or three things you did, starting with "I": I checked, I suggested, I built.'],
  result: ['Finish with the result', 'End with what changed: a number, a deadline met, or feedback you received.'],
  numbers: ['Add a number', 'How many, how much, how long? One number makes the story easy to believe and remember.'],
  ownership: ['Say "I" for your part', 'You mostly said "we". Keep it for the shared goal, and use "I" for what you did.'],
  example: ['Give a real example', 'Back up your point with one short story: "For example, in my last project I…"'],
  reason: ['Explain why', 'Add a "because". Your reasoning is what the interviewer is really listening for.'],
  present: ['Start with who you are now', 'Open with one clear sentence: what you do or study, and what you focus on.'],
  past: ['Mention relevant experience', 'Add one project, job or achievement that fits this role.'],
  future: ['Finish with why this role', 'Close with a sentence that links your story to this job.'],
  link: ['Connect it to this job', 'Mention something specific about the role or company, so it doesn\'t sound like an answer for anyone.'],
  claim: ['Name it clearly', 'State the strength or weakness in the first sentence, then explain it.'],
  step: ['Say your first step', 'Begin with "First, I would…" so the interviewer can follow your thinking.'],
  people: ['Say who you would talk to', 'Mention who you would tell or involve. It shows good judgement.'],
  outcome: ['Say how it ends', 'Finish with what you would have achieved, or how you would follow up.'],
  approach: ['Lead with the main idea', 'Give a one-sentence summary before the details.'],
  signpost: ['Signpost your points', 'Use words like "first", "then" and "as a result", so people can follow without effort.'],
  fillers: ['Swap fillers for pauses', 'When you need a moment, pause silently. A pause sounds confident; "um" doesn\'t.'],
  fast: ['Slow down a little', 'Take a breath after each main point. Slow down for names and numbers.'],
  slow: ['Pick up the pace', 'Decide on your first sentence before you start, then keep your sentences short.'],
  hedges: ['Drop the softeners', 'Replace "I think maybe" and "just" with a plain statement.'],
  ending: ['End on a strong line', 'Avoid trailing off with "so yeah" or "that\'s it". Finish on your result, then stop.'],
  opening: ['Start cleanly', 'Take one breath, then begin with your main point instead of a filler.'],
};

// Strengths worded for a whole interview, and the advice each one would contradict.
const REPORT_STRENGTHS = {
  complete: { line: (n, of) => (n === of ? 'You covered the key parts of every answer.' : `You covered all the key parts in ${n} of ${of} answers.`), not: [] },
  ending: { line: () => 'You said how your story ended, which many people forget.', not: ['result'] },
  numbers: { line: () => 'You used numbers, which makes your answers easy to believe.', not: ['numbers'] },
  ownership: { line: () => 'You were clear about what you did yourself.', not: ['ownership'] },
  pace: { line: () => 'Your pace was comfortable to follow.', not: ['fast', 'slow'] },
  fillers: { line: () => 'You used very few filler words.', not: ['fillers'] },
  signposts: { line: () => 'You signposted your points, so your answers were easy to follow.', not: ['signpost'] },
  length: { line: () => 'Your answers were a good length.', not: ['short', 'long'] },
  direct: { line: () => 'You spoke directly, without softening your points.', not: ['hedges', 'ending', 'opening'] },
};

const clock = (value) => { const sec = Math.round(value); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };
const clamp = (n, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(n)));
const count = (text, re) => (text.match(re) || []).length;

export function categoryOf(question) { return EXPECTED[question?.category] ? question.category : 'technical'; }

// turns: [{ text, start, end, typed }] – everything the candidate said for this question, follow-ups included.
export function analyzeAnswer(question, turns) {
  const spoken = (turns || []).filter((t) => t.text && t.text.trim());
  const text = spoken.map((t) => t.text.trim()).join(' ');
  const list = words(text);
  const n = list.length;
  const category = categoryOf(question);
  if (!n) return { skipped: true, category, words: 0, seconds: 0, scores: {}, overall: 0, covered: [], missing: EXPECTED[category].map(({ id, label }) => ({ id, label })), strengths: [], fixes: [] };

  const lower = text.toLowerCase();
  const voiced = spoken.filter((t) => !t.typed && t.end > t.start);
  const seconds = voiced.reduce((s, t) => s + (t.end - t.start) / 1000, 0);
  const voicedWords = voiced.reduce((s, t) => s + words(t.text).length, 0);
  const wpm = seconds >= 4 && voicedWords >= 12 ? Math.round(voicedWords / (seconds / 60)) : null;
  const fillerCounts = findFillers(text);
  const fillers = Object.values(fillerCounts).reduce((a, b) => a + b, 0);
  const per100 = (x) => (x / n) * 100;
  const hedges = HEDGES.reduce((s, h) => s + countPhrase(lower, h), 0);
  const signposts = STRUCTURE_MARKERS.filter((m) => countPhrase(lower, m) > 0).length;
  const numbers = count(text, NUMBER);
  const i = count(lower, /\b(i|i'm|i've|i'd|my)\b/g), we = count(lower, /\b(we|we're|we've|our|us)\b/g);
  const parts = EXPECTED[category].map((e) => ({ id: e.id, label: e.label, found: e.re.test(text) }));
  const covered = parts.filter((p) => p.found), missing = parts.filter((p) => !p.found);
  const weakOpening = WEAK_OPENING.test(text), weakEnding = n > 15 && WEAK_ENDING.test(text);
  const teamHeavy = category === 'behavioural' && we >= 4 && we > i * 1.5;
  const [lo, hi] = CATEGORIES[category].goal.map((s) => s * 2.3); // seconds to words at about 140 wpm
  const veryShort = n < 25, short = n < lo * 0.6, long = n > hi * 1.35;

  // ---------- Scores (0-100) ----------
  const s = {};
  s.content = clamp((20 + 80 * (covered.length / parts.length)) * (n < 15 ? 0.4 : n < 30 ? 0.65 : short ? 0.78 : 1));
  const needsProof = category === 'behavioural' || category === 'technical' || category === 'strengths';
  s.evidence = clamp((needsProof ? 30 : 45) + Math.min(2, numbers) * 15 + (EXAMPLE.test(text) ? 20 : 0) + (ACTION.test(text) ? 15 : 0) + (RESULT.test(text) ? 10 : 0) - (teamHeavy ? 15 : 0) - (veryShort ? 20 : 0));
  s.structure = clamp(50 + Math.min(3, signposts) * 10 + (short ? -15 : long ? -20 : 20) - (veryShort ? 15 : 0));
  if (voiced.length && voicedWords >= 12) {
    const f = per100(fillers);
    const fillerScore = f <= 1.5 ? 100 : f <= 3 ? 85 : f <= 6 ? 65 : f <= 10 ? 45 : 25;
    const paceScore = wpm == null ? null : wpm >= 110 && wpm <= 170 ? 100 : wpm >= 95 && wpm <= 185 ? 82 : wpm >= 80 && wpm <= 205 ? 62 : 42;
    s.delivery = clamp(paceScore == null ? fillerScore : (fillerScore + paceScore) / 2);
  } else s.delivery = null; // typed or too short to judge
  s.confidence = clamp(100 - per100(hedges) * 9 - (weakOpening ? 8 : 0) - (weakEnding ? 12 : 0) - Math.min(30, count(lower, APOLOGY) * 12), 0, veryShort ? 55 : 100);

  const used = DIMENSIONS.filter((d) => s[d.id] != null);
  let overall = used.reduce((t, d) => t + s[d.id] * d.weight, 0) / used.reduce((t, d) => t + d.weight, 0);
  if (n < 15) overall = Math.min(overall, 30); else if (n < 30) overall = Math.min(overall, 50);

  // ---------- Advice ----------
  const fixes = [];
  const fix = (id, weight, how = FIXES[id][1]) => fixes.push({ id, title: FIXES[id][0], how, weight });
  const goal = CATEGORIES[category].goal.map(clock).join(' to ');
  const length = wpm ? `You spoke for ${clock(seconds)}.` : `This answer takes about ${clock(n / 2.3)} to say.`;
  if (short) fix('short', veryShort ? 100 : 60, `${length} For this kind of question, aim for ${goal}. Add detail about what you did and why.`);
  if (!veryShort) for (const m of missing) fix(m.id, m.id === 'result' ? 90 : m.id === 'action' ? 85 : m.id === 'example' ? 75 : 62);
  if (teamHeavy) fix('ownership', 70);
  if (needsProof && !numbers && !missing.some((m) => m.id === 'result') && !veryShort) fix('numbers', 55);
  if (long) fix('long', 65, `${length} Aim for ${goal}: main point first, then one example, then stop.`);
  if (per100(fillers) > 4 && fillers >= 3) fix('fillers', 50 + Math.min(30, per100(fillers) * 2));
  if (wpm > 180) fix('fast', 58); else if (wpm && wpm < 95) fix('slow', 48);
  if (per100(hedges) > 3 && hedges >= 3) fix('hedges', 52);
  if (weakEnding) fix('ending', 45);
  if (weakOpening) fix('opening', 35);
  if (!signposts && n > 60) fix('signpost', 40);
  fixes.sort((a, b) => b.weight - a.weight);

  const strengths = [];
  const good = (id, weight, line) => strengths.push({ id, weight, line });
  if (!missing.length && !veryShort) good('complete', 90, category === 'behavioural' ? 'You covered the whole story: situation, task, action and result.' : 'You covered everything this question looks for.');
  else if (category === 'behavioural' && covered.some((c) => c.id === 'result') && !veryShort) good('ending', 70, 'You said how the story ended, which many people forget.');
  if (numbers >= 2 && !veryShort) good('numbers', 80, 'You used numbers, which makes your answer easy to believe.');
  if (needsProof && ACTION.test(text) && i > we && n >= 40) good('ownership', 65, 'You were clear about what you did yourself.');
  if (wpm >= 110 && wpm <= 170) good('pace', 60, `Your pace was comfortable to follow, at about ${wpm} words per minute.`);
  if (voicedWords >= 40 && per100(fillers) <= 1.5) good('fillers', 58, 'You used very few filler words.');
  if (signposts >= 3) good('signposts', 55, 'You signposted your points, so your answer was easy to follow.');
  if (!short && !long) good('length', 50, 'Your answer was a good length.');
  if (n >= 40 && per100(hedges) <= 1 && !weakEnding && !weakOpening) good('direct', 48, 'You spoke directly, without softening your points.');
  strengths.sort((a, b) => b.weight - a.weight);

  return {
    category, words: n, seconds: Math.round(seconds), wpm, fillers, fillerCounts, hedges, numbers, signposts, i, we,
    typed: spoken.every((t) => t.typed), covered: covered.map(({ id, label }) => ({ id, label })), missing: missing.map(({ id, label }) => ({ id, label })),
    scores: s, overall: clamp(overall), strengths: strengths.map(({ id, line }) => ({ id, line })), fixes: fixes.slice(0, 4),
  };
}

export function band(score) {
  if (score >= 80) return { label: 'Interview ready', tone: 'good', line: 'Strong answers. Keep practising with harder follow-ups to stay sharp.' };
  if (score >= 65) return { label: 'Nearly there', tone: 'good', line: 'Good foundations. One or two habits will lift every answer.' };
  if (score >= 45) return { label: 'Building', tone: 'mid', line: 'You have good material. Work on the first priority below, then try again.' };
  return { label: 'Early days', tone: 'low', line: 'Every strong candidate started here. Focus on one change at a time.' };
}

// A stronger AI model may also rate the content from 1 to 5. It counts for half of the content score.
export function applyAiScore(analysis, score) {
  if (!score || analysis.skipped || analysis.aiScore) return analysis;
  const content = clamp((analysis.scores.content + (score - 1) * 25) / 2);
  const scores = { ...analysis.scores, content };
  const used = DIMENSIONS.filter((d) => scores[d.id] != null);
  const overall = used.reduce((t, d) => t + scores[d.id] * d.weight, 0) / used.reduce((t, d) => t + d.weight, 0);
  return { ...analysis, scores, aiScore: score, overall: clamp(analysis.words < 15 ? Math.min(30, overall) : analysis.words < 30 ? Math.min(50, overall) : overall) };
}

// items: [{ analysis }]
export function buildReport(items) {
  const answered = items.filter((x) => x.analysis && !x.analysis.skipped);
  const skipped = items.length - answered.length;
  const mean = (arr) => (arr.length ? clamp(arr.reduce((a, b) => a + b, 0) / arr.length) : null);
  const scores = Object.fromEntries(DIMENSIONS.map((d) => [d.id, mean(answered.map((x) => x.analysis.scores[d.id]).filter((v) => v != null))]));
  const overall = items.length ? clamp(items.reduce((t, x) => t + (x.analysis?.overall || 0), 0) / items.length) : 0;

  const tally = new Map();
  for (const x of answered) for (const f of x.analysis.fixes) {
    if (!FIXES[f.id]) continue;
    const t = tally.get(f.id) || { id: f.id, title: f.title, how: answered.length > 1 ? FIXES[f.id][1] : f.how, weight: 0, count: 0 };
    t.weight += f.weight; t.count++;
    tally.set(f.id, t);
  }
  const priorities = [...tally.values()].sort((a, b) => b.weight - a.weight).slice(0, 3);
  // Praise must not contradict the advice next to it.
  const advised = new Set(priorities.map((p) => p.id));
  const praise = new Map();
  // Saved interviews may come from another version of the app, so skip anything unknown.
  for (const x of answered) for (const s of x.analysis.strengths) if (REPORT_STRENGTHS[s.id]) praise.set(s.id, { count: (praise.get(s.id)?.count || 0) + 1, line: s.line });
  const strengths = [...praise.entries()].filter(([id]) => !REPORT_STRENGTHS[id].not.some((f) => advised.has(f)))
    .sort((a, b) => b[1].count - a[1].count).slice(0, 3)
    .map(([id, p]) => (answered.length > 1 ? REPORT_STRENGTHS[id].line(p.count, answered.length) : p.line));
  const best = [...answered].sort((a, b) => b.analysis.overall - a.analysis.overall)[0];
  const wpms = answered.map((x) => x.analysis.wpm).filter(Boolean);
  const total = (key) => answered.reduce((t, x) => t + (x.analysis[key] || 0), 0);
  return {
    overall, scores, priorities, strengths, answered: answered.length, skipped, bestId: answered.length > 1 ? best.id : null,
    facts: { words: total('words'), seconds: total('seconds'), fillers: total('fillers'), fillersPer100: total('words') ? Math.round((total('fillers') / total('words')) * 1000) / 10 : null, wpm: mean(wpms) == null ? null : Math.round(wpms.reduce((a, b) => a + b, 0) / wpms.length) },
  };
}
