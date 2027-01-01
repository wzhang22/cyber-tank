// Tiny WebAudio synth: no audio files, every sound is a few oscillators.
// Beyond the one-shot effects there is a very quiet ambient layer (slow water hush plus an
// occasional soft bubble), a master volume and an on/off switch for the ambience.
let ctx = null, master = null, enabled = true, vol = 0.7, ambientOn = true, pageVisible = true;
let amb = null, ambTimer = 0, ambSeed = 12345;
const last = {};

// a tiny deterministic generator: the ambient layer must never touch Math.random, or it would
// shift the game's own random sequence
const nextRnd = () => {
  ambSeed = (Math.imul(ambSeed, 1664525) + 1013904223) | 0;
  return ((ambSeed >>> 8) & 0xffffff) / 0x1000000;
};

export function setSound(on) { enabled = !!on; syncAmbient(); }

export function setVolume(v) {
  const n = Number(v);
  vol = Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.7;
  if (master) master.gain.value = 0.2 * vol;
}

export function setAmbient(on) { ambientOn = !!on; syncAmbient(); }
export function setPageVisible(on) { pageVisible = !!on; syncAmbient(); }
export function audioInfo() {
  return { enabled, vol, ambient: ambientOn, visible: pageVisible, running: !!(ctx && ctx.state === 'running'), ambientPlaying: !!amb };
}

