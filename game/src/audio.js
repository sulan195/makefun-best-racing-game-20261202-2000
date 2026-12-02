// EMBERLINE GP — synthesized sound. One job: every sound the game makes,
// built from WebAudio oscillators and filtered noise. No audio assets, no network.

export function createAudio() {
  return {
    ctx: null,
    master: null,
    engineOsc: null,
    engineOsc2: null,
    engineGain: null,
    engineFilter: null,
    skidSrc: null,
    skidGain: null,
    muted: false,
    started: false,
  };
}

// Must be called from a user gesture at least once (autoplay policy).
export function ensureAudio(a) {
  if (a.ctx) {
    if (a.ctx.state === 'suspended') a.ctx.resume();
    return true;
  }
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    a.ctx = new Ctx();
    a.master = a.ctx.createGain();
    a.master.gain.value = 0.5;
    a.master.connect(a.ctx.destination);
    // Engine: two detuned saws through a lowpass; pitch follows speed.
    a.engineOsc = a.ctx.createOscillator();
    a.engineOsc.type = 'sawtooth';
    a.engineOsc2 = a.ctx.createOscillator();
    a.engineOsc2.type = 'square';
    a.engineFilter = a.ctx.createBiquadFilter();
    a.engineFilter.type = 'lowpass';
    a.engineFilter.frequency.value = 900;
    a.engineGain = a.ctx.createGain();
    a.engineGain.gain.value = 0;
    a.engineOsc.connect(a.engineFilter);
    a.engineOsc2.connect(a.engineFilter);
    a.engineFilter.connect(a.engineGain);
    a.engineGain.connect(a.master);
    a.engineOsc.start();
    a.engineOsc2.start();
    // Skid: looped white noise through a bandpass.
    const len = a.ctx.sampleRate * 1;
    const buf = a.ctx.createBuffer(1, len, a.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    a.skidSrc = a.ctx.createBufferSource();
    a.skidSrc.buffer = buf;
    a.skidSrc.loop = true;
    const bp = a.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    bp.Q.value = 1.2;
    a.skidGain = a.ctx.createGain();
    a.skidGain.gain.value = 0;
    a.skidSrc.connect(bp);
    bp.connect(a.skidGain);
    a.skidGain.connect(a.master);
    a.skidSrc.start();
    a.started = true;
    return true;
  } catch {
    return false;
  }
}

export function setEngine(a, speedNorm, boosting, racing) {
  if (!a.ctx || a.muted) return;
  const f = 62 + speedNorm * 190 + (boosting ? 46 : 0);
  a.engineOsc.frequency.setTargetAtTime(f, a.ctx.currentTime, 0.06);
  a.engineOsc2.frequency.setTargetAtTime(f * 1.5 + 3, a.ctx.currentTime, 0.06);
  a.engineFilter.frequency.setTargetAtTime(500 + speedNorm * 1600, a.ctx.currentTime, 0.1);
  a.engineGain.gain.setTargetAtTime(racing ? 0.05 + speedNorm * 0.06 : 0, a.ctx.currentTime, 0.1);
}

export function setSkid(a, on) {
  if (!a.ctx || a.muted) return;
  a.skidGain.gain.setTargetAtTime(on ? 0.055 : 0, a.ctx.currentTime, 0.05);
}

function beep(a, freq, dur, when = 0, type = 'sine', vol = 0.22) {
  if (!a.ctx || a.muted) return;
  const t = a.ctx.currentTime + when;
  const o = a.ctx.createOscillator();
  const g = a.ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g);
  g.connect(a.master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export function beepCountdown(a, final) {
  beep(a, final ? 880 : 440, final ? 0.45 : 0.18, 0, 'square', final ? 0.25 : 0.18);
}

export function beepBoost(a) {
  if (!a.ctx || a.muted) return;
  const t = a.ctx.currentTime;
  const o = a.ctx.createOscillator();
  const g = a.ctx.createGain();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(220, t);
  o.frequency.exponentialRampToValueAtTime(880, t + 0.3);
  g.gain.setValueAtTime(0.12, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
  o.connect(g);
  g.connect(a.master);
  o.start(t);
  o.stop(t + 0.4);
}

export function fanfare(a) {
  [523, 659, 784, 1047].forEach((f, i) => beep(a, f, 0.35, i * 0.13, 'triangle', 0.22));
}

export function toggleMute(a) {
  a.muted = !a.muted;
  if (a.master) a.master.gain.value = a.muted ? 0 : 0.5;
  return a.muted;
}
