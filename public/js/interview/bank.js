// Built-in question bank and interview plans. Works with no AI at all.

export const CATEGORIES = {
  intro: { label: 'About you', goal: [60, 90] },
  motivation: { label: 'Motivation', goal: [40, 90] },
  behavioural: { label: 'Behavioural', goal: [75, 150] },
  strengths: { label: 'Strengths and weaknesses', goal: [40, 90] },
  situational: { label: 'Situational', goal: [45, 120] },
  technical: { label: 'Role knowledge', goal: [45, 120] },
};

export const TYPES = [
  { id: 'mixed', label: 'Full interview', hint: 'A realistic mix: about you, motivation, experience and role questions.' },
  { id: 'behavioural', label: 'Behavioural', hint: '"Tell me about a time when…" questions. Practise STAR answers.' },
  { id: 'technical', label: 'Role knowledge', hint: 'Explain concepts, decisions and trade-offs for your field out loud.' },
  { id: 'hr', label: 'HR screening', hint: 'Motivation, fit, strengths and expectations.' },
];

export const LEVELS = [
  { id: 'student', label: 'Student or fresher' },
  { id: 'entry', label: '0–2 years' },
  { id: 'mid', label: '3–7 years' },
  { id: 'senior', label: '8+ years' },
  { id: 'lead', label: 'Lead or manager' },
];

export const LENGTHS = [
  { count: 3, label: 'Quick', minutes: 5 },
  { count: 5, label: 'Standard', minutes: 10 },
  { count: 8, label: 'Full', minutes: 18 },
];

export const ROLE_SUGGESTIONS = ['Software engineer', 'Frontend developer', 'Backend developer', 'Java developer', 'Data analyst', 'Data scientist', 'QA engineer', 'DevOps engineer', 'Product manager', 'Project manager', 'UX designer', 'Business analyst', 'Marketing executive', 'Sales executive', 'Customer support associate', 'HR executive', 'Accountant', 'Teacher'];

const FAMILIES = {
  data: /\b(data|analytics?|analyst|machine learning|ml|ai|statistic|bi|scientist)\b/i,
  software: /\b(software|developer|engineer|programmer|frontend|front-end|backend|back-end|full[- ]?stack|java|python|web|mobile|android|ios|devops|qa|test(er|ing)?|sde|cloud|security)\b/i,
  design: /\b(design(er)?|ux|ui|creative|illustrator)\b/i,
  product: /\b(product|project|program|scrum|business analyst|operations)\b/i,
  sales: /\b(sales|marketing|account (executive|manager)|business development|brand|seo|growth)\b/i,
  support: /\b(support|customer|service|call cent(er|re)|help ?desk|receptionist|hospitality)\b/i,
  finance: /\b(financ\w*|account(ant|ing|s)|audit\w*|bank\w*|tax)\b/i,
  people: /\b(hr|human resources|recruit\w*|talent|teacher|teaching|trainer|lecturer|tutor)\b/i,
};
export const FAMILY_LABELS = { software: 'Software', data: 'Data', design: 'Design', product: 'Product and projects', sales: 'Sales and marketing', support: 'Customer support', finance: 'Finance', people: 'HR and teaching', general: 'Any role' };

export function roleFamily(role) {
  const r = String(role || '');
  // "Business analyst" and "product/project" roles come before data, "sales engineer" before software.
  for (const id of ['product', 'sales', 'support', 'finance', 'people', 'design', 'data', 'software']) if (FAMILIES[id].test(r)) return id;
  return 'general';
}

const make = (category, list, extra = {}) => list.map(([text, tip], i) => ({ id: `${category}${extra.family ? `-${extra.family}` : ''}-${i + 1}`, category, text, tip, ...extra }));
const EXPERIENCED = ['mid', 'senior', 'lead'];

