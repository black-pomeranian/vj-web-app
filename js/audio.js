// Microphone capture + analysis: bass/mid/treble levels, beat detection,
// and FFT / waveform data textures for shaders.
export class AudioEngine {
  constructor() {
    this.ready = false;
    this.bass = 0; this.mid = 0; this.treble = 0; this.level = 0;
    this.beat = 0; // 1.0 on beat, decays each frame
    this.fftData = new Uint8Array(64);   // 64 bands for shader texture
    this.waveData = new Uint8Array(256); // waveform for shader texture
    this._bassHistory = new Float32Array(43);
    this._histIdx = 0;
    this._beatCooldown = 0;
  }

  async init() {
    if (this.ready) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    this.micStream = stream; // kept for recording
    this.ctx = new AudioContext();
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    const src = this.ctx.createMediaStreamSource(stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.75;
    src.connect(this.analyser);
    this._freq = new Uint8Array(this.analyser.frequencyBinCount);
    this._wave = new Uint8Array(this.analyser.fftSize);
    this.ready = true;
  }

  // Average of normalized freq bins between lo..hi Hz
  _band(loHz, hiHz) {
    const binHz = this.ctx.sampleRate / this.analyser.fftSize;
    const lo = Math.max(0, Math.floor(loHz / binHz));
    const hi = Math.min(this._freq.length - 1, Math.ceil(hiHz / binHz));
    let sum = 0;
    for (let i = lo; i <= hi; i++) sum += this._freq[i];
    return sum / ((hi - lo + 1) * 255);
  }

  update() {
    this.beat *= 0.92;
    if (!this.ready) return;
    this.analyser.getByteFrequencyData(this._freq);
    this.analyser.getByteTimeDomainData(this._wave);

    this.bass = this._band(20, 250);
    this.mid = this._band(250, 2000);
    this.treble = this._band(2000, 8000);
    this.level = this._band(20, 8000);

    // beat detection: bass energy vs recent average
    const avg = this._bassHistory.reduce((a, b) => a + b, 0) / this._bassHistory.length;
    if (this._beatCooldown > 0) this._beatCooldown--;
    if (this.bass > 0.15 && this.bass > avg * 1.35 && this._beatCooldown === 0) {
      this.beat = 1.0;
      this._beatCooldown = 10;
    }
    this._bassHistory[this._histIdx] = this.bass;
    this._histIdx = (this._histIdx + 1) % this._bassHistory.length;

    // FFT texture data: 64 log-spaced-ish bands from the lower half of spectrum
    const nBins = Math.floor(this._freq.length * 0.5);
    for (let i = 0; i < 64; i++) {
      // slight exponential mapping so lows get more resolution
      const t = i / 64;
      const idx = Math.floor(Math.pow(t, 1.6) * nBins);
      this.fftData[i] = this._freq[Math.min(idx, nBins - 1)];
    }
    // waveform texture data: downsample to 256
    const step = this._wave.length / 256;
    for (let i = 0; i < 256; i++) {
      this.waveData[i] = this._wave[Math.floor(i * step)];
    }
  }
}
