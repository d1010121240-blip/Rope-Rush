// Rich, tactile Foley-inspired Web Audio synthesis for Rope Rush
// Built with filtered noise bursts, resonant bandpass sweeps, detuned saw/FM transients
// — intentionally avoiding plain retro triangle waves and bare sine beeps.

class RopeAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuffer = null;
    this.tensionNode = null;
    this.tensionFilter = null;
    this.tensionGain = null;
    this.airFilter = null;
    this.airGain = null;
    this.unlocked = false;
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.noiseBuffer = this._createNoiseBuffer(1.5);
    this._setupContinuousLoops();
    this.unlocked = true;
  }

  _createNoiseBuffer(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    // Slight pink-ish texture so noise sounds organic instead of harsh static
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.08 * white) / 1.08;
      data[i] = white * 0.55 + last * 1.4;
    }
    return buf;
  }

  _setupContinuousLoops() {
    // Rope tension hum (detuned sawtooth through resonant bandpass)
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = "sawtooth";
    osc2.type = "sawtooth";
    osc1.frequency.value = 95;
    osc2.frequency.value = 96.4;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 420;
    filter.Q.value = 4.5;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc1.start();
    osc2.start();

    this.tensionOscs = [osc1, osc2];
    this.tensionFilter = filter;
    this.tensionGain = gain;

    // Air rush loop for high-speed / zero-G flight
    const airSrc = this.ctx.createBufferSource();
    airSrc.buffer = this.noiseBuffer;
    airSrc.loop = true;

    const airFilter = this.ctx.createBiquadFilter();
    airFilter.type = "bandpass";
    airFilter.frequency.value = 600;
    airFilter.Q.value = 1.2;

    const airGain = this.ctx.createGain();
    airGain.gain.value = 0;

    airSrc.connect(airFilter);
    airFilter.connect(airGain);
    airGain.connect(this.ctx.destination);
    airSrc.start();

    this.airFilter = airFilter;
    this.airGain = airGain;
  }

  setMuted(m) {
    this.muted = m;
    if (this.muted && this.ctx) {
      const now = this.ctx.currentTime;
      if (this.tensionGain) this.tensionGain.gain.setTargetAtTime(0, now, 0.03);
      if (this.airGain) this.airGain.gain.setTargetAtTime(0, now, 0.03);
    }
  }

  updateContinuous(swinging, tensionRatio, speed, isZeroG) {
    if (!this.ctx || !this.unlocked || this.muted) return;
    const now = this.ctx.currentTime;

    // Rope tension hum
    if (swinging) {
      const clampedT = Math.min(1.5, Math.max(0, tensionRatio));
      const baseFreq = 82 + clampedT * 115 + Math.min(speed / 12, 70);
      this.tensionOscs[0].frequency.setTargetAtTime(baseFreq, now, 0.04);
      this.tensionOscs[1].frequency.setTargetAtTime(baseFreq * 1.014, now, 0.04);
      this.tensionFilter.frequency.setTargetAtTime(340 + clampedT * 980, now, 0.04);
      this.tensionGain.gain.setTargetAtTime(Math.min(0.08, 0.015 + clampedT * 0.055), now, 0.04);
    } else {
      this.tensionGain.gain.setTargetAtTime(0, now, 0.05);
    }

    // Air rush
    const airLevel = Math.max(0, Math.min(1, (speed - 280) / 900));
    const targetGain = airLevel * (isZeroG ? 0.14 : 0.075);
    this.airFilter.frequency.setTargetAtTime(420 + airLevel * 1850 + (isZeroG ? 350 : 0), now, 0.05);
    this.airGain.gain.setTargetAtTime(targetGain, now, 0.05);
  }

  // Crisp whip-hook latch thwip + woody/stone clack
  playLatch(isPeg) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    // Filtered noise whip snap
    const nSrc = this.ctx.createBufferSource();
    nSrc.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(isPeg ? 1900 : 1350, now);
    bp.frequency.exponentialRampToValueAtTime(isPeg ? 650 : 380, now + 0.085);
    bp.Q.value = 3.2;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.28, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    nSrc.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.ctx.destination);
    nSrc.start(now);
    nSrc.stop(now + 0.1);

    // Tactile FM clack transient
    const carrier = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    carrier.type = "sawtooth";
    mod.type = "square";
    carrier.frequency.setValueAtTime(isPeg ? 240 : 165, now);
    carrier.frequency.exponentialRampToValueAtTime(68, now + 0.07);
    mod.frequency.setValueAtTime(isPeg ? 420 : 280, now);
    modGain.gain.setValueAtTime(140, now);
    modGain.gain.exponentialRampToValueAtTime(1, now + 0.05);

    const low = this.ctx.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 950;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(low);
    low.connect(g);
    g.connect(this.ctx.destination);
    carrier.start(now);
    mod.start(now);
    carrier.stop(now + 0.08);
    mod.stop(now + 0.08);
  }

  // Tight corner-wrap click-zip (pitch rises with wrap count!)
  playWrap(wrapCount) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const mult = Math.min(2.2, 1 + wrapCount * 0.16);

    const nSrc = this.ctx.createBufferSource();
    nSrc.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(900 * mult, now);
    bp.frequency.exponentialRampToValueAtTime(2200 * mult, now + 0.055);
    bp.Q.value = 5.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    nSrc.connect(bp);
    bp.connect(g);
    g.connect(this.ctx.destination);
    nSrc.start(now);
    nSrc.stop(now + 0.07);

    const osc = this.ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(190 * mult, now);
    osc.frequency.exponentialRampToValueAtTime(340 * mult, now + 0.045);
    const lp = this.ctx.createBiquadFilter();
    lp.type = "bandpass";
    lp.frequency.value = 600 * mult;
    lp.Q.value = 3;
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.11, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(lp);
    lp.connect(og);
    og.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  // Elastic snap release launch!
  playRelease(speed) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const power = Math.min(1, Math.max(0.2, speed / 900));

    // Whip crack noise whoosh
    const nSrc = this.ctx.createBufferSource();
    nSrc.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(520, now);
    bp.frequency.exponentialRampToValueAtTime(2400 + power * 1400, now + 0.07);
    bp.frequency.exponentialRampToValueAtTime(480, now + 0.22);
    bp.Q.value = 2.1;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.16 + power * 0.18, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
    nSrc.connect(bp);
    bp.connect(ng);
    ng.connect(this.ctx.destination);
    nSrc.start(now);
    nSrc.stop(now + 0.24);

    // Elastic rubber twang
    const osc = this.ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(140 + power * 120, now);
    osc.frequency.exponentialRampToValueAtTime(320 + power * 240, now + 0.04);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.16);
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(1200 + power * 1600, now);
    lp.frequency.exponentialRampToValueAtTime(300, now + 0.16);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14 + power * 0.1, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  // Juicy bouncy pad boing-thump
  playBounce() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = "sawtooth";
    osc2.type = "square";
    osc1.frequency.setValueAtTime(105, now);
    osc1.frequency.exponentialRampToValueAtTime(310, now + 0.09);
    osc1.frequency.exponentialRampToValueAtTime(135, now + 0.22);
    osc2.frequency.setValueAtTime(210, now);
    osc2.frequency.exponentialRampToValueAtTime(480, now + 0.08);

    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.23);
    filter.Q.value = 5;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.25);
    osc2.stop(now + 0.25);

    // Rubber slap burst
    const nSrc = this.ctx.createBufferSource();
    nSrc.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = "bandpass";
    hp.frequency.value = 1100;
    hp.Q.value = 2;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.18, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    nSrc.connect(hp);
    hp.connect(ng);
    ng.connect(this.ctx.destination);
    nSrc.start(now);
    nSrc.stop(now + 0.06);
  }

  // Soft landing thud (when touching ground/wall)
  playThud(intensity) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const v = Math.min(1, Math.max(0.15, intensity));

    const nSrc = this.ctx.createBufferSource();
    nSrc.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(280 + v * 360, now);
    lp.frequency.exponentialRampToValueAtTime(90, now + 0.08);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14 * v, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    nSrc.connect(lp);
    lp.connect(g);
    g.connect(this.ctx.destination);
    nSrc.start(now);
    nSrc.stop(now + 0.1);
  }

  // Crisp spike / void shatter reset
  playDeath() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    const nSrc = this.ctx.createBufferSource();
    nSrc.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1600, now);
    bp.frequency.exponentialRampToValueAtTime(180, now + 0.22);
    bp.Q.value = 1.6;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.32, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    nSrc.connect(bp);
    bp.connect(ng);
    ng.connect(this.ctx.destination);
    nSrc.start(now);
    nSrc.stop(now + 0.25);

    const osc = this.ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.2);
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 600;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.23);
  }

  // Warm layered chord chime for checkpoint
  playCheckpoint() {
    if (!this.ctx || this.muted) return;
    this._playRichChord([392, 493.88, 587.33], 0.055, 0.35, 0.09);
  }

  // Celebratory finish chord arpeggio
  playGoal() {
    if (!this.ctx || this.muted) return;
    this._playRichChord([392, 493.88, 587.33, 783.99, 987.77], 0.065, 0.75, 0.11);
  }

  _playRichChord(freqs, stagger, decay, peak) {
    const now = this.ctx.currentTime;
    freqs.forEach((f, idx) => {
      const t = now + idx * stagger;
      const o1 = this.ctx.createOscillator();
      const o2 = this.ctx.createOscillator();
      o1.type = "sawtooth";
      o2.type = "sawtooth";
      o1.frequency.value = f;
      o2.frequency.value = f * 1.006;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(f * 5.2, t);
      filter.frequency.exponentialRampToValueAtTime(f * 1.4, t + decay);
      filter.Q.value = 1.8;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + decay);

      o1.connect(filter);
      o2.connect(filter);
      filter.connect(g);
      g.connect(this.ctx.destination);
      o1.start(t);
      o2.start(t);
      o1.stop(t + decay + 0.04);
      o2.stop(t + decay + 0.04);
    });
  }
}

window.RopeAudio = RopeAudio;
