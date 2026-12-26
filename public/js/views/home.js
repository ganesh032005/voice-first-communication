import { MODES, recommend, getScenario } from '../scenarios.js';
import { TYPES, LENGTHS } from '../interview/bank.js';
import { interviewsOf } from '../interview/session.js';
import { band } from '../interview/analysis.js';
import { activeProvider } from '../interview/ai.js';
import { setupOf, roleOptions, startMock } from './interview-setup.js';
import { esc, fmtDate } from '../util.js';
import { streakDays } from './progress.js';

export function renderHome(main, ctx) {
  const setup = setupOf(ctx.profile);
  const interviews = interviewsOf(ctx.sessions);
  const last = interviews[interviews.length - 1];
  const totalMin = Math.round(ctx.sessions.reduce((n, s) => n + (s.durationSeconds || 0), 0) / 60);
  const provider = activeProvider(ctx.status, ctx.profile);
  const length = LENGTHS.find((l) => l.count === setup.count) || LENGTHS[1];
  const type = TYPES.find((t) => t.id === setup.type) || TYPES[0];
  const rec = recommend(ctx.profile, ctx.sessions.filter((s) => s.kind !== 'interview' && s.kind !== 'coding'));
  // With an OpenAI key the live-voice interview scenarios are useful too; otherwise the mock interview replaces them.
  const modes = Object.values(MODES).filter((m) => m.id !== 'interview' || ctx.status.realtime);
  const top = last?.report.priorities[0];
  const lastCode = ctx.sessions.filter((s) => s.kind === 'coding' && s.report).pop();

  main.innerHTML = `
    <section class="card home-hero" aria-labelledby="hero-title">
      <form data-quick>
        <h1 id="hero-title">${last ? 'Ready for another interview?' : 'Practise your interview out loud'}</h1>
        <p class="lead">Answer real questions by voice, get follow-ups like a real interviewer would ask, and see exactly what to improve.</p>
        <div class="row quick">
          <label class="field">Role you're preparing for
            <input type="text" name="role" list="roles" maxlength="80" autocomplete="off" placeholder="For example, Java developer" value="${esc(setup.role)}">
            <datalist id="roles">${roleOptions()}</datalist></label>
          <button class="btn primary large">Start interview</button>
        </div>
        <p class="small muted" style="margin:10px 0 0">${esc(type.label)}, ${length.count} ${provider?.strong ? 'topics' : 'questions'}, about ${Math.round(length.minutes * (provider?.strong ? 1.5 : 1))} minutes${setup.resume ? ', with questions about your résumé' : ''}. <a href="#/interview">${setup.resume ? 'Change setup' : 'Upload your résumé or change setup'}</a></p>
      </form>
    </section>

    ${last ? `<section class="card flat last" aria-label="Your last interview">
      <span class="score big ${band(last.report.overall).tone}">${last.report.overall}</span>
      <div><strong>${esc(last.scenarioTitle)}</strong><span class="small muted">${fmtDate(last.startedAt)}${top ? `. Work on next: ${esc(top.title.toLowerCase())}` : ''}</span></div>
      <a class="btn" href="#/report/${last.id}">Open report</a>
    </section>` : ''}

    <section class="card go-card code-card" style="margin-top:16px" aria-labelledby="h-code">
      <div><h2 id="h-code">Coding round</h2><p class="muted" style="margin:0">Like the coding part of an AI screening: explain your approach out loud, write code that runs against hidden tests, then state its complexity. JavaScript or Python.</p></div>
      <a class="btn" href="#/coding">${lastCode ? 'Start another' : 'Try a coding round'}</a>
      ${lastCode ? `<a class="small" href="#/code-report/${lastCode.id}">Last round: ${lastCode.report.overall}, ${esc(lastCode.report.verdict.label.toLowerCase())}</a>` : ''}
    </section>

    <div class="grid two" style="margin-top:16px">
      <article class="card go-card"><h2>Practise one question</h2><p class="muted">Pick from the question bank or bring your own. Try it again until it feels natural.</p><a class="btn" href="#/questions">Open question bank</a></article>
      <article class="card go-card"><h2>Your progress</h2>
        ${ctx.sessions.length ? `<dl class="mini"><div><dt>Sessions</dt><dd>${ctx.sessions.length}</dd></div><div><dt>Minutes</dt><dd>${totalMin}</dd></div><div><dt>Day streak</dt><dd>${streakDays(ctx.sessions)}</dd></div></dl>` : '<p class="muted">Your scores and trends appear here after your first session.</p>'}
        <a class="btn" href="#/progress">See progress</a></article>
    </div>

    <h2 class="section">Other conversations</h2>
    <div class="grid two">
      ${modes.map((m) => `
        <article class="card mode-card" aria-labelledby="mode-${m.id}">
          <h3 id="mode-${m.id}">${esc(m.id === 'interview' ? 'Interview with live AI voice' : m.title)}</h3>
          <p class="muted small">${esc(m.blurb)}</p>
          <div class="actions">
            <label class="field small">Scenario
              <select data-scn="${m.id}">${m.scenarios.map((s) => `<option value="${s.id}">${esc(s.title)}</option>`).join('')}</select>
            </label>
            <button class="btn" data-start-mode="${m.id}">Practise</button>
          </div>
        </article>`).join('')}
    </div>
    ${rec.kind === 'followup' ? `<section class="card tint row between" style="margin-top:16px"><div style="flex:1;min-width:240px"><strong>${esc(rec.scenario.title)}</strong><p class="small" style="margin:4px 0 0">${esc(rec.reason)} ${esc(rec.scenario.brief)}</p></div><button class="btn" data-start-rec>Start, ${rec.minutes} min</button></section>` : ''}

    <p class="small muted" style="margin-top:28px">${!ctx.status.ai ? 'Looking for an AI on this computer…' : `${provider
      ? `AI: ${esc(provider.label)}, ${esc(provider.model)}. ${provider.local ? 'It runs on this computer, so your answers aren\'t sent to an online AI.' : `${esc(provider.note)}${provider.backup ? ` When it reaches its limit, ${esc(provider.backup.label)} takes over.` : ''}`}`
      : 'The built-in coach is in use.'} <a href="#/settings">${provider ? 'Change' : 'Turn on a free AI'}</a>`}</p>`;

  main.querySelector('[data-quick]').addEventListener('submit', (e) => {
    e.preventDefault();
    startMock(ctx, { ...setup, role: e.target.elements.role.value.trim() });
  });
  main.querySelector('[data-start-rec]')?.addEventListener('click', () =>
    ctx.startPractice({ modeId: rec.modeId, scenario: rec.scenario, minutes: rec.minutes, sourceId: rec.sourceId }));
  main.querySelectorAll('[data-start-mode]').forEach((b) => b.addEventListener('click', () => {
    const modeId = b.dataset.startMode;
    const { scenario } = getScenario(modeId, main.querySelector(`[data-scn="${modeId}"]`).value);
    ctx.startPractice({ modeId, scenario, minutes: ctx.profile.minutes });
  }));
}
