// Report for a coding round: a screening-style verdict, the three scores, and a look back at every problem.
import { problemById, LANGUAGES, LEVELS, testsOf, callText } from '../coding/problems.js';
import { CODING_DIMENSIONS, scoreItem, buildCodingReport, codingWithoutWords, bigO, showValue } from '../coding/grade.js';
import { band } from '../interview/analysis.js';
import { activeProvider } from '../interview/ai.js';
import { getSession, saveSession, deleteSession } from '../store.js';
import { esc, fmtClock, fmtDateTime, confirmDialog, toast } from '../util.js';
import { ring } from './interview-report.js';

const tone = (score) => band(score).tone;
const pill = (score) => `<span class="score ${tone(score)}">${score}</span>`;

export async function renderCodingReport(main, ctx, id) {
  const s = ctx.lastCoding?.id === id ? ctx.lastCoding : await getSession(id);
  if (!s?.report || s.kind !== 'coding') { main.innerHTML = '<div class="card"><h1>Coding round not found</h1><p>It may have been deleted.</p><a class="btn" href="#/progress">See all sessions</a></div>'; return undefined; }
  const provider = activeProvider(ctx.status, ctx.profile);
  const lang = LANGUAGES[s.language]?.label || s.language;
  const reviews = new AbortController();
  const save = async () => { await saveSession(ctx.profile.saveTranscripts ? s : codingWithoutWords(s)); await ctx.reloadSessions(); };

  render();
  main.querySelector('h1').focus();
  return () => reviews.abort();

  function render() {
    const r = s.report, v = r.verdict;
    main.innerHTML = `
      <header class="report-head"><div class="overview">
        ${ring(r.overall)}
        <div class="overview-text">
          <p class="small muted" style="margin:0">${fmtDateTime(s.startedAt)} · ${esc(lang)} · ${esc(LEVELS[s.level]?.label || '')} · ${fmtClock(s.durationSeconds)}</p>
          <h1 tabindex="-1">${esc(v.label)}</h1>
          <p class="lead" style="margin:0 0 6px">${esc(s.scenarioTitle)}. ${esc(v.line)}</p>
          <p class="small muted" style="margin:0">${s.items.map((it) => `${esc(it.title)}: ${it.score.passed} of ${it.score.total} tests`).join(' · ')}</p>
        </div>
        <dl class="dims">${CODING_DIMENSIONS.map((d) => `<div title="${esc(d.about)}"><dt>${d.label}</dt><dd><span class="bar"><i class="${tone(r.scores[d.id])}" style="width:${r.scores[d.id]}%"></i></span><b>${r.scores[d.id]}</b></dd></div>`).join('')}</dl>
      </div></header>
      <section class="grid two">
        <section class="card" aria-labelledby="h-next"><h2 id="h-next">Work on next</h2>
          ${r.priorities.length ? `<ol class="priorities">${r.priorities.map((p) => `<li><strong>${esc(p.title)}</strong><span>${esc(p.how)}</span></li>`).join('')}</ol>` : '<p>Nothing stood out. Try a harder level next.</p>'}
        </section>
        <section class="card" aria-labelledby="h-good"><h2 id="h-good">What worked</h2>
          <ul class="list-check">${(r.strengths.length ? r.strengths : ['You worked through a coding problem out loud. That is exactly what screening rounds test.']).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
          <p class="small muted" style="margin:16px 0 0">A practice estimate: real screens weigh things differently by company. Correctness counts most (60%), then your explanation (25%) and complexity (15%).</p>
        </section>
      </section>
      <section class="answers" aria-labelledby="h-problems">
        <div class="row between"><h2 id="h-problems">Your problems</h2></div>
        ${s.items.map((it, i) => `<details class="card answer" data-item="${i}" ${s.items.length === 1 ? 'open' : ''}>${itemHTML(it, i)}</details>`).join('')}
      </section>
      <div class="row between no-print" style="margin-top:28px">
        <div class="row"><a class="btn primary" href="#/coding">Another coding round</a><button class="btn" data-print>Save as PDF</button></div>
        <button class="btn danger" data-delete>Delete</button>
      </div>`;
    bind();
  }

  function itemHTML(it, i) {
    const p = problemById(it.problemId);
    const sc = it.score;
    const tests = p ? testsOf(p, true) : [];
    const rows = it.results.map((r, j) => {
      const hidden = j >= it.exampleCount;
      const t = tests[j];
      return `<li class="${r.pass ? 'pass' : 'fail'}"><span class="mark" aria-hidden="true">${r.pass ? '✓' : '✗'}</span><div><strong>${hidden ? `Hidden test ${j - it.exampleCount + 1}` : `Example ${j + 1}`}</strong> <span class="sr-only">${r.pass ? 'passed' : 'failed'}</span>
        ${t ? `<div class="small"><code>${esc(callText(p, s.language, t.args))}</code> → <code>${esc(showValue(t.expected, s.language))}</code>${r.pass || r.error ? '' : `, yours gave <code>${esc(showValue(r.got, s.language))}</code>`}</div>` : ''}
        ${r.error ? `<div class="small bad">${esc(r.error.split('\n').filter(Boolean).pop())}</div>` : ''}</div></li>`;
    }).join('');
    const said = [it.explanation, it.thinkAloud].filter(Boolean).join(' ');
    const expected = p ? `${bigO(p.complexity.time[0])} time, ${bigO(p.complexity.space[0])} space` : '';
    const right = (kind) => p && sc.said[kind] && p.complexity[kind].includes(sc.said[kind]);
    return `
      <summary><span class="qn">${i + 1}</span><span class="qt"><strong>${esc(it.title)}</strong><span class="small muted">${esc(LEVELS[it.level]?.label || '')} · ${sc.passed} of ${sc.total} tests · ${fmtClock(it.seconds)} of ${fmtClock(it.limitSeconds)}${it.hintUsed ? ' · hint used' : ''}</span></span>${pill(sc.overall)}</summary>
      <div class="answer-body stack">
        <dl class="dims compact">${CODING_DIMENSIONS.map((d) => `<div><dt>${d.label}</dt><dd><span class="bar"><i class="${tone(sc[d.id])}" style="width:${sc[d.id]}%"></i></span><b>${sc[d.id]}</b></dd></div>`).join('')}</dl>
        <div><h4>Tests</h4>${rows ? `<ul class="tests">${rows}</ul>` : '<p class="small muted">The code was never submitted.</p>'}</div>
        <div><h4>Your code</h4><pre class="code-view"><code>${esc(it.code)}</code></pre></div>
        <div><h4>Your explanation</h4>
          ${said ? `<p class="said">${esc(said)}</p>` : `<p class="small muted">${ctx.profile.saveTranscripts || s === ctx.lastCoding ? 'Nothing was said or typed for this problem.' : 'Not kept: your settings say not to store what you say.'}</p>`}
          ${sc.hit.length ? `<p class="small" style="margin:6px 0 0"><strong>You covered:</strong> ${sc.hit.map(esc).join(', ')}.</p>` : ''}
          ${sc.miss.length ? `<p class="small" style="margin:4px 0 0"><strong>Worth mentioning:</strong> ${sc.miss.map(esc).join(', ')}.</p>` : ''}</div>
        <div><h4>Complexity</h4>
          <p class="small" style="margin:0">You said: <strong>${sc.said.time ? `${bigO(sc.said.time)} time ${right('time') ? '✓' : '✗'}` : 'no time complexity'}</strong>, <strong>${sc.said.space ? `${bigO(sc.said.space)} space ${right('space') ? '✓' : '✗'}` : 'no space complexity'}</strong>. The best solution is ${esc(expected)}.</p>
          ${it.complexityAnswer ? `<p class="small muted" style="margin:4px 0 0">"${esc(it.complexityAnswer)}"</p>` : ''}</div>
        <div data-ai="${i}">${aiHTML(it)}</div>
        ${p ? `<details class="hint"><summary class="small">One way to solve it</summary><p class="small">${esc(p.hint)}</p></details>` : ''}
      </div>`;
  }

  function aiHTML(it) {
    if (it.ai) return `<div class="ai-note"><h4>Code review <span class="small muted">written by AI, so check it</span></h4>
      ${it.ai.strength ? `<p>${esc(it.ai.strength)}</p>` : ''}${it.ai.improve ? `<p>${esc(it.ai.improve)}</p>` : ''}
      ${it.ai.complexity ? `<p class="small"><strong>Complexity of your code:</strong> ${esc(it.ai.complexity)}</p>` : ''}</div>`;
    if (!provider) return '<p class="small muted no-print">Turn on a free AI in <a href="#/settings">Settings</a> to get a code review.</p>';
    return `<div class="no-print"><button class="btn small" data-review>Get an AI code review</button>
      <p class="small muted" style="margin:6px 0 0">${provider.local ? 'The AI runs on this computer.' : `Your code and what you said for this problem are sent to ${esc(provider.label)}.`}</p></div>`;
  }

  function bind() {
    main.querySelectorAll('[data-review]').forEach((b) => b.addEventListener('click', () => review(Number(b.closest('[data-ai]').dataset.ai), b)));
    main.querySelector('[data-print]').addEventListener('click', () => { main.querySelectorAll('.answers > details').forEach((d) => { d.open = true; }); window.print(); });
    main.querySelector('[data-delete]').addEventListener('click', async () => {
      if (!await confirmDialog({ title: 'Delete this coding round?', body: 'Your code, results and scores will be permanently removed from this device. This can\'t be undone.' })) return;
      await deleteSession(id);
      if (ctx.lastCoding?.id === id) ctx.lastCoding = null;
      await ctx.reloadSessions();
      toast('Coding round deleted.');
      location.hash = '#/progress';
    });
  }

  async function review(i, button) {
    const it = s.items[i], p = problemById(it.problemId);
    if (!p) return;
    button.disabled = true;
    button.textContent = 'Reviewing…';
    const failing = it.results.map((r, j) => ({ r, j })).filter(({ r, j }) => !r.pass && j < it.exampleCount).slice(0, 2)
      .map(({ r, j }) => `${callText(p, s.language, p.examples[j][0])} should give ${showValue(p.examples[j][1], s.language)}; ${r.error ? `it raised ${r.error.split('\n').filter(Boolean).pop()}` : `it gave ${showValue(r.got, s.language)}`}`);
    let ok = false, message = 'The review could not be written. Try again in a moment.';
    try {
      const res = await fetch('/api/coding/review', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: reviews.signal,
        body: JSON.stringify({ provider: provider.id, title: p.title, statement: p.statement, language: LANGUAGES[s.language].label, code: it.code, passed: it.score.passed, total: it.score.total, failing, explanation: [it.explanation, it.thinkAloud].filter(Boolean).join(' '), complexity: it.complexityAnswer }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        it.ai = { strength: data.strength, improve: data.improve, complexity: data.complexity, score: data.score, provider: data.provider, model: data.model };
        it.score = scoreItem(p, it);
        s.report = buildCodingReport(s.items);
        await save();
        ok = true;
      } else if (res.status === 429) message = `${provider.label} has reached its usage limit for now. Try again in a minute.`;
    } catch { if (reviews.signal.aborted) return; }
    if (ok) { const open = [...main.querySelectorAll('.answers > details')].map((d) => d.open); render(); main.querySelectorAll('.answers > details').forEach((d, j) => { d.open = open[j]; }); main.querySelector(`[data-ai="${i}"]`)?.scrollIntoView({ block: 'nearest' }); toast('Code review added.'); }
    else { button.disabled = false; button.textContent = 'Try the review again'; toast(message); }
  }
}
