// Decorations: fifteen placeable neon props, each built from code. Items sit on the
// tank floor (1.7 的小黄鸭漂在水面), can be dragged, rotated, scaled, recoloured and removed.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TAU, clamp, rnd, uid, mulberry32 } from './util.js';
import { T } from './world.js';
import { COMMON_GLSL } from './glsl.js';

// r: footprint radius, h: height (fish steer around / over these). ghost: fish ignore it.
// effect: what the piece does for the fish swimming within range (world units) of it —
// grow / aff are bonuses, hunger is a reduction of the hunger rate.
// unlock: the little game this piece unlocks and hosts in the tank — 'bubble' means bright
// bubble clusters rise beside it, 'dig' means a sparkle shows up on the floor next to it.
// grp: the 造景主题 this piece belongs to (see SCENES in world.js); enough of one theme resonate.
// surface: 1.7 水面玩具 —— 只能漂在水面上（放置、拖动、选中圈都在水面，不会落到缸底）。
export const DECOR = [
  { id: 'kelp', name: '霓虹水草', tip: '随水流摇曳的发光水草', r: 0.5, h: 2.5, palette: ['#3dff9a', '#19e6ff', '#c6ff3d', '#ff5fa2'], range: 2.6, effect: { grow: 0.25 }, price: 40, rarity: 0, grp: 'party' },
  { id: 'coral', name: '全息珊瑚', tip: '分形生长的全息珊瑚丛', r: 0.65, h: 1.5, palette: ['#ff5fa2', '#ff9a3d', '#b46bff', '#19e6ff'], range: 2.6, effect: { aff: 0.25 }, price: 80, rarity: 0, unlock: 'bubble', grp: 'holo' },
  { id: 'crystal', name: '能量晶体', tip: '蕴含能量的晶体簇', r: 0.55, h: 1.5, palette: ['#b46bff', '#19e6ff', '#ff2fd0', '#3dff9a'], range: 2.2, effect: { grow: 0.15, aff: 0.15 }, price: 120, rarity: 1, grp: 'holo' },
  { id: 'server', name: '沉没服务器', tip: '指示灯还在闪烁的旧时代服务器', r: 0.7, h: 1.25, palette: ['#19e6ff', '#3dff7a', '#ffb020', '#ff5fa2'], range: 2.6, effect: { hunger: 0.3 }, price: 150, rarity: 1, grp: 'ruin' },
  { id: 'slab', name: '电路石板', tip: '刻满电路纹路的古老石板', r: 0.55, h: 1.55, palette: ['#ffc24a', '#19e6ff', '#ff2fd0', '#3dff9a'], range: 2.2, effect: { aff: 0.15, hunger: 0.15 }, price: 60, rarity: 0, unlock: 'dig', grp: 'ruin' },
  { id: 'vent', name: '气泡柱', tip: '持续冒出气泡的小喷口', r: 0.38, h: 0.3, palette: ['#19e6ff', '#7bffb2', '#ff2fd0', '#ffc24a'], emitter: true, range: 2.6, effect: { grow: 0.2 }, price: 40, rarity: 0, unlock: 'bubble', grp: 'party' },
  { id: 'arch', name: '霓虹拱门', tip: '鱼儿会从中间穿过的光门', r: 0.85, h: 0.85, palette: ['#ff2fd0', '#19e6ff', '#ffc24a', '#3dff9a'], ghost: true, range: 2.6, effect: { aff: 0.2 }, price: 180, rarity: 1, grp: 'party' },
  { id: 'shell', name: '霓虹贝壳', tip: '半开的光壳，里面含着一颗光珠', r: 0.5, h: 0.8, palette: ['#19e6ff', '#ff5fa2', '#b46bff', '#3dff9a'], range: 2.4, effect: { aff: 0.1 }, price: 50, rarity: 0, grp: 'holo' },
  { id: 'ruin', name: '遗迹石柱', tip: '折断的古老石柱，刻着发光的铭文', r: 0.62, h: 1.9, palette: ['#7d8cff', '#19e6ff', '#b46bff', '#ffc24a'], range: 2.4, effect: { grow: 0.1 }, price: 70, rarity: 0, unlock: 'dig', grp: 'ruin' },
  { id: 'treasure', name: '沉没宝箱', tip: '箱盖半开，缝隙里透出金光', r: 0.6, h: 0.7, palette: ['#ffc24a', '#ffb020', '#ffe86a', '#ff5fa2'], range: 2.6, effect: { hunger: 0.2, aff: 0.1 }, price: 220, rarity: 1, unlock: 'dig', grp: 'ruin' },
  { id: 'ufo', name: '迷你飞碟', tip: '悬在缸底的侦察飞碟，底部射出扫描光', r: 0.7, h: 1.1, palette: ['#19e6ff', '#b46bff', '#ff2fd0', '#7bffb2'], range: 2.6, effect: { grow: 0.3 }, price: 260, rarity: 1, grp: 'party' },
  { id: 'portal', name: '量子传送门', tip: '一圈缓缓旋转的光环，鱼儿会从中间穿过', r: 0.9, h: 1.7, palette: ['#ff2fd0', '#19e6ff', '#b46bff', '#3dff9a'], ghost: true, range: 3.0, effect: { grow: 0.2, aff: 0.2, hunger: 0.2 }, price: 600, rarity: 2, unlock: 'bubble', grp: 'holo' },
  // ── 1.7 玩具（一律追加在末尾，不动已有装饰的下标）
  { id: 'duck', name: '小黄鸭', tip: '只能漂在水面上的橡皮小黄鸭，鱼会游上来找它玩', r: 0.42, h: 0.46, palette: ['#ffd23f', '#ff8fb3', '#7be0d6', '#ffb163'], range: 2.8, effect: { aff: 0.15 }, price: 60, rarity: 0, grp: 'toy', surface: true },
  { id: 'ball', name: '霓虹皮球', tip: '会滚的弹力球，鱼喜欢游过来顶它玩', r: 0.34, h: 0.62, palette: ['#ff5fa2', '#19e6ff', '#ffc24a', '#7bffb2'], range: 2.4, effect: { grow: 0.1, aff: 0.1 }, price: 90, rarity: 0, grp: 'toy' },
  // ── 1.8 八音盒（同样追加在末尾）：点一下奏一小段旋律，附近的鱼会跟着摇摆
  { id: 'music', name: '八音盒', tip: '会奏一小段旋律的八音盒，鱼会凑过来跟着摇摆', r: 0.42, h: 0.62, palette: ['#ffd23f', '#ff8fb3', '#7be0d6', '#b46bff'], range: 2.6, effect: { aff: 0.12 }, price: 80, rarity: 0, grp: 'toy' },
];

