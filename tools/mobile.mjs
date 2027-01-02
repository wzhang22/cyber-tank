// Touch / phone check of the delivered page: real touch events (through CDP, including a
// two-finger pinch), a phone-sized viewport, portrait and landscape. Complements
// tools/smoke.mjs, which covers the mouse and keyboard path.
//   node tools/mobile.mjs [--out shots]
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const out = path.resolve(root, arg('out', 'shots'));
mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); };
// what the codex pays for a new ordinary species / decoration (ECON.CODEX_REWARD)
const CODEX_SP = 10, CODEX_DECOR = 5;

const browser = await puppeteer.launch({
  executablePath: EDGE, headless: true,
  args: ['--no-sandbox', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--hide-scrollbars'],
});
const url = pathToFileURL(path.join(root, 'dist/cyber-tank.html')).href;
const errors = [];
const watch = (p) => {
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); });
  p.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
};
const ready = (p) => p.waitForFunction('window.__tank && window.__tank.ready', { timeout: 60000 });

// ── portrait phone ────────────────────────────────────────────────────────────
const page = await browser.newPage();
watch(page);
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
await page.goto(url, { waitUntil: 'load' });
await ready(page);
const cdp = await page.createCDPSession();
const info = () => page.evaluate(() => window.__tank.info());
const cam = () => page.evaluate(() => { const c = window.__tank.cam; return { az: c.tAz, el: c.tEl, zoom: c.tZoom }; });
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x: Math.round(x), y: Math.round(y), id })) });
const swipe = async (x0, y0, x1, y1, steps = 8) => {
  await touch('touchStart', [[x0, y0, 1]]);
  for (let i = 1; i <= steps; i++) { await touch('touchMove', [[x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps, 1]]); await sleep(30); }
  await touch('touchEnd', []);
};
const fits = (p) => p.evaluate(() => {
  const W = innerWidth, H = innerHeight, bad = [];
  for (const id of ['bar', 'modes', 'hint', 'palette', 'info', 'settings', 'goals', 'roster', 'shop', 'codex', 'diary', 'band', 'huntTip', 'dlg', 'toast', 'help', 'back', 'coach', 'photoBar', 'shot', 'cxBig']) {
    const el = document.getElementById(id);
    if (!el || getComputedStyle(el).display === 'none') continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.left < -0.5 || r.right > W + 0.5 || r.top < -0.5 || r.bottom > H + 0.5) bad.push(`${id} ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  return bad;
});
// the title bar itself is as wide as the screen, so a button pushed out of it by its neighbours
// would still pass fits(); check every button on its own
const barButtons = (p) => p.evaluate(() => {
  const W = innerWidth, bad = [];
  for (const b of document.querySelectorAll('#bar button')) {
    const r = b.getBoundingClientRect();
    if (r.width === 0 || getComputedStyle(b).display === 'none') continue;
    if (r.left < -0.5 || r.right > W + 0.5) bad.push(`${b.id} ${Math.round(r.left)}..${Math.round(r.right)}`);
  }
  return bad;
});
const findSpot = () => page.evaluate(() => {  const t = window.__tank, cv = t.renderer.domElement;
  for (let y = 80; y <= innerHeight - 120; y += 10) for (let x = 20; x <= innerWidth - 20; x += 12) {
    if (document.elementFromPoint(x, y) !== cv || t.pickDecor(x, y) || t.pickFish(x, y)) continue;
    const [fx, , fz] = t.probe(x, y).floor;
    if (!Number.isFinite(fx) || !Number.isFinite(fz)) continue;
    if (Math.abs(fx) > 4.0 || Math.abs(fz) > 2.2) continue;
    if (t.decor.some((d) => Math.hypot(d.x - fx, d.z - fz) < d.r + 0.6)) continue;
    return [x, y];
  }
  return null;
});

await sleep(1600);
let a = await info();
const fullPaid = await page.evaluate(() => window.__tank.goals.describe().items.some((i) => i.kind === 'full' && i.done));
check('the tank boots on a phone-sized screen as a bare tank with 60 coins', a.fish === 1 && a.decor === 0 && a.coins === 60 + (fullPaid ? 15 : 0), JSON.stringify(a));
check('the title bar shows the coins', (await page.evaluate(() => document.getElementById('stCoins').textContent)) === String(a.coins));
check('the page recognises a touch device', await page.evaluate(() => document.body.classList.contains('touch')),
  await page.evaluate(() => `coarse=${matchMedia('(pointer: coarse)').matches} touchPoints=${navigator.maxTouchPoints}`));
check('the touch shortcut buttons are shown and the key hints hidden', await page.evaluate(() => {
  const vis = (id) => getComputedStyle(document.getElementById(id)).display !== 'none';
  return vis('btnReset') && vis('btnFeed') && vis('btnHide') && getComputedStyle(document.querySelector('#modes button kbd')).display === 'none';
}));
check('help opens on the first launch and mentions touch', await page.evaluate(() =>
  document.getElementById('help').classList.contains('show')
  && getComputedStyle(document.querySelector('#help .touch-only')).display !== 'none'));
check('the help panel leaves the title bar usable', await page.evaluate(() => {
  const help = document.getElementById('help'), bar = document.getElementById('bar');
  const hb = help.getBoundingClientRect(), bb = bar.getBoundingClientRect();
  const b = document.getElementById('btnReset').getBoundingClientRect();
  const hits = [[b.left + b.width / 2, b.top + b.height / 2], [bb.left + 60, bb.top + bb.height / 2]];
  return hb.top >= bb.bottom - 0.5 && hits.every(([x, y]) => { const el = document.elementFromPoint(x, y); return !!el && bar.contains(el); });
}));
let bad = await fits(page);
check('every panel stays inside the phone screen', bad.length === 0, bad.join(' | '));
let badBar = await barButtons(page);
check('every title-bar button is reachable on the phone screen', badBar.length === 0, badBar.join(' | '));
const cGuide = (await info()).coins;
await page.tap('#helpGo');
check('开始养鱼 closes the help', !(await page.evaluate(() => document.getElementById('help').classList.contains('show'))));
// a brand new tank starts the four-step rookie guide; it fits the phone and can be skipped
await sleep(250);
bad = await fits(page);
const coach0 = await page.evaluate(() => { const c = document.getElementById('coach'); return { open: c.classList.contains('show'), text: c.textContent }; });
check('the four-step rookie guide appears on a new phone tank and fits the screen', bad.length === 0 && coach0.open && /1\/4/.test(coach0.text) && /放鱼/.test(coach0.text), `${JSON.stringify(coach0)} ${bad.join(' | ')}`);
await page.tap('#coachSkip');
await sleep(200);
check('跳过 closes the guide without paying coins', await page.evaluate((c) => !document.getElementById('coach').classList.contains('show') && window.__tank.state.guideDone === true && window.__tank.state.coins === c, cGuide));

// ── feed by tapping
await page.tap('#modes [data-mode="feed"]');
check('a tap switches to 喂食', (await info()).mode === 'feed');
await page.touchscreen.tap(195, 400);
await sleep(250);
const food0 = (await info()).food;
check('a tap drops food', food0 > 0, `pellets=${food0}`);
await page.waitForFunction((n) => window.__tank.info().food < n, { timeout: 40000 }, food0);
check('fish eat the food', true);

// ── buy a fish by tapping (today's goals are settled first so the coin arithmetic is exact)
await page.evaluate(() => { const g = window.__tank.goals; for (const it of g.describe().items) if (!it.done) g.bump(it.kind, 99); });
await sleep(2200);
const purse = (await info()).coins;
await page.tap('#modes [data-mode="fish"]');
const pal = await page.evaluate(() => [...document.querySelectorAll('#palette [data-fish]')].map((b) => b.querySelector('.coin').textContent));
check('the palette lists the ordinary species with their price', pal.length === 12 && pal.every((c) => Number(c) > 0), JSON.stringify(pal));
await page.tap('#palette [data-fish="gold"]');
await page.touchscreen.tap(290, 400);
await sleep(300);
a = await info();
const newest = await page.evaluate(() => { const t = window.__tank, f = t.fish[t.fish.length - 1]; return { sp: f.sp.id, sel: t.state.sel === f }; });
check('a tap buys and places the chosen fish', a.fish === 2 && newest.sp === 'gold' && newest.sel && a.coins === purse - 30 + CODEX_SP, `${JSON.stringify(newest)} coins ${purse} -> ${a.coins}`);
bad = await fits(page);
check('the palette fits next to the tank', bad.length === 0, bad.join(' | '));

// ── decorations: buy, rotate with the on-screen button, sell
await page.evaluate(() => window.__tank.earn(1000));
await page.tap('#modes [data-mode="decor"]');
await page.tap('#palette [data-decor="kelp"]');
const spot = await findSpot();
check('the test finds an empty patch of floor', !!spot, JSON.stringify(spot));
const cBefore = (await info()).coins;
await page.touchscreen.tap(spot[0], spot[1]);
await sleep(300);
a = await info();
check('a tap on the floor buys and places the chosen decoration', a.decor === 1 && a.sel === 'decor' && a.coins === cBefore - 40 + CODEX_DECOR, JSON.stringify(a));
const sheet = await page.evaluate(() => {
  const r = document.getElementById('info').getBoundingClientRect(), m = document.getElementById('modes').getBoundingClientRect();
  return { left: r.left, right: r.right, bottom: r.bottom, modesTop: m.top, W: innerWidth };
});
check('the info card becomes a bottom sheet above the mode bar',
  sheet.left <= 12 && sheet.right >= sheet.W - 12 && sheet.bottom <= sheet.modesTop + 0.5, JSON.stringify(sheet));
bad = await fits(page);
check('the info card stays inside the phone screen', bad.length === 0, bad.join(' | '));
const rot0 = await page.evaluate(() => window.__tank.state.sel.rot);
await page.tap('#info [data-act="rotL"]');
check('⟲ rotates the selected decoration', (await page.evaluate(() => window.__tank.state.sel.rot)) !== rot0);
await page.tap('#info [data-act="bigger"]');
check('＋ enlarges the selected decoration', (await page.evaluate(() => window.__tank.state.sel.scale)) > 1);
const cSell = (await info()).coins;
await page.tap('#info [data-act="sellDecor"]');
await sleep(150);
const midDecor = (await info()).decor;
await page.tap('#info [data-act="sellDecor"]');
await sleep(250);
a = await info();
check('卖出 asks for a second tap and then refunds half', midDecor === 1 && a.decor === 0 && a.coins === cSell + 20, `${cSell} -> ${a.coins}`);
// 1.7/1.8 手机上的装饰面板也有小黄鸭、霓虹皮球和八音盒
const toyMobile = await page.evaluate(() => {
  const b = document.querySelector('#palette [data-decor="duck"]'), bl = document.querySelector('#palette [data-decor="ball"]'), mu = document.querySelector('#palette [data-decor="music"]');
  return { n: document.querySelectorAll('#palette [data-decor]').length, duck: b ? b.querySelector('.fx').textContent : '', ball: !!bl, music: mu ? mu.querySelector('.fx').textContent : '', scenes: document.querySelectorAll('#palette .sc').length };
});
check('the phone palette lists the duck, the neon ball and the music box and the toy corner', toyMobile.n === 15 && /只漂在水面/.test(toyMobile.duck) && toyMobile.ball && /旋律/.test(toyMobile.music) && toyMobile.scenes === 4, JSON.stringify(toyMobile));
// 手机标题栏的 ✦ 光点笔按钮：点一下拿起、再点放下
await page.tap('#btnLure');
await sleep(180);
const lureM1 = await page.evaluate(() => ({ lure: window.__tank.state.lure, on: document.getElementById('btnLure').classList.contains('on'), toast: document.getElementById('toast').textContent }));
await page.tap('#btnLure');
await sleep(180);
const lureM2 = await page.evaluate(() => ({ lure: window.__tank.state.lure, on: document.getElementById('btnLure').classList.contains('on') }));
check('the ✦ button in the phone title bar picks up and puts down the lure pen', lureM1.lure && lureM1.on && /光点笔/.test(lureM1.toast) && !lureM2.lure && !lureM2.on, JSON.stringify({ lureM1, lureM2 }));
await page.tap('#modes [data-mode="view"]');
await sleep(100);

// ── view: one finger turns, two fingers zoom
await page.tap('#modes [data-mode="view"]');
await page.tap('#info .x').catch(() => {});
const c0 = await cam();
await swipe(200, 300, 290, 330);
await sleep(250);
const c1 = await cam();
check('a one-finger drag turns the view', Math.abs(c1.az - c0.az) > 0.05, `az ${c0.az.toFixed(2)} -> ${c1.az.toFixed(2)}`);
await touch('touchStart', [[150, 420, 1]]);
await touch('touchStart', [[150, 420, 1], [250, 420, 2]]);
for (let i = 1; i <= 6; i++) { await touch('touchMove', [[150 - i * 5, 420, 1], [250 + i * 5, 420, 2]]); await sleep(30); }
await touch('touchEnd', []);
await sleep(250);
const c2 = await cam();
check('spreading two fingers zooms in', c2.zoom < c1.zoom - 0.05, `zoom ${c1.zoom.toFixed(3)} -> ${c2.zoom.toFixed(3)}`);
await touch('touchStart', [[110, 420, 1]]);
await touch('touchStart', [[110, 420, 1], [290, 420, 2]]);
for (let i = 1; i <= 6; i++) { await touch('touchMove', [[110 + i * 5, 420, 1], [290 - i * 5, 420, 2]]); await sleep(30); }
await touch('touchEnd', []);
await sleep(250);
const c3 = await cam();
check('pinching two fingers zooms out again', c3.zoom > c2.zoom + 0.05, `zoom ${c2.zoom.toFixed(3)} -> ${c3.zoom.toFixed(3)}`);

// ── the touch stand-ins for the keyboard shortcuts
await page.tap('#btnReset');
await sleep(150);
const c4 = await cam();
check('the 复位视角 button resets the view', Math.abs(c4.az - 0.3) < 0.01 && Math.abs(c4.zoom - 1) < 0.01, JSON.stringify(c4));
await page.tap('#btnFeed');
await sleep(200);
check('the 随机投喂 button drops food', (await info()).food > 0);
await page.tap('#btnHide');
check('the 隐藏界面 button hides the interface', await page.evaluate(() => document.body.classList.contains('clean')));
await page.tap('#peek');
check('◈ brings the interface back', !(await page.evaluate(() => document.body.classList.contains('clean'))));

// ── 逗鱼 keeps attracting after the finger lifts
await page.tap('#modes [data-mode="play"]');
await touch('touchStart', [[200, 400, 1]]);
await touch('touchMove', [[215, 415, 1]]);
await sleep(400);
const during = await page.evaluate(() => window.__tank.attractor.active);
await touch('touchEnd', []);
await sleep(400);
const after = await page.evaluate(() => window.__tank.attractor.active);
check('逗鱼 attracts while touching and keeps the spot afterwards', during && after, `${during} -> ${after}`);

// ── 灵性互动和小游戏在手机上也能玩：点碰亮泡泡、敲缸
const pb0 = await page.evaluate(() => {
  const t = window.__tank, cv = t.renderer.domElement;
  t.goals.checkAch({ fish: t.fish.length, decor: t.decor.length });     // 先把到点的里程碑结掉，金币差额才只来自这一下点按
  // 先把鱼挪到缸的另一边：泡泡在缸底，要是有鱼正好游在前面，点到鱼就不算戳泡泡了（这是对的，所以测试里让开）
  for (const f of t.fish) { f.x = 3.6; f.y = 4.6; f.z = -1.8; f.gx = 3.6; f.gy = 4.6; f.gz = -1.8; f.retarget = 99; f.act = null; f.target = null; f.greetT = 0; f.cuddleT = 0; }
  const c0 = t.state.coins;
  // 泡泡的落点和大小是随机的：偶尔一簇恰好落到屏幕边缘或被底部条挡住。
  // 依次试几处（从前往后各不相同），找到一颗能点到的就行。
  for (const [cx, cz] of [[-1.5, 0.5], [0, 0.4], [-0.8, -0.3], [0.9, 0.5], [-0.4, 1.0], [0.4, -0.8]]) {
    t.resetPlay();
    const id = t.fx.spawnPop(cx, cz, 3, t.playCfg);
    t.play.cluster = { id, total: 3, popped: 0, x: cx, z: cz };
    for (const b of t.fx.pops) {
      if (b.dead) continue;
      const s = t.screenOf({ x: b.x, y: b.y, z: b.z, kind: 'fish' });
      if (s[0] < 30 || s[0] > innerWidth - 30 || s[1] < 110 || s[1] > innerHeight - 150) continue;
      if (document.elementFromPoint(s[0], s[1]) !== cv) continue;
      if (t.pickFish(s[0], s[1]) || t.pickDecor(s[0], s[1])) continue;
      return { c0, sx: s[0], sy: s[1] };
    }
  }
  return { c0, sx: null };
});
if (pb0.sx !== null) await page.touchscreen.tap(pb0.sx, pb0.sy);
await sleep(200);
const pb1 = await page.evaluate((c0) => { const t = window.__tank; return { coins: t.state.coins - c0, left: t.fx.pops.filter((b) => !b.dead).length }; }, pb0.c0);
check('a tap pops a bright bubble on the phone', pb0.sx !== null && pb1.coins === 1 && pb1.left === 2, JSON.stringify({ sx: pb0.sx, ...pb1 }));
await page.evaluate(() => window.__tank.resetPlay());
const ps = await findSpot();
await page.touchscreen.tap(ps[0], ps[1]);
await sleep(150);
const poked = await page.evaluate(() => { const t = window.__tank; return { set: t.poke.until > t.state.time, mode: t.state.mode }; });
check('tapping the empty water on the phone calls the fish over', poked.set && poked.mode === 'play', JSON.stringify(poked));

// ── the panels added for the new gameplay on a phone screen
await page.tap('#btnGoals');
await sleep(200);
bad = await fits(page);
const gcount = await page.evaluate(() => ({ items: document.querySelectorAll('#goals .gitem').length, ach: document.querySelectorAll('#goals .ach').length }));
check('the 今日目标 panel fits the phone screen and lists three goals and twelve milestones', bad.length === 0 && gcount.items === 3 && gcount.ach === 12, `${JSON.stringify(gcount)} ${bad.join(' | ')}`);
const hintLine = await page.evaluate(() => {
  const t = window.__tank; t.ui.setHint(t.nextHint());
  return { dom: document.querySelector('#goals .hintline span')?.textContent || '', want: t.nextHint() };
});
check('the 下一步 line is shown on the phone', hintLine.dom === hintLine.want && hintLine.dom.length > 0, JSON.stringify(hintLine));
await page.tap('#btnShop');
await sleep(250);
bad = await fits(page);
const shop0 = await page.evaluate(() => ({ offers: document.querySelectorAll('#shop .offer').length, rare: window.__tank.shopData().offers.filter((o) => o.rarity > 0).length }));
check('the 鱼店 fits the phone screen and lists three daily specials', bad.length === 0 && shop0.offers === 3 && shop0.rare >= 1, `${JSON.stringify(shop0)} ${bad.join(' | ')}`);
await page.evaluate(() => window.__tank.earn(3000));
const fishBefore = (await info()).fish;
await page.tap('#shop .offer');
await sleep(350);
const shop1 = await page.evaluate(() => ({ offers: document.querySelectorAll('#shop .offer').length, fish: window.__tank.fish.length, coins: window.__tank.state.coins }));
check('a tap on a special offer buys that fish', shop1.offers === 2 && shop1.fish === fishBefore + 1, JSON.stringify(shop1));
// 小零食 on the phone
bad = await fits(page);
const treatsPhone = await page.evaluate(() => ({ n: document.querySelectorAll('#shop .treat').length, left: window.__tank.shopData().treats.map((x) => x.left) }));
await page.tap('#shop [data-treat="rainbow"]');
await sleep(300);
const treatBought = await page.evaluate(() => { const t = window.__tank, b = document.querySelector('#shop [data-treat="rainbow"]'); return { bought: !!t.state.treats.rainbow, disabled: !!b.disabled, left: t.shopData().treats.map((x) => x.left) }; });
check('the 鱼店 treats fit the phone screen and a tap buys one', bad.length === 0 && treatsPhone.n === 3 && treatsPhone.left.every((n) => n === 1)
  && treatBought.bought && treatBought.disabled && treatBought.left.join() === '0,1,1', `${JSON.stringify({ treatsPhone, treatBought })} ${bad.join(' | ')}`);
await page.evaluate(() => window.__tank.previewAll());
await page.tap('#btnCodex');
await sleep(300);
bad = await fits(page);
const codex = await page.evaluate(() => {
  const d = window.__tank.codexData();
  const cards = [...document.querySelectorAll('#codex .cx-card')];
  return {
    secs: document.querySelectorAll('#codex .sec').length,
    got: cards.filter((c) => c.classList.contains('got')).length,
    want: d.sp.filter((x) => x.got).length + d.decor.filter((x) => x.got).length + d.mut.filter((x) => x.got).length + (d.combo || []).filter((x) => x.got).length,
    cards: cards.length, imgs: document.querySelectorAll('#codex .cx-card .thumb img').length,
    rars: document.querySelectorAll('#codex .cx-card .rar').length,
    lock: document.querySelectorAll('#codex .cxlock').length,
    sets: document.querySelectorAll('#codex .cxset').length,
    spoiler: /写实/.test(document.getElementById('codex').textContent),
    over: cards.filter((c) => c.getBoundingClientRect().right > innerWidth + 0.5).length,
  };
});
check('the 图鉴 shows card thumbnails, rarities and descriptions and fits the phone screen',
  bad.length === 0 && codex.secs === 4 && codex.got === codex.want && codex.cards === 65 && codex.imgs === 42 && codex.rars === 65 && codex.lock === 0 && codex.sets === 6 && !codex.spoiler && codex.over === 0,
  `${JSON.stringify(codex)} ${bad.join(' | ')}`);
// 图鉴的筛选和大图 on the phone
await page.tap('#cxFilter [data-cxf="got"]');
await sleep(200);
const cxGotPhone = await page.evaluate(() => ({ cards: document.querySelectorAll('#codex .cx-card').length, allGot: [...document.querySelectorAll('#codex .cx-card')].every((c) => c.classList.contains('got')) }));
check('the codex filter narrows the cards to 已发现 on the phone', cxGotPhone.cards === codex.got && cxGotPhone.cards > 0 && cxGotPhone.allGot, JSON.stringify(cxGotPhone));
await page.tap('#codex .cx-card.got');
await sleep(250);
bad = await fits(page);
const cxBigPhone = await page.evaluate(() => {
  const el = document.getElementById('cxBig');
  return { open: el.classList.contains('show'), img: !!el.querySelector('.bigart img'), how: (el.querySelector('.cxbhow') || {}).textContent || '', close: !!document.getElementById('cxBigX') };
});
check('the big codex plate fits the phone screen with its picture and hint', bad.length === 0 && cxBigPhone.open && cxBigPhone.img && /怎么遇到/.test(cxBigPhone.how) && cxBigPhone.close, `${JSON.stringify(cxBigPhone)} ${bad.join(' | ')}`);
await page.tap('#cxBigX');
await sleep(200);
const cxBigPhone2 = await page.evaluate(() => ({ big: document.getElementById('cxBig').classList.contains('show'), codex: document.getElementById('codex').classList.contains('show') }));
check('closing the big plate leaves the codex open on the phone', !cxBigPhone2.big && cxBigPhone2.codex, JSON.stringify(cxBigPhone2));
await page.tap('#cxFilter [data-cxf="all"]');
await sleep(150);
await page.tap('#btnRoster');
await sleep(200);
bad = await fits(page);
const rcount = await page.evaluate(() => document.querySelectorAll('#roster .rrow').length);
check('the 名册 fits the phone screen and lists every fish', bad.length === 0 && rcount === (await info()).fish, `${rcount} rows ${bad.join(' | ')}`);
await page.tap('#roster .rrow');
await sleep(250);
check('tapping a roster row makes the camera follow that fish', await page.evaluate(() => !!window.__tank.cam.follow));
await page.tap('#btnRoster');                     // the info card steps aside while a panel is open
await sleep(200);
bad = await fits(page);
const cardRows = await page.evaluate(() => ({
  rows: document.querySelectorAll('#iTrait .tl').length,
  text: document.getElementById('iTrait')?.textContent || '',
  price: document.getElementById('iPrice')?.textContent || '',
  pet: document.getElementById('iPet')?.textContent || '',
}));
check('the fish card with its new rows fits the phone screen', bad.length === 0 && cardRows.rows >= 3 && /基础 \d+/.test(cardRows.price) && /外观/.test(cardRows.text) && /基因/.test(cardRows.text), `${JSON.stringify({ ...cardRows, text: cardRows.text.slice(0, 100) })} ${bad.join(' | ')}`);
// 锁定 / 解锁 on the phone
await page.tap('#info [data-act="lock"]');
await sleep(200);
const lockPhone = await page.evaluate(() => ({ locked: !!window.__tank.state.sel.locked, btn: document.getElementById('iLock').textContent, disabled: document.getElementById('iSell').disabled }));
await page.tap('#info [data-act="lock"]');
await sleep(200);
const lockOff = await page.evaluate(() => ({ locked: !!window.__tank.state.sel.locked, disabled: document.getElementById('iSell').disabled }));
check('锁定 on the fish card locks and unlocks the fish on the phone', lockPhone.locked && lockPhone.btn === '已锁定' && lockPhone.disabled && !lockOff.locked && !lockOff.disabled, JSON.stringify({ lockPhone, lockOff }));
await page.tap('#info [data-act="sell"]');
await sleep(150);
await page.tap('#info [data-act="sell"]');
await sleep(250);
check('卖出 on the fish card asks for a second tap and sells it', (await info()).fish === rcount - 1, `fish ${rcount} -> ${(await info()).fish}`);
// 买回：the fish just sold waits in the shop at the same price, with a refresh countdown
// 先把会在每秒 tick 里结算的今日目标 / 里程碑结掉，免得那笔奖励混进买回的金币差额里
await page.evaluate(() => { const t = window.__tank; t.goals.setState('full', true); t.goals.checkAch({ fish: t.fish.length, decor: t.decor.length }); });
await sleep(150);
const bbPhone0 = await page.evaluate(() => { const t = window.__tank; return { fish: t.fish.length, coins: t.state.coins, price: t.state.buyback && t.state.buyback.price, name: t.state.buyback && t.state.buyback.name }; });
await page.tap('#btnShop');
await sleep(250);
bad = await fits(page);
const bbPhoneUi = await page.evaluate(() => { const b = document.querySelector('#shop [data-buyback]'), r = document.getElementById('shopReset'); return { has: !!b, text: b ? b.textContent : '', reset: r ? r.textContent : '', offers: document.querySelectorAll('#shop .offer').length }; });
check('the fish shop shows the refresh countdown and the fish just sold on the phone', bad.length === 0 && bbPhoneUi.has && /买回/.test(bbPhoneUi.text) && /刷新/.test(bbPhoneUi.reset) && bbPhoneUi.offers === 2, `${JSON.stringify(bbPhoneUi)} ${bad.join(' | ')}`);
await page.tap('#shop [data-buyback]');
await sleep(300);
const bbPhone1 = await page.evaluate(() => { const t = window.__tank; return { fish: t.fish.length, coins: t.state.coins, bb: t.state.buyback }; });
check('买回 brings the same fish back for the same price on the phone', bbPhone1.fish === bbPhone0.fish + 1 && bbPhone1.coins === bbPhone0.coins - bbPhone0.price && bbPhone1.bb === null, JSON.stringify({ bbPhone0, bbPhone1 }));
await page.evaluate(() => { const t = window.__tank; t.select(null); });
await page.tap('#shop .x').catch(() => {});
await sleep(150);

// ── the hook the Android back button calls
await page.tap('#btnSet');
const open = await page.evaluate(() => document.getElementById('settings').classList.contains('show'));
const seq = await page.evaluate(() => { const o = []; for (let i = 0; i < 5; i++) { const r = window.__tankBack(); o.push(r); if (!r) break; } return o; });
check('the back hook closes what is open, then reports nothing left', open && seq[0] === true && seq[seq.length - 1] === false, JSON.stringify(seq));
await page.tap('#btnSet');
await page.tap('#settings [data-act="export"]');
await sleep(200);
bad = await fits(page);
const dlgOpen = await page.evaluate(() => document.getElementById('dlg').classList.contains('show'));
check('the save dialog fits the phone screen', bad.length === 0 && dlgOpen, bad.join(' | '));
await page.tap('#dlg [data-act="dlgCancel"]');
await page.tap('#settings .x');
await page.tap('#info .x').catch(() => {});

// ── 2.0 水族乐队与寻宝 on the phone: both fit and work with a tap
await page.evaluate(() => { window.__tank.openBand(); });
await sleep(300);
bad = await fits(page);
const bandPhone0 = await page.evaluate(() => ({ open: document.getElementById('band').classList.contains('show'), cells: document.querySelectorAll('#band .bcell').length, rows: document.querySelectorAll('#band .brow').length, grid: window.__tank.bandData().grid[0][0] }));
await page.tap('#band .bcell[data-br="0"][data-bc="0"]');
await sleep(250);
const bandPhone1 = await page.evaluate(() => ({ g00: window.__tank.bandData().grid[0][0], on: document.querySelector('#band .bcell[data-br="0"][data-bc="0"]').classList.contains('on'), onN: document.querySelectorAll('#band .bcell.on').length, snap: window.__tank.snapshot().band[0][0] }));
await page.tap('#band .x');
await sleep(250);
const bandPhone2 = await page.evaluate(() => ({ open: document.getElementById('band').classList.contains('show') }));
check('2.0 the 水族乐队 panel fits the phone screen and tapping a beat toggles it',
  bad.length === 0 && bandPhone0.open && bandPhone0.cells === 32 && bandPhone0.rows === 4 && bandPhone0.grid === 1
  && bandPhone1.g00 === 0 && !bandPhone1.on && bandPhone1.onN > 0 && bandPhone1.snap === 0 && !bandPhone2.open,
  `${JSON.stringify({ bandPhone0, bandPhone1, bandPhone2 })} ${bad.join(' | ')}`);

await page.tap('#btnGoals');
await sleep(300);
bad = await fits(page);
const huntPhone0 = await page.evaluate(() => ({ open: document.getElementById('goals').classList.contains('show'), btn: (document.getElementById('goalsHunt') || {}).textContent || '' }));
await page.tap('#goalsHunt');
await sleep(300);
let bad2 = await fits(page);
const huntPhone1 = await page.evaluate(() => ({ hunt: window.__tank.hunt(), tip: document.getElementById('huntTip').classList.contains('show'), hunting: document.body.classList.contains('hunting'), btn: (document.getElementById('goalsHunt') || {}).textContent || '', drop: !!document.querySelector('#huntTip [data-act="huntDrop"]') }));
await page.tap('#huntTip [data-act="huntDrop"]');
await sleep(250);
const huntPhone2 = await page.evaluate(() => ({ hunt: window.__tank.hunt(), tip: document.getElementById('huntTip').classList.contains('show'), hunting: document.body.classList.contains('hunting'), btn: (document.getElementById('goalsHunt') || {}).textContent || '' }));
await page.tap('#goals .x');
await sleep(200);
check('2.0 寻宝 starts in the 今日目标 panel and stops from the banner on the phone, both fitting the screen',
  bad.length === 0 && bad2.length === 0 && huntPhone0.open && huntPhone0.btn === '开始寻宝'
  && !!huntPhone1.hunt && huntPhone1.tip && huntPhone1.hunting && huntPhone1.btn === '不找了' && huntPhone1.drop
  && huntPhone2.hunt === null && !huntPhone2.tip && !huntPhone2.hunting && huntPhone2.btn === '开始寻宝',
  `${JSON.stringify({ huntPhone0, huntPhone1, huntPhone2 })} ${bad.join(' | ')} ${bad2.join(' | ')}`);

// ── 留影 on the phone: hide the HUD, snap the tank, keep or leave
await page.tap('#btnPhoto');
await sleep(300);
bad = await fits(page);
const ph0 = await page.evaluate(() => ({ photo: window.__tank.info().photo, body: document.body.classList.contains('photo'), bar: document.getElementById('photoBar').getBoundingClientRect().width > 0, barFits: document.getElementById('photoBar').getBoundingClientRect().bottom <= innerHeight + 0.5 }));
check('留影 hides the interface and shows the photo bar on the phone', ph0.photo && ph0.body && ph0.bar && ph0.barFits && bad.length === 0, `${JSON.stringify(ph0)} ${bad.join(' | ')}`);
// 2.0 相框 / 贴纸 / 标题 on the phone: pick them, then tap the picture to stamp the sticker
await page.tap('#pfFrames [data-pf="polaroid"]');
await sleep(150);
await page.tap('#pfStickers [data-ps="heart"]');
await page.evaluate(() => { const el = document.getElementById('pfCapIn'); el.value = '手机留影'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await sleep(200);
await page.touchscreen.tap(195, 300);
await sleep(300);
bad = await fits(page);
const phStick = await page.evaluate(() => {
  const t = window.__tank, s = t.photoOverlayData().stickers;
  return { n: s.length, id: s[0] && s[0].id, sticks: document.querySelectorAll('#pfStickLayer .pfstick').length, count: document.getElementById('pfCount').textContent, cap: document.getElementById('pfCapText').textContent, frameCls: document.getElementById('photoFx').className, frame: t.photoToolState().frame, pick: t.photoToolState().pick, sel: !!t.state.sel, photo: t.state.photo };
});
check('2.0 the 留影 toolbar adds a frame, a sticker and a caption on the phone, and tapping the picture stamps the sticker',
  bad.length === 0 && phStick.n === 1 && phStick.id === 'heart' && phStick.sticks === 1 && phStick.count === '1/12' && phStick.cap === '手机留影' && /f-polaroid/.test(phStick.frameCls) && phStick.frame === 'polaroid' && phStick.pick === 'heart' && !phStick.sel && phStick.photo,
  `${JSON.stringify(phStick)} ${bad.join(' | ')}`);
await page.tap('#photoSnap');
await sleep(500);
bad = await fits(page);
const ph1 = await page.evaluate(() => {
  const s = document.getElementById('shot'), img = document.getElementById('shotImg'), r = img.getBoundingClientRect();
  return { open: s.classList.contains('show'), src: (img.getAttribute('src') || '').slice(0, 22), w: img.naturalWidth, imgFits: r.top >= -0.5 && r.bottom <= innerHeight + 0.5 && r.left >= -0.5 && r.right <= innerWidth + 0.5, save: !!document.getElementById('shotSave') };
});
check('拍照 on the phone captures the tank and shows the picture', ph1.open && ph1.src.startsWith('data:image/png') && ph1.w > 100 && ph1.imgFits && ph1.save && bad.length === 0, `${JSON.stringify(ph1)} ${bad.join(' | ')}`);
await page.tap('#shotAgain');
await sleep(200);
const ph2 = await page.evaluate(() => ({ shot: document.getElementById('shot').classList.contains('show'), photo: window.__tank.info().photo, bar: document.getElementById('photoBar').getBoundingClientRect().width > 0 }));
check('继续拍 closes the picture and stays in 留影', !ph2.shot && ph2.photo && ph2.bar, JSON.stringify(ph2));
await page.tap('#photoExit');
await sleep(200);
const ph3 = await page.evaluate(() => ({ photo: window.__tank.info().photo, body: document.body.classList.contains('photo'), bar: getComputedStyle(document.getElementById('bar')).display !== 'none' }));
check('退出留影 brings the interface back on the phone', !ph3.photo && !ph3.body && ph3.bar, JSON.stringify(ph3));

// ── the 回来啦 card and the save-safety buttons on a phone
const backCard = await page.evaluate(() => { window.__tank.applyOffline(3600, true); return window.__tank.ui.backOpen(); });
await sleep(350);                                    // the card eases in
const backBox = await page.evaluate(() => {
  const t = window.__tank;
  const r = document.getElementById('back').getBoundingClientRect(), m = document.getElementById('modes').getBoundingClientRect();
  const out = { lines: document.querySelectorAll('#backList li').length, left: r.left, right: r.right, top: r.top, bottom: r.bottom, modesTop: m.top, W: innerWidth };
  t.ui.hideBack();
  return out;
});
check('the 回来啦 card fits the phone screen and leaves the mode bar alone',
  backCard && backBox.lines >= 3 && backBox.left >= 0 && backBox.right <= backBox.W && backBox.top >= 40 && backBox.bottom <= backBox.modesTop, JSON.stringify(backBox));
await page.tap('#btnSet');
const setBtns = await page.evaluate(() => [...document.querySelectorAll('#settings .btns button')].map((b) => ({ act: b.dataset.act, disabled: b.disabled, w: Math.round(b.getBoundingClientRect().width) })));
bad = await fits(page);
check('the settings panel with its save buttons fits the phone screen', bad.length === 0 && setBtns.some((b) => b.act === 'restore') && setBtns.some((b) => b.act === 'export') && setBtns.every((b) => b.w > 40), `${JSON.stringify(setBtns)} ${bad.join(' | ')}`);
// 2.0 夜晚开关和节日主题 on the phone
const set20 = await page.evaluate(() => ({
  night: [...document.querySelectorAll('#settings [data-k="night"]')].map((b) => b.dataset.v), nightOn: (document.querySelector('#settings [data-k="night"].on') || { dataset: {} }).dataset.v || '',
  themes: [...document.querySelectorAll('#settings [data-k="theme"]')].map((b) => b.dataset.v), themeOn: (document.querySelector('#settings [data-k="theme"].on') || { dataset: {} }).dataset.v || '',
  nightW: Math.max(...[...document.querySelectorAll('#settings [data-k="night"]')].map((b) => b.getBoundingClientRect().width)),
}));
check('the 夜晚 switch and the festival themes are in the phone settings', set20.night.join() === 'auto,on,off' && set20.nightOn === 'auto' && set20.themes.includes('spring') && set20.themes.includes('moon') && set20.themes.includes('snow') && set20.themeOn === 'neon' && set20.nightW > 30, JSON.stringify(set20));
// 音量滑杆、环境音开关和「关于」 on the phone
const set15 = await page.evaluate(() => {
  const v = document.getElementById('setVol'), about = document.getElementById('setAbout');
  const vr = v ? v.getBoundingClientRect() : null, ar = about ? about.getBoundingClientRect() : null;
  return { vol: !!v, volW: vr ? vr.width : 0, about: about ? about.textContent : '', aboutW: ar ? ar.right <= innerWidth + 0.5 && ar.left >= -0.5 : false, W: innerWidth };
});
check('settings shows the volume slider and the 关于 block on the phone', set15.vol && set15.volW > 40 && /v2\.5/.test(set15.about) && !/新增|调整|调优|美化/.test(set15.about) && !/写实/.test(set15.about) && /图鉴 鱼 \d+\/35/.test(set15.about) && /装饰 \d+\/15/.test(set15.about) && /存档/.test(set15.about) && set15.aboutW, JSON.stringify(set15));
await page.evaluate(() => { const v = document.getElementById('setVol'); v.value = '30'; v.dispatchEvent(new Event('input', { bubbles: true })); });
await sleep(150);
const volPhone = await page.evaluate(() => ({ vol: window.__tank.audio().vol, label: document.getElementById('setVolV').textContent }));
check('dragging the volume slider changes the volume live on the phone', Math.abs(volPhone.vol - 0.3) < 1e-6 && volPhone.label === '30%', JSON.stringify(volPhone));
await page.tap('#settings [data-k="ambient"][data-v="false"]');
await sleep(150);
const ambPhone = await page.evaluate(() => ({ amb: window.__tank.audio().ambient, segOn: document.querySelector('#settings [data-k="ambient"][data-v="false"]').classList.contains('on') }));
check('the 环境音 switch turns the ambience off on the phone', ambPhone.amb === false && ambPhone.segOn, JSON.stringify(ambPhone));
await page.tap('#settings [data-k="ambient"][data-v="true"]');
await sleep(120);
check('the 环境音 switch turns it back on', await page.evaluate(() => window.__tank.audio().ambient === true));
await page.tap('#settings .x');
await sleep(150);
// 鱼缸日报 on the phone
await page.evaluate(() => window.__tank.logEvent('手机日报'));
await page.tap('#btnSet');
await sleep(250);
await page.tap('#settings [data-act="diary"]');
await sleep(300);
bad = await fits(page);
const diaryPhone = await page.evaluate(() => {
  const d = document.getElementById('diary');
  return { open: d.classList.contains('show'), setOpen: document.getElementById('settings').classList.contains('show'), rows: d.querySelectorAll('.drow').length, bios: d.querySelectorAll('.bio').length, fish: window.__tank.fish.length, text: d.textContent };
});
check('the 鱼缸日报 opens from settings on the phone and fits the screen',
  bad.length === 0 && diaryPhone.open && !diaryPhone.setOpen && diaryPhone.rows >= 1 && diaryPhone.bios === diaryPhone.fish && /手机日报/.test(diaryPhone.text),
  `${JSON.stringify({ ...diaryPhone, text: diaryPhone.text.slice(0, 80) })} ${bad.join(' | ')}`);
await page.tap('#diary .x');
await sleep(200);
await page.screenshot({ path: path.join(out, 'mobile-portrait.png') });

// ── landscape phone, inside the Android shell (user agent tag) ───────────────
const ctx = await browser.createBrowserContext();
const land = await ctx.newPage();
watch(land);
await land.setViewport({ width: 844, height: 390, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
await land.setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36 CyberTankApp/1.0');
await land.goto(url, { waitUntil: 'load' });
await ready(land);
await sleep(1600);
check('the shell is recognised and the browser fullscreen button hidden', await land.evaluate(() =>
  document.body.classList.contains('app') && getComputedStyle(document.getElementById('btnFull')).display === 'none'));
check('help opens in landscape too', await land.evaluate(() => document.getElementById('help').classList.contains('show')));
await land.tap('#helpGo');
await sleep(250);
bad = await fits(land);
const landCoach = await land.evaluate(() => { const c = document.getElementById('coach'); const r = c.getBoundingClientRect(); return { open: c.classList.contains('show'), top: r.top, bottom: r.bottom, H: innerHeight }; });
check('the rookie guide fits the landscape screen too', bad.length === 0 && landCoach.open && landCoach.top >= 0 && landCoach.bottom <= landCoach.H, `${JSON.stringify(landCoach)} ${bad.join(' | ')}`);
await land.tap('#coachSkip');
await sleep(150);
bad = await fits(land);
check('every panel stays inside the landscape screen', bad.length === 0, bad.join(' | '));
badBar = await barButtons(land);
check('every title-bar button is reachable on the landscape screen', badBar.length === 0, badBar.join(' | '));
await land.evaluate(() => window.__tank.openBand());
await sleep(300);
bad = await fits(land);
const landBand = await land.evaluate(() => { const el = document.getElementById('band'), r = el.getBoundingClientRect(); return { open: el.classList.contains('show'), cells: document.querySelectorAll('#band .bcell').length, rows: document.querySelectorAll('#band .brow').length, bottom: r.bottom, top: r.top, H: innerHeight }; });
check('the 2.0 水族乐队 panel fits the landscape screen', bad.length === 0 && landBand.open && landBand.cells === 32 && landBand.rows === 4 && landBand.top >= 0 && landBand.bottom <= landBand.H + 0.5, `${JSON.stringify(landBand)} ${bad.join(' | ')}`);
await land.tap('#band .x');
await sleep(200);
await land.tap('#modes [data-mode="feed"]');
await land.touchscreen.tap(420, 190);
await sleep(250);
check('a tap drops food in landscape', (await land.evaluate(() => window.__tank.info().food)) > 0);
await land.tap('#btnShop');
await sleep(250);
bad = await fits(land);
check('the 鱼店 fits the landscape screen', bad.length === 0 && (await land.evaluate(() => document.querySelectorAll('#shop .offer').length)) === 3, bad.join(' | '));
await land.evaluate(() => window.__tank.previewAll());
await land.tap('#btnCodex');
await sleep(300);
bad = await fits(land);
const landCodex = await land.evaluate(() => ({
  secs: document.querySelectorAll('#codex .sec').length,
  cards: document.querySelectorAll('#codex .cx-card').length,
  imgs: document.querySelectorAll('#codex .cx-card .thumb img').length,
  over: [...document.querySelectorAll('#codex .cx-card')].filter((c) => c.getBoundingClientRect().right > innerWidth + 0.5).length,
}));
check('the 图鉴 cards fit the landscape screen', bad.length === 0 && landCodex.secs === 4 && landCodex.cards === 65 && landCodex.imgs === 42 && landCodex.over === 0, `${JSON.stringify(landCodex)} ${bad.join(' | ')}`);
await land.tap('#codex .cx-card.got');
await sleep(250);
bad = await fits(land);
const landBig = await land.evaluate(() => { const el = document.getElementById('cxBig'); const r = el.querySelector('.box').getBoundingClientRect(); return { open: el.classList.contains('show'), boxTop: r.top, boxBottom: r.bottom, H: innerHeight }; });
check('the big codex plate fits the landscape screen', bad.length === 0 && landBig.open && landBig.boxTop >= -0.5 && landBig.boxBottom <= landBig.H + 0.5, `${JSON.stringify(landBig)} ${bad.join(' | ')}`);
await land.tap('#cxBigX');
await sleep(150);
await land.screenshot({ path: path.join(out, 'mobile-landscape.png') });

check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(results.every(Boolean) ? 'ALL PASS' : 'SOME FAILED');
await browser.close();
process.exit(results.every(Boolean) ? 0 : 1);
