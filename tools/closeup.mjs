// Model close-ups: one adult of each species / one of each decoration / each 2.4 visitor,
// centred and enlarged. Used to check the procedural models and shaders.
//   node tools/closeup.mjs [--only shark,kelp,diver] [--zoom 0.5] [--out shots]
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const only = arg('only', '').split(',').filter(Boolean);
const zoomArg = Number(arg('zoom', ''));      // optional: force the camera zoom (small species)
const out = path.resolve(root, arg('out', 'shots'));
mkdirSync(out, { recursive: true });

const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ['--no-sandbox', '--window-size=960,680', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--hide-scrollbars'] });
const page = await browser.newPage();
await page.setViewport({ width: 960, height: 680, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
await page.goto(pathToFileURL(path.join(root, 'dist/cyber-tank.html')).href + '?test=1', { waitUntil: 'load' });
await page.waitForFunction('window.__tank && window.__tank.ready', { timeout: 60000 });
await page.evaluate(() => { document.getElementById('hint').style.display = 'none'; document.getElementById('toast').style.display = 'none'; });

const snap = async (name) => {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({ path: path.join(out, `close-${name}.png`), clip: { x: 180, y: 90, width: 600, height: 440 } });
  console.log('shot', name);
};

// the species list comes from the page, so a new species is never left out of the line-up
const species = await page.evaluate(() => window.__tank.species.map((s) => ({ id: s.id, puff: !!s.puff })));
// frame the model, not the body length: an upright seahorse is tall, a puffer is a ball
const frame = (zoom) => {
  const t = window.__tank, f = t.fish[0], pos = f.mesh.geometry.attributes.position;
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const span = Math.max(x1 - x0, y1 - y0) * f.mesh.scale.x;
  t.cam.lookAt = [0, 2.5, 0]; t.cam.tAz = 0; t.cam.tEl = 0.03;
  t.cam.tZoom = zoom > 0 ? zoom : Math.min(1.5, Math.max(0.12, (span * 1.7) / 6));
  t.cam.az = t.cam.tAz; t.cam.el = t.cam.tEl; t.cam.zoom = t.cam.tZoom;      // the rig eases; a still must not be half-way
  t.frame(1 / 60);                                                        // one frame, so the camera is applied before the shot
};
for (const sp of species) {
  if (only.length && !only.includes(sp.id)) continue;
  await page.evaluate((id, zoom) => {
    const t = window.__tank;
    t.fishSys.clear(); t.decorSys.clear();
    const f = t.addFish(id, { x: 0, y: 2.5, z: 0, h: 0.25, instant: true, gr: 999 });
    f.speed = 0; f.retarget = 99; f.gx = f.x; f.gy = f.y; f.gz = f.z;
    for (let i = 0; i < 3; i++) t.frame(1 / 30);
  }, sp.id, zoomArg);
  await page.evaluate(frame, zoomArg);
  await snap(sp.id);
  if (sp.puff) {                                       // the 刺豚 also gets a shot of it puffed up
    await page.evaluate(() => {
      const t = window.__tank, f = t.fish[0];
      for (let i = 0; i < 2; i++) { f.puff = 1; t.frame(1 / 60); }
    });
    await page.evaluate(frame, zoomArg);
    await snap(`${sp.id}-puffed`);
  }
}
const decor = await page.evaluate(() => window.__tank.codexData().decor.map((d) => d.id));
for (const id of decor) {
  if (only.length && !only.includes(id)) continue;
  await page.evaluate((id) => {
    const t = window.__tank;
    t.fishSys.clear(); t.decorSys.clear();
    const d = t.addDecor(id, { x: 0, z: 0, c: 0, r: 0.35 });
    t.cam.lookAt = [0, d.h * 0.5, 0]; t.cam.tAz = 0; t.cam.tEl = 0.2; t.cam.tZoom = Math.min(1.5, Math.max(0.14, Math.max(d.h, d.r * 2) / 6));
    t.cam.az = t.cam.tAz; t.cam.el = t.cam.tEl; t.cam.zoom = t.cam.tZoom;
    for (let i = 0; i < 40; i++) t.frame(1 / 30);
  }, id);
  await snap(id);
}
// 2.4 访客的 3D 模型近景（--only diver / bot / turtle / octo）
const visitors = ['diver', 'bot', 'turtle', 'octo'];
for (const id of visitors) {
  if (only.length && !only.includes(id)) continue;
  await page.evaluate((id) => {
    const t = window.__tank;
    t.fishSys.clear(); t.decorSys.clear();
    t.visitorClear();
    t.visitorStart();
    const v = t.visitor, dur = 400;
    v.def = t.visitorsCfg.find((x) => x.id === id);
    v.stay = dur; v.t = dur * 0.5; v.y = 2.5; v.z = 0; v.zc = 0; v.gave = true; v.sayT = 999; v.say = 0;
    t.visitorRig.show(id);
    t.cam.lookAt = [0, 2.5, 0]; t.cam.tAz = 0; t.cam.tEl = 0.03; t.cam.tZoom = 0.34;
    t.cam.az = t.cam.tAz; t.cam.el = t.cam.tEl; t.cam.zoom = t.cam.tZoom;
    for (let i = 0; i < 24; i++) t.frame(1 / 30);
  }, id);
  await snap(`visitor-${id}`);
}
if (errors.length) console.log('--- console ---\n' + [...new Set(errors)].slice(0, 30).join('\n'));
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]);
process.exit(errors.length ? 2 : 0);
