// Fallback voice engine with no API key needed: the browser's own speech recognition and speech synthesis.
// Same event interface as RealtimeEngine.
import { Emitter, LevelMeter } from './util.js';
import { words } from './metrics.js';

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const SILENCE_MS = { easy: 1800, medium: 1200, hard: 850 };

export const browserSpeechSupport = () => ({ recognition: !!SR, synthesis: 'speechSynthesis' in window });

export function loadVoices() {
  return new Promise((resolve) => {
    const v = speechSynthesis.getVoices();
    if (v.length) return resolve(v);
    speechSynthesis.addEventListener('voiceschanged', () => resolve(speechSynthesis.getVoices()), { once: true });
    setTimeout(() => resolve(speechSynthesis.getVoices()), 1500);
  });
}

export function pickVoice(voices, lang, preferredName) {
  if (preferredName) { const v = voices.find((x) => x.name === preferredName); if (v) return v; }
  const exact = voices.filter((v) => v.lang.replace('_', '-').toLowerCase() === lang.toLowerCase());
  const pool = exact.length ? exact : voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  // Prefer natural/neural voices where the browser offers them.
  return pool.find((v) => /natural|neural|online|google/i.test(v.name)) || pool[0] || voices[0];
}

export class BrowserEngine extends Emitter {
  constructor({ getReply }) {
    super();
    this.kind = 'browser';
    this.getReply = getReply;       // async (history, { wrapUp }) => string
    this.history = [];
    this.interruptions = 0;
    this.muted = false;
    this.paused = false;
    this.state = 'idle';
    this.pending = '';              // finalised but not yet committed user speech
    this.interim = '';
    this.userStart = null;
    this.userEnd = null;
    this.turnSeq = 0;
    this.wrapUp = false;
    this.cutTimes = new Map();
  }

  async start({ difficulty, speed, accent, browserVoice }) {
    this.setState('connecting');
    this.silenceMs = SILENCE_MS[difficulty] || SILENCE_MS.medium;
    this.rate = speed || 1;
    this.lang = accent || 'en-US';
    this.voices = 'speechSynthesis' in window ? await loadVoices() : [];
    this.voice = pickVoice(this.voices, this.lang, browserVoice);

    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      this.micMeter = new LevelMeter(this.ctx, this.mic);
    } catch (e) {
      this.emit('notice', 'Microphone access was not granted. You can type your replies instead.');
      this.noMic = true;
    }

    if (SR && !this.noMic) this.startRecognition();
    else if (!SR) this.emit('notice', 'This browser has no built-in speech recognition. Use Chrome or Edge, add an OpenAI key, or type your replies.');

