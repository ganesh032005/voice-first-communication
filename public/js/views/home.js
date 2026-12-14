import { MODES, recommend, getScenario, SKILLS } from '../scenarios.js';
import { esc } from '../util.js';
import { averageScore } from '../feedback.js';
import { streakDays } from './progress.js';

export function renderHome(main, ctx) {
  const rec = recommend(ctx.profile, ctx.sessions);
  const mode = MODES[rec.modeId];
  const last = ctx.sessions[ctx.sessions.length - 1];
  const totalMin = Math.round(ctx.sessions.reduce((n, s) => n + (s.durationSeconds || 0), 0) / 60);
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  main.innerHTML = `
    <section class="card home-hero" aria-labelledby="rec-title">
      <div>
        <p class="eyebrow">${greet} · Recommended for you</p>
        <h1 id="rec-title">${esc(rec.scenario.title)}</h1>
        <p>${esc(rec.scenario.brief)}</p>
        <div class="row small">
          <span class="pill">${mode.icon} ${esc(rec.kind === 'followup' ? 'Follow-up exercise' : mode.title)}</span>
          <span class="pill">⏱ ${rec.minutes} min</span>
          <span class="muted">${esc(rec.reason)}</span>
        </div>
      </div>
      <button class="start-orb" data-start-rec aria-label="Start recommended exercise: ${esc(rec.scenario.title)}">
        <span><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>Start talking</span>
      </button>
    </section>

    <h2 style="margin:32px 0 12px">Or choose a coaching mode</h2>
    <div class="grid three">
      ${Object.values(MODES).map((m) => `
        <article class="card mode-card" aria-labelledby="mode-${m.id}">
          <div class="icon" aria-hidden="true">${m.icon}</div>
          <h3 id="mode-${m.id}">${esc(m.title)}</h3>
          <p class="muted small">${esc(m.blurb)}</p>
          <div class="actions">
            <label class="field small">Scenario
              <select data-scn="${m.id}">${m.scenarios.map((s) => `<option value="${s.id}">${esc(s.title)}</option>`).join('')}</select>
            </label>
            <button class="btn primary" data-start-mode="${m.id}">Practise ${esc(m.title.toLowerCase())}</button>
          </div>
        </article>`).join('')}
    </div>

    <h2 style="margin:32px 0 12px">Your progress</h2>
    ${ctx.sessions.length ? `
      <div class="grid four">
        <div class="card flat stat"><span class="muted small">Sessions</span><b>${ctx.sessions.length}</b></div>
        <div class="card flat stat"><span class="muted small">Minutes practised</span><b>${totalMin}</b></div>
        <div class="card flat stat"><span class="muted small">Day streak</span><b>${streakDays(ctx.sessions)}</b></div>
        <div class="card flat stat"><span class="muted small">Latest overall</span><b>${averageScore(last.feedback) ?? '–'}<span class="muted small"> / 5</span></b></div>
      </div>
      ${last?.feedback ? `<div class="card flat" style="margin-top:12px">
        <div class="row between"><h3 style="margin:0">Last session: ${esc(last.scenarioTitle)}</h3><a href="#/review/${last.id}">Open review →</a></div>
        <p class="muted small" style="margin:6px 0 0">Focus next: ${esc(last.feedback.improvements[0]?.title || '–')}</p>
        <div class="row small" style="margin-top:8px">${SKILLS.map((s) => `<span class="pill">${s.label} ${last.feedback.scores[s.id].score}</span>`).join('')}</div>
      </div>` : ''}`
    : '<div class="card flat"><p class="muted" style="margin:0">Your scores and trends will appear here after your first session.</p></div>'}
    <p class="small muted" style="margin-top:24px">Voice engine: ${ctx.status.realtime
      ? '<span class="pill ok">OpenAI Realtime</span>'
      : '<span class="pill warn">Browser speech</span> Add an OpenAI key on the server for natural AI voices and AI feedback.'}</p>
  `;

  main.querySelector('[data-start-rec]').addEventListener('click', () =>
    ctx.startPractice({ modeId: rec.modeId, scenario: rec.scenario, minutes: rec.minutes, sourceId: rec.sourceId }));
  main.querySelectorAll('[data-start-mode]').forEach((b) => b.addEventListener('click', () => {
    const modeId = b.dataset.startMode;
    const { scenario } = getScenario(modeId, main.querySelector(`[data-scn="${modeId}"]`).value);
    ctx.startPractice({ modeId, scenario, minutes: ctx.profile.minutes });
  }));
}
