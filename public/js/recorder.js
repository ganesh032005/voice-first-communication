// Optional local audio recording (off by default). Mixes the user's mic with the coach's voice when available.
// The recording is stored only in this browser's IndexedDB.
export class SessionRecorder {
  constructor() { this.chunks = []; this.sources = []; }

  start(micStream) {
    if (!micStream || !window.MediaRecorder) return false;
    this.ctx = new AudioContext();
    this.dest = this.ctx.createMediaStreamDestination();
    this.add(micStream);
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
    this.rec = new MediaRecorder(this.dest.stream, type ? { mimeType: type } : undefined);
    this.rec.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
    this.rec.start(1000);
    return true;
  }

  add(stream) {
    if (!this.ctx || !stream) return;
    const src = this.ctx.createMediaStreamSource(stream);
    src.connect(this.dest);
    this.sources.push(src);
  }

  stop() {
    return new Promise((resolve) => {
      if (!this.rec || this.rec.state === 'inactive') return resolve(null);
      this.rec.onstop = () => {
        const blob = this.chunks.length ? new Blob(this.chunks, { type: this.rec.mimeType || 'audio/webm' }) : null;
        this.sources.forEach((s) => { try { s.disconnect(); } catch {} });
        this.ctx.close().catch(() => {});
        resolve(blob);
      };
      this.rec.stop();
    });
  }
}