// "成长 +25% · 饥饿 -30%" for the palette and the info card
export function effectText(e) {
  if (!e) return '';
  const p = [];
  if (e.grow) p.push(`成长 +${Math.round(e.grow * 100)}%`);
  if (e.aff) p.push(`亲密 +${Math.round(e.aff * 100)}%`);
  if (e.hunger) p.push(`饥饿 -${Math.round(e.hunger * 100)}%`);
  return p.join(' · ');
}

// what placing this piece unlocks in the tank ("会冒亮泡泡" / "缸底会闪光")
export function unlockText(u) {
  if (u === 'bubble') return '会冒亮泡泡';
  if (u === 'dig') return '缸底会闪光';
  return '';
}

// ───────────────────────────── shaders ─────────────────────────────
const HOLO_VS = /* glsl */ `
varying vec3 vN; varying vec3 vW; varying vec3 vL; varying vec3 vCol;
void main(){
  vL = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
#ifdef USE_COLOR
  vCol = color;
#else
  vCol = vec3(1.0);
#endif
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

// uPat: 0 vertex-colour gradient, 1 blinking LEDs, 2 circuit traces, 3 crystal, 4 vent ring,
//       5 portal swirl, 6 scan beam.
const HOLO_FS = /* glsl */ `
uniform vec3 uColor, uColor2;
uniform float uPat, uTime, uBase, uRim, uSel;
varying vec3 vN; varying vec3 vW; varying vec3 vL; varying vec3 vCol;
${COMMON_GLSL}
void main(){
  vec3 N = safeN(vN); vec3 V = safeN(cameraPosition - vW);
  float fres = fresnel(N, V, 2.0);
  float top = 0.5 + 0.5 * dot(N, normalize(vec3(0.2, 1.0, 0.3)));
  vec3 col = uColor * (uBase * (0.35 + 0.65 * top)) + uColor * uRim * fres;
  if (uPat < 0.5) {
    col *= vCol * (1.0 + 0.25 * sin(uTime * 1.3 + vL.y * 6.0));
  } else if (uPat < 1.5) {
    vec3 a = abs(N);
    if (a.z > 0.6) {
      vec2 g = vec2(vL.x * 7.0, vL.y * 9.0); vec2 id = floor(g); vec2 f = fract(g);
      float on = step(0.6, hash21(id + floor(uTime * 1.5 + id.x * 0.37)));
      float led = step(0.25, f.x) * step(f.x, 0.75) * step(0.3, f.y) * step(f.y, 0.7);
      col += uColor2 * led * on * 1.5;
    } else if (a.y > 0.6) {
      col += uColor * smoothstep(0.35, 0.5, abs(fract(vL.x * 9.0) - 0.5)) * 0.6;
    }
  } else if (uPat < 2.5) {
    if (abs(N.x) > 0.6 || abs(N.z) > 0.6) {
      vec2 g = (abs(N.x) > 0.6 ? vL.zy : vL.xy) * 5.0;
      vec2 id = floor(g); vec2 f = fract(g);
      float h = hash21(id);
      float l1 = step(0.45, h) * smoothstep(0.42, 0.5, abs(f.x - 0.5));
      float l2 = step(0.45, hash21(id + 17.0)) * smoothstep(0.42, 0.5, abs(f.y - 0.5));
      float node = step(0.78, hash21(id + 31.0)) * (1.0 - ss(0.12, 0.2, length(f - 0.5)));
      float pulse = 0.6 + 0.4 * sin(uTime * 2.0 + h * 20.0);
      col += uColor * (l1 + l2) * 0.6 * pulse + uColor2 * node * 1.4;
    }
  } else if (uPat < 3.5) {
    float hgt = clamp(vL.y / 1.4, 0.0, 1.0);
    col = mix(uColor * 0.22, uColor * 1.25, hgt) + uColor2 * fres * 1.2 + uColor * spow(fres, 4.0) * 1.5;
  } else if (uPat < 4.5) {
    col += uColor2 * (1.0 - ss(0.0, 0.07, abs(length(vL.xz) - 0.27))) * 1.4;
    col += uColor2 * step(vL.y, 0.05) * 0.5;
  } else if (uPat < 5.5) {
    // pat 5: portal membrane — swirling energy disc in the local XY plane
    float rad = length(vL.xy);
    float ang = atan(vL.y, vL.x);
    float sw = sin(ang * 3.0 - uTime * 2.2 + rad * 9.0);
    float core = 1.0 - ss(0.15, 0.95, rad);
    col = uColor * (0.10 + 0.80 * core) + uColor2 * sw * 0.4 * core;
    col += uColor2 * spow(core, 4.0) * 1.4;
    col += uColor * spow(1.0 - ss(0.0, 0.1, abs(rad - 0.62)), 3.0) * 1.2;
  } else {
    // pat 6: scan beam — bright at the emitter, fading down the cone
    float bh = clamp((vL.y + 0.31) / 0.62, 0.0, 1.0);
    col = uColor * bh * 0.85 + uColor2 * bh * bh * 0.7;
    col += uColor * spow(bh, 6.0) * 0.9;
  }
  col += uSel * vec3(0.6, 0.85, 1.0) * (0.12 + fres * 1.2);
  gl_FragColor = vec4(col, 1.0);
}`;

const KELP_VS = /* glsl */ `
attribute float aPh;
uniform float uTime;
varying vec2 vUv; varying vec3 vW;
void main(){
  vUv = uv;
  vec3 p = position;
  float t = uv.y;
  p.x += sin(uTime * 1.1 + aPh + t * 2.6) * t * t * 0.38;
  p.z += cos(uTime * 0.9 + aPh * 1.3 + t * 2.1) * t * t * 0.22;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const KELP_FS = /* glsl */ `
uniform vec3 uColor, uColor2;
uniform float uTime, uSel;
varying vec2 vUv; varying vec3 vW;
${COMMON_GLSL}
void main(){
  float t = clamp(vUv.y, 0.0, 1.0), e = abs(vUv.x - 0.5) * 2.0;
  vec3 col = uColor * (0.08 + 0.35 * t + 0.95 * spow(e, 3.0) + 0.35 * (1.0 - ss(0.0, 0.14, e))) + uColor2 * spow(t, 5.0) * 1.0;
  col += uSel * vec3(0.6, 0.85, 1.0) * (0.15 + 0.5 * e);
  gl_FragColor = vec4(col, 1.0);
}`;

function holo(U, o) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uColor: { value: new THREE.Color(o.color) }, uColor2: { value: new THREE.Color(o.color2 || o.color) },
      uPat: { value: o.pat || 0 }, uBase: { value: o.base ?? 0.25 }, uRim: { value: o.rim ?? 0.9 }, uSel: { value: 0 },
    },
    vertexShader: HOLO_VS, fragmentShader: HOLO_FS, vertexColors: !!o.vertexColors, side: THREE.DoubleSide,
    transparent: !!o.transparent, blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: !o.additive,
  });
}
const setHolo = (m, c1, c2) => { m.uniforms.uColor.value.set(c1); m.uniforms.uColor2.value.set(c2); };

