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
uniform float uTime; uniform vec3 uA, uB; uniform vec2 uHalf; varying vec2 vP;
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
  vec3 col = vec3(0.008, 0.013, 0.034) + uA * (line * (0.025 + 0.1 * pulse) + big * 0.16) + uB * caust * 0.15;
  // a soft pool of light in the middle of the floor, breathing slowly
  vec2 q = p * vec2(0.55, 0.8);
  col += mix(uA, uB, 0.5) * exp(-dot(q, q) * 0.35) * 0.045 * (0.85 + 0.15 * sin(uTime * 0.6));
  float e = smoothstep(0.0, 0.7, min(uHalf.x - abs(p.x), uHalf.y - abs(p.y)));
  col += uA * (1.0 - e) * 0.1;
  gl_FragColor = vec4(col, 1.0);
}`;

const SURFACE_FS = /* glsl */ `
uniform float uTime; uniform vec3 uA, uB; uniform vec4 uRip[6]; uniform vec2 uHalf; varying vec2 vP;
${COMMON_GLSL}
void main(){
  vec2 p = vP;
  float n = vnoise(vec3(p * 0.9, uTime * 0.35)), n2 = vnoise(vec3(p * 2.3 + 7.0, uTime * 0.5));
  float w = n * 0.6 + n2 * 0.4;
  vec3 col = mix(uA, uB, smoothstep(0.45, 0.8, w)) * (0.012 + 0.07 * w * w);
  for (int i = 0; i < 6; i++) {
    float age = uTime - uRip[i].z;
    if (age > 0.0 && age < 2.6) {
      float d = length(p - uRip[i].xy);
      col += uA * (1.0 - ss(0.0, 0.14, abs(d - age * 1.5))) * (1.0 - age / 2.6) * uRip[i].w * 0.9;
    }
  }
  float e = 1.0 - ss(0.0, 0.5, min(uHalf.x - abs(p.x), uHalf.y - abs(p.y)));
  col += uA * e * 0.18;
  gl_FragColor = vec4(col, 1.0);
}`;

// light shafts falling from the surface; each shaft is two crossed planes so it reads from
// any angle. vUv.y runs from the floor (0) up to the surface (1).
const RAY_VS = /* glsl */ `
attribute float aSeed; varying vec2 vUv; varying float vSeed;
void main(){ vUv = uv; vSeed = aSeed; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const RAY_FS = /* glsl */ `
uniform float uTime; uniform vec3 uA, uB; varying vec2 vUv; varying float vSeed;
${COMMON_GLSL}
void main(){
  float side = pow(max(0.0, 1.0 - abs(vUv.x * 2.0 - 1.0)), 1.7);
  float h = vUv.y;
  float fall = smoothstep(0.0, 0.4, h) * (0.3 + 0.7 * h * h);
  float streak = vnoise(vec3(vUv.x * 4.0 + vSeed * 9.0, h * 1.4 - uTime * 0.1, uTime * 0.16 + vSeed * 5.0));
  float flick = 0.72 + 0.28 * sin(uTime * (0.4 + vSeed * 0.35) + vSeed * 6.283);
  vec3 col = mix(uA, uB, 0.3 + 0.3 * vSeed) * side * fall * (0.3 + 0.7 * streak) * flick * 0.075;
  gl_FragColor = vec4(col, 1.0);
}`;

const GLASS_FS = /* glsl */ `
uniform float uTime; uniform vec3 uA; uniform vec2 uSize;
varying vec2 vUv; varying vec3 vW; varying vec3 vN;
${COMMON_GLSL}
void main(){
  vec3 V = safeN(cameraPosition - vW);
  float f = fresnel(safeN(vN), V, 3.0);
  vec2 e = min(vUv, 1.0 - vUv) * uSize;
  float edge = 1.0 - ss(0.0, 0.1, min(e.x, e.y));
  float streak = smoothstep(0.9, 1.0, sin((vUv.x * uSize.x + vUv.y * uSize.y * 0.7) * 2.2 + uTime * 0.08));
  gl_FragColor = vec4(uA * (0.005 + 0.12 * f + 0.3 * edge + 0.012 * streak), 1.0);
}`;

const WATER_FS = /* glsl */ `
uniform vec3 uA; uniform vec2 uSize; uniform float uBack;
varying vec2 vUv;
${COMMON_GLSL}
void main(){
  float g = mix(0.25, 1.0, vUv.y);
  vec3 col = (uA * 0.014 + vec3(0.0, 0.004, 0.015)) * g;
  if (uBack > 0.5) {
    vec2 f = abs(fract(vUv * uSize * 0.5) - 0.5);
    col += uA * smoothstep(0.47, 0.5, max(f.x, f.y)) * 0.02;
    col += uA * 0.008 * (1.0 - vUv.y);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const GRID_FS = /* glsl */ `
uniform float uTime; uniform vec3 uA; varying vec2 vP;
${COMMON_GLSL}
void main(){
  vec2 f = abs(fract(vP * 0.5) - 0.5);
  float line = smoothstep(0.47, 0.5, max(f.x, f.y));
  float d = length(vP), fade = exp(-d * 0.045);
  float sweep = 0.5 + 0.5 * sin(d * 0.35 - uTime * 0.8);
  gl_FragColor = vec4(uA * line * fade * (0.04 + 0.11 * sweep), 1.0);
}`;

const GLOW_FS = /* glsl */ `
uniform vec3 uB; varying vec2 vUv;
${COMMON_GLSL}
void main(){ float r = length(vUv - 0.5) * 2.0; gl_FragColor = vec4(uB * pow(max(0.0, 1.0 - r), 2.0) * 0.11, 1.0); }`;

const BACKDROP_FS = /* glsl */ `
uniform vec3 uBg0, uBg1, uA; varying vec3 vW;
${COMMON_GLSL}
void main(){
  vec3 d = normalize(vW);
  float h = d.y * 0.5 + 0.5;
  vec3 col = mix(uBg1, uBg0, smoothstep(0.38, 0.62, h));
  col += uA * 0.025 * exp(-abs(d.y + 0.08) * 16.0);
  float st = step(0.9972, hash31(floor(d * 380.0))) * smoothstep(-0.02, 0.25, d.y);
  col += mix(uA, vec3(1.0), 0.4) * st * 0.6;
  gl_FragColor = vec4(col, 1.0);
}`;

export function createTank(scene, U) {
  const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };
  // the tank can be rebuilt when it is upgraded, so everything that depends on its size lives in
  // one group that is thrown away and built again; the backdrop never changes and stays outside
  const tank = new THREE.Group();
  scene.add(tank);

  // ripple slots on the water surface (plane-local y is world -z); they survive a rebuild
  const rip = [];
  for (let i = 0; i < 6; i++) rip.push(new THREE.Vector4(0, 0, -100, 0));
  let ripIdx = 0;

  let frameMat, capMat, trimMat, theme = null;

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
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uA: U.uA, uB: U.uB, uHalf: { value: new THREE.Vector2(HX, HZ) } }, vertexShader: UV_VS, fragmentShader: FLOOR_FS }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = 0.02;
    tank.add(floor);

    // water surface with ripple slots
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uA: U.uA, uB: U.uB, uRip: { value: rip }, uHalf: { value: new THREE.Vector2(HX, HZ) } }, vertexShader: UV_VS, fragmentShader: SURFACE_FS, ...add }));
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
    const rayMat = new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uA: U.uA, uB: U.uB }, vertexShader: RAY_VS, fragmentShader: RAY_FS, ...add });
    const rayMesh = new THREE.Mesh(mergeGeometries(rays), rayMat);
    rayMesh.renderOrder = 3;
    rays.forEach((g) => g.dispose());
    tank.add(rayMesh);

    // glass panes and the tinted water body just inside them
    const pane = (w, h, x, z, ry, mat, order) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat(w, h));
      m.position.set(x, H / 2, z); m.rotation.y = ry; m.renderOrder = order;
      tank.add(m);
    };
    const glass = (w, h) => new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uA: U.uA, uSize: { value: new THREE.Vector2(w, h) } }, vertexShader: WORLD_VS, fragmentShader: GLASS_FS, ...add });
    const water = (back) => (w, h) => new THREE.ShaderMaterial({ uniforms: { uA: U.uA, uSize: { value: new THREE.Vector2(w, h) }, uBack: { value: back ? 1 : 0 } }, vertexShader: UV_VS, fragmentShader: WATER_FS, ...add });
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
    const grid = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uA: U.uA }, vertexShader: UV_VS, fragmentShader: GRID_FS, ...add }));
    grid.rotation.x = -Math.PI / 2; grid.position.y = -0.53; grid.renderOrder = -1;
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, D * 2.3), new THREE.ShaderMaterial({ uniforms: { uB: U.uB }, vertexShader: UV_VS, fragmentShader: GLOW_FS, ...add }));
    glow.rotation.x = -Math.PI / 2; glow.position.y = -0.52; glow.renderOrder = -1;
    tank.add(grid, glow);
  }

  build(T.W, T.H, T.D, T.WATER);

  // backdrop
  const backdropMat = new THREE.ShaderMaterial({
    uniforms: { uBg0: { value: new THREE.Color() }, uBg1: { value: new THREE.Color() }, uA: U.uA },
    vertexShader: /* glsl */ `varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: BACKDROP_FS, side: THREE.BackSide, depthWrite: false,
  });
  const backdrop = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16), backdropMat);
  backdrop.renderOrder = -2;
  scene.add(backdrop);

  function setTheme(th) {
    theme = th;
    U.uA.value.set(th.a); U.uB.value.set(th.b);
    frameMat.color.set(th.a).multiplyScalar(1.2);
    capMat.color.set(th.b).multiplyScalar(1.5);
    trimMat.color.set(th.b).multiplyScalar(1.2);
    backdropMat.uniforms.uBg0.value.set(th.bg0);
    backdropMat.uniforms.uBg1.value.set(th.bg1);
  }

  // the tank grew: build it again at the new size
  function setSize() {
    dispose();
    build(T.W, T.H, T.D, T.WATER);
    if (theme) setTheme(theme);
  }

  // ripple on the water surface (plane-local y is world -z)
  function ripple(x, z, strength = 1) { rip[ripIdx++ % rip.length].set(x, -z, U.uTime.value, strength); }

  return { setTheme, ripple, setSize };
}
