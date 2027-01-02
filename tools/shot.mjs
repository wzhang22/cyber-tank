// Screenshot driver: renders the real page on the real GPU, frame by frame.
//   node tools/shot.mjs [--w 960 --h 680 --out shots --only name1,name2]
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const W = +arg('w', 960), H = +arg('h', 680);
const out = path.resolve(root, arg('out', 'shots'));
const only = arg('only', '').split(',').filter(Boolean);
mkdirSync(out, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: EDGE, headless: true,
  args: ['--no-sandbox', `--window-size=${W},${H}`, '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--hide-scrollbars'],
});
const page = await browser.newPage();
await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
await page.goto(pathToFileURL(path.join(root, 'dist/cyber-tank.html')).href + '?test=1', { waitUntil: 'load' });
try {
  await page.waitForFunction('window.__tank && window.__tank.ready', { timeout: 60000 });
} catch (e) {
  console.log('NOT READY:', await page.evaluate(() => document.getElementById('veilMsg')?.textContent));
  console.log(errors.join('\n'));
  await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]);
  process.exit(1);
}

const warm = (n, dt = 1 / 30) => page.evaluate((n, dt) => { for (let i = 0; i < n; i++) window.__tank.frame(dt); }, n, dt);
const quiet = async () => {                          // hide leftover toasts and the rookie guide bar for clean 2.0 shots
  await page.evaluate(() => {
    const ts = document.getElementById('toast'); if (ts) ts.classList.remove('show');
    window.__tank.ui.setCoach(null);
  });
  await new Promise((r) => setTimeout(r, 350));     // let the toast finish fading out
};
const snap = async (name) => {
  if (only.length && !only.includes(name)) return;
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({ path: path.join(out, name + '.png') });
  console.log('shot', name);
};

// a tank that shows the game as it is now: the demo layout plus the newer species and props
await page.evaluate(() => {
  const t = window.__tank;
  t.seedDefault();
  for (const [sp, n] of [['betta', 2], ['clown', 3], ['flying', 2], ['angel', 1], ['dragon', 1]]) {
    for (let i = 0; i < n; i++) t.addFish(sp, { instant: true, gr: 4 + Math.floor(Math.random() * 10) });
  }
  for (const [id, x, z] of [['shell', -0.6, 1.7], ['ruin', 2.3, 1.6], ['treasure', 0.7, -1.2], ['ufo', -3.3, 0.5], ['portal', 4.1, 0.3]]) t.addDecor(id, { x, z, c: 0 });
  t.state.coins = 1280;
  t.setMode('fish'); t.setMode('view');          // the palette counts refresh with the mode
  t.refreshBuffs(); t.ui.setCoins(1280);
});

