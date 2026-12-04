// Ship sounds, synthesized live with WebAudio — no audio files to ship.
// A scan ping that sweeps upward, a three-note chime for discoveries, a
// survey motif that climbs with the streak, and a low engine hum under
// thrust. Where WebAudio is missing every call quietly does nothing, and
// the master bus can be muted with M.

const MASTER_LEVEL = 0.16;

let audioCtx = null;
let masterBus = null;
let humVoice = null;
let muted = false;

function ensureContext() {
  if (audioCtx) return audioCtx;
  const ContextCtor = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!ContextCtor) return null;
  try {
    audioCtx = new ContextCtor();
    masterBus = audioCtx.createGain();
    masterBus.gain.value = muted ? 0 : MASTER_LEVEL;
    masterBus.connect(audioCtx.destination);
  } catch {
    audioCtx = null;
    masterBus = null;
  }
  return audioCtx;
}

// One enveloped oscillator note: quick attack, exponential decay to silence.
function note({ freq, seconds, wave = 'sine', level = 0.5, glideTo = null, delay = 0 }) {
  const ac = ensureContext();
  if (!ac || !masterBus) return;
  const startAt = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const envelope = ac.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(freq, startAt);
  if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, startAt + seconds);
  envelope.gain.setValueAtTime(0, startAt);
  envelope.gain.linearRampToValueAtTime(level, startAt + 0.015);
  envelope.gain.exponentialRampToValueAtTime(0.001, startAt + seconds);
  osc.connect(envelope).connect(masterBus);
  osc.start(startAt);
  osc.stop(startAt + seconds + 0.05);
}

// Flip the master mute; returns the new muted state.
export function toggleMute() {
  muted = !muted;
  if (masterBus && audioCtx) {
    masterBus.gain.linearRampToValueAtTime(muted ? 0 : MASTER_LEVEL, audioCtx.currentTime + 0.08);
  }
  return muted;
}

export function isMuted() {
  return muted;
}

export function soundClick() {
  note({ freq: 660, seconds: 0.07, wave: 'triangle', level: 0.25 });
}

export function soundScan() {
  note({ freq: 420, seconds: 0.5, level: 0.35, glideTo: 980 });
  note({ freq: 840, seconds: 0.35, level: 0.18, glideTo: 1400, delay: 0.12 });
}

export function soundDiscovery() {
  note({ freq: 523, seconds: 0.22, wave: 'triangle', level: 0.4 });
  note({ freq: 659, seconds: 0.22, wave: 'triangle', level: 0.4, delay: 0.09 });
  note({ freq: 784, seconds: 0.34, wave: 'triangle', level: 0.45, delay: 0.18 });
}

// Two rising notes; each streak link lifts the pair a step, so a chain is
// audible before the log line is read.
export function soundSurvey(streak = 1) {
  const lift = Math.min(6, Math.max(0, streak - 1)) * 40;
  note({ freq: 494 + lift, seconds: 0.16, wave: 'triangle', level: 0.32 });
  note({ freq: 740 + lift, seconds: 0.24, wave: 'triangle', level: 0.34, delay: 0.08 });
}

export function soundDock() {
  note({ freq: 180, seconds: 0.16, wave: 'square', level: 0.18, glideTo: 120 });
  note({ freq: 320, seconds: 0.12, wave: 'triangle', level: 0.25, delay: 0.1 });
}

export function soundAlarm() {
  note({ freq: 880, seconds: 0.14, wave: 'square', level: 0.16, glideTo: 660 });
  note({ freq: 880, seconds: 0.14, wave: 'square', level: 0.16, glideTo: 660, delay: 0.18 });
}

export function soundArrival() {
  note({ freq: 392, seconds: 0.18, wave: 'triangle', level: 0.3 });
  note({ freq: 587, seconds: 0.26, wave: 'triangle', level: 0.3, delay: 0.1 });
}

// Engine hum: a sawtooth growl through a low-pass filter, faded in and out.
export function startHum() {
  const ac = ensureContext();
  if (!ac || !masterBus || humVoice) return;
  const osc = ac.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.value = 55;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 220;
  const level = ac.createGain();
  level.gain.setValueAtTime(0, ac.currentTime);
  level.gain.linearRampToValueAtTime(0.05, ac.currentTime + 0.4);
  osc.connect(filter).connect(level).connect(masterBus);
  osc.start();
  humVoice = { osc, level };
}

export function stopHum() {
  if (!audioCtx || !humVoice) return;
  const { osc, level } = humVoice;
  level.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.3);
  osc.stop(audioCtx.currentTime + 0.35);
  humVoice = null;
}
