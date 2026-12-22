// Question bank: practise one question at a time.
import { QUESTIONS, CATEGORIES, FAMILY_LABELS, roleFamily, categorise } from '../interview/bank.js';
import { bestScores } from '../interview/session.js';
import { band } from '../interview/analysis.js';
import { setupOf } from './interview-setup.js';
import { esc } from '../util.js';

// Other words people search for.
const ALSO = [
  [/conflict|argument/, /disagree|conflict/], [/fail/, /mistake|fail|wrong/], [/leader/, /\b(lead|led|leading)\b/], [/team ?work|collaborat/, /team|together|working with/],
  [/pressure|stress/, /pressure|deadline|stress/], [/salary|pay|money/, /salary|expect/], [/introduc/, /introduce|about yourself/], [/hobb|interests/, /outside|free time|enjoy/],
];

export function renderQuestions(main, ctx) {
  const setup = setupOf(ctx.profile);
  const best = bestScores(ctx.sessions);
  let category = 'all', family = roleFamily(setup.role), search = '';

  main.innerHTML = `
    <h1 tabindex="-1">Question bank</h1>
    <form class="card own" data-own>
      <label class="field" for="own-q">Practise your own question</label>
      <div class="row"><input id="own-q" type="text" maxlength="300" placeholder="Type or paste a question you expect" style="flex:1;min-width:220px"><button class="btn primary">Practise</button></div>
    </form>
    <div class="filters">
      <div class="chips" role="radiogroup" aria-label="Category">${[['all', { label: 'All' }], ...Object.entries(CATEGORIES)].map(([id, c]) => `<button type="button" class="chip" role="radio" data-cat="${id}" aria-checked="${id === 'all'}">${esc(c.label)}</button>`).join('')}</div>
      <div class="row">
        <label class="sr-only" for="q-search">Search questions</label>
        <input id="q-search" type="text" placeholder="Search questions" style="flex:1;min-width:200px">
        <label class="row small">Field <select data-family style="width:auto">${Object.entries(FAMILY_LABELS).map(([id, l]) => `<option value="${id}" ${id === family ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      </div>
    </div>
    <p class="small muted" data-count aria-live="polite"></p>
    <ul class="qlist" data-list></ul>`;
  main.querySelector('h1').focus();

  const practise = (q) => ctx.startInterview({ setup, drill: true, questions: [q] });

  function list() {
    const needle = search.toLowerCase();
    const also = ALSO.filter(([typed]) => typed.test(needle)).map(([, find]) => find);
    const matches = (text) => !needle || text.includes(needle) || also.some((re) => re.test(text));
    const shown = QUESTIONS.filter((q) => (category === 'all' || q.category === category)
      && (!q.family || q.family === family || q.family === 'general') && matches(`${q.text} ${q.tip}`.toLowerCase()));
    main.querySelector('[data-count]').textContent = `${shown.length} question${shown.length === 1 ? '' : 's'}`;
    main.querySelector('[data-list]').innerHTML = shown.map((q) => {
      const b = best.get(q.id);
      return `<li><div><strong>${esc(q.text)}</strong><span class="small muted">${esc(CATEGORIES[q.category].label)}. ${esc(q.tip)}</span></div>
        ${b ? `<span class="score ${band(b).tone}" title="Your best score">${b}</span>` : ''}
        <button type="button" class="btn" data-q="${q.id}" aria-label="Practise: ${esc(q.text)}">Practise</button></li>`;
    }).join('') || '<li class="muted">No questions match. Try another word or category.</li>';
  }
  list();

  main.querySelector('[data-list]').addEventListener('click', (e) => { const id = e.target.closest('[data-q]')?.dataset.q; if (id) practise({ ...QUESTIONS.find((q) => q.id === id) }); });
  main.querySelectorAll('[data-cat]').forEach((b, i, all) => b.addEventListener('click', () => { category = b.dataset.cat; all.forEach((x) => x.setAttribute('aria-checked', String(x === b))); list(); }));
  main.querySelector('[data-family]').addEventListener('change', (e) => { family = e.target.value; list(); });
  main.querySelector('#q-search').addEventListener('input', (e) => { search = e.target.value.trim(); list(); });
  main.querySelector('[data-own]').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = main.querySelector('#own-q').value.trim();
    if (text) practise({ id: null, category: categorise(text), text, tip: '' });
  });
}
