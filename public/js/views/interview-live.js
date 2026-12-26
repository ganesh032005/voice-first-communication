// The live interview: a short lobby, then the conversation, then saving the result.
import { CATEGORIES, LENGTHS, mergeTailored } from '../interview/bank.js';
import { InterviewFlow, INTERVIEWER, classify, allTurns } from '../interview/flow.js';
import { analyzeAnswer, buildReport } from '../interview/analysis.js';
import { activeProvider, createAsker, streamQuestions, warmUp, ReviewQueue } from '../interview/ai.js';
import { withoutWords } from '../interview/session.js';
import { BrowserEngine, browserSpeechSupport, PATIENCE_MS } from '../voice-browser.js';
import { micCheckHTML, bindMicCheck } from './mic-check.js';
import { SessionRecorder } from '../recorder.js';
import { words } from '../metrics.js';
import { saveSession, saveAudio, getSession } from '../store.js';
import { esc, fmtClock, uid, toast, confirmDialog } from '../util.js';
import { ICONS } from '../icons.js';
import { speechLangOf } from '../scenarios.js';

const STATE_TEXT = {
  connecting: ['Connecting…', 'Setting up your microphone.'],
  thinking: ['Thinking…', `${INTERVIEWER} is considering your answer.`],
  listening: ['Your turn', 'Take a breath, then start when you\'re ready.'],
  'user-speaking': ['Listening', 'Pauses are fine. Press Done, or Space, when you finish.'],
  'coach-speaking': [`${INTERVIEWER} is speaking`, 'Tap the circle to skip ahead.'],
  muted: ['Microphone muted', 'Press Unmute, or M, to go on.'],
  paused: ['Paused', 'Press Resume when you\'re ready.'],
  ended: ['Interview finished', ''],
};

const FILLERS = ['Okay.', 'I see.', 'Right.', 'Mm, okay.', 'Got it.'];