    this.active = true;
    const opener = await this.safeReply();
    this.say(opener); // don't wait: the session (and timer) starts while the coach speaks
  }

  // ---------- Recognition ----------
  startRecognition() {
    const rec = (this.rec = new SR());
    rec.lang = this.lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => this.onResult(e);
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        this.recBroken = true;
        this.emit('notice', 'Speech recognition is blocked. Allow microphone access, or type your replies.');
      } else if (e.error === 'network') {
        this.emit('notice', 'Speech recognition needs an internet connection in this browser.');
      }
    };
    rec.onend = () => { this.recRunning = false; if (this.active && !this.muted && !this.recBroken) setTimeout(() => this.safeStartRec(), 200); };
    this.safeStartRec();
  }
  safeStartRec() {
    if (!this.rec || this.recRunning || !this.active && this.state !== 'connecting') return;
    try { this.rec.start(); this.recRunning = true; } catch { /* already started */ }
  }

  onResult(e) {
    if (this.muted) return;
    let interim = '', finalText = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += r[0].transcript; else interim += r[0].transcript;
    }
    const heard = (finalText + ' ' + interim).trim();
    if (!heard) return;

    // While the coach is talking, ignore what is probably the coach's own voice picked up by the mic.
    if (this.speaking) {
      if (this.looksLikeEcho(heard) || words(heard).length < 2) return;
      this.cancelSpeech(true);
    }
    this.handleHeard(finalText.trim(), interim.trim());
  }

  handleHeard(finalText, interim) {
    const now = Date.now();
    if (!this.userStart) {
      this.userStart = Math.max(now - 400, (this.lastCoachStart || 0) + 1);
      this.currentId = `u${++this.turnSeq}`;
      this.setState('user-speaking');
    }
    this.userEnd = now;
    if (finalText) this.pending = (this.pending + ' ' + finalText).trim();
    this.interim = interim;
    this.emit('caption', { id: this.currentId, role: 'user', text: (this.pending + ' ' + this.interim).trim(), final: false });
    clearTimeout(this.silenceTimer);
    // Commit the turn after a natural pause. Wait longer while words are still interim.
    this.silenceTimer = setTimeout(() => this.commitUserTurn(), this.interim ? this.silenceMs + 700 : this.silenceMs);
  }

  looksLikeEcho(text) {
    const said = new Set(words(this.currentCoachText || ''));
    const w = words(text);
    if (!w.length) return true;
    const overlap = w.filter((x) => said.has(x)).length / w.length;
    return overlap >= 0.6;
  }

  async commitUserTurn() {
    const text = (this.pending + ' ' + this.interim).trim();
    if (!text) return;
    const turn = { id: this.currentId, role: 'user', text, start: this.userStart, end: this.userEnd || Date.now() };
    if (this.nextTyped) { turn.typed = true; this.nextTyped = false; }
    this.pending = ''; this.interim = ''; this.userStart = null; this.userEnd = null;
    this.emit('caption', { id: turn.id, role: 'user', text, final: true });
    this.emit('turn', turn);
    this.history.push({ role: 'user', text });
    await this.respond();
  }

  async respond() {
    if (!this.active) return;
    this.setState('thinking');
    const reply = await this.safeReply();
    if (!this.active || this.userStart) return; // user started talking again meanwhile; drop this reply
    await this.say(reply);
  }

  async safeReply() {
    try { return await this.getReply(this.history, { wrapUp: this.wrapUp }); }
    catch (e) { console.warn(e); return 'Sorry, could you say that again?'; }
  }

  // ---------- Speech synthesis ----------
  say(text) {
    return new Promise((resolve) => {
      const id = `c${++this.turnSeq}`;
      const start = Date.now();
      this.history.push({ role: 'coach', text });
      this.currentCoachText = text;
      this.currentCoach = { id, text, start };
      this.lastCoachStart = start;
      let done = false;
      let spoken = 0; // characters spoken so far, for this utterance only
      const finish = () => {
        if (done) return;
        done = true;
        const isCurrent = this.currentCoach?.id === id;
        const cutAt = this.cutTimes.get(id);
        const interrupted = !!cutAt;
        const spokenText = interrupted && spoken ? text.slice(0, spoken).trim() + '…' : text;
        this.emit('caption', { id, role: 'coach', text: spokenText, final: true });
        this.emit('turn', { id, role: 'coach', text: spokenText, start, end: cutAt || Date.now(), interrupted });
        if (isCurrent) {
          this.speaking = false;
          this.currentCoach = null;
          if (this.active && !this.userStart) this.setState(this.muted ? 'muted' : 'listening');
        }
        resolve();
      };
      if (!('speechSynthesis' in window) || this.paused) {
        this.emit('caption', { id, role: 'coach', text, final: false });
        return finish();
      }
      const u = new SpeechSynthesisUtterance(text);
      if (this.voice) u.voice = this.voice;
      u.lang = this.voice?.lang || this.lang;
      u.rate = this.rate;
      this.emit('caption', { id, role: 'coach', text: '', final: false });
      u.onstart = () => { if (this.currentCoach?.id === id) { this.speaking = true; this.setState('coach-speaking'); } };
      u.onboundary = (e) => {
        if (done) return;
        spoken = e.charIndex + (e.charLength || 0);
        const shown = text.slice(0, text.indexOf(' ', e.charIndex + 1) === -1 ? text.length : text.indexOf(' ', e.charIndex + 1));
        this.emit('caption', { id, role: 'coach', text: shown, final: false });
      };
      u.onend = finish;
      u.onerror = finish;
      this._finishCurrent = finish;
      this.speaking = true;
      this.setState('coach-speaking');
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
      // Safety net for browsers that never fire onend.
      setTimeout(() => { if (this.currentCoach?.id === id && !speechSynthesis.speaking) finish(); }, Math.max(4000, text.length * 120 / this.rate));
    });
  }

  cancelSpeech(countAsInterruption) {
    if (!this.speaking || !this.currentCoach) return;
    if (countAsInterruption) this.interruptions++;
    this.cutTimes.set(this.currentCoach.id, Date.now());
    const finish = this._finishCurrent;
    speechSynthesis.cancel();
    finish?.(); // record the cut-off line right away rather than waiting for onend
    this.speaking = false;
  }

  levels() {
    const mic = this.micMeter && !this.muted ? this.micMeter.level() : 0;
    const coach = this.speaking ? 0.25 + 0.2 * Math.abs(Math.sin(performance.now() / 140)) : 0;
    return { mic, coach };
  }

  // Typed reply, also used by the test hook (window.clearspeak.say).
  // { typed: true } marks keyboard input so it is excluded from speaking-pace metrics.
  async sendText(text, { typed = false } = {}) {
    if (this.speaking) this.cancelSpeech(true);
    clearTimeout(this.silenceTimer);
    const now = Date.now();
    if (!this.userStart) {
      this.currentId = `u${++this.turnSeq}`;
      // Estimate when this utterance began, but never before the coach's latest line started.
      this.userStart = Math.max(now - Math.max(1500, words(text).length * 400), (this.lastCoachStart || 0) + 1);
    }
    this.pending = (this.pending + ' ' + text).trim();
    this.interim = '';
    this.userEnd = now;
    this.nextTyped = typed;
    await this.commitUserTurn();
  }

  note() { this.wrapUp = true; }
  interrupt() { this.cancelSpeech(true); }

  setMuted(m) {
    this.muted = m;
    this.mic?.getAudioTracks().forEach((t) => { t.enabled = !m; });
    if (m) { try { this.rec?.stop(); } catch {} this.setState('muted'); }
    else { this.safeStartRec(); this.setState(this.speaking ? 'coach-speaking' : 'listening'); }
  }
  setPaused(p) {
    this.paused = p;
    if (p) { this.cancelSpeech(false); }
    this.setMuted(p);
  }

  setState(s) { if (s !== this.state) { this.state = s; this.emit('state', s); } }
  getStreams() { return { mic: this.mic, remote: null }; }

  stop() {
    this.active = false;
    clearTimeout(this.silenceTimer);
    if (this.currentCoach) this.cancelSpeech(false);
    try { speechSynthesis.cancel(); } catch {}
    try { this.rec?.abort(); } catch {}
    this.mic?.getTracks().forEach((t) => t.stop());
    this.micMeter?.disconnect();
    setTimeout(() => this.ctx?.close().catch(() => {}), 200);
    this.setState('ended');
  }
}
