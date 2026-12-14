import { MODES, SKILLS } from '../scenarios.js';
import { esc, fmtDate, fmtDateTime, fmtClock } from '../util.js';
import { averageScore } from '../feedback.js';
import { lineChart } from '../chart.js';

const dayKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

export function streakDays(sessions) {
  const days = new Set(sessions.map((s) => dayKey(s.startedAt)));
  let n = 0;
  const d = new Date();
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1); // streak still counts if you practised yesterday
  while (days.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export function renderProgress(main, ctx) {
  const sessions = ctx.sessions.filter((s) => s.feedback);
  let metric = 'overall';

  if (!sessions.length) {
    main.innerHTML = `<h1 tabindex="-1">Progress</h1><div class="card"><p>No sessions yet. Practise once and your scores, trends and history will appear here.</p><a class="btn primary" href="#/home">Start practising</a></div>`;
    main.querySelector('h1').focus();
    return;
  }

  const totalMin = Math.round(sessions.reduce((n, s) => n + (s.durationSeconds || 0), 0) / 60);
  const recent = sessions.slice(-3), early = sessions.slice(0, 3);
  const avgOf = (arr, fn) => { const v = arr.map(fn).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const fillersNow = avgOf(recent, (s) => s.metrics.fillersPer100Words);
  const fillersThen = avgOf(early, (s) => s.metrics.fillersPer100Words);
  const skillAvg = (id, arr) => avgOf(arr, (s) => s.feedback.scores[id]?.score);
  const ranked = SKILLS.map((k) => ({ ...k, now: skillAvg(k.id, recent), change: sessions.length > 1 ? skillAvg(k.id, recent) - skillAvg(k.id, early) : 0 }));
  const most = [...ranked].sort((a, b) => b.change - a.change)[0];
  const focus = [...ranked].sort((a, b) => a.now - b.now)[0];

  const points = () => sessions.map((s, i) => ({
    value: metric === 'overall' ? averageScore(s.feedback) : metric === 'fillers100' ? s.metrics.fillersPer100Words ?? 0 : s.feedback.scores[metric].score,
    label: `${fmtDateTime(s.startedAt)} – ${s.scenarioTitle}`,
    short: `#${i + 1}`,
  }));
  const chartFor = () => metric === 'fillers100'
    ? lineChart({ points: points(), min: 0, max: Math.max(5, Math.ceil(Math.max(...points().map((p) => p.value)))), label: 'Fillers per 100 words (lower is smoother)', color: 'var(--accent)' })
    : lineChart({ points: points(), label: metric === 'overall' ? 'Overall score' : SKILLS.find((k) => k.id === metric).label });

  main.innerHTML = `
    <h1 tabindex="-1">Progress</h1>
    <div class="grid four">
      <div class="card flat stat"><span class="muted small">Sessions</span><b>${sessions.length}</b></div>
      <div class="card flat stat"><span class="muted small">Minutes practised</span><b>${totalMin}</b></div>
      <div class="card flat stat"><span class="muted small">Day streak</span><b>${streakDays(sessions)}</b></div>
      <div class="card flat stat"><span class="muted small">Fillers per 100 words (recent)</span><b>${fillersNow == null ? '–' : fillersNow.toFixed(1)}</b>
        ${fillersThen != null && sessions.length > 3 ? `<span class="small muted">was ${fillersThen.toFixed(1)} at the start</span>` : ''}</div>
    </div>

    <section class="card" style="margin-top:20px" aria-labelledby="h-trend">
      <div class="row between">
        <h2 id="h-trend" style="margin:0">Trend</h2>
        <label class="row small">Show
          <select data-metric style="width:auto">
            <option value="overall">Overall score</option>
            ${SKILLS.map((k) => `<option value="${k.id}">${k.label}</option>`).join('')}
            <option value="fillers100">Fillers per 100 words</option>
          </select></label>
      </div>
      <div data-chart style="margin-top:12px">${chartFor()}</div>
      ${sessions.length > 1 ? `<p class="small" style="margin:12px 0 0">
        ${most.change > 0.2 ? `Most improved: <b>${most.label}</b> (+${most.change.toFixed(1)}). ` : ''}
        Current focus area: <b>${focus.label}</b>.</p>` : '<p class="small muted" style="margin:12px 0 0">Do a couple more sessions to see a trend.</p>'}
    </section>

    <section style="margin-top:28px" aria-labelledby="h-hist">
      <h2 id="h-hist">History</h2>
      <ul class="history">
        ${[...sessions].reverse().map((s) => `<li><a href="#/review/${s.id}">
          <span><strong>${esc(s.scenarioTitle)}</strong><br><span class="small muted">${MODES[s.modeId]?.icon || ''} ${esc(MODES[s.modeId]?.title || '')} · ${fmtDate(s.startedAt)} · ${fmtClock(s.durationSeconds)}</span></span>
          <span class="pill">${averageScore(s.feedback)}/5</span></a></li>`).join('')}
      </ul>
    </section>`;
  main.querySelector('h1').focus();
  main.querySelector('[data-metric]').addEventListener('change', (e) => {
    metric = e.target.value;
    main.querySelector('[data-chart]').innerHTML = chartFor();
  });
}
