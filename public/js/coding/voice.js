// Voice for the coding round: the interviewer speaks, and the candidate's talk is written down as they think aloud.
// Unlike the interview, nobody waits for a pause to reply: the candidate talks while they work, and presses buttons to move on.
import { Emitter } from '../util.js';
import { loadVoices, pickVoice, splitForSpeech } from '../voice-browser.js';

const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
const join = (a, b) => [a, b].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();

export class Dictation extends Emitter {
  constructor({ lang = 'en-US', local = false } = {}) {
    super();
    Object.assign(this, { lang, local, text: '', interim: '', active: false, held: false, errors: 0 });
    this.supported = !!SR;
  }
  get full() { return join(this.text, this.interim); }

  start() {
    if (!SR || this.active) return;
    this.active = true;
    this.listen();
  }
  listen() {
    if (!this.active || this.held || this.rec) return;
    const rec = (this.rec = new SR());
    rec.lang = this.lang;
    rec.continuous = true;
    rec.interimResults = true;
    if (this.local) rec.processLocally = true;
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) this.text = join(this.text, r[0].transcript); else interim = join(interim, r[0].transcript);
      }
      this.interim = interim;
      this.errors = 0;
      this.emit('text', this.full);
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { this.active = false; this.emit('lost', 'Speech recognition is blocked. Allow microphone access, or type instead.'); }
      else if (e.error === 'network' || e.error === 'audio-capture' || e.error === 'language-not-supported') {
        if (++this.errors >= 4 || e.error === 'language-not-supported') { this.active = false; this.emit('lost', e.error === 'network' ? 'Speech recognition can\'t reach its online service. You can type instead.' : 'The microphone isn\'t working for speech recognition. You can type instead.'); }
      }
    };
    rec.onend = () => {
      this.rec = null;
      if (this.interim) { this.text = join(this.text, this.interim); this.interim = ''; }
      if (this.active && !this.held) setTimeout(() => this.listen(), Math.min(4000, 250 * 2 ** this.errors));
    };
    try { rec.start(); } catch { this.rec = null; }
  }
  // While the interviewer speaks, so it doesn't write down its own voice.
  hold(on) {
    this.held = on;
    if (on) { try { this.rec?.stop(); } catch {} } else this.listen();
  }
  // Starts a new piece of text (the next answer), and gives back the one so far.
  take() {
    const t = this.full;
    this.text = ''; this.interim = '';
    this.emit('text', '');
    return t;
  }
  stop() { this.active = false; try { this.rec?.abort(); } catch {} this.rec = null; }
}

export class Speaker {
  constructor({ accent = 'en-US', rate = 1, browserVoice = '' } = {}) {
    Object.assign(this, { accent, rate, browserVoice, voice: null, ready: null, seq: 0 });
    this.supported = 'speechSynthesis' in globalThis;
  }
  // Resolves when the line has been said, or cut short by cancel() or a newer line.
  async say(text, onStart) {
    const seq = ++this.seq;
    if (!this.supported || !text) return;
    this.ready ||= loadVoices().then((v) => { this.voice = pickVoice(v, this.accent, this.browserVoice); });
    await this.ready;
    if (seq !== this.seq) return;
    speechSynthesis.cancel();
    onStart?.();
    for (const part of splitForSpeech(text)) {
      if (seq !== this.seq) break;
      await new Promise((resolve) => {
        const u = new SpeechSynthesisUtterance(part);
        if (this.voice) u.voice = this.voice;
        u.lang = this.voice?.lang || this.accent;
        u.rate = this.rate;
        const guard = setTimeout(resolve, 2000 + part.length * 120); // some browsers never fire onend
        u.onend = u.onerror = () => { clearTimeout(guard); resolve(); };
        speechSynthesis.speak(u);
      });
    }
  }
  cancel() {
    this.seq++;
    if (this.supported) speechSynthesis.cancel();
  }
}
