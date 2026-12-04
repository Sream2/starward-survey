// Ship sounds, synthesized with WebAudio: no audio files, nothing to download.
// A low engine hum under thrust, a scan ping that answers, a chime when a
// discovery lands, a soft two-note motif per survey. Everything degrades to
// silence where audio is unavailable, and M mutes the master bus.
let ctx = null;
let master = null;
let humNodes = null;
let muted = false;

function ensureContext() {
  if (ctx) return ctx;
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.16;
    master.connect(ctx.destination);
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Flip the master mute. Returns the new muted state. */
export function toggleMute() {
  muted = !muted;
  if (master && ctx) {
    master.gain.linearRampToValueAtTime(muted ? 0 : 0.16, ctx.currentTime + 0.08);
  }
  return muted;
}

export function isMuted() {
  return muted;
}

function tone(freq, seconds, type = 'sine', gain = 0.5, slideTo = null, delay = 0) {
  const ac = ensureContext();
  if (!ac || !master) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + seconds);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + seconds + 0.05);
}

export function soundClick() {
  tone(660, 0.07, 'triangle', 0.25);
}

export function soundScan() {
  tone(420, 0.5, 'sine', 0.35, 980);
  tone(840, 0.35, 'sine', 0.18, 1400, 0.12);
}

export function soundDiscovery() {
  tone(523, 0.22, 'triangle', 0.4);
  tone(659, 0.22, 'triangle', 0.4, null, 0.09);
  tone(784, 0.34, 'triangle', 0.45, null, 0.18);
}

/**
 * The survey motif: two rising notes, pitched a step higher for each link in
 * the current survey streak, so a chain is audible before it is read.
 */
export function soundSurvey(streak = 1) {
  const lift = Math.min(6, Math.max(0, streak - 1)) * 40;
  tone(494 + lift, 0.16, 'triangle', 0.32);
  tone(740 + lift, 0.24, 'triangle', 0.34, null, 0.08);
}

export function soundDock() {
  tone(180, 0.16, 'square', 0.18, 120);
  tone(320, 0.12, 'triangle', 0.25, null, 0.1);
}

export function soundAlarm() {
  tone(880, 0.14, 'square', 0.16, 660);
  tone(880, 0.14, 'square', 0.16, 660, 0.18);
}

export function soundArrival() {
  tone(392, 0.18, 'triangle', 0.3);
  tone(587, 0.26, 'triangle', 0.3, null, 0.1);
}

export function startHum() {
  const ac = ensureContext();
  if (!ac || !master || humNodes) return;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = 'sawtooth';
  osc.frequency.value = 55;
  g.gain.setValueAtTime(0, ac.currentTime);
  g.gain.linearRampToValueAtTime(0.05, ac.currentTime + 0.4);
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 220;
  osc.connect(filter).connect(g).connect(master);
  osc.start();
  humNodes = { osc, g };
}

export function stopHum() {
  if (!ctx || !humNodes) return;
  const { osc, g } = humNodes;
  g.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.3);
  osc.stop(ctx.currentTime + 0.35);
  humNodes = null;
}
