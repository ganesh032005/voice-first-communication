import { voiceSettingsHTML, bindVoiceSettings } from './voice-settings.js';
import { GOALS } from '../scenarios.js';
import { esc, toast, confirmDialog, download } from '../util.js';
import { hasWords } from '../interview/session.js';
import { activeProvider } from '../interview/ai.js';
import * as store from '../store.js';

const speechNote = (p, s) => `<b>Speech recognition</b>${s.realtime ? ' in interviews' : ''} ${p.localSpeech
  ? 'runs on this computer. Your voice is not sent anywhere.' : 'is done by your browser. Chrome and Edge send your audio to their own online speech service to turn it into text.'}`;

export function renderSettings(main, ctx) {
  const p = ctx.profile;
  const s = ctx.status;
  const nSessions = ctx.sessions.length;
  const nAudio = ctx.sessions.filter((x) => x.hasAudio).length;
  const nTranscripts = ctx.sessions.filter(hasWords).length;
  const ai = s.ai || { default: 'none', providers: [] };
  const active = activeProvider(s, p);
  const chosen = p.aiProvider || ai.default;

  main.innerHTML = `
    <h1 tabindex="-1">Settings and privacy</h1>

    <section class="card" aria-labelledby="h-ai">
      <h2 id="h-ai">AI interviewer</h2>
      <p class="muted">The AI writes questions for your role, asks follow-ups and adds notes to your answers. Scores are always calculated on this device.</p>
      <div class="providers" role="radiogroup" aria-label="AI interviewer">
        ${ai.providers.map((x) => `<label class="provider ${x.available ? '' : 'off'}"><input type="radio" name="ai" value="${x.id}" ${chosen === x.id ? 'checked' : ''} ${x.available ? '' : 'disabled'}>
          <span><strong>${esc(x.label)}</strong><span>${esc(x.available ? `${x.note} Model: ${x.model}.${x.backup ? ` When it reaches its limit, ${x.backup.label} takes over. ${x.backup.note}` : ''}` : x.reason || 'Not available.')}</span></span></label>`).join('')}
        <label class="provider"><input type="radio" name="ai" value="none" ${chosen === 'none' ? 'checked' : ''}>
          <span><strong>Built-in coach only</strong><span>No AI. Uses the question bank and ready-made follow-ups.</span></span></label>
      </div>
      <button type="button" class="linkish small" data-recheck>Check again</button>
      ${chosen !== 'none' && !active ? '<p class="notice wide">Your chosen AI isn\'t available right now, so the built-in coach is used.</p>' : ''}
    </section>

    <section class="card" style="margin-top:20px" aria-labelledby="h-voice">
      <h2 id="h-voice">Voice and conversation</h2>
      <div data-voice>${voiceSettingsHTML(p, s)}</div>
      <h3 style="margin-top:22px">When you pause during an answer</h3>
      <div class="chips" role="radiogroup" aria-label="When you pause during an answer">
        ${[['quick', 'Move on quickly'], ['normal', 'Wait a moment'], ['relaxed', 'Wait longer']].map(([id, l]) => `<button type="button" class="chip" role="radio" data-patience="${id}" aria-checked="${(p.patience || 'normal') === id}">${l}</button>`).join('')}
      </div>
      <h3 style="margin-top:22px">Your name</h3>
      <label class="sr-only" for="name">Your name</label>
      <input id="name" type="text" maxlength="40" autocomplete="given-name" value="${esc(p.name)}" placeholder="What the interviewer should call you" style="max-width:340px">
      <h3 style="margin-top:22px">Length of other conversations</h3>
      <div class="chips" role="radiogroup" aria-label="Length of other conversations">
        ${[2, 5, 10, 15].map((t) => `<button type="button" class="chip" role="radio" data-time="${t}" aria-checked="${p.minutes === t}">${t} min</button>`).join('')}
      </div>
      <h3 style="margin-top:22px">Your goals</h3>
      <div class="chips" role="group" aria-label="Goals">
        ${GOALS.map((g) => `<button type="button" class="chip" data-goal="${g.id}" aria-pressed="${p.goals.includes(g.id)}">${esc(g.label)}</button>`).join('')}
      </div>
    </section>

    <section class="card" style="margin-top:20px" aria-labelledby="h-privacy">
      <h2 id="h-privacy">Your data</h2>
      <label class="switch"><input type="checkbox" data-pref="saveTranscripts" ${p.saveTranscripts ? 'checked' : ''}>
        <div><strong>Save transcripts</strong><span>Store what was said in future sessions so you can review it later. If off, only scores and feedback are kept.</span></div></label>
      <label class="switch"><input type="checkbox" data-pref="recordAudio" ${p.recordAudio ? 'checked' : ''}>
        <div><strong>Record audio</strong><span>Keep a recording of future sessions for playback. Off by default.${s.realtime ? '' : ' In browser-voice mode only your microphone is recorded.'}</span></div></label>
      <label class="switch"><input type="checkbox" data-pref="showCaptions" ${p.showCaptions ? 'checked' : ''}>
        <div><strong>Live captions</strong><span>Show captions during practice. You can also press C during a session.</span></div></label>

      <h3 style="margin-top:20px">Stored on this device</h3>
      <p class="small muted">${nSessions} session${nSessions === 1 ? '' : 's'}, ${nTranscripts} with transcripts, ${nAudio} with recordings.</p>
      <div class="row">
        <button class="btn" data-export>Export my data (JSON)</button>
        <button class="btn danger" data-del-audio ${nAudio ? '' : 'disabled'}>Delete all recordings</button>
        <button class="btn danger" data-del-transcripts ${nTranscripts ? '' : 'disabled'}>Delete all transcripts</button>
        <button class="btn danger" data-del-all>Delete all practice data</button>
      </div>
    </section>

    <section class="card flat" style="margin-top:20px" aria-labelledby="h-how">
      <h2 id="h-how">How your data is handled</h2>
      <ul class="small" style="padding-left:20px;margin:0">
        <li><b>Saved data stays on this device.</b> Your profile, sessions, transcripts and recordings are stored in this browser (IndexedDB). Clearspeak has no account or cloud database.</li>
        ${s.realtime
          ? `<li><b>In conversation practice</b>, your audio is streamed to OpenAI (${esc(s.models.realtime)}) to run the conversation and captions. Afterwards, the transcript and measurements are sent to OpenAI (${esc(s.models.feedback)}) to write feedback. The local Clearspeak server only relays these requests and doesn't log them. OpenAI's API data policies apply.</li>`
          : ''}
        <li data-speech-note>${speechNote(p, s)}</li>
        <li><b>AI:</b> ${active ? (active.local ? 'runs on this computer. Your answers are not sent anywhere for AI feedback.' : `your questions, answers and any job description or résumé you add are sent to ${esc(active.label)}. ${esc(active.note)}`) : 'off. Nothing is sent to an AI service.'}</li>
        <li>Clearing your browser's site data also removes everything.</li>
      </ul>
      <button class="linkish small" data-redo style="margin-top:8px">Redo onboarding</button>
    </section>`;
  main.querySelector('h1').focus();

  const persist = () => ctx.persistProfile();
  bindVoiceSettings(main.querySelector('[data-voice]'), p, () => { main.querySelector('[data-speech-note]').innerHTML = speechNote(p, s); persist(); });
  main.querySelectorAll('[data-time]').forEach((b) => b.addEventListener('click', () => {
    p.minutes = Number(b.dataset.time);
    main.querySelectorAll('[data-time]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    persist();
  }));
  main.querySelectorAll('[data-goal]').forEach((b) => b.addEventListener('click', () => {
    const on = !p.goals.includes(b.dataset.goal);
    p.goals = on ? [...p.goals, b.dataset.goal] : p.goals.filter((g) => g !== b.dataset.goal);
    b.setAttribute('aria-pressed', String(on));
    persist();
  }));
  main.querySelectorAll('[name="ai"]').forEach((el) => el.addEventListener('change', async () => {
    p.aiProvider = el.value; await persist(); toast('Saved.'); renderSettings(main, ctx); main.querySelector(`[name="ai"][value="${el.value}"]`)?.focus();
  }));
  main.querySelector('[data-recheck]').addEventListener('click', async () => { await ctx.reloadStatus(); renderSettings(main, ctx); toast('Checked again.'); });
  main.querySelectorAll('[data-patience]').forEach((b, i, all) => b.addEventListener('click', () => {
    p.patience = b.dataset.patience; all.forEach((x) => x.setAttribute('aria-checked', String(x === b))); persist();
  }));
  main.querySelector('#name').addEventListener('change', (e) => { p.name = e.target.value.trim(); persist(); toast('Saved.'); });
  main.querySelectorAll('[data-pref]').forEach((el) => el.addEventListener('change', () => {
    p[el.dataset.pref] = el.checked; persist(); toast('Saved.');
  }));

  main.querySelector('[data-export]').addEventListener('click', async () => {
    download(`clearspeak-export-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await store.exportAll(), null, 2));
  });
  main.querySelector('[data-del-audio]').addEventListener('click', async () => {
    if (!await confirmDialog({ title: 'Delete all recordings?', body: `${nAudio} recording${nAudio === 1 ? '' : 's'} will be permanently removed. Transcripts and scores are kept. This can't be undone.` })) return;
    await store.deleteAllAudio(); if (ctx.lastInterview) ctx.lastInterview.hasAudio = false; await ctx.reloadSessions(); toast('Recordings deleted.'); renderSettings(main, ctx);
  });
  main.querySelector('[data-del-transcripts]').addEventListener('click', async () => {
    if (!await confirmDialog({ title: 'Delete all transcripts?', body: `What you said in ${nTranscripts} session${nTranscripts === 1 ? '' : 's'} will be permanently removed, including rewritten answers. Scores and feedback are kept. This can't be undone.` })) return;
    await store.deleteAllTranscripts(); ctx.lastTranscript = null; ctx.lastInterview = null; await ctx.reloadSessions(); toast('Transcripts deleted.'); renderSettings(main, ctx);
  });
  main.querySelector('[data-del-all]').addEventListener('click', async () => {
    if (!await confirmDialog({ title: 'Delete all practice data?', body: 'This permanently removes every session, transcript, recording, score and your preferences from this device, and returns you to the start. This can\'t be undone.', confirm: 'Delete everything' })) return;
    ctx.reviews?.queue.stop();
    ctx.reviews = null;
    await store.deleteEverything();
    ctx.lastTranscript = null;
    ctx.lastInterview = null;
    await ctx.reload();
    toast('All practice data deleted.');
    location.hash = '#/welcome';
  });
  main.querySelector('[data-redo]').addEventListener('click', async () => {
    p.onboarded = false; await persist(); location.hash = '#/welcome';
  });
}
