import { MODES, SKILLS } from '../scenarios.js';
import { DIMENSIONS, band, buildReport } from '../interview/analysis.js';
import { interviewsOf } from '../interview/session.js';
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
  const interviews = interviewsOf(ctx.sessions);
  const talks = ctx.sessions.filter((s) => s.feedback);
  const all = ctx.sessions.filter((s) => s.feedback || s.report);

  if (!all.length) {
    main.innerHTML = '<h1 tabindex="-1">Progress</h1><div class="card"><p>No sessions yet. Do one interview, and your scores, trends and history will appear here.</p><a class="btn primary" href="#/interview">Set up an interview</a></div>';
    main.querySelector('h1').focus();
    return;
  }

  const totalMin = Math.round(all.reduce((n, s) => n + (s.durationSeconds || 0), 0) / 60);
  const recent = interviews.slice(-5);
  const summary = recent.length ? buildReport(recent.flatMap((s) => s.items)) : null;
  const latest = interviews[interviews.length - 1];
  const point = (s, i, value) => ({ value, label: `${fmtDateTime(s.startedAt)} – ${s.scenarioTitle}`, short: `#${i + 1}` });

  // Each option: how to read a value from a session, and the scale of the chart.
  const metrics = {};
  if (interviews.length) {
    metrics['i:overall'] = { label: 'Interview score', from: interviews, get: (s) => s.report.overall, min: 0, max: 100 };
    for (const d of DIMENSIONS) metrics[`i:${d.id}`] = { label: d.label, from: interviews, get: (s) => s.report.scores[d.id], min: 0, max: 100 };
  }
  if (talks.length) {
    metrics['c:overall'] = { label: 'Overall score', from: talks, get: (s) => averageScore(s.feedback), min: 1, max: 5 };
    for (const k of SKILLS) metrics[`c:${k.id}`] = { label: k.label, from: talks, get: (s) => s.feedback.scores[k.id]?.score, min: 1, max: 5 };
    metrics['c:fillers100'] = { label: 'Fillers per 100 words (lower is smoother)', from: talks, get: (s) => s.metrics.fillersPer100Words ?? 0, min: 0, color: 'var(--accent)' };
  }
  let current = Object.keys(metrics)[0];
  const chart = () => {
    const m = metrics[current];
    const points = m.from.map((s, i) => point(s, i, m.get(s))).filter((p) => p.value != null);
    if (!points.length) return '<p class="muted">Not measured yet. Answer by voice to see this.</p>';
    return lineChart({ points, min: m.min, max: m.max ?? Math.max(5, Math.ceil(Math.max(...points.map((p) => p.value)))), label: m.label, ...(m.color ? { color: m.color } : {}) });
  };
  const options = (prefix) => Object.entries(metrics).filter(([k]) => k.startsWith(prefix)).map(([k, m]) => `<option value="${k}">${esc(m.label)}</option>`).join('');

  main.innerHTML = `
    <h1 tabindex="-1">Progress</h1>
    <dl class="mini wide">
      ${latest ? `<div><dt>Latest interview</dt><dd>${latest.report.overall}</dd></div>` : ''}
      <div><dt>Sessions</dt><dd>${all.length}</dd></div>
      <div><dt>Minutes practised</dt><dd>${totalMin}</dd></div>
      <div><dt>Day streak</dt><dd>${streakDays(all)}</dd></div>
    </dl>

    <section class="card" style="margin-top:20px" aria-labelledby="h-trend">
      <div class="row between">
        <h2 id="h-trend" style="margin:0">Trend</h2>
        <label class="row small">Show
          <select data-metric style="width:auto">
            ${interviews.length ? `<optgroup label="Interviews">${options('i:')}</optgroup>` : ''}
            ${talks.length ? `<optgroup label="Other conversations">${options('c:')}</optgroup>` : ''}
          </select></label>
      </div>
      <div data-chart style="margin-top:12px">${chart()}</div>
      ${all.length < 2 ? '<p class="small muted" style="margin:12px 0 0">Do a couple more sessions to see a trend.</p>' : ''}
    </section>

    ${summary ? `<section class="grid two" style="margin-top:20px">
      <div class="card"><h2>Your last ${recent.length === 1 ? 'interview' : `${recent.length} interviews`}</h2>
        <dl class="dims">${DIMENSIONS.map((d) => { const v = summary.scores[d.id]; return `<div><dt title="${esc(d.about)}">${d.label}</dt><dd><span class="bar"><i class="${v == null ? '' : band(v).tone}" style="width:${v ?? 0}%"></i></span><b>${v ?? '–'}</b></dd></div>`; }).join('')}</dl></div>
      <div class="card"><h2>What keeps coming up</h2>
        ${summary.priorities.length ? `<ol class="priorities">${summary.priorities.map((p) => `<li><strong>${esc(p.title)}</strong><span>${esc(p.how)}</span></li>`).join('')}</ol>` : '<p>Nothing right now. Try the challenging interviewer.</p>'}</div>
    </section>` : ''}

    <section style="margin-top:28px" aria-labelledby="h-hist">
      <h2 id="h-hist">History</h2>
      <ul class="history">
        ${[...all].reverse().map((s) => {
          const kind = s.kind === 'interview' ? (s.drill ? 'Single question' : 'Mock interview') : s.kind === 'coding' ? `Coding round, ${s.items.length} problem${s.items.length === 1 ? '' : 's'}` : MODES[s.modeId]?.title || '';
          return `<li><a href="#/${s.kind === 'interview' ? 'report' : s.kind === 'coding' ? 'code-report' : 'review'}/${s.id}">
          <span><strong>${esc(s.scenarioTitle)}</strong><br><span class="small muted">${esc(kind)} · ${fmtDate(s.startedAt)} · ${fmtClock(s.durationSeconds)}</span></span>
          ${s.kind === 'interview' || s.kind === 'coding' ? `<span class="score ${band(s.report.overall).tone}">${s.report.overall}</span>` : `<span class="pill">${averageScore(s.feedback)}/5</span>`}</a></li>`;
        }).join('')}
      </ul>
    </section>`;
  main.querySelector('h1').focus();
  main.querySelector('[data-metric]').addEventListener('change', (e) => {
    current = e.target.value;
    main.querySelector('[data-chart]').innerHTML = chart();
  });
}
