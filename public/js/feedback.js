// Coaching feedback: AI-generated when a server key exists, otherwise rule-based from the measured metrics.
import { SKILLS, GOALS } from './scenarios.js';
import { FILLERS, words } from './metrics.js';

const clamp = (n) => Math.max(1, Math.min(5, Math.round(Number(n) || 3)));

export async function getFeedback({ transcript, metrics, scenarioText, goals, useAI }) {
  if (useAI) {
    try {
      const r = await fetch('/api/feedback', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript, metrics, scenario: scenarioText, goals }),
      });
      if (r.ok) return normalise(await r.json(), 'ai');
      console.warn('AI feedback unavailable, using built-in analysis', r.status);
    } catch (e) { console.warn('AI feedback failed', e); }
  }
  return normalise(localFeedback(transcript, metrics, goals), 'local');
}

function normalise(f, source) {
  const scores = {};
  for (const s of SKILLS) {
    const v = f.scores?.[s.id] || {};
    scores[s.id] = { score: clamp(v.score), observation: String(v.observation || '') };
  }
  return {
    source,
    summary: String(f.summary || ''),
    scores,
    strengths: (f.strengths || []).slice(0, 2).map(String),
    improvements: (f.improvements || []).slice(0, 2).map((i) => ({ title: String(i.title || ''), why: String(i.why || ''), how: String(i.how || '') })),
    rewrites: (f.rewrites || []).slice(0, 3).map((r) => ({ original: String(r.original || ''), improved: String(r.improved || ''), reason: String(r.reason || '') })),
    followUp: { title: String(f.followUp?.title || 'Quick practice'), instructions: String(f.followUp?.instructions || ''), minutes: Math.max(1, Math.min(10, Number(f.followUp?.minutes) || 3)) },
  };
}

// ---------- Rule-based analysis (no network) ----------
const FOLLOW_UPS = {
  fillers: { title: 'The pause swap', instructions: 'Talk for 60 seconds about your favourite place. Each time you feel an "um" coming, close your lips and pause silently instead. Do it twice.', minutes: 3 },
  pacing: { title: 'Full-stop breathing', instructions: 'Describe your morning routine in 6–8 sentences. Take one full breath at every full stop. Then repeat it slightly slower.', minutes: 3 },
  structure: { title: 'Point–Reason–Example–Point', instructions: 'Answer "What makes a good team?" using PREP: state your point, give one reason, one example, then restate your point. Try two different questions.', minutes: 4 },
  confidence: { title: 'Say it without the softeners', instructions: 'Give a 45-second recommendation (a book, a tool, a place) without "I think", "maybe" or "just". End on a firm, downward-toned sentence.', minutes: 3 },
  clarity: { title: 'Headline first', instructions: 'Explain your job or studies to a 12-year-old in 60 seconds. Start with a one-sentence headline, then add one example.', minutes: 3 },
  listening: { title: 'Reflect, then respond', instructions: 'In a short conversation, begin each reply by briefly summarising what you heard ("So you\'re saying…") before adding your view.', minutes: 4 },
  tone: { title: 'Warm and direct', instructions: 'Practise delivering one piece of difficult news in three sentences: acknowledge, state it plainly, offer a next step. Try it twice with a warmer tone.', minutes: 3 },
};

const IMPROVEMENT_TEXT = {
  fillers: { title: 'Replace fillers with short pauses', why: 'Fillers are normal, but frequent ones can make points harder to follow.', how: 'When you need thinking time, pause silently for a beat. Listeners hear a pause as confidence, not hesitation.' },
  pacing: { title: 'Give key points room to land', why: 'A quicker pace can make it harder for listeners to absorb important details.', how: 'Pause briefly after each main point and slow down slightly for numbers and names.' },
  pacingSlow: { title: 'Keep energy up', why: 'A slower pace with long gaps can make it harder for listeners to stay engaged.', how: 'Decide your first sentence before you start speaking, then keep sentences short and moving.' },
  structure: { title: 'Lead with your main point', why: 'Answers are easier to follow when listeners know where you are heading.', how: 'Try Point–Reason–Example–Point: say your conclusion first, then back it up with one reason and one example.' },
  confidence: { title: 'Trim softening phrases', why: 'Phrases like "I think" or "just" can undersell points you actually feel sure about.', how: 'When you mean something, state it plainly: "I recommend…" instead of "I just think maybe…".' },
  length: { title: 'Develop your answers a bit more', why: 'Short answers leave the listener guessing about your reasoning.', how: 'Add a "because" and a quick example to each answer. Aim for three or four sentences.' },
  listening: { title: 'Show you heard the other person', why: 'Referring to what was just said makes people feel understood.', how: 'Start replies by briefly reflecting their point ("So the deadline is the main worry…"), then respond.' },
  questions: { title: 'Ask a question back', why: 'Questions keep a conversation two-way and show interest.', how: 'After answering, add one open question such as "How about you?" or "What would you suggest?".' },
};

