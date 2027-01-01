// 赛博鱼缸 — entry point: renderer and post-processing, camera rig, the five
// interaction modes, save/load, and the glue between tank, fish, decor, fx and HUD.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { T, IN, THEMES, MODES, LIMITS, CARE, ECON, BREED, MUTATIONS, rollMutation, LIFE, TRAITS, HABITS, GENES, APPEAR, TRICKS, PLAY, TANKS, setTankTier, CODEX_SETS, APP, SHOW, GADGET, MOOD, SCENES, TREATS, TOYS, LURE, MUSIC, FAV, COMBOS, COMBO, ACCESSORIES, HUNT, BAND, BOTTLE, VISITORS, VISIT, PHOTO } from './world.js';
import { clamp, damp, rnd, pick, uid, TAU, lerp } from './util.js';
import { createTank } from './tank.js';
import { createFishSystem, SPECIES, stageOf, levelOf, sizeOf } from './fish.js';
import { createDecorSystem, effectText, unlockText, DECOR } from './decor.js';
import { createFx } from './fx.js';
import { createUI, IS_TOUCH, IS_APP } from './ui.js';
import { createGoals } from './goals.js';
import { readSave, readBackup, backupNow, writeSave, keepBroken, readBroken, clearSave, saveSize } from './store.js';
import { sfx, setSound, setVolume, setAmbient, setPageVisible, audioInfo, unlock, bandPlay } from './audio.js';
import { host } from './host.js';

const Q = new URLSearchParams(location.search);
const flag = (k, d = false) => (Q.has(k) ? Q.get(k) !== '0' && Q.get(k) !== 'false' : d);
const TEST = flag('test');
const $ = (id) => document.getElementById(id);
const say = (t) => { $('veilMsg').textContent = t; };

