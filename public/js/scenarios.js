// Coaching modes, scenarios, AI instructions and the scripted (no-key) coach.

export const GOALS = [
  { id: 'interview', label: 'Prepare for job interviews', keywords: ['interview', 'job', 'hiring', 'career'] },
  { id: 'clarity', label: 'Speak more clearly', keywords: ['clear', 'clarity', 'understand', 'mumble'] },
  { id: 'fillers', label: 'Use fewer filler words', keywords: ['filler', 'um', 'uh', 'like'] },
  { id: 'confidence', label: 'Sound more confident', keywords: ['confident', 'confidence', 'nervous', 'anxious', 'shy'] },
  { id: 'structure', label: 'Structure my answers', keywords: ['structure', 'organi', 'ramble', 'point', 'concise'] },
  { id: 'pacing', label: 'Pace myself', keywords: ['pace', 'fast', 'slow', 'speed', 'rush'] },
  { id: 'listening', label: 'Listen and respond better', keywords: ['listen', 'respond', 'follow'] },
  { id: 'difficult', label: 'Handle difficult conversations', keywords: ['difficult', 'conflict', 'feedback', 'hard conversation', 'boss', 'argument', 'tough'] },
];

export const SKILLS = [
  { id: 'clarity', label: 'Clarity' },
  { id: 'pacing', label: 'Pacing' },
  { id: 'fillers', label: 'Filler words' },
  { id: 'confidence', label: 'Confidence' },
  { id: 'structure', label: 'Structure' },
  { id: 'listening', label: 'Listening' },
  { id: 'tone', label: 'Tone' },
];

export const DIFFICULTIES = {
  easy: { label: 'Gentle', ai: 'Be very patient and encouraging. Ask simple, open questions. Wait for the user to finish. Never interrupt.', short: 'Be warm, patient and encouraging.' },
  medium: { label: 'Realistic', ai: 'Behave like a realistic, reasonable person. Ask natural follow-up questions and probe vague answers once.', short: 'Be a realistic, reasonable person.' },
  hard: { label: 'Challenging', ai: 'Be demanding but fair. Probe vague answers, ask for specifics and numbers, push back once on weak points, and keep the pace brisk.', short: 'Be hard to convince, but fair. Ask for specifics.' },
};

export const ACCENTS = [
  { id: 'en-US', label: 'American English' },
  { id: 'en-GB', label: 'British English' },
  { id: 'en-AU', label: 'Australian English' },
  { id: 'en-IN', label: 'Indian English' },
  { id: 'en-IE', label: 'Irish English' },
  { id: 'en-ZA', label: 'South African English' },
];

