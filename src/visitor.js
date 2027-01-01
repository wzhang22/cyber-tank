// 2.4 鱼缸访客的 3D 模型：小潜水员、巡逻小机器人、海龟邮差、小章鱼。
// 四位访客都用基础几何体现场搭出来（不再是 emoji 贴图），有各自的比例、配色和摆动动作；
// 材质沿用鱼缸的霓虹全息风格：没有真实灯光，靠 shader 里的柔和顶光 + 边缘光发亮。
import * as THREE from 'three';
import { COMMON_GLSL } from './glsl.js';

const VIS_VS = /* glsl */ `
varying vec3 vN; varying vec3 vW; varying vec3 vL;
void main(){
  vL = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const VIS_FS = /* glsl */ `
uniform vec3 uColor, uColor2;
uniform float uTime, uBase, uRim, uFade, uAlpha, uPulse;
varying vec3 vN; varying vec3 vW; varying vec3 vL;
${COMMON_GLSL}
void main(){
  vec3 N = safeN(vN); vec3 V = safeN(cameraPosition - vW);
  float diff = clamp(dot(N, normalize(vec3(0.32, 0.86, 0.52))) * 0.5 + 0.5, 0.0, 1.0);
  float soft = diff * diff * (3.0 - 2.0 * diff);
  float fres = fresnel(N, V, 2.2);
  float pulse = 0.5 + 0.5 * sin(uTime * 2.4 + vL.y * 2.0);
  vec3 col = uColor * (uBase * (0.46 + 0.62 * soft));
  col += uColor2 * (uRim * fres * (0.8 + 0.4 * uPulse * pulse));
  col += uColor * (uBase * 0.22 * uPulse * pulse);
  gl_FragColor = vec4(col * uFade, uAlpha * uFade);
}`;

// 统一的访客材质：uFade 让整只访客平滑地淡入淡出；alpha > 0 的用于玻璃面罩、尾焰这类透明件
function vmat(U, color, o = {}) {
  const a = o.alpha ?? 0;
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uColor: { value: new THREE.Color(color) }, uColor2: { value: new THREE.Color(o.rim || '#ffffff') },
      uBase: { value: o.base ?? 1.0 }, uRim: { value: o.rimK ?? 0.5 }, uPulse: { value: o.pulse ?? 0 },
      uFade: { value: 1 }, uAlpha: { value: a > 0 ? a : 1 },
    },
    vertexShader: VIS_VS, fragmentShader: VIS_FS,
    transparent: a > 0 || !!o.additive, depthWrite: a <= 0,
    blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: o.side ?? THREE.FrontSide,
  });
}

const ball = (r, sx = 1, sy = 1, sz = 1, w = 20, h = 14) => {
  const g = new THREE.SphereGeometry(r, w, h); g.scale(sx, sy, sz); return g;
};
const pill = (r, len, seg = 16) => new THREE.CapsuleGeometry(r, len, 6, seg);
const ringG = (R, tube, arc = Math.PI * 2) => new THREE.TorusGeometry(R, tube, 8, 32, arc);
const put = (parent, geo, mat, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m;
};
// 下半圆的笑嘴（TorusGeometry 的 0..π 是上半圆，绕 Z 转 π 就朝下了）
const smile = (parent, mat, r, tube, x, y, z) => {
  const m = put(parent, new THREE.TorusGeometry(r, tube, 6, 14, Math.PI), mat, x, y, z);
  m.rotation.z = Math.PI; return m;
};

// ── 小潜水员：蓝色潜水服、黄铜舷窗头盔、背后的氧气瓶，会踢脚蹼、吐泡泡
function buildDiver(U) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const suit = vmat(U, '#2e78ff', { rim: '#7fe9ff', rimK: 0.55 });
  const suitHi = vmat(U, '#5b9bff', { rim: '#b8f4ff', rimK: 0.5 });
  const suitDk = vmat(U, '#1c44b4', { rim: '#4f8cff', rimK: 0.45 });
  const helmM = vmat(U, '#2e78ff', { rim: '#7fe9ff', rimK: 0.55, side: THREE.DoubleSide });
  const yellow = vmat(U, '#ffc93a', { rim: '#fff3b0', rimK: 0.5 });
  const skin = vmat(U, '#ffd8b8', { rim: '#ffbf98', rimK: 0.3 });
  const dark = vmat(U, '#0b1733', { rim: '#36558f', rimK: 0.2 });
  const darkM = vmat(U, '#8a4f3a', { rim: '#8a4f3a', rimK: 0.1 });
  const bright = vmat(U, '#ffffff', { rim: '#ffffff', rimK: 0.1, base: 1.6 });
  const glow = vmat(U, '#8ef6ff', { rim: '#3bd8ff', rimK: 0.45, base: 1.55, pulse: 0.35 });
  const lamp = vmat(U, '#ffe27a', { rim: '#fff6c8', rimK: 0.5, base: 1.6, pulse: 0.4 });
  const glass = vmat(U, '#a6efff', { rim: '#e2fbff', rimK: 1.0, base: 0.75, alpha: 0.2, additive: true });
  const glintM = vmat(U, '#ffffff', { rim: '#ffffff', rimK: 0.2, base: 1.2, alpha: 0.2, additive: true });
  const bubM = vmat(U, '#c8f7ff', { rim: '#ffffff', rimK: 0.9, base: 1.3, alpha: 0.4, additive: true });

  // 躯干、浅色肚皮、腰带
  put(body, pill(0.18, 0.22, 18), suit, 0, -0.04, 0);
  put(body, ball(0.13, 0.9, 1.05, 0.42), suitHi, 0, -0.02, 0.115);
  const belt = put(body, ringG(0.182, 0.03), yellow, 0, -0.17, 0); belt.rotation.x = Math.PI / 2;
  put(body, ball(0.042, 1, 1, 0.45), glow, 0, -0.17, 0.185);
  put(body, ball(0.045, 1, 1, 0.45), glow, 0, 0.04, 0.175);

  // 头盔：正前方开一个圆口（把球体的北极切开、再把北极转到 +Z），里面露出一张小脸
  const helmG = new THREE.SphereGeometry(0.29, 28, 18, 0, Math.PI * 2, 0.55, Math.PI - 0.55);
  helmG.rotateX(Math.PI / 2);
  put(body, helmG, helmM, 0, 0.385, 0);
  put(body, ball(0.128, 1.0, 1.0, 0.78), skin, 0, 0.395, 0.155);
  put(body, ringG(0.152, 0.036), yellow, 0, 0.395, 0.255);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + Math.PI / 6;
    put(body, ball(0.014, 1, 1, 0.6, 8, 6), suitDk, Math.sin(a) * 0.152, 0.395 + Math.cos(a) * 0.152, 0.288);
  }
  for (const sx of [-1, 1]) {
    put(body, ball(0.022, 1, 1.15, 0.55, 12, 8), dark, sx * 0.05, 0.41, 0.248);
    put(body, ball(0.0085, 1, 1, 1, 8, 6), bright, sx * 0.043, 0.42, 0.262);
  }
  smile(body, darkM, 0.038, 0.009, 0, 0.355, 0.252);
  put(body, new THREE.CircleGeometry(0.132, 28), glass, 0, 0.395, 0.279);
  const glint = put(body, ball(0.05, 1.0, 0.28, 0.1, 10, 6), glintM, -0.055, 0.455, 0.283);
  glint.rotation.z = 0.5;

  // 头盔两侧的耳灯和顶部的小灯
  for (const sx of [-1, 1]) {
    const ear = put(body, new THREE.CylinderGeometry(0.072, 0.072, 0.075, 16), yellow, sx * 0.285, 0.385, 0);
    ear.rotation.z = Math.PI / 2;
    put(body, ball(0.03, 0.5, 1, 1, 10, 8), glow, sx * 0.326, 0.385, 0);
  }
  put(body, new THREE.CylinderGeometry(0.05, 0.062, 0.05, 14), yellow, 0, 0.665, 0);
  const bulb = put(body, ball(0.05, 1, 1, 1, 16, 10), lamp, 0, 0.715, 0);

  // 背后的氧气瓶、固定带和通到头盔的软管
  put(body, pill(0.1, 0.22, 16), yellow, 0, 0.0, -0.265);
  for (const yy of [-0.07, 0.07]) {
    const band = put(body, ringG(0.102, 0.014), dark, 0, yy, -0.265); band.rotation.x = Math.PI / 2;
  }
  put(body, new THREE.CylinderGeometry(0.032, 0.038, 0.06, 10), dark, 0, 0.21, -0.265);
  const hose = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0.04, 0.25, -0.27), new THREE.Vector3(0.2, 0.34, -0.3), new THREE.Vector3(0.255, 0.395, -0.1));
  put(body, new THREE.TubeGeometry(hose, 12, 0.022, 6, false), dark);

  // 手臂：肩部为轴，前后划水
  const mkArm = (sx) => {
    const a = new THREE.Group(); a.position.set(sx * 0.225, 0.11, 0.01); body.add(a);
    put(a, pill(0.06, 0.13, 14), suit, 0, -0.1, 0);
    const cuff = put(a, ringG(0.064, 0.019), yellow, 0, -0.165, 0); cuff.rotation.x = Math.PI / 2;
    put(a, ball(0.078, 1, 1, 1, 16, 12), suitHi, 0, -0.22, 0);
    return a;
  };
  const armL = mkArm(-1), armR = mkArm(1);
  armL.rotation.z = -0.42; armR.rotation.z = 0.42;

  // 腿和脚蹼：髋部为轴，交替踢水
  const mkLeg = (sx) => {
    const l = new THREE.Group(); l.position.set(sx * 0.095, -0.3, 0); body.add(l);
    put(l, pill(0.068, 0.1, 14), suit, 0, -0.075, 0);
    put(l, ball(0.115, 0.78, 0.26, 1.45, 18, 12), suitDk, 0, -0.19, 0.075);
    return l;
  };
  const legL = mkLeg(-1), legR = mkLeg(1);

  // 头盔顶冒出的一串小泡泡
  const bubbles = [];
  for (let i = 0; i < 3; i++) bubbles.push(put(body, ball(0.034 - i * 0.005, 1, 1, 1, 12, 8), bubM, 0.13, 0.72, 0.02));

  const tick = (t) => {
    body.position.y = Math.sin(t * 1.9) * 0.045;
    body.rotation.x = 0.08 + Math.sin(t * 1.6) * 0.05;
    body.rotation.z = Math.sin(t * 1.25) * 0.05;
    armL.rotation.x = 0.25 + Math.sin(t * 2.4) * 0.36;
    armR.rotation.x = 0.25 - Math.sin(t * 2.4) * 0.36;
    armL.rotation.z = -0.42 - Math.sin(t * 1.8) * 0.08;
    armR.rotation.z = 0.42 + Math.sin(t * 1.8) * 0.08;
    legL.rotation.x = Math.sin(t * 4.0) * 0.52;
    legR.rotation.x = -Math.sin(t * 4.0) * 0.52;
    bulb.scale.setScalar(1 + 0.08 * Math.sin(t * 4.5));
    for (let i = 0; i < bubbles.length; i++) {
      const u = (t * 0.42 + i / 3) % 1, b = bubbles[i];
      b.position.set(0.14 + Math.sin(u * 6 + i * 2.1) * 0.05, 0.76 + u * 0.46, 0.03 + Math.cos(u * 4 + i) * 0.03);
      b.scale.setScalar((0.5 + 0.9 * Math.sin(Math.PI * Math.min(1, u * 2.2))) * (1 - 0.35 * u));
    }
  };
  return { group: g, tick, top: 0.8 };
}

// ── 巡逻小机器人：圆滚滚的白色机身、深色面屏和会眨的青色眼睛，底部一圈喷着尾焰悬浮
function buildBot(U) {
  const g = new THREE.Group(), hover = new THREE.Group(); hover.position.y = 0.08; g.add(hover);
  g.scale.setScalar(0.88);
  const shell = vmat(U, '#b6cdf4', { rim: '#7feeff', rimK: 0.4, base: 0.85 });
  const navy = vmat(U, '#182746', { rim: '#4a6cb0', rimK: 0.5 });
  const screen = vmat(U, '#0c1630', { rim: '#67f4ff', rimK: 0.8, base: 0.45 });
  const cyan = vmat(U, '#84fbff', { rim: '#38d6ff', rimK: 0.35, base: 1.7, pulse: 0.4 });
  const amber = vmat(U, '#ffc857', { rim: '#fff0b0', rimK: 0.4, base: 1.45, pulse: 0.25 });
  const white = vmat(U, '#ffffff', { rim: '#ffffff', rimK: 0.1, base: 1.5 });
  const jetM = vmat(U, '#7ff4ff', { rim: '#d4fdff', rimK: 0.8, base: 1.05, alpha: 0.3, additive: true, side: THREE.DoubleSide });

  // 躯干、肚皮面板和胸口的能量核
  put(hover, pill(0.205, 0.2, 20), shell, 0, -0.27, 0);
  put(hover, ball(0.155, 0.88, 0.95, 0.36), navy, 0, -0.27, 0.165);
  put(hover, ringG(0.085, 0.022), amber, 0, -0.26, 0.225);
  put(hover, ball(0.052, 1, 1, 0.5), cyan, 0, -0.26, 0.235);
  put(hover, new THREE.CylinderGeometry(0.105, 0.12, 0.08, 18), navy, 0, 0.015, 0);

  // 头：压扁的圆脑袋 + 深色面屏 + 两只竖着的发光眼睛 + 小笑嘴
  const headG = new THREE.Group(); headG.position.set(0, 0.225, 0); hover.add(headG);
  put(headG, ball(0.28, 1.02, 0.82, 0.92, 28, 18), shell);
  const visorG = new THREE.CapsuleGeometry(0.105, 0.17, 8, 20); visorG.rotateZ(Math.PI / 2); visorG.scale(1, 1, 0.45);
  put(headG, visorG, screen, 0, -0.005, 0.235);
  const eyes = new THREE.Group(); headG.add(eyes);
  const eyeGeo = new THREE.CapsuleGeometry(0.036, 0.05, 6, 14);
  for (const sx of [-1, 1]) {
    const e = put(eyes, eyeGeo, cyan, sx * 0.083, 0, 0.288);
    e.scale.z = 0.45;
  }
  smile(headG, cyan, 0.042, 0.011, 0, -0.085, 0.273);

  // 两侧耳罩和头顶的小天线
  for (const sx of [-1, 1]) {
    const ear = put(headG, new THREE.CylinderGeometry(0.082, 0.082, 0.08, 18), navy, sx * 0.295, 0, 0);
    ear.rotation.z = Math.PI / 2;
    put(headG, ball(0.048, 0.55, 1, 1, 12, 8), amber, sx * 0.338, 0, 0);
  }
  put(headG, new THREE.CylinderGeometry(0.015, 0.019, 0.17, 8), navy, 0.075, 0.3, 0);
  const antTip = put(headG, ball(0.05, 1, 1, 1, 14, 10), amber, 0.085, 0.395, 0);

  // 手臂：左边垂着轻轻摆，右边举起来像在打招呼
  const mkArm = (sx) => {
    const a = new THREE.Group(); a.position.set(sx * 0.238, -0.145, 0); hover.add(a);
    put(a, pill(0.06, 0.11, 14), shell, 0, -0.085, 0);
    const cuff = put(a, ringG(0.061, 0.018), amber, 0, -0.155, 0); cuff.rotation.x = Math.PI / 2;
    put(a, ball(0.074, 1, 1, 1, 14, 10), navy, 0, -0.195, 0);
    return a;
  };
  const armL = mkArm(-1), armR = mkArm(1);
  armL.rotation.z = -0.48; armR.rotation.z = 1.95;

  // 底部悬浮喷口、发光环和三粒旋转的小灯
  put(hover, new THREE.CylinderGeometry(0.15, 0.11, 0.085, 20), navy, 0, -0.585, 0);
  const hovRing = put(hover, ringG(0.155, 0.034), cyan, 0, -0.63, 0); hovRing.rotation.x = Math.PI / 2;
  const nubs = new THREE.Group(); nubs.position.set(0, -0.63, 0); hover.add(nubs);
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2;
    put(nubs, ball(0.026, 1, 1, 1, 8, 6), white, Math.cos(a) * 0.155, 0, Math.sin(a) * 0.155);
  }
  const jetG = new THREE.ConeGeometry(0.125, 0.24, 18, 1, true); jetG.rotateX(Math.PI);
  const jet = put(hover, jetG, jetM, 0, -0.74, 0);

  const tick = (t) => {
    hover.position.y = 0.08 + Math.sin(t * 2.1) * 0.05;
    hover.rotation.z = Math.sin(t * 1.35) * 0.055;
    hover.rotation.x = Math.sin(t * 1.6) * 0.03;
    headG.rotation.y = Math.sin(t * 0.85) * 0.2;
    headG.rotation.z = Math.sin(t * 1.15) * 0.05;
    eyes.position.x = Math.sin(t * 0.65) * 0.022;
    const bp = (t + 0.8) % 3.4;
    eyes.scale.y = bp < 0.14 ? 0.14 : 1;
    armL.rotation.x = Math.sin(t * 1.7) * 0.22;
    armL.rotation.z = -0.48 + Math.sin(t * 1.3 + 1) * 0.1;
    armR.rotation.x = Math.sin(t * 1.9 + 0.6) * 0.16;
    armR.rotation.z = 1.95 + Math.sin(t * 2.3) * 0.14;
    nubs.rotation.y = t * 2.4;
    jet.scale.set(1 + 0.06 * Math.sin(t * 7), 1 + 0.14 * Math.sin(t * 7), 1 + 0.06 * Math.sin(t * 7));
    antTip.scale.setScalar(1 + 0.07 * Math.sin(t * 3.6));
  };
  return { group: g, tick, top: 0.7 };
}

// ── 海龟邮差：青绿色龟壳配金色壳边和发光斑点，戴邮差帽、背着小邮包，慢悠悠地划水
function buildTurtle(U) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const shellM = vmat(U, '#1e9c86', { rim: '#8dffe4', rimK: 0.48, base: 0.86 });
  const spotM = vmat(U, '#a8ffdf', { rim: '#e6fff8', rimK: 0.4, base: 1.15, pulse: 0.3 });
  const skin = vmat(U, '#8fe6b6', { rim: '#d8fff0', rimK: 0.38, base: 0.9 });
  const skinLt = vmat(U, '#a9f0cb', { rim: '#e3fff4', rimK: 0.32, base: 0.92 });
  const skinDk = vmat(U, '#5fc79a', { rim: '#bfffe4', rimK: 0.35, base: 0.85 });
  const belly = vmat(U, '#ffe9a8', { rim: '#fff6d0', rimK: 0.3, base: 0.92 });
  const gold = vmat(U, '#ffd06a', { rim: '#fff5c8', rimK: 0.45, base: 1.0 });
  const capM = vmat(U, '#2f5bd0', { rim: '#8fb6ff', rimK: 0.45, base: 0.85 });
  const bagM = vmat(U, '#a56a3a', { rim: '#ffd9a8', rimK: 0.35, base: 0.92 });
  const strapM = vmat(U, '#ffcf6a', { rim: '#fff3c2', rimK: 0.35, base: 0.95 });
  const paper = vmat(U, '#fff7d8', { rim: '#ffffff', rimK: 0.2, base: 0.95 });
  const seal = vmat(U, '#ff5f8f', { rim: '#ffc0d4', rimK: 0.4, base: 1.2, pulse: 0.2 });
  const dark = vmat(U, '#10203a', { rim: '#31508a', rimK: 0.2 });
  const mouthM = vmat(U, '#2a4d3b', { rim: '#2a4d3b', rimK: 0.1 });
  const white = vmat(U, '#ffffff', { rim: '#ffffff', rimK: 0.1, base: 1.5 });
  const blush = vmat(U, '#ffb3c9', { rim: '#ffd9e4', rimK: 0.3, base: 1.0 });

  // 龟壳、奶油色肚皮和金色壳边
  const SC = { x: 0, y: 0.045, z: -0.07 }, SR = { x: 0.344, y: 0.232, z: 0.4 };
  put(body, ball(0.4, 0.86, 0.58, 1.0, 32, 20), shellM, SC.x, SC.y, SC.z);
  put(body, ball(0.34, 0.88, 0.36, 0.96, 26, 16), belly, 0, -0.1, SC.z);
  const rimG = ringG(0.36, 0.03); rimG.rotateX(Math.PI / 2); rimG.scale(0.96, 1, 1.14);
  put(body, rimG, gold, 0, 0.02, SC.z);

  // 龟壳上的发光斑点：沿椭球表面摆放，压扁贴合并朝向法线
  const up = new THREE.Vector3(0, 1, 0), nv = new THREE.Vector3(), q = new THREE.Quaternion();
  const addSpot = (dx, dy, dz, s) => {
    const n = new THREE.Vector3(dx, dy, dz).normalize();
    const p = new THREE.Vector3(SC.x + SR.x * n.x * 1.005, SC.y + SR.y * n.y * 1.005, SC.z + SR.z * n.z * 1.005);
    nv.set(n.x / SR.x, n.y / SR.y, n.z / SR.z).normalize();
    q.setFromUnitVectors(up, nv);
    const m = put(body, ball(0.065, 1, 0.34, 1, 14, 8), spotM, p.x, p.y, p.z);
    m.quaternion.copy(q); m.scale.setScalar(s);
  };
  addSpot(0, 1, 0.56, 0.9); addSpot(0, 1, 0.02, 1.0); addSpot(0, 1, -0.52, 0.88);
  addSpot(0.62, 0.76, 0.3, 0.82); addSpot(-0.62, 0.76, 0.3, 0.82);
  addSpot(0.62, 0.76, -0.38, 0.82); addSpot(-0.62, 0.76, -0.38, 0.82);

  // 脖子和脑袋
  const neck = put(body, pill(0.095, 0.13, 16), skin, 0, 0.04, 0.36); neck.rotation.x = Math.PI / 2;
  const headG = new THREE.Group(); headG.position.set(0, 0.075, 0.46); body.add(headG);
  put(headG, ball(0.16, 1.0, 0.95, 1.05, 24, 16), skin, 0, 0, 0.06);
  put(headG, ball(0.1, 1.05, 0.78, 0.9, 20, 12), skinLt, 0, -0.045, 0.2);
  for (const sx of [-1, 1]) {
    put(headG, ball(0.038, 1, 1.1, 0.7, 14, 10), dark, sx * 0.094, 0.03, 0.182);
    put(headG, ball(0.013, 1, 1, 1, 8, 6), white, sx * 0.085, 0.047, 0.203);
    put(headG, ball(0.042, 1, 0.62, 0.32, 12, 8), blush, sx * 0.128, -0.02, 0.158);
  }
  smile(headG, mouthM, 0.036, 0.009, 0, -0.075, 0.286);

  // 邮差帽（蓝色圆顶 + 小帽檐 + 金色帽徽）
  const capG = new THREE.Group(); capG.position.set(0, 0.085, 0.04); headG.add(capG);
  put(capG, new THREE.SphereGeometry(0.168, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), capM);
  put(capG, ball(0.135, 1.0, 0.13, 0.62, 18, 8), capM, 0, 0.005, 0.155);
  put(capG, ball(0.036, 1, 1, 0.42, 12, 8), gold, 0, 0.075, 0.158);

  // 前后鳍：前鳍像翅膀一样上下划，后鳍掌舵
  const mkFront = (sx) => {
    const f = new THREE.Group(); f.position.set(sx * 0.295, -0.02, 0.17); body.add(f);
    put(f, ball(0.15, 1.26, 0.17, 0.7, 18, 10), skin, sx * 0.17, 0, -0.01);
    return f;
  };
  const flipFL = mkFront(-1), flipFR = mkFront(1);
  const mkBack = (sx) => {
    const f = new THREE.Group(); f.position.set(sx * 0.2, -0.03, -0.34); f.rotation.y = sx * 0.85; body.add(f);
    put(f, ball(0.115, 1.2, 0.18, 0.62, 16, 10), skinDk, sx * 0.125, 0, 0);
    return f;
  };
  const flipBL = mkBack(-1), flipBR = mkBack(1);

  // 小尾巴
  const tail = put(body, new THREE.ConeGeometry(0.075, 0.17, 12), skinDk, 0, 0, -0.5);
  tail.rotation.x = -Math.PI / 2;

  // 邮包背带（跨过龟壳的半圆环）
  const strapG = ringG(0.35, 0.021, Math.PI); strapG.scale(0.98, 0.72, 1);
  put(body, strapG, strapM, 0, 0.035, 0.03);

  // 邮包（挂在左侧）和露出一角的信
  const bagG = new THREE.Group(); bagG.position.set(-0.34, 0.0, 0.06); bagG.rotation.y = 0.25; body.add(bagG);
  put(bagG, ball(0.155, 0.62, 0.95, 0.95, 18, 12), bagM);
  put(bagG, ball(0.16, 0.66, 0.42, 0.98, 16, 8), strapM, 0, 0.08, 0);
  const letter = put(bagG, new THREE.BoxGeometry(0.02, 0.11, 0.15), paper, -0.068, 0.155, 0.015);
  letter.rotation.x = 0.18;
  put(bagG, ball(0.03, 0.35, 1, 1, 10, 8), seal, -0.084, 0.13, 0.015);

  const tick = (t) => {
    body.position.y = Math.sin(t * 1.35) * 0.05;
    body.rotation.x = Math.sin(t * 1.1 + 0.4) * 0.045;
    body.rotation.z = Math.sin(t * 1.0) * 0.055;
    headG.rotation.y = Math.sin(t * 0.7) * 0.14;
    headG.rotation.x = -0.06 + Math.sin(t * 1.4 + 0.5) * 0.1;
    const f = 0.14 + Math.sin(t * 1.55) * 0.42;
    flipFL.rotation.z = -f; flipFR.rotation.z = f;
    const b = Math.sin(t * 1.55 + 2.4) * 0.16;
    flipBL.rotation.z = -0.08 - b; flipBR.rotation.z = 0.08 - b;
    const steer = Math.sin(t * 0.9) * 0.14;
    flipBL.rotation.y = -0.85 + steer; flipBR.rotation.y = 0.85 - steer;
    bagG.rotation.z = Math.sin(t * 1.6) * 0.06;
  };
  return { group: g, tick, top: 0.45 };
}

// ── 小章鱼：粉紫色的大圆脑袋和一双大眼睛，八条腕足轮流卷曲摆动，腕尖带着发光小灯
function buildOcto(U) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  g.scale.setScalar(0.95);
  const pink = vmat(U, '#ff6fae', { rim: '#ffd3ea', rimK: 0.48, base: 0.92 });
  const pinkLt = vmat(U, '#ffa8cf', { rim: '#ffe6f2', rimK: 0.42, base: 0.92 });
  const violet = vmat(U, '#b07cff', { rim: '#e3d0ff', rimK: 0.42, base: 0.9 });
  const sclera = vmat(U, '#ffeef6', { rim: '#ffe0f0', rimK: 0.15, base: 0.95 });
  const pupil = vmat(U, '#27123a', { rim: '#6a4f8f', rimK: 0.25 });
  const white = vmat(U, '#ffffff', { rim: '#ffffff', rimK: 0.1, base: 1.6 });
  const blushM = vmat(U, '#ff4f92', { rim: '#ffb3d2', rimK: 0.3, base: 1.0 });
  const mouthM = vmat(U, '#5a1f45', { rim: '#5a1f45', rimK: 0.1 });
  const tipM = vmat(U, '#a4f7ff', { rim: '#e2fdff', rimK: 0.45, base: 1.25, pulse: 0.4 });

  // 裙边（盖住腕足的根部）
  const skirtG = ringG(0.245, 0.055); skirtG.rotateX(Math.PI / 2);
  put(body, skirtG, pinkLt, 0, -0.02, 0);

  // 脑袋和五官：一起放在 headG 里，随呼吸轻轻摇晃
  const headG = new THREE.Group(); headG.position.set(0, 0.06, 0); body.add(headG);
  put(headG, ball(0.34, 1.0, 0.95, 0.96, 30, 20), pink, 0, 0.22, 0);
  const mkEye = (sx) => {
    const e = new THREE.Group(); e.position.set(sx * 0.125, 0.3, 0.272); headG.add(e);
    put(e, ball(0.105, 1.0, 1.12, 0.62, 22, 16), sclera);
    put(e, ball(0.056, 1.0, 1.12, 0.48, 18, 12), pupil, 0, 0.005, 0.058);
    put(e, ball(0.021, 1, 1, 0.4, 10, 8), white, -0.018, 0.026, 0.088);
    put(e, ball(0.01, 1, 1, 0.4, 8, 6), white, 0.022, -0.018, 0.088);
    return e;
  };
  const eyeL = mkEye(-1), eyeR = mkEye(1);
  for (const sx of [-1, 1]) put(headG, ball(0.06, 1, 0.62, 0.32, 14, 8), blushM, sx * 0.205, 0.2, 0.252);
  smile(headG, mouthM, 0.036, 0.01, 0, 0.19, 0.326);

  // 八条腕足：每条三节（胶囊体首尾相接），从根部、中节到末节都能摆动
  const arms = [];
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) / 8 * Math.PI * 2;
    const rootG = new THREE.Group(); rootG.position.set(Math.sin(a) * 0.19, -0.045, Math.cos(a) * 0.19); rootG.rotation.y = a; body.add(rootG);
    const swing = new THREE.Group(); rootG.add(swing);
    const m = i % 2 ? violet : pink;
    const seg = (parent, r, len, z) => {
      const s = put(parent, new THREE.CapsuleGeometry(r, len, 5, 12), m, 0, 0, z);
      s.rotation.x = Math.PI / 2; return s;
    };
    seg(swing, 0.072, 0.1, 0.1);
    const j1 = new THREE.Group(); j1.position.set(0, 0, 0.205); swing.add(j1);
    seg(j1, 0.057, 0.085, 0.07);
    const j2 = new THREE.Group(); j2.position.set(0, 0, 0.15); j1.add(j2);
    seg(j2, 0.043, 0.065, 0.055);
    put(j2, ball(0.032, 1, 1, 1, 10, 8), tipM, 0, 0, 0.115);
    arms.push({ swing, j1, j2, i });
  }

  const tick = (t) => {
    body.position.y = Math.sin(t * 1.9) * 0.05;
    body.rotation.z = Math.sin(t * 1.25) * 0.06;
    body.rotation.x = 0.03 + Math.sin(t * 1.5) * 0.04;
    headG.rotation.y = Math.sin(t * 0.9) * 0.1;
    headG.rotation.z = Math.sin(t * 1.2) * 0.05;
    headG.rotation.x = Math.sin(t * 1.6 + 0.5) * 0.04;
    const bp = (t + 0.4) % 3.2;
    const blink = bp < 0.13 ? 0.12 : 1;
    eyeL.scale.y = blink; eyeR.scale.y = blink;
    for (const a of arms) {
      const ph = a.i * Math.PI / 4;
      a.swing.rotation.x = 0.52 + Math.sin(t * 1.8 + ph) * 0.17;
      a.swing.rotation.y = Math.sin(t * 1.35 + ph * 1.3) * 0.13;
      a.j1.rotation.x = -0.76 + Math.sin(t * 2.05 + ph + 0.8) * 0.22;
      a.j2.rotation.x = -0.62 + Math.sin(t * 2.4 + ph + 1.5) * 0.28;
    }
  };
  return { group: g, tick, top: 0.68 };
}

const BUILDERS = { diver: buildDiver, bot: buildBot, turtle: buildTurtle, octo: buildOcto };

// 把四位访客的模型都搭好放在一个 root 下，按 id 显示其中一位；四位共用 uFade 淡入淡出
export function createVisitorRig(scene, U) {
  const root = new THREE.Group(); root.visible = false; scene.add(root);
  const models = {};
  for (const [id, make] of Object.entries(BUILDERS)) {
    const m = make(U);
    m.group.visible = false;
    root.add(m.group);
    models[id] = m;
  }
  const mats = new Set();
  root.traverse((o) => { if (o.isMesh) mats.add(o.material); });
  let cur = '', fade = 0, shown = false;
  function setFade(f) {
    fade = f;
    for (const m of mats) if (m.uniforms && m.uniforms.uFade) m.uniforms.uFade.value = f;
  }
  function show(id) {
    if (shown && cur && models[cur]) models[cur].group.visible = false;
    cur = models[id] ? id : '';
    shown = !!cur;
    root.visible = shown;
    if (cur) models[cur].group.visible = true;
    return shown;
  }
  function hide() {
    if (cur && models[cur]) models[cur].group.visible = false;
    cur = ''; shown = false; root.visible = false;
  }
  function update(t) {
    if (!cur) return;
    const tick = models[cur].tick;
    if (tick) tick(t);
  }
  function info() {
    const out = {};
    for (const [id, m] of Object.entries(models)) {
      let meshes = 0, sprites = 0, tris = 0;
      m.group.traverse((o) => {
        if (o.isSprite) sprites++;
        if (o.isMesh) {
          meshes++;
          const g = o.geometry;
          tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
        }
      });
      const box = new THREE.Box3().setFromObject(m.group), sz = box.getSize(new THREE.Vector3());
      out[id] = {
        meshes, sprites, tris: Math.round(tris), top: m.top,
        w: +sz.x.toFixed(2), h: +sz.y.toFixed(2), d: +sz.z.toFixed(2),
      };
    }
    return out;
  }
  return {
    root, models, show, hide, update, setFade, info,
    get current() { return cur; },
    get fade() { return fade; },
    get top() { return (cur && models[cur] ? models[cur].top : 0.6); },
    get visible() { return shown; },
  };
}
