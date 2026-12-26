// Interview report: overall score, priorities, and a review of every answer.
import { CATEGORIES } from '../interview/bank.js';
import { DIMENSIONS, band, buildReport, applyAiScore } from '../interview/analysis.js';
import { answerText, withoutWords } from '../interview/session.js';
import { activeProvider, ReviewQueue } from '../interview/ai.js';
import { FILLERS, FILLER_PHRASES } from '../metrics.js';
import { loadVoices, pickVoice } from '../voice-browser.js';
import { getSession, getAudio, saveSession, deleteSession } from '../store.js';
import { esc, fmtClock, fmtDateTime, confirmDialog, toast } from '../util.js';
import { startMock, setupOf } from './interview-setup.js';

const fillerRe = new RegExp(`\\b(${[...FILLERS, ...FILLER_PHRASES.filter((p) => p !== 'like')].map((f) => f.replace(/ /g, '\\s+')).join('|')})\\b`, 'gi');
const highlight = (text) => esc(text).replace(fillerRe, '<mark class="filler">$1</mark>');
const tone = (score) => band(score).tone;
const pill = (score) => `<span class="score ${tone(score)}">${score}</span>`;

export const ring = (score) => {
  const r = 52, c = 2 * Math.PI * r;
  return `<svg class="ring ${tone(score)}" viewBox="0 0 120 120" role="img" aria-label="Score ${score} out of 100">
    <circle cx="60" cy="60" r="${r}" class="track"/><circle cx="60" cy="60" r="${r}" class="value" stroke-dasharray="${((score / 100) * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 60 60)"/>
    <text x="60" y="60" text-anchor="middle" dominant-baseline="central">${score}</text></svg>`;
};

