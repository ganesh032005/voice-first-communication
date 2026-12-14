import { voiceSettingsHTML, bindVoiceSettings } from './voice-settings.js';
import { GOALS } from '../scenarios.js';
import { esc, toast, confirmDialog, download } from '../util.js';
import * as store from '../store.js';

export function renderSettings(main, ctx) {
  const p = ctx.profile;
  const s = ctx.status;
  const nSessions = ctx.sessions.length;
  const nAudio = ctx.sessions.filter((x) => x.hasAudio).length;
  const nTranscripts = ctx.sessions.filter((x) => x.transcript).length;

  main.innerHTML = `
    <h1 tabindex="-1">Settings and privacy</h1>

    <section class="card" aria-labelledby="h-voice">
      <h2 id="h-voice">Voice and conversation</h2>
      <div data-voice>${voiceSettingsHTML(p, s)}</div>
      <h3 style="margin-top:22px">Default session length</h3>
      <div class="chips" role="radiogroup" aria-label="Default session length">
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
          ? `<li><b>During a session</b>, your audio is streamed to OpenAI (${esc(s.models.realtime)}) to run the conversation and captions. After the session, the transcript and measurements are sent to OpenAI (${esc(s.models.feedback)}) to write feedback. The local Clearspeak server only relays these requests and doesn't log them. OpenAI's API data policies apply.</li>`
          : '<li><b>Browser-voice mode:</b> speech recognition is done by your browser. Chrome and Edge send audio to their own speech service. Feedback is calculated on this device.</li>'}
        <li>Clearing your browser's site data also removes everything.</li>
      </ul>
      <p class="small muted" style="margin:12px 0 0">Voice engine: ${s.realtime ? `OpenAI Realtime (${esc(s.models.realtime)}), transcription ${esc(s.models.transcribe)}` : 'Browser speech (no server key)'}</p>
      <button class="linkish small" data-redo style="margin-top:8px">Redo onboarding</button>
    </section>`;
  main.querySelector('h1').focus();

  const persist = () => ctx.persistProfile();
  bindVoiceSettings(main.querySelector('[data-voice]'), p, persist);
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
  main.querySelectorAll('[data-pref]').forEach((el) => el.addEventListener('change', () => {
    p[el.dataset.pref] = el.checked; persist(); toast('Saved.');
  }));

  main.querySelector('[data-export]').addEventListener('click', async () => {
    download(`clearspeak-export-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await store.exportAll(), null, 2));
  });
  main.querySelector('[data-del-audio]').addEventListener('click', async () => {
    if (!await confirmDialog({ title: 'Delete all recordings?', body: `${nAudio} recording${nAudio === 1 ? '' : 's'} will be permanently removed. Transcripts and scores are kept. This can't be undone.` })) return;
    await store.deleteAllAudio(); await ctx.reloadSessions(); toast('Recordings deleted.'); renderSettings(main, ctx);
  });
  main.querySelector('[data-del-transcripts]').addEventListener('click', async () => {
    if (!await confirmDialog({ title: 'Delete all transcripts?', body: `Transcripts from ${nTranscripts} session${nTranscripts === 1 ? '' : 's'} will be permanently removed. Scores and feedback are kept. This can't be undone.` })) return;
    await store.deleteAllTranscripts(); ctx.lastTranscript = null; await ctx.reloadSessions(); toast('Transcripts deleted.'); renderSettings(main, ctx);
  });
  main.querySelector('[data-del-all]').addEventListener('click', async () => {
    if (!await confirmDialog({ title: 'Delete all practice data?', body: 'This permanently removes every session, transcript, recording, score and your preferences from this device, and returns you to the start. This can\'t be undone.', confirm: 'Delete everything' })) return;
    await store.deleteEverything();
    ctx.lastTranscript = null;
    await ctx.reload();
    toast('All practice data deleted.');
    location.hash = '#/welcome';
  });
  main.querySelector('[data-redo]').addEventListener('click', async () => {
    p.onboarded = false; await persist(); location.hash = '#/welcome';
  });
}
