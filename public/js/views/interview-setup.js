// Choose the role, type and length of a mock interview.
import { TYPES, LEVELS, LENGTHS, ROLE_SUGGESTIONS, buildPlan } from '../interview/bank.js';
import { recentQuestionIds } from '../interview/session.js';
import { activeProvider } from '../interview/ai.js';
import { INTERVIEWER } from '../interview/flow.js';
import { words } from '../metrics.js';
import { DIFFICULTIES } from '../scenarios.js';
import { readResume, tidyResume, RESUME_TYPES, RESUME_LIMIT } from '../resume.js';
import { esc } from '../util.js';

export const DEFAULT_SETUP = { role: '', company: '', level: 'entry', type: 'mixed', count: 5, jd: '', resume: '', resumeName: '' };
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

      <section class="card stack resume" aria-labelledby="h-resume" data-drop>
        <div><h2 class="label" id="h-resume">Your résumé <span class="opt">optional</span></h2>
          <p class="small muted" style="margin:0">${INTERVIEWER} reads it and asks about your projects, jobs and skills.</p></div>
        <div class="row">
          <input type="file" id="resume-file" class="sr-only" accept="${RESUME_TYPES}">
          <label class="btn" for="resume-file" data-pick></label>
          <button type="button" class="btn ghost" data-remove>Remove</button>
        </div>
        <p class="small" data-resume-status role="status" style="margin:0"></p>
        <details data-resume-text><summary class="small">See or edit the text, or paste it</summary>
          <label class="field" style="margin-top:10px"><span class="sr-only">Résumé text</span>
            <textarea name="resume" rows="8" maxlength="${RESUME_LIMIT}" placeholder="Paste the text of your résumé">${esc(s.resume)}</textarea></label></details>
        <p class="small muted" style="margin:0">${!provider || provider.local ? 'It stays on this computer.' : `The file stays on this computer. Its text is sent to ${esc(provider.label)}${provider.backup ? ` (or ${esc(provider.backup.label)}, if it reaches its limit)` : ''} during the interview.`} Email addresses, phone numbers and links are removed. Check the text for anything else you don't want to share.</p>
        ${provider ? '' : '<p class="notice wide">No AI is available, so your résumé can\'t be used yet. You can turn on a free AI in Settings.</p>'}
      </section>

      <section class="card stack" aria-label="The interview">
        <div><h2 class="label">Type of interview</h2>
          <div class="tiles" role="radiogroup" aria-label="Type of interview">${TYPES.map((t) => `<button type="button" class="tile" role="radio" data-type="${t.id}" aria-checked="${t.id === s.type}"><strong>${esc(t.label)}</strong><span>${esc(t.hint)}</span></button>`).join('')}</div>
        </div>
        <div class="grid two">
          <div><h2 class="label">Length</h2>${radios('count', LENGTHS.map((l) => ({ id: l.count, html: `${l.label} <span class="sub">${l.count} ${provider?.strong ? 'topics' : 'questions'}, about ${Math.round(l.minutes * (provider?.strong ? 1.5 : 1))} min</span>` })), s.count, 'Length')}</div>
          <div><h2 class="label">Interviewer</h2>${radios('difficulty', Object.entries(DIFFICULTIES).map(([id, d]) => ({ id, label: d.label })), p.difficulty, 'Interviewer style')}
            <p class="small muted" data-style-hint style="margin:8px 0 0">${STYLE_HINTS[p.difficulty]}</p></div>
        </div>
      </section>

      <details class="card" ${s.jd ? 'open' : ''}>
        <summary><strong>Add the job description</strong> <span class="opt">optional</span></summary>
        <div class="stack" style="margin-top:14px">
          ${provider ? '' : '<p class="notice wide">No AI is available, so tailored questions are off. Questions come from the built-in bank for your role. You can turn on a free AI in Settings.</p>'}
          <label class="field">Job description
            <textarea name="jd" rows="5" maxlength="4000" placeholder="Paste the job description">${esc(s.jd)}</textarea></label>
          <p class="small muted" style="margin:0">${!provider || provider.local ? 'It stays on this computer.' : `It is sent to ${esc(provider.label)}${provider.backup ? ` (or ${esc(provider.backup.label)}, if it reaches its limit)` : ''} to ask questions about it.`}</p>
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
  // ---------- Résumé ----------
  const $ = (sel) => form.querySelector(sel);
  const box = form.elements.resume, picker = $('#resume-file');
  const showResume = (message = '', bad = false) => {
    const has = !!box.value.trim();
    $('[data-pick]').textContent = has ? 'Upload another file' : 'Upload résumé (PDF or Word)';
    $('[data-remove]').hidden = !has;
    const status = $('[data-resume-status]');
    status.classList.toggle('bad', bad);
    status.textContent = message || (has ? `✓ ${s.resumeName || 'Résumé'} is ready, ${words(box.value).length} words.` : '');
  };
  const keep = () => { s.resume = box.value.trim(); ctx.profile.interview = { ...setupOf(ctx.profile), resume: s.resume, resumeName: s.resumeName }; return ctx.persistProfile(); };
  const load = async (file) => {
    if (!file) return;
    showResume(`Reading ${file.name}…`);
    try {
      box.value = await readResume(file);
      s.resumeName = file.name;
      showResume();
      await keep();
    } catch (e) {
      showResume(e.message, true);
      $('[data-resume-text]').open = true;
    }
  };
  picker.addEventListener('change', () => { load(picker.files[0]); picker.value = ''; });
  $('[data-remove]').addEventListener('click', () => { box.value = ''; s.resumeName = ''; showResume('Removed.'); keep(); });
  box.addEventListener('change', () => { box.value = tidyResume(box.value); showResume(); keep(); });
  const zone = $('[data-drop]');
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('over'); load(e.dataTransfer.files[0]); });
  showResume();

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    for (const k of ['role', 'company', 'jd', 'resume']) s[k] = form.elements[k].value.trim();
    startMock(ctx, s);
  });
}