export const QUESTIONS = [
  ...make('intro', [
    ['Tell me about yourself.', 'Present, past, future: what you do now, one relevant achievement, and why this role. Aim for 60 to 90 seconds.'],
    ['Walk me through your background and what brought you here today.', 'Pick two or three turning points that lead to this role. Skip anything that doesn\'t.'],
    ['How would you introduce yourself to the team on your first day?', 'Keep it warm and short: what you do, what you\'re good at, what you\'re keen to learn.'],
  ]),
  ...make('motivation', [
    ['Why do you want this role?', 'Name one thing about the work itself, then connect it to something you have done.'],
    ['Why do you want to work with us?', 'Mention something specific about the company, then say how you would contribute.'],
    ['What are you looking for in your next job?', 'Describe the work and the growth you want, and keep it relevant to this role.'],
    ['Where do you see yourself in five years?', 'Show direction and learning, linked to this kind of role.'],
    ['Why should we hire you?', 'Three points: a skill they need, proof that you have it, and how you work with others.'],
    ['What motivates you at work?', 'Name one real motivator, and give a short example of it.'],
  ]),
  ...make('motivation', [['Why are you thinking about leaving your current role?', 'Stay positive. Talk about what you are moving towards, not what you dislike.']], { family: 'experienced', levels: EXPERIENCED }).map((q) => ({ ...q, family: undefined })),
  ...make('behavioural', [
    ['Tell me about a time you solved a difficult problem.', 'Use STAR. Spend most of your time on what you did, and finish with the result.'],
    ['Tell me about a time you disagreed with someone you were working with.', 'The classic conflict question. Show that you listened, what you said, and how you reached an agreement.'],
    ['Describe a mistake you made and what you did about it.', 'Own it quickly, explain the fix, then say what you do differently now.'],
    ['Tell me about a time you had to meet a tight deadline.', 'Explain how you prioritised, not only that you worked hard.'],
    ['Tell me about a time you worked in a team to get something done.', 'Say "we" for the goal and "I" for your part.'],
    ['Describe a time you had to learn something new quickly.', 'Name what you learned, how you learned it, and what you used it for.'],
    ['Tell me about a time you took the lead.', 'Leadership without a title counts. Say what you started and who followed.'],
    ['Tell me about a goal you set for yourself and how you reached it.', 'Give the target, the plan, and the number at the end.'],
    ['Describe a time you received critical feedback. What did you do with it?', 'Show the change you made, and that it worked.'],
    ['Tell me about something you are proud of.', 'Choose something relevant to this job and explain why it was hard.'],
    ['Describe a time when things did not go to plan.', 'Focus on how you adapted. Finish with the outcome.'],
    ['Tell me about a time you helped someone else succeed.', 'Say what they needed, what you did, and what they achieved.'],
  ]),
  ...make('strengths', [
    ['What is your greatest strength?', 'Name one strength, prove it with one short story, and link it to the role.'],
    ['What is a weakness you are working on?', 'Pick a real one, then spend most of the answer on what you are doing about it.'],
    ['How would your classmates or colleagues describe you?', 'Choose two qualities, with a quick example for each.'],
    ['What makes you different from other candidates?', 'Combine two things you do well that are rarely found together.'],
    ['How do you handle pressure?', 'Describe your actual method, then an example when it worked.'],
  ]),
  ...make('situational', [
    ['Imagine you have three urgent tasks due on the same day. What would you do?', 'Explain how you would decide: impact, deadline, and who needs to know.'],
    ['What would you do if you were given a task you had never done before?', 'Talk through your steps: clarify, research, try something small, ask for feedback.'],
    ['What would you do if you disagreed with your manager\'s decision?', 'Raise it privately with reasons, then commit to the final decision.'],
    ['How would you handle a teammate who is not doing their share?', 'Start with a private, curious conversation before you escalate.'],
    ['What would your first thirty days in this job look like?', 'Listen and learn, meet people, then deliver one small win.'],
    ['What would you do if you realised you were going to miss a deadline?', 'Tell people early, bring options, and agree on a new plan.'],
  ]),
  ...make('technical', [
    ['Which of your skills is most relevant to this job, and how have you used it?', 'One skill, one project, one result.'],
    ['Walk me through a project you worked on, from start to finish.', 'Goal, your part, key decision, result. Keep the background short.'],
    ['How do you make sure your work is accurate?', 'Describe your checks, then an example of something you caught.'],
    ['How do you keep your skills up to date?', 'Name real sources, and something you learned recently.'],
    ['Explain something complex from your field to someone who is new to it.', 'Start with a one-sentence summary, then an everyday comparison.'],
  ], { family: 'general' }),
  ...make('technical', [
    ['Walk me through a software project you built and the most important technical decision you made.', 'Say which options you compared, and why you chose the one you did.'],
    ['How would you find the cause of a web page that has suddenly become slow?', 'Measure first, then narrow it down: browser, network, server, database.'],
    ['Explain the difference between a process and a thread, and when it matters.', 'Give a clear definition of each, then a practical example.'],
    ['How do you make sure your code works before you ship it?', 'Cover tests, code review and trying it yourself, with a real example.'],
    ['What happens when you type a web address into a browser and press Enter?', 'Go in order: DNS, connection, request, server, response, rendering.'],
    ['When would you choose a relational database, and when would you not?', 'Talk about structure, relationships, transactions and scale.'],
    ['What are the main ideas of object-oriented programming, and how have you used one of them?', 'Name them briefly, then go deep on one real example.'],
    ['Describe a bug that was hard to find. How did you track it down?', 'Show your method: reproduce, isolate, form a theory, test it.'],
  ], { family: 'software' }),
  ...make('technical', [
    ['Walk me through a data analysis you did, from the question to the decision.', 'Start with the decision it supported, then the data and the method.'],
    ['How do you deal with missing or messy data?', 'Explain how you investigate the cause before choosing a fix.'],
    ['How would you explain a statistical result to someone without a technical background?', 'Lead with what it means for them, and avoid jargon.'],
    ['How would you check whether a change in a key metric is real?', 'Check data quality, seasonality and segments, then significance.'],
    ['What is overfitting, and how do you prevent it?', 'One-sentence definition, how you notice it, then two remedies.'],
    ['Explain the difference between an inner join and a left join, with an example.', 'Use two small everyday tables.'],
  ], { family: 'data' }),
  ...make('technical', [
    ['Walk me through your design process on a recent project.', 'Show how research changed your decisions, not only the steps.'],
    ['How do you respond when a stakeholder dislikes your design?', 'Go back to the goal and the evidence, and stay curious.'],
    ['How do you know a design is successful?', 'Name a measure you would track and what would change your mind.'],
    ['How do you design for people with different abilities?', 'Give concrete practices: contrast, keyboard, labels, testing.'],
  ], { family: 'design' }),
  ...make('technical', [
    ['How do you decide what to work on first when everything seems important?', 'Name your criteria, such as impact and effort, then apply them to an example.'],
    ['Tell me about a product you like. How would you improve it?', 'Say who it is for, the problem, one idea, and how you would measure it.'],
    ['How do you keep a project on track when requirements keep changing?', 'Cover scope, trade-offs and how you communicate changes.'],
    ['How would you gather requirements from people who disagree?', 'Separate the needs from the requested solutions.'],
    ['What would you measure to know whether a new feature is working?', 'Choose one main metric, and one to make sure nothing else got worse.'],
  ], { family: 'product' }),
  ...make('technical', [
    ['Sell me something you use every day.', 'Ask about needs first, then connect one benefit to them.'],
    ['How do you handle a customer who says your price is too high?', 'Find out what they compare it with, then talk about value.'],
    ['Walk me through a campaign or sale you worked on and its results.', 'Goal, audience, what you did, and the numbers.'],
    ['How do you prepare for a first meeting with a new client?', 'Research, a clear goal, and three good questions.'],
  ], { family: 'sales' }),
  ...make('technical', [
    ['How do you calm down an angry customer?', 'Listen, acknowledge, take ownership, then give one clear next step.'],
    ['Tell me about a time you turned an unhappy customer into a happy one.', 'Say what they felt at the start and what they said at the end.'],
    ['What would you do if you did not know the answer to a customer\'s question?', 'Be honest, find out, and follow up when you said you would.'],
    ['What does great customer service mean to you?', 'One clear sentence, then a real example.'],
  ], { family: 'support' }),
  ...make('technical', [
    ['How do the three main financial statements connect to each other?', 'Follow one simple transaction through all three.'],
    ['How do you make sure your numbers are correct at the end of the month?', 'Reconciliations, reviews, and a mistake you caught.'],
    ['How would you explain a budget overspend to a manager?', 'Lead with the size and the cause, then the options.'],
    ['Tell me about a time you improved a financial process.', 'Give the time or money saved.'],
  ], { family: 'finance' }),
  ...make('technical', [
    ['How do you handle confidential information?', 'Give your principles, then an example without revealing details.'],
    ['How do you adapt when someone is not understanding you?', 'Show how you check understanding and try another way.'],
    ['How would you handle a conflict between two people?', 'Listen to each side, find the shared goal, agree on next steps.'],
    ['How do you plan and measure whether your sessions or hiring efforts worked?', 'Start from the outcome, and name one measure.'],
  ], { family: 'people' }),
];