// Final pass: a touch of chromatic fringe, a vignette and a little grain. uAmt turns the whole
// treatment down for the warm theme. There are no scanlines: they read as hard edges.
const CYBER = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uAmt: { value: 1 }, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime, uAmt; uniform vec2 uRes; varying vec2 vUv;
    float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main(){
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec2 off = c * r2 * 0.011 * uAmt;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      col *= 1.0 - r2 * 0.85 * uAmt;
      col += (hash21(vUv * uRes + fract(uTime) * 91.7) - 0.5) * 0.016 * uAmt;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

function start() {
  const canvas = $('stage');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 400);
  const U = { uTime: { value: 0 }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uPx: { value: 1000 }, uNight: { value: 0 } };
  const state = {
    mode: 'view', sel: null, pickFish: SPECIES[0].id, pickDecor: 'kelp', pin: false, clean: false, photo: false, time: 0,
    settings: { theme: 'neon', bloom: true, sound: true, soundVol: 0.7, ambient: true, autoFeed: false, quality: 'high', night: 'auto' },
    coins: ECON.START_COINS, leader: null, tank: 0,
    codex: { sp: {}, decor: {}, mut: {} },          // what has been discovered so far
    codexSets: {},                                  // 已领取的图鉴集齐奖励
    guideDone: false,                               // 新手引导是否已经完成或跳过
    buyback: null,                                  // 最近卖掉的鱼，可以在鱼店里买回来
    offers: [], offerDay: '',                       // the fish shop's daily specials
    treats: {}, treatDay: '',                       // 今天在鱼店买过的小零食
    scene: '',                                      // 生效中的造景共鸣（主题 id，用逗号分隔）
    log: [],                                        // 鱼缸日报：最近发生的小事 { d, tm, s, fid? }
    combos: [],                                     // 1.8 已发现的装饰组合（COMBOS 的 id）
    lure: false,                                    // 1.8 逗鱼光点笔是否拿在手里
    hunt: null, hunts: 0,                           // 2.0 寻宝：进行中的目标 { sp, mut, acc } 与累计完成次数
    bottles: 0,                                     // 2.0 捡到的漂流瓶数量
    band: null,                                     // 2.0 水族乐队格子（4×8，null = 默认节奏）
    visitors: {},                                   // 2.0 见过的访客 id -> 1
    showList: [],                                   // 2.0 剧场节目单：鱼的 id，按顺序上台
  };
  const theme = () => THEMES[state.settings.theme] || THEMES.neon;

  // ── post-processing
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.5, 0.35, 0.85);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const cyber = new ShaderPass(CYBER);
  composer.addPass(cyber);

  // ── world
  const tank = createTank(scene, U);
  const decorSys = createDecorSystem(scene, U);
  // a ring that shows where a fish or a decoration will land, before the click
  const preview = new THREE.Mesh(new THREE.RingGeometry(0.88, 1.0, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
  preview.renderOrder = 9; preview.visible = false;
  scene.add(preview);
  let ui = null;
  const toast = (t) => { if (ui) ui.toast(t); };
  const grewToast = (f) => { toast(`${f.name} 长成了${stageOf(f)}`); if (stageOf(f) === '成鱼') logEvent(`${f.name} 长成了成鱼`, f.id); };
  const fx = createFx(scene, U, {
    onSplash(x, z) { tank.ripple(x, z, 1); fx.ring(x, T.WATER, z, theme().a, 0.5, true, 0.6); },
  });
  const fishSys = createFishSystem(scene, U, {
    onEat(f, p, grew) {
      fx.burst(p.x, p.y, p.z, '#ffe14a', 10, 1.0, 0.12);
      fx.ring(p.x, p.y, p.z, '#ffe14a', 0.35 + f.len * 0.3, false, 0.4);
      sfx.eat();
      goals.bump('feed');
      guideEvent('feed');
      if (grew) { sfx.grow(); grewToast(f); goals.bump('grow'); }
    },
    onGrow(f) { sfx.grow(); grewToast(f); goals.bump('grow'); },          // grew while nobody was feeding
    onBubbles(f) { for (let i = 0; i < 3; i++) fx.bubble(f.x + Math.cos(f.heading) * f.len * 0.5, f.y + 0.04, f.z + Math.sin(f.heading) * f.len * 0.5, rnd(0.02, 0.05)); },
    onToy(f, d, aff) { toyHit(f, d, aff); },                                    // 1.7 鱼和小黄鸭 / 霓虹皮球玩了起来
    onLure(f, l, aff) { lureHit(f, l, aff); },                                    // 1.8 鱼追到了逗鱼光点
    onFav(f, d) { logEvent(`${f.name} 最喜欢${d.def.name}了`, f.id); },           // 1.8 心头好：第一次陪它玩
    onLevel(f, from, to) { goals.bump(to === '挚友' ? 'best' : 'level'); },
    onTrick(f, t) { earn(ECON.TRICK_REWARD); toast(`${f.name} 学会了小把戏：${t.name} · +${ECON.TRICK_REWARD} 金币`); sfx.grow(); logEvent(`${f.name} 学会了小把戏「${t.name}」`, f.id); saveSoon(); },
    onBond(a, b) { sfx.grow(); toast(`${a.name} 和 ${b.name} 成了伙伴`); logEvent(`${a.name} 和 ${b.name} 成了伙伴`, a.id); saveSoon(); },
    onEgg(egg, a, b) { sfx.grow(); toast(`${a.name} 和 ${b.name} 产下了一枚卵`); logEvent(`${a.name} 和 ${b.name} 产下了一枚卵`, a.id); saveSoon(); },
    onHatch(baby, egg) {
      sfx.hatch(); if (baby.mut) sfx.mutate();
      // the codex pays for anything new, but its own toast would replace the one that says the
      // egg hatched, so it is folded into a single message here
      const news = [];
      if (discover('sp', baby.sp.id, true)) { const s = SPECIES.find((x) => x.id === baby.sp.id); news.push(`图鉴 +${ECON.CODEX_REWARD.sp[s.rarity] || 10}`); }
      if (baby.mut && discover('mut', baby.mut, true)) news.push(`变异「${mutName(baby.mut)}」 +${ECON.CODEX_REWARD.mut[0]}`);
      toast(`小鱼孵化了：${baby.name}（第 ${baby.gen} 代${baby.mut ? ' · ' + mutName(baby.mut) : ''}${baby.inherited ? ` · 继承了${baby.trait.name}的性格` : ''}）${news.length ? ' · ' + news.join(' · ') : ''}`, 3200);
      logEvent(`小鱼 ${baby.name} 孵化了`, baby.id);
      goals.bump('born');
      refreshCounts(); saveSoon();
    },
  });

  // daily goals and milestones; the panel is redrawn whenever something completes
  const goals = createGoals({
    onGoal: (text) => { earn(ECON.GOAL_REWARD); toast(`目标完成：${text} · +${ECON.GOAL_REWARD} 金币`, 2600); sfx.grow(); if (ui) ui.setGoals(goals.describe()); },
    onAllDone: (n) => { earn(ECON.ALL_GOALS_REWARD); toast(`今日目标全部完成 · 连续 ${n} 天 · +${ECON.ALL_GOALS_REWARD} 金币`, 3000); if (ui) ui.setGoals(goals.describe()); },
    onAch: (a) => { earn(ECON.ACH_REWARD); toast(`里程碑：${a.name} · +${ECON.ACH_REWARD} 金币`, 3000); sfx.grow(); if (ui) ui.setGoals(goals.describe()); },
  });
  const liveCounts = () => ({ fish: fishSys.fishes.length, decor: decorSys.items.length });

  // ── camera rig
  const cam = { az: 0.3, el: 0.1, zoom: 1, tAz: 0.3, tEl: 0.1, tZoom: 1, target: new THREE.Vector3(0, T.H * 0.475, 0), follow: null };
  function fitDist() {
    const f = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const freeV = Math.max(0.35, 1 - (44 + 96) / Math.max(1, window.innerHeight));
    const freeH = Math.max(0.4, 1 - 40 / Math.max(1, window.innerWidth));
    return Math.max((T.H + 1.5) / freeV / (2 * f), (T.W + 2.4) / freeH / (2 * f * camera.aspect));
  }
  function updateCamera(dt) {
    cam.az = damp(cam.az, cam.tAz, 8, dt); cam.el = damp(cam.el, cam.tEl, 8, dt); cam.zoom = damp(cam.zoom, cam.tZoom, 8, dt);
    if (cam.follow && !fishSys.fishes.includes(cam.follow)) cam.follow = null;      // released or reset
    const fol = cam.follow;
    const d = fitDist() * cam.zoom * (fol ? 0.55 : 1);
    const f = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const shift = 26 / (window.innerHeight / (2 * f * d));          // keep the tank centred between the bars
    if (cam.lookAt) cam.target.set(cam.lookAt[0], cam.lookAt[1], cam.lookAt[2] || 0);     // test hook
    else if (fol) {
      const k = 1 - Math.exp(-4 * dt);                              // ease onto the fish, do not snap
      cam.target.x += (fol.x - cam.target.x) * k; cam.target.y += (fol.y - cam.target.y) * k; cam.target.z += (fol.z - cam.target.z) * k;
    } else cam.target.set(0, 2.85 - shift, 0);
    camera.position.set(Math.sin(cam.az) * Math.cos(cam.el) * d, cam.target.y + Math.sin(cam.el) * d, Math.cos(cam.az) * Math.cos(cam.el) * d);
    camera.lookAt(cam.target);
  }
  const resetView = () => { cam.tAz = 0.3; cam.tEl = 0.1; cam.tZoom = 1; cam.follow = null; };

  function resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    const cap = state.settings.quality === 'high' ? (IS_TOUCH ? 1.5 : 2) : 1;   // phones pay for every pixel
    const pr = Math.min(window.devicePixelRatio || 1, cap);
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
    composer.setPixelRatio(pr); composer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    cyber.uniforms.uRes.value.set(w * pr, h * pr);
    U.uPx.value = (h * pr * 0.5) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  }

  // ── picking
  const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2(), _v = new THREE.Vector3();
  // the tank can grow, so its box is recomputed whenever it is upgraded
  const tankBox = new THREE.Box3();
  function updateTankBox() {
    tankBox.min.set(-T.HX, 0, -T.HZ);
    tankBox.max.set(T.HX, T.H, T.HZ);
  }
  updateTankBox();
  const rayAt = (x, y) => { ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1); raycaster.setFromCamera(ndc, camera); return raycaster.ray; };
  // where the pointer's ray enters the water volume (or the mid-plane if it misses)
  function tankEntry(ray) {
    if (ray.intersectBox(tankBox, _v)) return _v;
    const t = Math.abs(ray.direction.z) > 1e-4 ? -ray.origin.z / ray.direction.z : 0;
    return _v.copy(ray.origin).addScaledVector(ray.direction, Math.max(0, t)).clamp(tankBox.min, tankBox.max);
  }
  function floorHit(ray) {
    if (ray.direction.y < -1e-4) { const t = -ray.origin.y / ray.direction.y; if (t > 0) return _v.copy(ray.origin).addScaledVector(ray.direction, t); }
    return tankEntry(ray);
  }
  // 1.7 水面拾取：射线和水面（y = T.WATER）的交点，落在缸口附近就用它；打不到水面就退回缸壁处。
  // 相机比水面低时视线朝上也能看到水面（从下方），所以朝上朝下都算，只看交点是不是在镜头前面。
  function waterHit(ray) {
    if (Math.abs(ray.direction.y) > 1e-4) {
      const t = (T.WATER - ray.origin.y) / ray.direction.y;
      if (t > 0) {
        _v.copy(ray.origin).addScaledVector(ray.direction, t);
        if (Math.abs(_v.x) <= T.HX + 0.4 && Math.abs(_v.z) <= T.HZ + 0.4) return _v;
      }
    }
    return tankEntry(ray);
  }
  const pxPerUnit = (x, y, z) => window.innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.distanceTo(_v.set(x, y, z)));
  const toScreen = (x, y, z) => { _v.set(x, y, z).project(camera); return [(_v.x * 0.5 + 0.5) * window.innerWidth, (-_v.y * 0.5 + 0.5) * window.innerHeight]; };
  function pickFish(px, py) {
    let best = null, bd = 1e9;
    for (const f of fishSys.fishes) {
      const [sx, sy] = toScreen(f.x, f.y, f.z);
      // 点击范围跟着实际体型走（sizeOf 已归一到 0.6–1.0，存档里异常的 growth 也不会把范围撑得离谱）
      const rad = Math.max(16, f.len * sizeOf(f) * (f.sp.upright ? 0.55 : (f.sp.jelly || f.sp.float) ? 0.6 : 0.5) * (1 + 0.35 * f.puff) * pxPerUnit(f.x, f.y, f.z));
      const d = Math.hypot(sx - px, sy - py);
      if (d < rad && d < bd) { bd = d; best = f; }
    }
    return best;
  }
  function pickDecor(px, py) {
    let best = null, bd = 1e9;
    for (const it of decorSys.items) {
      const base = it.def.surface ? T.WATER : 0;              // 水面上的玩具用它在水面上的位置来点
      const ppu = pxPerUnit(it.x, base + it.h * 0.5, it.z);
      for (const [y, k] of [[it.h * 0.5, 0.8], [it.h * 0.9, 0.55], [0.1, 0.9]]) {
        const [sx, sy] = toScreen(it.x, base + y, it.z);
        const d = Math.hypot(sx - px, sy - py);
        if (d < Math.max(18, it.r * k * ppu) && d < bd) { bd = d; best = it; }
      }
    }
    return best;
  }

  // ── selection and info
  function select(s) {
    if (state.sel && state.sel.kind === 'fish') state.sel.sel = false;
    state.sel = s || null;
    if (s && s.kind === 'fish') s.sel = true;
    if (cam.follow && cam.follow !== s) cam.follow = null;            // following belongs to the selected fish
    decorSys.setSelected(s && s.kind === 'decor' ? s : null);
    ui.setInfo(s);
  }

  // ── decoration aura: every piece buffs the fish swimming near it.
  // 1.6 造景共鸣：同主题的装饰摆够 SCENES[i].need 件，全体鱼再加一次该主题的小加成。
  const NO_BUFF = { grow: 0, aff: 0, hunger: 0 };
  const sceneCounts = () => { const c = {}; for (const it of decorSys.items) { const g = it.def.grp; if (g) c[g] = (c[g] || 0) + 1; } return c; };
  const activeScenes = () => { const c = sceneCounts(); return SCENES.filter((s) => (c[s.id] || 0) >= s.need); };
  const sceneList = () => { const c = sceneCounts(); return SCENES.map((s) => ({ id: s.id, name: s.name, tip: s.tip, color: s.color, count: c[s.id] || 0, need: s.need, on: (c[s.id] || 0) >= s.need })); };
  let sceneInit = false;
  function refreshBuffs() {
    const fs = fishSys.fishes, items = decorSys.items;
    for (const f of fs) { const b = f.buff || (f.buff = { ...NO_BUFF }); b.grow = b.aff = b.hunger = 0; }
    for (const d of items) {
      const e = d.def.effect;
      if (!e) continue;
      const range = (d.def.range || 2.4) * d.scale;
      for (const f of fs) {
        if (Math.hypot(f.x - d.x, f.z - d.z) > range) continue;
        const b = f.buff;
        b.grow += e.grow || 0; b.aff += e.aff || 0; b.hunger += e.hunger || 0;
      }
    }
    const act = activeScenes();
    if (act.length) for (const f of fs) {
      const b = f.buff;
      for (const s of act) { b.grow += s.buff.grow || 0; b.aff += s.buff.aff || 0; b.hunger += s.buff.hunger || 0; }
    }
    for (const f of fs) {
      const b = f.buff;
      b.grow = Math.min(CARE.BUFF_CAP, b.grow); b.aff = Math.min(CARE.BUFF_CAP, b.aff); b.hunger = Math.min(CARE.BUFF_CAP, b.hunger);
    }
    const key = act.map((s) => s.id).join(',');
    if (key !== state.scene) {
      const was = state.scene ? state.scene.split(',') : [];
      state.scene = key;
      if (sceneInit && ui) {
        if (act.length) {
          const added = act.filter((s) => !was.includes(s.id));
          const list = added.length ? added : act;
          toast(`造景共鸣：${list.map((s) => `${s.name} · ${s.tip.replace('全体鱼 ', '')}`).join('、')}`, 3200);
          sfx.grow(); logEvent(`造景共鸣生效：${list.map((s) => s.name).join('、')}`);
        } else toast('造景共鸣歇下来了（同主题装饰不够了）', 2600);
      }
    }
    sceneInit = true;
  }
  function decorReach(d) {
    if (!d.def.effect) return 0;
    const range = (d.def.range || 2.4) * d.scale;
    let n = 0;
    for (const f of fishSys.fishes) if (Math.hypot(f.x - d.x, f.z - d.z) <= range) n++;
    return n;
  }
  const buffText = (b) => {
    const p = [];
    if (b.grow) p.push(`成长 +${Math.round(b.grow * 100)}%`);
    if (b.aff) p.push(`亲密 +${Math.round(b.aff * 100)}%`);
    if (b.hunger) p.push(`饥饿 -${Math.round(b.hunger * 100)}%`);
    return p.join(' · ');
  };

  // 2.1 游速分档：按鱼种的基准速度（fishSys.speedOf）分成五档，性格只在这个档位里小幅浮动
  const SPEED_TIERS = [
    [1.3, '飞快', '一窜就没影，是缸里最快的一档'],
    [0.85, '轻快', '干脆利落，喜欢绕着鱼缸转'],
    [0.58, '中等', '不快不慢，从容地游来游去'],
    [0.33, '慢悠悠', '不慌不忙，慢慢晃'],
    [0, '慢吞吞', '慢得像在水里散步'],
  ];
  const speedInfo = (f) => {
    const v = fishSys.speedOf(f.sp);
    for (const [min, name, tip] of SPEED_TIERS) if (v >= min) return { name, tip };
    return { name: '慢吞吞', tip: '慢得像在水里散步' };
  };
  function infoData(s) {
    if (!s) return null;
    if (s.kind === 'fish') {
      const lead = s.led ? ` · 跟领航鱼 +${Math.round(CARE.LEADER_BONUS * 100)}%` : '';
      const pack = state.leader === s && s.leadN ? ` · 带 ${s.leadN} 条小鱼 亲密 +${Math.round(s.leadBonus * 100)}%` : '';
      const favDef = s.fav ? DECOR.find((x) => x.id === s.fav) : null;
      const hb = HABITS[s.sp.habit] || HABITS.roam, spd = speedInfo(s);
      const ml = s.partner ? fishSys.breedPreview(s, s.partner) : null;
      return {
        kind: 'fish', spName: s.sp.name, stage: stageOf(s), sat: s.satiety, aff: s.affection,
        gr: clamp((s.growth / s.sp.growMax) * 100, 0, 100), level: levelOf(s),
        buff: buffText(s.buff || NO_BUFF) + lead + pack, follow: cam.follow === s,
        trait: s.trait.name, traitTip: s.trait.tip, gen: s.gen || 1, mut: s.mut ? mutName(s.mut) : '',
        habit: hb.name, habitTip: hb.tip, speed: spd.name, speedTip: spd.tip,
        appear: fishSys.appearance(s), genes: fishSys.geneText(s),
        mendel: ml && ml.length ? { partner: s.partner.name, lines: ml } : null,
        bond: s.partner ? s.partner.name : '', bondLv: s.partner ? Math.min(s.bondLv, s.partner.bondLv) : 0,
        parents: s.gen > 1 && s.parents ? s.parents : null,
        fav: favDef ? favDef.name : '', favHere: !!(favDef && decorSys.items.some((d) => d.t === favDef.id)),
        lead: state.leader === s, canLead: fishSys.canLead(s),
        trick: s.trick ? ((TRICKS.find((x) => x.id === s.trick) || {}).name || '') : '',
        trickTip: s.trick ? ((TRICKS.find((x) => x.id === s.trick) || {}).tip || '') : `长大成鱼并到「亲近」后学会一个小把戏`,
        ability: abilityText(s), breed: breedText(s), price: sellPrice(s), priceParts: priceParts(s),
        petCd: s.petCd, petCdMax: CARE.PET_COOLDOWN, locked: !!s.locked,
        acc: s.acc || '', onStage: state.showList.includes(s.id), stageIdx: state.showList.indexOf(s.id) + 1,
        kids: fishSys.fishes.filter((o) => o.parentIds && o.parentIds.includes(s.id)).length,
      };
    }
    return { kind: 'decor', id: s.def.id, buff: `${s.def.effect ? `${effectText(s.def.effect)} · 影响 ${decorReach(s)} 条鱼` : ''}${s.def.surface ? ' · 只漂在水面' : ''}${s.def.id === 'duck' ? ' · 鱼会来找它玩' : s.def.id === 'ball' ? ' · 鱼会追着顶球' : s.def.id === 'music' ? ' · 点一下会奏一段旋律，还能编一段水族乐队' : ''}${s.def.unlock ? ` · ${unlockText(s.def.unlock)}` : ''}`, price: decorRefund(s) };
  }
  function stats() {
    const fs = fishSys.fishes;
    let sum = 0, hungry = 0;
    for (const f of fs) { sum += f.satiety; if (f.satiety < 25) hungry++; }
    return { fish: fs.length, decor: decorSys.items.length, avg: fs.length ? sum / fs.length : 0, hungry };
  }
  // one actionable suggestion for the goals panel. It only restates rules the tank already has.
  function nextHint() {
    const fs = fishSys.fishes, st = stats();
    const nextTank = TANKS[state.tank + 1];
    if (st.hungry > 0) return `有 ${st.hungry} 条鱼饿了，${IS_TOUCH ? '点它们或点标题栏的投喂按钮' : '点它们或按 F 投喂'}`;
    if (fs.length < 3 && fishRoom() > 0 && state.coins >= cheapestFish()) return '再放几条鱼，鱼多了才热闹';
    const adult = fs.find((f) => stageOf(f) === '成鱼');
    if (adult && !state.leader && fs.some((f) => stageOf(f) !== '成鱼')) return `让 ${adult.name} 当领航鱼，小鱼会长得更快`;
    if (!fishSys.eggs.length && fs.filter((f) => fishSys.canBreed(f)).length >= 2) return '两条亲近的成鱼靠在一起会产卵';
    if (fishSys.eggs.length) return `卵还要 ${Math.max(1, Math.ceil(Math.min(...fishSys.eggs.map((e) => e.t)) / 60))} 分钟孵化`;
    const offer = shopData().offers.find((o) => o.price <= state.coins);
    if (offer && fishRoom() > 0) return `鱼店今天有 ${offer.name}，买得起`;
    if (nextTank && state.coins >= nextTank.price) return `鱼缸可以升级成${nextTank.name}了，去设置里换一个大一点的`;
    return '慢慢养，鱼不会死';
  }
  function refreshCounts() {
    const c = {};
    for (const f of fishSys.fishes) c[f.sp.id] = (c[f.sp.id] || 0) + 1;
    ui.setCounts(c);
  }

  // ── economy: coins, prices, the codex and the fish shop
  const mutName = (id) => { const m = MUTATIONS.find((x) => x.id === id); return m ? m.name : ''; };
  function sellPrice(f) {
    const base = f.sp.price * (ECON.STAGE_VALUE[stageOf(f)] || 0.25);
    const bonus = 1 + (ECON.LEVEL_BONUS[levelOf(f)] || 0) + ECON.GEN_BONUS * Math.max(0, (f.gen || 1) - 1);
    return Math.max(1, Math.round(base * bonus * (f.mut ? ECON.MUT_BONUS : 1)));
  }
  const decorRefund = (it) => Math.max(1, Math.round(it.def.price * ECON.DECOR_REFUND));
  // how the sell price is put together, so the number on the button is not a black box
  function priceParts(f) {
    const lv = ECON.LEVEL_BONUS[levelOf(f)] || 0, gen = ECON.GEN_BONUS * Math.max(0, (f.gen || 1) - 1);
    return [`基础 ${f.sp.price}`, `× ${stageOf(f)}`]
      .concat(lv ? [`× 亲密 +${Math.round(lv * 100)}%`] : [])
      .concat(gen ? [`× 第 ${f.gen} 代 +${Math.round(gen * 100)}%`] : [])
      .concat(f.mut ? [`× ${mutName(f.mut)} ×${ECON.MUT_BONUS}`] : []).join(' ');
  }
  const cheapestFish = () => Math.min(...SPECIES.filter((s) => s.rarity === 0).map((s) => s.price));
  const fishRoom = () => LIMITS.FISH - fishSys.fishes.length - fishSys.eggs.length;
  function earn(n, why) {
    state.coins = Math.max(0, state.coins + n);
    if (ui) ui.setCoins(state.coins);
    if (why) toast(`${why} · +${n} 金币`);
  }
  function pay(n) {
    if (state.coins < n) return false;
    state.coins -= n;
    if (ui) ui.setCoins(state.coins);
    return true;
  }

  // ── 1.6 鱼缸日报：把每天发生的小事记下来，只记录、不催促。
  const pad2 = (n) => String(n).padStart(2, '0');
  const dayStr = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  function logEvent(text, fid) {
    const d = new Date();
    state.log.push({ d: dayStr(d), tm: `${pad2(d.getHours())}:${pad2(d.getMinutes())}`, s: String(text).slice(0, 60), fid: fid || undefined });
    if (state.log.length > 120) state.log.splice(0, state.log.length - 120);
    saveSoon();
  }
  function diaryData() {
    const byDay = new Map();
    for (const e of state.log) { if (!byDay.has(e.d)) byDay.set(e.d, []); byDay.get(e.d).push(e); }
    const days = [...byDay.keys()].sort().reverse().slice(0, 5).map((d) => ({ d, items: byDay.get(d).slice().reverse() }));
    const bios = fishSys.fishes.map((f) => ({
      id: f.id, name: f.name, color: f.cols[0], fav: f.fav ? decorName(f.fav) : '',
      lines: state.log.filter((e) => e.fid === f.id).slice(-6).reverse().map((e) => `${e.d.slice(5)} ${e.tm} · ${e.s}`),
    }));
    return { today: dayStr(), days, bios, total: state.log.length, visitors: VISITORS.map((v) => ({ id: v.id, name: v.name, glyph: v.glyph, tip: v.tip, line: v.lines[0], got: !!state.visitors[v.id] })) };
  }

  // ── 新手引导：新缸第一次关掉操作说明之后，用一条小提示带四步（放鱼 → 喂食 → 摸摸 → 图鉴）
  const GUIDE_STEPS = [
    { id: 'fish', text: '点底部的「放鱼」，再在缸里点一下，放一条新鱼', btn: '去放鱼' },
    { id: 'feed', text: '点底部的「喂食」，在缸里点一下投下食物', btn: '去喂食' },
    { id: 'pet', text: '点底部的「逗鱼」，再点一条鱼摸摸它', btn: '去逗鱼' },
    { id: 'codex', text: '点标题栏的书本图标，打开图鉴看看', btn: '打开图鉴' },
  ];
  let guideI = -1;                                      // 当前引导步骤；-1 表示没在引导
  function showGuide() {
    if (!ui) return;
    const st = guideI >= 0 ? GUIDE_STEPS[guideI] : null;
    ui.setCoach(st ? { text: st.text, btn: st.btn, step: guideI + 1, total: GUIDE_STEPS.length } : null);
  }
  function startGuide() {
    if (state.guideDone) return false;
    guideI = 0; showGuide(); return true;
  }
  function skipGuide() {
    if (guideI < 0) return false;
    guideI = -1; state.guideDone = true; showGuide();
    toast('已跳过新手引导，设置里随时能看操作说明');
    saveSoon();
    return true;
  }
  function finishGuide() {
    guideI = -1; state.guideDone = true; showGuide();
    earn(ECON.GUIDE_REWARD, '新手引导完成');
    logEvent('跟着新手引导走完了 4 步');
    sfx.fanfare(); saveSoon();
  }
  // 只有当前这一步对应的事件才会推进引导，其它动作一律忽略
  function guideEvent(ev) {
    if (guideI < 0) return false;
    const cur = GUIDE_STEPS[guideI];
    if (!cur || cur.id !== ev) return false;
    if (guideI >= GUIDE_STEPS.length - 1) { finishGuide(); return true; }
    guideI++; showGuide(); sfx.click(); return true;
  }

  // ── 留影：把界面收起来，只留一个拍照按钮；照片拍的是画布本身
  let lastShot = '';
  function setPhoto(on) {
    on = !!on;
    if (on) {
      ui.hideShot(); ui.closePanels(); ui.showHelp(false); ui.showSettings(false);
      select(null);
      // 2.0 每次进入留影都从干净的相框/贴纸/标题开始
      photoFx.frame = 'none'; photoFx.caption = ''; photoFx.stickers.length = 0; photoFx.pick = '';
      if (ui.setPhotoTools) { ui.setPhotoTools(photoToolState()); ui.setPhotoOverlay(photoOverlayData()); }
    } else ui.hideShot();
    state.photo = on;
    ui.setPhoto(on);
  }
  const togglePhoto = () => setPhoto(!state.photo);
  function photoSnap() {
    if (!state.photo) return '';
    updateCamera(0);
    composer.render(0);
    let url = '';
    try { url = composePhoto() || canvas.toDataURL('image/png'); } catch (e) { url = ''; }
    if (!url || url.length < 100) { sfx.error(); toast('这张照片没能拍下来'); return ''; }
    lastShot = url;
    ui.showShot(url);
    sfx.shutter();
    return url;
  }
  const shotStamp = () => {
    const d = new Date(), p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  };
  function saveShot() {
    const url = lastShot;
    if (!url) return 'fail';
    const name = `赛博鱼缸-${shotStamp()}.png`;
    // 安卓壳把图片写进相册（Pictures/CyberTank）；没有这个桥就退回浏览器下载
    const bridge = typeof window !== 'undefined' ? window.CTHost : null;
    if (bridge && typeof bridge.saveImage === 'function') {
      let r = 'fail';
      try { r = String(bridge.saveImage(url)); } catch (e) { r = 'fail'; }
      if (r === 'ok') { sfx.coin(); toast('图片已保存到相册：Pictures/CyberTank'); logEvent('拍了一张留影'); return 'ok'; }
      if (r === 'app') { sfx.coin(); toast('图片已保存到相册文件夹（应用图片目录）'); logEvent('拍了一张留影'); return 'app'; }
      if (IS_APP) { toast('长按图片可以保存到相册'); return 'fail'; }
    }
    try {
      const bin = atob(url.split(',')[1] || '');
      const buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      const blob = new Blob([buf], { type: 'image/png' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      sfx.coin(); toast('图片已保存：' + name); logEvent('拍了一张留影');
      return 'ok';
    } catch (e) { toast('保存失败，可以长按图片试试'); return 'fail'; }
  }

  // ── codex art: a small rendered thumbnail for every species and every mutation.
  // Each one is drawn with the fish shader into a tiny render target, read back once and
  // composited on a 2D canvas; the data URL is cached and shown on the codex cards.
  const ART_W = 256, ART_H = 192;
  const codexArt = new Map();                       // 'sp:neon' / 'mut:ghost' -> data URL
  const artCanvas = document.createElement('canvas');
  artCanvas.width = ART_W; artCanvas.height = ART_H;
  const artSrc = document.createElement('canvas');
  artSrc.width = ART_W; artSrc.height = ART_H;
  const artCtx = artCanvas.getContext('2d'), artSrcCtx = artSrc.getContext('2d');
  const artBuf = new Uint8Array(ART_W * ART_H * 4);
  const artRT = new THREE.WebGLRenderTarget(ART_W, ART_H, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
  const artScene = new THREE.Scene();
  const artCam = new THREE.PerspectiveCamera(26, ART_W / ART_H, 0.1, 50);
  artCam.position.set(0, 0, 4.2); artCam.lookAt(0, 0, 0);
  let artJobs = null, artBusy = false, artDone = false, artPromise = null;
  const artAces = (x) => { x = Math.max(0, x); return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0, 1); };
  function artURL(buf) {
    // readPixels hands back rows from the bottom, premultiplied by coverage: flip and un-premultiply
    const img = artSrcCtx.createImageData(ART_W, ART_H);
    const d = img.data;
    for (let y = 0; y < ART_H; y++) {
      const sy = ART_H - 1 - y;
      for (let x = 0; x < ART_W; x++) {
        const i = (sy * ART_W + x) * 4, o = (y * ART_W + x) * 4;
        const a = buf[i + 3] / 255;
        const k = a > 0.02 ? 1 / a : 0;
        d[o] = Math.pow(artAces(buf[i] / 255 * k), 1 / 2.2) * 255;
        d[o + 1] = Math.pow(artAces(buf[i + 1] / 255 * k), 1 / 2.2) * 255;
        d[o + 2] = Math.pow(artAces(buf[i + 2] / 255 * k), 1 / 2.2) * 255;
        d[o + 3] = a * 255;
      }
    }
    artSrcCtx.putImageData(img, 0, 0);
    artCtx.save();
    artCtx.globalCompositeOperation = 'source-over'; artCtx.globalAlpha = 1; artCtx.filter = 'none';
    const bg = artCtx.createRadialGradient(ART_W * 0.5, ART_H * 0.44, 6, ART_W * 0.5, ART_H * 0.5, ART_W * 0.72);
    bg.addColorStop(0, '#15284e'); bg.addColorStop(0.55, '#0a1328'); bg.addColorStop(1, '#04060e');
    artCtx.fillStyle = bg; artCtx.fillRect(0, 0, ART_W, ART_H);
    // a soft glow under the fish, then the crisp sprite on top
    artCtx.globalCompositeOperation = 'lighter'; artCtx.globalAlpha = 0.6; artCtx.filter = 'blur(11px)';
    artCtx.drawImage(artSrc, 0, 0);
    artCtx.filter = 'none'; artCtx.globalCompositeOperation = 'source-over'; artCtx.globalAlpha = 1;
    artCtx.drawImage(artSrc, 0, 0);
    artCtx.restore();
    return artCanvas.toDataURL('image/png');
  }
  function renderArt(job) {
    let made = null;
    try {
      made = fishSys.previewMesh(job.sp, job.mut);
      const { sp, mesh, mat } = made;
      // centre on the bounding box and fit the longest side into the little camera
      const arr = mesh.geometry.attributes.position.array;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < arr.length; i += 3) {
        if (arr[i] < x0) x0 = arr[i]; if (arr[i] > x1) x1 = arr[i];
        if (arr[i + 1] < y0) y0 = arr[i + 1]; if (arr[i + 1] > y1) y1 = arr[i + 1];
        if (arr[i + 2] < z0) z0 = arr[i + 2]; if (arr[i + 2] > z1) z1 = arr[i + 2];
      }
      const maxDim = Math.max(x1 - x0, y1 - y0, z1 - z0, 1e-4);
      mesh.position.set(-(x0 + x1) / 2, -(y0 + y1) / 2, -(z0 + z1) / 2);
      const group = new THREE.Group();
      // a gentle 3/4 view for the swimmers; the flat ray is tilted up so its wings show
      if (sp.kind === 1) group.rotation.set(-1.05, 0, 0.12);
      else if (sp.kind === 4) group.rotation.set(0, -0.38, 0);
      else if (sp.kind === 2) group.rotation.set(0.12, -0.3, 0);
      else group.rotation.set(0.05, -0.42, -0.08);
      const fit = (sp.kind === 1 ? 1.55 : sp.kind === 2 ? 1.9 : 1.72) / maxDim;
      const zoomK = job.mut === 'giant' ? 1.12 : 1;        // 巨型看起来要更大一点
      group.scale.setScalar(fit * zoomK);
      group.add(mesh);
      artScene.add(group);
      const prevTarget = renderer.getRenderTarget();
      const prevColor = renderer.getClearColor(new THREE.Color());
      const prevAlpha = renderer.getClearAlpha();
      renderer.setRenderTarget(artRT);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(artScene, artCam);
      renderer.readRenderTargetPixels(artRT, 0, 0, ART_W, ART_H, artBuf);
      renderer.setRenderTarget(prevTarget || null);
      renderer.setClearColor(prevColor, prevAlpha);
      artScene.remove(group);
      codexArt.set(job.key, artURL(artBuf));
    } catch (e) {
      console.warn('[codex] 缩略图生成失败：' + job.key, e);
    } finally {
      if (made) made.mat.dispose();
    }
    return codexArt.has(job.key);
  }
  function artList() {
    if (!artJobs) {
      artJobs = [];
      for (const s of SPECIES) artJobs.push({ key: 'sp:' + s.id, sp: s.id, mut: null });
      for (const m of MUTATIONS) artJobs.push({ key: 'mut:' + m.id, sp: m.base || 'koi', mut: m.id });
    }
    return artJobs;
  }
  function previewAll() {
    const q = artList();
    while (q.length) renderArt(q.shift());
    artDone = true; artBusy = false;
    if (ui) ui.setCodex(codexData());
    return codexArt.size;
  }
  function warmCodexArt() {
    if (artDone || artBusy) return artPromise;
    const q = artList();
    if (!q.length) { artDone = true; return Promise.resolve(true); }
    artBusy = true;
    artPromise = new Promise((resolve) => {
      const step = () => {
        const t0 = performance.now();
        let n = 0;
        while (q.length && n < 3 && (n === 0 || performance.now() - t0 < 12)) { renderArt(q.shift()); n++; }
        if (q.length) { setTimeout(step, 26); return; }
        artDone = true; artBusy = false;
        if (ui) ui.setCodex(codexData());
        resolve(true);
      };
      step();
    });
    return artPromise;
  }

  // Codex: what has been seen so far. A new entry pays a small reward, and finishing a whole
  // group (one rarity of fish, all decorations, all mutations, everything) pays a set reward.
  const spHint = (s) => s.rarity === 0 ? '普通鱼种：在「放鱼」的鱼种列表里就能直接买到'
    : s.rarity === 1 ? '稀有鱼种：只出现在鱼店的今日特供里' : '史诗鱼种：鱼店今日特供里偶尔会出现';
  const decorName = (id) => (DECOR.find((x) => x.id === id) || {}).name || id;
  const codexData = () => {
    const sp = SPECIES.map((s) => ({ id: s.id, name: s.name, tip: s.tip, rarity: s.rarity, habit: (HABITS[s.habit] || {}).name || '', got: !!state.codex.sp[s.id], img: codexArt.get('sp:' + s.id) || '', hint: spHint(s) }));
    const decor = DECOR.map((d) => ({ id: d.id, name: d.name, tip: d.tip, rarity: d.rarity || 0, got: !!state.codex.decor[d.id], color: d.palette[0], hint: '全部装饰都能在「装饰」的列表里直接买到' }));
    const mut = MUTATIONS.map((m) => ({ id: m.id, name: m.name, tip: m.tip, rarity: m.rarity || 0, got: !!state.codex.mut[m.id], img: codexArt.get('mut:' + m.id) || '', hint: `小鱼孵化时有 ${Math.round(ECON.HATCH_MUTATION * 100)}% 概率变异；鱼店今日特供也可能是变异个体` }));
    // 1.8 装饰组合：两张装饰摆在一起才会触发的小彩蛋，发现过就记进图鉴
    const combo = COMBOS.map((c) => ({ id: c.id, name: c.name, tip: c.tip, rarity: -1, got: state.combos.includes(c.id), color: c.color, hint: `把${decorName(c.a)}和${decorName(c.b)}摆在 ${c.r} 个单位以内` }));
    const members = (s) => s.kind === 'all' ? [...sp, ...decor, ...mut, ...combo] : s.kind === 'sp' ? sp.filter((x) => x.rarity === s.rarity) : s.kind === 'decor' ? decor : s.kind === 'combo' ? combo : mut;
    const sets = CODEX_SETS.map((s) => { const m = members(s); return { id: s.id, kind: s.kind, rarity: s.rarity, name: s.name, reward: s.reward, got: m.filter((x) => x.got).length, total: m.length, done: !!state.codexSets[s.id] }; });
    return { sp, decor, mut, combo, sets };
  };
  // pays any newly completed set once; returns the sets that were just completed
  function checkCodexSets() {
    const d = codexData(), out = [];
    for (const s of d.sets) {
      if (state.codexSets[s.id] || s.total === 0 || s.got < s.total) continue;
      state.codexSets[s.id] = 1; out.push(s);
    }
    if (out.length) { for (const s of out) { earn(s.reward); logEvent(`图鉴「${s.name}」集齐了 · +${s.reward} 金币`); } if (ui) ui.setCodex(codexData()); saveSoon(); }
    return out;
  }
  // quiet: the reward is still paid, but the caller announces it (a toast can only show one line)
  function discover(kind, id, quiet) {
    const c = state.codex[kind];
    if (!c || !id || c[id]) return false;
    let reward = 0, name = id;
    if (kind === 'sp') { const s = SPECIES.find((x) => x.id === id); if (!s) return false; reward = ECON.CODEX_REWARD.sp[s.rarity] || 10; name = s.name; }
    else if (kind === 'decor') { const d = DECOR.find((x) => x.id === id); if (!d) return false; reward = ECON.CODEX_REWARD.decor[d.rarity || 0] || 5; name = d.name; }
    else { const m = MUTATIONS.find((x) => x.id === id); if (!m) return false; reward = ECON.CODEX_REWARD.mut[0]; name = m.name; }
    c[id] = 1;
    earn(reward);
    if (ui) ui.setCodex(codexData());
    const sets = checkCodexSets();
    if (!quiet) {
      const msg = [`图鉴解锁：${name} +${reward} 金币`].concat(sets.map((s) => `集齐「${s.name}」+${s.reward}`)).join(' · ');
      toast(msg, sets.length ? 3400 : 2200);
      if (sets.length) sfx.fanfare();
    } else if (sets.length) {
      // the hatch announcement is on screen right now, so a completed set speaks up after it
      setTimeout(() => { toast(`图鉴集齐：${sets.map((s) => `${s.name} +${s.reward}`).join('、')} 金币`, 3200); sfx.fanfare(); }, 3400);
    }
    return true;
  }

  // The fish shop: three daily specials, which is the only way to get rare and epic fish.
  const dayKey = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
  function rollOffers() {
    const day = dayKey();
    if (state.offerDay === day && state.offers.length) return false;
    state.offerDay = day;
    if (state.treatDay !== day) { state.treatDay = day; state.treats = {}; }      // 小零食每天各一份，跟着鱼店一起刷新
    const out = [];
    for (const r of [0, 1, Math.random() < 0.3 ? 2 : 1]) {
      const list = SPECIES.filter((s) => s.rarity === r);
      if (!list.length) continue;
      const sp = pick(list);
      const mut = Math.random() < ECON.OFFER_MUTATION ? rollMutation().id : null;
      out.push({ id: uid(), sp: sp.id, mut, price: Math.round(sp.price * ECON.OFFER_MARKUP[r] * (mut ? ECON.MUT_BONUS : 1)) });
    }
    state.offers = out;
    return true;
  }
  const shopData = () => {
    const bb = state.buyback, bbSp = bb ? SPECIES.find((s) => s.id === bb.entry.sp) : null;
    return {
      coins: state.coins, room: fishRoom(), untilReset: msToReset(),
      offers: state.offers.map((o) => {
        const sp = SPECIES.find((s) => s.id === o.sp);
        return sp ? { id: o.id, name: sp.name, tip: sp.tip, rarity: sp.rarity, mut: o.mut ? mutName(o.mut) : '', mutId: o.mut || '', price: o.price, color: sp.cols[0] } : null;
      }).filter(Boolean),
      buyback: bb && bbSp ? { name: bb.name || bbSp.name, spName: bbSp.name, mut: bb.entry.mut ? mutName(bb.entry.mut) : '', price: bb.price, locked: !!bb.entry.lk } : null,
      treats: TREATS.map((t) => ({ id: t.id, name: t.name, tip: t.tip, price: t.price, left: (state.treatDay === dayKey() && state.treats[t.id]) ? 0 : 1 })),
    };
  };
  // 距离第二天 0 点（鱼店刷新）还有多久
  function msToReset() {
    const d = new Date(), next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    return Math.max(0, next.getTime() - d.getTime());
  }
  function buyOffer(id) {
    const i = state.offers.findIndex((o) => o.id === id);
    if (i < 0) return;
    const o = state.offers[i];
    if (fishRoom() <= 0) { sfx.error(); toast(`鱼缸满了（最多 ${LIMITS.FISH} 条）`); return; }
    if (!pay(o.price)) { sfx.error(); toast('金币不够'); return; }
    state.offers.splice(i, 1);
    sfx.buy();
    const f = fishSys.add(o.sp, { x: rnd(-IN.X * 0.7, IN.X * 0.7), y: rnd(2, 4), z: rnd(-IN.Z * 0.7, IN.Z * 0.7), gr: 0, mut: o.mut });
    afterFishAdded(f);
    if (ui) ui.setShop(shopData());
  }
  // 买回刚刚卖掉的那条鱼：按卖出价原样买回来，鱼缸里的位置、亲密和伙伴都会保留
  function buyBack() {
    const b = state.buyback;
    if (!b) { toast('没有可以买回的鱼'); return false; }
    if (fishRoom() <= 0) { sfx.error(); toast(`鱼缸满了（最多 ${LIMITS.FISH} 条）`); return false; }
    if (!pay(b.price)) { sfx.error(); toast(`金币不够（买回要 ${b.price} 金币）`); return false; }
    state.buyback = null;
    fishSys.load([b.entry]);
    const f = fishSys.fishes[fishSys.fishes.length - 1];
    // 卖掉时伙伴那边的联结被清掉了，买回来时如果对方还空着就把关系接回去
    if (f && f.bond) {
      const p = fishSys.fishes.find((x) => x !== f && x.id === f.bond);
      if (p && (!p.bond || p.bond === f.id)) {
        p.bond = f.id; p.partner = f; p.bondLv = Math.max(p.bondLv || 0, f.bondLv || 0); p.bondSecs = p.bondLv * CARE.BOND_LEVEL_SECS;
      } else { f.bond = null; f.bondLv = 0; }
    }
    refreshBuffs(); refreshCounts();
    if (f) select(f);
    sfx.buy();
    toast(`买回了 ${b.name || (f ? f.name : '小鱼')}（-${b.price} 金币）`);
    logEvent(`买回了 ${b.name || (f ? f.name : '小鱼')}`, f ? f.id : undefined);
    syncPanels(); save();
    return true;
  }
  // 鱼店小零食：买了当场用掉，放一场小奇观，每条鱼 +1 亲密（只增不减）；每天每种一份
  function buyTreat(id) {
    const t = TREATS.find((x) => x.id === id);
    if (!t) return false;
    const today = dayKey();
    if (state.treatDay !== today) { state.treatDay = today; state.treats = {}; }
    if (state.treats[id]) { sfx.error(); toast(`${t.name}今天已经买过了，明天再来`); return false; }
    if (!pay(t.price)) { sfx.error(); toast(`金币不够（${t.name}要 ${t.price} 金币）`); return false; }
    state.treats[id] = 1;
    sfx.buy();
    doTreat(t);
    toast(`${t.name}撒下去了！${t.tip}`, 3200);
    if (ui) ui.setShop(shopData());
    saveSoon();
    return true;
  }
  function doTreat(t) {
    const fs = fishSys.fishes;
    fishSys.cheer(0, 2.2, 0, 99, 1);                   // 每条鱼都 +1 亲密，陌生的也会高兴一下
    if (t.id === 'rainbow') {
      const cols = ['#ff5fa2', '#ffc24a', '#3dff9a', '#19e6ff', '#b46bff'];
      fs.forEach((f, i) => {
        fx.burst(f.x, f.y, f.z, cols[i % cols.length], 8, 0.9, 0.11);
        for (let k = 0; k < 3; k++) fx.bubble(f.x + rnd(-0.2, 0.2), f.y + rnd(0, 0.3), f.z + rnd(-0.2, 0.2), rnd(0.03, 0.07));
      });
      fx.ring(0, 2, 0, theme().b, 2.4, false, 1.2);
    } else if (t.id === 'starlight') {
      fx.ring(0, 2.2, 0, '#fff3b0', 3.0, false, 1.4);
      for (let i = 0; i < 12; i++) fx.burst(rnd(-IN.X, IN.X), rnd(0.8, IN.Y1), rnd(-IN.Z, IN.Z), '#fff3b0', 6, 0.8, 0.12);
      for (const f of fs) if (f.trick && f.trickT <= 0) { f.target = null; fishSys.startTrick(f, false); }
    } else {                                           // love
      fs.forEach((f) => {
        fx.heart(f.x, f.y + 0.35, f.z);
        if (f.partner) { fx.heart(f.x - 0.3, f.y + 0.5, f.z); fx.heart(f.x + 0.3, f.y + 0.45, f.z); }
      });
      fx.ring(0, 2.2, 0, '#ff7ab8', 2.6, false, 1.2);
    }
    sfx.grow();
    logEvent(`在鱼店买了${t.name}`);
    saveSoon();
  }

  const abilityText = (f) => (stageOf(f) === '成鱼' ? '成鱼：可以当领航鱼，可以和亲近的成鱼产卵' : `${stageOf(f)}：会跟着领航鱼长大，还不能繁殖`);
  function breedText(f) {
    if (stageOf(f) !== '成鱼') return '长大成鱼后才能产卵';
    if (f.affection < BREED.NEED_AFFECTION) return `产卵需要亲密到「亲近」（现在${levelOf(f)}）`;
    if ((f.breedAt || 0) > Date.now()) return `刚产过卵，${Math.max(1, Math.ceil((f.breedAt - Date.now()) / 60000))} 分钟后再产`;
    return '可以产卵：靠近另一条同样亲近的成鱼';
  }

  // ── actions
  function setMode(m) {
    if (state.lure && m !== 'view' && m !== 'play') setLure(false, true);     // 切到别的模式时把光点笔放下
    state.mode = m;
    ui.setMode(m);
    if (m === 'fish' || m === 'decor') refreshCounts();
    if (m === 'fish') ui.setPicks(state.pickFish, state.pickDecor);
  }
  // Fish above FULL_SATIETY ignore food entirely, which looks like a broken feed button.
  let fullNoteAt = 0;
  function noteNotHungry() {
    if (fishSys.anyHungry()) return;
    const now = performance.now();
    if (now - fullNoteAt < 6000) return;
    fullNoteAt = now;
    toast('它们现在不饿，等会儿再喂');
  }
  function randomFeed() {
    if (fx.dropFood(rnd(-IN.X * 0.7, IN.X * 0.7), rnd(-IN.Z * 0.7, IN.Z * 0.7), 5)) { sfx.feed(); noteNotHungry(); }
    else { toast('水里的食物已经够多了'); sfx.error(); }
  }
  function feedNear(f) {
    if (fx.dropFood(f.x, f.z, 4)) { sfx.feed(); noteNotHungry(); }
    else toast('水里的食物已经够多了');
  }
  function doPet(f) {
    const tier = fishSys.pet(f);                       // 0 = refused, 1..4 = 陌生 / 熟悉 / 亲近 / 挚友
    if (!tier) return;
    fx.heart(f.x, f.y + 0.35, f.z);
    fx.burst(f.x, f.y, f.z, '#ff7ab8', 4 + tier * 4, 0.5 + tier * 0.2, 0.1);
    if (tier >= 3) { fx.heart(f.x - 0.28, f.y + 0.5, f.z); fx.heart(f.x + 0.28, f.y + 0.45, f.z); }
    if (tier >= 4) fx.ring(f.x, f.y, f.z, '#ff7ab8', 0.5 + f.len * 0.6, false, 0.8);
    sfx.pet();
    goals.bump('pet');
    guideEvent('pet');
    saveSoon();
  }
  function afterFishAdded(f) {
    fx.ring(f.x, f.y, f.z, f.cols[0], 0.5 + f.len * 0.6);
    fx.burst(f.x, f.y, f.z, f.cols[1], 14, 1.1, 0.12);
    sfx.place();
    select(f);
    refreshCounts();
    discover('sp', f.sp.id);
    if (f.mut) discover('mut', f.mut);
    goals.bump('fish');
    guideEvent('fish');
    saveSoon();
  }
  function placeFishAt(px, py) {
    if (fishRoom() <= 0) { sfx.error(); toast(`鱼缸满了（最多 ${LIMITS.FISH} 条）`); return; }
    const sp = SPECIES.find((s) => s.id === state.pickFish) || SPECIES[0];
    if (sp.rarity > 0) { sfx.error(); toast('稀有鱼种只在鱼店的今日特供里出现'); return; }
    if (!pay(sp.price)) { sfx.error(); toast(`金币不够（${sp.name}要 ${sp.price} 金币）`); return; }
    const p = tankEntry(rayAt(px, py));
    const f = fishSys.add(sp.id, { x: clamp(p.x, -IN.X, IN.X), y: clamp(p.y, IN.Y0 + 0.4, IN.Y1), z: clamp(p.z, -IN.Z, IN.Z), gr: 0 });
    afterFishAdded(f);
  }
  function placeDecorAt(px, py) {
    if (decorSys.items.length >= LIMITS.DECOR) { sfx.error(); toast(`装饰太多了（最多 ${LIMITS.DECOR} 件）`); return; }
    const def = DECOR.find((d) => d.id === state.pickDecor) || DECOR[0];
    if (!pay(def.price)) { sfx.error(); toast(`金币不够（${def.name}要 ${def.price} 金币）`); return; }
    const p = def.surface ? waterHit(rayAt(px, py)) : floorHit(rayAt(px, py));     // 1.7 小黄鸭落点按水面算
    const it = decorSys.add(def.id, { x: p.x, z: p.z });
    decorSys.resolve(it);
    fx.ring(it.x, def.surface ? T.WATER + 0.02 : 0.05, it.z, it.def.palette[it.color], it.r * 1.7, true);
    sfx.decor();
    select(it);
    refreshBuffs();
    refreshCombos();
    discover('decor', def.id);
    goals.bump('decor');
    saveSoon();
  }
  function removeDecor(it) {
    if (!it) return;
    fx.burst(it.x, it.h * 0.5, it.z, it.def.palette[it.color], 16, 1.4, 0.13);
    decorSys.remove(it);
    if (state.sel === it) select(null);
    sfx.remove();
    refreshBuffs();
    refreshCombos();
    saveSoon();
  }
  function sellDecor(it) {
    if (!it) return;
    const back = decorRefund(it);
    removeDecor(it);
    earn(back, `${it.def.name} 卖出了`);
  }
  function sellFish(f) {
    if (!f) return;
    if (f.locked) { sfx.error(); toast(`${f.name} 已锁定，先在信息卡里解锁`); return; }
    const price = sellPrice(f);
    // 卖出前留一份原样的存档条目，鱼店可以按原价把它买回来
    const entry = fishSys.serialize().find((e) => e.id === f.id);
    if (entry) state.buyback = { entry, price, name: f.name };
    if (state.leader === f) state.leader = null;
    if (cam.follow === f) cam.follow = null;
    if (state.showList.includes(f.id)) state.showList = state.showList.filter((id) => id !== f.id);   // 2.0 卖掉后从节目单里移除
    fishSys.remove(f);
    select(null);
    sfx.sell();
    refreshCounts();
    earn(price, `${f.name} 卖出了`);
    logEvent(`卖出了 ${f.name}（+${price} 金币）`);
    goals.bump('sold');
    ui.setShop(shopData());
    saveSoon();
  }

  // ── save / load
  let saveTimer = 0;
  const snapshot = () => ({
    fish: fishSys.serialize(), decor: decorSys.serialize(), eggs: fishSys.serializeEggs(),
    settings: { ...state.settings }, goals: goals.serialize(),
    coins: state.coins, codex: state.codex, offers: state.offers, offerDay: state.offerDay, tank: state.tank,
    codexSets: state.codexSets, guideDone: state.guideDone, buyback: state.buyback,
    treats: state.treats, treatDay: state.treatDay, log: state.log, combos: state.combos,
    hunts: state.hunts, bottles: state.bottles, band: state.band || undefined, visitors: state.visitors, showList: state.showList,
  });
  const save = (keepBackup) => writeSave(snapshot(), { keepBackup: !!keepBackup });
  const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(save, 1200); };
  function applySettings() {
    const st = state.settings;
    if (!THEMES[st.theme]) st.theme = 'neon';
    if (!['auto', 'on', 'off'].includes(st.night)) st.night = 'auto';
    const vol = Number(st.soundVol);
    st.soundVol = Number.isFinite(vol) ? clamp(vol, 0, 1) : 0.7;
    st.sound = st.sound !== false;
    st.ambient = st.ambient !== false;
    const th = theme(), soft = th.soft || 0, nk = U.uNight.value || 0;
    tank.setTheme(th); ui.setTheme(th);
    cyber.uniforms.uAmt.value = 1 - 0.6 * soft;                  // a warm theme gets a gentler lens and a wider glow
    bloom.strength = (0.5 + 0.14 * soft) * (1 + 0.32 * nk); bloom.radius = 0.35 + 0.3 * soft;
    renderer.toneMappingExposure = 1 - 0.18 * nk;
    bloom.enabled = !!st.bloom;
    setSound(!!st.sound); setVolume(st.soundVol); setAmbient(!!st.ambient);
    ui.setSettings(st);
    resize();
  }
  // What happened while the tank was closed, in a form the 回来啦 card can print.
  const fmtDur = (s) => { const m = Math.round(s / 60); return m < 60 ? `${m} 分钟` : m < 1440 ? `${Math.floor(m / 60)} 小时 ${m % 60} 分` : `${Math.floor(m / 1440)} 天 ${Math.floor((m % 1440) / 60)} 小时`; };
  function applyOffline(sec, announce) {
    if (!(sec > 0)) return null;
    const before = fishSys.fishes.map((f) => ({ id: f.id, name: f.name, g: f.growth / f.sp.growMax, st: stageOf(f) }));
    fishSys.offline(Math.min(sec, CARE.OFFLINE_CAP));     // hunger and growth while the tank was closed
    if (state.settings.autoFeed) for (const f of fishSys.fishes) f.satiety = Math.max(f.satiety, 50);
    const grown = [], old = new Set(before.map((b) => b.id));
    let pct = 0, hungry = 0;
    for (const f of fishSys.fishes) {
      const b = before.find((x) => x.id === f.id);
      if (!b) continue;
      const now = f.growth / f.sp.growMax;
      pct += now - b.g;
      if (stageOf(f) !== b.st) grown.push(f.name);
      if (f.satiety < 25) hungry++;
    }
    const sum = {
      secs: sec, capped: sec > CARE.OFFLINE_CAP, fish: fishSys.fishes.length, hungry, grown,
      pct: before.length ? (pct / before.length) * 100 : 0, born: fishSys.fishes.filter((f) => !old.has(f.id)).length,
    };
    if (announce && sec >= LIFE.BACK_MIN && fishSys.fishes.length) { ui.showBack(sum, fmtDur); fishSys.greet(); }
    return sum;
  }
  // the parts of a save that are not fish or decorations; missing fields fall back to a fresh start
  function loadMeta(data) {
    state.coins = Number.isFinite(data.coins) ? Math.max(0, Math.floor(data.coins)) : ECON.START_COINS;
    const cx = data.codex || {};
    state.codex = {
      sp: Object.fromEntries(SPECIES.filter((s) => cx.sp && cx.sp[s.id]).map((s) => [s.id, 1])),
      decor: Object.fromEntries(DECOR.filter((d) => cx.decor && cx.decor[d.id]).map((d) => [d.id, 1])),
      mut: Object.fromEntries(MUTATIONS.filter((m) => cx.mut && cx.mut[m.id]).map((m) => [m.id, 1])),
    };
    state.offers = Array.isArray(data.offers)
      ? data.offers.filter((o) => o && SPECIES.some((s) => s.id === o.sp) && Number.isFinite(o.price))
        .map((o) => ({ id: o.id || uid(), sp: o.sp, mut: MUTATIONS.some((m) => m.id === o.mut) ? o.mut : null, price: Math.max(1, Math.floor(o.price)) }))
      : [];
    state.offerDay = typeof data.offerDay === 'string' ? data.offerDay : '';
    state.tank = Number.isFinite(data.tank) ? Math.max(0, Math.min(TANKS.length - 1, Math.floor(data.tank))) : 0;
    // 旧存档没有这三个字段：图鉴集齐奖励视为还没领（下面按实际收集补发），引导视为已完成
    state.codexSets = {};
    if (data.codexSets && typeof data.codexSets === 'object') for (const s of CODEX_SETS) if (data.codexSets[s.id]) state.codexSets[s.id] = 1;
    state.guideDone = data.guideDone === undefined ? true : !!data.guideDone;
    const bb = data.buyback;
    state.buyback = bb && bb.entry && typeof bb.entry === 'object' && SPECIES.some((s) => s.id === bb.entry.sp) && Number.isFinite(bb.price) && bb.price >= 0
      ? { entry: bb.entry, price: Math.floor(bb.price), name: typeof bb.name === 'string' ? bb.name.slice(0, 12) : '' }
      : null;
    // 1.6：鱼店小零食和鱼缸日报（旧存档没有就按空处理）
    state.treatDay = typeof data.treatDay === 'string' ? data.treatDay.slice(0, 10) : '';
    state.treats = {};
    if (data.treats && typeof data.treats === 'object') for (const t of TREATS) if (data.treats[t.id]) state.treats[t.id] = 1;
    state.log = Array.isArray(data.log)
      ? data.log.filter((e) => e && typeof e.s === 'string' && typeof e.d === 'string').slice(-120)
        .map((e) => ({ d: e.d.slice(0, 10), tm: String(e.tm || '').slice(0, 5), s: e.s.slice(0, 60), fid: typeof e.fid === 'string' ? e.fid : undefined }))
      : [];
    // 1.8：已发现的装饰组合（旧存档没有就按空处理）
    state.combos = Array.isArray(data.combos) ? [...new Set(data.combos.filter((id) => COMBOS.some((c) => c.id === id)))] : [];
    // 2.0：小游戏与玩法存档字段（旧存档没有就按初始值处理）
    state.hunts = Number.isFinite(data.hunts) ? Math.max(0, Math.floor(data.hunts)) : 0;
    state.bottles = Number.isFinite(data.bottles) ? Math.max(0, Math.floor(data.bottles)) : 0;
    state.band = Array.isArray(data.band) && data.band.length === BAND.ROWS.length && data.band.every((r) => Array.isArray(r) && r.length === BAND.STEPS)
      ? data.band.map((r) => r.map((v) => (v ? 1 : 0))) : null;
    state.visitors = {};
    if (data.visitors && typeof data.visitors === 'object') for (const v of VISITORS) if (data.visitors[v.id]) state.visitors[v.id] = 1;
    state.showList = Array.isArray(data.showList) ? data.showList.filter((id) => typeof id === 'string') : [];
  }
  // whatever the tank already holds counts as seen, so an old save does not open with an empty codex
  function backfillCodex() {
    for (const f of fishSys.fishes) { state.codex.sp[f.sp.id] = 1; if (f.mut) state.codex.mut[f.mut] = 1; }
    for (const d of decorSys.items) state.codex.decor[d.t] = 1;
  }
  function syncPanels() {
    if (!ui) return;
    ui.setCoins(state.coins); ui.setCodex(codexData()); ui.setShop(shopData()); ui.setGoals(goals.describe()); ui.setHint(nextHint());
  }
  function applySave(data) {
    fishSys.clear(); decorSys.clear(); select(null);
    resetPlay();
    guideI = -1;
    if (ui) ui.setCoach(null);
    state.leader = null; cam.follow = null;
    loadMeta(data); applyTank(state.tank);            // the tank is built at its size before the fish go in
    fishSys.load(data.fish); decorSys.load(data.decor); fishSys.loadEggs(data.eggs);
    Object.assign(state.settings, data.settings || {});
    goals.load(data.goals);
    backfillCodex(); rollOffers(); checkCodexSets();
    applySettings(); refreshCounts(); refreshBuffs(); refreshCombos(false); syncPanels();
  }
  // a fresh tank: nothing in it but one free fry and enough coins for a first decoration
  function newGame() {
    fishSys.clear(); decorSys.clear(); select(null);
    resetPlay();
    guideI = -1;
    if (ui) ui.setCoach(null);
    state.leader = null; cam.follow = null;
    state.coins = ECON.START_COINS;
    state.codex = { sp: {}, decor: {}, mut: {} };
    state.codexSets = {}; state.guideDone = false; state.buyback = null;
    state.offers = []; state.offerDay = '';
    state.treats = {}; state.treatDay = ''; state.log = []; state.scene = '';
    state.combos = []; setLure(false, true);
    state.hunts = 0; state.bottles = 0; state.band = null; state.visitors = {}; state.showList = [];
    const f = fishSys.add('neon', { x: 0, y: 2.6, z: 0, gr: 0, sat: 80, aff: 0, instant: true });
    state.codex.sp.neon = 1;
    rollOffers();
    applySettings(); refreshCounts(); refreshBuffs(); syncPanels();
    return f;
  }
  // ── the tank itself can be upgraded: a bigger glass box, more swimming room, more fish and
  // more decorations. Every step only grows, so nothing that is already in the tank is lost.
  function tankState() {
    const t = TANKS[state.tank] || TANKS[0], next = TANKS[state.tank + 1] || null;
    return {
      tier: state.tank, name: t.name, tip: t.tip, size: [t.W, t.H, t.D], fish: t.fish, decor: t.decor,
      next: next ? { name: next.name, tip: next.tip, price: next.price, size: [next.W, next.H, next.D], fish: next.fish, decor: next.decor } : null,
    };
  }
  function applyTank(tier) {
    const t = setTankTier(tier);
    state.tank = TANKS.indexOf(t);
    tank.setSize();                                     // the glass box, the water and the light shafts are rebuilt at the new size
    updateTankBox();
    cam.target.set(0, T.H * 0.475, 0);
    fishSys.setTankHeight?.(T.H / 6);                  // a taller tank gives the fish a taller band to swim in
    if (ui) ui.setTank(tankState());
    refreshCounts();
  }
  function upgradeTank() {
    const next = TANKS[state.tank + 1];
    if (!next) { toast('这已经是最大的缸了'); return false; }
    if (!pay(next.price)) { sfx.error(); toast(`金币不够（${next.name}要 ${next.price} 金币）`); return false; }
    applyTank(state.tank + 1);
    save();
    toast(`鱼缸换成了${next.name} · ${next.W} × ${next.H} × ${next.D}`);
    return true;
  }
  // a full demo tank, used by the automated checks
  function seedDefault() {
    [['kelp', -3.7, -1.7, 0], ['kelp', 3.8, -1.3, 1], ['coral', -2.3, 1.2, 0], ['coral', 2.5, -1.8, 1], ['crystal', 0.2, -1.9, 0],
      ['server', 3.5, 1.2, 0], ['slab', -4.0, 0.9, 0], ['vent', -1.0, -0.7, 0], ['arch', 1.2, 0.4, 0]].forEach(([t, x, z, c]) => decorSys.add(t, { x, z, c }));
    [['neon', 12], ['gold', 3], ['koi', 2], ['jelly', 3], ['shark', 1], ['eel', 1], ['ray', 1]].forEach(([sp, n]) => {
      for (let i = 0; i < n; i++) fishSys.add(sp, { instant: true, gr: Math.floor(rnd(0, 12)) });
    });
  }
  // window.prompt is not implemented by Android's WebView (it returns null), so both directions
  // go through an in-page textarea instead.
  // writeSave() adds the version and the timestamp; exported text needs the same envelope, or
  // 导入存档 would reject the very text 导出存档 just produced.
  const saveText = () => JSON.stringify({ ...snapshot(), v: 1, savedAt: Date.now() });
  function copyText(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => toast(okMsg), () => toast('复制失败，请手动全选文本框'));
    } else toast('请手动全选文本框并复制');
  }
  function exportSave() {
    const json = saveText();
    ui.showDlg({
      title: '导出存档', sub: '把下面的文本复制走，换设备时用「导入存档」粘贴回来。', value: json, readonly: true, ok: '复制',
      onOk: () => copyText(json, '存档已复制到剪贴板'),
    });
  }
  function importSave() {
    ui.showDlg({
      title: '导入存档', sub: '粘贴之前导出的存档文本；导入会替换现在的鱼缸（现在的鱼缸会留一份备份，可以从设置里恢复）。', value: '', ok: '导入',
      onOk: (text) => {
        if (!text || !text.trim()) return;
        try {
          const data = JSON.parse(text);
          if (!data || data.v !== 1 || !Array.isArray(data.fish)) throw new Error('bad save');
          backupNow();                                    // the tank you had until now stays recoverable
          applySave(data); save(); toast('存档已导入');
        } catch (e) { sfx.error(); toast('存档格式不正确'); }
      },
    });
  }
  // ── save safety: a save that cannot be read is kept exactly as it was, and the version from
  // before the last import or reset is always one click away
  function restoreBackup() {
    const b = readBackup();
    if (!b) { sfx.error(); toast('没有可以恢复的上一版'); return false; }
    applySave(b.data); save(true);
    toast('已恢复到上一版存档');
    return true;
  }
  function showBroken(raw) {
    const bak = readBackup();
    ui.showDlg({
      title: '存档读取失败',
      sub: '这份存档没能读懂，可能是损坏了。原文已经原样保留，没有被覆盖，可以先复制走。' + (bak ? '「恢复上一版」能找回之前的鱼缸。' : ''),
      value: raw, readonly: true, ok: '复制原文', cancel: bak ? '恢复上一版' : '先这样',
      onOk: () => copyText(raw, '损坏的存档原文已复制到剪贴板'),
      onCancel: () => { if (bak) restoreBackup(); },
    });
  }

  // ── HUD
  ui = createUI({
    mode: (m) => { sfx.click(); setMode(m); },
    pickFish: (id) => { state.pickFish = id; },
    pickDecor: (id) => { state.pickDecor = id; },
    sound: (k) => sfx[k] && sfx[k](),
    feedRandom: randomFeed,
    reset: resetView,
    buy: (id) => buyOffer(id),
    roster: () => rosterRows(),
    tankState: () => tankState(),
    clean: (on) => { if (ui.dlgOpen()) return; state.clean = on; ui.setClean(on); },
    pin: () => host.send({ type: 'topmost', value: !state.pin }),
    rosterPick(id) {
      const f = fishSys.fishes.find((x) => x.id === id);
      if (!f) return;
      select(f);
      cam.follow = f;
    },
    rename(name) {
      const s = state.sel;
      if (s && s.kind === 'fish') { const n = (name || '').trim().slice(0, 8); if (n) s.name = n; saveSoon(); }
    },
    act(a) {
      const s = state.sel;
      if (a === 'closeSet') { ui.showSettings(false); return; }
      if (a === 'hunt') { if (state.hunt) huntStop(); else huntStart(); return; }
      if (a === 'giftIn') { ui.showSettings(false); giftIn(); return; }
      if (a === 'help') { ui.showSettings(false); ui.showHelp(true); return; }
      if (a === 'export') { exportSave(); return; }
      if (a === 'diary') { ui.showSettings(false); ui.showDiary(true); return; }
      if (a === 'import') { importSave(); return; }
      if (a === 'restore') { restoreBackup(); return; }
      if (a === 'upgradeTank') { upgradeTank(); return; }
      if (a === 'broken') { const raw = readBroken(); if (raw) showBroken(raw); else toast('没有损坏的存档'); return; }
      if (a === 'reset') { backupNow(); clearSave(); newGame(); state.guideDone = true; goals.reset(); syncPanels(); save(); toast('鱼缸已重置：裸缸 + 一条小鱼'); return; }
      if (!s) return;
      if (s.kind === 'fish') {
        if (a === 'pet') doPet(s);
        else if (a === 'lock') {
          s.locked = !s.locked;
          if (s.locked) sfx.lock(); else sfx.click();
          toast(s.locked ? `${s.name} 已锁定，不会被误卖` : `${s.name} 已解锁`);
          ui.updateInfo(infoData(s));
          saveSoon();
          return;
        }
        else if (a === 'feedOne') feedNear(s);
        else if (a === 'follow') cam.follow = cam.follow === s ? null : s;
        else if (a === 'lead') {
          if (!fishSys.canLead(s)) { sfx.error(); toast('长大成鱼后才能当领航鱼'); return; }
          state.leader = state.leader === s ? null : s;
          toast(state.leader ? `${s.name} 成了领航鱼，小鱼会跟着它` : '已取消领航');
          saveSoon();
        }
        else if (a === 'sell') { if (s.locked) { sfx.error(); toast(`${s.name} 已锁定，先在信息卡里解锁`); return; } sellFish(s); }
        else if (a === 'release') { fishSys.remove(s); select(null); sfx.remove(); toast(`${s.name} 游走了`); refreshCounts(); saveSoon(); }
        else if (a.startsWith('acc:')) { setAcc(s, a.slice(4) || null); return; }          // 2.0 饰品
        else if (a === 'stage') { toggleStage(s); return; }                               // 2.0 剧场节目单
        else if (a === 'gift') { giftShare(s); return; }                                  // 2.0 送朋友一条鱼
        else if (a === 'deselect') select(null);
      } else {
        if (a === 'deselect') { select(null); return; }
        if (a === 'remove') { removeDecor(s); return; }
        if (a === 'sellDecor') { sellDecor(s); return; }
        if (a === 'band') { ui.openBand(); return; }                                      // 2.0 八音盒 → 水族乐队面板
        if (a === 'rotL') decorSys.rotate(s, -0.3);
        else if (a === 'rotR') decorSys.rotate(s, 0.3);
        else if (a === 'bigger') decorSys.setScale(s, s.scale * 1.15);
        else if (a === 'smaller') decorSys.setScale(s, s.scale / 1.15);
        else if (a === 'recolor') decorSys.recolor(s);
        decorSys.setSelected(s);
        refreshBuffs();
        ui.setInfo(null); ui.setInfo(s);                 // refresh the swatch
        saveSoon();
      }
    },
    setting(k, v) {
      if (k === 'soundVol') {                         // 拖动滑杆时只改音量，不重画设置面板（否则滑杆会被换掉）
        const n = Number(v);
        state.settings.soundVol = Number.isFinite(n) ? clamp(n, 0, 1) : 0.7;
        setVolume(state.settings.soundVol); saveSoon(); return;
      }
      state.settings[k] = v; applySettings(); saveSoon();
    },
    panelOpen(name) { if (name === 'codex') guideEvent('codex'); },
    helpClosed() { if (!state.guideDone && guideI < 0) startGuide(); },
    coach(a) {
      if (a === 'skip') { skipGuide(); return; }
      if (guideI < 0) return;
      const cur = GUIDE_STEPS[guideI];
      if (cur.id === 'fish') setMode('fish');
      else if (cur.id === 'feed') setMode('feed');
      else if (cur.id === 'pet') setMode('play');
      else if (cur.id === 'codex') ui.openCodex();
    },
    photo: () => togglePhoto(),
    lure: () => { setLure(!state.lure); },
    photoExit: () => setPhoto(false),
    photoSnap: () => photoSnap(),
    shotSave: () => saveShot(),
    buyBack: () => buyBack(),
    buyTreat: (id) => buyTreat(id),
    // 2.0 新玩法的界面回调
    huntInfo: () => huntInfo(),
    band: () => bandData(),
    bandAct: (a) => bandAct(a),
    photoFrame: (id) => photoFrameSet(id),
    photoSticker: (id) => photoStickerPick(id),
    photoCaption: (text) => photoCaptionSet(text),
    photoClear: () => photoClearAll(),
    scenes: () => sceneList(),
    diary: () => diaryData(),
    saveState: () => {
      const cx = codexData();
      return {
        backupAt: (readBackup() || {}).at || 0, broken: !!readBroken(), size: saveSize(), version: APP.version,
        fish: fishSys.fishes.length, decor: decorSys.items.length,
        spGot: cx.sp.filter((x) => x.got).length, spTotal: cx.sp.length,
        decorGot: cx.decor.filter((x) => x.got).length, decorTotal: cx.decor.length,
        mutGot: cx.mut.filter((x) => x.got).length, mutTotal: cx.mut.length,
        comboGot: cx.combo.filter((x) => x.got).length, comboTotal: cx.combo.length,
      };
    },
  });

  // ── pointer input
  const pointer = { x: 0, y: 0, lx: 0, ly: 0, down: false, moved: 0, over: false, drop: null, mouse: false, still: 0 };
  const orbit = { active: false };
  const attractor = { active: false, x: 0, y: 0, z: 0 };
  const idle = { active: false, x: 0, y: 0, z: 0 };
  let dragDecor = null, downFish = null, downDecor = null;

  // ── multi-touch: two fingers pinch to zoom, one finger keeps the mouse behaviour
  const touches = new Map();                        // pointerId -> { x, y }
  let pinch = null;                                 // { d } while two fingers are down
  const pinchDist = () => { const [a, b] = [...touches.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };

  function dropAt(px, py, n) {
    const p = tankEntry(rayAt(px, py));
    pointer.drop = { x: px, y: py, t: performance.now() };
    if (fx.dropFood(clamp(p.x, -IN.X + 0.3, IN.X - 0.3), clamp(p.z, -IN.Z + 0.3, IN.Z - 0.3), n)) { sfx.feed(); noteNotHungry(); }
    else if (n > 2) { toast('水里的食物已经够多了'); sfx.error(); }
  }
  function updateCursor(x, y) {
    const f = pickFish(x, y), d = f ? null : pickDecor(x, y);
    let c = 'grab';
    if (state.lure && (state.mode === 'view' || state.mode === 'play')) c = 'crosshair';
    else if (state.mode === 'feed') c = 'crosshair';
    else if (state.mode === 'fish') c = 'copy';
    else if (state.mode === 'decor') c = d ? 'move' : 'copy';
    else if (f || d) c = 'pointer';
    canvas.style.cursor = c;
  }
  // the point in the middle of the tank under the pointer. tankEntry() returns where the ray
  // enters the glass, which for a camera in front is the front pane — inside the band where the
  // fish steer away from the wall, so they could never actually reach it.
  function midUnderPointer() {
    const ray = rayAt(pointer.x, pointer.y);
    const nx = Math.sin(cam.az), nz = Math.cos(cam.az);
    const denom = ray.direction.x * nx + ray.direction.z * nz;
    if (denom < -1e-4) return _v.copy(ray.origin).addScaledVector(ray.direction, Math.max(0, -(ray.origin.x * nx + ray.origin.z * nz) / denom));
    return _v.copy(tankEntry(ray));
  }
  function updateAttractor() {
    if (state.photo || state.mode !== 'play' || !pointer.over || state.lure) { attractor.active = false; return; }
    const p = midUnderPointer();
    attractor.x = clamp(p.x, -IN.X, IN.X); attractor.y = clamp(p.y, IN.Y0 + 0.3, IN.Y1); attractor.z = clamp(p.z, -IN.Z, IN.Z);
    attractor.active = true;
  }
  // 跟手: a mouse pointer that rests over the tank draws the fish that like you over to it
  function updateIdle(dt) {
    pointer.still = pointer.over && pointer.mouse && !pointer.down ? pointer.still + dt : 0;
    const on = !state.photo && !state.lure && pointer.still > LIFE.IDLE_STILL && !ui.dlgOpen() && !ui.helpOpen() && state.mode !== 'fish' && state.mode !== 'decor';
    idle.active = on;
    if (!on) return;
    const p = midUnderPointer();
    idle.x = clamp(p.x, -IN.X, IN.X); idle.y = clamp(p.y, IN.Y0 + 0.3, IN.Y1); idle.z = clamp(p.z, -IN.Z, IN.Z);
  }
  // where a click would put a fish or a decoration right now
  function updatePreview() {
    const on = !state.photo && (state.mode === 'fish' || state.mode === 'decor') && pointer.over && !dragDecor;
    preview.visible = on;
    if (!on) return;
    const ray = rayAt(pointer.x, pointer.y);
    if (state.mode === 'decor') {
      const def = DECOR.find((d) => d.id === state.pickDecor) || DECOR[0], p = def.surface ? waterHit(ray) : floorHit(ray);
      preview.position.set(p.x, def.surface ? T.WATER + 0.04 : 0.04, p.z);
      preview.rotation.set(-Math.PI / 2, 0, 0);
      preview.scale.setScalar(Math.max(0.3, def.r));
      preview.material.color.set(def.palette[0]);
    } else {
      const sp = SPECIES.find((s) => s.id === state.pickFish) || SPECIES[0], p = tankEntry(ray);
      preview.position.set(clamp(p.x, -IN.X, IN.X), clamp(p.y, IN.Y0 + 0.4, IN.Y1), clamp(p.z, -IN.Z, IN.Z));
      preview.quaternion.copy(camera.quaternion);
      preview.scale.setScalar(0.32);
      preview.material.color.set(sp.cols[0]);
    }
    preview.material.opacity = 0.5 + 0.25 * Math.sin(state.time * 5);
  }

  // ── 缸里随缘的小游戏和灵性互动：泡泡簇、缸底闪光点、敲缸
  // 全部按「轻松随缘」来：自己会冒出来，点了就有小奖励，错过了什么也不会少。
  const poke = { active: false, x: 0, y: 0, z: 0, until: 0 };
  const play = {
    bubT: rnd(PLAY.BUBBLE_EVERY[0], PLAY.BUBBLE_EVERY[1]), digT: rnd(PLAY.DIG_EVERY[0], PLAY.DIG_EVERY[1]),
    cluster: { id: 0, total: 0, popped: 0, x: 0, z: 0 },
  };
  function resetPlay() {
    play.cluster.total = 0; play.cluster.id = 0; play.cluster.popped = 0;
    play.bubT = rnd(PLAY.BUBBLE_EVERY[0], PLAY.BUBBLE_EVERY[1]); play.digT = rnd(PLAY.DIG_EVERY[0], PLAY.DIG_EVERY[1]);
    for (const b of fx.pops) b.dead = true;
    for (const g of fx.digs) g.dead = true;
    resetShow(); resetMoods();
    duckLogAt = -999; ballLogAt = -999; toyFxAt = -999; comboQuackAt = -999; lureLogAt = -999;
    comboState.clear();
    huntStop(true); bottleClear(); visitorClear();          // 2.0 切换鱼缸 / 重开时把进行中的小玩法清干净
  }
  // 亮泡泡 / 缸底闪光点只由对应的装饰解锁：气泡柱、全息珊瑚、量子传送门会冒亮泡泡；
  // 沉没宝箱、遗迹石柱、电路石板让缸底闪光。它们都出现在那件装饰旁边。
  // 还没摆上对应装饰时计时器停在 0：一旦摆上，过一会儿就会在它附近出现。
  function updatePlay(dt) {
    play.bubT -= dt; play.digT -= dt;
    const cl = play.cluster;
    if (cl.total) {
      // 这一簇要么已经全被戳破，要么有一颗自己飘走了：结束这一轮（没破完也没有任何惩罚）
      const live = fx.pops.reduce((n, b) => n + (b.cluster === cl.id && !b.dead ? 1 : 0), 0);
      if (live === 0 || live + cl.popped < cl.total) cl.total = 0;
    }
    const bubDec = decorSys.items.filter((d) => d.def.unlock === 'bubble');
    const digDec = decorSys.items.filter((d) => d.def.unlock === 'dig');
    if (play.bubT <= 0) {
      if (!bubDec.length) play.bubT = 0;                        // 还没摆上会冒泡泡的装饰
      else if (fx.pops.some((b) => !b.dead)) play.bubT = 1;     // 上一簇还没飘完，等一会儿再看
      else {
        play.bubT = rnd(PLAY.BUBBLE_EVERY[0], PLAY.BUBBLE_EVERY[1]);
        const d = pick(bubDec), a = rnd(0, TAU), r = d.r + rnd(0.15, 0.6);
        const x = clamp(d.x + Math.cos(a) * r, -IN.X * 0.82, IN.X * 0.82);
        const z = clamp(d.z + Math.sin(a) * r * 0.8, -IN.Z * 0.72, IN.Z * 0.72);
        const n = Math.round(rnd(PLAY.BUBBLE_COUNT[0], PLAY.BUBBLE_COUNT[1]));
        const id = fx.spawnPop(x, z, n, PLAY);
        if (id) play.cluster = { id, total: n, popped: 0, x, z };
      }
    }
    if (play.digT <= 0) {
      if (!digDec.length) play.digT = 0;                        // 还没摆上会让缸底闪光的装饰
      else if (fx.digs.length >= PLAY.DIG_MAX) play.digT = 1;
      else {
        play.digT = rnd(PLAY.DIG_EVERY[0], PLAY.DIG_EVERY[1]);
        const d = pick(digDec), a = rnd(0, TAU), r = d.r + rnd(0.35, 0.85);
        const x = clamp(d.x + Math.cos(a) * r, -IN.X * 0.85, IN.X * 0.85);
        const z = clamp(d.z + Math.sin(a) * r, -IN.Z * 0.78, IN.Z * 0.78);
        fx.spawnDig(x, z, PLAY.DIG_LIFE);
      }
    }
  }
  // ── 1.7 玩具：小黄鸭漂在水面、霓虹皮球在缸底滚；鱼会自己找它们玩，点一下也有反应
  let duckLogAt = -999, ballLogAt = -999, toyFxAt = -999, comboQuackAt = -999;
  // 给皮球一个初速度（会被 clamp，滚起来不会飞出缸）
  function kickBall(d, vx, vz) {
    if (!d || d.def.id !== 'ball') return;
    d.vx = clamp((d.vx || 0) + vx, -4.5, 4.5);
    d.vz = clamp((d.vz || 0) + vz, -4.5, 4.5);
  }
  // 鱼碰到玩具：小黄鸭晃一下被推开一点，霓虹皮球被顶走；第一次玩会多亲近一点
  function toyHit(f, d, aff) {
    if (!d) return;
    const c = d.def.palette[d.color % d.def.palette.length];
    if (d.def.id === 'duck') {
      d.wigT = 1;
      const dx = d.x - f.x, dz = d.z - f.z, dl = Math.hypot(dx, dz) || 1;
      d.pushX = clamp((d.pushX || 0) + (dx / dl) * TOYS.DUCK_PUSH, -0.9, 0.9);
      d.pushZ = clamp((d.pushZ || 0) + (dz / dl) * TOYS.DUCK_PUSH, -0.9, 0.9);
      if (state.time - toyFxAt > 0.45) {
        toyFxAt = state.time;
        tank.ripple(d.x, d.z, 0.6);
        fx.ring(d.x, T.WATER + 0.02, d.z, c, d.r * 2.3, true, 0.6);
        for (let i = 0; i < 2; i++) fx.bubble(d.x + rnd(-0.25, 0.25), T.WATER - rnd(0.1, 0.35), d.z + rnd(-0.25, 0.25), rnd(0.02, 0.045));
      }
      if (aff > 0) {
        fishSys.cheer(d.x, T.WATER - 0.55, d.z, 1.5, aff);       // 围在鸭子下面玩的鱼都算在内
        if (state.time - duckLogAt > TOYS.TOY_LOG_GAP) { duckLogAt = state.time; logEvent('有鱼和小黄鸭玩了起来', f.id); }
      }
    } else if (d.def.id === 'ball') {
      const dx = d.x - f.x, dz = d.z - f.z, dl = Math.hypot(dx, dz) || 1;
      kickBall(d, (dx / dl) * TOYS.BALL_PUSH * rnd(0.85, 1.15), (dz / dl) * TOYS.BALL_PUSH * rnd(0.85, 1.15));
      if (state.time - toyFxAt > 0.3) {
        toyFxAt = state.time;
        fx.ring(d.x, 0.08, d.z, c, d.r * 2.2, true, 0.5);
      }
      if (aff > 0) {
        fishSys.cheer(d.x, 0.6, d.z, 1.3, aff);                  // 追着球顶的鱼都算在内（长身鱼绕的圈更大）
        if (state.time - ballLogAt > TOYS.TOY_LOG_GAP) { ballLogAt = state.time; logEvent('鱼把霓虹皮球顶得滚来滚去', f.id); }
        // 1.8 组合「鸭鸭顶球」：皮球被顶到小黄鸭边上时，小黄鸭跟着嘎嘎叫（COMBOS 里 duckball 的即时小彩蛋）
        if (state.time - comboQuackAt > 4) {
          const duck = decorSys.items.find((o) => o.def.id === 'duck' && Math.hypot(o.x - d.x, o.z - d.z) <= 2.6);
          if (duck) {
            comboQuackAt = state.time;
            duck.wigT = 1;
            tank.ripple(duck.x, duck.z, 0.6);
            fx.ring(duck.x, T.WATER + 0.02, duck.z, '#ffd23f', duck.r * 2.4, true, 0.6);
            sfx.quack();
          }
        }
      }
    }
  }
  // 每帧的玩具小物理：小黄鸭自己慢慢漂、被蹭开后滑一小段；皮球滚、撞缸壁和缸底装饰会弹回
  function updateToys(dt) {
    const t = state.time;
    for (const d of decorSys.items) {
      if (d.def.id === 'duck') {
        if (d.wigT > 0) d.wigT = Math.max(0, d.wigT - dt * 1.5);
        if (!d.tx || t >= (d.driftAt || 0)) {
          const a = rnd(0, TAU), rr = rnd(0.4, TOYS.DUCK_DRIFT_R);
          const mx0 = Math.max(0, T.HX - d.r - 0.2), mz0 = Math.max(0, T.HZ - d.r - 0.2);
          d.tx = clamp(d.x + Math.cos(a) * rr, -mx0, mx0);
          d.tz = clamp(d.z + Math.sin(a) * rr, -mz0, mz0);
          d.driftAt = t + rnd(TOYS.DUCK_DRIFT_EVERY[0], TOYS.DUCK_DRIFT_EVERY[1]);
        }
        const dx = d.tx - d.x, dz = d.tz - d.z, dl = Math.hypot(dx, dz);
        if (dl > 0.04) {
          const sp = Math.min(TOYS.DUCK_DRIFT, dl * 0.9);
          d.x += (dx / dl) * sp * dt; d.z += (dz / dl) * sp * dt;
        }
        if (d.pushX || d.pushZ) {
          d.x += d.pushX * dt; d.z += d.pushZ * dt;
          const k = Math.exp(-TOYS.DUCK_PUSH_DAMP * dt);
          d.pushX *= k; d.pushZ *= k;
          if (Math.abs(d.pushX) + Math.abs(d.pushZ) < 0.02) { d.pushX = 0; d.pushZ = 0; }
        }
        // 两只小黄鸭不叠在一起
        for (const o of decorSys.items) {
          if (o === d || !o.def.surface) continue;
          let ox = d.x - o.x, oz = d.z - o.z; const od = Math.hypot(ox, oz), min = (d.r + o.r) * 1.05;
          if (od < min) { if (od < 1e-3) { ox = 1; oz = 0; } else { ox /= od; oz /= od; } d.x = o.x + ox * min; d.z = o.z + oz * min; }
        }
        const mx = Math.max(0, T.HX - d.r - 0.12), mz = Math.max(0, T.HZ - d.r - 0.12);
        d.x = clamp(d.x, -mx, mx); d.z = clamp(d.z, -mz, mz);
        d.group.position.x = d.x; d.group.position.z = d.z;
      } else if (d.def.id === 'ball') {
        if (dragDecor === d) continue;
        const vx = d.vx || 0, vz = d.vz || 0;
        if (!vx && !vz) continue;
        const mx = Math.max(0, T.HX - d.r - 0.14), mz = Math.max(0, T.HZ - d.r - 0.14);
        let nx = d.x + vx * dt, nz = d.z + vz * dt;
        if (nx < -mx) { nx = -mx; d.vx = -vx * TOYS.BALL_BOUNCE; } else if (nx > mx) { nx = mx; d.vx = -vx * TOYS.BALL_BOUNCE; }
        if (nz < -mz) { nz = -mz; d.vz = -vz * TOYS.BALL_BOUNCE; } else if (nz > mz) { nz = mz; d.vz = -vz * TOYS.BALL_BOUNCE; }
        for (const o of decorSys.items) {
          if (o === d || o.def.surface) continue;
          const min = (d.r + o.r) * 0.92;
          let ox = nx - o.x, oz = nz - o.z; const od = Math.hypot(ox, oz);
          if (od >= min) continue;
          if (od < 1e-3) { ox = 1; oz = 0; } else { ox /= od; oz /= od; }
          nx = o.x + ox * min; nz = o.z + oz * min;
          const vn = (d.vx || 0) * ox + (d.vz || 0) * oz;
          if (vn < 0) { d.vx -= (1 + TOYS.BALL_BOUNCE) * vn * ox; d.vz -= (1 + TOYS.BALL_BOUNCE) * vn * oz; }
        }
        const damp = Math.exp(-TOYS.BALL_DAMP * dt);
        d.vx *= damp; d.vz *= damp;
        if (Math.hypot(d.vx, d.vz) < 0.02) { d.vx = 0; d.vz = 0; }
        const roller = d.group.userData.ball, rr = Math.max(0.12, 0.3 * d.scale);
        if (roller) { roller.rotation.z -= (nx - d.x) / rr; roller.rotation.x += (nz - d.z) / rr; }
        d.x = nx; d.z = nz;
        d.group.position.x = d.x; d.group.position.z = d.z;
      }
    }
  }
  // ── 1.8 装饰组合：两件指定的装饰摆得够近（COMBOS 里的 r）就会触发的小彩蛋。
  // 只影响画面与图鉴收集，不改任何数值；计时全部是确定性的（不用随机数）。
  const comboState = new Map();                       // 组合 id -> { next, at, n }
  const decorOf = (id) => decorSys.items.filter((d) => d.def.id === id);
  // 缸里摆成了这个组合的每一对 [a, b]
  function comboPairs(cb) {
    const as = decorOf(cb.a), bs = decorOf(cb.b), out = [];
    for (const a of as) for (const b of bs) if (a !== b && Math.hypot(a.x - b.x, a.z - b.z) <= cb.r) out.push([a, b]);
    return out;
  }
  const activeCombos = () => COMBOS.map((cb) => ({ cb, pairs: comboPairs(cb) })).filter((x) => x.pairs.length);
  // 重新检查哪些组合生效：第一次生效的把发现记进图鉴 / 存档，不再生效的组合停掉它的计时
  function refreshCombos(announce) {
    const say = announce !== false, now = state.time, fresh = [];
    COMBOS.forEach((cb, i) => {
      if (!comboPairs(cb).length) { comboState.delete(cb.id); return; }
      if (!comboState.has(cb.id)) {
        // 第一次触发的计时按序号错开（确定性的），几个组合不会齐刷刷同时冒出来
        const span = COMBO.EVERY[1] - COMBO.EVERY[0];
        comboState.set(cb.id, { next: now + COMBO.EVERY[0] + ((i * 0.37 + 0.13) % 1) * span, at: -999, n: 0 });
      }
      if (!state.combos.includes(cb.id)) { state.combos.push(cb.id); fresh.push(cb); }
    });
    if (!fresh.length) return;
    if (ui) ui.setCodex(codexData());
    const sets = checkCodexSets();
    if (say) {
      const cb = fresh[fresh.length - 1];
      const extra = sets.length ? ` · 集齐「装饰组合集齐」+${sets.reduce((n, s) => n + s.reward, 0)} 金币` : '';
      toast(`发现装饰组合：${cb.name}${extra}`, sets.length ? 3400 : 2800);
      if (sets.length) sfx.fanfare(); else sfx.grow();
      logEvent(`发现了装饰组合「${cb.name}」`);
    }
    saveSoon();
  }
  // 组合彩蛋的画面：按 fx 类型在小两口中间 / 各自的装饰上放一小段光效（偏移全部用正弦，不消耗随机数）
  function comboBurst(cb, a, b) {
    const mx = (a.x + b.x) * 0.5, mz = (a.z + b.z) * 0.5, c = cb.color, t = state.time;
    if (cb.fx === 'quack') {
      const duck = a.def.id === 'duck' ? a : b;
      duck.wigT = 1;
      tank.ripple(duck.x, duck.z, 0.55);
      fx.ring(duck.x, T.WATER + 0.02, duck.z, c, duck.r * 2.6, true, 0.7);
      sfx.quack();
    } else if (cb.fx === 'bubble') {
      fx.ring(mx, 0.08, mz, c, 1.9, true, 0.9);
      for (let i = 0; i < 6; i++) {
        const k = i / 6;
        fx.bubble(mx + Math.sin(t * 0.9 + k * TAU) * 0.7, 0.25 + k * 0.35, mz + Math.cos(t * 0.7 + k * TAU) * 0.55, 0.03 + 0.02 * ((i * 0.37) % 1));
      }
    } else if (cb.fx === 'gold') {
      const tr = a.def.id === 'treasure' ? a : b;
      fx.ring(mx, 0.07, mz, c, 2.1, true, 0.9);
      fx.burst(tr.x, 0.45, tr.z, c, 12, 0.9, 0.1);
      sfx.coin();
    } else if (cb.fx === 'beam') {
      const u = a.def.id === 'ufo' ? a : b, p = u === a ? b : a;
      for (let i = 0; i < 5; i++) {
        const k = (i + 0.5) / 5;
        fx.ring(lerp(u.x, p.x, k), lerp(0.12, p.h * 0.55, k), lerp(u.z, p.z, k), c, 0.55 + 0.25 * Math.sin(t * 3 + i), false, 0.55);
      }
      fx.burst(p.x, p.h * 0.5, p.z, c, 10, 0.8, 0.1);
      sfx.grow();
    } else if (cb.fx === 'pearl') {
      fx.burst(mx, 0.5, mz, c, 12, 0.9, 0.11);
      fx.ring(mx, 0.45, mz, '#fff3b0', 1.6, false, 0.8);
      for (let i = 0; i < 3; i++) fx.bubble(mx + Math.sin(t + i * 2.1) * 0.35, 0.35, mz + Math.cos(t + i * 2.1) * 0.3, 0.03 + i * 0.008);
      sfx.pop();
    } else if (cb.fx === 'blink') {
      const sv = a.def.id === 'server' ? a : b, lb = sv === a ? b : a;
      fx.ring(sv.x, sv.h * 0.6, sv.z, c, sv.r * 2.6, false, 0.6);
      fx.ring(lb.x, lb.h * 0.5, lb.z, c, lb.r * 2.2, false, 0.6);
      fx.burst(mx, 0.6, mz, c, 10, 0.8, 0.09);
      sfx.click();
    } else if (cb.fx === 'rune') {
      const s = a.def.id === 'crystal' ? a : b;
      fx.ring(s.x, 0.08, s.z, c, s.r * 3.2, true, 0.9);
      fx.ring(mx, 0.45, mz, c, 1.5, false, 0.8);
      fx.burst(s.x, s.h * 0.55, s.z, c, 12, 0.9, 0.1);
      sfx.grow();
    } else {                                           // stage：霓虹拱门 + 八音盒
      const arch = a.def.id === 'arch' ? a : b, mus = arch === a ? b : a;
      fx.ring(arch.x, arch.h * 0.55, arch.z, c, arch.r * 2.5, false, 0.8);
      fx.ring(mus.x, mus.h * 0.5, mus.z, '#ffd23f', mus.r * 2.4, true, 0.8);
      fx.burst(arch.x, arch.h * 0.55, arch.z, c, 10, 0.8, 0.1);
      sfx.click();
    }
  }
  // 每帧看一遍生效中的组合：到点了就在原地放一次小彩蛋（间隔在 EVERY 之间按次数循环，确定性）
  function updateCombos() {
    if (!comboState.size) return;
    const now = state.time, span = COMBO.EVERY[1] - COMBO.EVERY[0];
    for (const cb of COMBOS) {
      const st = comboState.get(cb.id);
      if (!st || now < st.next) continue;
      const pairs = comboPairs(cb);
      if (!pairs.length) { comboState.delete(cb.id); continue; }
      st.n = (st.n + 1) % 3;
      st.next = now + COMBO.EVERY[0] + (st.n / 3) * span;
      st.at = now;
      comboBurst(cb, pairs[0][0], pairs[0][1]);
    }
  }

  // ── 1.8 逗鱼光点笔：观赏 / 逗鱼里拿起笔，在缸里按住拖动一粒亮光点，鱼会追着它打转（只增不减）
  let lureLogAt = -999, lureSfxAt = -999;
  const lure = { active: false, hold: false, x: 0, y: 2.2, z: 0, tx: 0, ty: 2.2, tz: 0, until: 0, trailAt: 0 };
  const lureMesh = new THREE.Group();
  {
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff6b0').multiplyScalar(2.2) }));
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffe25a, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false }));
    lureMesh.add(core, halo);
  }
  lureMesh.visible = false;
  scene.add(lureMesh);
  let lureDrag = false;
  // 屏幕上的点投到缸里（和敲缸 / 跟手同一套算法：相机正前方那层水中间），再夹回鱼缸范围内
  function lurePointAt(px, py) {
    const ray = rayAt(px, py);
    const nx = Math.sin(cam.az), nz = Math.cos(cam.az);
    const denom = ray.direction.x * nx + ray.direction.z * nz;
    if (denom < -1e-4) _v.copy(ray.origin).addScaledVector(ray.direction, Math.max(0, -(ray.origin.x * nx + ray.origin.z * nz) / denom));
    else _v.copy(tankEntry(ray));
    lure.tx = clamp(_v.x, -IN.X, IN.X); lure.ty = clamp(_v.y, IN.Y0 + 0.35, IN.Y1); lure.tz = clamp(_v.z, -IN.Z, IN.Z);
  }
  // 光点笔落下 / 拖动：光点亮起来；松手后再多亮 LINGER 秒，让附近的鱼追过来
  function lureStart(px, py) {
    lurePointAt(px, py);
    if (!lure.active) { lure.x = lure.tx; lure.y = lure.ty; lure.z = lure.tz; }
    lure.active = true; lure.hold = true; lure.until = state.time + LURE.LINGER;
  }
  function lureRelease() {
    lure.hold = false;
    if (lure.active) lure.until = state.time + LURE.LINGER;
  }
  // 拿起 / 放下光点笔：只在观赏和逗鱼里有用，别的时候拿着反而挡手
  function setLure(on, silent) {
    on = !!on;
    if (on && state.mode !== 'view' && state.mode !== 'play') setMode('view');
    const changed = state.lure !== on;
    state.lure = on;
    if (ui && ui.setLure) ui.setLure(on);
    if (!on) {
      lure.hold = false; lure.active = false; lure.until = 0; lureDrag = false;
      lureMesh.visible = false;
    }
    if (changed && !silent) {
      sfx.click();
      toast(on ? (IS_TOUCH ? '光点笔拿好了：在缸里按住拖动，鱼会追着光点游' : '光点笔拿好了：在缸里按住拖动，再按 L 放下') : '光点笔收起来了', 2400);
    }
  }
  // 鱼追到光点「扑」了一下：一点光屑和一圈小光环；第一次追到（还有亲密可加）时附近的鱼一起开心
  function lureHit(f, l, aff) {
    fx.ring(l.x, l.y, l.z, '#ffe25a', 0.42, false, 0.45);
    fx.burst(l.x, l.y, l.z, '#fff1a8', 6, 0.5, 0.08);
    if (state.time - lureSfxAt > 0.18) { lureSfxAt = state.time; sfx.pop(); }
    if (aff > 0) {
      fishSys.cheer(l.x, l.y, l.z, 1.3, aff);
      if (state.time - lureLogAt > LURE.LOG_GAP) { lureLogAt = state.time; logEvent('有鱼追着光点玩了起来', f.id); }
    }
  }
  // 光点的每帧动画：按住时一直亮着，光点跟着指尖慢慢飘过去，一呼一吸地闪，拖动时拖出细碎光屑
  function updateLure(dt) {
    if (!lure.active) { lureMesh.visible = false; return; }
    if (lure.hold) lure.until = state.time + LURE.LINGER;
    if (state.time >= lure.until) { lure.active = false; lure.hold = false; lureMesh.visible = false; return; }
    const k = 1 - Math.exp(-dt * 14);
    lure.x += (lure.tx - lure.x) * k; lure.y += (lure.ty - lure.y) * k; lure.z += (lure.tz - lure.z) * k;
    lureMesh.visible = true;
    lureMesh.position.set(lure.x, lure.y, lure.z);
    lureMesh.scale.setScalar(0.85 + 0.3 * Math.sin(state.time * 6.2));
    if (lure.hold && state.time - lure.trailAt > 0.12) {
      lure.trailAt = state.time;
      fx.burst(lure.x, lure.y, lure.z, '#ffe25a', 2, 0.35, 0.05);
    }
  }

  // 点空白水面「敲缸」：一圈涟漪加几个小气泡，亲近的鱼会游过来看看是谁在敲
  function pokeAt(px, py) {
    const ray = rayAt(px, py);
    const nx = Math.sin(cam.az), nz = Math.cos(cam.az);
    const denom = ray.direction.x * nx + ray.direction.z * nz;
    if (denom >= -1e-4) return false;
    const t = Math.max(0, -(ray.origin.x * nx + ray.origin.z * nz) / denom);
    _v.copy(ray.origin).addScaledVector(ray.direction, t);
    poke.x = clamp(_v.x, -IN.X, IN.X); poke.y = clamp(_v.y, IN.Y0 + 0.35, IN.Y1); poke.z = clamp(_v.z, -IN.Z, IN.Z);
    poke.until = state.time + LIFE.POKE_SECS;
    fx.ring(poke.x, poke.y, poke.z, '#9fe8ff', 0.6, false, 0.55);
    for (let i = 0; i < 3; i++) fx.bubble(poke.x + rnd(-0.15, 0.15), poke.y, poke.z + rnd(-0.15, 0.15), rnd(0.03, 0.06));
    sfx.click();
    return true;
  }
  // 戳泡泡 / 挖闪光点：按屏幕上点中的位置判定，鼠标和手指一样
  function collectAt(px, py) {
    // 2.0 漂流瓶：最优先判定，点中就把瓶子里的东西收下（不点它也会自己漂走，什么都不会少）
    if (bottle.on) {
      const [sx, sy] = toScreen(bottle.x, T.WATER + 0.16, bottle.z), rad = Math.max(30, 0.6 * pxPerUnit(bottle.x, T.WATER, bottle.z));
      if (Math.hypot(sx - px, sy - py) < rad) { openBottle(); return true; }
    }
    let hit = null, kind = '', bd = 1e9;
    for (const b of fx.pops) {
      if (b.dead) continue;
      const [sx, sy] = toScreen(b.x, b.y, b.z), rad = Math.max(22, b.r * 1.5 * pxPerUnit(b.x, b.y, b.z));
      const d = Math.hypot(sx - px, sy - py);
      if (d < rad && d < bd) { bd = d; hit = b; kind = 'pop'; }
    }
    for (const g of fx.digs) {
      if (g.dead) continue;
      const [sx, sy] = toScreen(g.x, 0.45, g.z), rad = Math.max(26, 0.55 * pxPerUnit(g.x, 0.3, g.z));
      const d = Math.hypot(sx - px, sy - py);
      if (d < rad && d < bd) { bd = d; hit = g; kind = 'dig'; }
    }
    if (!hit) return false;
    if (kind === 'pop') {
      hit.dead = true;
      fx.burst(hit.x, hit.y, hit.z, '#ffd1f0', 9, 0.9, 0.1);
      fx.ring(hit.x, hit.y, hit.z, '#ff9ad6', hit.r * 3.6, false, 0.4);
      sfx.pop();
      earn(PLAY.BUBBLE_COIN);
      fishSys.cheer(hit.x, hit.y, hit.z, PLAY.BUBBLE_CHEER_R, 0);
      const cl = play.cluster;
      if (cl.total && hit.cluster === cl.id) {
        cl.popped++;
        if (cl.popped >= cl.total) {
          cl.total = 0;
          earn(PLAY.BUBBLE_BONUS, '泡泡全戳破了');
          fishSys.cheer(cl.x, 2.2, cl.z, PLAY.BUBBLE_CHEER_R + 1, PLAY.BUBBLE_ALL_AFF);
          sfx.grow();
        }
      }
    } else {
      hit.dead = true;
      const n = Math.round(rnd(PLAY.DIG_COIN[0], PLAY.DIG_COIN[1]));
      fx.burst(hit.x, 0.4, hit.z, '#ffe14a', 18, 1.3, 0.12);
      fx.ring(hit.x, 0.07, hit.z, '#ffe14a', 1.3, true);
      fishSys.cheer(hit.x, 0.6, hit.z, PLAY.DIG_CHEER_R, PLAY.DIG_AFF);
      earn(n, '缸底挖到一小袋金币');
      sfx.dig();
    }
    saveSoon();
    return true;
  }

  // ── 1.6 鱼语：鱼偶尔冒出一句心里话（只显示在头顶，不改任何数值）
  // 整缸共用一个很长的间隔计时（隔几分钟才可能有一句）；最近说过的话会记住，下一句尽量换新的。
  let moodNext = rnd(MOOD.FIRST[0], MOOD.FIRST[1]);
  const moodSaid = [];
  const moods = [];                                      // { f, text, t }
  function resetMoods() { moodNext = rnd(MOOD.FIRST[0], MOOD.FIRST[1]); moodSaid.length = 0; moods.length = 0; if (ui) ui.setMoods([]); }
  const trickNameOf = (id) => (TRICKS.find((x) => x.id === id) || {}).name || '';
  function pickMoodLine(pool) {
    const fresh = pool.filter((s) => !moodSaid.includes(s));
    const text = pick(fresh.length ? fresh : pool);
    moodSaid.push(text);
    if (moodSaid.length > MOOD.RECENT) moodSaid.shift();
    return text;
  }
  function moodLine(f) {
    if (f.satiety < 25) return pickMoodLine(['好饿呀…想吃东西', '肚子咕咕叫了', '有没有吃的呀…', '什么时候开饭呀']);
    if (f.trickT > 0) return pickMoodLine(['看我的！', '要表演啦！', '转呀转呀～']);
    if (f.napT > 0) return pickMoodLine(['Zzz…', '呼…呼…', '就眯一小会儿…']);
    const opts = [];
    if (f.satiety > 92) opts.push('吃得好饱～', '吃得饱饱的～');
    if (f.trick) opts.push(`我会${trickNameOf(f.trick)}啦`);
    if (f.partner) opts.push(Math.hypot(f.partner.x - f.x, f.partner.z - f.z) < 1.6 ? `最喜欢${f.partner.name}` : `${f.partner.name}在哪儿呢`);
    if (f.mut) opts.push('我和别的小鱼不太一样');
    if (f.trait.id === 'shy') opts.push('我有点怕生…');
    else if (f.trait.id === 'glutton') opts.push('还有吃的吗？');
    else if (f.trait.id === 'lazy') opts.push('想再睡一会儿…');
    else if (f.trait.id === 'clingy') opts.push('你来啦，真好');
    else if (f.trait.id === 'lively') opts.push('来追我呀！');
    else if (f.trait.id === 'curious') opts.push('咦，那边好像有好玩的', '我想过去看看');
    else if (f.trait.id === 'playful') opts.push('嘿嘿，抓不到我', '再玩一会儿嘛');
    if (stageOf(f) !== '成鱼') opts.push('我要快快长大');
    const toy = f.act && f.act.type === 'decor' ? f.act.d : null;          // 1.7 正在和小黄鸭 / 皮球 / 八音盒玩的时候
    if (f.act && f.act.type === 'lure') opts.push('光点别跑！', '追到光点啦！');           // 1.8 追着逗鱼光点
    if (toy && toy.def.id === 'duck') opts.push('小黄鸭在等我呢', '嘎嘎，一起玩呀');
    else if (toy && toy.def.id === 'ball') opts.push('皮球滚过来啦', '看我把球顶过去');
    else if (toy && toy.def.id === 'music') opts.push('八音盒响啦，一起摇呀摇', '跟着旋律转圈圈');
    if (f.fav) {                                                           // 1.8 心头好
      const fd = DECOR.find((x) => x.id === f.fav);
      if (fd && decorSys.items.some((d) => d.t === f.fav)) opts.push(`最喜欢${fd.name}了`, `等会儿去找${fd.name}玩`);
    }
    opts.push('今天的灯好漂亮', '谢谢你来看我', '水里暖暖的', '慢慢游呀游', '有点想吐泡泡', '玻璃外面好安静', '游来游去真舒服', '这里的水真清');
    return pickMoodLine(opts);
  }
  function moodNow(f) {
    if (!f || state.photo || !fishSys.fishes.includes(f)) return '';
    const text = moodLine(f), cur = moods.find((m) => m.f === f);
    if (cur) { cur.text = text; cur.t = MOOD.SECS; return text; }
    if (moods.length >= MOOD.MAX) moods.shift();
    moods.push({ f, text, t: MOOD.SECS });
    return text;
  }
  let hadMoods = false;
  function updateMoods(dt) {
    for (let i = moods.length - 1; i >= 0; i--) { const m = moods[i]; m.t -= dt; if (m.t <= 0 || !fishSys.fishes.includes(m.f)) moods.splice(i, 1); }
    moodNext -= dt;
    if (moodNext <= 0) {                               // 整缸共用的间隔：隔 GAP 秒才可能有一条鱼开口
      moodNext = rnd(MOOD.GAP[0], MOOD.GAP[1]);
      const free = fishSys.fishes.filter((f) => !moods.some((m) => m.f === f));
      if (free.length) moodNow(pick(free));
    }
    const out = [];
    if (!state.photo) for (const m of moods) {
      const f = m.f, [sx, sy] = toScreen(f.x, f.y + f.len * 0.45 + 0.28, f.z);
      if (sx < -60 || sx > window.innerWidth + 60 || sy < 16 || sy > window.innerHeight - 12) continue;
      out.push({ id: f.id, text: m.text, x: sx, y: sy, a: clamp(m.t / 0.7, 0, 1), c: f.cols[1] || f.cols[0] });
    }
    // 2.0 访客的夸夸话：挂在访客头顶
    if (!state.photo && visitor.on && visitor.say > 0 && visitor.sayText) {
      const [sx, sy] = toScreen(visitor.x, visitorSp.position.y + 0.62, visitor.z);
      if (sx >= -60 && sx <= window.innerWidth + 60 && sy >= 16 && sy <= window.innerHeight - 12) {
        out.push({ id: 'visitor', text: visitor.sayText, x: sx, y: sy, a: clamp(visitor.say / 0.7, 0, 1), c: '#ffe9a8' });
      }
    }
    if (out.length || hadMoods) { ui.setMoods(out); hadMoods = out.length > 0; }
  }

  // ── 1.6 鱼缸剧场：点霓虹拱门 / 量子传送门，学会小把戏的鱼轮流上台表演一小段
  const show = { until: 0, cd: 0, callT: 0, bubT: 0, x: 0, z: 0, calls: 0, it: null, last: null };
  const isStage = (it) => !!it && SHOW.ARCH.includes(it.def.id);
  function resetShow() { show.until = 0; show.cd = 0; show.callT = 0; show.bubT = 0; show.calls = 0; show.it = null; show.last = null; }
  function startShow(it) {
    if (state.photo) return false;
    if (show.until > 0) return false;
    if (show.cd > 0) { toast(`鱼儿们刚演完，歇 ${Math.ceil(show.cd)} 秒再开演`, 1800); return false; }
    const cast = fishSys.fishes.filter((f) => f.trick);
    if (!cast.length) { toast('还没有鱼学会小把戏：成鱼混到「亲近」后就会学', 2600); return false; }
    show.x = it ? it.x : 0; show.z = it ? it.z : 0; show.it = it || null;
    show.until = SHOW.SECS; show.cd = SHOW.COOLDOWN + SHOW.SECS; show.callT = 0.15; show.bubT = 1.2; show.calls = 0;
    sfx.fanfare();
    toast(`鱼缸剧场开演啦！${cast.length} 条鱼准备了小把戏`, 2400);
    logEvent('鱼缸剧场开演了');
    return true;
  }
  function updateShow(dt) {
    if (show.cd > 0) show.cd = Math.max(0, show.cd - dt);
    if (show.until <= 0) return;
    show.until -= dt;
    show.callT -= dt; show.bubT -= dt;
    if (show.callT <= 0) {
      show.callT = SHOW.EVERY;
      const cast = fishSys.fishes.filter((f) => f.trick && f.trickT <= 0 && !f.act && !(f.napT > 0) && !(f.cuddleT > 0) && !(f.greetT > 0));
      if (cast.length) {
        // 2.0 节目单：在榜上的鱼按顺序轮流上台，没上榜的照旧随机补位；同一条鱼尽量不连着演
        let f = null;
        if (state.showList.length) {
          const ordered = state.showList.map((id) => cast.find((x) => x.id === id)).filter(Boolean);
          if (ordered.length > 1) { const li = show.last ? ordered.findIndex((x) => x.id === show.last) : -1; f = ordered[(li + 1) % ordered.length]; }
          else if (ordered.length === 1) f = ordered[0];
        }
        if (!f) { const rest = cast.filter((x) => !state.showList.includes(x.id)); f = pick(rest.length ? rest : cast); }
        if (cast.length > 1 && f === show.last) f = cast.find((x) => x !== show.last) || f;
        show.last = f.id;
        f.target = null;
        if (fishSys.startTrick(f, false)) { show.calls++; fx.burst(f.x, f.y + 0.2, f.z, '#ffe86a', 8, 0.8, 0.1); }
      }
    }
    if (show.bubT <= 0) {
      show.bubT = rnd(SHOW.BUBBLE_EVERY[0], SHOW.BUBBLE_EVERY[1]);
      fx.spawnPop(clamp(show.x + rnd(-1.4, 1.4), -IN.X * 0.8, IN.X * 0.8), clamp(show.z + rnd(-0.9, 0.9), -IN.Z * 0.72, IN.Z * 0.72), SHOW.BUBBLE_COUNT, PLAY);
    }
    if (show.until <= 0) toast('演出结束，鱼儿们谢幕啦 · 还给你留了几颗亮泡泡', 2600);
  }

  // ── 1.6 装饰机关：观赏 / 逗鱼里点一下装饰的小反应；拱门和传送门是舞台
  const GADGET_LOG = ['[日志] 系统运行正常', '[日志] 检测到鱼群很活跃', '[日志] 今日心情：闪闪发光', '[日志] 已备份：所有鱼都很快乐', '[日志] 水温适宜，灯光刚好'];
  function gadget(it) {
    if (!it || state.photo) return false;
    if (isStage(it)) return startShow(it);
    if (it.gadAt && state.time - it.gadAt < GADGET.COOLDOWN) return false;
    it.gadAt = state.time;
    const id = it.def.id, c = it.def.palette[it.color % it.def.palette.length], r = it.r, h = it.h;
    if (id === 'shell') {
      fx.burst(it.x, h * 0.6, it.z, c, 10, 0.8, 0.1); fx.ring(it.x, h * 0.6, it.z, '#fff3b0', r * 2.2, false, 0.6);
      earn(GADGET.SHELL_COINS, `${it.def.name}吐出一颗光珠`); sfx.coin();
    } else if (id === 'crystal') {
      fx.ring(it.x, h * 0.5, it.z, c, r * 3, false, 0.7); fx.burst(it.x, h * 0.6, it.z, c, 16, 1.1, 0.12);
      fishSys.cheer(it.x, h * 0.5, it.z, GADGET.CHEER_R, GADGET.CHEER_AFF); sfx.grow();
    } else if (id === 'vent') {
      fx.ring(it.x, 0.08, it.z, c, r * 3, true, 0.7);
      for (let i = 0; i < 14; i++) fx.bubble(it.x + rnd(-0.25, 0.25), rnd(0.2, 0.5), it.z + rnd(-0.25, 0.25), rnd(0.03, 0.08));
      sfx.pop();
    } else if (id === 'ufo') {
      fx.ring(it.x, 0.08, it.z, c, r * 3.2, true, 0.9); fx.burst(it.x, h * 0.5, it.z, c, 14, 1.2, 0.11);
      for (let i = 0; i < 6; i++) fx.bubble(it.x + rnd(-0.6, 0.6), 0.3, it.z + rnd(-0.6, 0.6), rnd(0.03, 0.06));
      sfx.grow();
    } else if (id === 'server') {
      fx.ring(it.x, h * 0.6, it.z, c, r * 2.6, false, 0.6);
      toast(GADGET_LOG[Math.floor(Math.random() * GADGET_LOG.length)], 2400); sfx.click();
    } else if (id === 'treasure') {
      fx.burst(it.x, h * 0.7, it.z, '#ffe14a', 16, 1.1, 0.12); fx.ring(it.x, 0.07, it.z, '#ffe14a', r * 2.8, true, 0.8);
      earn(GADGET.TREASURE_COINS, `${it.def.name}里又滚出 ${GADGET.TREASURE_COINS} 枚金币`); sfx.coin();
    } else if (id === 'coral') {
      fx.ring(it.x, h * 0.5, it.z, c, r * 2.8, false, 0.8); fx.burst(it.x, h * 0.55, it.z, c, 12, 0.9, 0.1);
      for (let i = 0; i < 4; i++) fx.bubble(it.x + rnd(-r, r), h * 0.4, it.z + rnd(-r, r), rnd(0.03, 0.06));
      sfx.pop();
    } else if (id === 'duck') {                        // 1.7 小黄鸭：嘎嘎叫两声，水面荡开涟漪，附近的鱼凑过来
      it.wigT = 1;
      tank.ripple(it.x, it.z, 0.7);
      fx.ring(it.x, T.WATER + 0.02, it.z, c, r * 2.6, true, 0.7);
      for (let i = 0; i < 5; i++) fx.bubble(it.x + rnd(-0.3, 0.3), T.WATER - rnd(0.08, 0.35), it.z + rnd(-0.3, 0.3), rnd(0.025, 0.05));
      const n = fishSys.cheer(it.x, T.WATER - 0.55, it.z, GADGET.CHEER_R, GADGET.CHEER_AFF);
      sfx.quack();
      toast(n ? `小黄鸭：嘎嘎！${n} 条鱼凑了过来` : '小黄鸭：嘎嘎！', 1800);
    } else if (id === 'ball') {                        // 1.7 霓虹皮球：被弹开，滚一段再弹回来
      const a = rnd(0, TAU), v = TOYS.BALL_PUSH * 1.2;
      kickBall(it, Math.cos(a) * v, Math.sin(a) * v);
      fx.ring(it.x, 0.06, it.z, c, r * 2.4, true, 0.6);
      fx.burst(it.x, 0.35, it.z, c, 8, 0.7, 0.1);
      fishSys.cheer(it.x, 0.5, it.z, GADGET.CHEER_R, GADGET.CHEER_AFF);
      sfx.boing();
      toast('皮球弹开啦！', 1600);
    } else if (id === 'music') {                      // 1.8 八音盒：奏一小段旋律，附近的鱼凑过来跟着摇摆
      it.playUntil = state.time + MUSIC.SECS;
      fx.ring(it.x, 0.08, it.z, c, r * 2.6, true, 0.8);
      fx.burst(it.x, h * 0.6, it.z, c, 12, 0.9, 0.1);
      const n = fishSys.cheer(it.x, 0.8, it.z, GADGET.CHEER_R, GADGET.CHEER_AFF);
      sfx.musicBox();
      toast(n ? `八音盒：叮叮咚咚～${n} 条鱼跟着摇摆` : '八音盒：叮叮咚咚～', 2200);
    } else {                                           // kelp / slab / ruin：一圈光环和几点光屑
      fx.ring(it.x, 0.07, it.z, c, r * 2.6, true, 0.8); fx.burst(it.x, h * 0.45, it.z, c, 10, 0.8, 0.1);
      sfx.click();
    }
    return true;
  }

  // ═══════════════════════════ 2.0 新玩法 ═══════════════════════════

  // ── 鱼的饰品：纯外观，随时能戴能摘；同一时间只能戴一件
  function setAcc(f, id) {
    if (!f || f.kind !== 'fish') return;
    const acc = ACCESSORIES.some((a) => a.id === id) ? id : null;
    if ((f.acc || null) === acc) return;
    fishSys.setAccessory(f, acc);
    const ad = acc ? ACCESSORIES.find((a) => a.id === acc) : null;
    sfx.click();
    toast(ad ? `${f.name} 戴上了${ad.name}` : `${f.name} 把饰品摘下来了`, 1800);
    ui.updateInfo(infoData(f));
    saveSoon();
  }

  // ── 寻宝：在缸里找出指定的小鱼；点错了只是没反应，不扣任何东西
  function huntText(t) {
    if (!t) return '';
    const sp = SPECIES.find((s) => s.id === t.sp);
    if (!sp) return '';
    const acc = t.acc ? (ACCESSORIES.find((a) => a.id === t.acc) || {}).name : '';
    return `找出${t.mut ? mutName(t.mut) + '的' : ''}${sp.name}${acc ? `（戴着${acc}）` : ''}`;
  }
  function huntInfo() { return state.hunt ? { text: huntText(state.hunt), hunts: state.hunts } : null; }
  function huntStart() {
    const fs = fishSys.fishes;
    if (!fs.length) { sfx.error(); toast('缸里还没有鱼，先放一条吧', 2000); return false; }
    const f = pick(fs);
    state.hunt = { sp: f.sp.id, mut: f.mut || null, acc: f.acc || null };
    const text = huntText(state.hunt);
    if (ui) { ui.setHunt({ text }); ui.setGoals(goals.describe()); }
    sfx.click();
    toast(`寻宝开始：${text}，点中它就算找到`, 2600);
    return true;
  }
  function huntStop(silent) {
    if (!state.hunt) return false;
    state.hunt = null;
    if (ui) { ui.setHunt(null); ui.setGoals(goals.describe()); }
    if (!silent) toast('寻宝先不找了，想找的时候再开', 1800);
    return true;
  }
  const huntMatch = (f) => { const t = state.hunt; return !!(t && f && f.sp.id === t.sp && (f.mut || null) === t.mut && (f.acc || null) === t.acc); };
  function huntClick(f) {
    const t = state.hunt;
    if (!t || !f) return false;
    if (!huntMatch(f)) { sfx.error(); toast('不是这一条，再找找看～', 1500); return false; }     // 点错不扣任何东西
    state.hunts = (state.hunts || 0) + 1;
    state.hunt = null;
    fx.ring(f.x, f.y, f.z, '#ffe14a', 0.6 + f.len * 0.7, false, 0.8);
    fx.burst(f.x, f.y, f.z, '#ffe14a', 16, 1.0, 0.12);
    fishSys.cheer(f.x, f.y, f.z, 1.6, HUNT.AFF);
    if (f.trick && f.trickT <= 0 && !f.act) fishSys.startTrick(f, false);
    earn(HUNT.REWARD, `找到啦：${f.name}`);
    sfx.hunt();
    logEvent(`寻宝找到了 ${f.name}`, f.id);
    if (ui) { ui.setHunt(null); ui.setGoals(goals.describe()); }
    saveSoon();
    return true;
  }

  // ── 水族乐队：4 行 × 8 拍的格子，编好后点「合奏」响两遍；只影响声音与画面
  function bandGrid() {
    if (!state.band) state.band = BAND.DEFAULT.map((r) => r.slice());
    return state.band;
  }
  function bandData() { return { rows: BAND.ROWS.map((r) => ({ id: r.id, name: r.name, glyph: r.glyph, tip: r.tip })), grid: bandGrid().map((r) => r.slice()), steps: BAND.STEPS }; }
  function bandChanged() { if (ui) ui.setBand(bandData()); saveSoon(); }
  function bandAct(a) {
    if (!a) return;
    const g = bandGrid(), rows = BAND.ROWS.length, steps = BAND.STEPS;
    if (a.type === 'toggle') {
      const r = clamp(Math.floor(a.r), 0, rows - 1), c = clamp(Math.floor(a.c), 0, steps - 1);
      g[r][c] = g[r][c] ? 0 : 1; sfx.click(); bandChanged();
    } else if (a.type === 'clear') {
      for (let r = 0; r < rows; r++) g[r].fill(0);
      sfx.click(); bandChanged();
    } else if (a.type === 'preset') {
      for (let r = 0; r < rows; r++) g[r] = BAND.DEFAULT[r].slice();
      sfx.click(); bandChanged();
    } else if (a.type === 'random') {
      for (let r = 0; r < rows; r++) for (let c = 0; c < steps; c++) g[r][c] = Math.random() < 0.42 ? 1 : 0;
      for (let r = 0; r < rows; r++) if (!g[r].some((v) => v)) g[r][Math.floor(Math.random() * steps)] = 1;   // 每行至少留一个音
      sfx.click(); bandChanged();
    } else if (a.type === 'play') bandPlayNow();
  }
  function bandPlayNow() {
    bandPlay(BAND.ROWS, bandGrid(), BAND.BEAT, BAND.LOOPS);
    fishSys.cheer(0, 2.4, 0, 9, 0);
    let n = 0;
    for (const f of fishSys.fishes) if (n++ % 2 === 0) fishSys.showSprite(f, 'note', 2.4);
    fx.ring(0, T.WATER, 0, theme().b, 2.2, true, 1.0);
    toast('水族乐队开始合奏啦～', 1800);
    logEvent('水族乐队合奏了一段');
    saveSoon();
  }

  // ── 留影相框 / 贴纸 / 标题：只在保存的照片上生效，不改鱼缸画面
  const photoFx = { frame: 'none', caption: '', stickers: [], pick: '' };
  const EMOJI_FONT = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", "Microsoft YaHei UI", sans-serif';
  function photoToolState() { return { frame: photoFx.frame, caption: photoFx.caption, pick: photoFx.pick, count: photoFx.stickers.length }; }
  function photoOverlayData() { return { frame: photoFx.frame, caption: photoFx.caption, stickers: photoFx.stickers.map((s) => ({ id: s.id, x: s.x, y: s.y })), pick: photoFx.pick }; }
  function photoSyncUi() { if (ui && ui.setPhotoTools) { ui.setPhotoTools(photoToolState()); ui.setPhotoOverlay(photoOverlayData()); } }
  function photoFrameSet(id) { if (!PHOTO.FRAMES.some((f) => f.id === id)) return; photoFx.frame = id; sfx.click(); photoSyncUi(); }
  function photoStickerPick(id) { photoFx.pick = photoFx.pick === id ? '' : (PHOTO.STICKERS.some((s) => s.id === id) ? id : ''); sfx.click(); photoSyncUi(); }
  function photoCaptionSet(text) { photoFx.caption = String(text == null ? '' : text).slice(0, PHOTO.CAPTION); photoSyncUi(); }
  function photoClearAll() { photoFx.stickers.length = 0; photoFx.caption = ''; photoFx.pick = ''; sfx.click(); photoSyncUi(); }
  function photoStampSticker(px, py) {
    if (!state.photo || !photoFx.pick) return false;
    if (photoFx.stickers.length >= PHOTO.MAX) { sfx.error(); toast(`最多贴 ${PHOTO.MAX} 张贴纸`, 1600); return false; }
    photoFx.stickers.push({ id: photoFx.pick, x: clamp(px / Math.max(1, window.innerWidth), 0.06, 0.94), y: clamp(py / Math.max(1, window.innerHeight), 0.08, 0.92) });
    sfx.pop(); photoSyncUi();
    return true;
  }
  function drawPhotoFrame(g, W, H, frame, A, B) {
    const u = Math.min(W, H), m = Math.round(u * 0.045);
    if (frame === 'polaroid') {
      const band = Math.round(m * 3.0);
      g.fillStyle = '#f4f1ea';
      g.fillRect(0, 0, W, m); g.fillRect(0, 0, m, H); g.fillRect(W - m, 0, m, H); g.fillRect(0, H - band, W, band);
      g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(m, m, W - 2 * m, 2); g.fillRect(m, H - band, W - 2 * m, 2);
    } else if (frame === 'neon') {
      const lw = Math.max(2, Math.round(u * 0.009));
      g.save(); g.lineJoin = 'round';
      g.shadowColor = A; g.shadowBlur = u * 0.03; g.strokeStyle = A; g.lineWidth = lw * 1.6;
      g.strokeRect(lw * 1.8, lw * 1.8, W - lw * 3.6, H - lw * 3.6);
      g.shadowColor = B; g.strokeStyle = B; g.lineWidth = lw;
      g.strokeRect(lw * 4.0, lw * 4.0, W - lw * 8.0, H - lw * 8.0);
      g.restore();
    } else if (frame === 'warm') {
      const lw = Math.max(2, Math.round(u * 0.008));
      g.strokeStyle = '#ffb066'; g.lineWidth = lw * 2.2; g.strokeRect(lw, lw, W - lw * 2, H - lw * 2);
      g.strokeStyle = 'rgba(255,224,176,0.85)'; g.lineWidth = lw * 0.8; g.strokeRect(lw * 3.4, lw * 3.4, W - lw * 6.8, H - lw * 6.8);
    } else if (frame === 'stamp') {
      const band = Math.round(m * 2.0);
      g.fillStyle = '#f7f5ef';
      g.fillRect(0, 0, W, m); g.fillRect(0, 0, m, H); g.fillRect(W - m, 0, m, H); g.fillRect(0, H - band, W, band);
      g.fillStyle = '#141a2e';
      const r = Math.max(2, m * 0.26), step = Math.max(6, m * 0.85);
      for (let x = step * 0.5; x < W; x += step) { g.beginPath(); g.arc(x, 0, r, 0, TAU); g.fill(); g.beginPath(); g.arc(x, H, r, 0, TAU); g.fill(); }
      for (let y = step * 0.5; y < H; y += step) { g.beginPath(); g.arc(0, y, r, 0, TAU); g.fill(); g.beginPath(); g.arc(W, y, r, 0, TAU); g.fill(); }
      g.strokeStyle = '#b8ab8c'; g.setLineDash([Math.max(4, m * 0.35), Math.max(3, m * 0.25)]);
      g.lineWidth = Math.max(1.5, m * 0.14);
      g.strokeRect(m * 1.05, m * 1.05, W - m * 2.1, H - m * 2.1);
      g.setLineDash([]);
    }
  }
  function drawPhotoCaption(g, W, H, frame, text) {
    if (!text) return;
    const u = Math.min(W, H), m = Math.round(u * 0.045);
    g.save();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `bold ${Math.round(u * 0.045)}px "Microsoft YaHei UI", "PingFang SC", "Noto Sans SC", sans-serif`;
    let y;
    if (frame === 'polaroid') { g.fillStyle = '#3a2f22'; y = H - m * 1.5; }
    else if (frame === 'stamp') { g.fillStyle = '#3a2f22'; y = H - m * 1.0; }
    else { g.fillStyle = '#ffffff'; g.shadowColor = 'rgba(0,0,0,0.65)'; g.shadowBlur = u * 0.02; y = H - m * 1.9; }
    g.fillText(text, W / 2, y);
    g.restore();
  }
  function composePhoto() {
    if (photoFx.frame === 'none' && !photoFx.stickers.length && !photoFx.caption) return '';
    const W = canvas.width, H = canvas.height;
    if (!W || !H) return '';
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.drawImage(canvas, 0, 0, W, H);
    const th = theme(), u = Math.min(W, H);
    drawPhotoFrame(g, W, H, photoFx.frame, th.a, th.b);
    if (photoFx.stickers.length) {
      g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `${Math.round(u * 0.13)}px ${EMOJI_FONT}`;
      g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = u * 0.012;
      for (const s of photoFx.stickers) {
        const sd = PHOTO.STICKERS.find((x) => x.id === s.id); if (!sd) continue;
        g.fillText(sd.glyph, s.x * W, s.y * H);
      }
      g.restore();
    }
    drawPhotoCaption(g, W, H, photoFx.frame, photoFx.caption);
    return c.toDataURL('image/png');
  }

  // ── 神秘漂流瓶：水面漂来一个小瓶子，点开是金币或一条彩蛋鱼；不点也会自己漂走，什么都不会少
  const bottle = { on: false, x: 0, z: 0, tx: 0, tz: 0, t: 0, life: 0, seed: 0, next: rnd(BOTTLE.EVERY[0], BOTTLE.EVERY[1]) };
  const bottleTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const gl = g.createRadialGradient(64, 68, 4, 64, 68, 58);
    gl.addColorStop(0, 'rgba(130,235,255,0.5)'); gl.addColorStop(1, 'rgba(130,235,255,0)');
    g.fillStyle = gl; g.beginPath(); g.arc(64, 68, 58, 0, TAU); g.fill();
    g.save(); g.translate(64, 68); g.rotate(-0.22);
    g.fillStyle = 'rgba(140,215,255,0.88)'; g.strokeStyle = '#d6f6ff'; g.lineWidth = 4;
    g.beginPath();
    g.moveTo(-15, -46); g.lineTo(-15, -26); g.quadraticCurveTo(-30, -18, -30, 4); g.lineTo(-30, 34);
    g.quadraticCurveTo(-30, 48, -16, 48); g.lineTo(16, 48); g.quadraticCurveTo(30, 48, 30, 34);
    g.lineTo(30, 4); g.quadraticCurveTo(30, -18, 15, -26); g.lineTo(15, -46); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#e0a353'; g.fillRect(-17, -56, 34, 14);
    g.fillStyle = '#fff2c4'; g.fillRect(-16, -6, 32, 26);
    g.strokeStyle = '#d9b56a'; g.lineWidth = 2; g.strokeRect(-16, -6, 32, 26);
    g.restore();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const bottleSp = new THREE.Sprite(new THREE.SpriteMaterial({ map: bottleTex, transparent: true, depthWrite: false, depthTest: false, opacity: 0 }));
  bottleSp.renderOrder = 12; bottleSp.visible = false; scene.add(bottleSp);
  function bottleClear() {
    bottle.on = false; bottle.t = 0; bottle.life = 0;
    bottle.next = rnd(BOTTLE.EVERY[0], BOTTLE.EVERY[1]);
    bottleSp.visible = false; bottleSp.material.opacity = 0;
  }
  function bottleSpawn() {
    if (bottle.on || state.photo) return false;
    bottle.on = true; bottle.life = BOTTLE.LIFE; bottle.t = 0; bottle.seed = rnd(0, TAU);
    const side = Math.random() < 0.5 ? -1 : 1;
    bottle.x = side * (T.HX - 0.7); bottle.z = rnd(-T.HZ * 0.55, T.HZ * 0.55);
    bottle.tx = -side * (T.HX * 0.45); bottle.tz = clamp(bottle.z + rnd(-1.4, 1.4), -T.HZ * 0.6, T.HZ * 0.6);
    bottleSp.visible = true; bottleSp.material.opacity = 0;
    toast('水面上漂来一个小瓶子，点一下看看～', 2600);
    logEvent('水面上漂来一个漂流瓶');
    return true;
  }
  function updateBottle(dt) {
    if (!bottle.on) {
      bottleSp.visible = false;
      if (state.photo) return;
      bottle.next -= dt;
      if (bottle.next <= 0) { bottle.next = 2; bottleSpawn(); }
      return;
    }
    bottle.t += dt; bottle.life -= dt;
    if (bottle.life <= 0) {                              // 没点它：悄悄漂走，不扣任何东西
      bottle.on = false; bottleSp.visible = false; bottleSp.material.opacity = 0;
      bottle.next = rnd(BOTTLE.EVERY[0], BOTTLE.EVERY[1]);
      return;
    }
    const dx = bottle.tx - bottle.x, dz = bottle.tz - bottle.z, dl = Math.hypot(dx, dz);
    if (dl > 0.05) { const sp = Math.min(0.55, dl); bottle.x += (dx / dl) * sp * dt; bottle.z += (dz / dl) * sp * dt; }
    bottleSp.position.set(bottle.x, T.WATER + 0.12 + Math.sin(state.time * 1.6 + bottle.seed) * 0.07, bottle.z);
    bottleSp.scale.setScalar(0.62 + 0.03 * Math.sin(state.time * 2.1 + bottle.seed));
    bottleSp.material.opacity = damp(bottleSp.material.opacity, bottle.life < 6 ? clamp(bottle.life / 6, 0, 1) : 1, 5, dt);
  }
  function openBottle() {
    if (!bottle.on) return false;
    bottle.on = false; bottleSp.visible = false; bottleSp.material.opacity = 0;
    bottle.next = rnd(BOTTLE.EVERY[0], BOTTLE.EVERY[1]);
    state.bottles = (state.bottles || 0) + 1;
    const bx = bottle.x, bz = bottle.z;
    fx.ring(bx, T.WATER + 0.02, bz, '#9fe8ff', 0.9, true, 0.8);
    fx.burst(bx, T.WATER + 0.15, bz, '#ffe9a8', 12, 0.8, 0.1);
    tank.ripple(bx, bz, 0.8);
    if (Math.random() < BOTTLE.EGG_CHANCE && fishRoom() > 0) {
      // 彩蛋鱼：稀有度按 BOTTLE.RARITY 抽，有几率带变异，直接游进缸里
      const r = Math.random();
      const rar = r < BOTTLE.RARITY[0] ? 2 : r < BOTTLE.RARITY[1] ? 1 : 0;
      const pool = SPECIES.filter((s) => s.rarity === rar);
      const sp = pick(pool.length ? pool : SPECIES.filter((s) => s.rarity === 0));
      const mut = Math.random() < BOTTLE.MUT_CHANCE ? rollMutation().id : null;
      const f = fishSys.add(sp.id, { x: clamp(bx, -IN.X + 0.6, IN.X - 0.6), y: IN.Y0 + 0.6, z: clamp(bz, -IN.Z + 0.6, IN.Z - 0.6), gr: 0, sat: 85, aff: 15, mut });
      const news = [];
      if (discover('sp', sp.id, true)) news.push(`图鉴 +${ECON.CODEX_REWARD.sp[sp.rarity] || 10}`);
      if (mut && discover('mut', mut, true)) news.push(`变异「${mutName(mut)}」 +${ECON.CODEX_REWARD.mut[0]}`);
      fx.ring(f.x, f.y, f.z, f.cols[0], 0.5 + f.len * 0.6);
      fx.burst(f.x, f.y, f.z, f.cols[1], 14, 1.1, 0.12);
      select(f);
      refreshCounts(); refreshBuffs();
      logEvent(`打开漂流瓶，游出一条${sp.name}`, f.id);
      toast(`漂流瓶里游出一条${mut ? mutName(mut) + '的' : ''}${sp.name}${news.length ? ' · ' + news.join(' · ') : ''}`, 3200);
      if (ui) ui.setCodex(codexData());
      sfx.bottle(); if (mut) sfx.mutate();
    } else {
      const n = Math.round(rnd(BOTTLE.COIN[0], BOTTLE.COIN[1]));
      earn(n, '漂流瓶里装着金币');
      sfx.bottle();
      logEvent(`打开漂流瓶，得到 ${n} 金币`);
    }
    saveSoon();
    return true;
  }

  // ── 鱼缸访客：隔一阵来一位，夸夸鱼、留份小礼物再走；只增不减
  const visitorTex = new Map();
  function visitorTexture(glyph) {
    let t = visitorTex.get(glyph);
    if (t) return t;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `96px ${EMOJI_FONT}`;
    g.fillText(glyph, 64, 70);
    t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    visitorTex.set(glyph, t);
    return t;
  }
  const visitor = { on: false, def: null, x: 0, z: 0, zc: 0, y: 2.8, side: -1, t: 0, stay: VISIT.STAY, sayT: 0, say: 0, sayText: '', gave: false, next: rnd(VISIT.FIRST[0], VISIT.FIRST[1]) };
  const visitorSp = new THREE.Sprite(new THREE.SpriteMaterial({ map: visitorTexture(VISITORS[0].glyph), transparent: true, depthWrite: false, depthTest: false, opacity: 0 }));
  visitorSp.renderOrder = 13; visitorSp.visible = false; visitorSp.scale.setScalar(0.95); scene.add(visitorSp);
  function visitorClear() {
    visitor.on = false; visitor.def = null; visitor.t = 0; visitor.say = 0; visitor.sayText = ''; visitor.gave = false;
    visitor.next = rnd(VISIT.FIRST[0], VISIT.FIRST[1]);
    visitorSp.visible = false; visitorSp.material.opacity = 0;
  }
  function visitorStart() {
    if (visitor.on || state.photo) return false;
    const v = pick(VISITORS);
    visitor.on = true; visitor.def = v; visitor.t = 0; visitor.gave = false; visitor.say = 0; visitor.sayText = '';
    visitor.side = Math.random() < 0.5 ? -1 : 1;
    visitor.x = visitor.side * (T.HX - 0.5); visitor.z = rnd(-T.HZ * 0.4, T.HZ * 0.4);
    visitor.zc = clamp(visitor.z + rnd(-1.2, 1.2), -T.HZ * 0.5, T.HZ * 0.5);
    visitor.y = rnd(2.4, 3.6);
    visitor.stay = VISIT.STAY; visitor.sayT = 0.6;
    visitorSp.material.map = visitorTexture(v.glyph); visitorSp.material.needsUpdate = true;
    visitorSp.visible = true; visitorSp.material.opacity = 0;
    const first = !state.visitors[v.id];
    state.visitors[v.id] = 1;
    sfx.visitor();
    toast(first ? `鱼缸来了位访客：${v.name}` : `${v.name} 又来串门啦`, 2600);
    logEvent(`鱼缸来了位访客：${v.name}`);
    saveSoon();
    return true;
  }
  function updateVisitor(dt) {
    if (!visitor.on) {
      visitorSp.visible = false;
      if (state.photo) return;
      visitor.next -= dt;
      if (visitor.next <= 0) { if (!visitorStart()) visitor.next = 20; }
      return;
    }
    const v = visitor.def, dur = visitor.stay;
    visitor.t += dt;
    const k = clamp(visitor.t / dur, 0, 1);
    const sx = visitor.side * (T.HX - 0.4), ex = -visitor.side * (T.HX - 0.4), wob = Math.sin(k * Math.PI);
    visitor.x = lerp(sx, ex, k * k * (3 - 2 * k));
    visitor.z = lerp(visitor.z, visitor.zc, wob);
    visitorSp.position.set(visitor.x, visitor.y + Math.sin(state.time * 1.3) * 0.18, visitor.z);
    visitorSp.material.opacity = damp(visitorSp.material.opacity, Math.min(1, visitor.t * 2, (dur - visitor.t) * 1.5), 6, dt);
    // 隔一会儿夸夸鱼
    visitor.say = Math.max(0, visitor.say - dt);
    visitor.sayT -= dt;
    if (visitor.sayT <= 0 && k > 0.08 && k < 0.9) { visitor.sayT = VISIT.SAY_EVERY; visitor.sayText = pick(v.lines); visitor.say = 2.8; }
    // 走到一半留下一份小礼物
    if (!visitor.gave && k >= 0.55) {
      visitor.gave = true;
      const n = Math.round(rnd(VISIT.GIFT[0], VISIT.GIFT[1]));
      fx.heart(visitor.x, visitor.y + 0.3, visitor.z);
      fx.burst(visitor.x, visitor.y, visitor.z, '#ffe9a8', 10, 0.8, 0.1);
      earn(n, `${v.name}留下了一份小礼物`);
      sfx.coin();
      logEvent(`${v.name}夸了夸鱼儿，留下了 ${n} 金币`);
    }
    if (k >= 1) {
      const nm = v.name;
      visitor.on = false; visitor.def = null; visitorSp.visible = false;
      visitor.next = rnd(VISIT.EVERY[0], VISIT.EVERY[1]);
      toast(`${nm}挥挥手，游走了～`, 2000);
      saveSoon();
    }
  }

  // ── 送朋友一条鱼：把鱼编成一段礼物码（只含品种/名字/成长等，不含缸里的坐标与伙伴）
  const GIFT_PREFIX = 'CTFISH1.';
  function b64u(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = ''; for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64u(s) {
    const t = String(s).replace(/-/g, '+').replace(/_/g, '/');
    const pad = t.length % 4 ? '='.repeat(4 - (t.length % 4)) : '';
    const bin = atob(t + pad);
    const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function giftCode(f) {
    if (!f || f.kind !== 'fish') return '';
    const e = fishSys.serialize().find((x) => x.id === f.id);
    if (!e) return '';
    const entry = { ...e };
    delete entry.id; delete entry.bond; delete entry.bl; delete entry.x; delete entry.y; delete entry.z; delete entry.h; delete entry.ba; delete entry.pi;
    return GIFT_PREFIX + b64u(JSON.stringify({ v: 1, f: entry }));
  }
  function giftDecode(text) {
    const s = String(text || '').trim();
    if (!s.startsWith(GIFT_PREFIX)) return null;
    try {
      const o = JSON.parse(unb64u(s.slice(GIFT_PREFIX.length)));
      if (!o || o.v !== 1 || !o.f || typeof o.f !== 'object' || !SPECIES.some((x) => x.id === o.f.sp)) return null;
      return o.f;
    } catch (e) { return null; }
  }
  function giftShare(f) {
    if (!f || f.kind !== 'fish') return '';
    const code = giftCode(f);
    if (!code) { toast('这条鱼暂时编不成礼物码'); return ''; }
    ui.showDlg({
      title: '送朋友一条鱼', sub: `把下面这段礼物码发给朋友，对方在「设置 → 收下礼物」里粘贴，就能养上 ${f.name}。送出不会影响你自己的鱼缸。`,
      value: code, readonly: true, ok: '复制',
      onOk: () => copyText(code, `${f.name}的礼物码已复制`),
    });
    return code;
  }
  function giftTake(text) {
    const entry = giftDecode(text);
    if (!entry) { sfx.error(); toast('礼物码好像不太对，再检查一下', 2400); return null; }
    if (fishRoom() <= 0) { sfx.error(); toast(`鱼缸满了（最多 ${LIMITS.FISH} 条），先空出一个位置`, 2400); return null; }
    const e = { ...entry, id: uid(), bond: undefined, bl: undefined, ba: undefined, pi: undefined };
    const before = fishSys.fishes.length;
    fishSys.load([e]);
    const f = fishSys.fishes.length > before ? fishSys.fishes[fishSys.fishes.length - 1] : null;
    if (!f) { sfx.error(); toast('这份礼物没能收下'); return null; }
    f.bond = null; f.partner = null; f.bondLv = 0; f.bondSecs = 0;
    fx.ring(f.x, f.y, f.z, f.cols[0], 0.5 + f.len * 0.6);
    fx.burst(f.x, f.y, f.z, f.cols[1], 14, 1.1, 0.12);
    sfx.hatch();
    select(f);
    refreshCounts();
    const news = [];
    if (discover('sp', f.sp.id, true)) news.push(`图鉴解锁：${f.sp.name} +${ECON.CODEX_REWARD.sp[f.sp.rarity] || 10}`);
    if (f.mut && discover('mut', f.mut, true)) news.push(`变异「${mutName(f.mut)}」 +${ECON.CODEX_REWARD.mut[0]}`);
    refreshBuffs();
    toast(`收下了朋友送的${f.mut ? mutName(f.mut) + '的' : ''}${f.sp.name}${f.gen > 1 ? `（第 ${f.gen} 代）` : ''}${news.length ? ' · ' + news.join(' · ') : ''}`, 3400);
    logEvent(`收下了朋友送的 ${f.sp.name}`, f.id);
    goals.bump('fish');
    syncPanels();
    saveSoon();
    return f;
  }
  function giftIn() {
    ui.showDlg({
      title: '收下礼物', sub: '粘贴朋友发来的礼物码，小鱼就会游进你的鱼缸。', value: '', ok: '收下',
      onOk: (text) => { if (text && text.trim()) giftTake(text); },
    });
  }

  // ── 剧场节目单：排在上面的鱼按顺序轮流上台，没上榜的照旧随机补位
  function toggleStage(f) {
    if (!f || f.kind !== 'fish') return;
    if (state.showList.includes(f.id)) {
      state.showList = state.showList.filter((id) => id !== f.id);
      sfx.click(); toast(`${f.name} 从节目单上下来了`, 1800);
    } else {
      if (!f.trick) { sfx.error(); toast(`${f.name} 还没学会小把戏：长大成鱼并到「亲近」后会学会`, 2600); return; }
      if (state.showList.length >= 8) { sfx.error(); toast('节目单最多排 8 条鱼'); return; }
      state.showList.push(f.id);
      sfx.click(); toast(`${f.name} 排上了节目单（第 ${state.showList.length} 位）`, 1800);
    }
    ui.updateInfo(infoData(f));
    saveSoon();
  }

  // ── 2.0 夜晚模式：自动（19:00–6:00）/ 开 / 关，平滑过渡；夜里光尘更亮、偶尔有流星
  function nightTarget() {
    const n = state.settings.night;
    if (n === 'on') return 1;
    if (n === 'off') return 0;
    const h = new Date().getHours();
    return h >= 19 || h < 6 ? 1 : 0;
  }
  function updateNight(dt) {
    const want = nightTarget(), cur = U.uNight.value || 0;
    let next = damp(cur, want, 0.9, dt || 0.016);
    if (Math.abs(next - want) < 0.004) next = want;
    if (Math.abs(next - cur) > 0.0005) {
      tank.setNight(next);
      const soft = theme().soft || 0;
      bloom.strength = (0.5 + 0.14 * soft) * (1 + 0.32 * next);
      renderer.toneMappingExposure = 1 - 0.18 * next;
    }
  }
  const meteorTex = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 256, 0);
    gr.addColorStop(0, 'rgba(180,220,255,0)'); gr.addColorStop(0.72, 'rgba(200,235,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,1)');
    g.strokeStyle = gr; g.lineWidth = 7; g.lineCap = 'round';
    g.beginPath(); g.moveTo(8, 32); g.lineTo(240, 32); g.stroke();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(240, 32, 8, 0, TAU); g.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const meteorSp = new THREE.Sprite(new THREE.SpriteMaterial({ map: meteorTex, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
  meteorSp.renderOrder = 20; meteorSp.visible = false; scene.add(meteorSp);
  const meteor = { active: false, t: 0, dur: 1.25, next: rnd(30, 70), x0: 0, y0: 0, x1: 0, y1: 0 };   // 2.1：流星更少见（14～34 → 30～70 秒）
  function updateMeteor(dt) {
    if (!meteor.active) {
      meteorSp.visible = false;
      if ((U.uNight.value || 0) < 0.55) return;
      meteor.next -= dt;
      if (meteor.next > 0) return;
      meteor.next = rnd(30, 70);
      meteor.active = true; meteor.t = 0;
      meteor.x0 = rnd(-0.75, -0.25); meteor.y0 = rnd(0.3, 0.72);
      meteor.x1 = meteor.x0 + rnd(0.35, 0.6); meteor.y1 = meteor.y0 - rnd(0.25, 0.45);
      return;
    }
    meteor.t += dt;
    const k = clamp(meteor.t / meteor.dur, 0, 1);
    if (k >= 1) { meteor.active = false; meteorSp.visible = false; return; }
    const nx = lerp(meteor.x0, meteor.x1, k), ny = lerp(meteor.y0, meteor.y1, k);
    _v.set(nx, ny, 0.5).unproject(camera).sub(camera.position).normalize();
    const dist = 40, hw = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * dist;
    meteorSp.position.copy(camera.position).addScaledVector(_v, dist);
    meteorSp.scale.set(hw * camera.aspect * 0.34, hw * 0.085, 1);
    meteorSp.material.opacity = Math.sin(k * Math.PI) * 0.9;
    meteorSp.material.rotation = Math.atan2((meteor.y1 - meteor.y0), (meteor.x1 - meteor.x0) * camera.aspect);
    meteorSp.visible = true;
  }
  function resetMeteor() { meteor.active = false; meteor.next = rnd(30, 70); meteorSp.visible = false; }

  canvas.addEventListener('pointerenter', (e) => { pointer.over = true; if (e.pointerType === 'mouse') pointer.mouse = true; });
  // a finger never "leaves": keep the attractor on the last touched spot so 逗鱼 still works
  canvas.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') { pointer.over = false; pointer.mouse = false; } });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    unlock();
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size >= 2) {                        // second finger: this gesture is a pinch
      pinch = { d: pinchDist() };
      orbit.active = false; dragDecor = null; pointer.down = false;
      if (lureDrag) { lureDrag = false; lureRelease(); }
      return;
    }
    pointer.x = pointer.lx = e.clientX; pointer.y = pointer.ly = e.clientY;
    if (state.photo) {                              // 留影里只转镜头（选了贴纸时点一下是贴贴纸）：不选鱼、不投喂、不敲缸
      pointer.down = true; pointer.moved = 0; orbit.active = !photoFx.pick;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      return;
    }
    // 1.8 拿着光点笔：在观赏 / 逗鱼里按住拖动就是逗鱼，不选鱼、不敲缸、不转镜头
    if (state.lure && (state.mode === 'view' || state.mode === 'play')) {
      downFish = null; downDecor = null;
      lureDrag = true; pointer.down = true; pointer.moved = 0; orbit.active = false;
      lureStart(e.clientX, e.clientY);
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      return;
    }
    // 2.0 寻宝进行中：点鱼就是在找鱼，不选鱼、不摸鱼、不转镜头
    if (state.hunt && (state.mode === 'view' || state.mode === 'play')) {
      downFish = pickFish(e.clientX, e.clientY); downDecor = null;
      pointer.down = true; pointer.moved = 0; orbit.active = false;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      return;
    }
    downFish = pickFish(e.clientX, e.clientY);
    downDecor = downFish ? null : pickDecor(e.clientX, e.clientY);
    // 戳泡泡 / 挖闪光点：只在观赏和逗鱼里生效，点中了就只收下小奖励（鱼和装饰不会被误点）
    if (e.button === 0 && (state.mode === 'view' || state.mode === 'play') && !downFish && !downDecor && collectAt(e.clientX, e.clientY)) {
      select(null);
      return;
    }
    pointer.down = true; pointer.moved = 0;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    if (e.button !== 0) { orbit.active = true; return; }
    dragDecor = null;
    switch (state.mode) {
      case 'view': if (downFish || downDecor) select(downFish || downDecor); orbit.active = true; break;
      case 'play': if (downFish) { doPet(downFish); select(downFish); } orbit.active = true; break;
      case 'feed': dropAt(e.clientX, e.clientY, 5); break;
      case 'decor': if (downDecor) { select(downDecor); dragDecor = downDecor; } else orbit.active = true; break;
      default: orbit.active = true; break;                // fish mode: a click places, a drag orbits
    }
  });
  window.addEventListener('pointermove', (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pointer.still = 0;
    if (e.pointerType === 'mouse' && e.target === canvas) pointer.mouse = true;
    if (pinch && touches.size >= 2) {
      const d = pinchDist();
      if (d > 0 && pinch.d > 0) cam.tZoom = clamp(cam.tZoom * pinch.d / d, 0.5, 1.5);   // spreading the fingers zooms in
      pinch.d = d;
      pointer.x = e.clientX; pointer.y = e.clientY;
      return;
    }
    const dx = e.clientX - pointer.lx, dy = e.clientY - pointer.ly;
    pointer.x = pointer.lx = e.clientX; pointer.y = pointer.ly = e.clientY;
    if (pointer.down) {
      pointer.moved += Math.abs(dx) + Math.abs(dy);
      if (orbit.active) { cam.tAz = clamp(cam.tAz - dx * 0.006, -1.3, 1.3); cam.tEl = clamp(cam.tEl + dy * 0.005, -0.1, 0.8); }
      else if (lureDrag) lureStart(e.clientX, e.clientY);
      else if (state.mode === 'feed') {
        const d = pointer.drop;
        if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 46 || performance.now() - d.t > 280) dropAt(e.clientX, e.clientY, 2);
      } else if (dragDecor) {
        const p = dragDecor.def.surface ? waterHit(rayAt(e.clientX, e.clientY)) : floorHit(rayAt(e.clientX, e.clientY));
        decorSys.moveTo(dragDecor, p.x, p.z);
        decorSys.setSelected(dragDecor);
      }
    } else if (e.target === canvas) updateCursor(e.clientX, e.clientY);
  });
  window.addEventListener('pointerup', (e) => {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    if (!pointer.down) return;
    pointer.down = false;
    if (state.photo) {
      if (photoFx.pick && e.button === 0 && pointer.moved < 6) photoStampSticker(e.clientX, e.clientY);   // 2.0 在照片上贴一张贴纸
      orbit.active = false; dragDecor = null; return;
    }
    if (lureDrag) { lureDrag = false; lureRelease(); orbit.active = false; dragDecor = null; return; }
    const click = pointer.moved < 6;
    if (e.button === 0 && click) {
      if (state.hunt && (state.mode === 'view' || state.mode === 'play')) {                 // 2.0 寻宝：点鱼判定，点错不扣任何东西
        if (downFish) huntClick(downFish);
        else if (!downDecor) { sfx.error(); toast('没点到鱼，再找找看～', 1400); }
      }
      else if (state.mode === 'fish') placeFishAt(e.clientX, e.clientY);
      else if (state.mode === 'decor' && !dragDecor) placeDecorAt(e.clientX, e.clientY);
      else if ((state.mode === 'view' || state.mode === 'play') && downDecor) { if (state.mode === 'play') select(downDecor); gadget(downDecor); }
      else if ((state.mode === 'view' || state.mode === 'play') && !downFish && !downDecor) { select(null); pokeAt(e.clientX, e.clientY); }
    }
    if (dragDecor) { saveSoon(); refreshBuffs(); refreshCombos(); }
    orbit.active = false; dragDecor = null;
  });
  window.addEventListener('pointercancel', (e) => {    // the system took the gesture away
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    pointer.down = false; orbit.active = false; dragDecor = null;
    if (lureDrag) { lureDrag = false; lureRelease(); }
  });
  canvas.addEventListener('dblclick', (e) => { if (state.photo || (!pickFish(e.clientX, e.clientY) && !pickDecor(e.clientX, e.clientY))) resetView(); });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const s = state.sel;
    if (!state.photo && state.mode === 'decor' && s && s.kind === 'decor') { decorSys.rotate(s, Math.sign(e.deltaY) * 0.2); decorSys.setSelected(s); saveSoon(); }
    else cam.tZoom = clamp(cam.tZoom * Math.exp(e.deltaY * 0.0012), 0.5, 1.5);
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.code === 'KeyP') { togglePhoto(); return; }
    if (state.photo) {                              // 留影里只留 P / Esc，别的一概不响应
      if (e.code === 'Escape') { if (ui.shotOpen()) ui.hideShot(); else setPhoto(false); }
      return;
    }
    const s = state.sel;
    if (e.code >= 'Digit1' && e.code <= 'Digit5') { sfx.click(); setMode(MODES[+e.code.slice(5) - 1].id); }
    else if (e.code === 'KeyF') randomFeed();
    else if (e.code === 'KeyH') { if (!ui.dlgOpen()) { state.clean = !state.clean; ui.setClean(state.clean); } }
    else if (e.code === 'KeyR') resetView();
    else if (e.code === 'KeyL') setLure(!state.lure);
    else if (e.code === 'Escape') {
      if (ui.dlgOpen()) ui.closeDlg();
      else if (ui.cxBigOpen()) ui.closeCxBig();
      else if (ui.goalsOpen() || ui.rosterOpen() || ui.shopOpen() || ui.codexOpen() || ui.diaryOpen() || ui.bandOpen()) ui.closePanels();
      else if (ui.helpOpen()) ui.showHelp(false);
      else if (ui.settingsOpen()) ui.showSettings(false);
      else if (ui.backOpen()) ui.hideBack();
      else if (state.hunt) huntStop();
      else select(null);
    }
    else if ((e.code === 'Delete' || e.code === 'Backspace') && s && s.kind === 'decor') sellDecor(s);
    else if ((e.code === 'KeyQ' || e.code === 'KeyE') && s && s.kind === 'decor') { decorSys.rotate(s, e.code === 'KeyQ' ? -0.25 : 0.25); decorSys.setSelected(s); saveSoon(); }
  });

  // Android's back button: close the topmost panel first, then let the app exit.
  window.__tankBack = () => {
    if (ui.shotOpen()) { ui.hideShot(); return true; }
    if (state.photo) { setPhoto(false); return true; }
    if (ui.cxBigOpen()) { ui.closeCxBig(); return true; }
    if (ui.dlgOpen()) { ui.closeDlg(); return true; }
    if (ui.goalsOpen() || ui.rosterOpen() || ui.shopOpen() || ui.codexOpen() || ui.diaryOpen() || ui.bandOpen()) { ui.closePanels(); return true; }
    if (ui.helpOpen()) { ui.showHelp(false); return true; }
    if (ui.settingsOpen()) { ui.showSettings(false); return true; }
    if (state.hunt) { huntStop(); return true; }
    if (state.sel) { select(null); return true; }
    return false;
  };
  window.addEventListener('resize', resize);

  // ── host shell
  host.onMessage((m) => {
    if (m && m.type === 'topmost') { state.pin = !!m.value; ui.setPin(state.pin); }
    else if (m && m.type === 'host') { state.pin = !!m.topmost; ui.setPin(state.pin); }
  });

  // ── boot: load the save, or start a fresh tank
  const rd = readSave();
  const saved = rd.data;
  let bootSets = [];
  if (saved) {
    loadMeta(saved); applyTank(state.tank);            // build the tank at the size it was left at
    fishSys.load(saved.fish); decorSys.load(saved.decor); fishSys.loadEggs(saved.eggs);
    Object.assign(state.settings, saved.settings || {});
    goals.load(saved.goals);
    backfillCodex(); rollOffers();
    bootSets = checkCodexSets();                       // 老存档里早就集齐的套装，这次补发奖励
  } else {
    newGame();
    if (rd.broken) { keepBroken(rd.raw); showBroken(rd.raw); }       // never silently thrown away
    else if (!TEST && !flag('nohelp')) ui.showHelp(true);
  }
  applySettings();
  ui.setMode(state.mode);
  refreshCounts();
  refreshBuffs();
  refreshCombos(false);
  syncPanels();
  if (bootSets.length) { toast(`图鉴集齐奖励 +${bootSets.reduce((n, s) => n + s.reward, 0)} 金币`, 3200); sfx.fanfare(); }
  if (!TEST && fishSys.mended()) toast(`有 ${fishSys.mended()} 条鱼的位置数据丢失了，已经重新放回水里`);
  if (saved) applyOffline((Date.now() - (saved.savedAt || Date.now())) / 1000, !TEST);
  host.send({ type: 'ready' });
  setTimeout(warmCodexArt, TEST ? 60 : 900);       // 图鉴缩略图在后台一张张画出来，不挡开场

  // ── main loop
  const env = { food: fx.food, decor: decorSys.items, attractor, idle, poke, lure, chasers: 0, camera };
  let last = performance.now(), uiT = 0, autoT = 0, saveT = 0, slowT = 0, hiddenAt = 0;
  const rosterRows = () => fishSys.fishes.map((f) => ({
    id: f.id, name: f.name, spName: f.sp.name, color: f.cols[0], level: levelOf(f),
    sat: f.satiety, aff: f.affection, gr: clamp((f.growth / f.sp.growMax) * 100, 0, 100), sel: state.sel === f,
    trait: f.trait.name, gen: f.gen || 1, mut: f.mut ? mutName(f.mut) : '', price: sellPrice(f), locked: !!f.locked,
  }));
  // 造景共鸣：水色轻轻偏向当前生效主题的颜色，每帧平滑靠近
  const _tintA = new THREE.Color(), _tintB = new THREE.Color(), _tintC = new THREE.Color();
  function updateSceneTint(dt) {
    const th = theme(), sid = state.scene ? state.scene.split(',')[0] : '';
    const sc = sid ? SCENES.find((s) => s.id === sid) : null;
    _tintA.set(th.a); _tintB.set(th.b);
    if (sc) { _tintC.set(sc.color); _tintA.lerp(_tintC, 0.4); _tintB.lerp(_tintC, 0.25); }
    const k = Math.min(1, dt * 2.5);
    U.uA.value.lerp(_tintA, k); U.uB.value.lerp(_tintB, k);
  }
  function frame(dt) {
    state.time += dt;
    U.uTime.value = state.time; cyber.uniforms.uTime.value = state.time;
    updateAttractor();
    updateIdle(dt);
    poke.active = state.time < poke.until;
    updatePreview();
    updatePlay(dt);
    updateShow(dt);
    updateSceneTint(dt);
    updateNight(dt);
    updateCombos();
    updateLure(dt);
    updateBottle(dt);
    updateVisitor(dt);
    env.leader = state.leader;
    fx.update(dt, state.time, env);
    fishSys.update(dt, state.time, env);
    updateToys(dt);
    decorSys.update(dt, state.time);
    updateCamera(dt);
    updateMeteor(dt);
    composer.render(dt);
    updateMoods(dt);
    uiT += dt;
    if (uiT > 0.2) {
      uiT = 0;
      ui.setStat(stats()); ui.updateInfo(infoData(state.sel));
      if (ui.rosterOpen()) ui.setRoster(rosterRows());
    }
    slowT += dt;
    if (slowT > 1) {
      slowT = 0;
      refreshBuffs();
      refreshCombos();
      if (state.leader && (!fishSys.fishes.includes(state.leader) || !fishSys.canLead(state.leader))) state.leader = null;
      if (state.hunt && !fishSys.fishes.some(huntMatch)) huntStop(true);                // 2.0 目标鱼不在了，寻宝自动结束
      if (state.showList.length && state.showList.some((id) => !fishSys.fishes.some((f) => f.id === id)))
        state.showList = state.showList.filter((id) => fishSys.fishes.some((f) => f.id === id));   // 节目单里不在缸里的鱼顺手清掉
      if (rollOffers()) ui.setShop(shopData());                     // a new day: new specials
      if (!fishSys.fishes.length && !fishSys.eggs.length && state.coins < cheapestFish()) {
        // an empty tank and no money would be a dead end, so the shop keeper hands out a free fry
        fishSys.add('neon', { x: 0, y: 2.6, z: 0, gr: 0, sat: 80, instant: true });
        state.codex.sp.neon = 1;
        toast('鱼店老板送了你一条小鱼');
        refreshCounts(); ui.setCodex(codexData()); saveSoon();
      }
      const st = stats();
      goals.setState('full', st.fish > 0 && st.hungry === 0);
      goals.checkAch(liveCounts());
      if (goals.ensure()) ui.setGoals(goals.describe());          // a new day: new goals
      ui.setHint(nextHint());
    }
    autoT += dt;
    if (autoT > 15) {
      autoT = 0;
      const st = stats();
      if (state.settings.autoFeed && st.fish && !fx.food.length && st.avg < 45) fx.dropFood(rnd(-IN.X * 0.6, IN.X * 0.6), rnd(-IN.Z * 0.6, IN.Z * 0.6), Math.min(6, 2 + Math.ceil(st.hungry / 3)));
    }
    saveT += dt;
    if (saveT > 20) { saveT = 0; save(); }
  }
  function loop(now) {
    requestAnimationFrame(loop);
    if (state.settings.quality === 'low' && now - last < 30) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (document.hidden) return;
    frame(dt);
  }
  document.addEventListener('visibilitychange', () => {
    setPageVisible(!document.hidden);
    if (document.hidden) { hiddenAt = Date.now(); save(); }
    else { applyOffline((Date.now() - hiddenAt) / 1000, !TEST); last = performance.now(); }
  });
  window.addEventListener('beforeunload', save);

  resize();
  frame(1 / 60);
  if (TEST) $('veil').style.display = 'none'; else ui.hideVeil();     // tests must not race the fade-out
  if (!TEST) requestAnimationFrame(loop);

  // hooks for the automated tests (tools/*.mjs)
  window.__tank = {
    ready: true, state, cam, U, renderer, scene, camera, composer, bloom, cyber, attractor, idle, preview, species: SPECIES, life: LIFE,
    traitCfg: TRAITS, habitCfg: HABITS, geneCfg: GENES, appearCfg: APPEAR,
    addFish: (sp, o) => fishSys.add(sp, o), addDecor: (t, o) => decorSys.add(t, o),
    feed: (x, z, n) => fx.dropFood(x, z, n), frame, save, snapshot, seedDefault, newGame, applySave, applyOffline, restoreBackup,
    applyTank, upgradeTank, tankState, tanks: TANKS,
    readSave, readBackup, backupNow, greet: () => fishSys.greet(),
    setMode, select, pickFish, pickDecor, fish: fishSys.fishes, decor: decorSys.items, fx, fishSys, decorSys,
    tricks: TRICKS, playCfg: PLAY, poke, play, pokeAt, collectAt, resetPlay,
    goals, refreshBuffs, decorReach, ui, nextHint, priceParts,
    eggs: fishSys.eggs, layEgg: (a, b) => fishSys.layEgg(a, b), breedNow: () => fishSys.breedNow(),
    sellPrice, decorRefund, buyOffer, rollOffers, discover, codexData, shopData, earn, rollMutation,
    buyBack, msToReset, checkCodexSets,
    buyTreat, treats: TREATS, scenes: SCENES, diaryData, logEvent, sceneList, gadget, startShow, toyCfg: TOYS, kickBall,
    lure, lureCfg: LURE, setLure, lureStart: (x, y) => { lure.hold = true; lureStart(x, y); }, lureRelease, lureDrag: () => lureDrag,
    musicCfg: MUSIC, favCfg: FAV, combos: COMBOS, comboCfg: COMBO,
    comboActive: () => activeCombos().map((x) => x.cb.id), refreshCombos: () => refreshCombos(false),
    comboState: () => [...comboState.entries()].map(([id, s]) => ({ id, next: s.next, at: s.at, n: s.n })),
    comboBurst: (id) => { const cb = COMBOS.find((c) => c.id === id); const ps = cb ? comboPairs(cb) : []; if (ps.length) comboBurst(cb, ps[0][0], ps[0][1]); return ps.length; },
    showInfo: () => ({ until: show.until, cd: show.cd, calls: show.calls, x: show.x, z: show.z }),
    showCfg: SHOW, gadgetCfg: GADGET,
    moodLine, mood: (f) => { f = f || fishSys.fishes[0]; return f ? moodNow(f) : ''; },
    moodCfg: MOOD, moodWait: () => moodNext,
    startGuide, skipGuide, finishGuide, guideEvent, guideStep: () => guideI,
    togglePhoto, setPhoto, photoSnap, saveShot, lastShot: () => lastShot, audio: audioInfo,
    previewAll, warmCodexArt, artKeys: () => [...codexArt.keys()], artDone: () => artDone,
    screenOf: (o) => toScreen(o.x, o.kind === 'fish' ? o.y : (o.def && o.def.surface ? T.WATER : 0) + o.h * 0.5, o.z),
    // 2.0 新玩法钩子
    accCfg: ACCESSORIES, huntCfg: HUNT, bandCfg: BAND, bottleCfg: BOTTLE, visCfg: VISIT, visitorsCfg: VISITORS, photoCfg: PHOTO,
    huntStart, huntStop, huntClick, huntInfo, hunt: () => state.hunt, setAcc,
    bandData, bandAct, bandPlayNow, openBand: () => ui.openBand(), bandOpen: () => ui.bandOpen(),
    photoFx, photoStampSticker, photoToolState, photoOverlayData, composePhoto,
    photoFrame: (id) => photoFrameSet(id), photoSticker: (id) => photoStickerPick(id), photoCaption: (t) => photoCaptionSet(t), photoClear: () => photoClearAll(),
    bottle, bottleNow: () => { if (!bottle.on) bottleSpawn(); return bottle; }, bottleSpawn, openBottle, updateBottle, bottleClear,
    visitor, visitorStart, visitorClear, updateVisitor,
    giftCode, giftShare, giftTake, giftDecode,
    night: () => U.uNight.value, nightTarget, updateNight, meteor, updateMeteor, resetMeteor,
    showList: () => state.showList, toggleStage,
    probe: (x, y) => { const r = rayAt(x, y); const entry = tankEntry(r).toArray(); const floor = floorHit(r).toArray(); return { entry, floor }; },
    info: () => ({ ...stats(), food: fx.food.length, mode: state.mode, sel: state.sel ? state.sel.kind : null, time: state.time, follow: !!cam.follow, coins: state.coins, eggs: fishSys.eggs.length, leader: state.leader ? state.leader.id : null, photo: state.photo }),
  };
}

try {
  start();
} catch (e) {
  console.error(e);
  say('启动失败：' + (e && e.message ? e.message : e));
}