// ───────────────────────────── geometry ─────────────────────────────
function kelpGeometry(seed) {
  const rng = mulberry32(seed), pos = [], uv = [], ph = [], idx = [];
  let n = 0;
  const blades = 6 + Math.floor(rng() * 3);
  for (let b = 0; b < blades; b++) {
    const a = rng() * TAU, r = rng() * 0.3, bx = Math.cos(a) * r, bz = Math.sin(a) * r;
    const h = 1.4 + rng() * 1.4, w = 0.09 + rng() * 0.07, yaw = rng() * TAU, lean = 0.15 + rng() * 0.35, la = rng() * TAU, phase = rng() * TAU;
    const N = 14, base = n;
    for (let i = 0; i <= N; i++) {
      const t = i / N, ww = w * (1 - 0.75 * t * t) * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, t * 1.6 + 0.15)));
      const cx = bx + Math.cos(la) * lean * t * t, cz = bz + Math.sin(la) * lean * t * t;
      const ox = Math.cos(yaw) * ww, oz = Math.sin(yaw) * ww;
      pos.push(cx - ox, t * h, cz - oz, cx + ox, t * h, cz + oz);
      uv.push(0, t, 1, t); ph.push(phase, phase);
      n += 2;
    }
    for (let i = 0; i < N; i++) { const q = base + i * 2; idx.push(q, q + 1, q + 3, q, q + 3, q + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aPh', new THREE.Float32BufferAttribute(ph, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function coralGeometry(seed) {
  const rng = mulberry32(seed), parts = [], up = new THREE.Vector3(0, 1, 0);
  const grow = (base, dir, len, rad, depth) => {
    const end = base.clone().addScaledVector(dir, len);
    const g = new THREE.CylinderGeometry(rad * 0.72, rad, len, 6, 1, true);
    g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir));
    g.translate(base.x, base.y, base.z);
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const h = 0.22 + 0.78 * clamp(p.getY(i) / 1.35, 0, 1); col.set([h, h, h], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g);
    if (depth <= 0) return;
    const kids = 2 + (rng() < 0.35 ? 1 : 0);
    for (let i = 0; i < kids; i++) {
      const nd = dir.clone().add(new THREE.Vector3(rng() - 0.5, rng() * 0.35, rng() - 0.5).multiplyScalar(1.15)).normalize();
      grow(end, nd, len * (0.62 + rng() * 0.2), rad * 0.68, depth - 1);
    }
  };
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + rng();
    grow(new THREE.Vector3(Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1), new THREE.Vector3(Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4).normalize(), 0.42, 0.085, 3);
  }
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

function crystalGeometry(seed) {
  const rng = mulberry32(seed), parts = [];
  const n = 5 + Math.floor(rng() * 3);
  for (let i = 0; i < n; i++) {
    const main = i === 0, h = main ? 1.3 : 0.45 + rng() * 0.7, r = main ? 0.2 : 0.09 + rng() * 0.1;
    const body = new THREE.CylinderGeometry(r, r * 0.85, h, 6, 1, false);
    body.translate(0, h / 2, 0);
    const tip = new THREE.ConeGeometry(r, r * 1.6, 6, 1, false);
    tip.translate(0, h + r * 0.8, 0);
    const g = mergeGeometries([body, tip]);
    body.dispose(); tip.dispose();
    if (!main) {
      const a = (i / (n - 1)) * TAU + rng();
      g.applyMatrix4(new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationZ(0.25 + rng() * 0.4)));
      g.translate(Math.sin(a) * 0.14, 0, Math.cos(a) * 0.14);
    }
    parts.push(g);
  }
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

