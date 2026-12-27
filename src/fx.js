// Effects: food pellets, bubbles, drifting motes, particle bursts, expanding
// rings, floating hearts and the light shafts. Everything is pooled.
import * as THREE from 'three';
import { TAU, clamp, damp, rnd } from './util.js';
import { T, IN, LIMITS } from './world.js';
import { COMMON_GLSL } from './glsl.js';

const POINT_VS_HEAD = /* glsl */ `
uniform float uPx;
`;

export function createFx(scene, U, hooks) {
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();

  // ── food pellets: glowing octahedra that drop in, sink slowly and wait to be eaten
  const food = [];
  const pmesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.075, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe14a').multiplyScalar(2.3) }), LIMITS.FOOD);
  pmesh.count = 0; pmesh.frustumCulled = false;
  scene.add(pmesh);

  function dropFood(x, z, n) {
    n = Math.min(n, LIMITS.FOOD - food.length);
    if (n <= 0) return 0;
    for (let i = 0; i < n; i++) {
      food.push({
        x: clamp(x + rnd(-0.45, 0.45), -IN.X, IN.X), z: clamp(z + rnd(-0.4, 0.4), -IN.Z, IN.Z),
        y: T.WATER + rnd(0.2, 0.5), vy: -0.6, state: 0, t: 0, claims: 0, spin: rnd(0, TAU), dead: false,
      });
    }
    return n;
  }

  // ── bubbles
  const MAXB = 150, bubbles = [];
  const bubbleMat = new THREE.ShaderMaterial({
    uniforms: { uColor: U.uA },
    vertexShader: /* glsl */ `varying vec3 vN; varying vec3 vW;
      void main(){ vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = wp.xyz; vN = normalize(mat3(modelMatrix * instanceMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */ `uniform vec3 uColor; varying vec3 vN; varying vec3 vW;
      ${COMMON_GLSL}
      void main(){ float f = fresnel(safeN(vN), safeN(cameraPosition - vW), 1.5); gl_FragColor = vec4(uColor * (0.12 + 1.1 * f), 0.2 + 0.6 * f); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const bmesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), bubbleMat, MAXB);
  bmesh.count = 0; bmesh.frustumCulled = false; bmesh.renderOrder = 4;
  scene.add(bmesh);
  const bubble = (x, y, z, r = rnd(0.02, 0.06)) => { if (bubbles.length < MAXB) bubbles.push({ x, y, z, r, vy: rnd(0.5, 1.1), ph: rnd(0, TAU), wob: rnd(0.2, 0.6) }); };

  // ── 可戳破的大泡泡：缸里随缘冒出一簇，比普通气泡大得多、颜色更亮，点破得金币；
  //    没人理的话慢慢升到水面就没了（不会掉任何东西）
  const MAXPOP = 12, pops = [];
  const popMat = new THREE.ShaderMaterial({
    uniforms: { uColor: U.uB },
    vertexShader: /* glsl */ `varying vec3 vN; varying vec3 vW;
      void main(){ vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = wp.xyz; vN = normalize(mat3(modelMatrix * instanceMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */ `uniform vec3 uColor; varying vec3 vN; varying vec3 vW;
      ${COMMON_GLSL}
      void main(){ float f = fresnel(safeN(vN), safeN(cameraPosition - vW), 1.6); gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.35) * (0.25 + 1.5 * f), 0.3 + 0.65 * f); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const popMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), popMat, MAXPOP);
  popMesh.count = 0; popMesh.frustumCulled = false; popMesh.renderOrder = 5;
  scene.add(popMesh);
  let popCluster = 0;
  function spawnPop(x, z, n, cfg) {
    const id = ++popCluster, room = MAXPOP - pops.filter((b) => !b.dead).length;
    n = Math.min(n, room);
    if (n <= 0) return 0;
    for (let i = 0; i < n; i++) {
      pops.push({
        x: clamp(x + rnd(-0.5, 0.5), -IN.X + 0.1, IN.X - 0.1), z: clamp(z + rnd(-0.45, 0.45), -IN.Z + 0.1, IN.Z - 0.1),
        y: rnd(0.7, 1.5) + i * 0.12, r: rnd(cfg.BUBBLE_R[0], cfg.BUBBLE_R[1]), vy: rnd(cfg.BUBBLE_SPEED[0], cfg.BUBBLE_SPEED[1]),
        ph: rnd(0, TAU), wob: rnd(0.18, 0.4), cluster: id, dead: false, escaped: false,
      });
    }
    return id;
  }

  // ── 缸底的闪光点：点一下挖到一小袋金币，过一会儿自己淡掉
  const digTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 96;
    const g = c.getContext('2d'); g.font = 'bold 64px "Segoe UI Symbol", "Microsoft YaHei UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = '#ffe14a'; g.shadowBlur = 16; g.fillStyle = '#fff3b0'; g.fillText('✦', 48, 50);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const digRingGeo = new THREE.RingGeometry(0.34, 0.46, 40), digs = [];
  function spawnDig(x, z, life) {
    if (digs.length >= 3) return null;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: digTex, transparent: true, depthWrite: false, depthTest: false, opacity: 0.95 }));
    sp.position.set(x, 0.42, z); sp.scale.setScalar(0.5); sp.renderOrder = 12; scene.add(sp);
    const rg = new THREE.Mesh(digRingGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe14a').multiplyScalar(1.6), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    rg.rotation.x = -Math.PI / 2; rg.position.set(x, 0.05, z); rg.renderOrder = 6; scene.add(rg);
    const d = { x, z, t: life, life, sp, rg, ph: rnd(0, TAU), dead: false };
    digs.push(d);
    return d;
  }

  // ── drifting motes
  const NM = 260, mp = new Float32Array(NM * 3), ms = new Float32Array(NM);
  for (let i = 0; i < NM; i++) { mp.set([rnd(-T.HX + 0.2, T.HX - 0.2), rnd(0.2, T.WATER - 0.1), rnd(-T.HZ + 0.2, T.HZ - 0.2)], i * 3); ms[i] = Math.random(); }
  const mg = new THREE.BufferGeometry();
  mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
  mg.setAttribute('aSeed', new THREE.BufferAttribute(ms, 1));
  const motes = new THREE.Points(mg, new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uPx: U.uPx, uA: U.uA, uB: U.uB },
    vertexShader: POINT_VS_HEAD + /* glsl */ `attribute float aSeed; uniform float uTime; varying float vS;
      void main(){ vec3 p = position; p.x += sin(uTime * 0.21 + aSeed * 40.0) * 0.35; p.y += sin(uTime * 0.17 + aSeed * 71.0) * 0.3; p.z += cos(uTime * 0.19 + aSeed * 13.0) * 0.3;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vS = aSeed; gl_PointSize = (0.025 + 0.03 * fract(aSeed * 7.3)) * uPx / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `uniform vec3 uA, uB; varying float vS;
      ${COMMON_GLSL}
      void main(){ float a = 1.0 - ss(0.0, 0.5, length(gl_PointCoord - 0.5)); vec3 c = mix(uA, uB, step(0.7, fract(vS * 3.7))); gl_FragColor = vec4(c * a * (0.12 + 0.3 * fract(vS * 5.1)), 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  motes.frustumCulled = false; motes.renderOrder = 4;
  scene.add(motes);

  // ── particle bursts
  const NP = 320, bp = new Float32Array(NP * 3), bc = new Float32Array(NP * 3), bs = new Float32Array(NP), bl = new Float32Array(NP);
  const bv = new Float32Array(NP * 3), bmax = new Float32Array(NP);
  let cursor = 0;
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.BufferAttribute(bp, 3));
  bg.setAttribute('aColor', new THREE.BufferAttribute(bc, 3));
  bg.setAttribute('aSize', new THREE.BufferAttribute(bs, 1));
  bg.setAttribute('aLife', new THREE.BufferAttribute(bl, 1));
  const bursts = new THREE.Points(bg, new THREE.ShaderMaterial({
    uniforms: { uPx: U.uPx },
    vertexShader: POINT_VS_HEAD + /* glsl */ `attribute vec3 aColor; attribute float aSize; attribute float aLife; varying vec3 vC; varying float vL;
      void main(){ vC = aColor; vL = aLife; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * aLife * uPx / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `varying vec3 vC; varying float vL;
      ${COMMON_GLSL}
      void main(){ float a = 1.0 - ss(0.0, 0.5, length(gl_PointCoord - 0.5)); gl_FragColor = vec4(vC * a * a * vL * 1.8, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  bursts.frustumCulled = false; bursts.renderOrder = 5;
  scene.add(bursts);

  const _c = new THREE.Color();
  function burst(x, y, z, color, n = 12, speed = 1.2, size = 0.14) {
    _c.set(color);
    for (let k = 0; k < n; k++) {
      const i = cursor; cursor = (cursor + 1) % NP;
      const a = rnd(0, TAU), u = rnd(-1, 1), s = Math.sqrt(1 - u * u), v = speed * rnd(0.3, 1);
      bp[i * 3] = x; bp[i * 3 + 1] = y; bp[i * 3 + 2] = z;
      bv[i * 3] = Math.cos(a) * s * v; bv[i * 3 + 1] = u * v; bv[i * 3 + 2] = Math.sin(a) * s * v;
      bc[i * 3] = _c.r; bc[i * 3 + 1] = _c.g; bc[i * 3 + 2] = _c.b;
      bs[i] = size * rnd(0.6, 1.3); bl[i] = 1; bmax[i] = rnd(0.5, 1.0);
    }
  }

  // ── expanding rings (materialise effect, surface splashes)
  const rings = [];
  for (let i = 0; i < 12; i++) {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 56), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    mesh.visible = false; mesh.renderOrder = 6;
    scene.add(mesh);
    rings.push({ mesh, t: 0, dur: 0, max: 1, flat: false });
  }
  let ringCursor = 0;
  function ring(x, y, z, color, max = 1, flat = false, dur = 0.7) {
    const r = rings[ringCursor]; ringCursor = (ringCursor + 1) % rings.length;
    r.t = 0; r.dur = dur; r.max = max; r.flat = flat;
    r.mesh.position.set(x, y, z);
    r.mesh.material.color.set(color).multiplyScalar(1.8);
    if (flat) r.mesh.rotation.set(-Math.PI / 2, 0, 0);
    r.mesh.visible = true;
  }

  // ── floating hearts
  const hc = document.createElement('canvas');
  hc.width = hc.height = 96;
  { const g = hc.getContext('2d'); g.font = 'bold 64px "Segoe UI Symbol", "Microsoft YaHei UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = '#ff5fa2'; g.shadowBlur = 14; g.fillStyle = '#ff7ab8'; g.fillText('♥', 48, 50); }
  const htex = new THREE.CanvasTexture(hc);
  htex.colorSpace = THREE.SRGBColorSpace;
  const hearts = [];
  for (let i = 0; i < 10; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: htex, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
    sp.visible = false; sp.renderOrder = 11;
    scene.add(sp);
    hearts.push({ sp, t: 0 });
  }
  let heartCursor = 0;
  function heart(x, y, z) {
    const h = hearts[heartCursor]; heartCursor = (heartCursor + 1) % hearts.length;
    h.t = 1.2; h.sp.position.set(x, y, z); h.sp.visible = true;
  }

  // ── light shafts
  const shaftMat = (seed) => new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uColor: U.uA, uSeed: { value: seed } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `uniform float uTime, uSeed; uniform vec3 uColor; varying vec2 vUv;
      ${COMMON_GLSL}
      void main(){
        float beam = spow(1.0 - abs(vUv.x - 0.5) * 2.0, 2.5), fall = spow(vUv.y, 1.4);
        float n = vnoise(vec3(vUv.x * 3.0 + uSeed, vUv.y * 1.5 - uTime * 0.12, uTime * 0.2));
        float a = beam * fall * (0.35 + 0.65 * n) * 0.045 * (0.7 + 0.3 * sin(uTime * 0.5 + uSeed * 6.0));
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  [[-3.0, -1.0, 1.9, 0.5], [-0.6, 0.8, 1.4, -0.4], [1.6, -0.6, 2.2, 0.9], [3.4, 0.9, 1.5, -0.8]].forEach(([x, z, w, ry], i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, T.WATER), shaftMat(i * 1.37 + 0.2));
    m.position.set(x, T.WATER / 2, z); m.rotation.y = ry; m.renderOrder = 1;
    scene.add(m);
  });

  let ambient = 0;

  function update(dt, time, env) {
    // pellets
    for (let i = food.length - 1; i >= 0; i--) {
      const p = food[i];
      p.t += dt;
      if (p.state === 0) {
        p.vy -= 4 * dt; p.y += p.vy * dt;
        if (p.y <= T.WATER) { p.y = T.WATER; p.state = 1; p.vy = -0.3; hooks.onSplash(p.x, p.z); }
      } else {
        p.vy = damp(p.vy, -0.2, 2.5, dt); p.y += p.vy * dt;
        if (p.y < 0.1) { p.y = 0.1; p.vy = 0; }
        if (p.t > 45) p.dead = true;
      }
      if (p.dead) food.splice(i, 1);
    }
    pmesh.count = food.length;
    food.forEach((p, i) => {
      _q.setFromEuler(_e.set(time * 2 + p.spin, time * 1.3 + p.spin * 2, 0));
      pmesh.setMatrixAt(i, _m.compose(_p.set(p.x, p.y, p.z), _q, _s.setScalar(1)));
    });
    pmesh.instanceMatrix.needsUpdate = true;

    // bubbles from vents and from the floor
    for (const d of env.decor) {
      if (!d.emitter) continue;
      d.emit = (d.emit || 0) + dt * 7 * d.scale;
      while (d.emit >= 1) { d.emit -= 1; bubble(d.x + rnd(-0.1, 0.1) * d.scale, 0.3, d.z + rnd(-0.1, 0.1) * d.scale, rnd(0.025, 0.07)); }
    }
    ambient += dt * 0.9;
    while (ambient >= 1) { ambient -= 1; bubble(rnd(-IN.X, IN.X), 0.1, rnd(-IN.Z, IN.Z), rnd(0.015, 0.04)); }
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      b.y += b.vy * dt;
      b.x += Math.sin(time * 2.5 + b.ph) * b.wob * dt;
      b.z += Math.cos(time * 2.1 + b.ph) * b.wob * dt;
      if (b.y > T.WATER - 0.03) bubbles.splice(i, 1);
    }
    bmesh.count = bubbles.length;
    bubbles.forEach((b, i) => bmesh.setMatrixAt(i, _m.compose(_p.set(b.x, b.y, b.z), _q.identity(), _s.setScalar(b.r))));
    bmesh.instanceMatrix.needsUpdate = true;

    // 可戳破的大泡泡
    for (let i = pops.length - 1; i >= 0; i--) {
      const b = pops[i];
      if (b.dead) { pops.splice(i, 1); continue; }
      b.y += b.vy * dt;
      b.x += Math.sin(time * 2.2 + b.ph) * b.wob * dt;
      b.z += Math.cos(time * 1.9 + b.ph) * b.wob * dt;
      if (b.y > T.WATER - 0.1) { b.escaped = true; b.dead = true; pops.splice(i, 1); }
    }
    popMesh.count = pops.length;
    pops.forEach((b, i) => popMesh.setMatrixAt(i, _m.compose(_p.set(b.x, b.y, b.z), _q.identity(), _s.setScalar(b.r))));
    popMesh.instanceMatrix.needsUpdate = true;

    // 缸底的闪光点
    for (let i = digs.length - 1; i >= 0; i--) {
      const g = digs[i];
      g.t -= dt;
      if (g.dead || g.t <= 0) { scene.remove(g.sp); scene.remove(g.rg); g.sp.material.dispose(); g.rg.material.dispose(); digs.splice(i, 1); continue; }
      const k = 0.5 + 0.5 * Math.sin(time * 3 + g.ph), fade = Math.min(1, g.t / 2);
      g.sp.position.y = 0.42 + 0.08 * Math.sin(time * 2.2 + g.ph);
      g.sp.scale.setScalar((0.42 + 0.14 * k) * fade);
      g.sp.material.opacity = (0.55 + 0.45 * k) * fade;
      g.rg.scale.setScalar(0.9 + 0.18 * k);
      g.rg.material.opacity = (0.35 + 0.4 * k) * fade;
    }

    // bursts
    for (let i = 0; i < NP; i++) {
      if (bl[i] <= 0) continue;
      bl[i] = Math.max(0, bl[i] - dt / bmax[i]);
      const k = Math.max(0, 1 - 2.2 * dt);
      bv[i * 3] *= k; bv[i * 3 + 1] = bv[i * 3 + 1] * k + 0.25 * dt; bv[i * 3 + 2] *= k;
      bp[i * 3] += bv[i * 3] * dt; bp[i * 3 + 1] += bv[i * 3 + 1] * dt; bp[i * 3 + 2] += bv[i * 3 + 2] * dt;
    }
    bg.attributes.position.needsUpdate = true; bg.attributes.aLife.needsUpdate = true;
    bg.attributes.aColor.needsUpdate = true; bg.attributes.aSize.needsUpdate = true;

    // rings
    for (const r of rings) {
      if (!r.mesh.visible) continue;
      r.t += dt;
      const u = r.t / r.dur;
      if (u >= 1) { r.mesh.visible = false; continue; }
      const e = 1 - (1 - u) * (1 - u);
      r.mesh.scale.setScalar(Math.max(0.001, r.max * e));
      r.mesh.material.opacity = 1 - u;
      if (!r.flat) r.mesh.quaternion.copy(env.camera.quaternion);
    }

    // hearts
    for (const h of hearts) {
      if (h.t <= 0) continue;
      h.t -= dt;
      h.sp.position.y += dt * 0.55;
      h.sp.material.opacity = clamp(h.t / 0.5, 0, 1);
      h.sp.scale.setScalar(0.26 + 0.1 * Math.sin((1.2 - h.t) * 9));
      if (h.t <= 0) h.sp.visible = false;
    }
  }

  return { food, dropFood, bubble, burst, ring, heart, update, pops, spawnPop, digs, spawnDig };
}
