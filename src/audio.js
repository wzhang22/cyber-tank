// Tiny WebAudio synth: no audio files, every sound is a few oscillators.
let ctx = null, master = null, enabled = true;
const last = {};

export function setSound(on) { enabled = !!on; }

export function unlock() {
  if (!ctx) {
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = 0.2;
      master.connect(ctx.destination);
    } catch (e) { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
}

function tone(freq, dur, { type = 'sine', gain = 0.5, to = null, delay = 0 } = {}) {
  if (!enabled || !ctx || ctx.state !== 'running') return;
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(master);
  o.start(t0); o.stop(t0 + dur + 0.02);
}

// Rate-limit a sound so a feeding frenzy does not turn into noise.
function gate(key, ms) {
  const now = performance.now();
  if (last[key] && now - last[key] < ms) return false;
  last[key] = now;
  return true;
}

export const sfx = {
  feed() { if (gate('feed', 50)) { tone(620, 0.12, { type: 'triangle', gain: 0.35, to: 300 }); tone(180, 0.08, { type: 'sine', gain: 0.3, delay: 0.1 }); } },
  eat() { if (gate('eat', 70)) tone(900 + Math.random() * 500, 0.07, { type: 'square', gain: 0.12, to: 1500 }); },
  place() { tone(300, 0.22, { type: 'sawtooth', gain: 0.18, to: 900 }); tone(1200, 0.1, { type: 'sine', gain: 0.2, delay: 0.16 }); },
  decor() { tone(240, 0.16, { type: 'triangle', gain: 0.3, to: 480 }); },
  pet() { tone(700, 0.09, { type: 'sine', gain: 0.3 }); tone(1050, 0.14, { type: 'sine', gain: 0.3, delay: 0.08 }); },
  grow() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, { type: 'triangle', gain: 0.22, delay: i * 0.09 })); },
  click() { if (gate('click', 30)) tone(1100, 0.03, { type: 'square', gain: 0.06 }); },
  error() { tone(160, 0.18, { type: 'sawtooth', gain: 0.2, to: 110 }); },
  remove() { tone(700, 0.18, { type: 'triangle', gain: 0.22, to: 200 }); },
  pop() { if (gate('pop', 40)) tone(560, 0.07, { type: 'sine', gain: 0.3, to: 1180 }); },
  dig() { tone(880, 0.08, { type: 'triangle', gain: 0.24 }); tone(1320, 0.14, { type: 'triangle', gain: 0.2, delay: 0.07 }); },
};
