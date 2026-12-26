// Says back one thing the candidate just told the interviewer: "I added a connection pool" -> "So you added a connection pool."
// It only uses their own words, so it can't get them wrong, and it needs no AI. Speech recognition leaves out punctuation,
// so clauses are found by the words that start them.
import { words } from '../metrics.js';

const FILLER = /\b(?:um+|uh+|er+|hmm+|basically|actually|you know|i mean|sort of|kind of|like i said|just|also|really|obviously)\b[\s,]*/gi;
const SUBJECT = '(?:i|i\'m|i\'ve|i\'d|we|it|they|he|she|there|the|my|our|this|that|then|now|last|during|as|in|at|for|when|after|because|so)';
const SPLIT = new RegExp(`[.!?;,]+\\s*|\\s+(?:as a result|in the end|after that|for example)\\s+|\\s+(?:and|so|but|because|then|when|while|which|as a result|for example|that's why)\\s+(?=${SUBJECT}\\b)|(?<!\\b(?:that|where|how|why|what|if|found|realized|realised|noticed|thought|said))\\s+(?=(?:i|we)(?:'m|'ve|'d)?\\s+\\w)`, 'gi');
const LEAD = /^(?:(?:and|so|but|because|then|when|while|as a result|for example|like|well|now|first|finally|after that|okay|yes|yeah)\s+)+/i;
const SKIP = /^(?:i|we)\s+(?:think|guess|believe|mean|know|don't|do not|can't|cannot|didn't|was asked|hope|feel like|would say|said)\b|\b(?:not|never|nothing|\w+n't|this (?:role|job|company|position)|sorry)\b|\b(?:one|it|that|this|them|those|these|something|things)$/i;
const DOING = /^(?:i|we)(?:'ve| have| had)?\s+(?:\w+ly\s+)?(?:\w+ed|built|made|wrote|led|ran|cut|found|took|taught|set|chose|began|spoke|met|won|grew|kept|gave|got|sold|drew|broke|split|brought|did|used|read)\b/i;
const TRAILING = /\s+(?:(?:last|this|next) (?:summer|year|month|week|semester|winter)|in my (?:internship|project|college)|and|so|but|because|then|when|which|that|to|of|for|with|the|a|an|in|on|at|my|our|like|it was|there|before|after|if|how|what|where|as|from|by|about)$/i;

// "your company" is the interviewer's own, so it becomes "our company". \u0001 keeps it from being turned round twice.
const turnRound = (s) => s.replace(/\byour\b/gi, '\u0001our').replace(/\byou\b/gi, '\u0001us')
  .replace(/\b(?:i am|we are)\b/gi, 'you are').replace(/\b(?:i'm|we're)\b/gi, 'you\'re').replace(/\b(?:i was|we were)\b/gi, 'you were')
  .replace(/\b(?:i|we)('ve|'d|'ll)\b/gi, 'you$1').replace(/\b(?:myself|ourselves)\b/gi, 'yourself').replace(/(?<!\u0001)\b(?:my|our)\b/gi, 'your')
  .replace(/\b(?:mine|ours)\b/gi, 'yours').replace(/(?<!\u0001)\b(?:i|we|me|us)\b/gi, 'you').replace(/\u0001/g, '');

const OPENINGS = ['So you', 'You said you', 'Okay, so you'];

// Returns a sentence, or '' if nothing is worth repeating. n varies the wording. used: a Set of clauses already said back.
export function echo(text, { n = 0, used = new Set() } = {}) {
  const clauses = String(text).replace(/’/g, '\'').replace(FILLER, '').split(SPLIT).filter(Boolean).map((c) => {
    let s = c.replace(LEAD, '').trim();
    while (TRAILING.test(s)) s = s.replace(TRAILING, '');
    return s;
  });
  let best = null, top = 0;
  clauses.forEach((c, i) => {
    const length = words(c).length;
    if (!/^(?:i|we)\b/i.test(c) || length < 4 || length > 14 || SKIP.test(c) || (c.match(/\b(?:i|we)\b/gi) || []).length > 1 || used.has(c)) return;
    const score = 1 + (DOING.test(c) ? 3 : 0) + (/\d|\b(?:half|twice|hundred|thousand|percent)\b/i.test(c) ? 2 : 0) + (/^i/i.test(c) ? 1 : 0) + (length >= 5 ? 1 : 0) - (/^i learned/i.test(c) ? 2 : 0) + i * 0.1;
    if (score > top) { top = score; best = c; }
  });
  if (!best) return '';
  used.add(best);
  return `${OPENINGS[n % OPENINGS.length]}${turnRound(best).replace(/^you/i, '')}.`;
}
