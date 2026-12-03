// audio.js — tiny WebAudio synth for Duskline Grand Prix.
// No audio files: engine hum, scrape noise, chimes and arpeggios are all
// synthesized. Lazily creates the AudioContext on first user gesture and
// never throws if audio is unavailable.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let muted = false;
  let noiseBuffer = null;

  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      // Engine hum: a sawtooth oscillator through a low-pass filter.
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      // Shared noise buffer for scrape sounds.
      const len = ctx.sampleRate * 0.5;
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    } catch (err) {
      ctx = null;
    }
    return ctx;
  }

  function resume() {
    const c = ensure();
    if (c && c.state === 'suspended') {
      c.resume().catch(() => {});
    }
  }

  function tone(freq, startAt, dur, type = 'sine', vol = 0.18) {
    const c = ensure();
    if (!c) return;
    try {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, startAt);
      gain.gain.linearRampToValueAtTime(vol, startAt + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + dur);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(startAt);
      osc.stop(startAt + dur + 0.05);
    } catch (err) { /* audio must never block play */ }
  }

  return {
    get muted() { return muted; },

    // speed01: 0..1 — engine pitch and volume follow speed.
    engine(speed01) {
      const c = ensure();
      if (!c || muted || !engineOsc || !engineGain) return;
      try {
        resume();
        const t = c.currentTime;
        engineOsc.frequency.setTargetAtTime(55 + speed01 * 165, t, 0.08);
        engineGain.gain.setTargetAtTime(0.02 + speed01 * 0.05, t, 0.08);
      } catch (err) { /* ignore */ }
    },

    // Filtered noise burst for a barrier scrape.
    scrape() {
      const c = ensure();
      if (!c || muted || !noiseBuffer) return;
      try {
        resume();
        const src = c.createBufferSource();
        src.buffer = noiseBuffer;
        const filter = c.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 1200;
        filter.Q.value = 0.8;
        const gain = c.createGain();
        const t = c.currentTime;
        gain.gain.setValueAtTime(0.25, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(c.destination);
        src.start(t);
        src.stop(t + 0.3);
      } catch (err) { /* ignore */ }
    },

    // Two-note chime on lap completion.
    chime() {
      const c = ensure();
      if (!c || muted) return;
      try {
        resume();
        const t = c.currentTime;
        tone(659.25, t, 0.22);
        tone(987.77, t + 0.16, 0.35);
      } catch (err) { /* ignore */ }
    },

    // Rising arpeggio on the green light.
    fanfare() {
      const c = ensure();
      if (!c || muted) return;
      try {
        resume();
        const t = c.currentTime;
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((f, i) => tone(f, t + i * 0.09, 0.28, 'triangle', 0.2));
      } catch (err) { /* ignore */ }
    },

    // Quick rising tone for a boost pad.
    boost() {
      const c = ensure();
      if (!c || muted) return;
      try {
        resume();
        const osc = c.createOscillator();
        const gain = c.createGain();
        const t = c.currentTime;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(300, t);
        osc.frequency.exponentialRampToValueAtTime(1200, t + 0.35);
        gain.gain.setValueAtTime(0.16, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
        osc.connect(gain);
        gain.connect(c.destination);
        osc.start(t);
        osc.stop(t + 0.45);
      } catch (err) { /* ignore */ }
    },

    setMuted(m) {
      muted = !!m;
      if (engineGain && ctx) {
        try {
          engineGain.gain.setTargetAtTime(muted ? 0 : 0.04, ctx.currentTime, 0.05);
        } catch (err) { /* ignore */ }
      }
    },
  };
}