// name, run
const steps = [
  ['01-start', async () => { await warm(120); }],
  ['02-feed', async () => { await page.evaluate(() => { const t = window.__tank; t.feed(-1.5, 0.6, 10); t.feed(2, 0.2, 6); }); await warm(75); }],
  ['03-fish-mode', async () => { await page.evaluate(() => window.__tank.setMode('fish')); await warm(30); }],
  ['04-fish-card', async () => { await page.evaluate(() => { const t = window.__tank; t.setMode('view'); t.select(t.fish.find((f) => f.sp.id === 'dragon') || t.fish[0]); }); await warm(40); }],
  ['05-decor-mode', async () => { await page.evaluate(() => { const t = window.__tank; t.setMode('decor'); t.select(t.decor.find((d) => d.t === 'portal') || t.decor[0]); }); await warm(30); }],
  ['06-angle', async () => { await page.evaluate(() => { const t = window.__tank; t.setMode('view'); t.select(null); t.cam.tAz = -0.7; t.cam.tEl = 0.38; }); await warm(90); }],
  ['07-settings-violet', async () => { await page.evaluate(() => { const t = window.__tank; t.cam.tAz = 0.3; t.cam.tEl = 0.1; }); await page.click('#btnSet'); await page.click('#settings [data-k="theme"][data-v="violet"]'); await warm(90); }],
  ['08-help', async () => { await page.click('#settings [data-act="closeSet"]'); await page.evaluate(() => { window.__tank.state.settings.theme = 'neon'; }); await page.click('#btnSet'); await page.click('#settings [data-k="theme"][data-v="neon"]'); await page.click('#settings [data-act="help"]'); await warm(30); }],
  ['11-shop', async () => { await page.click('#helpGo'); await page.click('#btnShop'); await warm(20); }],
  ['12-codex', async () => { await page.click('#btnCodex'); await warm(20); }],
  ['13-goals', async () => { await page.click('#btnGoals'); await warm(20); }],
  ['14-roster', async () => { await page.click('#btnRoster'); await warm(20); }],
  // the warm theme, the little behaviours and the 回来啦 card
  ['15-settings-warm', async () => { await page.click('#btnSet'); await page.click('#settings [data-k="theme"][data-v="warm"]'); await warm(90); }],
  ['16-life', async () => {
    await page.click('#settings [data-act="closeSet"]');
    await page.evaluate(() => {
      const t = window.__tank, list = t.fish.filter((f) => !f.sp.jelly);
      t.fishSys.startCuddle(list[0], -1.4); t.fishSys.startCuddle(list[1], 0.4);
      t.fishSys.startNap(list[2]);
      t.fishSys.trySocial();
      t.cam.tAz = 0.15; t.cam.tEl = 0.08; t.cam.tZoom = 0.8;
    });
    await warm(110);
  }],
  ['17-welcome-back', async () => {
    await page.evaluate(() => { window.__tank.applyOffline(7200, true); });
    await warm(150);
  }],
  ['18-cuddle-nap', async () => {
    await page.evaluate(() => {
      const t = window.__tank;
      t.ui.hideBack();
      t.fishSys.clear(); t.decorSys.clear();
      const a = t.addFish('koi', { x: -0.9, y: 2.2, z: 1.2, instant: true, aff: 90, gr: 999 });
      const b = t.addFish('gold', { x: 1.1, y: 2.4, z: 1.0, instant: true, aff: 90, gr: 999 });
      const c = t.addFish('clown', { x: 0.2, y: 1.3, z: 0.3, instant: true, gr: 999 });
      t.fishSys.startCuddle(a, -0.9); t.fishSys.startCuddle(b, 1.1); t.fishSys.startNap(c);
      t.cam.tAz = 0.05; t.cam.tEl = 0.05; t.cam.tZoom = 0.72;
    });
    await warm(75);
  }],
  // close-ups for checking the models
  ['09-fish-lineup', async () => {
    await page.evaluate(() => {
      const t = window.__tank;
      document.getElementById('roster').classList.remove('show'); document.body.classList.remove('has-panel');
      t.ui.setCoach(null); t.visitorClear();
      t.setMode('view'); t.select(null);
      t.applyTank(2);                                   // the big tank, so all 25 species fit
      t.fishSys.clear(); t.decorSys.clear();           // a clean tank, so the models are not hidden behind props
      const ids = t.species.filter((s) => !s.real).map((s) => s.id);   // the 35 classic species, five to a row
      const ys = [5.7, 4.5, 3.3, 2.1, 1.1], zs = [2.2, 1.1, 0.0, -1.1, -2.2];
      ids.forEach((sp, i) => {
        const row = Math.floor(i / 5), col = i % 5;
        const f = t.addFish(sp, { x: -5.2 + col * 2.6, y: ys[row], z: zs[row], h: 0.12, instant: true, gr: 999 });
        f.speed = 0; f.retarget = 99; f.gx = f.x; f.gy = f.y; f.gz = f.z;
      });
      t.cam.lookAt = [0, 3.4, 0]; t.cam.tAz = 0; t.cam.tEl = 0.05; t.cam.tZoom = 0.78;
    });
    await warm(4);
    await quiet();
  }],
  ['10-decor-lineup', async () => {
    await page.evaluate(() => {
      const t = window.__tank;
      t.fishSys.clear(); t.decorSys.clear();
      t.codexData().decor.map((d) => d.id).forEach((id, i) => {
        t.addDecor(id, { x: -4.2 + (i % 6) * 1.68, z: i < 6 ? 1.3 : -1.0, c: 0, r: 0.25 });
      });
      t.cam.lookAt = [0, 1.1, 0]; t.cam.tAz = 0; t.cam.tEl = 0.3; t.cam.tZoom = 0.82;
    });
    await warm(40);
  }],
  // 2.0: 水族乐队 / 留影相框贴纸 / 夜晚月夜与流星 / 缸里寻宝
  ['19-band', async () => {
    await page.click('#btnSet');
    await page.click('#settings [data-k="theme"][data-v="neon"]');
    await page.click('#settings [data-k="night"][data-v="off"]');
    await page.click('#settings [data-act="closeSet"]');
    await page.evaluate(() => {
      const t = window.__tank;
      t.setMode('view'); t.select(null); t.ui.closePanels();
      t.applyTank(1); t.fishSys.clear(); t.decorSys.clear();
      t.addDecor('music', { x: 0.9, z: 0.2, c: 0 });
      t.addDecor('crystal', { x: 3.0, z: -0.5, c: 1 });
      t.addDecor('coral', { x: -2.8, z: -0.2, c: 0 });
      [['betta', -0.6, 4.2, 1.4], ['clown', 0.6, 3.8, 1.5], ['angel', 1.8, 4.1, 1.3], ['dragon', 2.8, 3.4, 1.2], ['koi', 0.0, 3.1, 1.6], ['gold', 1.2, 3.0, 1.5], ['flying', 2.2, 2.6, 1.3], ['betta', -0.8, 2.6, 1.2]].forEach(([sp, x, y, z]) => t.addFish(sp, { x, y, z, instant: true, gr: 999 }));
      t.cam.lookAt = [0.8, 2.8, 0]; t.cam.tAz = 0.2; t.cam.tEl = 0.1; t.cam.tZoom = 0.76;
      t.openBand();
    });
    await warm(70);
    await quiet();
  }],
  ['20-photo-polaroid', async () => {
    await page.evaluate(() => {
      const t = window.__tank;
      t.ui.closePanels(); t.fishSys.clear(); t.decorSys.clear();
      t.applyTank(1);
      [['betta', -2.2, 3.9, 1.2], ['betta', 2.2, 4.1, 1.0], ['clown', -1.0, 3.4, 1.5], ['clown', 1.2, 3.5, 1.4], ['angel', 0.2, 4.2, 1.2], ['dragon', 2.9, 3.2, 1.1], ['koi', -2.9, 3.1, 1.0], ['flying', 0.6, 3.0, 1.6]].forEach(([sp, x, y, z]) => t.addFish(sp, { x, y, z, instant: true, gr: 999 }));
      t.addDecor('music', { x: -0.4, z: 0.2, c: 0 }); t.addDecor('crystal', { x: 2.6, z: -0.5, c: 1 }); t.addDecor('coral', { x: -3.0, z: -0.4, c: 0 });
      t.cam.lookAt = [0, 2.7, 0]; t.cam.tAz = 0.18; t.cam.tEl = 0.08; t.cam.tZoom = 0.8;
      t.setPhoto(true);
      t.photoFrame('polaroid'); t.photoSticker('heart'); t.photoStampSticker(800, 150);
      t.photoSticker('star'); t.photoStampSticker(135, 125);
      t.photoSticker(''); t.photoCaption('赛博鱼缸 2.5');
    });
    await warm(120);
    await quiet();
  }],
  ['21-night-settings', async () => {
    await page.evaluate(() => window.__tank.setPhoto(false));
    await page.click('#btnSet');
    await page.click('#settings [data-k="theme"][data-v="moon"]');
    await page.click('#settings [data-k="night"][data-v="on"]');
    await warm(140);
    await quiet();
  }],
  ['22-night-moon', async () => {
    await page.click('#settings [data-act="closeSet"]');
    await page.evaluate(() => {
      const t = window.__tank;
      t.cam.lookAt = [0, 2.6, 0]; t.cam.tAz = 0.2; t.cam.tEl = 0.1; t.cam.tZoom = 0.86;
    });
    await quiet();
    await page.evaluate(() => { const t = window.__tank; t.resetMeteor(); t.meteor.next = 0; });
    await warm(15);
  }],
  ['24-hunt', async () => {
    await page.evaluate(() => {
      const t = window.__tank;
      t.ui.closePanels();
      t.cam.lookAt = [0, 2.6, 0]; t.cam.tAz = 0.25; t.cam.tEl = 0.12; t.cam.tZoom = 0.9;
      t.ui.setCoach(null);
    });
    await page.click('#btnGoals');
    const started = await page.evaluate(() => { const b = document.getElementById('goalsHunt'); if (b) b.click(); const t = window.__tank; return !!t.hunt(); });
    if (!started) await page.evaluate(() => window.__tank.huntStart());
    await warm(45);
  }],
  // 2.4: 重新建模的 3D 访客（正常大小，游到鱼缸中间、头顶冒出夸夸话）
  ['25-visitor', async () => {
    await page.evaluate(() => {
      const t = window.__tank;
      t.ui.closePanels(); t.huntStop(true); t.ui.setCoach(null);
      t.visitorClear(); t.visitorStart();
      const v = t.visitor;
      v.def = t.visitorsCfg.find((x) => x.id === 'diver');
      v.stay = 80; v.t = 80 * 0.32; v.side = -1; v.y = 3.2; v.z = 0.5; v.zc = 0.7; v.gave = true; v.sayT = 0.1;
      t.visitorRig.show('diver');
      t.cam.lookAt = [0, 2.7, 0]; t.cam.tAz = 0.2; t.cam.tEl = 0.08; t.cam.tZoom = 0.8;
    });
    await warm(40);
    await quiet();
  }],
  // 2.5: 35 realistic species — 18 swimmers in three rows above, 17 bottom dwellers resting on the floor
  ['27-real-lineup', async () => {
    await page.evaluate(() => {
      const t = window.__tank;
      t.ui.closePanels(); t.huntStop(true); t.ui.setCoach(null); t.visitorClear();
      t.setMode('view'); t.select(null);
      t.applyTank(2);
      t.fishSys.clear(); t.decorSys.clear();
      const real = t.species.filter((s) => s.real);
      const up = real.filter((s) => !s.bottom), low = real.filter((s) => s.bottom);
      const ys = [5.95, 4.75, 3.55], zs = [2.0, 0.0, -2.0];
      up.forEach((sp, i) => {
        const row = Math.floor(i / 6), col = i % 6;
        const f = t.addFish(sp.id, { x: -5.0 + col * 2.0, y: ys[row], z: zs[row], h: 0.12, instant: true, gr: 999 });
        f.speed = 0; f.retarget = 99; f.gx = f.x; f.gy = f.y; f.gz = f.z;
      });
      low.forEach((sp, i) => {
        const row = Math.floor(i / 9), col = i % 9;
        const f = t.addFish(sp.id, { x: -5.2 + col * 1.3, y: 0.5, z: row === 0 ? 1.9 : -0.9, h: 0.1, instant: true, gr: 999 });
        f.speed = 0; f.retarget = 99; f.gx = f.x; f.gy = f.y; f.gz = f.z;
      });
      t.cam.lookAt = [0, 3.05, 0]; t.cam.tAz = 0; t.cam.tEl = 0.05; t.cam.tZoom = 0.78;
    });
    await warm(4);
    await quiet();
  }],
];
for (const [name, run] of steps) { await run(); await snap(name); }

console.log('info', JSON.stringify(await page.evaluate(() => window.__tank.info())));
if (errors.length) console.log('--- console ---\n' + [...new Set(errors)].slice(0, 30).join('\n'));
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]);
process.exit(errors.length ? 2 : 0);