// ── new props: shell / ruin / treasure / ufo / portal ─────────────────────

// one half of a clam: a ribbed dome with a rim lip, built around its own origin so the
// hinge can be applied by the mesh. The ribs are radial and live in the vertex colours,
// which the hologram shader reads as brightness.
function shellHalf(r, upper, ribs = 14) {
  const dome = new THREE.SphereGeometry(r, 56, 14, 0, TAU, upper ? 0 : Math.PI / 2, Math.PI / 2);
  const lip = new THREE.TorusGeometry(r, 0.012, 6, 40);
  lip.rotateX(Math.PI / 2);
  const parts = [dome, lip];
  parts.forEach((q, pi) => {
    const p = q.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const t = upper ? clamp(1 - y / r, 0, 1) : clamp((y + r) / (r * 1.4), 0, 1);
      let h = 0.3 + 0.7 * t;
      if (pi === 0) {           // ribs fade out towards the apex, where the angle is undefined
        const rr = Math.min(1, Math.hypot(x, z) / r), wave = 0.5 + 0.5 * Math.cos(Math.atan2(z, x) * ribs);
        h *= 1 - 0.42 * rr * (1 - wave);
      }
      col.set([h, h, h], i * 3);
    }
    q.setAttribute('color', new THREE.BufferAttribute(col, 3));
  });
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

// flat brightness for small parts that share a vertex-colour material
const tint = (g, h) => { g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(h), 3)); return g; };

// broken stone column: the top ring of the shaft is chewed away, runes glow on the faces
function ruinGeometry(seed) {
  const rng = mulberry32(seed), parts = [];
  const shaft = new THREE.CylinderGeometry(0.2, 0.27, 1.8, 12, 3, false);
  shaft.translate(0, 0.9, 0);
  const p = shaft.attributes.position;
  let maxY = -1e9;
  for (let i = 0; i < p.count; i++) maxY = Math.max(maxY, p.getY(i));
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) < maxY - 1e-4) continue;
    const x = p.getX(i), z = p.getZ(i);
    if (Math.abs(x) < 1e-6 && Math.abs(z) < 1e-6) { p.setY(i, maxY - 0.14); continue; }
    const a = Math.atan2(z, x);
    p.setY(i, maxY - (0.12 + 0.3 * (0.5 + 0.5 * Math.sin(a * 2.7 + 1.1))));
    const rr = 0.2 + 0.035 * (0.5 + 0.5 * Math.sin(a * 4.3));
    p.setX(i, Math.cos(a) * rr);
    p.setZ(i, Math.sin(a) * rr);
  }
  shaft.computeVertexNormals();
  parts.push(shaft);
  const plinth = new THREE.CylinderGeometry(0.32, 0.4, 0.13, 10);
  plinth.translate(0, 0.065, 0);
  parts.push(plinth);
  for (let i = 0; i < 3; i++) {
    const a = rng() * TAU, d = 0.34 + rng() * 0.12;
    const chunk = new THREE.CylinderGeometry(0.09 + rng() * 0.05, 0.11 + rng() * 0.05, 0.14 + rng() * 0.1, 6);
    chunk.rotateZ(Math.PI / 2 + (rng() - 0.5) * 0.8);
    chunk.rotateY(rng() * TAU);
    chunk.translate(Math.cos(a) * d, 0.12, Math.sin(a) * d);
    parts.push(chunk);
  }
  const g = mergeGeometries(parts);
  parts.forEach((x) => x.dispose());
  return g;
}

// chest body: four walls and a floor, open on top so the gold light spills out
function treasureBodyGeometry() {
  const parts = [];
  const floor = new THREE.BoxGeometry(0.74, 0.07, 0.52); floor.translate(0, 0.035, 0);
  const front = new THREE.BoxGeometry(0.74, 0.36, 0.05); front.translate(0, 0.24, 0.235);
  const back = new THREE.BoxGeometry(0.74, 0.36, 0.05); back.translate(0, 0.24, -0.235);
  const left = new THREE.BoxGeometry(0.05, 0.36, 0.42); left.translate(-0.345, 0.24, 0);
  const right = new THREE.BoxGeometry(0.05, 0.36, 0.42); right.translate(0.345, 0.24, 0);
  parts.push(floor, front, back, left, right);
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

// half cylinder lid, hinged at the back edge and tipped open
function treasureLidGeometry() {
  const lid = new THREE.CylinderGeometry(0.26, 0.26, 0.74, 20, 1, false, 0, Math.PI);
  lid.rotateX(-Math.PI / 2);          // axis -> Z, dome up, flat face down
  lid.rotateY(Math.PI / 2);           // axis -> X
  lid.translate(0, 0, 0.26);          // hinge edge to the local origin
  lid.applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0.42, -0.26).multiply(new THREE.Matrix4().makeRotationX(-0.9)));
  return lid;
}