// The kind of English someone most likely speaks. Many people leave their browser set to US English, so the time zone counts too.
const ENGLISH_BY_ZONE = [[/^Asia\/(Kolkata|Calcutta)$/, 'en-IN'], [/^Europe\/(London|Belfast)$/, 'en-GB'], [/^Europe\/Dublin$/, 'en-IE'], [/^Australia\//, 'en-AU'], [/^Africa\/Johannesburg$/, 'en-ZA']];
export function guessSpeechLang(language = navigator.language, zone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const set = ACCENTS.find((a) => a.id.toLowerCase() === String(language).toLowerCase());
  if (set && set.id !== 'en-US') return set.id;
  return ENGLISH_BY_ZONE.find(([re]) => re.test(zone))?.[1] || 'en-US';
}
// Used to recognise the user's speech. Separate from the accent of the coach's voice.
export const speechLangOf = (profile) => profile.speechLang || (profile.accent && profile.accent !== 'en-US' ? profile.accent : guessSpeechLang());

export const AI_VOICES = [
  { id: 'marin', label: 'Marin', note: 'warm, natural (recommended)' },
  { id: 'cedar', label: 'Cedar', note: 'calm, grounded (recommended)' },
  { id: 'coral', label: 'Coral', note: 'bright, friendly' },
  { id: 'sage', label: 'Sage', note: 'gentle, thoughtful' },
  { id: 'ash', label: 'Ash', note: 'clear, steady' },
  { id: 'verse', label: 'Verse', note: 'expressive' },
  { id: 'ballad', label: 'Ballad', note: 'soft, measured' },
  { id: 'alloy', label: 'Alloy', note: 'neutral' },
  { id: 'echo', label: 'Echo', note: 'crisp' },
  { id: 'shimmer', label: 'Shimmer', note: 'light, upbeat' },
];

export const MODES = {
  everyday: {
    id: 'everyday',
    title: 'Everyday conversation',
    icon: '💬',
    blurb: 'A supportive practice partner for small talk, explaining ideas and telling stories.',
    persona: 'a friendly, curious conversation partner',
    scenarios: [
      { id: 'small-talk', title: 'Meeting someone new', brief: 'You are at a relaxed networking event. Introduce yourself and keep the conversation going.', userRole: 'Yourself, meeting someone new', aiRole: 'A friendly stranger at an event', setup: 'You are a friendly person at a casual networking event who has just met the user. Make small talk, share a little about yourself (you work in urban planning and love cycling), and ask about them.' },
      { id: 'explain', title: 'Explain something you know well', brief: 'Pick a topic you know (your job, a hobby, a process) and explain it to someone new to it.', userRole: 'The explainer', aiRole: 'A curious beginner', setup: 'You are a curious beginner. Ask the user what topic they would like to explain, then ask genuine beginner questions. If something is unclear, say so honestly and ask for an example.' },
      { id: 'story', title: 'Tell a short story', brief: 'Tell a story about a memorable day, trip or challenge. Aim for a clear beginning, middle and end.', userRole: 'The storyteller', aiRole: 'An engaged listener', setup: 'You are an engaged listener. Invite the user to tell a story about a memorable day, trip or challenge. React naturally and ask one follow-up question at a time about details, feelings and what they learned.' },
      { id: 'opinion', title: 'Share and defend an opinion', brief: 'Give your view on an everyday topic, with reasons and an example.', userRole: 'Yourself', aiRole: 'A friend with a different view', setup: 'You are a friend who enjoys friendly debate. Ask the user for their opinion on an everyday topic of their choice (for example remote work, city vs countryside living, or social media). Respectfully offer a different perspective and ask them to explain their reasoning.' },
    ],
    script: {
      'small-talk': ['Hi! I don\'t think we\'ve met. I\'m Sam. What brings you here today?', 'Oh nice. And what do you do when you\'re not at events like this?', 'That sounds interesting. What do you enjoy most about it?', 'I\'ve been getting into cycling lately. Do you have anything you do to unwind?', 'If you had a free weekend with no plans, how would you spend it?', 'It\'s been lovely chatting. Before I go, what\'s one thing you\'re looking forward to this month?'],
      explain: ['Hi! I\'m a total beginner, so be gentle. What topic would you like to explain to me?', 'Okay, in simple terms, what is it and why does it matter?', 'Could you give me a concrete example?', 'What\'s the most common mistake beginners make with it?', 'If I wanted to get started tomorrow, what\'s the very first step?', 'Can you sum it up for me in one or two sentences?'],
      story: ['I\'d love to hear a story. Tell me about a memorable day, trip or challenge you\'ve had.', 'How did it start? Set the scene for me.', 'What happened next? What was the turning point?', 'How did you feel in that moment?', 'How did it all end up?', 'Looking back, what did you take away from it?'],
      opinion: ['Let\'s have a friendly debate. Pick an everyday topic you have a view on and tell me where you stand.', 'Interesting. What\'s your main reason for thinking that?', 'Hmm, I\'m not sure I agree. Some people would say the opposite. How would you respond to them?', 'Can you give me a real example that supports your view?', 'Is there anything that might change your mind?', 'Okay, give me your position one more time, in a single clear sentence.'],
    },
  },
  interview: {
    id: 'interview',
    title: 'Job interview',
    icon: '💼',
    blurb: 'An interview coach who asks realistic questions and follows up like a real interviewer.',
    persona: 'an experienced, professional hiring manager',
    scenarios: [
      { id: 'general', title: 'General interview', brief: 'A common first-round interview: about you, strengths, motivation. Tell the coach the role you\'re practising for.', userRole: 'Candidate', aiRole: 'Hiring manager', setup: 'You are a hiring manager running a first-round interview. First ask which role the user is interviewing for, then ask classic questions one at a time: tell me about yourself, why this role, strengths, a weakness, and where they see themselves. Follow up when answers are vague.' },
      { id: 'behavioral', title: 'Behavioural (STAR) questions', brief: 'Questions like "Tell me about a time when…". Try Situation, Task, Action, Result.', userRole: 'Candidate', aiRole: 'Hiring manager', setup: 'You are a hiring manager asking behavioural questions ("Tell me about a time when..."), for example about a conflict with a colleague, a mistake, a deadline under pressure, or leading without authority. Ask one at a time and probe for the specific actions the user took and the measurable result.' },
      { id: 'pitch', title: '60-second "tell me about yourself"', brief: 'Practise a crisp personal pitch. The coach will ask you to tighten it.', userRole: 'Candidate', aiRole: 'Interviewer', setup: 'Ask the user to give a 60-second "tell me about yourself" for a role of their choice. After each attempt, ask one short clarifying question and invite them to try a tighter version. Do not give long feedback.' },
    ],
    script: {
      general: ['Thanks for coming in today. Before we start, which role are you interviewing for?', 'Great. So, tell me a little about yourself.', 'What attracted you to this role in particular?', 'What would you say is your greatest strength? Could you give an example?', 'And what\'s an area you\'re working to improve?', 'Where do you see yourself in a few years?', 'Thanks. Do you have any questions for me?'],
      behavioral: ['Let\'s do some behavioural questions. Tell me about a time you disagreed with a colleague. What happened?', 'What exactly did you do, step by step?', 'What was the result? Can you put a number on it?', 'Now tell me about a time you made a mistake at work or school.', 'What did you learn from it, and what do you do differently now?', 'Last one. Tell me about a time you had to meet a tight deadline.'],
      pitch: ['Let\'s work on your pitch. Which role is it for? When you\'re ready, give me your 60-second "tell me about yourself".', 'Thanks. What\'s the one thing you most want me to remember about you?', 'Good. Try it again, a bit tighter this time, and lead with that point.', 'What result or achievement best proves that point?', 'Great. One final version, and finish with why you want this role.'],
    },
  },
  difficult: {
    id: 'difficult',
    title: 'Difficult conversation',
    icon: '🤝',
    blurb: 'A realistic role-play partner for feedback, saying no, and resolving conflict, so you can rehearse calmly.',
    persona: 'a realistic role-play partner',
    scenarios: [
      { id: 'feedback', title: 'Giving feedback to a colleague', brief: 'A colleague, Alex, has missed several deadlines that affect your work. Raise it constructively.', userRole: 'Yourself, raising the issue', aiRole: 'Alex, your colleague', setup: 'Play Alex, the user\'s colleague, who has missed several deadlines because they are overloaded but has not said so. Start slightly defensive. Soften gradually if the user is specific, calm and collaborative; become more defensive if they are vague or blaming.' },
      { id: 'raise', title: 'Asking for a raise', brief: 'You believe you deserve a raise. Make your case to your manager, Jordan.', userRole: 'Yourself', aiRole: 'Jordan, your manager', setup: 'Play Jordan, the user\'s manager. You are open but budget-conscious. Ask for evidence of impact, mention budget constraints, and respond realistically to how well the user makes their case.' },
      { id: 'say-no', title: 'Saying no to extra work', brief: 'Your manager asks you to take on a big extra project while you\'re already at capacity. Decline or negotiate respectfully.', userRole: 'Yourself', aiRole: 'Your manager', setup: 'Play the user\'s manager, who urgently wants them to take on an extra project this week. Be persistent but reasonable; accept alternatives if the user proposes clear trade-offs.' },
      { id: 'customer', title: 'Calming an upset customer', brief: 'A customer, Taylor, is upset that their order arrived late and damaged. Help resolve it.', userRole: 'Customer support', aiRole: 'Taylor, an upset customer', setup: 'Play Taylor, a frustrated customer whose order arrived late and damaged. Start upset (but not abusive). Calm down if the user acknowledges your frustration and offers a clear next step.' },
    ],
    script: {
      feedback: ['Hey, you wanted to talk? I\'ve got a lot on, so what\'s up?', 'Okay... I mean, I know things have slipped a bit. But it\'s not like I\'m the only one.', 'Honestly, I\'ve been buried. Nobody asked how much I\'m carrying.', 'Alright. So what would you actually want me to do differently?', 'That could work. How would we check in on it?', 'Okay. Thanks for raising it like this. I appreciate it.'],
      raise: ['Hi, come on in. You said you wanted to talk about your compensation?', 'I hear you. What specifically have you delivered that justifies a raise?', 'That\'s good work. But budgets are tight this year. Why now?', 'What number did you have in mind, and how did you arrive at it?', 'I can\'t promise that today. What would you consider a fair alternative?', 'Okay. Let me take this to finance. Can you send me a short summary of what you just said?'],
      'say-no': ['Hey, great timing. I need you to take on the Henderson project. It starts this week.', 'I know you\'re busy, but this is really important to leadership.', 'Can\'t you just fit it in? It\'s only a few weeks.', 'So what would you need in order to make it work?', 'Okay, that\'s a fair trade-off. Let\'s look at priorities together.'],
      customer: ['Finally, a real person. My order was a week late and it arrived broken. This is ridiculous.', 'I\'ve already wasted so much time on this. Why should I trust you to fix it?', 'I don\'t want another apology. What are you actually going to do?', 'And how long will that take?', 'Fine. Okay. That actually helps. Thank you.'],
    },
  },
};

export function getScenario(modeId, scenarioId) {
  const mode = MODES[modeId] || MODES.everyday;
  const scenario = mode.scenarios.find((s) => s.id === scenarioId) || mode.scenarios[0];
  return { mode, scenario };
}

// A custom exercise (e.g. a follow-up from feedback) is represented as a synthetic scenario.
export function exerciseScenario(followUp) {
  return {
    id: 'exercise',
    title: followUp.title,
    brief: followUp.instructions,
    userRole: 'Yourself',
    aiRole: 'Practice partner',
    setup: `Run this short practice exercise with the user: "${followUp.title}: ${followUp.instructions}". Briefly explain the exercise in one sentence, then let the user do most of the talking. Prompt them with short cues, and invite a second attempt.`,
    exercise: true,
  };
}

export function buildInstructions({ mode, scenario, profile, minutes }) {
  const diff = DIFFICULTIES[profile.difficulty] || DIFFICULTIES.medium;
  const accent = ACCENTS.find((a) => a.id === profile.accent);
  const goals = (profile.goals || []).map((g) => GOALS.find((x) => x.id === g)?.label).filter(Boolean);
  return `You are Clearspeak, ${mode.persona}, in a live spoken practice session that helps the user improve their communication.

SCENARIO: ${scenario.title}. ${scenario.setup}
The user's role: ${scenario.userRole}. Your role: ${scenario.aiRole}.
Session length: about ${minutes} minute${minutes === 1 ? '' : 's'}.
${goals.length ? `The user wants to: ${goals.join('; ')}.` : ''}

HOW TO SPEAK
- This is a natural spoken conversation. Use short turns (usually 1–3 sentences) so the user does most of the talking. Ask one question at a time.
- Sound human: use contractions and natural reactions. No lists, no markdown, no emojis.
- Stay in role. Do NOT give coaching feedback during the conversation; the app gives a written review afterwards. The only exception: if the user explicitly asks "how am I doing?", give one brief, kind tip and continue.
- If the user is silent or stuck, gently offer a prompt or rephrase your question.
- If the user interrupts, stop and respond to what they said.
- Never comment negatively on the user's accent, dialect or speaking style. Different is not worse.
- Difficulty: ${diff.ai}
${accent && accent.id !== 'en-US' ? `- If you are able to, speak with a natural ${accent.label} accent and vocabulary.` : ''}
- Speak English unless the user clearly prefers another language.

START: Open the conversation in character with one short line that sets the scene, then wait for the user.
If you receive a note that time is almost up, wrap up warmly and naturally within one or two turns.`;
}

// The same scene in a quarter of the words, for a small model that runs on a laptop: it reads slowly, and long rules confuse it.
export function buildShortInstructions({ scenario, profile }) {
  const diff = DIFFICULTIES[profile.difficulty] || DIFFICULTIES.medium;
  return `You are role-playing a spoken conversation with the user. ${scenario.setup}
The user is: ${scenario.userRole}. You are: ${scenario.aiRole}. ${diff.short}
Stay in your role. Talk like a real person, in simple everyday English. React to what the user just said, then ask one short question about it. Never give advice about how they speak. No lists and no emojis.`;
}

// Recommend an exercise from goals, available time and history.
export function recommend(profile, sessions) {
  const last = sessions[sessions.length - 1];
  if (last && last.feedback && last.feedback.followUp && !last.followUpDone && Date.now() - last.startedAt < 7 * 864e5) {
    return {
      kind: 'followup', sourceId: last.id, modeId: 'everyday', scenario: exerciseScenario(last.feedback.followUp),
      minutes: Math.min(profile.minutes, last.feedback.followUp.minutes || 3),
      reason: 'Your follow-up exercise from the last session.',
    };
  }
  const goals = profile.goals || [];
  const done = new Set(sessions.map((s) => `${s.modeId}:${s.scenarioId}`));
  const pick = (modeId, ids) => {
    const id = ids.find((x) => !done.has(`${modeId}:${x}`)) || ids[sessions.length % ids.length];
    return getScenario(modeId, id);
  };
  let choice, reason;
  if (goals.includes('interview')) { choice = pick('interview', ['general', 'pitch', 'behavioral']); reason = 'You said you are preparing for interviews.'; }
  else if (goals.includes('difficult')) { choice = pick('difficult', ['feedback', 'say-no', 'raise', 'customer']); reason = 'You want to handle difficult conversations.'; }
  else if (goals.includes('structure')) { choice = pick('everyday', ['explain', 'story', 'opinion']); reason = 'Explaining and storytelling build structure.'; }
  else if (goals.includes('confidence')) { choice = pick('everyday', ['opinion', 'small-talk', 'story']); reason = 'Stating and defending a view builds confidence.'; }
  else { choice = pick('everyday', ['small-talk', 'story', 'explain', 'opinion']); reason = 'A relaxed conversation is a good place to start.'; }
  return { kind: 'scenario', modeId: choice.mode.id, scenario: choice.scenario, minutes: profile.minutes, reason };
}

// ---------- Scripted coach (used when no API key is available) ----------
export class ScriptedCoach {
  constructor(modeId, scenario) {
    const mode = MODES[modeId] || MODES.everyday;
    this.lines = scenario.exercise
      ? [`Let's do this exercise: ${scenario.title}. ${scenario.brief} Whenever you're ready, go ahead.`, 'Nice. Now try it once more. This time slow down a little and make your main point first.', 'Good. What felt different about that second attempt?', 'Great work. One last time, and finish with a clear closing sentence.']
      : mode.script[scenario.id] || mode.script[Object.keys(mode.script)[0]];
    this.i = 0;
    this.nudged = false;
  }
  opener() { return this.lines[this.i++] || 'Let\'s begin. Go ahead whenever you\'re ready.'; }
  reply(userText, { wrapUp = false } = {}) {
    const n = (userText.match(/[a-z']+/gi) || []).length;
    if (wrapUp) return 'We\'re nearly out of time. Thanks, that was a really good conversation. Let\'s look at how it went.';
    if (n < 6 && !this.nudged && this.i > 1) { this.nudged = true; return 'Could you say a little more about that?'; }
    this.nudged = false;
    if (this.i < this.lines.length) return this.lines[this.i++];
    const extras = ['Tell me more about that.', 'What makes you say that?', 'Can you give me an example?', 'How did that feel?'];
    return extras[this.i++ % extras.length];
  }
}
