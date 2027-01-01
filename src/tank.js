// The tank itself: neon frame, glass, water body and surface, glowing floor,
// plinth, the endless grid outside and the backdrop.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { T } from './world.js';
import { COMMON_GLSL } from './glsl.js';

const UV_VS = /* glsl */ `
varying vec2 vUv; varying vec2 vP;
void main(){ vUv = uv; vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const WORLD_VS = /* glsl */ `
varying vec2 vUv; varying vec3 vW; varying vec3 vN;
void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * wp; }`;

const FLOOR_FS = /* glsl */ `
uniform float uTime, uNight; uniform vec3 uA, uB; uniform vec2 uHalf; varying vec2 vP;
${COMMON_GLSL}
void main(){
  vec2 p = vP;
  vec2 f = abs(fract(p * 2.0) - 0.5);
  float line = smoothstep(0.455, 0.5, max(f.x, f.y));
  vec2 f2 = abs(fract(p * 0.5) - 0.5);
  float big = smoothstep(0.485, 0.5, max(f2.x, f2.y));
  float pulse = 0.5 + 0.5 * sin(length(p) * 1.3 - uTime * 1.5);
  float c1 = vnoise(vec3(p * 1.3, uTime * 0.25)), c2 = vnoise(vec3(p * 2.7 + 4.0, uTime * 0.33));
  float caust = pow(smoothstep(0.35, 0.95, c1 * 0.6 + c2 * 0.5), 2.0);
  // 1.9 a slow web of refracted light over the caustics (fine veins, mostly theme colour A so it never muddies)
  float w1 = vnoise(vec3(p * 1.6 + 11.0, uTime * 0.22 + 3.0)), w2 = vnoise(vec3(p * 3.1 - 7.0, uTime * 0.3));
  float web = pow(clamp(1.0 - abs(w1 - w2) * 3.6, 0.0, 1.0), 5.0);
  vec3 col = vec3(0.008, 0.013, 0.034) + uA * (line * (0.025 + 0.1 * pulse) + big * 0.16) + uB * caust * 0.15 + mix(uA, uB, 0.3) * web * (0.07 + 0.13 * uNight);
  // a soft pool of light in the middle of the floor, breathing slowly
  vec2 q = p * vec2(0.55, 0.8);
  col += mix(uA, uB, 0.5) * exp(-dot(q, q) * 0.35) * 0.045 * (0.85 + 0.15 * sin(uTime * 0.6));
  float e = smoothstep(0.0, 0.7, min(uHalf.x - abs(p.x), uHalf.y - abs(p.y)));
  col += uA * (1.0 - e) * 0.1;
  col *= mix(1.0, 0.56, uNight);
  gl_FragColor = vec4(col, 1.0);
}`;

const SURFACE_FS = /* glsl */ `
uniform float uTime, uNight; uniform vec3 uA, uB; uniform vec4 uRip[6]; uniform vec2 uHalf; varying vec2 vP;
${COMMON_GLSL}
void main(){
  vec2 p = vP;
  float n = vnoise(vec3(p * 0.9, uTime * 0.35)), n2 = vnoise(vec3(p * 2.3 + 7.0, uTime * 0.5));
  float w = n * 0.6 + n2 * 0.4;
  // 1.9 caustic veins drifting across the surface so it reads as water from above
  float w1 = vnoise(vec3(p * 0.7 + 2.0, uTime * 0.3)), w2 = vnoise(vec3(p * 1.45 - 5.0, uTime * 0.38));
  float web = pow(clamp(1.0 - abs(w1 - w2) * 3.0, 0.0, 1.0), 5.0);
  vec3 col = mix(uA, uB, smoothstep(0.45, 0.8, w)) * (0.016 + 0.085 * w * w) + mix(uA, vec3(1.0), 0.3) * web * 0.14;
  for (int i = 0; i < 6; i++) {
    float age = uTime - uRip[i].z;
    if (age > 0.0 && age < 2.6) {
      float d = length(p - uRip[i].xy);
      col += uA * (1.0 - ss(0.0, 0.14, abs(d - age * 1.5))) * (1.0 - age / 2.6) * uRip[i].w * 0.9;
    }
  }
  float e = 1.0 - ss(0.0, 0.5, min(uHalf.x - abs(p.x), uHalf.y - abs(p.y)));
  col += uA * e * 0.18;
  col *= mix(1.0, 0.82, uNight);
  gl_FragColor = vec4(col, 1.0);
}`;

// light shafts falling from the surface; each shaft is two crossed planes so it reads from
// any angle. vUv.y runs from the floor (0) up to the surface (1).
const RAY_VS = /* glsl */ `
attribute float aSeed; varying vec2 vUv; varying float vSeed;
void main(){ vUv = uv; vSeed = aSeed; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const RAY_FS = /* glsl */ `
uniform float uTime, uNight; uniform vec3 uA, uB; varying vec2 vUv; varying float vSeed;
${COMMON_GLSL}
void main(){
  float side = pow(max(0.0, 1.0 - abs(vUv.x * 2.0 - 1.0)), 1.7);
  float h = vUv.y;
  float fall = smoothstep(0.0, 0.4, h) * (0.3 + 0.7 * h * h);
  float streak = vnoise(vec3(vUv.x * 4.0 + vSeed * 9.0, h * 1.4 - uTime * 0.1, uTime * 0.16 + vSeed * 5.0));
  float flick = 0.72 + 0.28 * sin(uTime * (0.4 + vSeed * 0.35) + vSeed * 6.283);
  vec3 col = mix(uA, uB, 0.3 + 0.3 * vSeed) * side * fall * (0.3 + 0.7 * streak) * flick * 0.075 * mix(1.0, 0.45, uNight);
  gl_FragColor = vec4(col, 1.0);
}`;

// 1.9 plankton motes: tiny drifting lights inside the water, twinkling with the theme colours.
// aSeed = (phase, speed); aSize is the world-space diameter (scaled by uPx so it stays crisp).
const MOTE_VS = /* glsl */ `
attribute vec2 aSeed; attribute float aSize;
uniform float uTime, uPx;
varying float vTw; varying float vMix;
void main(){
  vec3 p = position;
  float ph = aSeed.x * 6.2831, sp = 0.55 + aSeed.y * 0.9;
  p.x += sin(uTime * 0.13 * sp + ph) * 0.36 + sin(uTime * 0.05 + ph * 2.1) * 0.12;
  p.y += sin(uTime * 0.18 * sp + ph * 1.7) * 0.2;
  p.z += cos(uTime * 0.11 * sp + ph * 0.6) * 0.32;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.55 + 0.45 * sin(uTime * (1.1 + aSeed.y * 2.4) + ph * 3.0);
  vTw = tw * tw;
  vMix = fract(aSeed.x * 7.31 + aSeed.y * 3.17);
  gl_PointSize = clamp(aSize * uPx * (0.7 + 0.3 * tw) / max(0.2, -mv.z), 1.5, 30.0);
}`;

const MOTE_FS = /* glsl */ `
uniform vec3 uA, uB; uniform float uNight;
varying float vTw; varying float vMix;
void main(){
  vec2 q = gl_PointCoord - 0.5;
  float r = length(q) * 2.0;
  float core = exp(-r * r * 7.0);
  float halo = pow(max(0.0, 1.0 - r), 2.4) * 0.32;
  // 2.0 the motes glow brighter after dark like fireflies
  gl_FragColor = vec4(mix(uA, uB, vMix) * (core + halo) * vTw * 0.55 * (1.0 + 1.4 * uNight), 1.0);
}`;

const GLASS_FS = /* glsl */ `
uniform float uTime, uWater, uNight; uniform vec3 uA; uniform vec2 uSize;
varying vec2 vUv; varying vec3 vW; varying vec3 vN;
${COMMON_GLSL}
void main(){
  vec3 V = safeN(cameraPosition - vW);
  float f = fresnel(safeN(vN), V, 3.0);
  vec2 e = min(vUv, 1.0 - vUv) * uSize;
  float edge = 1.0 - ss(0.0, 0.1, min(e.x, e.y));
  float streak = smoothstep(0.9, 1.0, sin((vUv.x * uSize.x + vUv.y * uSize.y * 0.7) * 2.2 + uTime * 0.08));
  // 1.9 the waterline: a shimmering bright edge where the water meets the glass, with a faint glow below it
  float shimmer = 0.75 + 0.25 * sin(vW.x * 2.3 + vW.z * 1.9 + uTime * 0.9);
  float dy = vUv.y - uWater;
  float wline = (1.0 - ss(0.0, 0.011, abs(dy))) * shimmer;
  float wglow = dy < 0.0 ? exp(dy * 11.0) : 0.0;
  gl_FragColor = vec4(uA * (0.005 + 0.12 * f + 0.3 * edge + 0.012 * streak + 0.24 * wline + 0.04 * wglow * (0.5 + 0.5 * f)) * (1.0 - 0.3 * uNight), 1.0);
}`;

const WATER_FS = /* glsl */ `
uniform float uTime, uNight; uniform vec3 uA, uB; uniform vec2 uSize; uniform float uBack;
varying vec2 vUv;
${COMMON_GLSL}
void main(){
  float g = mix(0.25, 1.0, vUv.y);
  vec3 col = (uA * 0.014 + vec3(0.0, 0.004, 0.015)) * g;
  if (uBack > 0.5) {
    vec2 f = abs(fract(vUv * uSize * 0.5) - 0.5);
    col += uA * smoothstep(0.47, 0.5, max(f.x, f.y)) * 0.02;
    col += uA * 0.008 * (1.0 - vUv.y);
    // 1.9 faint refracted light on the back wall, strongest near the surface
    vec2 p = vUv * uSize;
    float c1 = vnoise(vec3(p * 0.9, uTime * 0.18)), c2 = vnoise(vec3(p * 1.8 + 3.0, uTime * 0.22));
    float web = pow(clamp(1.0 - abs(c1 - c2) * 3.2, 0.0, 1.0), 5.0);
    col += mix(uA, uB, 0.35) * web * 0.045 * smoothstep(0.15, 0.95, vUv.y);
  }
  col *= mix(1.0, 0.55, uNight);
  gl_FragColor = vec4(col, 1.0);
}`;

const GRID_FS = /* glsl */ `
uniform float uTime, uNight; uniform vec3 uA; varying vec2 vP;
${COMMON_GLSL}
void main(){
  vec2 f = abs(fract(vP * 0.5) - 0.5);
  float line = smoothstep(0.47, 0.5, max(f.x, f.y));
  float d = length(vP), fade = exp(-d * 0.045);
  float sweep = 0.5 + 0.5 * sin(d * 0.35 - uTime * 0.8);
  gl_FragColor = vec4(uA * line * fade * (0.04 + 0.11 * sweep) * mix(1.0, 0.4, uNight), 1.0);
}`;

const GLOW_FS = /* glsl */ `
uniform vec3 uB; varying vec2 vUv;
${COMMON_GLSL}
void main(){ float r = length(vUv - 0.5) * 2.0; gl_FragColor = vec4(uB * pow(max(0.0, 1.0 - r), 2.0) * 0.11, 1.0); }`;

const BACKDROP_FS = /* glsl */ `
uniform vec3 uBg0, uBg1, uA; uniform float uNight; varying vec3 vW;
${COMMON_GLSL}
void main(){
  vec3 d = normalize(vW);
  float h = d.y * 0.5 + 0.5;
  vec3 col = mix(uBg1, uBg0, smoothstep(0.38, 0.62, h));
  col += uA * 0.025 * exp(-abs(d.y + 0.08) * 16.0);
  col *= mix(1.0, 0.45, uNight);
  float st = step(0.9972, hash31(floor(d * 380.0))) * smoothstep(-0.02, 0.25, d.y);
  col += mix(uA, vec3(1.0), 0.4) * st * 0.6 * (1.0 + 1.1 * uNight);
  gl_FragColor = vec4(col, 1.0);
}`;

export function createTank(scene, U) {
  // 2.0 night mode: one shared 0..1 uniform dims every surface of the tank
  if (!U.uNight) U.uNight = { value: 0 };
  const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };
  // the tank can be rebuilt when it is upgraded, so everything that depends on its size lives in
  // one group that is thrown away and built again; the backdrop never changes and stays outside
  const tank = new THREE.Group();
  scene.add(tank);

  // ripple slots on the water surface (plane-local y is world -z); they survive a rebuild
  const rip = [];
  for (let i = 0; i < 6; i++) rip.push(new THREE.Vector4(0, 0, -100, 0));
  let ripIdx = 0;

  let frameMat, capMat, trimMat, theme = null, night = 0;

  function dispose() {
    tank.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { const m = o.material; if (Array.isArray(m)) m.forEach((x) => x.dispose()); else m.dispose(); }
    });
    tank.clear();
  }

  function build(W, H, D, WATER) {
    const HX = W / 2, HZ = D / 2;
    // neon frame: twelve thin beams
    const beams = [], th = 0.06;
    const beam = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); beams.push(g); };
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) beam(th, H, th, sx * HX, H / 2, sz * HZ);
    for (const y of [0, H]) {
      for (const sz of [-1, 1]) beam(W + th, th, th, 0, y, sz * HZ);
      for (const sx of [-1, 1]) beam(th, th, D, sx * HX, y, 0);
    }
    frameMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    tank.add(new THREE.Mesh(mergeGeometries(beams), frameMat));
    beams.forEach((b) => b.dispose());

    const caps = [];
    for (const sx of [-1, 1]) for (const sy of [0, 1]) for (const sz of [-1, 1]) { const g = new THREE.BoxGeometry(0.15, 0.15, 0.15); g.translate(sx * HX, sy * H, sz * HZ); caps.push(g); }
    capMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    tank.add(new THREE.Mesh(mergeGeometries(caps), capMat));
    caps.forEach((b) => b.dispose());

    // plinth with a glowing trim
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(W + 0.8, 0.5, D + 0.8), new THREE.MeshBasicMaterial({ color: '#070b16' }));
    plinth.position.y = -0.27;
    trimMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const trim = new THREE.Mesh(new THREE.BoxGeometry(W + 0.84, 0.05, D + 0.84), trimMat);
    trim.position.y = -0.1;
    tank.add(plinth, trim);

    // floor
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uNight: U.uNight, uA: U.uA, uB: U.uB, uHalf: { value: new THREE.Vector2(HX, HZ) } }, vertexShader: UV_VS, fragmentShader: FLOOR_FS }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = 0.02;
    tank.add(floor);

    // water surface with ripple slots
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uNight: U.uNight, uA: U.uA, uB: U.uB, uRip: { value: rip }, uHalf: { value: new THREE.Vector2(HX, HZ) } }, vertexShader: UV_VS, fragmentShader: SURFACE_FS, ...add }));
    surface.rotation.x = -Math.PI / 2; surface.position.y = WATER; surface.renderOrder = 7;
    tank.add(surface);

    // light shafts: five slanted columns, each a pair of crossed planes sheared the same way
    const rays = [], rayH = WATER - 0.2;
    const shaft = (x, z, w, lean, yaw, seed) => {
      for (const turn of [0, Math.PI / 2]) {
        const g = new THREE.PlaneGeometry(w, rayH);
        g.translate(0, rayH / 2 + 0.1, 0);
        g.rotateY(yaw + turn);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + p.getY(i) * lean);
        g.translate(x, 0, z);
        g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(p.count).fill(seed), 1));
        rays.push(g);
      }
    };
    const sx = HX / 5, sz = HZ / 3, sw = W / 10;
    shaft(-3.0 * sx, -0.9 * sz, 1.5 * sw, -0.10, 0.35, 0.13);
    shaft(-1.2 * sx, 1.1 * sz, 1.1 * sw, -0.13, 1.2, 0.47);
    shaft(0.5 * sx, -0.2 * sz, 1.7 * sw, -0.09, 2.1, 0.81);
    shaft(2.0 * sx, 1.3 * sz, 1.0 * sw, -0.14, 0.8, 0.29);
    shaft(3.2 * sx, -1.2 * sz, 1.4 * sw, -0.11, 1.7, 0.63);
    const rayMat = new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uNight: U.uNight, uA: U.uA, uB: U.uB }, vertexShader: RAY_VS, fragmentShader: RAY_FS, ...add });
    const rayMesh = new THREE.Mesh(mergeGeometries(rays), rayMat);
    rayMesh.renderOrder = 3;
    rays.forEach((g) => g.dispose());
    tank.add(rayMesh);

    // 1.9 plankton motes: a floating layer of tiny lights. Positions come from a fixed LCG so the
    // tank looks the same every time it is built (no Math.random here).
    {
      let s = 0x9e3779b9 >>> 0;
      const r01 = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
      const N = Math.min(240, Math.round((W * H * D) / 2.0));
      const pos = new Float32Array(N * 3), seed = new Float32Array(N * 2), size = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        pos[i * 3] = (r01() * 2 - 1) * Math.max(0.2, HX - 0.75);
        pos[i * 3 + 1] = 0.45 + r01() * Math.max(0.2, WATER - 0.95);
        pos[i * 3 + 2] = (r01() * 2 - 1) * Math.max(0.2, HZ - 0.75);
        seed[i * 2] = r01(); seed[i * 2 + 1] = r01();
        size[i] = 0.026 + Math.pow(r01(), 2.4) * 0.07;
      }
      const mg = new THREE.BufferGeometry();
      mg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      mg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 2));
      mg.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
      const moteMat = new THREE.ShaderMaterial({
        uniforms: { uTime: U.uTime, uNight: U.uNight, uA: U.uA, uB: U.uB, uPx: U.uPx }, vertexShader: MOTE_VS, fragmentShader: MOTE_FS,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const motes = new THREE.Points(mg, moteMat);
      motes.renderOrder = 2; motes.frustumCulled = false;
      tank.add(motes);
    }

    // glass panes and the tinted water body just inside them
    const pane = (w, h, x, z, ry, mat, order) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat(w, h));
      m.position.set(x, H / 2, z); m.rotation.y = ry; m.renderOrder = order;
      tank.add(m);
    };
    const glass = (w, h) => new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uNight: U.uNight, uA: U.uA, uSize: { value: new THREE.Vector2(w, h) }, uWater: { value: WATER / H } }, vertexShader: WORLD_VS, fragmentShader: GLASS_FS, ...add });
    const water = (back) => (w, h) => new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uNight: U.uNight, uA: U.uA, uB: U.uB, uSize: { value: new THREE.Vector2(w, h) }, uBack: { value: back ? 1 : 0 } }, vertexShader: UV_VS, fragmentShader: WATER_FS, ...add });
    const I = 0.02;
    pane(W - I, H - I, 0, -HZ + I, 0, water(true), 0);
    pane(W - I, H - I, 0, HZ - I, 0, water(false), 0);
    pane(D - I, H - I, HX - I, 0, Math.PI / 2, water(false), 0);
    pane(D - I, H - I, -HX + I, 0, Math.PI / 2, water(false), 0);
    pane(W, H, 0, -HZ, 0, glass, 8);
    pane(W, H, 0, HZ, 0, glass, 8);
    pane(D, H, HX, 0, Math.PI / 2, glass, 8);
    pane(D, H, -HX, 0, Math.PI / 2, glass, 8);

    // endless grid outside, plus a glow under the tank
    const grid = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uNight: U.uNight, uA: U.uA }, vertexShader: UV_VS, fragmentShader: GRID_FS, ...add }));
    grid.rotation.x = -Math.PI / 2; grid.position.y = -0.53; grid.renderOrder = -1;
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, D * 2.3), new THREE.ShaderMaterial({ uniforms: { uB: U.uB }, vertexShader: UV_VS, fragmentShader: GLOW_FS, ...add }));
    glow.rotation.x = -Math.PI / 2; glow.position.y = -0.52; glow.renderOrder = -1;
    tank.add(grid, glow);
  }

  build(T.W, T.H, T.D, T.WATER);

  // backdrop
  const backdropMat = new THREE.ShaderMaterial({
    uniforms: { uBg0: { value: new THREE.Color() }, uBg1: { value: new THREE.Color() }, uNight: U.uNight, uA: U.uA },
    vertexShader: /* glsl */ `varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: BACKDROP_FS, side: THREE.BackSide, depthWrite: false,
  });
  const backdrop = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16), backdropMat);
  backdrop.renderOrder = -2;
  scene.add(backdrop);

  // 2.0 night mode: dims the neon frame, plinth trim and backdrop; the shaders dim themselves
  function applyNight() {
    if (!theme) return;
    frameMat.color.set(theme.a).multiplyScalar(1.2 * (1 - 0.45 * night));
    capMat.color.set(theme.b).multiplyScalar(1.5 * (1 - 0.35 * night));
    trimMat.color.set(theme.b).multiplyScalar(1.2 * (1 - 0.4 * night));
    backdropMat.uniforms.uBg0.value.set(theme.bg0).multiplyScalar(1 - 0.55 * night);
    backdropMat.uniforms.uBg1.value.set(theme.bg1).multiplyScalar(1 - 0.55 * night);
  }

  function setTheme(th) {
    theme = th;
    U.uA.value.set(th.a); U.uB.value.set(th.b);
    applyNight();
  }

  // the tank grew: build it again at the new size
  function setSize() {
    dispose();
    build(T.W, T.H, T.D, T.WATER);
    if (theme) setTheme(theme);
  }

  // ripple on the water surface (plane-local y is world -z)
  function ripple(x, z, strength = 1) { rip[ripIdx++ % rip.length].set(x, -z, U.uTime.value, strength); }

  // 2.0 night strength 0..1 (0 = day, 1 = deep night)
  function setNight(k) { night = Math.max(0, Math.min(1, k)); U.uNight.value = night; applyNight(); }

  return { setTheme, ripple, setSize, setNight };
}