function pickRewrite(transcript) {
  const userLines = transcript.filter((t) => t.role === 'user').map((t) => t.text);
  const hedgeRe = /\b(i think|i guess|maybe|just|kind of|sort of|i mean|you know|basically|literally|um+|uh+|erm|er|ah|hmm)\b,?\s*/gi;
  const candidates = [];
  for (const line of userLines) {
    for (const sentence of line.split(/(?<=[.?!])\s+/)) {
      const hits = (sentence.match(hedgeRe) || []).length;
      if (hits && words(sentence).length >= 5) candidates.push({ sentence: sentence.trim(), hits });
    }
  }
  candidates.sort((a, b) => b.hits - a.hits);
  return candidates.slice(0, 2).map(({ sentence }) => {
    let improved = sentence
      .replace(/(,\s*)?\b(i think|i guess|maybe|just|kind of|sort of|i mean|you know|basically|literally|um+|uh+|erm|er|ah|hmm)\b(\s*,)?/gi, () => ' ')
      .replace(/^\s*(so|well|okay|ok)\b\s*,?\s*/i, '')   // drop a weak opener left behind
      .replace(/\s+,/g, ',').replace(/,\s*,/g, ',').replace(/^[\s,]+/, '')
      .replace(/\s{2,}/g, ' ').trim();
    improved = improved.charAt(0).toUpperCase() + improved.slice(1);
    if (!/[.?!]$/.test(improved)) improved += '.';
    return { original: sentence, improved, reason: 'Same meaning without the fillers and softeners, so it sounds more direct.' };
  });
}

