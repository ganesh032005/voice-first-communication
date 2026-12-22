// Shared voice controls: voice, pace, accents and difficulty. Used in onboarding and settings.
import { AI_VOICES, ACCENTS, DIFFICULTIES, speechLangOf } from '../scenarios.js';
import { esc } from '../util.js';
import { loadVoices, pickVoice, localSpeech, downloadLocalSpeech } from '../voice-browser.js';

export function voiceSettingsHTML(p, status) {
  const realtime = status.realtime;
  return `
  <div class="grid two">
    <label class="field">Coach voice
      <span class="hint">${realtime ? 'High-quality OpenAI voices.' : 'Voices installed in your browser and system.'}</span>
      ${realtime
        ? `<select data-k="voice">${AI_VOICES.map((v) => `<option value="${v.id}" ${p.voice === v.id ? 'selected' : ''}>${esc(v.label)} (${esc(v.note)})</option>`).join('')}</select>`
        : `<select data-k="browserVoice"><option value="">Best match for accent</option></select>`}
    </label>
    <label class="field">Your English
      <span class="hint">Pick the closest one. It helps your browser recognise what you say.</span>
      <select data-k="speechLang">${ACCENTS.map((a) => `<option value="${a.id}" ${speechLangOf(p) === a.id ? 'selected' : ''}>${esc(a.label)}</option>`).join('')}</select>
    </label>
    <div data-recog hidden>
      <div class="field" style="display:grid;gap:6px">
        <span style="font-weight:560" id="recog-label">Speech recognition</span>
        <div class="segmented" role="group" aria-labelledby="recog-label">
          <button type="button" data-local="" aria-pressed="${!p.localSpeech}">Online</button>
          <button type="button" data-local="yes" aria-pressed="${!!p.localSpeech}">This computer (recommended)</button>
        </div>
        <span class="hint muted small" data-recog-hint aria-live="polite"></span>
      </div>
    </div>
    <label class="field">Coach's accent
      <span class="hint">${realtime ? 'Followed where the AI voice supports it.' : 'Depends on the voices your browser has.'}</span>
      <select data-k="accent">${ACCENTS.map((a) => `<option value="${a.id}" ${p.accent === a.id ? 'selected' : ''}>${esc(a.label)}</option>`).join('')}</select>
    </label>
    <label class="field">Speaking pace <span class="hint" data-speed-label>${speedLabel(p.speed)}</span>
      <input type="range" min="0.8" max="1.3" step="0.05" value="${p.speed}" data-k="speed" aria-valuetext="${speedLabel(p.speed)}">
    </label>
    <div class="field" style="display:grid;gap:6px">
      <span style="font-weight:560" id="diff-label">Conversation difficulty</span>
      <div class="segmented" role="radiogroup" aria-labelledby="diff-label">
        ${Object.entries(DIFFICULTIES).map(([id, d]) => `<button type="button" role="radio" aria-checked="${p.difficulty === id}" data-diff="${id}">${d.label}</button>`).join('')}
      </div>
      <span class="hint muted small" data-diff-hint>${diffHint(p.difficulty)}</span>
    </div>
  </div>
  <div class="row" style="margin-top:14px">
    <button type="button" class="btn" data-preview>▶ Preview voice</button>
    <span class="muted small" data-preview-note>${realtime ? 'The preview uses your browser voice. The AI voice is heard in the session itself.' : ''}</span>
  </div>`;
}

const englishName = (lang) => ACCENTS.find((a) => a.id === lang)?.label || lang;
const speedLabel = (s) => (s < 0.9 ? 'Slower' : s > 1.12 ? 'Faster' : 'Natural') + ` (${Number(s).toFixed(2)}×)`;
const diffHint = (d) => ({ easy: 'Patient, encouraging and never interrupts.', medium: 'Natural follow-ups, like a real conversation.', hard: 'Probes for specifics and pushes back.' })[d];

