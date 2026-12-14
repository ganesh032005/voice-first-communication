// The live voice practice screen.
import { MODES, buildInstructions, ScriptedCoach, GOALS } from '../scenarios.js';
import { esc, fmtClock, uid, toast } from '../util.js';
import { RealtimeEngine } from '../voice-realtime.js';
import { BrowserEngine, browserSpeechSupport } from '../voice-browser.js';
import { SessionRecorder } from '../recorder.js';
import { analyze } from '../metrics.js';
import { getFeedback } from '../feedback.js';
import { saveSession, saveAudio, getSession } from '../store.js';

const ICONS = {
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  micOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 3l18 18M9 9v2a3 3 0 0 0 5.1 2.1M15 9.3V6a3 3 0 0 0-5.7-1.3M5 11a7 7 0 0 0 11.7 5.2M19 11a7 7 0 0 1-.6 2.8M12 18v3"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg>',
  cc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10.5 10a2.5 2.5 0 1 0 0 4M17 10a2.5 2.5 0 1 0 0 4" stroke-linecap="round"/></svg>',
  kb: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>',
  end: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

const STATE_TEXT = {
  idle: ['Ready', ''],
  connecting: ['Connecting…', 'Setting up your microphone and coach.'],
  thinking: ['…', 'The coach is thinking.'],
  listening: ['Listening', 'Speak naturally. Take your time and pause whenever you need.'],
  'user-speaking': ['Listening', 'Keep going. The coach waits for a natural pause.'],
  'coach-speaking': ['Coach is speaking', 'You can interrupt at any time: just start talking or tap the circle.'],
  muted: ['Microphone muted', 'Press Unmute or the M key when you\'re ready.'],
  paused: ['Paused', 'The timer is stopped. Press Resume to continue.'],
  ended: ['Session ended', ''],
};

export function renderPractice(main, ctx) {
  const plan = ctx.pendingPractice;
  if (!plan) { location.hash = '#/home'; return; }
  const mode = MODES[plan.modeId];
  const scenario = plan.scenario;
  const profile = ctx.profile;
  let engine, recorder, timerId, rafId, startedAt, elapsed = 0, paused = false, ended = false, wrapNoted = false;
  const turns = [];
  const capEls = new Map();
  const total = plan.minutes * 60;

  // ---------- Brief ----------
  main.innerHTML = `
    <section class="brief">
      <p class="eyebrow">${mode.icon} ${esc(mode.title)} · ${plan.minutes} min · ${esc(({ easy: 'Gentle', medium: 'Realistic', hard: 'Challenging' })[profile.difficulty])}</p>
      <h1 tabindex="-1">${esc(scenario.title)}</h1>
      <p style="font-size:1.08rem">${esc(scenario.brief)}</p>
      <div class="roles">
        <div class="card flat"><p class="eyebrow">You</p>${esc(scenario.userRole)}</div>
        <div class="card flat"><p class="eyebrow">Your coach plays</p>${esc(scenario.aiRole)}</div>
      </div>
      <ul class="small muted" style="text-align:left;max-width:520px;margin:0 auto 24px;padding-left:20px">
        <li>Speak naturally. There's no script and no wrong answer.</li>
        <li>The coach waits for natural pauses. You can interrupt it any time.</li>
        <li>Shortcuts: <span class="kbd">M</span> mute, <span class="kbd">P</span> pause, <span class="kbd">C</span> captions, <span class="kbd">T</span> type instead.</li>
      </ul>
      <div class="row" style="justify-content:center">
        <a class="btn ghost" href="#/home">Back</a>
        <button class="btn primary large" data-go>🎙 Start talking</button>
      </div>
      <p class="small muted" style="margin-top:16px">${ctx.status.realtime ? 'Voice: OpenAI Realtime' : 'Voice: browser speech'}${profile.recordAudio ? ' · Audio recording on (stored on this device)' : ''}</p>
    </section>`;
  main.querySelector('h1').focus();
  main.querySelector('[data-go]').addEventListener('click', start);

  // ---------- Live session ----------
  async function start() {
    document.body.classList.add('focus-mode');
    main.innerHTML = `
      <section class="practice" aria-label="Voice practice">
        <div class="practice-head">
          <div><p class="eyebrow" style="margin:0">${mode.icon} ${esc(mode.title)}</p><h1 style="font-size:1.2rem;margin:0">${esc(scenario.title)}</h1></div>
          <div class="timer" data-timer role="timer" aria-label="Time remaining">${fmtClock(total)}</div>
        </div>
        <div class="stage" data-stage data-state="connecting">
          <div class="orb-wrap">
            <div class="orb-ring" aria-hidden="true"></div><div class="orb-ring r2" aria-hidden="true"></div>
            <button class="orb" data-orb aria-label="Voice activity. Tap to interrupt the coach."></button>
          </div>
          <div class="state-label" data-state-label aria-live="polite">Connecting…</div>
          <p class="state-hint" data-state-hint></p>
          <div class="notice" data-notice role="status" hidden></div>
          <div class="captions ${profile.showCaptions ? '' : 'hidden-caps'}" data-captions role="log" aria-live="polite" aria-label="Live captions"></div>
          <form class="typebox" data-typebox hidden>
            <label class="sr-only" for="typed">Type your reply</label>
            <input id="typed" type="text" autocomplete="off" placeholder="Type your reply and press Enter">
            <button class="btn primary">Send</button>
          </form>
        </div>
        <div class="controls" role="toolbar" aria-label="Session controls">
          <button class="ctrl" data-mute aria-pressed="false">${ICONS.mic}<span>Mute</span></button>
          <button class="ctrl" data-pause aria-pressed="false">${ICONS.pause}<span>Pause</span></button>
          <button class="ctrl" data-cc aria-pressed="${profile.showCaptions}">${ICONS.cc}<span>Captions</span></button>
          <button class="ctrl" data-type aria-pressed="false">${ICONS.kb}<span>Type</span></button>
          <button class="ctrl end" data-end>${ICONS.end}<span>End</span></button>
        </div>
      </section>`;
    bindControls();
    const instructions = buildInstructions({ mode, scenario, profile, minutes: plan.minutes });

    try {
      if (ctx.status.realtime) {
        engine = new RealtimeEngine();
        wire(engine);
        await engine.start({ instructions, voice: profile.voice, speed: profile.speed, difficulty: profile.difficulty, language: profile.accent.slice(0, 2) });
      } else {
        await startBrowser(instructions);
      }
    } catch (e) {
      console.warn(e);
      if (engine?.kind === 'realtime') {
        engine.stop();
        showNotice(e.name === 'NotAllowedError'
          ? 'Microphone access was blocked. Allow it in the address bar for voice practice. For now, you can type your replies.'
          : `Couldn't start the AI voice (${e.message}). Switched to browser speech.`);
        await startBrowser(instructions);
      } else {
        showNotice(e.name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it in the address bar, or type your replies.' : `Something went wrong: ${e.message}`);
      }
    }
    startedAt = Date.now();
    if (profile.recordAudio) {
      recorder = new SessionRecorder();
      if (recorder.start(engine?.getStreams().mic)) {
        engine.on('remote-stream', (s) => recorder.add(s));
        if (engine.getStreams().remote) recorder.add(engine.getStreams().remote);
      } else recorder = null;
    }
    timerId = setInterval(tick, 250);
    animate();
    window.clearspeak = { say: (t) => engine?.sendText(t), end: () => end(), engine };
  }

  async function startBrowser(instructions) {
    const support = browserSpeechSupport();
    let coach = null;
    const scripted = new ScriptedCoach(plan.modeId, scenario);
    let first = true;
    engine = new BrowserEngine({
      getReply: async (history, { wrapUp }) => {
        if (first) { first = false; if (!ctx.status.realtime) return scripted.opener(); }
        if (ctx.status.realtime && coach !== false) {
          try {
            const r = await fetch('/api/reply', { method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ instructions: instructions + (wrapUp ? '\nTime is almost up: wrap up warmly now.' : ''), history: history.length ? history : [{ role: 'user', text: '(The user is ready. Open the conversation.)' }] }) });
            if (r.ok) return (await r.json()).text;
          } catch {}
          coach = false;
        }
        const lastUser = [...history].reverse().find((h) => h.role === 'user');
        return scripted.reply(lastUser?.text || '', { wrapUp });
      },
    });
    wire(engine);
    if (!support.recognition) setTypeMode(true);
    await engine.start({ difficulty: profile.difficulty, speed: profile.speed, accent: profile.accent, browserVoice: profile.browserVoice });
    if (engine.noMic) setTypeMode(true);
  }

  function wire(e) {
    e.on('state', setState);
    e.on('caption', renderCaption);
    e.on('turn', (t) => { const i = turns.findIndex((x) => x.id === t.id && x.role === t.role); if (i >= 0) turns[i] = t; else turns.push(t); });
    e.on('notice', showNotice);
    e.on('error', showNotice);
  }

  function setState(s) {
    if (paused && s !== 'ended') s = 'paused';
    const stage = main.querySelector('[data-stage]');
    if (!stage) return;
    stage.dataset.state = s;
    const [label, hint] = STATE_TEXT[s] || STATE_TEXT.idle;
    main.querySelector('[data-state-label]').textContent = label;
    main.querySelector('[data-state-hint]').textContent = hint;
  }

  function renderCaption({ id, role, text, final }) {
    const box = main.querySelector('[data-captions]');
    if (!box) return;
    let el = capEls.get(`${role}:${id}`);
    if (!el) {
      el = document.createElement('div');
      el.className = `cap ${role}`;
      el.innerHTML = `<span class="who">${role === 'coach' ? esc(scenario.aiRole.split(',')[0]) : 'You'}</span><span class="txt"></span>`;
      box.appendChild(el);
      capEls.set(`${role}:${id}`, el);
      while (box.children.length > 40) box.firstElementChild.remove();
    }
    el.classList.toggle('interim', !final);
    el.querySelector('.txt').textContent = text || '…';
    box.scrollTop = box.scrollHeight;
  }

  function showNotice(msg) {
    const n = main.querySelector('[data-notice]');
    if (!n) return toast(msg);
    n.textContent = msg; n.hidden = false;
    clearTimeout(showNotice._t);
    showNotice._t = setTimeout(() => { n.hidden = true; }, 9000);
  }

  function tick() {
    if (paused || ended) return;
    elapsed += 0.25;
    const left = total - elapsed;
    const t = main.querySelector('[data-timer]');
    if (t) {
      t.textContent = left >= 0 ? fmtClock(left) : `+${fmtClock(-left)}`;
      t.classList.toggle('low', left < 30);
      t.setAttribute('aria-label', left >= 0 ? `${Math.ceil(left)} seconds remaining` : 'Time is up');
    }
    if (!wrapNoted && left <= 30) {
      wrapNoted = true;
      engine?.note?.('About 30 seconds remain in this practice session. Start wrapping up naturally within your next turn or two.');
    }
    if (Math.abs(left) < 0.2) showNotice('Time\'s up. Finish your thought, then press End to see your feedback.');
    if (left <= -90) end();
  }

  function animate() {
    const orb = main.querySelector('[data-orb]');
    const rings = main.querySelectorAll('.orb-ring');
    const loop = () => {
      if (ended || !engine) return;
      const { mic, coach } = engine.levels();
      const lvl = paused ? 0 : Math.max(mic, coach);
      orb?.style.setProperty('--lvl', lvl.toFixed(3));
      rings.forEach((r) => r.style.setProperty('--lvl', lvl.toFixed(3)));
      rafId = requestAnimationFrame(loop);
    };
    loop();
  }

  function setTypeMode(on) {
    const box = main.querySelector('[data-typebox]');
    box.hidden = !on;
    main.querySelector('[data-type]').setAttribute('aria-pressed', String(on));
    if (on) box.querySelector('input').focus();
  }

  function bindControls() {
    const muteBtn = main.querySelector('[data-mute]');
    const pauseBtn = main.querySelector('[data-pause]');
    const toggleMute = () => {
      if (!engine || paused) return;
      const m = !engine.muted;
      engine.setMuted(m);
      muteBtn.setAttribute('aria-pressed', String(m));
      muteBtn.innerHTML = `${m ? ICONS.micOff : ICONS.mic}<span>${m ? 'Unmute' : 'Mute'}</span>`;
    };
    const togglePause = () => {
      if (!engine) return;
      paused = !paused;
      engine.setPaused(paused);
      setState(paused ? 'paused' : 'listening');
      pauseBtn.setAttribute('aria-pressed', String(paused));
      pauseBtn.innerHTML = `${paused ? ICONS.play : ICONS.pause}<span>${paused ? 'Resume' : 'Pause'}</span>`;
      muteBtn.disabled = paused;
    };
    const toggleCaptions = () => {
      profile.showCaptions = !profile.showCaptions;
      main.querySelector('[data-captions]').classList.toggle('hidden-caps', !profile.showCaptions);
      main.querySelector('[data-cc]').setAttribute('aria-pressed', String(profile.showCaptions));
      ctx.persistProfile();
    };
    muteBtn.addEventListener('click', toggleMute);
    pauseBtn.addEventListener('click', togglePause);
    main.querySelector('[data-cc]').addEventListener('click', toggleCaptions);
    main.querySelector('[data-type]').addEventListener('click', () => setTypeMode(main.querySelector('[data-typebox]').hidden));
    main.querySelector('[data-end]').addEventListener('click', end);
    main.querySelector('[data-orb]').addEventListener('click', () => engine?.interrupt());
    main.querySelector('[data-typebox]').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = e.target.querySelector('input');
      const text = input.value.trim();
      if (!text || !engine) return;
      engine.sendText(text, { typed: true });
      input.value = '';
    });
    const onKey = (e) => {
      if (e.target.closest('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'm') { e.preventDefault(); toggleMute(); }
      else if (k === 'p') { e.preventDefault(); togglePause(); }
      else if (k === 'c') { e.preventDefault(); toggleCaptions(); }
      else if (k === 't') { e.preventDefault(); setTypeMode(main.querySelector('[data-typebox]').hidden); }
    };
    document.addEventListener('keydown', onKey);
    teardownFns.push(() => document.removeEventListener('keydown', onKey));
  }

  // ---------- End and analyse ----------
  async function end() {
    if (ended) return;
    ended = true;
    clearInterval(timerId);
    cancelAnimationFrame(rafId);
    const interruptions = engine?.interruptions || 0;
    engine?.stop();
    const audioBlob = recorder ? await recorder.stop() : null;
    document.body.classList.remove('focus-mode');
    delete window.clearspeak;
    // Give late transcription events a moment to arrive.
    main.innerHTML = '<section class="loading" aria-live="polite"><div class="spinner" aria-hidden="true"></div><h2>Preparing your feedback…</h2><p class="muted">Looking at clarity, pacing, structure, listening and more.</p></section>';
    await new Promise((r) => setTimeout(r, 600));

    const transcript = turns.filter((t) => t.text).sort((a, b) => (a.start || 0) - (b.start || 0))
      .map(({ role, text, start: s, end: e, typed, interrupted }) => ({ role, text, start: s, end: e, ...(typed ? { typed } : {}), ...(interrupted ? { interrupted } : {}) }));
    const userTurns = transcript.filter((t) => t.role === 'user');
    if (!userTurns.length) {
      ctx.pendingPractice = null;
      toast('Nothing was recorded from you, so this session wasn\'t saved.');
      location.hash = '#/home';
      return;
    }
    const durationMs = (startedAt ? Date.now() - startedAt : 0);
    const metrics = analyze(transcript, { durationMs: elapsed * 1000 || durationMs, interruptions });
    const goals = (profile.goals || []).map((g) => GOALS.find((x) => x.id === g)?.label).filter(Boolean).join('; ');
    const feedback = await getFeedback({
      transcript, metrics, goals,
      scenarioText: `${mode.title}: ${scenario.title}. ${scenario.brief} User role: ${scenario.userRole}. AI role: ${scenario.aiRole}. Difficulty: ${profile.difficulty}.`,
      useAI: ctx.status.realtime,
    });

    const id = uid();
    const session = {
      id, startedAt: startedAt || Date.now(), endedAt: Date.now(), durationSeconds: Math.round(elapsed),
      modeId: plan.modeId, scenarioId: scenario.id, scenarioTitle: scenario.title, scenario: scenario.exercise ? scenario : undefined,
      minutesPlanned: plan.minutes, difficulty: profile.difficulty, engine: engine?.kind || 'none',
      metrics, feedback, transcript: profile.saveTranscripts ? transcript : null, hasAudio: false, sourceId: plan.sourceId || null,
    };
    if (audioBlob && profile.recordAudio) { await saveAudio(id, audioBlob); session.hasAudio = true; }
    await saveSession(session);
    if (plan.sourceId) {
      const src = await getSession(plan.sourceId);
      if (src) await saveSession({ ...src, followUpDone: true });
    }
    // Keep the transcript in memory for this review even if storage is off.
    ctx.lastTranscript = { id, transcript };
    ctx.pendingPractice = null;
    await ctx.reloadSessions();
    location.hash = `#/review/${id}`;
  }

  const teardownFns = [];
  return () => {
    teardownFns.forEach((f) => f());
    document.body.classList.remove('focus-mode');
    if (!ended && engine) { ended = true; clearInterval(timerId); cancelAnimationFrame(rafId); engine.stop(); recorder?.stop(); }
    delete window.clearspeak;
  };
}