export function localFeedback(transcript, m, goals = []) {
  const s = {};
  const fp = m.fillersPer100Words ?? 0;
  s.fillers = fp <= 1 ? 5 : fp <= 3 ? 4 : fp <= 6 ? 3 : fp <= 10 ? 2 : 1;
  const wpm = m.wordsPerMinute;
  s.pacing = wpm == null ? 3 : wpm >= 115 && wpm <= 170 ? 5 : (wpm >= 100 && wpm <= 190) ? 4 : (wpm >= 85 && wpm <= 210) ? 3 : 2;
  const avg = m.avgWordsPerTurn || 0;
  s.structure = Math.min(5, (avg >= 25 ? 3 : avg >= 12 ? 2 : 1) + (m.structureMarkers >= 4 ? 2 : m.structureMarkers >= 1 ? 1 : 0));
  const hp = m.userWords ? (m.hedgeTotal / m.userWords) * 100 : 0;
  s.confidence = Math.max(1, Math.min(5, (hp <= 1 ? 5 : hp <= 3 ? 4 : hp <= 5 ? 3 : 2) - (avg < 8 ? 1 : 0)));
  s.clarity = Math.max(1, Math.min(5, Math.round((s.fillers + s.structure + s.pacing) / 3)));
  const listenRatio = m.userTurns > 1 ? m.referencedCoachTurns / Math.max(1, m.userTurns - 1) : 0.5;
  s.listening = Math.max(1, Math.min(5, (listenRatio >= 0.5 ? 4 : listenRatio >= 0.25 ? 3 : 2) + (m.questionsAsked > 0 ? 1 : 0) - (m.interruptions > 3 ? 1 : 0)));
  s.tone = 3; // Tone cannot be reliably judged from text alone without AI analysis.

  const obs = {
    fillers: m.fillerTotal ? `${m.fillerTotal} filler word${m.fillerTotal === 1 ? '' : 's'} detected (${fp} per 100 words).` : 'No filler words were detected in the transcript.',
    pacing: wpm == null ? 'Not enough timed speech to measure pace.' : `Average pace was about ${wpm} words per minute.`,
    structure: `Answers averaged ${avg} words, with ${m.structureMarkers} signposting word${m.structureMarkers === 1 ? '' : 's'} such as "because" or "for example".`,
    confidence: `${m.hedgeTotal} hedging phrase${m.hedgeTotal === 1 ? '' : 's'} such as "I think" or "maybe".`,
    clarity: 'Estimated from pace, fillers and structure together.',
    listening: `You referred back to the other speaker's words in ${m.referencedCoachTurns} of ${Math.max(0, m.userTurns - 1)} replies and asked ${m.questionsAsked} question${m.questionsAsked === 1 ? '' : 's'}.`,
    tone: 'Tone is hard to judge from a transcript alone. Connect an OpenAI key for AI tone analysis.',
  };
  const scores = Object.fromEntries(SKILLS.map((k) => [k.id, { score: s[k.id], observation: obs[k.id] }]));

  const strengthBank = [];
  if (s.fillers >= 4) strengthBank.push([s.fillers, 'You kept filler words low, which made your speech sound smooth and deliberate.']);
  if (s.pacing >= 4 && wpm) strengthBank.push([s.pacing, `Your pace (about ${wpm} words per minute) was comfortable to follow.`]);
  if (m.structureMarkers >= 2) strengthBank.push([s.structure, 'You used signposting words like "because" and "for example" that help listeners follow your reasoning.']);
  if (avg >= 20) strengthBank.push([4, 'You gave developed answers rather than one-liners, which shows engagement.']);
  if (m.questionsAsked > 0) strengthBank.push([4, 'You asked questions back, keeping the conversation two-way.']);
  if (listenRatio >= 0.5) strengthBank.push([4, 'You built on what the other person said, a strong sign of active listening.']);
  if (s.confidence >= 4) strengthBank.push([s.confidence, 'You stated your points directly without much hedging.']);
  strengthBank.push([1, 'You showed up and practised out loud, which is the habit that drives real improvement.']);
  strengthBank.push([1, 'You stayed engaged with the scenario throughout the conversation.']);
  const strengths = strengthBank.sort((a, b) => b[0] - a[0]).map((x) => x[1]).slice(0, 2);

  // Pick the weakest areas, giving priority to the user's stated goals.
  const candidates = [];
  if (s.fillers <= 3) candidates.push(['fillers', s.fillers]);
  if (s.pacing <= 3 && wpm) candidates.push([wpm > 170 ? 'pacing' : 'pacingSlow', s.pacing]);
  if (avg < 12) candidates.push(['length', 2]);
  else if (s.structure <= 3) candidates.push(['structure', s.structure]);
  if (s.confidence <= 3) candidates.push(['confidence', s.confidence]);
  if (s.listening <= 3) candidates.push([m.questionsAsked === 0 ? 'questions' : 'listening', s.listening]);
  candidates.forEach((c) => { if (goals.includes(c[0])) c[1] -= 1.5; });
  candidates.sort((a, b) => a[1] - b[1]);
  let improvements = candidates.slice(0, 2).map((c) => IMPROVEMENT_TEXT[c[0]]);
  if (!improvements.length) improvements = [IMPROVEMENT_TEXT.structure];

  const topKey = (candidates[0]?.[0] || goals.find((g) => FOLLOW_UPS[g]) || 'structure').replace('pacingSlow', 'pacing').replace('length', 'structure').replace('questions', 'listening');
  const goalLabel = GOALS.find((g) => g.id === goals[0])?.label.toLowerCase();

  return {
    summary: m.userWords < 25
      ? 'This was a short session, so these notes are a rough first read. Try a longer conversation for more detailed feedback.'
      : `A solid practice round${goalLabel ? ` toward your goal to ${goalLabel}` : ''}. Below are two things that worked and the highest-impact change to try next.`,
    scores,
    strengths,
    improvements,
    rewrites: pickRewrite(transcript),
    followUp: FOLLOW_UPS[topKey] || FOLLOW_UPS.structure,
  };
}

export function averageScore(feedback) {
  if (!feedback) return null;
  const vals = Object.values(feedback.scores).map((s) => s.score);
  return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
}

export { FILLERS };
