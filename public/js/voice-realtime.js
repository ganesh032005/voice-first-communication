// Speech-to-speech conversation over WebRTC with the OpenAI Realtime API.
// The browser never sees the API key: the SDP offer goes to our server, which relays it.
//
// Events: state(string), caption({id, role, text, final}), turn({role, text, start, end}), notice(string), error(string)
import { Emitter, LevelMeter } from './util.js';

const COACH_ACTIVE_LEVEL = 0.04;

export class RealtimeEngine extends Emitter {
  constructor() {
    super();
    this.kind = 'realtime';
    this.interruptions = 0;
    this.userItems = new Map();      // item_id -> { start, end, text }
    this.coachResp = new Map();      // response/item id -> { start, end, text }
    this.lastCoachAudioAt = 0;
    this.coachAudible = false;
    this.muted = false;
    this.state = 'idle';
  }

  async start({ instructions, voice, speed, difficulty, language }) {
    this.setState('connecting');
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (this.state === 'ended') { this.stop(); return; } // the user left while the microphone prompt was open
    this.micMeter = new LevelMeter(this.ctx, this.mic);

    const pc = (this.pc = new RTCPeerConnection());
    this.audioEl = document.createElement('audio');
    this.audioEl.autoplay = true;
    pc.ontrack = (e) => {
      this.remoteStream = e.streams[0];
      this.audioEl.srcObject = this.remoteStream;
      this.coachMeter = new LevelMeter(this.ctx, this.remoteStream);
      this.emit('remote-stream', this.remoteStream);
    };
    pc.onconnectionstatechange = () => {
      if (['failed', 'disconnected'].includes(pc.connectionState) && this.state !== 'ended') {
        this.emit('error', 'The voice connection dropped. Your conversation so far has been kept.');
      }
    };
    pc.addTrack(this.mic.getAudioTracks()[0], this.mic);

    this.dc = pc.createDataChannel('oai-events');
    this.dc.onmessage = (e) => { try { this.handle(JSON.parse(e.data)); } catch (err) { console.warn('bad event', err); } };
    this.dc.onopen = () => {
      // Ask the coach to open the conversation in character.
      this.send({ type: 'response.create' });
      this.setState('thinking');
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const r = await fetch('/api/session', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sdp: offer.sdp, options: { instructions, voice, speed, difficulty, language } }),
    });
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      throw new Error(err.message || `Could not start the voice session (HTTP ${r.status}).`);
    }
    await pc.setRemoteDescription({ type: 'answer', sdp: await r.text() });
    this.tick();
  }

  // Watch remote audio to know when the coach is actually audible (more reliable than events alone).
  tick() {
    if (this.state === 'ended') return;
    const now = performance.now();
    if (this.coachMeter) {
      const lvl = this.coachMeter.level();
      if (lvl > COACH_ACTIVE_LEVEL) {
        this.lastCoachAudioAt = Date.now();
        if (!this.coachAudible) { this.coachAudible = true; if (this.state !== 'user-speaking') this.setState('coach-speaking'); }
      } else if (this.coachAudible && Date.now() - this.lastCoachAudioAt > 700) {
        this.coachAudible = false;
        if (this.state === 'coach-speaking') this.setState(this.muted ? 'muted' : 'listening');
      }
    }
    this._raf = requestAnimationFrame(() => this.tick(now));
  }

  levels() {
    return { mic: this.micMeter && !this.muted ? this.micMeter.level() : 0, coach: this.coachMeter ? this.coachMeter.level() : 0 };
  }

  send(obj) { if (this.dc && this.dc.readyState === 'open') this.dc.send(JSON.stringify(obj)); }

  setState(s) { if (s !== this.state) { this.state = s; this.emit('state', s); } }

  handle(ev) {
    switch (ev.type) {
      case 'input_audio_buffer.speech_started': {
        const now = Date.now();
        if (this.coachAudible || now - this.lastCoachAudioAt < 300) {
          this.interruptions++;
          this.finishCoachTurns(this.lastCoachAudioAt || now);
        }
        this.userItems.set(ev.item_id, { start: now, end: null, text: '' });
        this.emit('caption', { id: ev.item_id, role: 'user', text: '', final: false });
        this.setState('user-speaking');
        break;
      }
      case 'input_audio_buffer.speech_stopped': {
        const it = this.userItems.get(ev.item_id); if (it) it.end = Date.now();
        this.setState('thinking');
        break;
      }
      case 'conversation.item.input_audio_transcription.delta': {
        const it = this.userItems.get(ev.item_id) || this.userItems.set(ev.item_id, { start: Date.now(), end: null, text: '' }).get(ev.item_id);
        it.text += ev.delta || '';
        this.emit('caption', { id: ev.item_id, role: 'user', text: it.text, final: false });
        break;
      }
      case 'conversation.item.input_audio_transcription.completed': {
        const it = this.userItems.get(ev.item_id) || { start: Date.now(), end: Date.now() };
        it.text = (ev.transcript || it.text || '').trim();
        this.emit('caption', { id: ev.item_id, role: 'user', text: it.text || '(inaudible)', final: true });
        if (it.text) this.emit('turn', { id: ev.item_id, role: 'user', text: it.text, start: it.start, end: it.end || Date.now() });
        break;
      }
      case 'conversation.item.input_audio_transcription.failed':
        this.emit('caption', { id: ev.item_id, role: 'user', text: '(could not transcribe this part)', final: true });
        break;
      case 'response.output_audio_transcript.delta': {
        const id = ev.item_id || ev.response_id;
        let t = this.coachResp.get(id);
        if (!t) { t = { start: Date.now(), end: null, text: '' }; this.coachResp.set(id, t); }
        t.text += ev.delta || '';
        this.emit('caption', { id, role: 'coach', text: t.text, final: false });
        if (this.state !== 'user-speaking') this.setState('coach-speaking');
        break;
      }
      case 'response.output_audio_transcript.done': {
        const id = ev.item_id || ev.response_id;
        const t = this.coachResp.get(id) || { start: Date.now(), text: '' };
        t.text = (ev.transcript || t.text).trim();
        t.done = true;
        this.emit('caption', { id, role: 'coach', text: t.text, final: true });
        // The audio usually keeps playing after the transcript is done; end time is refined later.
        setTimeout(() => this.finishCoachTurns(), 1500);
        break;
      }
      case 'output_audio_buffer.started': this.setState('coach-speaking'); break;
      case 'output_audio_buffer.stopped': case 'output_audio_buffer.cleared': this.finishCoachTurns(); break;
      case 'response.done':
        if (ev.response?.status === 'failed') {
          const msg = ev.response?.status_details?.error?.message || 'The coach could not respond.';
          this.emit('notice', msg);
        }
        break;
      case 'error':
        console.warn('[realtime error]', ev.error);
        this.emit('notice', ev.error?.message || 'Realtime error');
        break;
      default: break;
    }
  }

  // Emit coach turns whose transcript is complete and whose audio has finished.
  finishCoachTurns(cutAt) {
    for (const [id, t] of this.coachResp) {
      if (t.emitted) continue;
      if (!t.done && !cutAt) continue;
      if (!cutAt && this.coachAudible) { setTimeout(() => this.finishCoachTurns(), 600); return; }
      t.end = cutAt || Math.max(this.lastCoachAudioAt, t.start);
      t.emitted = true;
      if (t.text) this.emit('turn', { id, role: 'coach', text: t.text + (cutAt && !t.done ? '…' : ''), start: t.start, end: t.end, interrupted: !!cutAt });
    }
  }

  // Private hint to the model, e.g. "time is almost up". Does not trigger a reply on its own.
  note(text) {
    this.send({ type: 'conversation.item.create', item: { type: 'message', role: 'system', content: [{ type: 'input_text', text }] } });
  }

  // Typed reply (accessibility option): added as a user message, then the coach responds.
  sendText(text) {
    const id = `typed-${Date.now()}`;
    const now = Date.now();
    this.send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } });
    this.send({ type: 'response.create' });
    this.emit('caption', { id, role: 'user', text, final: true });
    this.emit('turn', { id, role: 'user', text, start: now, end: now, typed: true });
    this.setState('thinking');
  }

  // Stop the coach mid-sentence (tap the orb).
  interrupt() {
    if (!this.coachAudible) return;
    this.send({ type: 'response.cancel' });
    this.send({ type: 'output_audio_buffer.clear' });
    this.interruptions++;
    this.finishCoachTurns(Date.now());
    this.setState('listening');
  }

  setMuted(m) {
    this.muted = m;
    this.mic?.getAudioTracks().forEach((t) => { t.enabled = !m; });
    if (m) this.setState('muted'); else this.setState('listening');
  }

  // Silence coach playback too (pause).
  setPaused(p) {
    this.setMuted(p);
    if (this.audioEl) this.audioEl.muted = p;
    if (p) this.interrupt();
  }

  getStreams() { return { mic: this.mic, remote: this.remoteStream }; }

  stop() {
    this.finishCoachTurns(this.coachAudible ? Date.now() : undefined);
    this.setState('ended');
    cancelAnimationFrame(this._raf);
    try { this.dc?.close(); } catch {}
    try { this.pc?.close(); } catch {}
    this.mic?.getTracks().forEach((t) => t.stop());
    this.micMeter?.disconnect(); this.coachMeter?.disconnect();
    if (this.audioEl) this.audioEl.srcObject = null;
    setTimeout(() => this.ctx?.close().catch(() => {}), 200);
  }
}
