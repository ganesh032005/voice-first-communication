import { MODES, SKILLS, exerciseScenario } from '../scenarios.js';
import { esc, fmtClock, fmtDateTime, confirmDialog, toast } from '../util.js';
import { describeMetrics, FILLERS, FILLER_PHRASES } from '../metrics.js';
import { averageScore } from '../feedback.js';
import { getSession, getAudio, deleteSession } from '../store.js';

const fillerRe = new RegExp(`\\b(${[...FILLERS, ...FILLER_PHRASES.filter((p) => p !== 'like')].map((f) => f.replace(/ /g, '\\s+')).join('|')})\\b`, 'gi');
const highlight = (text) => esc(text).replace(fillerRe, '<mark class="filler">$1</mark>');
const dots = (n) => `<span class="dots" aria-hidden="true">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;

export async function renderReview(main, ctx, id) {
  const s = await getSession(id);
  if (!s) { main.innerHTML = '<div class="card"><h1>Session not found</h1><p>It may have been deleted.</p><a class="btn" href="#/progress">See all sessions</a></div>'; return; }
  const f = s.feedback;
  const mode = MODES[s.modeId] || MODES.everyday;
  const transcript = s.transcript || (ctx.lastTranscript?.id === id ? ctx.lastTranscript.transcript : null);
  const t0 = transcript?.[0]?.start || s.startedAt;
  const prev = ctx.sessions.filter((x) => x.startedAt < s.startedAt && x.feedback).pop();
  const avg = averageScore(f);
  const prevAvg = prev ? averageScore(prev.feedback) : null;

  main.innerHTML = `
    <header class="stack" style="margin-bottom:24px">
      <div class="row between">
        <div>
          <p class="eyebrow">${mode.icon} ${esc(mode.title)} · ${fmtDateTime(s.startedAt)} · ${fmtClock(s.durationSeconds)} min</p>
          <h1 tabindex="-1">${esc(s.scenarioTitle)}</h1>
        </div>
        <div class="row">
          <span class="pill ${f.source === 'ai' ? 'ok' : ''}" title="${f.source === 'ai' ? 'Feedback written by AI from your transcript and measurements' : 'Feedback calculated on this device from your measurements'}">${f.source === 'ai' ? 'AI coach feedback' : 'Built-in analysis'}</span>
          <span class="pill">Overall ${avg}/5${prevAvg != null ? ` (${avg - prevAvg >= 0 ? '+' : ''}${Math.round((avg - prevAvg) * 10) / 10} vs last)` : ''}</span>
        </div>
      </div>
      ${f.summary ? `<p style="font-size:1.08rem;margin:0">${esc(f.summary)}</p>` : ''}
    </header>

    <div class="grid two">
      <section class="card" aria-labelledby="h-strengths">
        <h2 id="h-strengths">What went well</h2>
        <ul class="list-check">${f.strengths.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      </section>
      <section class="card" aria-labelledby="h-improve">
        <h2 id="h-improve">${f.improvements.length > 1 ? 'Two things to try next' : 'One thing to try next'}</h2>
        <div class="stack">${f.improvements.map((i) => `<div class="improve"><h3>${esc(i.title)}</h3><p class="muted small" style="margin:0">${esc(i.why)}</p></div>`).join('')}</div>
      </section>
    </div>

    <section style="margin-top:28px" aria-labelledby="h-skills">
      <h2 id="h-skills">Skill by skill</h2>
      <p class="muted small">Scores (1–5) are a snapshot for this conversation. Accent and speaking style are never scored.</p>
      <div class="score-grid">
        ${SKILLS.map((k) => {
          const sc = f.scores[k.id];
          const prevSc = prev?.feedback?.scores?.[k.id]?.score;
          const delta = prevSc != null ? sc.score - prevSc : 0;
          return `<div class="skill">
            <div class="row between"><strong>${k.label}</strong><span>${dots(sc.score)} <span class="sr-only">${sc.score} out of 5</span>${delta ? `<span class="small ${delta > 0 ? '' : 'muted'}" style="margin-left:6px">${delta > 0 ? '▲' : '▼'}${Math.abs(delta)}</span>` : ''}</span></div>
            <p class="small muted" style="margin:6px 0 0">${esc(sc.observation)}</p>
          </div>`;
        }).join('')}
      </div>
    </section>

    <div class="grid two" style="margin-top:28px">
      <section class="card" aria-labelledby="h-obs">
        <h2 id="h-obs" class="panel-label"><span class="tag fact">Observations</span> What we measured</h2>
        <p class="muted small">Facts from your conversation, without judgement.</p>
        <dl class="facts">${describeMetrics(s.metrics).map((m) => `<dt>${esc(m.label)}</dt><dd>${esc(m.value)}${m.note ? `<span class="note">${esc(m.note)}</span>` : ''}</dd>`).join('')}</dl>
      </section>
      <section class="card" aria-labelledby="h-sugg">
        <h2 id="h-sugg" class="panel-label"><span class="tag advice">Suggestions</span> How to improve</h2>
        <div class="stack">
          ${f.improvements.map((i) => `<div><h3>${esc(i.title)}</h3><p style="margin:0">${esc(i.how)}</p></div>`).join('')}
          ${f.rewrites.length ? `<h3 style="margin-top:20px">Try saying it this way</h3>
            ${f.rewrites.map((r) => `<div class="rewrite"><div class="before">“${esc(r.original)}”</div><div class="after">“${esc(r.improved)}”</div><div class="small muted">${esc(r.reason)}</div></div>`).join('')}` : ''}
        </div>
      </section>
    </div>

    <section class="card tint" style="margin-top:28px" aria-labelledby="h-follow">
      <div class="row between">
        <div style="flex:1;min-width:260px">
          <p class="eyebrow">Follow-up exercise · ${f.followUp.minutes} min</p>
          <h2 id="h-follow">${esc(f.followUp.title)}</h2>
          <p style="margin:0">${esc(f.followUp.instructions)}</p>
        </div>
        <button class="btn primary large" data-follow>🎙 Practise now</button>
      </div>
    </section>

    <section style="margin-top:28px" aria-labelledby="h-transcript">
      <details ${transcript ? 'open' : ''} class="card">
        <summary><h2 id="h-transcript" style="display:inline">Transcript</h2> <span class="muted small">${transcript ? '<mark class="filler">Highlighted</mark> words are possible fillers.' : ''}</span></summary>
        <div data-audio style="margin:14px 0 0"></div>
        ${transcript
          ? `<div class="transcript" style="margin-top:16px">${transcript.map((t) => `
              <div class="line ${t.role}"><span class="t">${t.start ? fmtClock((t.start - t0) / 1000) : ''}</span>
              <div class="txt"><strong>${t.role === 'coach' ? 'Coach' : 'You'}${t.typed ? ' (typed)' : ''}:</strong> ${t.role === 'user' ? highlight(t.text) : esc(t.text)}</div></div>`).join('')}</div>
             ${!s.transcript ? '<p class="small muted" style="margin-top:12px">Transcript saving is off, so this transcript is shown now but not stored. It will be gone after you leave.</p>' : ''}`
          : '<p class="muted" style="margin-top:12px">Transcript saving was off for this session, so only scores and feedback were kept.</p>'}
      </details>
    </section>

    <div class="row between" style="margin-top:28px">
      <a class="btn" href="#/home">Back to practice</a>
      <button class="btn danger" data-delete>Delete this session</button>
    </div>`;

  main.querySelector('h1').focus();

  if (s.hasAudio) {
    const blob = await getAudio(id);
    if (blob) {
      const url = URL.createObjectURL(blob);
      main.querySelector('[data-audio]').innerHTML = `<p class="small muted" style="margin:0 0 6px">Recording (stored only on this device)</p><audio controls src="${url}" style="width:100%"></audio>`;
    }
  }

  main.querySelector('[data-follow]').addEventListener('click', () => {
    ctx.startPractice({ modeId: 'everyday', scenario: exerciseScenario(f.followUp), minutes: Math.min(ctx.profile.minutes, f.followUp.minutes), sourceId: s.id });
  });
  main.querySelector('[data-delete]').addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Delete this session?', body: 'Its transcript, feedback, scores and any recording will be permanently removed from this device. This can\'t be undone.' });
    if (!ok) return;
    await deleteSession(id);
    if (ctx.lastTranscript?.id === id) ctx.lastTranscript = null;
    await ctx.reloadSessions();
    toast('Session deleted.');
    location.hash = '#/progress';
  });
}
