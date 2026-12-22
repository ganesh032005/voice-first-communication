// Choose the role, type and length of a mock interview.
import { TYPES, LEVELS, LENGTHS, ROLE_SUGGESTIONS, buildPlan } from '../interview/bank.js';
import { recentQuestionIds } from '../interview/session.js';
import { activeProvider } from '../interview/ai.js';
import { DIFFICULTIES } from '../scenarios.js';
import { esc } from '../util.js';

export const DEFAULT_SETUP = { role: '', company: '', level: 'entry', type: 'mixed', count: 5, jd: '', resume: '' };
export const setupOf = (profile) => ({ ...DEFAULT_SETUP, ...(profile.interview || {}) });
export const roleOptions = () => ROLE_SUGGESTIONS.map((r) => `<option value="${esc(r)}"></option>`).join('');

const STYLE_HINTS = { easy: 'Warm and patient. Few follow-up questions.', medium: 'Friendly, with a follow-up when something is missing.', hard: 'Probes every answer, up to two follow-ups each.' };

// Keeps the choices for next time and opens the interview.
export async function startMock(ctx, setup) {
  ctx.profile.interview = setup;
  await ctx.persistProfile();
  ctx.startInterview({ setup, questions: buildPlan({ ...setup, seen: recentQuestionIds(ctx.sessions) }) });
}

export function renderInterviewSetup(main, ctx) {
  const p = ctx.profile;
  const s = setupOf(p);
  const provider = activeProvider(ctx.status, p);
  const radios = (name, options, value, label) => `<div class="chips" role="radiogroup" aria-label="${label}">${options.map((o) => `<button type="button" class="chip" role="radio" data-${name}="${o.id}" aria-checked="${String(o.id) === String(value)}">${o.html || esc(o.label)}</button>`).join('')}</div>`;

  main.innerHTML = `
    <form class="narrow" data-form novalidate>
      <h1 tabindex="-1">Set up your mock interview</h1>
      <section class="card stack" aria-label="The job">
        <div class="grid two">
          <label class="field">Role you're preparing for
            <input type="text" name="role" list="roles" maxlength="80" autocomplete="off" placeholder="For example, Java developer" value="${esc(s.role)}">
            <datalist id="roles">${roleOptions()}</datalist>
          </label>
          <label class="field"><span>Company <span class="opt">optional</span></span>
            <input type="text" name="company" maxlength="80" autocomplete="off" value="${esc(s.company)}">
          </label>
        </div>
        <div><h2 class="label">Your experience</h2>${radios('level', LEVELS, s.level, 'Your experience')}</div>
      </section>

      <section class="card stack" aria-label="The interview">
        <div><h2 class="label">Type of interview</h2>
          <div class="tiles" role="radiogroup" aria-label="Type of interview">${TYPES.map((t) => `<button type="button" class="tile" role="radio" data-type="${t.id}" aria-checked="${t.id === s.type}"><strong>${esc(t.label)}</strong><span>${esc(t.hint)}</span></button>`).join('')}</div>
        </div>
        <div class="grid two">
          <div><h2 class="label">Length</h2>${radios('count', LENGTHS.map((l) => ({ id: l.count, html: `${l.label} <span class="sub">${l.count} questions, about ${l.minutes} min</span>` })), s.count, 'Length')}</div>
          <div><h2 class="label">Interviewer</h2>${radios('difficulty', Object.entries(DIFFICULTIES).map(([id, d]) => ({ id, label: d.label })), p.difficulty, 'Interviewer style')}
            <p class="small muted" data-style-hint style="margin:8px 0 0">${STYLE_HINTS[p.difficulty]}</p></div>
        </div>
      </section>

      <details class="card" ${s.jd || s.resume ? 'open' : ''}>
        <summary><strong>Make it specific to one job</strong> <span class="opt">optional</span></summary>
        <div class="stack" style="margin-top:14px">
          ${provider ? '' : '<p class="notice wide">No AI is available, so tailored questions are off. Questions come from the built-in bank for your role. You can turn on a free AI in Settings.</p>'}
          <label class="field">Job description
            <textarea name="jd" rows="5" maxlength="4000" placeholder="Paste the job description">${esc(s.jd)}</textarea></label>
          <label class="field">Your résumé
            <textarea name="resume" rows="5" maxlength="4000" placeholder="Paste the text of your résumé">${esc(s.resume)}</textarea></label>
          <p class="small muted" style="margin:0">${!provider || provider.local ? 'Both stay on this computer.' : `Both are sent to ${esc(provider.label)} to write your questions.`} Leave out your phone number and address.</p>
        </div>
      </details>

      <div class="row between">
        <a class="btn ghost" href="#/home">Back</a>
        <button class="btn primary large">Continue</button>
      </div>
    </form>`;
  main.querySelector('h1').focus();

  const form = main.querySelector('[data-form]');
  const choose = (name, apply) => form.querySelectorAll(`[data-${name}]`).forEach((b, i, all) => {
    b.addEventListener('click', () => { apply(b.dataset[name]); all.forEach((x) => x.setAttribute('aria-checked', String(x === b))); });
    b.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const next = all[(i + step + all.length) % all.length];
      next.focus(); next.click();
    });
  });
  choose('level', (v) => { s.level = v; });
  choose('type', (v) => { s.type = v; });
  choose('count', (v) => { s.count = Number(v); });
  choose('difficulty', (v) => { p.difficulty = v; form.querySelector('[data-style-hint]').textContent = STYLE_HINTS[v]; });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    for (const k of ['role', 'company', 'jd', 'resume']) s[k] = form.elements[k].value.trim();
    startMock(ctx, s);
  });
}