export async function bindVoiceSettings(root, p, onChange = () => {}) {
  root.querySelectorAll('[data-k]').forEach((el) => {
    el.addEventListener('input', () => {
      const k = el.dataset.k;
      p[k] = k === 'speed' ? Number(el.value) : el.value;
      if (k === 'speed') { const l = speedLabel(p.speed); root.querySelector('[data-speed-label]').textContent = l; el.setAttribute('aria-valuetext', l); }
      if (k === 'accent') fillBrowserVoices();
      if (k === 'speechLang') showRecognition();
      onChange(p);
    });
  });
  root.querySelectorAll('[data-diff]').forEach((b) => b.addEventListener('click', () => {
    p.difficulty = b.dataset.diff;
    root.querySelectorAll('[data-diff]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    root.querySelector('[data-diff-hint]').textContent = diffHint(p.difficulty);
    onChange(p);
  }));
  // Arrow-key support for the radio group.
  root.querySelector('.segmented[role="radiogroup"]')?.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const btns = [...root.querySelectorAll('[data-diff]')];
    const i = btns.findIndex((b) => b.dataset.diff === p.difficulty);
    const next = btns[(i + (e.key === 'ArrowRight' ? 1 : btns.length - 1)) % btns.length];
    next.click(); next.focus();
  });
  root.querySelector('[data-preview]').addEventListener('click', async () => {
    if (!('speechSynthesis' in window)) return;
    const voices = await loadVoices();
    const u = new SpeechSynthesisUtterance('Hi, I\'m Alex. Tell me a little about yourself.');
    u.voice = pickVoice(voices, p.accent, p.browserVoice);
    u.rate = p.speed;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  });

  // Where speech is turned into words. Shown only in browsers that can also do it on the computer itself.
  const recog = root.querySelector('[data-recog]'), hint = root.querySelector('[data-recog-hint]');
  let downloading = false;
  async function showRecognition() {
    const lang = speechLangOf(p), state = await localSpeech(lang);
    if (downloading) return;
    recog.hidden = state === 'unavailable' && !p.localSpeech;
    recog.querySelectorAll('[data-local]').forEach((b) => b.setAttribute('aria-pressed', String(!!b.dataset.local === !!p.localSpeech)));
    hint.textContent = !p.localSpeech ? 'Your browser\'s online service. Chrome and Edge send your voice to it to turn it into words.'
      : state === 'available' ? 'Your voice stays on this computer, and it works without internet.'
        : state === 'unavailable' ? `This browser can't do this for ${englishName(lang)}. Choose Online.` : `Not downloaded for ${englishName(lang)} yet. Press the button to get it.`;
  }
  recog.querySelectorAll('[data-local]').forEach((b) => b.addEventListener('click', async () => {
    if (downloading) return;
    const lang = speechLangOf(p);
    if (b.dataset.local && await localSpeech(lang) !== 'available') {
      downloading = true;
      hint.textContent = `Downloading for ${englishName(lang)}. It's free, takes a few minutes and uses about 250 MB of disk space…`;
      const ready = await downloadLocalSpeech(lang);
      downloading = false;
      if (!ready) { hint.textContent = 'The download didn\'t work. Check your internet connection and try again.'; return; }
    }
    p.localSpeech = !!b.dataset.local;
    onChange(p);
    showRecognition();
  }));
  showRecognition();

  async function fillBrowserVoices() {
    const sel = root.querySelector('[data-k="browserVoice"]');
    if (!sel || !('speechSynthesis' in window)) return;
    const voices = (await loadVoices()).filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith(p.accent.toLowerCase().slice(0, 2)));
    const match = voices.filter((v) => v.lang.replace('_', '-').toLowerCase() === p.accent.toLowerCase());
    const list = [...match, ...voices.filter((v) => !match.includes(v))];
    if (p.browserVoice && !list.some((v) => v.name === p.browserVoice)) p.browserVoice = '';
    sel.innerHTML = `<option value="">Best match for accent</option>` + list.map((v) => `<option value="${esc(v.name)}" ${p.browserVoice === v.name ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('');
  }
  await fillBrowserVoices();
}
