// Runs the interview: which question comes next, when to follow up, and what to say if the candidate asks to repeat,
// skip or think. The rules decide; AI only words the follow-ups. If AI is slow or missing, a built-in line is used.
import { words } from '../metrics.js';
import { analyzeAnswer } from './analysis.js';

const LIMITS = { easy: 1, medium: 1, hard: 2 };
export const INTERVIEWER = 'Alex';

const INTENTS = [
  ['repeat', 14, /\b(repeat|say (that|it|the question) again|come again|pardon|(didn'?t|did not|couldn'?t) (hear|catch)|one more time)\b/i],
  ['rephrase', 16, /\b(rephrase|(don'?t|do not|didn'?t) (really |quite )?(understand|get) (the|that|this|your|what)|what do you mean|clarify|explain the question)\b/i],
  ['think', 14, /\b((give me|need|take|have|just) (a |one |some )?(moment|minute|second|sec|time)( to think)?|let me think|thinking about (it|that))\b/i],
  ['skip', 10, /\b(skip|next question|move on|pass on (this|that))\b|^\W*pass\W*$/i],
  ['unsure', 9, /\b(i (don'?t|do not) (really )?know|no idea|not sure|can'?t think of|nothing comes to mind)\b/i],
];

// Short requests to the interviewer, as opposed to an answer.
export function classify(text) {
  const n = words(text).length;
  if (!n) return null;
  for (const [intent, max, re] of INTENTS) if (n <= max && re.test(text)) return intent;
  return null;
}

// "Hi Alex, nice to meet you" or just "Okay": polite, but not an answer yet.
const POLITE = /\b(hi|hello|hey|good (morning|afternoon|evening)|(nice|great|good|pleased) to meet you( too)?|how are you( doing)?( today)?|thank(s| you)( so much| very much)?( for (having|inviting) me| for (the|this) opportunity)?|alex|there|sir|ma'?am|yes|yeah|sure|okay|ok|all right|alright|great|i'?m (ready|good|fine|doing well)|let'?s (start|begin|go))\b/gi;
export const isPolite = (text) => words(text).length > 0 && !words(String(text).replace(/’/g, '\'').replace(POLITE, ' ')).length;

const FALLBACK = {
  short: ['Could you tell me a bit more about that?', 'Can you expand on that a little?'],
  result: ['And how did it turn out in the end? Is there a number you can put on it?', 'What was the result?'],
  action: ['What exactly did you do, step by step?', 'Can you walk me through what you did yourself?'],
  ownership: ['What was your own part in that?', 'You mentioned the team. What did you personally do?'],
  example: ['Can you give me a specific example?', 'When have you done that in practice?'],
  reason: ['What makes you say that?', 'Why is that important to you?'],
  depth: ['Looking back, what would you do differently?', 'Why did you choose that approach?'],
};
const ACKS = ['Thank you.', 'Okay, thanks for that.', 'Great, thank you.', 'I see, thanks.', 'Thanks, that\'s helpful.'];
const NO_QUESTIONS = /^\W*(no|nope|nah|not really|nothing|none|i'?m (good|fine|okay)|that'?s (all|it)|all good|i don'?t)\b/i;
const COMPANY_FACTS = /\b(?:salar(?:y|ies)|pay|paid|compensation|package|ctc|stipend|bonus(?:es)?|benefits|perks|holidays|days off|leave policy|remote(?:ly)?|(?:work|working) from home|hybrid|office|location|visa|sponsor\w*|bond|notice period|how (?:many|much|big|large)|next steps?|(?:when|how soon) (?:will|can|do|should|would) (?:i|you|we)|start date|joining date|hear back)\b/i;

export class InterviewFlow {
  // ask(kind, payload) resolves to a line from the AI, or null.
  constructor({ setup = {}, questions, difficulty = 'medium', name = '', drill = false, ask = async () => null, hasAI = false }) {
    Object.assign(this, { setup, difficulty, name: name.trim(), drill, ask, hasAI });
    this.items = questions.map((q, i) => ({ id: `q${i + 1}`, questionId: q.id, category: q.category, question: q.text, tip: q.tip || '', tailored: !!q.tailored, turns: [], followUps: [] }));
    this.index = 0;
    this.phase = 'question';   // question -> closing -> done
    this.lastAsked = this.items[0].question;
    this.intent = null;
    this.latest = '';
    this.asked = 0;            // candidate's own questions answered in the closing
    this.turnNo = 0;
  }

  get current() { return this.phase === 'question' ? this.items[this.index] : null; }

  opener() {
    const q = this.items[0].question;
    if (this.drill) return `Let's practise one question. ${q}`;
    const role = this.setup.role ? ` for the ${this.setup.role} role` : '';
    return `Hi${this.name ? ` ${this.name}` : ''}, I'm ${INTERVIEWER}. Thanks for joining me today. I'll ask you ${this.items.length} questions${role}. Take your time with each one. Let's start. ${q}`;
  }

  // Called for every finished user turn, before reply().
  recordTurn({ text, start, end, typed }) {
    this.latest = text;
    this.intent = this.phase === 'question' ? classify(text) : null;
    if (this.phase !== 'question' || this.intent) return;
    const item = this.items[this.index];
    if (!item.turns.length && isPolite(text)) { this.intent = 'polite'; return; }
    const target = item.followUps.length ? item.followUps[item.followUps.length - 1] : item;
    target.turns.push({ text, start, end, ...(typed ? { typed: true } : {}) });
  }

  // Works out the next line. Nothing changes until commit() is called, which happens when the line is actually spoken:
  // if the candidate keeps talking while this is being prepared, the line is dropped and the state is still right.
  async reply() {
    if (this.phase === 'closing') return this.closing();
    if (this.phase === 'done') return { text: '', commit() {} };
    const item = this.items[this.index];
    const pick = (list) => list[(this.index + item.followUps.length) % list.length];
    const same = (text) => ({ text, commit() {} });

    switch (this.intent) {
      case 'repeat': return same(`Of course. ${this.lastAsked}`);
      case 'rephrase': return same(`Sure. ${(await this.request('rephrase', { question: this.lastAsked })) || `Let me say it again, and answer it however makes sense to you. ${this.lastAsked}`}`);
      case 'polite':
        if (this.index > 0) return same('Take your time.');
        return same(`${/meet you/i.test(this.latest) ? 'Nice to meet you too.' : /how are you/i.test(this.latest) ? 'I\'m doing well, thank you.' : 'Great.'} ${this.lastAsked}`);
      case 'think': return same('Of course, take your time.');
      case 'skip': return this.advance('No problem, let\'s move on.');
      case 'unsure':
        if (item.nudged || item.turns.length) return this.advance('That\'s okay, let\'s move on.');
        return { text: 'That\'s okay. Think of anything similar, even something small from your studies or daily life. What comes to mind?', commit: () => { item.nudged = true; } };
      default:
    }

    const gap = this.gap(item);
    if (gap) {
      const answer = allTurns(item).map((t) => t.text).join(' ');
      const question = (await this.request('followup', { question: this.lastAsked, answer, gap })) || pick(FALLBACK[gap]);
      return { text: question, followUp: true, commit: () => { item.followUps.push({ question, gap, turns: [] }); this.lastAsked = question; } };
    }
    return this.advance(ACKS[this.index % ACKS.length]);
  }

  // The most useful thing to ask about, or null to move on.
  gap(item) {
    if (item.followUps.length >= LIMITS[this.difficulty]) return null;
    const a = analyzeAnswer(item, allTurns(item));
    const asked = new Set(item.followUps.map((f) => f.gap));
    const missing = new Set(a.missing.map((m) => m.id));
    const options = [];
    if (a.words < 25) options.push('short');
    if (this.difficulty !== 'easy') {
      if (item.category === 'behavioural') {
        if (missing.has('action')) options.push('action');
        if (missing.has('result')) options.push('result');
        if (a.we >= 4 && a.we > a.i * 1.5) options.push('ownership');
      }
      if (missing.has('example') && item.category !== 'motivation') options.push('example');
      if (missing.has('reason')) options.push('reason');
      // Complete answers still get a probing question sometimes, as in a real interview.
      if (item.category !== 'intro' && (this.difficulty === 'hard' || (this.hasAI && this.index % 2 === 1))) options.push('depth');
    }
    return options.find((g) => !asked.has(g)) || null;
  }

  advance(prefix) {
    const next = this.items[this.index + 1];
    if (next) {
      const last = this.index + 2 === this.items.length && this.items.length > 2;
      return { text: `${prefix} ${last ? 'Last question. ' : ''}${next.question}`, commit: () => { this.index++; this.lastAsked = next.question; this.intent = null; } };
    }
    if (this.drill) return { text: `${prefix} Let's see how that went.`, commit: () => { this.phase = 'done'; } };
    const q = 'Do you have any questions for me?';
    return { text: `${prefix} That's everything from my side. ${q}`, commit: () => { this.phase = 'closing'; this.lastAsked = q; } };
  }

  async closing() {
    const bye = { text: `Thank you for your time${this.name ? `, ${this.name}` : ''}. It was good to talk with you. Your feedback is ready.`, commit: () => { this.phase = 'done'; } };
    const n = words(this.latest).length;
    if (classify(this.latest) === 'repeat') return { text: this.lastAsked, commit() {} };
    if (this.asked >= 2 || n < 3 || (n <= 12 && NO_QUESTIONS.test(this.latest))) return bye;
    // The AI knows nothing about the company, and a small model would make up a salary.
    const answer = (!COMPANY_FACTS.test(this.latest) && await this.request('candidate_question', { answer: this.latest })) || 'Good question. It varies from team to team, so it\'s a great one to ask the hiring manager in your real interview.';
    const more = this.asked === 0 ? 'Anything else you\'d like to ask?' : '';
    if (!more) return { text: `${answer} ${bye.text}`, commit: bye.commit };
    return { text: `${answer} ${more}`, commit: () => { this.asked++; this.lastAsked = more; } };
  }

  async request(kind, payload) {
    if (!this.hasAI) return null;
    try { return (await this.ask(kind, payload)) || null; } catch { return null; }
  }
}

export const allTurns = (item) => [...item.turns, ...item.followUps.flatMap((f) => f.turns)];
