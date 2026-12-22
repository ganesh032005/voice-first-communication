// Objective, measurable observations about a practice conversation.
// Turns look like: { role: 'user' | 'coach', text, start, end } (ms timestamps; start/end may be missing).
// These are facts. Interpretation and advice happen in feedback.js.

export const FILLERS = ['um', 'umm', 'uh', 'uhh', 'erm', 'er', 'ah', 'hmm', 'mm'];
export const FILLER_PHRASES = ['you know', 'i mean', 'sort of', 'kind of', 'basically', 'literally', 'like'];
export const HEDGES = ['i think', 'i guess', 'maybe', 'probably', 'i feel like', 'just', 'a little bit', 'i suppose', 'perhaps', 'kind of', 'sort of'];
export const STRUCTURE_MARKERS = ['first', 'firstly', 'second', 'secondly', 'third', 'finally', 'because', 'so that', 'for example', 'for instance', 'as a result', 'the result', 'in summary', 'to sum up', 'overall', 'which meant', 'then', 'next'];
const QUESTION_STARTS = /^(what|why|how|when|where|who|which|could|can|would|do|does|did|is|are|will|should|have|has)\b/i;

export function words(text) {
  return (String(text || '').toLowerCase().match(/[a-z0-9']+/g) || []);
}

export function countPhrase(lowerText, phrase) {
  if (phrase === 'like') {
    // Count "like" only where it is clearly a filler: set off by commas or followed by a pause marker.
    return (lowerText.match(/(^|,\s*|\.\.\.\s*)like(\s*,|\s*\.\.\.)/g) || []).length;
  }
  const re = new RegExp(`\\b${phrase.replace(/ /g, '\\s+')}\\b`, 'g');
  return (lowerText.match(re) || []).length;
}

export function findFillers(text) {
  const lower = String(text || '').toLowerCase();
  const counts = {};
  for (const w of words(lower)) if (FILLERS.includes(w)) counts[w] = (counts[w] || 0) + 1;
  for (const p of FILLER_PHRASES) {
    const n = countPhrase(lower, p);
    if (n) counts[p] = (counts[p] || 0) + n;
  }
  return counts;
}

function sum(obj) { return Object.values(obj).reduce((a, b) => a + b, 0); }
function round(n, d = 1) { return n == null || !isFinite(n) ? null : Math.round(n * 10 ** d) / 10 ** d; }

export function analyze(turns, { durationMs = 0, interruptions = 0 } = {}) {
  const user = turns.filter((t) => t.role === 'user' && t.text && t.text.trim());
  const coach = turns.filter((t) => t.role === 'coach' && t.text && t.text.trim());
  const userWordCount = user.reduce((n, t) => n + words(t.text).length, 0);
  const coachWordCount = coach.reduce((n, t) => n + words(t.text).length, 0);
  const allUserText = user.map((t) => t.text).join(' \n ');
  const lower = allUserText.toLowerCase();

  // Speaking rate: only from turns that have reliable timing and enough words.
  let timedWords = 0, timedMs = 0;
  for (const t of user) {
    if (t.typed) continue;
    const ms = (t.end || 0) - (t.start || 0);
    const n = words(t.text).length;
    if (ms > 800 && n >= 4) { timedWords += n; timedMs += ms; }
  }
  const wpm = timedMs > 0 ? timedWords / (timedMs / 60000) : null;

  const fillerCounts = findFillers(allUserText);
  const fillerTotal = sum(fillerCounts);
  const hedgeCounts = {};
  for (const h of HEDGES) { const n = countPhrase(lower, h); if (n) hedgeCounts[h] = n; }
  const structureCounts = {};
  for (const m of STRUCTURE_MARKERS) { const n = countPhrase(lower, m); if (n) structureCounts[m] = n; }

  // Response gaps: time between the end of a coach turn and the start of the next user turn.
  const gaps = [];
  const ordered = [...turns].filter((t) => t.start).sort((a, b) => a.start - b.start);
  for (let i = 1; i < ordered.length; i++) {
    const prev = ordered[i - 1], cur = ordered[i];
    if (prev.role === 'coach' && cur.role === 'user' && prev.end && cur.start > prev.end) {
      const g = cur.start - prev.end;
      if (g < 20000) gaps.push(g);
    }
  }

  const userDurations = user.map((t) => (t.end && t.start ? t.end - t.start : null)).filter((x) => x && x > 0);
  const userQuestions = user.reduce((n, t) => {
    const sentences = t.text.split(/(?<=[.?!])\s+/);
    return n + sentences.filter((s) => s.trim().endsWith('?') || (QUESTION_STARTS.test(s.trim()) && s.trim().split(' ').length > 3 && !/\.$/.test(s.trim()))).length;
  }, 0);

  // Did the user pick up words the coach used (a simple sign of active listening)?
  let echoedTurns = 0;
  for (let i = 1; i < turns.length; i++) {
    if (turns[i].role !== 'user' || turns[i - 1].role !== 'coach') continue;
    const coachContent = new Set(words(turns[i - 1].text).filter((w) => w.length > 4));
    if (words(turns[i].text).some((w) => coachContent.has(w))) echoedTurns++;
  }

  return {
    userTurns: user.length,
    coachTurns: coach.length,
    userWords: userWordCount,
    coachWords: coachWordCount,
    talkShare: userWordCount + coachWordCount ? round((userWordCount / (userWordCount + coachWordCount)) * 100, 0) : null,
    wordsPerMinute: round(wpm, 0),
    avgWordsPerTurn: user.length ? round(userWordCount / user.length, 0) : null,
    longestTurnSeconds: userDurations.length ? round(Math.max(...userDurations) / 1000, 0) : null,
    fillerTotal,
    fillerCounts,
    fillersPer100Words: userWordCount ? round((fillerTotal / userWordCount) * 100, 1) : null,
    hedgeTotal: sum(hedgeCounts),
    hedgeCounts,
    structureMarkers: sum(structureCounts),
    structureCounts,
    avgResponseGapSeconds: gaps.length ? round(gaps.reduce((a, b) => a + b, 0) / gaps.length / 1000, 1) : null,
    questionsAsked: userQuestions,
    referencedCoachTurns: echoedTurns,
    interruptions,
    durationSeconds: round(durationMs / 1000, 0),
  };
}

// Human-readable, neutral observation lines for the review screen.
export function describeMetrics(m) {
  const out = [];
  const top = (obj) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `"${k}" ×${v}`).join(', ');
  out.push({ label: 'You spoke', value: `${m.userWords} words across ${m.userTurns} turn${m.userTurns === 1 ? '' : 's'}` });
  if (m.talkShare != null) out.push({ label: 'Your share of the conversation', value: `${m.talkShare}% of words` });
  if (m.wordsPerMinute != null) out.push({ label: 'Speaking pace', value: `about ${m.wordsPerMinute} words per minute`, note: 'Conversational English is commonly around 120–160 wpm.' });
  out.push({ label: 'Filler words', value: m.fillerTotal ? `${m.fillerTotal} (${m.fillersPer100Words} per 100 words): ${top(m.fillerCounts)}` : 'None detected', note: 'Speech-to-text often drops "um" and "uh", so the true count may be higher.' });
  if (m.hedgeTotal) out.push({ label: 'Hedging phrases', value: `${m.hedgeTotal}: ${top(m.hedgeCounts)}` });
  out.push({ label: 'Signposting words', value: m.structureMarkers ? `${m.structureMarkers}: ${top(m.structureCounts)}` : 'None detected', note: 'Words like "first", "because", "for example" that help listeners follow you.' });
  if (m.avgWordsPerTurn != null) out.push({ label: 'Average answer length', value: `${m.avgWordsPerTurn} words${m.longestTurnSeconds ? `; longest turn about ${m.longestTurnSeconds}s` : ''}` });
  if (m.avgResponseGapSeconds != null) out.push({ label: 'Pause before answering', value: `${m.avgResponseGapSeconds}s on average` });
  out.push({ label: 'Questions you asked', value: String(m.questionsAsked) });
  if (m.interruptions) out.push({ label: 'Times you spoke over the coach', value: String(m.interruptions) });
  return out;
}
