import { GOALS, recommend } from '../scenarios.js';
import { esc, LevelMeter } from '../util.js';
import { voiceSettingsHTML, bindVoiceSettings } from './voice-settings.js';
import { saveProfile } from '../store.js';

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const TIMES = [2, 5, 10, 15];

export function renderOnboarding(main, ctx) {
  const p = { ...ctx.profile };
  let step = 0;
  let cleanup = () => {};

  const steps = [
    () => `
      <p class="eyebrow">Welcome to Clearspeak</p>
      <h1>What would you like to get better at?</h1>
      <p class="muted">Pick as many as you like, or press <b>Say it</b> and tell us in your own words.</p>
      <div class="chips" role="group" aria-label="Goals">
        ${GOALS.map((g) => `<button type="button" class="chip" data-goal="${g.id}" aria-pressed="${p.goals.includes(g.id)}">${esc(g.label)}</button>`).join('')}
      </div>
      ${SR ? `<div class="row" style="margin-top:18px">
        <button type="button" class="btn" data-say aria-pressed="false">🎙 Say it</button>
        <span class="muted small" data-heard aria-live="polite"></span></div>` : ''}`,
    () => `
      <p class="eyebrow">Time</p>
      <h1>How much time do you have?</h1>
      <p class="muted">Short, regular practice works best. You can change this any time.</p>
      <div class="chips" role="radiogroup" aria-label="Session length">
        ${TIMES.map((t) => `<button type="button" class="chip" role="radio" data-time="${t}" aria-checked="${p.minutes === t}">${t} minutes</button>`).join('')}
      </div>`,
    () => `
      <p class="eyebrow">Your coach</p>
      <h1>How should your coach sound?</h1>
      <p class="muted">Choose what feels comfortable. Your own accent is never judged. Feedback focuses on how easily you're understood, not on sounding a particular way.</p>
      <div data-voice>${voiceSettingsHTML(p, ctx.status)}</div>`,
    () => `
      <p class="eyebrow">Privacy and microphone</p>
      <h1>You're in control of your data</h1>
      <div class="card flat" style="margin:16px 0">
        <label class="switch"><input type="checkbox" data-pref="saveTranscripts" ${p.saveTranscripts ? 'checked' : ''}>
          <div><strong>Save transcripts on this device</strong><span>Lets you review what was said. If off, only your scores and feedback are kept.</span></div></label>
        <label class="switch"><input type="checkbox" data-pref="recordAudio" ${p.recordAudio ? 'checked' : ''}>
          <div><strong>Record audio for playback</strong><span>Off by default. Recordings stay in this browser only.</span></div></label>
      </div>
      <p class="small muted">Everything you save stays in this browser. ${ctx.status.realtime
        ? 'During a session your voice is streamed to OpenAI to run the conversation and create feedback. Clearspeak\'s server does not store it.'
        : 'In browser-voice mode, speech recognition is handled by your browser (Chrome and Edge use their own online speech service).'}
        You can delete any session, or everything, in Settings.</p>
      <h2 style="margin-top:20px">Quick mic check</h2>
      <div class="row"><button type="button" class="btn" data-mic>🎙 Test microphone</button>
        <div class="mic-meter" style="flex:1;min-width:160px" aria-hidden="true"><i data-meter></i></div></div>
      <p class="small muted" data-mic-msg aria-live="polite"></p>`,
  ];

  function render() {
    cleanup();
    cleanup = () => {};
    main.innerHTML = `
      <section class="onboard">
        <div class="steps" aria-hidden="true">${steps.map((_, i) => `<span class="${i <= step ? 'on' : ''}"></span>`).join('')}</div>
        <p class="sr-only small muted">Step ${step + 1} of ${steps.length}</p>
        <div class="card" data-body>${steps[step]()}</div>
        <div class="row between" style="margin-top:20px">
          ${step ? '<button class="btn ghost" data-back>Back</button>' : '<span></span>'}
          ${step < steps.length - 1
            ? `<button class="btn primary large" data-next ${step === 0 && !p.goals.length ? 'disabled' : ''}>Continue</button>`
            : '<div class="row"><button class="btn" data-finish="home">Explore first</button><button class="btn primary large" data-finish="start">Start my first practice</button></div>'}
        </div>
      </section>`;
    main.querySelector('h1')?.setAttribute('tabindex', '-1');
    main.querySelector('h1')?.focus();
    bind();
  }

  function bind() {
    const next = main.querySelector('[data-next]');
    main.querySelectorAll('[data-goal]').forEach((b) => b.addEventListener('click', () => toggleGoal(b.dataset.goal)));
    function toggleGoal(id, force) {
      const on = force ?? !p.goals.includes(id);
      p.goals = on ? [...new Set([...p.goals, id])] : p.goals.filter((g) => g !== id);
      main.querySelector(`[data-goal="${id}"]`).setAttribute('aria-pressed', String(on));
      if (next) next.disabled = !p.goals.length;
    }
    const say = main.querySelector('[data-say]');
    if (say) {
      let rec;
      say.addEventListener('click', () => {
        if (rec) { rec.stop(); return; }
        rec = new SR(); rec.lang = p.accent || 'en-US'; rec.interimResults = true;
        say.setAttribute('aria-pressed', 'true'); say.textContent = '■ Listening… tap to stop';
        const heard = main.querySelector('[data-heard]');
        rec.onresult = (e) => {
          const text = [...e.results].map((r) => r[0].transcript).join(' ');
          heard.textContent = `“${text}”`;
          const lower = text.toLowerCase();
          GOALS.forEach((g) => { if (g.keywords.some((k) => lower.includes(k))) toggleGoal(g.id, true); });
        };
        rec.onerror = (e) => { heard.textContent = e.error === 'not-allowed' ? 'Microphone blocked. Tap the goals instead.' : 'Didn\'t catch that. Try again or tap the goals.'; };
        rec.onend = () => { rec = null; say.setAttribute('aria-pressed', 'false'); say.textContent = '🎙 Say it'; };
        rec.start();
      });
      cleanup = () => { try { rec?.abort(); } catch {} };
    }
    main.querySelectorAll('[data-time]').forEach((b) => b.addEventListener('click', () => {
      p.minutes = Number(b.dataset.time);
      main.querySelectorAll('[data-time]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    }));
    const voiceRoot = main.querySelector('[data-voice]');
    if (voiceRoot) bindVoiceSettings(voiceRoot, p);
    main.querySelectorAll('[data-pref]').forEach((el) => el.addEventListener('change', () => { p[el.dataset.pref] = el.checked; }));

    const micBtn = main.querySelector('[data-mic]');
    if (micBtn) {
      let stream, ctxA, raf;
      micBtn.addEventListener('click', async () => {
        const msg = main.querySelector('[data-mic-msg]');
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          ctxA = new AudioContext();
          const meter = new LevelMeter(ctxA, stream);
          const bar = main.querySelector('[data-meter]');
          let peak = 0;
          const loop = () => { const l = meter.level(); peak = Math.max(peak, l); bar.style.width = `${Math.round(l * 100)}%`; raf = requestAnimationFrame(loop); };
          loop();
          msg.textContent = 'Say a few words. The bar should move.';
          micBtn.disabled = true;
          setTimeout(() => { msg.textContent = peak > 0.08 ? '✓ Your microphone is working.' : 'We could barely hear you. Check your input device or move closer.'; }, 4000);
        } catch {
          msg.textContent = 'Microphone access was blocked. Allow it in your browser\'s address bar to practise by voice.';
        }
      });
      const prev = cleanup;
      cleanup = () => { prev(); cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); ctxA?.close().catch(() => {}); };
    }

    main.querySelector('[data-back]')?.addEventListener('click', () => { step--; render(); });
    next?.addEventListener('click', () => { step++; render(); });
    main.querySelectorAll('[data-finish]').forEach((b) => b.addEventListener('click', async () => {
      cleanup();
      Object.assign(ctx.profile, p, { onboarded: true, createdAt: ctx.profile.createdAt || Date.now() });
      await saveProfile(ctx.profile);
      if (b.dataset.finish === 'start') {
        const rec = recommend(ctx.profile, ctx.sessions);
        ctx.startPractice({ modeId: rec.modeId, scenario: rec.scenario, minutes: rec.minutes });
      } else location.hash = '#/home';
    }));
  }

  render();
  return () => cleanup();
}