const PLANS = {
  mixed: ['intro', 'motivation', 'behavioural', 'technical', 'strengths', 'behavioural', 'technical', 'situational'],
  behavioural: ['intro', 'behavioural', 'behavioural', 'behavioural', 'behavioural', 'behavioural', 'behavioural', 'behavioural'],
  technical: ['intro', 'technical', 'technical', 'technical', 'technical', 'situational', 'technical', 'technical'],
  hr: ['intro', 'motivation', 'strengths', 'motivation', 'situational', 'strengths', 'motivation', 'situational'],
};
// A quick interview keeps the most useful parts instead of the first three.
const QUICK = { mixed: ['intro', 'behavioural', 'technical'], hr: ['intro', 'motivation', 'strengths'] };

export const questionById = (id) => QUESTIONS.find((q) => q.id === id) || null;

// Chooses questions for this role and level. `seen` holds recently used question ids, which are used last.
export function buildPlan({ role = '', type = 'mixed', level = 'entry', count = 5, seen = [], random = Math.random } = {}) {
  const family = roleFamily(role);
  const order = ((count <= 3 && QUICK[type]) || PLANS[type] || PLANS.mixed).slice(0, count);
  const recent = new Map(seen.map((id, i) => [id, i]));
  const used = new Set();
  const plan = [];
  for (const category of order) {
    const fits = QUESTIONS.filter((q) => q.category === category && !used.has(q.id) && (!q.levels || q.levels.includes(level)));
    const own = fits.filter((q) => q.family === family);
    let pool = category === 'technical' ? (own.length ? own : fits.filter((q) => q.family === 'general')) : fits;
    // The classic opener comes first every time: it is asked in almost every real interview.
    if (category === 'intro') pool = pool.slice(0, 1);
    if (!pool.length) pool = QUESTIONS.filter((q) => q.category === 'behavioural' && !used.has(q.id));
    const fresh = pool.filter((q) => !recent.has(q.id));
    const from = fresh.length ? fresh : [...pool].sort((a, b) => recent.get(a.id) - recent.get(b.id)).slice(0, 1);
    const q = from[Math.floor(random() * from.length)];
    used.add(q.id);
    plan.push({ ...q });
  }
  return plan;
}