// gold trim: front lock plate plus a heap of coins lying on the light pool
function treasureTrimGeometry(seed) {
  const rng = mulberry32(seed), parts = [];
  const lock = new THREE.BoxGeometry(0.14, 0.17, 0.05); lock.translate(0, 0.28, 0.27);
  parts.push(lock);
  for (let i = 0; i < 6; i++) {
    const r = 0.045 + rng() * 0.02;
    const coin = new THREE.SphereGeometry(r, 12, 9);
    coin.translate((rng() - 0.5) * 0.42, 0.31 + r, (rng() - 0.5) * 0.26);
    parts.push(coin);
  }
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

function ufoHullGeometry() {
  const hull = new THREE.SphereGeometry(0.5, 30, 16);
  hull.scale(1, 0.3, 1);
  hull.translate(0, 0.78, 0);
  return hull;
}

function ufoDomeGeometry() {
  const dome = new THREE.SphereGeometry(0.24, 22, 12, 0, TAU, 0, Math.PI / 2);
  dome.translate(0, 0.92, 0);
  return dome;
}

// glowing rim ring + six running lights
function ufoRimGeometry() {
  const parts = [];
  const ring = new THREE.TorusGeometry(0.5, 0.026, 8, 44);
  ring.rotateX(Math.PI / 2);
  ring.translate(0, 0.78, 0);
  parts.push(ring);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const lamp = new THREE.SphereGeometry(0.035, 10, 8);
    lamp.translate(Math.cos(a) * 0.42, 0.8, Math.sin(a) * 0.42);
    parts.push(lamp);
  }
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

// open cone, kept centred so the shader can fade it from the emitter downwards
function ufoBeamGeometry() {
  const beam = new THREE.ConeGeometry(0.42, 0.62, 24, 1, true);
  return beam;
}

// sparks orbiting the portal ring
function portalSparkGeometry() {
  const parts = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const s = new THREE.SphereGeometry(0.035, 10, 8);
    s.translate(Math.cos(a) * 0.82, Math.sin(a) * 0.82, 0);
    parts.push(s);
  }
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

// ── 1.7 小黄鸭：局部 y=0 是水面，身体有一小半浸在水里，脸朝 +z（对着缸外的人）
function duckBodyGeometry() {
  const body = new THREE.SphereGeometry(0.26, 24, 16);
  body.scale(1.15, 0.85, 1.45);
  body.translate(0, 0.12, -0.02);
  const tail = new THREE.ConeGeometry(0.09, 0.2, 12);
  tail.rotateX(-0.9);
  tail.translate(0, 0.29, -0.34);
  const head = new THREE.SphereGeometry(0.19, 24, 16);
  head.scale(1, 0.95, 1);
  head.translate(0, 0.43, 0.15);
  const g = mergeGeometries([body, head, tail]);
  body.dispose(); head.dispose(); tail.dispose();
  return g;
}
function duckBeakGeometry() {
  const g = new THREE.SphereGeometry(0.085, 16, 10);
  g.scale(1.0, 0.42, 1.05);
  g.translate(0, 0.40, 0.335);
  return g;
}
function duckEyeGeometry() {
  const parts = [];
  for (const s of [-1, 1]) { const e = new THREE.SphereGeometry(0.026, 10, 8); e.translate(s * 0.09, 0.48, 0.30); parts.push(e); }
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

// ── 1.7 霓虹皮球：球面按经度分成亮暗相间的六瓣，滚起来能看出在转；球心在原点（roller 组负责离地 0.3）
function ballGeometry() {
  const g = new THREE.SphereGeometry(0.3, 26, 18);
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const k = Math.floor(((a + Math.PI) / TAU) * 6) % 2 ? 1.0 : 0.42;
    col[i * 3] = k; col[i * 3 + 1] = k; col[i * 3 + 2] = k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// ── 1.8 八音盒：木头盒子 + 盖子边 + 侧面的发条摇柄；滚筒和飘出来的音符在 build 里单独建
function musicBoxGeometry() {
  const base = new THREE.BoxGeometry(0.56, 0.2, 0.42); base.translate(0, 0.1, 0);
  const lip = new THREE.BoxGeometry(0.62, 0.045, 0.48); lip.translate(0, 0.222, 0);
  const g = mergeGeometries([base, lip]);
  base.dispose(); lip.dispose();
  return g;
}
// 横放的滚筒，轴线沿 X；柱面按角度分成明暗相间的条纹，转起来能看出来在转
function musicDrumGeometry() {
  const g = new THREE.CylinderGeometry(0.075, 0.075, 0.34, 16, 1, false);
  g.rotateZ(Math.PI / 2);
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getY(i));
    const k = Math.floor(((a + Math.PI) / TAU) * 10) % 2 ? 1.0 : 0.45;
    col[i * 3] = k; col[i * 3 + 1] = k; col[i * 3 + 2] = k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
// 侧面的发条摇柄：一小段轴 + 一圈把手
function musicCrankGeometry() {
  const stem = new THREE.CylinderGeometry(0.014, 0.014, 0.1, 8); stem.rotateZ(Math.PI / 2); stem.translate(0.34, 0.13, 0);
  const knob = new THREE.TorusGeometry(0.05, 0.013, 6, 14); knob.rotateY(Math.PI / 2); knob.translate(0.4, 0.13, 0);
  const g = mergeGeometries([stem, knob]);
  stem.dispose(); knob.dispose();
  return g;
}

function build(def, colorIdx, U, seed) {
  const g = new THREE.Group(), mats = [];
  const c1 = def.palette[colorIdx % def.palette.length], c2 = def.palette[(colorIdx + 1) % def.palette.length];
  let recolor;
  if (def.id === 'kelp') {
    const m = new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uColor: { value: new THREE.Color(c1) }, uColor2: { value: new THREE.Color(c2) }, uSel: { value: 0 } }, vertexShader: KELP_VS, fragmentShader: KELP_FS, side: THREE.DoubleSide });
    mats.push(m); g.add(new THREE.Mesh(kelpGeometry(seed), m));
    recolor = (a, b) => setHolo(m, a, b);
  } else if (def.id === 'coral') {
    const m = holo(U, { color: c1, color2: c2, pat: 0, base: 0.5, rim: 0.8, vertexColors: true });
    mats.push(m); g.add(new THREE.Mesh(coralGeometry(seed), m));
    recolor = (a, b) => setHolo(m, a, b);
  } else if (def.id === 'crystal') {
    const m = holo(U, { color: c1, color2: c2, pat: 3 });
    mats.push(m); g.add(new THREE.Mesh(crystalGeometry(seed), m));
    recolor = (a, b) => setHolo(m, a, b);
  } else if (def.id === 'server') {
    const m = holo(U, { color: '#3a4666', color2: c1, pat: 1, base: 0.5, rim: 0.8 });
    const low = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.6, 0.72), m); low.position.y = 0.3;
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.5, 0.6), m); top.position.set(0.06, 0.85, 0.02);
    const finM = holo(U, { color: c1, color2: c2, pat: 0, base: 0.8, rim: 1.0 });
    mats.push(m, finM);
    for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.5), finM); f.position.set(-0.2 + i * 0.14, 1.17, 0.02); g.add(f); }
    g.add(low, top); g.rotation.z = 0.06;
    recolor = (a, b) => { m.uniforms.uColor2.value.set(a); setHolo(finM, a, b); };
  } else if (def.id === 'slab') {
    const m = holo(U, { color: c1, color2: c2, pat: 2, base: 0.1, rim: 0.5 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.5, 0.17), m);
    body.position.y = 0.76; body.rotation.z = 0.13;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 0.16, 7), m); base.position.y = 0.08;
    mats.push(m); g.add(body, base);
    recolor = (a, b) => setHolo(m, a, b);
  } else if (def.id === 'vent') {
    const m = holo(U, { color: '#34405e', color2: c1, pat: 4, base: 0.6, rim: 0.9 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.37, 0.22, 20), m); body.position.y = 0.11;
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 16), holo(U, { color: c2, color2: c1, pat: 0, base: 1.6, rim: 0.4 }));
    core.position.y = 0.225;
    mats.push(m, core.material); g.add(body, core);
    recolor = (a, b) => { m.uniforms.uColor2.value.set(a); setHolo(core.material, b, a); };
  } else if (def.id === 'shell') {
    const shellMat = holo(U, { color: c1, color2: c2, pat: 0, base: 0.45, rim: 1.0, vertexColors: true });
    const pearlMat = holo(U, { color: c2, color2: c1, pat: 0, base: 1.7, rim: 0.5 });
    const bowl = new THREE.Group();
    bowl.rotation.x = 0.35;          // tip the open mouth up and forward
    bowl.position.y = 0.3;
    bowl.add(new THREE.Mesh(shellHalf(0.3, false), shellMat));
    // the upper shell hangs from a hinge on the back rim and breathes open and shut a little
    const lid = new THREE.Group();
    lid.position.set(0, 0.01, -0.3);
    const lidMesh = new THREE.Mesh(shellHalf(0.29, true), shellMat);
    lidMesh.position.z = 0.29;
    lid.add(lidMesh, new THREE.Mesh(tint(new THREE.SphereGeometry(0.045, 12, 8), 0.9), shellMat));
    bowl.add(lid);
    const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 20, 14), pearlMat);
    pearl.position.set(0, 0, 0.04);
    bowl.add(pearl);
    mats.push(shellMat, pearlMat);
    g.add(bowl);
    g.userData.tick = (t) => { lid.rotation.x = -0.95 + 0.12 * Math.sin(t * 0.6 + (seed || 0) * 0.37); };
    recolor = (a, b) => { setHolo(shellMat, a, b); setHolo(pearlMat, b, a); };
  } else if (def.id === 'ruin') {
    const m = holo(U, { color: c1, color2: c2, pat: 2, base: 0.22, rim: 0.7 });
    const mesh = new THREE.Mesh(ruinGeometry(seed), m);
    mats.push(m); g.add(mesh);
    recolor = (a, b) => setHolo(m, a, b);
  } else if (def.id === 'treasure') {
    const wood = holo(U, { color: '#4a3a24', color2: c1, pat: 2, base: 0.4, rim: 0.8 });
    const gold = holo(U, { color: c1, color2: c2, pat: 0, base: 1.2, rim: 1.1 });
    const glow = holo(U, { color: '#fff6cf', color2: c1, pat: 0, base: 2.4, rim: 0.3 });
    const body = new THREE.Mesh(treasureBodyGeometry(), wood);
    const lid = new THREE.Mesh(treasureLidGeometry(), wood);
    const pool = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.02, 0.36), glow);
    pool.position.y = 0.3;
    const trim = new THREE.Mesh(treasureTrimGeometry(seed), gold);
    mats.push(wood, gold, glow);
    g.add(body, lid, pool, trim);
    recolor = (a, b) => { wood.uniforms.uColor2.value.set(a); setHolo(gold, a, b); setHolo(glow, b, a); };
  } else if (def.id === 'ufo') {
    const hull = holo(U, { color: '#5d6c92', color2: c1, pat: 1, base: 0.5, rim: 0.9 });
    const dome = holo(U, { color: c2, color2: c1, pat: 0, base: 1.2, rim: 0.7, transparent: true, additive: true });
    const rim = holo(U, { color: c1, color2: c2, pat: 0, base: 2.0, rim: 0.4 });
    const beam = holo(U, { color: c1, color2: c2, pat: 6, base: 1.0, rim: 0.5, transparent: true, additive: true });
    const saucer = new THREE.Group();
    saucer.add(new THREE.Mesh(ufoHullGeometry(), hull));
    saucer.add(new THREE.Mesh(ufoDomeGeometry(), dome));
    saucer.add(new THREE.Mesh(ufoRimGeometry(), rim));
    const beamG = new THREE.Group();
    beamG.add(new THREE.Mesh(ufoBeamGeometry(), beam));
    beamG.position.y = 0.35;
    mats.push(hull, dome, rim, beam);
    g.add(saucer, beamG);
    g.userData.tick = (t) => { saucer.position.y = Math.sin(t * 0.9) * 0.05; beamG.rotation.y = t * 0.7; };
    recolor = (a, b) => { hull.uniforms.uColor2.value.set(a); setHolo(dome, b, a); setHolo(rim, a, b); setHolo(beam, a, b); };
  } else if (def.id === 'portal') {
    const ringMat = holo(U, { color: c1, color2: c2, pat: 0, base: 1.9, rim: 0.5 });
    const innerMat = holo(U, { color: c2, color2: c1, pat: 0, base: 1.4, rim: 0.4 });
    const memMat = holo(U, { color: c1, color2: c2, pat: 5, base: 1.0, rim: 0.6, transparent: true, additive: true });
    const sparkMat = holo(U, { color: c2, color2: c1, pat: 0, base: 2.2, rim: 0.3, transparent: true, additive: true });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.05, 12, 64), ringMat);
    const inner = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.016, 8, 56), innerMat);
    const mem = new THREE.Mesh(new THREE.CircleGeometry(0.66, 56), memMat);
    const sparks = new THREE.Mesh(portalSparkGeometry(), sparkMat);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.06, 12), ringMat);
    pad.position.y = 0.03;
    for (const m of [ring, inner, mem, sparks]) m.position.y = 0.78;
    mats.push(ringMat, innerMat, memMat, sparkMat);
    g.add(ring, inner, mem, sparks, pad);
    g.userData.tick = (t) => { ring.rotation.z = t * 0.4; inner.rotation.z = -t * 0.75; mem.rotation.z = -t * 0.5; sparks.rotation.z = t * 1.2; };
    recolor = (a, b) => { setHolo(ringMat, a, b); setHolo(innerMat, b, a); setHolo(memMat, a, b); setHolo(sparkMat, b, a); };
  } else if (def.id === 'duck') {
    const bodyMat = holo(U, { color: c1, color2: c2, pat: 0, base: 1.25, rim: 0.55 });
    const beakMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff8a2a').multiplyScalar(1.25) });
    const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#1b1408') });
    g.add(new THREE.Mesh(duckBodyGeometry(), bodyMat));
    g.add(new THREE.Mesh(duckBeakGeometry(), beakMat));
    g.add(new THREE.Mesh(duckEyeGeometry(), eyeMat));
    mats.push(bodyMat, beakMat, eyeMat);
    // 漂在水面上：随水波轻轻起伏，被碰到时会晃；换大缸后水位变了也会自己贴回水面
    g.userData.tick = (t, it) => {
      const w = it && it.wigT > 0 ? it.wigT : 0;
      g.position.y = T.WATER + Math.sin(t * 1.7 + (seed || 1) * 0.0017) * 0.028 - 0.02;
      g.rotation.x = Math.sin(t * 1.15 + (seed || 1) * 0.013) * 0.055;
      g.rotation.z = Math.sin(t * 1.45 + (seed || 1) * 0.019) * 0.06 + Math.sin(t * 23) * w * 0.26;
    };
    recolor = (a, b) => setHolo(bodyMat, a, b);
  } else if (def.id === 'ball') {
    const m = holo(U, { color: c1, color2: c2, pat: 0, base: 1.05, rim: 0.85, vertexColors: true });
    const roller = new THREE.Group();
    roller.position.y = 0.3;
    roller.add(new THREE.Mesh(ballGeometry(), m));
    g.add(roller);
    g.userData.ball = roller;                    // 滚动时由 main.js 转动这个内层（不会影响装饰的朝向）
    mats.push(m);
    recolor = (a, b) => setHolo(m, a, b);
  } else if (def.id === 'music') {
    const wood = holo(U, { color: '#4a3a24', color2: c1, pat: 2, base: 0.45, rim: 0.8 });
    const gold = holo(U, { color: c1, color2: c2, pat: 0, base: 1.25, rim: 1.0 });
    const drumMat = holo(U, { color: c2, color2: c1, pat: 0, base: 1.1, rim: 0.8, vertexColors: true });
    const noteMat = holo(U, { color: '#fff3b0', color2: c1, pat: 0, base: 2.2, rim: 0.3, transparent: true, additive: true });
    const box = new THREE.Mesh(musicBoxGeometry(), wood);
    const drum = new THREE.Mesh(musicDrumGeometry(), drumMat); drum.position.y = 0.335;
    const crank = new THREE.Mesh(musicCrankGeometry(), gold);
    const notes = new THREE.Group();
    for (let i = 0; i < 3; i++) { const n = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), noteMat); n.visible = false; notes.add(n); }
    mats.push(wood, gold, drumMat, noteMat);
    g.add(box, drum, crank, notes);
    // 响着的时候（it.playUntil > 当前时间，由 main.js 在点它时设置）滚筒飞快地转、音符绕着盒子往上飘
    let spin = 0, lastT = 0;
    g.userData.tick = (t, it) => {
      const on = !!(it && it.playUntil && t < it.playUntil);
      const dtt = Math.min(0.05, Math.max(0, t - lastT)); lastT = t;
      spin += dtt * (on ? 6.5 : 0.12);
      drum.rotation.x = spin;
      for (let i = 0; i < notes.children.length; i++) {
        const n = notes.children[i];
        n.visible = on;
        if (!on) continue;
        const u = (t * 0.42 + i / 3) % 1;
        n.position.set(Math.sin(u * TAU + i * 2.1) * 0.24, 0.5 + u * 0.5, Math.cos(u * TAU + i * 2.1) * 0.18);
        n.scale.setScalar(1 - 0.5 * u);
      }
    };
    recolor = (a, b) => { wood.uniforms.uColor2.value.set(a); setHolo(gold, a, b); setHolo(drumMat, b, a); setHolo(noteMat, '#fff3b0', a); };
  } else {       // arch
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c1).multiplyScalar(1.5) });
    const m2 = new THREE.MeshBasicMaterial({ color: new THREE.Color(c2).multiplyScalar(1.1) });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.045, 10, 48, Math.PI), m);
    const inner = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.015, 6, 48, Math.PI), m2);
    mats.push(m, m2);
    for (const s of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.3), m2); foot.position.set(s * 0.75, 0.05, 0); g.add(foot);
    }
    g.add(ring, inner);
    recolor = (a, b) => { m.color.set(a).multiplyScalar(1.5); m2.color.set(b).multiplyScalar(1.1); };
  }
  g.userData.mats = mats; g.userData.recolor = recolor;
  return g;
}