export function unlock() {
  if (!ctx) {
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = 0.2 * vol;
      master.connect(ctx.destination);
    } catch (e) { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume().then(syncAmbient, () => {});
  syncAmbient();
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

// ── ambient layer: a looped brown-noise hush through a low-pass, with a slow breathing gain
// and every few seconds one small soft bubble.
function startAmbient() {
  if (amb || !ctx || ctx.state !== 'running') return;
  try {
    const len = Math.floor(ctx.sampleRate * 4);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { const w = nextRnd() * 2 - 1; b = (b + 0.02 * w) / 1.02; d[i] = b * 3.0; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 340; lp.Q.value = 0.6;
    const g = ctx.createGain(); g.gain.value = 0.55;
    const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.06;
    const lfoG = ctx.createGain(); lfoG.gain.value = 0.18;
    lfo.connect(lfoG); lfoG.connect(g.gain);
    src.connect(lp); lp.connect(g); g.connect(master);
    src.start(); lfo.start();
    amb = { src, lfo, g };
    const bubble = () => {
      if (!amb) return;
      if (enabled && ambientOn && pageVisible && ctx && ctx.state === 'running') {
        const f = 420 + nextRnd() * 320;
        tone(f, 0.14, { type: 'sine', gain: 0.05 + nextRnd() * 0.03, to: f * (1.7 + nextRnd() * 0.5) });
      }
      ambTimer = setTimeout(bubble, 1800 + nextRnd() * 3200);
    };
    clearTimeout(ambTimer);
    ambTimer = setTimeout(bubble, 1400);
  } catch (e) { amb = null; }
}
function stopAmbient() {
  clearTimeout(ambTimer); ambTimer = 0;
  if (!amb) return;
  try { amb.src.stop(); amb.lfo.stop(); amb.src.disconnect(); amb.lfo.disconnect(); amb.g.disconnect(); } catch (e) { /* ignore */ }
  amb = null;
}
function syncAmbient() {
  if (ctx && ctx.state === 'running' && enabled && ambientOn && pageVisible) startAmbient();
  else stopAmbient();
}

// 2.0 水族乐队：rows 带着每行的音色 / 音高表；grid[r][s] 为真就响这一拍。返回总时长（秒）。
export function bandPlay(rows, grid, beat = 0.28, loops = 2) {
  if (!enabled || !ctx || ctx.state !== 'running' || !Array.isArray(rows) || !Array.isArray(grid)) return 0;
  const steps = Array.isArray(grid[0]) ? grid[0].length : 0;
  if (!steps) return 0;
  for (let l = 0; l < loops; l++) for (let s = 0; s < steps; s++) for (let r = 0; r < rows.length; r++) {
    if (!(grid[r] && grid[r][s])) continue;
    const row = rows[r], f = row.notes[s % row.notes.length] || 0;
    if (!f) continue;
    const d = (l * steps + s) * beat;
    tone(f, row.dur || 0.2, { type: row.type || 'triangle', gain: row.gain || 0.18, delay: d, to: row.to || null });
    if (row.sub) tone(f / 2, (row.dur || 0.2) * 1.2, { type: 'sine', gain: (row.gain || 0.18) * 0.45, delay: d });
  }
  return loops * steps * beat;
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
  // 金币进出的清脆声
  buy() { tone(1319, 0.06, { type: 'triangle', gain: 0.24 }); tone(1760, 0.14, { type: 'triangle', gain: 0.2, delay: 0.06 }); },
  sell() { tone(1175, 0.08, { type: 'triangle', gain: 0.22, to: 880 }); tone(880, 0.12, { type: 'triangle', gain: 0.18, delay: 0.07 }); },
  coin() { if (gate('coin', 60)) { tone(1568, 0.05, { type: 'sine', gain: 0.18 }); tone(2093, 0.1, { type: 'sine', gain: 0.14, delay: 0.05 }); } },
  // 小鱼孵化 / 变异 / 图鉴集齐 / 引导完成
  hatch() { [659, 784, 988, 1319].forEach((f, i) => tone(f, 0.14, { type: 'triangle', gain: 0.2, delay: i * 0.07 })); },
  mutate() { [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, 0.16, { type: 'sine', gain: 0.16, delay: i * 0.05 })); },
  fanfare() { [523, 659, 784, 1047].forEach((f, i) => tone(f, i === 3 ? 0.34 : 0.18, { type: 'triangle', gain: 0.22, delay: i * 0.1 })); },
  // 留影快门 / 锁定
  shutter() { if (gate('shutter', 120)) { tone(1700, 0.025, { type: 'square', gain: 0.12 }); tone(700, 0.05, { type: 'square', gain: 0.09, delay: 0.035 }); } },
  lock() { tone(520, 0.05, { type: 'square', gain: 0.1 }); tone(780, 0.06, { type: 'square', gain: 0.1, delay: 0.05 }); },
  // 1.7 小黄鸭「嘎嘎」两声 / 皮球弹了一下
  quack() { if (gate('quack', 160)) { tone(540, 0.1, { type: 'sawtooth', gain: 0.2, to: 340 }); tone(470, 0.13, { type: 'sawtooth', gain: 0.17, to: 280, delay: 0.14 }); } },
  boing() { if (gate('boing', 120)) { tone(260, 0.1, { type: 'sine', gain: 0.3, to: 540 }); tone(540, 0.16, { type: 'sine', gain: 0.2, to: 240, delay: 0.1 }); } },
  // 1.8 八音盒：一小段轻快的旋律，隔一会儿才再响
  musicBox() {
    if (!gate('musicBox', 400)) return;
    [523, 659, 784, 659, 880, 784, 1047, 784].forEach((f, i) => {
      tone(f, i === 7 ? 0.32 : 0.2, { type: 'triangle', gain: 0.2, delay: i * 0.16 });
      if (i % 2 === 0) tone(f / 2, 0.24, { type: 'sine', gain: 0.09, delay: i * 0.16 });
    });
  },
  // 2.0 寻宝找到 / 漂流瓶打开 / 访客到来
  hunt() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, i === 3 ? 0.26 : 0.14, { type: 'triangle', gain: 0.2, delay: i * 0.07 })); },
  bottle() { [659, 880, 1175, 1319].forEach((f, i) => tone(f, 0.16, { type: 'sine', gain: 0.16, delay: i * 0.06 })); },
  visitor() { tone(880, 0.16, { type: 'sine', gain: 0.12 }); tone(1320, 0.22, { type: 'sine', gain: 0.1, delay: 0.12 }); },
};