// Guesses the category of a question written by the AI or typed by the user, so it gets the right kind of feedback.
export function categorise(text) {
  const t = String(text || '').toLowerCase();
  if (/tell me about yourself|introduce yourself|your background/.test(t)) return 'intro';
  if (/\b(time (when|that|you)|a time|a situation (when|where)|an example of (when|how)|have you ever|describe a (time|situation|moment))\b/.test(t)) return 'behavioural';
  if (/\b(strength|weakness|describe you)\b/.test(t)) return 'strengths';
  if (/\b(why (do|did|are|should)|what (attracts|attracted|interests|motivates|excites)|where do you see|looking for in)\b/.test(t)) return 'motivation';
  if (/\b(what would you|how would you (handle|react|respond|deal)|imagine|suppose|if you (were|had))\b/.test(t)) return 'situational';
  return 'technical';
}

// Puts tailored questions into the plan. The opener stays; bank questions fill whatever is left.
export function mergeTailored(plan, tailored) {
  const out = plan.map((q) => ({ ...q }));
  const slots = out.map((q, i) => i).filter((i) => i > 0);
  const free = new Set(slots);
  tailored.forEach((text, n) => {
    if (!free.size) return;
    const category = categorise(text);
    const slot = [...free].find((i) => out[i].category === category) ?? [...free].pop();
    free.delete(slot);
    out[slot] = { id: `ai-${n + 1}`, category, text, tip: '', tailored: true };
  });
  return out;
}