// ───────────────────────────── system ─────────────────────────────
export function createDecorSystem(scene, U) {
  const items = [];
  let selected = null, seedCounter = 1000;

  // glowing ring on the floor under the selected item
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.93, 1.0, 56), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.visible = false; ring.renderOrder = 2;
  scene.add(ring);

  function apply(it) {
    it.group.position.set(it.x, it.def.surface ? T.WATER : 0, it.z);
    it.group.rotation.y = it.rot;
    it.group.scale.setScalar(it.scale);
    it.r = it.def.r * it.scale; it.h = it.def.h * it.scale;
  }

  function add(type, o = {}) {
    const def = DECOR.find((d) => d.id === type) || DECOR[0];
    const color = o.c ?? Math.floor(Math.random() * def.palette.length);
    const group = build(def, color, U, seedCounter++ * 7919 + 13);
    const it = {
      id: o.id || uid(), kind: 'decor', t: def.id, def, x: o.x ?? 0, z: o.z ?? 0, rot: o.r ?? rnd(0, TAU), scale: o.s ?? 1, color,
      group, mats: group.userData.mats, recolor: group.userData.recolor, ghost: !!def.ghost, emitter: !!def.emitter, r: def.r, h: def.h,
    };
    apply(it); clampToTank(it);
    items.push(it); scene.add(group);
    return it;
  }

  function remove(it) {
    const i = items.indexOf(it);
    if (i < 0) return;
    items.splice(i, 1);
    scene.remove(it.group);
    it.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    it.mats.forEach((m) => m.dispose());
    if (selected === it) setSelected(null);
  }

  function clear() { for (const it of [...items]) remove(it); }

  function clampToTank(it) {
    const mx = Math.max(0, T.HX - it.r - 0.12), mz = Math.max(0, T.HZ - it.r - 0.12);
    it.x = clamp(it.x, -mx, mx); it.z = clamp(it.z, -mz, mz);
  }

  // push an item out of its neighbours so props do not stack on top of each other
  function resolve(it) {
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (const o of items) {
        if (o === it) continue;
        // 水面上的玩具只和水面上的互相避让，和缸底的装饰互不相干
        if (!!o.def.surface !== !!it.def.surface) continue;
        let dx = it.x - o.x, dz = it.z - o.z;
        const min = (it.r + o.r) * 0.9, d = Math.hypot(dx, dz);
        if (d < min) {
          if (d < 1e-3) { dx = 1; dz = 0; } else { dx /= d; dz /= d; }
          it.x = o.x + dx * min; it.z = o.z + dz * min;
          moved = true;
        }
      }
      clampToTank(it);
      if (!moved) break;
    }
    apply(it);
  }

  const moveTo = (it, x, z) => { it.x = x; it.z = z; resolve(it); };

  function setSelected(it) {
    // the arch is built from MeshBasicMaterial, which has no uniforms
    if (selected) for (const m of selected.mats) if (m.uniforms && m.uniforms.uSel) m.uniforms.uSel.value = 0;
    selected = it || null;
    if (selected) for (const m of selected.mats) if (m.uniforms && m.uniforms.uSel) m.uniforms.uSel.value = 1;
    ring.visible = !!selected;
    if (selected) { ring.position.set(selected.x, selected.def.surface ? T.WATER + 0.02 : 0.035, selected.z); ring.scale.setScalar(selected.r * 1.2); }
  }

  function recolor(it) {
    it.color = (it.color + 1) % it.def.palette.length;
    it.recolor(it.def.palette[it.color], it.def.palette[(it.color + 1) % it.def.palette.length]);
  }

  function rotate(it, d) { it.rot += d; apply(it); }

  function setScale(it, s) {
    it.scale = clamp(s, 0.6, 1.6);
    apply(it); resolve(it);
    if (selected === it) ring.scale.setScalar(it.r * 1.2);
  }

  function update(dt, time) {
    if (selected) {
      ring.material.opacity = 0.55 + 0.35 * Math.sin(time * 4);
      ring.material.color.copy(U.uA.value).multiplyScalar(1.6);
      ring.position.set(selected.x, selected.def.surface ? T.WATER + 0.02 : 0.035, selected.z);
    }
    // props that animate themselves (ufo, portal, duck) expose userData.tick
    for (const it of items) { const tick = it.group.userData.tick; if (tick) tick(time, it); }
  }

  const serialize = () => items.map((it) => ({ id: it.id, t: it.t, x: +it.x.toFixed(3), z: +it.z.toFixed(3), r: +it.rot.toFixed(3), s: +it.scale.toFixed(3), c: it.color }));
  const load = (list) => { for (const o of list || []) if (DECOR.some((d) => d.id === o.t)) add(o.t, o); };

  return { items, add, remove, clear, moveTo, resolve, rotate, setScale, setSelected, recolor, update, serialize, load, get selected() { return selected; } };
}
