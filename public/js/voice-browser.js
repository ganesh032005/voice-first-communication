// Free voice engine: the browser's own speech recognition and speech synthesis.
// Same event interface as RealtimeEngine.
//
// Extra events: spoken() after a reply has been said, silence({ ms } | null) while waiting for a pause to end the turn,
// recognition-lost() when speech recognition can't be used, or doesn't return any words.
import { Emitter, LevelMeter } from './util.js';
import { words } from './metrics.js';

const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
const UA = globalThis.navigator?.userAgent || '';
const ANDROID = /Android/i.test(UA);
const APPLE = /iP(hone|ad|od)/i.test(UA) || (/Safari/i.test(UA) && !/Chrome|Chromium|Edg/i.test(UA));
const SILENCE_MS = { easy: 1800, medium: 1200, hard: 850 };
// Interview answers contain thinking pauses, so the wait is much longer than in small talk.
export const PATIENCE_MS = { quick: 1500, normal: 2100, relaxed: 4200 };

export const browserSpeechSupport = () => ({ recognition: !!SR, synthesis: 'speechSynthesis' in window });

// Recent versions of Chrome can also recognise speech on the computer itself, after one download. Then the sound never
// leaves the computer, and no internet is needed. Gives 'available', 'downloadable', 'downloading' or 'unavailable'.
const onThisComputer = (lang) => ({ langs: [lang], processLocally: true });
export async function localSpeech(lang) {
  if (!SR?.available || !SR.install || !('processLocally' in SR.prototype)) return 'unavailable';
  try { return await SR.available(onThisComputer(lang)); } catch { return 'unavailable'; }
}
export async function downloadLocalSpeech(lang) {
  try {
    if (await localSpeech(lang) !== 'available') await SR.install(onThisComputer(lang));
    return await localSpeech(lang) === 'available';
  } catch { return false; }
}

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

const UNFINISHED = /\b(and|but|so|because|or|then|like|also|um+|uh+|er|the|a|an|to|of|for|in|on|at|with|that|which|when|where|if|my|our|i|we|was|were|is|are|it's|i'm|basically|actually)$/i;

// How long to wait before treating a pause as the end of the answer.
export function pauseAllowance(text, base) {
  const n = words(text).length;
  let ms = base;
  if (n < 6) ms += 1000;                                                // just getting started
  if (UNFINISHED.test(String(text).trim().replace(/[.,…\s]+$/, ''))) ms += 1800; // stopped mid-sentence
  return ms;
}

