// The saved form of an interview, and what "don't keep my words" means for it.
import { codingWithoutWords } from '../coding/grade.js';

export const answerText = (item) => [...(item.turns || []), ...(item.followUps || []).flatMap((f) => f.turns || [])].map((t) => t.text).filter(Boolean).join(' ');

const codingWords = (session) => (session.items || []).some((it) => it.explanation || it.thinkAloud || it.complexityAnswer || it.ai);
export const hasWords = (session) => (session.kind === 'coding' ? codingWords(session) : !!session.transcript || (session.items || []).some((it) => answerText(it) || it.ai || (it.attempts || []).some((a) => a.turns || a.ai)));

// Keeps the questions, scores and the app's own advice. Removes everything the candidate said, and the follow-up questions
// and AI notes too, because those quote it.
export function withoutWords(session) {
  if (session.kind === 'coding') return codingWithoutWords(session);
  const out = { ...session, transcript: null };
  if (session.items) {
    out.items = session.items.map((it) => {
      const kept = { ...it, turns: [], followUps: [], ai: null };
      if (it.attempts) kept.attempts = it.attempts.map(({ turns, ...a }) => ({ ...a, ai: null }));
      return kept;
    });
  }
  return out;
}

export const interviewsOf = (sessions) => sessions.filter((s) => s.kind === 'interview' && s.report);

// Most recently used question ids last, so that new interviews prefer questions you haven't seen.
export function recentQuestionIds(sessions, limit = 40) {
  const ids = interviewsOf(sessions).flatMap((s) => s.items.map((i) => i.questionId)).filter((id) => id && !id.startsWith('ai-'));
  return [...new Set(ids.reverse())].reverse().slice(-limit);
}

// Best score so far for each question in the bank.
export function bestScores(sessions) {
  const best = new Map();
  for (const s of interviewsOf(sessions)) for (const it of s.items) {
    const top = Math.max(it.analysis?.overall || 0, ...(it.attempts || []).map((a) => a.analysis?.overall || 0));
    if (it.questionId) best.set(it.questionId, Math.max(best.get(it.questionId) || 0, top));
  }
  return best;
}