export function renderInterviewLive(main, ctx) {
  const plan = ctx.pendingInterview;
  if (!plan) { location.replace('#/interview'); return undefined; }
  const { setup, drill, retry } = plan;
  const profile = ctx.profile;
  const provider = activeProvider(ctx.status, profile);
  const tailored = [];
  const tailor = new AbortController();
  const teardownFns = [() => tailor.abort()];
  const turns = [];
  const capEls = new Map();
  const queued = new Set();
  let questions = plan.questions;
  let engine, flow, queue, recorder, timerId, rafId, startedAt, activeMs = 0, fillerNo = 0, notesWait = false, paused = false, ended = false, handedOver = false;

  if (drill) start(); else lobby();

  // ---------- Lobby ----------
  function lobby() {
    const count = questions.length;
    const minutes = LENGTHS.find((l) => l.count === count)?.minutes || count * 2;
    const support = browserSpeechSupport();
    const personal = setup.jd || setup.resume;
    // A capable AI asks from the answers, so it needs no questions written beforehand.
    const want = !provider || provider.strong ? 0 : personal || !provider.local ? Math.min(4, count - 1) : Math.max(1, Math.ceil(count / 2) - 1);
    main.innerHTML = `
      <section class="narrow lobby">
        <h1 tabindex="-1">${esc(setup.role || 'Mock')} interview</h1>
        <p class="lead">${provider?.strong ? `${count} topics with follow-up questions, about ${Math.round(minutes * 1.5)} minutes.` : `${count} questions, about ${minutes} minutes.`} Answer out loud, as you would in the real thing.</p>
        ${support.recognition ? '' : '<p class="notice wide">This browser can\'t turn speech into text. Open this page in Chrome or Edge to answer by voice. You can still type your answers here.</p>'}
        ${navigator.onLine === false && support.recognition && !profile.localSpeech ? '<p class="notice wide">You seem to be offline. Speech recognition needs an internet connection.</p>' : ''}
        <div class="card stack">
          <ul class="plain">
            <li>You can pause to think. ${INTERVIEWER} waits, and you can press <b>Done</b> to move on sooner.</li>
            <li>You can say "repeat the question", "give me a moment" or "skip".</li>
            <li>Good answers to big questions usually last one to two minutes.</li>
          </ul>
          <div>${micCheckHTML}</div>
          <p class="small muted" data-tailor aria-live="polite" style="margin:0">${want ? 'Writing questions for your role…' : provider?.strong ? `The questions follow from your answers${setup.resume ? ' and your résumé' : ''}. ${esc(provider.label)} reads what you say, as text, to ask them.${provider.backup ? ` If it reaches its limit, ${esc(provider.backup.label)} takes over.` : ''}` : 'Questions come from the built-in bank for your role.'}</p>
        </div>
        <div class="row between">
          <a class="btn ghost" href="#/interview">Change setup</a>
          <button class="btn primary large" data-go>${ICONS.mic}<span>Start interview</span></button>
        </div>
      </section>`;
    main.querySelector('h1').focus();
    main.querySelector('[data-go]').addEventListener('click', () => { tailor.abort(); stopMic(); questions = mergeTailored(questions, tailored); start(); });

    const stopMic = bindMicCheck(main, profile, ctx.persistProfile);
    teardownFns.push(stopMic);

    if (want) {
      const line = main.querySelector('[data-tailor]');
      streamQuestions({ provider, setup, count: want, signal: tailor.signal, onQuestion(q) {
        tailored.push(q);
        if (line.isConnected) line.textContent = `Writing questions for your role… ${tailored.length} of ${want} ready. You can start any time.`;
      } }).then(() => {
        if (line.isConnected && !tailor.signal.aborted) line.textContent = tailored.length
          ? `${tailored.length} question${tailored.length === 1 ? ' was' : 's were'} written for your ${personal ? 'job' : 'role'} by ${provider.local ? 'the AI on this computer' : provider.label}.`
          : 'Questions come from the built-in bank for your role.';
      });
    }
  }

  // ---------- Live ----------
  async function start() {
    document.body.classList.add('focus-mode');
    main.innerHTML = `
      <section class="practice live" aria-label="Live interview">
        <div class="practice-head">
          <div class="qprogress" data-progress></div>
          <div class="row">
            <span class="small muted" data-goal></span>
            <div class="timer" data-timer role="timer" aria-label="Time spent on this answer">0:00</div>
          </div>
        </div>
        <div class="stage" data-stage data-state="connecting">
          <div class="qcard" aria-live="polite"><p class="qtext" data-question></p></div>
          <div class="orb-wrap">
            <div class="orb-ring" aria-hidden="true"></div><div class="orb-ring r2" aria-hidden="true"></div>
            <button class="orb" data-orb aria-label="Skip ahead while ${INTERVIEWER} is speaking"></button>
          </div>
          <div class="state-label" data-state-label aria-live="polite">Connecting…</div>
          <p class="state-hint" data-state-hint></p>
          <div class="silence" aria-hidden="true"><i data-silence></i></div>
          <div class="notice" data-notice role="status" hidden></div>
          <div class="captions ${profile.showCaptions ? '' : 'hidden-caps'}" data-captions role="log" aria-label="Live captions"></div>
          <form class="typebox" data-typebox hidden>
            <label class="sr-only" for="typed">Type your answer</label>
            <textarea id="typed" rows="2" placeholder="Type your answer. Press Enter to send."></textarea>
            <button class="btn primary">Send</button>
          </form>
        </div>
        <div class="controls" role="toolbar" aria-label="Interview controls">
          <button class="ctrl done" data-done title="Space">${ICONS.check}<span>Done</span></button>
          <button class="ctrl" data-repeat title="R">${ICONS.repeat}<span>Repeat</span></button>
          <button class="ctrl" data-skip title="S">${ICONS.skip}<span>Skip</span></button>
          <button class="ctrl" data-mute aria-pressed="false" title="M">${ICONS.mic}<span>Mute</span></button>
          <button class="ctrl" data-pause aria-pressed="false" title="P">${ICONS.pause}<span>Pause</span></button>
          <button class="ctrl" data-type aria-pressed="false" title="T">${ICONS.kb}<span>Type</span></button>
          <button class="ctrl end" data-end>${ICONS.end}<span>End</span></button>
        </div>
      </section>`;

    warmUp(provider);
    const asker = createAsker({ provider, setup, style: profile.difficulty, onTrouble: (limited) => showNotice(limited
      ? `${provider.label} has reached its usage limit for now. The interview goes on with built-in questions until it answers again.`
      : `${provider.label} isn't giving usable answers, so some questions come from the built-in list.`),
      onSwitch: () => showNotice(`${provider.label} has reached its limit for now, so ${provider.backup?.label || 'the backup AI'} takes over. Your answers are sent there meanwhile.`) });
    // An AI on this computer needs the whole processor, and then words of a spoken answer get lost. So its notes wait until
    // the interview is over, unless the answers are typed.
    // Online services limit requests per minute, and those are needed for the conversation.
    notesWait = !!provider && (!provider.local || browserSpeechSupport().recognition);
    queue = provider ? new ReviewQueue({ provider, setup, held: notesWait }) : null;
    flow = new InterviewFlow({
      setup, questions, drill: !!drill, difficulty: profile.difficulty, name: profile.name || '', hasAI: !!provider, strong: !!provider?.strong,
      // The interviewer goes first: background coaching notes step aside while it needs the AI.
      ask: async (kind, payload) => { queue?.hold(); try { return await asker(kind, payload); } finally { if (!notesWait) queue?.resume(); } },
    });

    let first = true;
    engine = new BrowserEngine({
      halfDuplex: true,
      filler: provider ? () => FILLERS[fillerNo++ % FILLERS.length] : null,
      isCommand: (t) => (flow.phase === 'question' ? !!classify(t) : words(t).length <= 5),
      getReply: async () => {
        if (first) { first = false; return { text: flow.opener(), commit: showQuestion }; }
        const line = await flow.reply();
        return { text: line.text, commit() { line.commit(); showQuestion(); reviewFinished(); } };
      },
    });
    engine.on('state', setState);
    engine.on('caption', renderCaption);
    engine.on('notice', showNotice);
    engine.on('recognition-lost', () => { setTypeMode(true); if (provider?.local) startNotes(); });
    engine.on('silence', showSilence);
    engine.on('spoken', () => { if (flow.phase === 'done') end(); });
    engine.on('turn', (t) => { turns.push(t); if (t.role === 'user') flow.recordTurn(t); });

    bindControls();
    showQuestion();
    if (!browserSpeechSupport().recognition) setTypeMode(true);
    const leaving = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', leaving);
    teardownFns.push(() => window.removeEventListener('beforeunload', leaving));
    startedAt = Date.now();
    await engine.start({ speed: profile.speed, accent: profile.accent, lang: speechLangOf(profile), local: profile.localSpeech, browserVoice: profile.browserVoice, silenceMs: PATIENCE_MS[profile.patience] || PATIENCE_MS.normal });
    if (ended) return;
    if (engine.noMic) { setTypeMode(true); if (provider?.local) startNotes(); }
    if (profile.recordAudio) { recorder = new SessionRecorder(); if (!recorder.start(engine.getStreams().mic)) recorder = null; }
    let last = Date.now();
    timerId = setInterval(() => { const now = Date.now(); if (!paused) activeMs += now - last; last = now; tick(); }, 250);
    animate();
    window.clearspeak = { say: (t) => engine.sendText(t), end: () => end(), engine, flow };
  }

  function showQuestion() {
    const box = main.querySelector('[data-question]');
    if (!box) return;
    const item = flow.current;
    const progress = main.querySelector('[data-progress]');
    const total = flow.items.length;
    if (item) {
      const followUp = item.followUps.length > 0;
      const [lo, hi] = CATEGORIES[item.category].goal;
      box.textContent = followUp ? item.followUps[item.followUps.length - 1].question : item.question;
      progress.innerHTML = `<strong>${drill ? 'Practice question' : `Question ${flow.index + 1} of ${total}`}</strong>
        <span class="small muted">${esc(CATEGORIES[item.category].label)}${followUp ? ' · Follow-up' : ''}</span>
        ${drill ? '' : `<span class="qdots" aria-hidden="true">${flow.items.map((_, i) => `<i class="${i < flow.index ? 'past' : i === flow.index ? 'now' : ''}"></i>`).join('')}</span>`}`;
      main.querySelector('[data-goal]').textContent = `Aim for ${fmtClock(lo)}–${fmtClock(hi)}`;
    } else {
      box.textContent = flow.phase === 'closing' ? 'Do you have any questions for me?' : 'That\'s the end of the interview.';
      progress.innerHTML = '<strong>Your turn to ask</strong><span class="small muted">Ask something, or say "No, thank you"</span>';
      main.querySelector('[data-goal]').textContent = '';
    }
    main.querySelector('[data-skip]').disabled = !item;
    tick();
  }

  function startNotes() { notesWait = false; queue?.resume(); }
  // Queues finished answers for coaching notes.
  function reviewFinished() {
    if (!queue) return;
    const finished = flow.phase === 'question' ? flow.index : flow.items.length;
    flow.items.slice(0, finished).forEach(requestReview);
  }
  function requestReview(item) {
    if (!queue || queued.has(item.id)) return;
    const job = reviewJob(item);
    if (!job) return;
    queued.add(item.id);
    queue.add(job);
  }
  function reviewJob(item) {
    const a = analyzeAnswer(item, allTurns(item));
    if (a.words < 12) return null;
    return { id: item.id, question: item.question, answer: allTurns(item).map((t) => t.text).join(' '), missing: a.missing.map((m) => m.label) };
  }

  function setState(s) {
    if (paused && s !== 'ended') s = 'paused';
    const stage = main.querySelector('[data-stage]');
    if (!stage) return;
    stage.dataset.state = s;
    const [label, hint] = STATE_TEXT[s] || ['', ''];
    main.querySelector('[data-state-label]').textContent = label;
    main.querySelector('[data-state-hint]').textContent = hint;
    main.querySelector('[data-done]').disabled = s !== 'user-speaking' && s !== 'listening';
  }

  function renderCaption({ id, role, text, final }) {
    const box = main.querySelector('[data-captions]');
    if (!box || (!text && !capEls.has(`${role}:${id}`))) return;
    let el = capEls.get(`${role}:${id}`);
    if (!el) {
      el = document.createElement('div');
      el.className = `cap ${role}`;
      el.innerHTML = `<span class="who">${role === 'coach' ? INTERVIEWER : 'You'}</span><span class="txt"></span>`;
      box.appendChild(el);
      capEls.set(`${role}:${id}`, el);
      while (box.children.length > 40) box.firstElementChild.remove();
    }
    el.classList.toggle('interim', !final);
    el.querySelector('.txt').textContent = text || '…';
    box.scrollTop = box.scrollHeight;
  }

  // A thin line that runs down while the app waits to see whether the answer is finished.
  function showSilence(info) {
    const bar = main.querySelector('[data-silence]');
    if (!bar) return;
    bar.style.transition = 'none';
    bar.style.width = info ? '100%' : '0';
    if (!info) return;
    void bar.offsetWidth;
    const lead = Math.min(700, info.ms / 2);
    bar.style.transition = `width ${info.ms - lead}ms linear ${lead}ms`;
    bar.style.width = '0';
  }

  function showNotice(msg) {
    const n = main.querySelector('[data-notice]');
    if (!n) return toast(msg);
    n.textContent = msg; n.hidden = false;
    clearTimeout(showNotice._t);
    showNotice._t = setTimeout(() => { n.hidden = true; }, 9000);
  }

  function tick() {
    const el = main.querySelector('[data-timer]');
    if (!el) return;
    const item = flow.current;
    if (!item) { el.hidden = true; return; }
    const done = allTurns(item).filter((t) => !t.typed && t.end > t.start).reduce((n, t) => n + t.end - t.start, 0);
    const sec = (done + (engine?.currentTurnMs() || 0)) / 1000;
    el.textContent = fmtClock(sec);
    el.classList.toggle('low', sec > CATEGORIES[item.category].goal[1] * 1.2);
  }

  function animate() {
    const parts = [main.querySelector('[data-orb]'), ...main.querySelectorAll('.orb-ring')];
    const loop = () => {
      if (ended) return;
      const { mic, coach } = engine.levels();
      const lvl = (paused ? 0 : Math.max(mic, coach)).toFixed(3);
      parts.forEach((p) => p?.style.setProperty('--lvl', lvl));
      rafId = requestAnimationFrame(loop);
    };
    loop();
  }

  function setTypeMode(on) {
    const box = main.querySelector('[data-typebox]');
    if (!box) return;
    box.hidden = !on;
    main.querySelector('[data-type]').setAttribute('aria-pressed', String(on));
    if (on) box.querySelector('textarea').focus();
  }

  function bindControls() {
    const $ = (s) => main.querySelector(s);
    const label = (btn, icon, text, on) => { btn.innerHTML = `${icon}<span>${text}</span>`; btn.setAttribute('aria-pressed', String(on)); };
    const done = () => { if (!engine.finishTurn()) $('[data-state-hint]').textContent = 'Nothing heard yet. Speak, or press Type to write your answer.'; };
    const mute = () => { if (paused) return; const m = !engine.muted; engine.setMuted(m); label($('[data-mute]'), m ? ICONS.micOff : ICONS.mic, m ? 'Unmute' : 'Mute', m); };
    const setPause = (on) => {
      if (paused === on) return;
      paused = on;
      engine.setPaused(on);
      if (on) setState('paused');
      label($('[data-pause]'), on ? ICONS.play : ICONS.pause, on ? 'Resume' : 'Pause', on);
      label($('[data-mute]'), ICONS.mic, 'Mute', false);
      ['mute', 'repeat', 'skip', 'done'].forEach((k) => { $(`[data-${k}]`).disabled = on || (k === 'skip' && !flow.current); });
    };
    const repeat = () => { if (!paused && engine.state !== 'thinking') engine.repeat(flow.lastAsked); };
    const skip = () => { if (!paused && flow.current && engine.state !== 'thinking') engine.sendText('Skip this question.', { typed: true }); };
    const type = () => setTypeMode($('[data-typebox]').hidden);
    const askEnd = async () => {
      if (!allTurns(flow.items[0]).length && flow.index === 0 && !engine.userStart) return end();
      const was = paused;
      setPause(true);
      const left = flow.phase === 'question' ? flow.items.length - flow.index - 1 : 0;
      const ok = !left || await confirmDialog({ title: 'End the interview?', body: `${left} question${left === 1 ? ' is' : 's are'} left. You'll get feedback on the answers you've given so far.`, confirm: 'End interview', danger: false });
      if (ok) end(); else if (!was) setPause(false);
    };
    $('[data-done]').addEventListener('click', done);
    $('[data-repeat]').addEventListener('click', repeat);
    $('[data-skip]').addEventListener('click', skip);
    $('[data-mute]').addEventListener('click', mute);
    $('[data-pause]').addEventListener('click', () => setPause(!paused));
    $('[data-type]').addEventListener('click', type);
    $('[data-end]').addEventListener('click', askEnd);
    $('[data-orb]').addEventListener('click', () => engine.interrupt());
    const box = $('[data-typebox]');
    box.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = box.querySelector('textarea');
      const text = input.value.trim();
      if (!text) return;
      if (paused) setPause(false); // sending an answer carries on with the interview
      input.value = '';
      engine.sendText(text, { typed: true });
    });
    box.querySelector('textarea').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); box.requestSubmit(); } });
    const keys = { ' ': done, r: repeat, s: skip, m: mute, p: () => setPause(!paused), t: type };
    const onKey = (e) => {
      if (e.target.closest?.('input, textarea, select, dialog') || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.key === ' ' && e.target.closest?.('button, a')) return; // Space presses the focused button
      const action = keys[e.key.toLowerCase()];
      if (action) { e.preventDefault(); action(); }
    };
    document.addEventListener('keydown', onKey);
    teardownFns.push(() => document.removeEventListener('keydown', onKey));
  }

  // ---------- Finish ----------
  async function end() {
    if (ended) return;
    ended = true;
    clearInterval(timerId);
    cancelAnimationFrame(rafId);
    engine.stop(); // also hands over an answer that was still being given
    startNotes();
    const audio = recorder ? await recorder.stop() : null;
    document.body.classList.remove('focus-mode');
    delete window.clearspeak;
    ctx.pendingInterview = null;

    const inProgress = flow.phase === 'question';
    const reached = flow.items.filter((it, i) => (inProgress ? i < flow.index || (i === flow.index && allTurns(it).length) : true));
    if (!reached.some((it) => allTurns(it).length)) {
      queue?.stop();
      toast('No answers were recorded, so this interview wasn\'t saved.');
      location.hash = retry ? `#/report/${retry.sessionId}` : '#/home';
      return;
    }
    reached.forEach(requestReview);
    const items = reached.map((it) => ({
      id: it.id, questionId: it.questionId, category: it.category, question: it.question, tip: it.tip, tailored: it.tailored,
      turns: it.turns, followUps: it.followUps, analysis: analyzeAnswer(it, allTurns(it)), ai: null,
    }));

    if (retry) return finishRetry(items[0]);
    const id = uid();
    const session = {
      id, kind: 'interview', drill: !!drill, startedAt, endedAt: Date.now(), durationSeconds: Math.round(activeMs / 1000),
      modeId: 'interview', scenarioId: drill ? 'drill' : 'mock', scenarioTitle: drill ? items[0].question : `${setup.role || 'Mock'} interview`,
      setup: { role: setup.role, company: setup.company, level: setup.level, type: setup.type, count: setup.count },
      difficulty: profile.difficulty, engine: 'browser', items, report: buildReport(items),
      transcript: turns.map(({ role, text, start: s, end: e, typed }) => ({ role, text, start: s, end: e, ...(typed ? { typed } : {}) })), hasAudio: false,
    };
    if (audio) { await saveAudio(id, audio); session.hasAudio = true; }
    ctx.lastInterview = session; // the words stay available for this report even if they aren't stored
    await saveSession(profile.saveTranscripts ? session : withoutWords(session));
    await ctx.reloadSessions();
    handOver(id);
    location.hash = `#/report/${id}`;
  }

  // A second try is stored next to the original answer, so the two can be compared.
  async function finishRetry(item) {
    const { sessionId, itemId } = retry;
    const s = ctx.lastInterview?.id === sessionId ? ctx.lastInterview : await getSession(sessionId);
    const target = s?.items.find((x) => x.id === itemId);
    if (!target) { location.hash = '#/home'; return; }
    const attempt = { id: `${itemId}-try${(target.attempts?.length || 0) + 2}`, at: Date.now(), turns: allTurns(item), analysis: item.analysis, ai: null };
    target.attempts = [...(target.attempts || []), attempt];
    ctx.lastInterview = s;
    await saveSession(profile.saveTranscripts ? s : withoutWords(s));
    await ctx.reloadSessions();
    const job = reviewJob(item);
    if (queue && ctx.reviews?.sessionId === sessionId && ctx.reviews.queue.pending) {
      queue.stop(); // notes on the other answers are still being written: join that queue instead of replacing it
      if (job) ctx.reviews.queue.add({ ...job, id: attempt.id });
    } else handOver(sessionId, { [item.id]: attempt.id });
    location.hash = `#/report/${sessionId}/${itemId}`;
  }

  // The report keeps receiving coaching notes that are still being written.
  function handOver(sessionId, rename = {}) {
    if (!queue) return;
    handedOver = true;
    ctx.reviews?.queue.stop();
    ctx.reviews = { sessionId, queue, rename };
  }

  return () => {
    teardownFns.forEach((f) => f());
    document.body.classList.remove('focus-mode');
    if (!ended && engine) { ended = true; clearInterval(timerId); cancelAnimationFrame(rafId); engine.stop(); recorder?.stop(); }
    if (!handedOver) queue?.stop();
    delete window.clearspeak;
  };
}