// Long utterances stall in some browsers, so speech is queued in sentence-sized pieces.
export function splitForSpeech(text, max = 220) {
  const pieces = [];
  const re = /[^.!?…]+[.!?…]*["'”’)]*\s*/g;
  let m;
  while ((m = re.exec(text))) {
    let part = m[0], at = m.index;
    while (part.length > max) {
      let cut = part.lastIndexOf(', ', max);
      if (cut < 40) cut = part.lastIndexOf(' ', max);
      if (cut < 1) cut = max;
      pieces.push({ text: part.slice(0, cut + 1), at });
      part = part.slice(cut + 1); at += cut + 1;
    }
    if (part.trim()) pieces.push({ text: part, at });
  }
  return pieces.length ? pieces : [{ text, at: 0 }];
}

const NOT_READY = 'Speech recognition on this computer isn\'t downloaded for your English yet. You can get it in Settings. For now, type your replies.';
const SWITCH = 'You can type your replies now. Next time, choose "This computer" for speech recognition in Settings.';
const join = (a, b) => `${a} ${b}`.replace(/\s+/g, ' ').trim();

// A short check before an interview: does the microphone work, and does this browser turn speech into words?
// result: 'words', 'sound' (something was heard, but no words came back), 'silence', 'blocked' or 'missing' (not downloaded).
export async function hearingTest({ lang, local = false, signal, onLevel, onWords, ms = 9000 }) {
  let stream, ctx, meterTimer, timer, rec, peak = 0, text = '', blocked = false, missing = false;
  try {
    if (!(ANDROID && SR)) { // Android can't share the microphone with speech recognition
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const meter = new LevelMeter(ctx, stream);
      meterTimer = setInterval(() => { const l = meter.level(); peak = Math.max(peak, l); onLevel?.(l); }, 60);
    }
    if (!signal?.aborted) await new Promise((resolve) => {
      signal?.addEventListener('abort', resolve, { once: true });
      timer = setTimeout(resolve, SR ? ms : 4000);
      if (!SR) return;
      rec = new SR();
      rec.lang = lang; rec.interimResults = true; rec.continuous = false;
      if (local) rec.processLocally = true;
      rec.onresult = (e) => {
        text = [...e.results].reduce((t, r) => join(t, r[0].transcript), '');
        if (text) onWords?.(text);
        if (e.results[e.results.length - 1].isFinal) resolve();
      };
      rec.onerror = (e) => {
        blocked = e.error === 'not-allowed' || e.error === 'service-not-allowed';
        missing = local && e.error === 'language-not-supported';
        if (blocked || missing) resolve();
      };
      rec.start();
    });
  } catch { blocked = true; } finally {
    clearTimeout(timer); clearInterval(meterTimer);
    if (rec) { rec.onresult = rec.onerror = null; try { rec.abort(); } catch {} }
    stream?.getTracks().forEach((t) => t.stop());
    ctx?.close().catch(() => {});
  }
  return { text, result: text ? 'words' : blocked ? 'blocked' : missing ? 'missing' : peak > 0.08 ? 'sound' : 'silence' };
}
export const hearingMessage = ({ result, text }, { local = false, canSwitch = false } = {}) => ({
  words: `Ready. We heard: “${text}”`,
  sound: !SR ? 'Your microphone works.' : `Your microphone works, but no words came back. ${local ? 'Try again and speak a little louder.' : canSwitch
    ? 'Your browser\'s online speech service isn\'t answering.' : 'Check your internet connection, and use Chrome or Edge.'} You can also type your answers.`,
  silence: 'We could barely hear you. Check your microphone, or move closer.',
  blocked: 'Microphone access is blocked. Allow it in the address bar.',
  missing: 'Speech recognition on this computer isn\'t downloaded for your English yet.',
}[result]);

export class BrowserEngine extends Emitter {
  // getReply(history, { wrapUp }) resolves to a string, or to { text, commit } where commit() runs only if the line is spoken.
  // halfDuplex: stop listening while the coach talks. No voice interruptions, but the coach can never hear itself.
  // isCommand(text): short requests ("repeat that") that should be answered without the usual wait.
  // filler(): a word or two, such as "I see.", said when a reply takes a moment. Not part of the conversation's record.
  constructor({ getReply, halfDuplex = false, isCommand = null, filler = null }) {
    super();
    this.kind = 'browser';
    this.getReply = getReply;
    this.halfDuplex = halfDuplex;
    this.isCommand = isCommand;
    this.filler = filler;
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
    this.replySeq = 0;
    this.finalSeen = 0;
    this.recErrors = 0;
    this.soundMs = 0;               // sound heard while listening, without a single word coming back
    this.quietMs = 0;
    this.deafRestarts = 0;
    this.wrapUp = false;
    this.cutTimes = new Map();
  }

  // local: recognise speech on this computer only. It never falls back to the online service, because the user chose privacy.
  async start({ difficulty, speed, accent, lang, local = false, browserVoice, silenceMs }) {
    this.setState('connecting');
    this.silenceMs = silenceMs || SILENCE_MS[difficulty] || SILENCE_MS.medium;
    this.rate = speed || 1;
    this.accent = accent || 'en-US';
    this.lang = lang || this.accent; // the user's English, for recognition
    this.local = local;
    if (APPLE && 'speechSynthesis' in window) {
      // Safari only allows speech later on if something is spoken during the tap itself.
      const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u);
    }
    this.voices = 'speechSynthesis' in window ? await loadVoices() : [];
    this.voice = pickVoice(this.voices, this.accent, browserVoice);

    // On Android the microphone can't be shared between recording and speech recognition; recognition matters more.
    if (!(ANDROID && SR)) {
      try {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        this.micMeter = new LevelMeter(this.ctx, this.mic);
      } catch (e) {
        if (!this.stopped) this.emit('notice', e?.name === 'NotFoundError' ? 'No microphone was found. You can type your replies instead.' : 'Microphone access was not granted. You can type your replies instead.');
        this.noMic = true;
      }
    }

    const localState = SR && !this.noMic ? await localSpeech(this.lang) : 'unavailable';
    // The user can leave while the microphone prompt is still open. Don't start talking or keep the microphone on then.
    if (this.stopped) { this.release(); return; }
    this.active = true;
    this.canSwitch = !local && localState !== 'unavailable';
    if (local && !this.noMic && localState !== 'available') this.loseRecognition(NOT_READY);
    if (SR && !this.noMic) { this.startRecognition(); if (this.micMeter) this.watch = setInterval(() => this.checkHearing(), 500); }
    else if (!SR) this.emit('notice', 'This browser has no built-in speech recognition. Use Chrome or Edge to answer by voice, or type your replies.');

    const opener = await this.safeReply();
    if (this.stopped) return;
    // Don't wait for the speech: the session (and timer) starts while the coach speaks.
    this.deliver(opener, ++this.replySeq);
  }

  // ---------- Recognition ----------
  startRecognition() {
    const rec = (this.rec = new SR());
    rec.lang = this.lang;
    rec.continuous = !ANDROID;       // continuous mode repeats results on Android
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    if (this.local) rec.processLocally = true;
    rec.onresult = (e) => this.onResult(e);
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') this.loseRecognition('Speech recognition is blocked. Allow microphone access, or type your replies.');
      else if (e.error === 'language-not-supported' && this.local) this.loseRecognition(NOT_READY);
      else if (e.error === 'network' || e.error === 'audio-capture') {
        this.recErrors++;
        if (this.recErrors >= 4) this.loseRecognition(e.error === 'network' ? `Speech recognition can't reach its online service. ${this.canSwitch ? SWITCH : 'Check your internet connection, or type your replies.'}` : 'The microphone stopped working. Check it, or type your replies.');
        else if (this.recErrors === 1 && e.error === 'network') this.emit('notice', 'Speech recognition needs an internet connection in this browser. Trying again…');
      }
    };
    rec.onend = () => {
      this.recRunning = false;
      // Recognition stops by itself now and then. Keep what was heard so far.
      if (this.interim) { this.pending = join(this.pending, this.interim); this.interim = ''; }
      if (this.canListen()) setTimeout(() => this.safeStartRec(), Math.min(4000, 200 * 2 ** this.recErrors));
    };
    this.safeStartRec();
  }
  // Without this, someone could talk for minutes while the online speech service returns nothing at all.
  checkHearing() {
    if (!this.recRunning || this.recBroken || this.userStart || this.state !== 'listening') { this.soundMs = this.quietMs = 0; return; }
    if (this.micMeter.level() > 0.12) this.soundMs += 500; else this.quietMs += 500;
    if (this.soundMs >= 4000) {
      this.soundMs = 0;
      if (++this.deafRestarts === 2) {
        this.emit('notice', `We can hear you, but no words are coming back. ${this.canSwitch ? SWITCH : this.local ? 'Speak a little louder, or type your answer below.' : 'Check your internet connection, and use Chrome or Edge. You can type your answer below.'}`);
        this.emit('recognition-lost');
      }
      try { this.rec.abort(); } catch {} // starts again by itself, which clears a stuck connection
    } else if (this.quietMs >= 25_000 && !this.quietTold) {
      this.quietTold = true;
      this.emit('notice', 'We can\'t hear anything yet. If you\'re speaking, check which microphone your browser is using.');
    }
  }
  loseRecognition(message) {
    if (this.recBroken) return;
    this.recBroken = true;
    this.emit('notice', message);
    this.emit('recognition-lost');
  }
  canListen() { return this.active && !this.muted && !this.held && !this.recBroken; }
  safeStartRec() {
    if (!this.rec || this.recRunning || !this.canListen()) return;
    try { this.finalSeen = 0; this.discard = false; this.rec.start(); this.recRunning = true; } catch { /* already started */ }
  }
  holdRec(on) {
    if (!this.halfDuplex || this.held === on) return;
    this.held = on;
    if (on) { try { this.rec?.abort(); } catch {} } else setTimeout(() => this.safeStartRec(), 120);
  }

  onResult(e) {
    if (this.muted || this.held || this.discard) return;
    this.recErrors = 0;
    let interim = '', finalText = '';
    for (let i = 0; i < e.results.length; i++) {
      const r = e.results[i];
      if (!r.isFinal) interim = join(interim, r[0].transcript);
      else if (i >= this.finalSeen) { finalText = join(finalText, r[0].transcript); this.finalSeen = i + 1; }
    }
    const heard = join(finalText, interim);
    if (!heard) return;
    this.deafRestarts = this.soundMs = this.quietMs = 0;

    // Ignore what is probably the coach's own voice picked up by the mic, also just after it stops talking.
    const justSpoke = Date.now() - (this.lastCoachEnd || 0) < 2500;
    if (this.speaking) {
      if (this.looksLikeEcho(heard) || words(heard).length < 2) return;
      this.cancelSpeech(true);
    } else if (justSpoke && !this.userStart && words(heard).length >= 3 && this.looksLikeEcho(heard)) return;
    this.handleHeard(finalText, interim);
  }

  handleHeard(finalText, interim) {
    const now = Date.now();
    if (!this.userStart) {
      this.userStart = Math.max(now - 400, (this.lastCoachStart || 0) + 1);
      this.currentId = `u${++this.turnSeq}`;
      this.setState('user-speaking');
    }
    this.userEnd = now;
    if (finalText) this.pending = join(this.pending, finalText);
    this.interim = interim;
    this.emit('caption', { id: this.currentId, role: 'user', text: join(this.pending, this.interim), final: false });
    this.armSilence();
  }

  // Ends the turn after a natural pause. Waits longer while words are still being recognised.
  armSilence() {
    clearTimeout(this.silenceTimer);
    const text = join(this.pending, this.interim);
    if (!text) return;
    let ms = this.silenceMs;
    if (this.finishAsked && Date.now() - this.finishAsked < 4000) ms = 500;
    else if (this.isCommand?.(text)) ms = 1000;
    else { if (this.isCommand) ms = pauseAllowance(text, ms); if (this.interim) ms += 700; }
    this.extensions = 0;
    this.emit('silence', { ms });
    this.silenceTimer = setTimeout(() => this.onSilence(), ms);
  }
  onSilence() {
    // Recognition can lag behind on slow connections: if there is still sound, wait a little longer.
    if (this.micMeter && this.extensions < 4 && this.micMeter.level() > 0.15) {
      this.extensions++;
      this.silenceTimer = setTimeout(() => this.onSilence(), 700);
      return;
    }
    this.commitUserTurn();
  }

  // "I'm done": end the turn now. If the last words are still being recognised, end it as soon as they arrive.
  finishTurn() {
    if (join(this.pending, this.interim)) { this.commitUserTurn(); return true; }
    this.finishAsked = Date.now();
    return false;
  }

  looksLikeEcho(text) {
    const said = new Set(words(this.currentCoachText || ''));
    const w = words(text);
    if (!w.length) return true;
    const overlap = w.filter((x) => said.has(x)).length / w.length;
    return overlap >= 0.6;
  }

  takeUserTurn() {
    clearTimeout(this.silenceTimer);
    this.emit('silence', null);
    const text = join(this.pending, this.interim);
    if (!text) return null;
    const turn = { id: this.currentId, role: 'user', text, start: this.userStart, end: this.userEnd || Date.now() };
    if (this.nextTyped) { turn.typed = true; this.nextTyped = false; }
    // The final version of words that were still interim would arrive later and look like new speech.
    if (this.interim && this.recRunning) { this.discard = true; try { this.rec.abort(); } catch {} }
    this.pending = ''; this.interim = ''; this.userStart = null; this.userEnd = null; this.finishAsked = 0;
    this.emit('caption', { id: turn.id, role: 'user', text, final: true });
    this.emit('turn', turn);
    this.history.push({ role: 'user', text });
    return turn;
  }

  async commitUserTurn() { if (this.takeUserTurn()) await this.respond(); }

  async respond() {
    if (!this.active) return;
    const seq = ++this.replySeq;
    this.setState('thinking');
    const reply = await this.whileWaiting(this.safeReply(), seq);
    // The user started talking again, or a newer reply is on its way: drop this one.
    if (!this.active || this.userStart || seq !== this.replySeq) return;
    await this.deliver(reply, seq);
  }

  async whileWaiting(reply, seq) {
    let murmur = null;
    const timer = this.filler ? setTimeout(() => {
      if (this.active && !this.userStart && !this.paused && seq === this.replySeq) murmur = this.murmur(this.filler());
    }, 600) : 0;
    const result = await reply;
    clearTimeout(timer);
    await murmur;
    return result;
  }
  murmur(text) {
    if (!text || !('speechSynthesis' in window)) return null;
    return new Promise((resolve) => {
      let over = false;
      const end = () => { if (over) return; over = true; clearTimeout(guard); this.lastCoachEnd = Date.now(); this.holdRec(false); resolve(); };
      const guard = setTimeout(end, 2500);
      const u = (this.murmuring = new SpeechSynthesisUtterance(text));
      if (this.voice) u.voice = this.voice;
      u.lang = this.voice?.lang || this.accent;
      u.rate = this.rate;
      u.onend = u.onerror = end;
      this.holdRec(true);
      speechSynthesis.speak(u);
    });
  }

  async deliver(reply, seq) {
    const { text, commit } = typeof reply === 'string' ? { text: reply } : reply;
    commit?.();
    if (text) await this.say(text);
    if (this.active && seq === this.replySeq) this.emit('spoken');
  }

  async safeReply() {
    try { return await this.getReply(this.history, { wrapUp: this.wrapUp }); }
    catch (e) { console.warn(e); return 'Sorry, could you say that again?'; }
  }

  // ---------- Speech synthesis ----------
  // again: repeat a line that is already in the conversation, without recording it twice.
  say(text, { again = false } = {}) {
    if (this.speaking) this.cancelSpeech(false);
    return new Promise((resolve) => {
      const id = again && this.lastCoachId ? this.lastCoachId : `c${++this.turnSeq}`;
      this.lastCoachId = id;
      const start = Date.now();
      if (!again) this.history.push({ role: 'coach', text });
      this.currentCoachText = text;
      this.lastCoachStart = start;
      const line = (this.currentCoach = { id, text, start });
      let done = false;
      let spoken = 0; // characters spoken so far
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(line.guard);
        this.lastCoachEnd = Date.now();
        const cutAt = this.cutTimes.get(line);
        const interrupted = !!cutAt && !this.paused;
        const spokenText = interrupted && spoken ? `${text.slice(0, spoken).trim()}…` : text;
        if (!again) {
          this.emit('caption', { id, role: 'coach', text: spokenText, final: true });
          this.emit('turn', { id, role: 'coach', text: spokenText, start, end: cutAt || Date.now(), ...(interrupted ? { interrupted } : {}) });
        }
        if (this.currentCoach === line) {
          this.speaking = false;
          this.currentCoach = null;
          if (this.active && !this.userStart) this.setState(this.muted ? 'muted' : 'listening');
          this.holdRec(false);
        }
        resolve();
      };
      if (this.paused) { this.toResume = text; return finish(); } // said when the session resumes
      if (!('speechSynthesis' in window)) return finish();

      const show = (chars) => { spoken = Math.max(spoken, chars); if (!again) this.emit('caption', { id, role: 'coach', text: text.slice(0, spoken).trim(), final: false }); };
      const pieces = splitForSpeech(text);
      const speakPiece = (i) => {
        if (done) return;
        if (i >= pieces.length) return finish();
        const { text: part, at } = pieces[i];
        const u = new SpeechSynthesisUtterance(part);
        line.utterance = u; // keeps it alive; Chrome can drop events of a collected utterance
        if (this.voice) u.voice = this.voice;
        u.lang = this.voice?.lang || this.accent;
        u.rate = this.rate;
        let moved = false;
        const next = () => { if (moved || done) return; moved = true; clearTimeout(line.guard); show(at + part.length); speakPiece(i + 1); };
        u.onboundary = (e) => { if (!done && !moved) { const end = part.indexOf(' ', e.charIndex + 1); show(at + (end === -1 ? part.length : end)); } };
        u.onend = next;
        u.onerror = next;
        // Safety net for browsers that never fire onend.
        line.guard = setTimeout(next, Math.max(3500, (part.length * 130) / this.rate + 1500));
        speechSynthesis.speak(u);
      };
      this.speaking = true;
      this.holdRec(true);
      this.setState('coach-speaking');
      this._finishCurrent = finish;
      if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
      if (speechSynthesis.paused) speechSynthesis.resume();
      show(0);
      speakPiece(0);
    });
  }

  // Says something again without adding a turn (the Repeat button).
  repeat(text) {
    clearTimeout(this.silenceTimer);
    this.emit('silence', null);
    return this.say(text, { again: true }).then(() => { if (this.userStart) { this.setState('user-speaking'); this.armSilence(); } });
  }

  cancelSpeech(countAsInterruption) {
    if (!this.speaking || !this.currentCoach) return;
    if (countAsInterruption) this.interruptions++;
    this.cutTimes.set(this.currentCoach, Date.now());
    const finish = this._finishCurrent;
    speechSynthesis.cancel();
    finish?.(); // record the cut-off line right away rather than waiting for onend
    this.speaking = false;
  }

  levels() {
    const mic = this.micMeter && !this.muted && !this.held ? this.micMeter.level() : 0;
    const coach = this.speaking ? 0.25 + 0.2 * Math.abs(Math.sin(performance.now() / 140)) : 0;
    return { mic, coach };
  }

  // Milliseconds the user has been speaking in the current, unfinished turn.
  currentTurnMs() { return this.userStart ? Math.max(0, (this.userEnd || Date.now()) - this.userStart) : 0; }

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
    this.pending = join(this.pending, text);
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
    else { this.safeStartRec(); this.setState(this.speaking ? 'coach-speaking' : this.userStart ? 'user-speaking' : 'listening'); }
  }
  setPaused(p) {
    if (p === this.paused) return;
    this.paused = p;
    if (p) {
      this.pausedAt = Date.now();
      clearTimeout(this.silenceTimer);
      this.emit('silence', null);
      if (this.currentCoach) this.toResume = this.currentCoach.text;
      this.cancelSpeech(false);
      this.setMuted(true);
    } else {
      // Time spent paused is not speaking time.
      if (this.userStart) { const gap = Date.now() - this.pausedAt; this.userStart += gap; this.userEnd = (this.userEnd || Date.now()) + gap; }
      this.setMuted(false);
      const line = this.toResume;
      this.toResume = null;
      if (line) this.say(line, { again: true });
      else if (this.userStart) this.armSilence();
    }
  }

  setState(s) { if (s !== this.state) { this.state = s; this.emit('state', s); } }
  getStreams() { return { mic: this.mic, remote: null }; }

  stop() {
    this.takeUserTurn(); // keep an answer that was still in progress
    this.stopped = true;
    this.active = false;
    this.replySeq++;
    clearTimeout(this.silenceTimer);
    clearInterval(this.watch);
    if (this.currentCoach) this.cancelSpeech(false);
    try { speechSynthesis.cancel(); } catch {}
    try { this.rec?.abort(); } catch {}
    this.release();
    this.setState('ended');
  }
  release() {
    this.mic?.getTracks().forEach((t) => t.stop());
    this.micMeter?.disconnect();
    setTimeout(() => this.ctx?.close().catch(() => {}), 200);
  }
}