export async function renderInterviewReport(main, ctx, id, focusItem) {
  const s = ctx.lastInterview?.id === id ? ctx.lastInterview : await getSession(id);
  if (!s?.report) { main.innerHTML = '<div class="card"><h1>Interview not found</h1><p>It may have been deleted.</p><a class="btn" href="#/progress">See all sessions</a></div>'; return undefined; }
  const provider = activeProvider(ctx.status, ctx.profile);
  let queue = ctx.reviews?.sessionId === id ? ctx.reviews.queue : null;
  const rename = ctx.reviews?.sessionId === id ? ctx.reviews.rename : {};
  const offs = [];
  const save = async () => { await saveSession(ctx.profile.saveTranscripts ? s : withoutWords(s)); await ctx.reloadSessions(); };

  // An "entry" is one answer: the first try, or a later attempt at the same question.
  const entries = () => s.items.flatMap((it) => [{ key: it.id, item: it, entry: it }, ...(it.attempts || []).map((a) => ({ key: a.id, item: it, entry: a }))]);
  const keyOf = (jobId) => rename[jobId] || jobId;
  function accept(jobId, review) {
    const found = entries().find((x) => x.key === keyOf(jobId));
    if (!found || found.entry.ai) return null;
    found.entry.ai = review;
    found.entry.analysis = applyAiScore(found.entry.analysis, review.score);
    s.report = buildReport(s.items);
    return found;
  }
  if (queue) { let changed = false; for (const [jobId, review] of queue.results) changed = !!accept(jobId, review) || changed; if (changed) save(); }

  render();
  bindQueue();
  if (focusItem) { const el = main.querySelector(`[data-item="${CSS.escape(focusItem)}"]`); if (el) { el.open = true; el.scrollIntoView({ block: 'start' }); el.querySelector('summary').focus({ preventScroll: true }); } } else main.querySelector('h1').focus();
  loadAudio();

  function render() {
    main.innerHTML = `
      <header class="report-head">
        <div data-overview class="overview"></div>
      </header>
      <section class="grid two" data-advice></section>
      <section aria-labelledby="h-answers" class="answers">
        <div class="row between"><h2 id="h-answers">Your answers</h2><button type="button" class="linkish small no-print" data-expand>Open all</button></div>
        ${s.items.map((it, i) => `<details class="card answer" data-item="${it.id}" ${s.items.length === 1 ? 'open' : ''}></details>`).join('')}
      </section>
      <div data-audio></div>
      <div class="row between no-print" style="margin-top:28px">
        <div class="row">
          ${s.drill ? '<a class="btn primary" href="#/questions">Practise another question</a>' : '<button class="btn primary" data-again>New interview, same setup</button>'}
          <button class="btn" data-print>Save as PDF</button>
        </div>
        <button class="btn danger" data-delete>Delete</button>
      </div>`;
    renderOverview();
    s.items.forEach(renderItem);
    bind();
  }

  function renderOverview() {
    const r = s.report, b = band(r.overall);
    const answered = s.items.filter((x) => x.analysis && !x.analysis.skipped);
    const answeredAverage = Math.round(answered.reduce((t, x) => t + x.analysis.overall, 0) / (answered.length || 1));
    const facts = [
      r.facts.seconds ? `${fmtClock(r.facts.seconds)} speaking` : `${r.facts.words} words`,
      r.facts.wpm ? `${r.facts.wpm} words per minute` : '',
      `${r.facts.fillers} filler word${r.facts.fillers === 1 ? '' : 's'}`,
      r.skipped ? `${r.skipped} skipped` : '',
    ].filter(Boolean);
    main.querySelector('[data-overview]').innerHTML = `
      ${ring(r.overall)}
      <div class="overview-text">
        <p class="small muted" style="margin:0">${fmtDateTime(s.startedAt)}${s.drill ? ' · Single question' : ` · ${r.answered} of ${s.items.length} answered`}</p>
        <h1 tabindex="-1">${esc(b.label)}</h1>
        <p class="lead" style="margin:0 0 6px">${esc(s.drill ? s.items[0].question : s.scenarioTitle)}. ${esc(b.line)}</p>
        <p class="small muted" style="margin:0">${facts.join(' · ')}</p>
        ${r.skipped && r.answered ? `<p class="small muted" style="margin:4px 0 0">A skipped question counts as 0. ${r.answered === 1 ? 'The one you answered scored' : 'The ones you answered averaged'} ${answeredAverage}.</p>` : ''}
      </div>
      <dl class="dims">${DIMENSIONS.map((d) => { const v = r.scores[d.id]; return `<div title="${esc(d.about)}"><dt>${d.label}</dt><dd><span class="bar"><i class="${v == null ? '' : tone(v)}" style="width:${v ?? 0}%"></i></span><b>${v ?? '–'}</b></dd></div>`; }).join('')}</dl>`;
    main.querySelector('[data-advice]').innerHTML = `
      <section class="card" aria-labelledby="h-next"><h2 id="h-next">Work on next</h2>
        ${r.priorities.length ? `<ol class="priorities">${r.priorities.map((p) => `<li><strong>${esc(p.title)}</strong><span>${esc(p.how)}</span>${p.count > 1 ? `<span class="small muted">Came up in ${p.count} answers.</span>` : ''}</li>`).join('')}</ol>` : '<p>Nothing stood out. Try the challenging interviewer next.</p>'}
      </section>
      <section class="card" aria-labelledby="h-good"><h2 id="h-good">What worked</h2>
        <ul class="list-check">${(r.strengths.length ? r.strengths : ['You practised out loud. That is the habit that makes the difference.']).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
        <p class="small muted" style="margin:16px 0 0">Scores measure how you communicate. They can't check whether what you said is correct, and your accent is never scored.</p>
      </section>`;
  }

  function aiBlock(key, entry) {
    if (entry.ai) return `
      <div class="ai-note">
        <h4>Coach's notes <span class="small muted">written by AI, so check them</span></h4>
        ${entry.ai.strength ? `<p>${esc(entry.ai.strength)}</p>` : ''}
        ${entry.ai.improve ? `<p>${esc(entry.ai.improve)}</p>` : ''}
        ${entry.ai.stronger ? `<h4>A stronger version of your answer</h4><blockquote>${esc(entry.ai.stronger).replace(/\[[^\]]+\]/g, '<mark class="slot">$&</mark>')}</blockquote>
          <p class="small muted">Only keep what is true for you, and fill in anything in brackets.</p>
          <button type="button" class="btn small no-print" data-listen="${key}">Listen</button>` : ''}
      </div>`;
    if (entry.analysis.skipped || entry.analysis.words < 12) return '';
    const jobId = Object.keys(rename).find((k) => rename[k] === key) || key;
    if (queue?.isPending(jobId)) return '<p class="ai-wait small muted"><span class="spinner tiny" aria-hidden="true"></span> Your coach is writing notes on this answer…</p>';
    if (provider && entry.turns?.length) return `<button type="button" class="btn small no-print" data-notes="${key}">${queue?.failed.has(jobId) ? 'Try the coach\'s notes again' : 'Get coach\'s notes'}</button>`;
    return '';
  }

  function answerHTML(entry) {
    const a = entry.analysis;
    if (a.skipped) return '<p class="muted">You skipped this question.</p>';
    const line = (t) => `<p class="said">${highlight(t.text)}</p>`;
    const said = entry.turns?.length || entry.followUps?.length
      ? `${(entry.turns || []).map(line).join('')}${(entry.followUps || []).map((f) => `<p class="asked">${esc(f.question)}</p>${f.turns.map(line).join('') || '<p class="muted small">No answer.</p>'}`).join('')}`
      : '<p class="muted small">Your words weren\'t saved for this interview.</p>';
    const facts = [a.seconds ? fmtClock(a.seconds) : '', `${a.words} words`, a.wpm ? `${a.wpm} words per minute` : '', `${a.fillers} filler${a.fillers === 1 ? '' : 's'}`, `${a.numbers} number${a.numbers === 1 ? '' : 's'} used`, a.typed ? 'typed' : ''].filter(Boolean);
    return `${said}
      <ul class="parts" aria-label="Parts of a good answer">${[...a.covered.map((c) => [c.label, true]), ...a.missing.map((m) => [m.label, false])].map(([l, ok]) => `<li class="${ok ? 'ok' : 'no'}"><span aria-hidden="true">${ok ? '✓' : '–'}</span> ${esc(l)}<span class="sr-only">${ok ? ' included' : ' missing'}</span></li>`).join('')}</ul>
      <p class="small muted">${facts.join(' · ')}</p>
      ${a.fixes.length ? `<div class="improve"><h4>${esc(a.fixes[0].title)}</h4><p>${esc(a.fixes[0].how)}</p>${a.fixes[1] ? `<h4>${esc(a.fixes[1].title)}</h4><p>${esc(a.fixes[1].how)}</p>` : ''}</div>` : '<p>This answer had everything we look for.</p>'}`;
  }

  function renderItem(it, i) {
    const el = main.querySelector(`[data-item="${CSS.escape(it.id)}"]`);
    if (!el) return;
    const attempts = it.attempts || [];
    const latest = attempts[attempts.length - 1];
    const gain = latest ? latest.analysis.overall - it.analysis.overall : 0;
    el.innerHTML = `
      <summary><span class="qn">${s.items.length > 1 ? i + 1 : ''}</span>
        <span class="qt"><strong>${esc(it.question)}</strong><span class="small muted">${esc(CATEGORIES[it.category]?.label || '')}${it.tailored ? ' · written for your role' : ''}${it.id === s.report.bestId ? ' · your best answer' : ''}</span></span>
        ${latest ? `<span class="small">${it.analysis.overall} → </span>${pill(latest.analysis.overall)}` : it.analysis.skipped ? '<span class="score">–</span>' : pill(it.analysis.overall)}</summary>
      <div class="answer-body">
        ${latest ? `<p class="compare">${gain > 0 ? `Your latest try scored ${gain} point${gain === 1 ? '' : 's'} higher than your first.` : gain === 0 ? 'Your latest try scored the same as your first.' : 'Your first try is still your best. Compare the two below.'}</p>
          <h3>Try ${attempts.length + 1}</h3>${answerHTML(latest)}${aiBlock(latest.id, latest)}
          <details class="first"><summary>Your first try</summary>${answerHTML(it)}${aiBlock(it.id, it)}</details>`
        : `${answerHTML(it)}${aiBlock(it.id, it)}`}
        ${it.tip ? `<p class="small muted tip"><b>What interviewers look for:</b> ${esc(it.tip)}</p>` : ''}
        <button type="button" class="btn no-print" data-retry="${it.id}">Try this question again</button>
      </div>`;
  }

  function bindQueue() {
    if (!queue) return;
    offs.push(queue.on('done', async ({ id: jobId, review }) => {
      const found = accept(jobId, review);
      if (!found) return;
      await save();
      refresh(found.item);
    }));
    offs.push(queue.on('failed', ({ id: jobId }) => { const f = entries().find((x) => x.key === keyOf(jobId)); if (f) refresh(f.item); }));
  }
  function refresh(item) {
    if (!main.querySelector('[data-overview]')) return;
    renderOverview();
    s.items.forEach((it, i) => { if (it === item || it.id === s.report.bestId) renderItem(it, i); });
  }

  function bind() {
    main.querySelector('.answers').addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.retry) {
        const it = s.items.find((x) => x.id === b.dataset.retry);
        ctx.startInterview({ setup: { ...setupOf(ctx.profile), ...s.setup }, drill: true, retry: { sessionId: s.id, itemId: it.id }, questions: [{ id: it.questionId, category: it.category, text: it.question, tip: it.tip, tailored: it.tailored }] });
      } else if (b.dataset.notes) {
        const found = entries().find((x) => x.key === b.dataset.notes);
        if (!queue) { queue = new ReviewQueue({ provider, setup: { ...s.setup } }); ctx.reviews?.queue.stop(); ctx.reviews = { sessionId: s.id, queue, rename }; bindQueue(); }
        const jobId = Object.keys(rename).find((k) => rename[k] === found.key) || found.key;
        queue.add({ id: jobId, question: found.item.question, answer: answerText(found.entry), missing: found.entry.analysis.missing.map((m) => m.label) });
        refresh(found.item);
      } else if (b.dataset.listen) {
        if (!('speechSynthesis' in window)) return;
        if (speechSynthesis.speaking) { speechSynthesis.cancel(); return; }
        const u = new SpeechSynthesisUtterance(entries().find((x) => x.key === b.dataset.listen).entry.ai.stronger.replace(/[[\]]/g, ''));
        u.voice = pickVoice(await loadVoices(), ctx.profile.accent, ctx.profile.browserVoice) || null;
        u.rate = ctx.profile.speed;
        b.textContent = 'Stop';
        u.onend = u.onerror = () => { b.textContent = 'Listen'; };
        speechSynthesis.speak(u);
      } else if ('expand' in b.dataset) {
        const all = [...main.querySelectorAll('.answers > details')];
        const open = all.some((d) => !d.open);
        all.forEach((d) => { d.open = open; });
        b.textContent = open ? 'Close all' : 'Open all';
      }
    });
    main.querySelector('[data-again]')?.addEventListener('click', () => startMock(ctx, { ...setupOf(ctx.profile), ...s.setup }));
    main.querySelector('[data-print]').addEventListener('click', () => { main.querySelectorAll('.answers > details').forEach((d) => { d.open = true; }); window.print(); });
    main.querySelector('[data-delete]').addEventListener('click', async () => {
      if (!await confirmDialog({ title: 'Delete this interview?', body: 'Your answers, scores, feedback and any recording will be permanently removed from this device. This can\'t be undone.' })) return;
      if (ctx.reviews?.sessionId === id) { ctx.reviews.queue.stop(); ctx.reviews = null; }
      await deleteSession(id);
      if (ctx.lastInterview?.id === id) ctx.lastInterview = null;
      await ctx.reloadSessions();
      toast('Interview deleted.');
      location.hash = '#/progress';
    });
  }

  let audioUrl;
  async function loadAudio() {
    if (!s.hasAudio) return;
    const blob = await getAudio(id);
    const box = main.querySelector('[data-audio]');
    if (!blob || !box) return;
    audioUrl = URL.createObjectURL(blob);
    box.innerHTML = `<section class="card no-print" style="margin-top:20px"><h2>Recording</h2><audio controls src="${audioUrl}" style="width:100%"></audio><p class="small muted" style="margin:6px 0 0">Your microphone only. Stored on this device.</p></section>`;
  }

  return () => { offs.forEach((off) => off()); if (audioUrl) URL.revokeObjectURL(audioUrl); if ('speechSynthesis' in window) speechSynthesis.cancel(); };
}
