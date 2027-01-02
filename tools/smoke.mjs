// Interaction smoke test of the delivered page exactly as a user opens it (no test
// flag, real animation loop): real mouse and keyboard events drive every mode.
//   node tools/smoke.mjs [--out shots]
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
  args: ['--no-sandbox', '--window-size=960,680', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--hide-scrollbars'],
});
const page = await browser.newPage();
await page.setViewport({ width: 960, height: 680, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));

const url = pathToFileURL(path.join(root, 'dist/cyber-tank.html')).href;
const ready = () => page.waitForFunction('window.__tank && window.__tank.ready', { timeout: 60000 });
await page.goto(url, { waitUntil: 'load' });               // the temporary profile has no save file yet
await ready();
const info = () => page.evaluate(() => window.__tank.info());
const growth = () => page.evaluate(() => window.__tank.fish.reduce((s, f) => s + f.growth, 0));
const toastText = () => page.evaluate(() => document.getElementById('toast').textContent);
// an empty patch of floor: on the canvas, nothing under the cursor, clear of every prop
const findSpot = () => page.evaluate(() => {
  const t = window.__tank, cv = t.renderer.domElement;
  for (let y = 450; y <= 560; y += 10) for (let x = 250; x <= 720; x += 20) {
    if (document.elementFromPoint(x, y) !== cv || t.pickDecor(x, y) || t.pickFish(x, y)) continue;
    const [fx, , fz] = t.probe(x, y).floor;
    if (Math.abs(fx) > 3.6 || Math.abs(fz) > 1.9) continue;
    if (t.decor.some((d) => Math.hypot(d.x - fx, d.z - fz) < d.r + 0.9)) continue;
    return [x, y];
  }
  return null;
});

// ── first launch: a bare tank, one free fry and enough coins for a first decoration
await sleep(1600);
let a = await info();
const fullPaid = await page.evaluate(() => window.__tank.goals.describe().items.some((i) => i.kind === 'full' && i.done));
check('a new tank starts bare: one free fry, no decorations, 60 coins', a.fish === 1 && a.decor === 0 && a.eggs === 0 && a.coins === 60 + (fullPaid ? 15 : 0),
  `${JSON.stringify(a)} (the "nobody is hungry" goal pays ${fullPaid ? 15 : 0} at once)`);
check('the title bar shows the coins', (await page.evaluate(() => document.getElementById('stCoins').textContent)) === String(a.coins));
check('the fish shop has three daily specials', (await page.evaluate(() => window.__tank.shopData().offers.length)) === 3);
check('boot veil fades out', (await page.evaluate(() => +getComputedStyle(document.getElementById('veil')).opacity)) < 0.05);
check('help opens on the first launch', await page.evaluate(() => document.getElementById('help').classList.contains('show')));
const helpText = await page.evaluate(() => document.getElementById('help').textContent);
check('the help explains coins, the shop and the codex', /金币/.test(helpText) && /鱼店/.test(helpText) && /图鉴/.test(helpText) && /玩具角落/.test(helpText) && /小黄鸭/.test(helpText));
// The window shell is driven through the title bar, so the help overlay must not swallow it:
// with the panel open, a press on the pin button and on the drag area must still reach #bar.
// The shell adds body.host (pin/min/close visible), so reproduce that layout for the measurement.
check('the help panel leaves the title bar usable', await page.evaluate(() => {
  document.body.classList.add('host');
  const help = document.getElementById('help'), bar = document.getElementById('bar');
  const hb = help.getBoundingClientRect(), bb = bar.getBoundingClientRect();
  const pin = document.getElementById('btnPin').getBoundingClientRect();
  const hits = [[pin.left + pin.width / 2, pin.top + pin.height / 2], [bb.left + 220, bb.top + bb.height / 2]];
  const ok = hb.top >= bb.bottom - 0.5
    && hits.every(([x, y]) => { const el = document.elementFromPoint(x, y); return !!el && bar.contains(el); });
  document.body.classList.remove('host');
  return ok;
}));
await page.click('#helpGo');
check('开始养鱼 closes the help', !(await page.evaluate(() => document.getElementById('help').classList.contains('show'))));
// closing the first-launch help starts the four-step rookie guide; skip it here so it does not
// move the purse while the coin arithmetic below is exact (the full guide is checked at the end)
await sleep(150);
const coach0 = await page.evaluate(() => { const c = document.getElementById('coach'); return { open: c.classList.contains('show'), text: c.textContent }; });
check('closing the first-launch help starts the four-step rookie guide', coach0.open && /放鱼/.test(coach0.text) && /1\/4/.test(coach0.text), JSON.stringify(coach0));
await page.click('#coachSkip');
await sleep(150);
const coach1 = await page.evaluate(() => ({ open: document.getElementById('coach').classList.contains('show'), done: window.__tank.state.guideDone, step: window.__tank.guideStep(), coins: window.__tank.state.coins }));
check('跳过 closes the guide and pays nothing', !coach1.open && coach1.done && coach1.step === -1 && coach1.coins === a.coins, JSON.stringify(coach1));

// ── buying a fish costs coins
// Today's goals can pay out in the middle of a purchase, which would make exact coin arithmetic
// impossible, so they are all finished first (through the same hook the game uses). From here on
// a purchase moves the purse by exactly its price and the codex reward.
await page.evaluate(() => { const g = window.__tank.goals; for (const it of g.describe().items) if (!it.done) g.bump(it.kind, 99); });
await sleep(2200);                                   // let the once-a-second tick award the milestones
const purse = (await info()).coins;
await page.click('#modes [data-mode="fish"]');
check('mode button switches to 放鱼', (await info()).mode === 'fish');
const pal = await page.evaluate(() => [...document.querySelectorAll('#palette [data-fish]')].map((b) => ({ id: b.dataset.fish, coin: b.querySelector('.coin').textContent })));
check('the palette lists the ordinary species with their price', pal.length === 12 && pal.every((p) => Number(p.coin) > 0), JSON.stringify(pal));
check('the new ordinary species is in the palette, the rare and epic ones are not',
  pal.some((p) => p.id === 'puffer' || p.id === 'candy' || p.id === 'goby' || p.id === 'disc') && !pal.some((p) => p.id === 'seahorse' || p.id === 'angler'), JSON.stringify(pal.map((p) => p.id)));
await page.click('#palette [data-fish="gold"]');
await page.mouse.click(480, 330);
await sleep(300);
a = await info();
const newest = await page.evaluate(() => { const t = window.__tank, f = t.fish[t.fish.length - 1]; return { sp: f.sp.id, sel: t.state.sel === f }; });
check('a click buys and places the chosen fish', a.fish === 2 && newest.sp === 'gold' && newest.sel, JSON.stringify(newest));
check('the price is charged and the codex pays for the new species', a.coins === purse - 30 + CODEX_SP, `coins ${purse} -> ${a.coins}`);
check('the coin counter follows', (await page.evaluate(() => document.getElementById('stCoins').textContent)) === String(a.coins));

// ── something you cannot afford says so instead of silently doing nothing
await page.keyboard.press('Digit4');
await page.click('#palette [data-decor="portal"]');
const spot0 = await findSpot();
check('the test finds an empty patch of floor', !!spot0, JSON.stringify(spot0));
await page.mouse.click(spot0[0], spot0[1]);
await sleep(300);
const poor = await page.evaluate(() => ({ decor: window.__tank.decor.length, coins: window.__tank.state.coins, toast: document.getElementById('toast').textContent }));
check('a decoration you cannot afford is refused with a reason', poor.decor === 0 && poor.coins === a.coins && /金币不够/.test(poor.toast), JSON.stringify(poor));

// ── decorations: buy, move, rotate, recolour, enlarge, sell
await page.evaluate(() => window.__tank.earn(1000));
await page.click('#palette [data-decor="kelp"]');
const spot = await findSpot();
const cBefore = (await info()).coins;
await page.mouse.click(spot[0], spot[1]);
await sleep(300);
a = await info();
check('a click on the floor buys and places the chosen decoration', a.decor === 1 && a.sel === 'decor' && a.coins === cBefore - 40 + CODEX_DECOR, JSON.stringify(a));
const dec = await page.evaluate(() => { const t = window.__tank, it = t.state.sel, s = t.screenOf(it); return { x: it.x, z: it.z, sx: s[0], sy: s[1], rot: it.rot, color: it.color, scale: it.scale }; });
// a fish that swims in front of the decoration wins the pick, so the grab can land on the fish;
// park any fish near that pixel before dragging (the product behaviour is deliberate)
await page.evaluate(() => {
  const t = window.__tank, s = t.screenOf(t.state.sel);
  for (const f of t.fish) {
    const p = t.screenOf(f);
    if (Math.hypot(p[0] - s[0], p[1] - s[1]) < 120) { f.x = -4.2; f.y = 4.8; f.z = -2.2; }
  }
});
await page.mouse.move(dec.sx, dec.sy);
await page.mouse.down();
await page.mouse.move(dec.sx + 40, dec.sy + 10, { steps: 5 });
await page.mouse.move(dec.sx + 90, dec.sy + 20, { steps: 5 });
await page.mouse.up();
await sleep(200);
const dec2 = await page.evaluate(() => { const it = window.__tank.state.sel; return it ? { x: it.x, z: it.z, rot: it.rot } : null; });
check('dragging moves the decoration', dec2 && Math.abs(dec2.x - dec.x) > 0.3, `${dec.x.toFixed(2)} -> ${dec2 && dec2.x.toFixed(2)}`);
await page.mouse.wheel({ deltaY: 300 });
await sleep(150);
check('the wheel rotates the selected decoration', (await page.evaluate(() => window.__tank.state.sel.rot)) !== dec.rot);
await page.click('#info [data-act="recolor"]');
check('换色 cycles the decoration colour', (await page.evaluate(() => window.__tank.state.sel.color)) !== dec.color);
await page.click('#info [data-act="bigger"]');
check('＋ enlarges the decoration', (await page.evaluate(() => window.__tank.state.sel.scale)) > dec.scale);
const cSell0 = (await info()).coins;
await page.keyboard.press('Delete');
await sleep(200);
a = await info();
check('Del sells the selected decoration for half its price', a.decor === 0 && a.coins === cSell0 + 20, `${cSell0} -> ${a.coins}`);
await page.click('#palette [data-decor="coral"]');
const spot2 = await findSpot();
await page.mouse.click(spot2[0], spot2[1]);
await sleep(300);
const cSell1 = (await info()).coins;
await page.click('#info [data-act="sellDecor"]');
await sleep(150);
const midDecor = (await info()).decor;
await page.click('#info [data-act="sellDecor"]');
await sleep(200);
a = await info();
check('卖出 asks for a second click and then refunds half', midDecor === 1 && a.decor === 0 && a.coins === cSell1 + 40, `${cSell1} -> ${a.coins}`);

// ── feed
await page.keyboard.press('Digit2');
check('key 2 switches to 喂食', (await info()).mode === 'feed');
await page.mouse.click(500, 300);
await sleep(200);
const food0 = (await info()).food;
check('a click drops food', food0 > 0, `pellets=${food0}`);
const g0 = await growth();
await page.waitForFunction((n) => window.__tank.info().food < n, { timeout: 30000 }, food0);
const g1 = await growth();
check('fish race to the food and eat it', g1 > g0, `growth ${g0} -> ${g1}`);
await page.keyboard.press('KeyF');
await sleep(200);
check('F drops food at a random spot', (await info()).food > 0);

// ── fish card
await page.keyboard.press('Digit1');
const fp = await page.evaluate(() => { const t = window.__tank, f = t.fish[0], s = t.screenOf(f); return { sx: s[0], sy: s[1] }; });
await page.mouse.click(fp.sx, fp.sy);
await sleep(400);
let sel = await page.evaluate(() => { const s = window.__tank.state.sel; return s && s.kind === 'fish' ? { name: s.name, aff: s.affection, id: s.id } : null; });
check('clicking a fish selects it', !!sel, JSON.stringify(sel));
const card = await page.evaluate(() => ({ trait: document.getElementById('iTrait').textContent, rows: document.querySelectorAll('#iTrait .tl').length, leadDisabled: document.getElementById('iLead').disabled, sell: document.getElementById('iSell').textContent, coin: !!document.querySelector('#iSell .coin') }));
check('the card shows the personality, what the stage allows and the sell price',
  /性格/.test(card.trait) && /幼鱼/.test(card.trait) && card.rows >= 3 && card.leadDisabled === true && /卖出 \d+/.test(card.sell) && card.coin, JSON.stringify(card));
await page.click('#info [data-act="pet"]');
await sleep(100);
const aff1 = await page.evaluate(() => window.__tank.state.sel.affection);
check('抚摸 raises affection', aff1 > sel.aff, `${sel.aff} -> ${aff1}`);
await page.click('#iName');
await page.keyboard.down('Control');
await page.keyboard.press('KeyA');
await page.keyboard.up('Control');
await page.keyboard.type('测试鱼');
await page.keyboard.press('Enter');
const nm = await page.evaluate(() => window.__tank.state.sel.name);
check('the fish can be renamed', nm === '测试鱼', nm);
await page.click('#info [data-act="feedOne"]');
await sleep(150);
check('喂它 drops food next to the fish', (await info()).food > 0);

// ── play mode: the selected fish comes to the cursor
await sleep(1300);
await page.click('#info [data-act="pet"]');
await page.keyboard.press('Digit5');
const dist = () => page.evaluate(() => { const t = window.__tank, f = t.state.sel, at = t.attractor; return Math.hypot(f.x - at.x, f.y - at.y, f.z - at.z); });
// isolate the attractor from feeding, and park the fish a known distance away so the result does
// not depend on where the last random snack happened to leave it (or on its personality's radius)
await page.evaluate(() => {
  const t = window.__tank, f = t.state.sel;
  t.fx.food.length = 0;
  f.x = -2.6; f.y = 3.4; f.z = -1.2; f.target = null; f.scootT = 0; f.act = null; f.cuddleT = 0; f.greetT = 0; f.napT = 0; f.trickT = 0;
});
await page.mouse.move(480, 340);
await sleep(400);
const p0 = await dist();
await sleep(7000);
const p1 = await dist();
check('in 逗鱼 mode the fish swims to the cursor', p1 < p0 - 0.5, `distance ${p0.toFixed(2)} -> ${p1.toFixed(2)}`);

// ── the 逗鱼 gate used to need affection > 4, and one pet gives exactly 4: a fish nobody had
// petted twice ignored the cursor, which read as a broken mode
const rook = await page.evaluate(() => { const t = window.__tank; const f = t.addFish('gold', { x: -4.0, y: 4.6, z: -2.0 }); t.fx.food.length = 0; t.select(f); return { aff: f.affection }; });
check('a newly added fish has no affection yet', rook.aff === 0, JSON.stringify(rook));
await page.mouse.move(480, 340);
await sleep(400);
const q0 = await dist();
await sleep(8000);
const q1 = await dist();
check('a fish that was never petted still follows the cursor', q1 < q0 - 0.5, `distance ${q0.toFixed(2)} -> ${q1.toFixed(2)}`);

// ── feeding a tank where nobody is hungry explains itself
// A 贪吃 fish counts as hungry the moment its satiety decays below 100%, so a tank with one in it
// is never truly "nobody is hungry"; bring that threshold down to everyone else's for this step
await page.keyboard.press('Digit2');
await page.evaluate(() => {
  const t = window.__tank;
  t.fx.food.length = 0;
  for (const f of t.fish) {
    f.satiety = 100; f.cooldown = 0; f.target = null;
    if (f.trait && f.trait.full > 96) { f._full0 = f.trait; f.trait = { ...f.trait, full: 96 }; }
  }
  t.goals.checkAch({ fish: t.fish.length, decor: t.decor.length });     // 先把到点的里程碑发掉，别在这一秒里抢走提示
});
await page.mouse.click(500, 300);
await sleep(300);
const fullNote = await page.evaluate(() => { const el = document.getElementById('toast'); return { text: el.textContent, show: el.classList.contains('show') }; });
await page.evaluate(() => { for (const f of window.__tank.fish) if (f._full0) { f.trait = f._full0; delete f._full0; } });
check('feeding a full tank says so instead of looking broken', /不饿/.test(fullNote.text) && fullNote.show, JSON.stringify(fullNote));

// ── hungry notice
await page.keyboard.press('Digit1');
await page.evaluate(() => { window.__tank.fish[0].satiety = 5; });
await sleep(500);
const hungry = await page.evaluate(() => { const b = document.getElementById('stHungry'); return b.hidden ? '' : b.textContent; });
check('a hungry fish raises a notice', !!hungry, hungry);
await page.evaluate(() => { window.__tank.fx.food.length = 0; });
const f0 = (await info()).food;
await page.click('#stHungry');
await sleep(200);
check('the notice feeds them', (await info()).food > f0);

// ── daily goals and milestones
await page.keyboard.press('Digit1');
await page.click('#btnGoals');
const gl0 = await page.evaluate(() => ({
  open: document.getElementById('goals').classList.contains('show'),
  items: document.querySelectorAll('#goals .gitem').length,
  ach: document.querySelectorAll('#goals .ach').length,
  kinds: window.__tank.goals.describe().items.map((i) => i.kind),
}));
check('the 今日目标 panel shows three goals and twelve milestones', gl0.open && gl0.items === 3 && gl0.ach === 12, JSON.stringify(gl0));
check('today\'s goals are all things that can be done in a day', gl0.kinds.every((k) => ['feed', 'pet', 'fish', 'decor', 'full'].includes(k)), JSON.stringify(gl0.kinds));
// pick a goal that is still open: bumping one that was already finished by an earlier step announces nothing
const goalKind = await page.evaluate(() => {
  const g = window.__tank.goals;
  const open = () => g.describe().items.find((i) => !i.done && i.kind !== 'full');
  let it = open();
  if (!it) { g.reset(); it = open() || g.describe().items[0]; }
  return it.kind;
});
const gc0 = (await info()).coins;
await page.evaluate((k) => window.__tank.goals.bump(k, 99), goalKind);
await sleep(300);
const gl1 = await page.evaluate(() => ({
  done: window.__tank.goals.describe().done,
  marked: document.querySelectorAll('#goals .gitem.done').length,
  toast: document.getElementById('toast').textContent,
}));
const gc1 = (await info()).coins;
check('finishing a goal marks it, announces it and pays coins', gl1.done >= 1 && gl1.marked >= 1 && /目标完成|全部完成/.test(gl1.toast) && gc1 > gc0, `${JSON.stringify(gl1)} coins ${gc0} -> ${gc1}`);
await page.keyboard.press('Escape');
check('Esc closes the goals panel', !(await page.evaluate(() => document.getElementById('goals').classList.contains('show'))));

// ── roster and camera follow
await page.click('#btnRoster');
await sleep(300);
const r0 = await page.evaluate(() => ({
  open: document.getElementById('roster').classList.contains('show'),
  rows: document.querySelectorAll('#roster .rrow').length,
  fish: window.__tank.fish.length,
  trait: document.querySelector('#roster .rrow small').textContent,
}));
check('the 名册 lists every fish with its personality', r0.open && r0.rows === r0.fish && r0.trait.length > 0, JSON.stringify(r0));
const pickId = await page.evaluate(() => { const rows = [...document.querySelectorAll('#roster .rrow')]; return rows[rows.length - 1].dataset.id; });
await page.click(`#roster .rrow[data-id="${pickId}"]`);
await sleep(200);
const f1 = await page.evaluate((id) => { const t = window.__tank, f = t.fish.find((x) => x.id === id); return { sel: t.state.sel === f, follow: t.cam.follow === f }; }, pickId);
check('picking a fish in the roster selects it and follows it', f1.sel && f1.follow, JSON.stringify(f1));
await sleep(1800);
const gap = await page.evaluate((id) => { const t = window.__tank, f = t.fish.find((x) => x.id === id); return Math.hypot(t.cam.target.x - f.x, t.cam.target.y - f.y, t.cam.target.z - f.z); }, pickId);
check('the camera moves onto the followed fish', gap < 0.8, `camera target is ${gap.toFixed(2)} from the fish`);
await page.keyboard.press('Escape');
await page.click('#info [data-act="follow"]');
await sleep(150);
check('取消跟随 stops the camera following', !(await page.evaluate(() => !!window.__tank.cam.follow)));

// ── relationships: two fish that stay close become 伙伴
const pair = await page.evaluate(() => {
  const t = window.__tank;
  const a2 = t.addFish('koi', { x: 3.4, y: 2.4, z: 1.6, instant: true });
  const b2 = t.addFish('koi', { x: 3.9, y: 2.4, z: 1.6, instant: true });
  for (const f of t.fish) if (f !== a2 && f !== b2) { f.x = -4.2; f.y = 4.8; f.z = -2.2; f.gx = f.x; f.gy = f.y; f.gz = f.z; }
  a2.bondCand = b2.id; a2.bondT = 44.9;                      // the last tenth of a second of BOND.SECS
  return { a: a2.id, b: b2.id };
});
await sleep(700);
const bonded = await page.evaluate(({ a: ida, b: idb }) => {
  const t = window.__tank, fa = t.fish.find((f) => f.id === ida), fb = t.fish.find((f) => f.id === idb);
  return { bond: fa.bond === idb, partner: fa.partner === fb, toast: document.getElementById('toast').textContent };
}, pair);
check('two fish that stay close become 伙伴', bonded.bond && bonded.partner && /成了伙伴/.test(bonded.toast), JSON.stringify(bonded));

// ── 领航鱼: an adult leads, the young follow it and grow faster for it
const leadId = await page.evaluate(() => {
  const t = window.__tank;
  const adult = t.addFish('koi', { x: 0, y: 2.6, z: 0, gr: 50, instant: true });
  t.select(adult);
  return adult.id;
});
await sleep(400);
await page.click('#iLead');
await sleep(300);
await page.evaluate(() => { window.__tank.fx.food.length = 0; });
await sleep(600);
const ld = await page.evaluate((id) => {
  const t = window.__tank, f = t.fish.find((x) => x.id === id);
  return { leader: t.state.leader === f, btn: document.getElementById('iLead').textContent, led: t.fish.filter((x) => x.led).length };
}, leadId);
check('an adult can become the 领航鱼 and the young follow it', ld.leader && ld.btn === '取消领航' && ld.led >= 1, JSON.stringify(ld));

// ── breeding: two close adults that like each other lay an egg, and it hatches
// toasts are recorded, because the milestone that follows a hatch can replace the message
await page.evaluate(() => { window.__toasts = []; const u = window.__tank.ui, orig = u.toast; u.toast = (m, ms) => { window.__toasts.push(m); return orig(m, ms); }; });
const breed = await page.evaluate(() => {
  const t = window.__tank;
  t.addFish('gold', { x: -2.4, y: 2.2, z: 1.2, gr: 40, aff: 60, instant: true });
  t.addFish('gold', { x: -1.9, y: 2.2, z: 1.2, gr: 40, aff: 60, instant: true });
  const before = t.fish.length;
  t.breedNow();
  return { before, eggs: t.eggs.length, toast: document.getElementById('toast').textContent };
});
check('two adult fish that like each other and are close lay an egg', breed.eggs === 1 && /产下了一枚卵/.test(breed.toast), JSON.stringify(breed));
await page.evaluate(() => { window.__tank.eggs[0].t = 0.05; });
await page.waitForFunction(() => window.__tank.eggs.length === 0, { timeout: 8000 });
await sleep(400);
const hatched = await page.evaluate(() => {
  const t = window.__tank, b = t.fish[t.fish.length - 1];
  return { fish: t.fish.length, gen: b.gen, sp: b.sp.id, born: t.goals.state.total.born, msg: window.__toasts.find((m) => /孵化/.test(m)) || '' };
});
check('the egg hatches into a next-generation fry', hatched.fish === breed.before + 1 && hatched.gen === 2 && hatched.born === 1 && /第 2 代/.test(hatched.msg), JSON.stringify(hatched));

// ── the fish shop: daily specials, the only source of rare fish and mutants
// the goals panel test re-rolled today's goals, so settle them again: a purchase must not be
// able to hide its price behind a goal reward
await page.evaluate(() => { const g = window.__tank.goals; for (const it of g.describe().items) if (!it.done) g.bump(it.kind, 99); });
await sleep(2200);
await page.click('#btnShop');
await sleep(300);
const sh0 = await page.evaluate(() => ({
  open: document.getElementById('shop').classList.contains('show'),
  offers: document.querySelectorAll('#shop .offer').length,
  rare: window.__tank.shopData().offers.filter((o) => o.rarity > 0).length,
}));
check('the 鱼店 panel lists three daily specials, rare ones among them', sh0.open && sh0.offers === 3 && sh0.rare >= 1, JSON.stringify(sh0));
await page.evaluate(() => {
  const t = window.__tank;
  t.earn(5000);
  const o = t.state.offers[0];
  o.mut = 'albino';
  t.discover('sp', o.sp, true); t.discover('mut', 'albino', true);   // pay the codex first, so the purchase itself is the only thing that moves the purse
  t.ui.setShop(t.shopData());
});
const cShop = (await info()).coins;
const offerPrice = await page.evaluate(() => window.__tank.state.offers[0].price);
await page.click('#shop .offer');
const sh1 = await page.evaluate(() => {
  const t = window.__tank, f = t.fish[t.fish.length - 1];
  return { offers: document.querySelectorAll('#shop .offer').length, mut: f.mut, col: f.cols[0], codex: t.codexData().mut.find((m) => m.id === 'albino').got, coins: t.state.coins };
});
check('buying a special offer adds the fish, charges for it and records the mutation',
  sh1.offers === 2 && sh1.mut === 'albino' && sh1.col === '#f2fbff' && sh1.codex && sh1.coins === cShop - offerPrice,
  `${JSON.stringify(sh1)} coins ${cShop} - ${offerPrice}`);
await page.keyboard.press('Escape');
check('Esc closes the shop', !(await page.evaluate(() => document.getElementById('shop').classList.contains('show'))));
const price = await page.evaluate(() => {
  const t = window.__tank;
  const n = t.addFish('koi', { gr: 50, instant: true }), m = t.addFish('koi', { gr: 50, mut: 'albino', instant: true });
  return { n: t.sellPrice(n), m: t.sellPrice(m) };
});
check('a mutated individual sells for twice as much', price.n > 0 && price.m === price.n * 2, JSON.stringify(price));

// ── the codex: a card grid — every card has a preview picture, a rarity badge and a description
const art = await page.evaluate(() => {
  const t = window.__tank;
  const n = t.previewAll();
  const d = t.codexData();
  const imgs = [...d.sp, ...d.mut].map((x) => x.img);
  return {
    n, keys: t.artKeys().length, sp: d.sp.length, mut: d.mut.length,
    allPng: imgs.every((s) => s.startsWith('data:image/png;base64,') && s.length > 4000),
    distinct: new Set(imgs).size,
    rar: d.mut.map((m) => m.rarity),
    tips: d.mut.every((m) => m.tip.length > 4),
  };
});
check('every species and mutation gets its own rendered preview picture',
  art.n === 77 && art.keys === 77 && art.sp === 35 && art.mut === 7 && art.allPng && art.distinct === 42,
  JSON.stringify(art));
check('mutations carry a rarity and a description', art.rar.join() === '0,1,1,0,1,2,2' && art.tips, JSON.stringify(art));
await page.click('#btnCodex');
await sleep(300);
const cx = await page.evaluate(() => {
  const t = window.__tank, d = t.codexData();
  const cards = [...document.querySelectorAll('#codex .cx-card')];
  const got = cards.filter((c) => c.classList.contains('got'));
  const firstGot = got[0], unk = cards.find((c) => !c.classList.contains('got'));
  return {
    open: document.getElementById('codex').classList.contains('show'),
    secs: document.querySelectorAll('#codex .sec').length,
    got: got.length,
    want: d.sp.filter((x) => x.got).length + d.decor.filter((x) => x.got).length + d.mut.filter((x) => x.got).length + (d.combo || []).filter((x) => x.got).length,
    total: d.sp.length + d.decor.length + d.mut.length + (d.combo || []).length,
    cards: cards.length,
    thumbs: document.querySelectorAll('#codex .cx-card .thumb').length,
    imgs: document.querySelectorAll('#codex .cx-card .thumb img').length,
    rars: document.querySelectorAll('#codex .cx-card .rar').length,
    tips: document.querySelectorAll('#codex .cx-card .cx-tip').length,
    gotName: firstGot ? firstGot.querySelector('b').textContent : '',
    gotTip: firstGot ? firstGot.querySelector('.cx-tip').textContent : '',
    gotRar: firstGot ? firstGot.querySelector('.rar').textContent : '',
    unkName: unk ? unk.querySelector('b').textContent : '',
    unkTip: unk ? unk.querySelector('.cx-tip').textContent : '',
    unkImg: unk ? !!unk.querySelector('img') : false,
    epic: document.querySelectorAll('#codex .cx-card .rar.r2').length,
    rare: document.querySelectorAll('#codex .cx-card .rar.r1').length,
  };
});
check('the 图鉴 shows cards with a preview picture, a rarity and a description',
  cx.open && cx.secs === 4 && cx.got === cx.want && cx.total === 65 && cx.cards === 65
  && cx.thumbs === 65 && cx.imgs === 42 && cx.rars === 65 && cx.tips === 65
  && cx.gotName && cx.gotName !== '？？？' && cx.gotTip && cx.gotTip !== '未发现' && ['普通', '稀有', '史诗', '组合'].includes(cx.gotRar)
  && cx.unkName === '？？？' && cx.unkTip === '未发现' && cx.unkImg && cx.epic > 0 && cx.rare > 0,
  JSON.stringify(cx));
await page.keyboard.press('Escape');

// ── the three new body plans: 刺豚 / 海马 / 灯笼鱼
const bodies = await page.evaluate(() => {
  const t = window.__tank;
  const env = { food: [], decor: [], attractor: { active: false }, chasers: 0, leader: null, camera: t.camera };
  const parts = (f) => [...new Set(Array.from(f.mesh.geometry.attributes.aPart.array))].sort((x, y) => x - y);
  const mk = (sp) => t.addFish(sp, { x: 0, y: 2.6, z: 0, gr: 999, instant: true, aff: 0 });
  const pf = mk('puffer'), sh = mk('seahorse'), an = mk('angler');
  t.fishSys.update(1 / 30, t.state.time, env);
  const out = {
    kinds: [pf.sp.kind, sh.sp.kind, an.sp.kind],
    parts: { puffer: parts(pf), seahorse: parts(sh), angler: parts(an) },
    verts: [pf, sh, an].map((f) => f.mesh.geometry.attributes.position.count),
    upright: sh.mesh.rotation.x === 0 && sh.mesh.rotation.z === 0,
    puff0: pf.puff, glow0: an.mat.uniforms.uGlow.value,
    rarity: [pf.sp.rarity, sh.sp.rarity, an.sp.rarity], prices: [pf.sp.price, sh.sp.price, an.sp.price],
  };
  t.fishSys.pet(pf);                                    // a puffer swells when it is petted
  an.affection = 100;                                   // the lure burns brighter the closer it gets
  t.fishSys.update(1 / 30, t.state.time, env);
  out.puff1 = pf.puff; out.uPuff = pf.mat.uniforms.uPuff.value; out.glow1 = an.mat.uniforms.uGlow.value;
  return out;
});
check('the three new species are three new body plans',
  bodies.kinds.join() === '3,4,5' && bodies.parts.puffer.includes(3) && bodies.parts.angler.includes(5) && bodies.verts.every((n) => n > 200),
  JSON.stringify(bodies));
check('刺豚 puffs up when petted, 海马 stays upright, 灯笼鱼 glows brighter with affection',
  bodies.puff0 === 0 && bodies.puff1 > 0.9 && bodies.uPuff > 0.9 && bodies.upright && bodies.glow1 > bodies.glow0 && bodies.rarity.join() === '0,1,2',
  JSON.stringify({ puff: [bodies.puff0, bodies.puff1, bodies.uPuff], glow: [bodies.glow0, bodies.glow1], upright: bodies.upright }));

// ── the ordinary new fish can be bought; the rare ones still come only from the shop
await page.keyboard.press('Digit3');
await sleep(200);
await page.evaluate(() => { window.__tank.state.pickFish = 'seahorse'; });
const rare0 = await info();
await page.mouse.click(500, 300);
await sleep(300);
const rare = await page.evaluate(() => ({ toast: document.getElementById('toast').textContent, fish: window.__tank.fish.length, coins: window.__tank.state.coins }));
check('a rare species cannot be put in from the palette', rare.fish === rare0.fish && rare.coins >= rare0.coins && /鱼店/.test(rare.toast), JSON.stringify(rare));
await page.click('#palette [data-fish="puffer"]');
const buy0 = await info();
await page.mouse.click(500, 300);
await sleep(300);
const bought = await page.evaluate(() => { const t = window.__tank, f = t.fish[t.fish.length - 1]; return { sp: f.sp.id, sel: t.state.sel === f, coins: t.state.coins }; });
check('刺豚 can be bought from the palette like any ordinary fish', bought.sp === 'puffer' && bought.sel && bought.coins < buy0.coins, `${JSON.stringify(bought)} coins ${buy0.coins} -> ${bought.coins}`);
await page.keyboard.press('Digit1');

// ── personalities now pay: 害羞 / 粘人 get more from a pet, 贪吃 grows more per bite,
//    慵懒 stays near the floor and gets hungry more slowly
const traits = await page.evaluate(() => {
  const t = window.__tank, real = Math.random;
  const env = { food: [], decor: [], attractor: { active: false }, chasers: 0, leader: null, camera: t.camera };
  const saved = t.fish.slice();
  const only = (list) => { t.fish.length = 0; for (const f of list) t.fish.push(f); };   // the rest of the tank must not eat our pellet
  const one = (o) => { const f = t.addFish('gold', { x: 0, y: 2.6, z: 0, gr: 999, instant: true, aff: 0, sat: 100, ...o }); only([f]); return f; };
  const done = (f) => { t.fishSys.remove(f); only(saved); };
  const out = {};
  const petGain = (tr) => { const f = one({ tr }); const a0 = f.affection; t.fishSys.pet(f); const d = f.affection - a0; done(f); return d; };
  out.pet = { plain: petGain('lively'), clingy: petGain('clingy'), shy: petGain('shy') };
  const bite = (tr) => {
    const f = one({ gr: 0, sat: 50, tr }), g0 = f.growth;
    env.food = [{ x: 0, y: 2.6, z: 0, dead: false, claims: 0 }];
    t.fishSys.update(1 / 30, 0, env);
    env.food = [];
    const d = f.growth - g0; done(f); return d;
  };
  out.bite = { plain: bite('lively'), glutton: bite('glutton') };
  const wander = (tr) => {
    const f = one({ tr }), ys = [];
    Math.random = () => 0.99;
    for (let i = 0; i < 6; i++) { f.retarget = 0; t.fishSys.update(1 / 30, i / 30, env); ys.push(f.gy); }
    Math.random = real;
    const r = { lo: f.sp.depth[0], max: Math.max(...ys) };
    done(f); return r;
  };
  out.wander = { lazy: wander('lazy'), plain: wander('lively') };
  const hunger = (tr) => {
    const f = one({ tr, sat: 60 }), s0 = f.satiety;
    for (let i = 0; i < 30; i++) t.fishSys.update(1 / 30, i / 30, env);
    const d = s0 - f.satiety; done(f); return d;
  };
  out.hunger = { lazy: hunger('lazy'), plain: hunger('lively') };
  // a seahorse hangs beside the nearest decoration
  const d = t.addDecor('kelp', { x: 2, z: 0.5, c: 0 });
  const sh = t.addFish('seahorse', { x: -2, y: 2, z: 0, gr: 999, instant: true, aff: 0, sat: 100 });
  only([sh]);
  env.decor = [d];
  Math.random = () => 0.1;
  sh.retarget = 0; t.fishSys.update(1 / 30, 0, env);
  Math.random = real;
  out.perch = { dist: Math.hypot(sh.gx - d.x, sh.gz - d.z), r: d.r };
  env.decor = [];
  t.fishSys.remove(sh); t.decorSys.remove(d); only(saved);
  return out;
});
check('害羞 and 粘人 fish get more affection from a pet, 贪吃 grows more per bite',
  traits.pet.shy > traits.pet.clingy && traits.pet.clingy > traits.pet.plain
  && Math.abs(traits.pet.shy / traits.pet.plain - 1.5) < 0.01 && Math.abs(traits.pet.clingy / traits.pet.plain - 1.25) < 0.01
  && Math.abs(traits.bite.glutton / traits.bite.plain - 1.2) < 0.01, JSON.stringify({ pet: traits.pet, bite: traits.bite }));
check('慵懒 fish stay near the floor and get hungry more slowly',
  traits.wander.lazy.max <= traits.wander.lazy.lo + 0.36 && traits.wander.plain.max > traits.wander.plain.lo + 0.36
  && Math.abs(traits.hunger.lazy / traits.hunger.plain - 0.85) < 0.01, JSON.stringify({ wander: traits.wander, hunger: traits.hunger }));
check('海马 picks a spot beside the nearest decoration', traits.perch.dist <= traits.perch.r + 0.3, JSON.stringify(traits.perch));

// ── 默契: time together raises a shared level, three at most, and a pet counts as time together
const bond = await page.evaluate(() => {
  const t = window.__tank, real = Math.random;
  const env = { food: [], decor: [], attractor: { active: false }, chasers: 0, leader: null, camera: t.camera };
  const saved = t.fish.slice();
  const mk = (x) => t.addFish('koi', { x, y: 2.6, z: 0, gr: 999, instant: true, aff: 0, tr: 'lively' });
  const out = {};
  const a = mk(0), b = mk(0.8);
  t.fish.length = 0; t.fish.push(a, b);
  a.bond = b.id; b.bond = a.id;
  const pin = () => { a.x = 0; a.y = 2.6; a.z = 0; b.x = 0.8; b.y = 2.6; b.z = 0; };   // time together only counts while they are close
  const set = (s) => { pin(); a.bondSecs = b.bondSecs = s; };
  set(599); t.fishSys.update(1, 0, env); out.lv1 = [a.bondLv, b.bondLv];
  set(1199); t.fishSys.update(1, 0, env); out.lv2 = a.bondLv;
  set(99999); t.fishSys.update(1, 0, env); out.cap = [a.bondLv, b.bondLv];
  set(0); t.fishSys.update(1, 0, env); out.lv0 = a.bondLv;
  set(599); a.petCd = 0; t.fishSys.pet(a); out.petSecs = a.bondSecs;
  t.fishSys.update(1, 0, env); out.afterPet = a.bondLv;
  set(1199); t.fishSys.update(1, 0, env); a.petCd = 0;
  const a0 = a.affection; t.fishSys.pet(a); out.petGain = a.affection - a0;
  t.fishSys.remove(a); t.fishSys.remove(b);
  // partners drift back together; an unbonded pair in the same spot flies apart
  const run = (bonded) => {
    const seq = [0.99, 0.01, 0.99, 0.01, 0.01, 0.99, 0.01, 0.99];     // two fish, two opposite corners
    let k = 0;
    Math.random = () => seq[k++ % seq.length];                         // 从造鱼起就固定随机，结果不受前面用掉多少随机数影响
    const p = mk(2), q = mk(0);
    p.sat = q.sat = 25;                                               // 刚好不饿、又够不上「凑到一起玩」的门槛（30），免得随机社交打乱轨迹
    t.fish.length = 0; t.fish.push(p, q);
    if (bonded) { p.bond = q.id; q.bond = p.id; }
    for (let i = 0; i < 300; i++) { p.retarget = 0; q.retarget = 0; t.fishSys.update(1 / 30, i / 30, env); }
    Math.random = real;
    const d = Math.hypot(p.x - q.x, p.z - q.z);
    t.fishSys.remove(p); t.fishSys.remove(q);
    return d;
  };
  out.rejoin = { bonded: run(true), free: run(false) };
  t.fish.length = 0; for (const f of saved) t.fish.push(f);
  return out;
});
check('默契 rises with time together, caps at three and makes a pet worth more',
  bond.lv1.join() === '1,1' && bond.lv2 === 2 && bond.cap.join() === '3,3' && bond.lv0 === 0
  && Math.abs(bond.petSecs - 629) < 0.01 && bond.afterPet === 1 && bond.petGain === 3, JSON.stringify(bond));   // 2 + 默契 2 级 × 0.5
check('a bonded pair drifts back together, an unbonded pair does not', bond.rejoin.bonded < 3.6 && bond.rejoin.free > 3.6 && bond.rejoin.free > bond.rejoin.bonded + 2.5,
  JSON.stringify(bond.rejoin));

// ── 领航鱼: it grows attached faster for every fry it leads, and waits for them
const lead = await page.evaluate(() => {
  const t = window.__tank;
  const env = { food: [], decor: [], attractor: { active: false }, chasers: 0, leader: null, camera: t.camera };
  const saved = t.fish.slice();
  const boss = t.addFish('koi', { x: 0, y: 2.6, z: 0, gr: 999, instant: true });
  const fry = [];
  for (let i = 0; i < 6; i++) fry.push(t.addFish('neon', { x: 0.4 * i, y: 2.6, z: 0, gr: 0, instant: true }));
  t.fish.length = 0; t.fish.push(boss, ...fry);
  env.leader = boss;
  const out = {}, snap = () => ({ n: boss.leadN, bonus: boss.leadBonus, waiting: boss.waiting });
  t.fishSys.update(1 / 30, 0, env); out.six = snap();
  fry[5].x = 4.4; t.fishSys.update(1 / 30, 0, env); out.far = snap();
  for (const f of fry.slice(0, 3)) t.fishSys.remove(f);
  t.fishSys.update(1 / 30, 0, env); out.three = snap();
  for (const f of fry.slice(3)) t.fishSys.remove(f);
  t.fishSys.update(1 / 30, 0, env); out.none = snap();
  t.fishSys.remove(boss);
  t.fish.length = 0; for (const f of saved) t.fish.push(f);
  return out;
});
check('the 领航鱼 earns affection for every fry it leads, up to +25%, and waits for stragglers',
  lead.six.n === 6 && lead.six.bonus === 0.25 && lead.six.waiting === false && lead.far.waiting === true
  && lead.three.n === 3 && Math.abs(lead.three.bonus - 0.15) < 1e-9 && lead.none.n === 0 && lead.none.bonus === 0, JSON.stringify(lead));

// ── 遗传: a hatchling takes after one parent half the time and remembers both names
const inherit = await page.evaluate(() => {
  const t = window.__tank, real = Math.random;
  const env = { food: [], decor: [], attractor: { active: false }, chasers: 0, leader: null, camera: t.camera };
  const saved = t.fish.slice();
  const pa = t.addFish('koi', { x: 0, y: 2.6, z: 0, gr: 999, instant: true, tr: 'shy', aff: 0, name: '父鱼' });
  const pb = t.addFish('koi', { x: 0.8, y: 2.6, z: 0, gr: 999, instant: true, tr: 'lazy', aff: 0, name: '母鱼' });   // no affection: they must not lay a second egg mid-test
  t.fish.length = 0; t.fish.push(pa, pb);
  const babies = [];
  // the parents must not pick a new goal while the egg hatches, or they would eat the stubbed dice
  for (const f of [pa, pb]) { f.retarget = 99; f.gx = f.x + 3; f.gy = f.y; f.gz = f.z; }
  const run = (seq) => {
    const egg = t.layEgg(pa, pb); egg.t = 0;
    let i = 0;
    Math.random = () => (i < seq.length ? seq[i++] : 0.5);
    t.fishSys.update(1 / 30, 0, env);
    Math.random = real;
    const baby = t.fish[t.fish.length - 1];
    babies.push(baby);
    t.fish.length = 0; t.fish.push(pa, pb);
    return { tr: baby.trait.id, parents: baby.parents, inherited: baby.inherited, gen: baby.gen };
  };
  const out = { yes: run([0.5, 0.1, 0.1]), no: run([0.5, 0.9]) };
  out.toasts = (window.__toasts || []).slice(-4).join(' | ');
  for (const f of [pa, pb, ...babies]) t.fishSys.remove(f);
  t.fish.length = 0; for (const f of saved) t.fish.push(f);
  return out;
});
check('a hatchling can inherit a parent\'s personality and always remembers its parents',
  inherit.yes.tr === 'shy' && inherit.yes.inherited && inherit.no.inherited === false && inherit.yes.gen === 2
  && inherit.yes.parents.join() === '父鱼,母鱼' && inherit.no.parents.join() === '父鱼,母鱼'
  && /继承了害羞的性格/.test(inherit.toasts), JSON.stringify(inherit));

// ── the 下一步 line: one actionable suggestion, and only rules the tank already has
const hints = await page.evaluate(() => {
  const t = window.__tank, fish = t.fish, out = {};
  const sat = fish.map((f) => f.satiety), aff = fish.map((f) => f.affection), ba = fish.map((f) => f.breedAt);
  const coins = t.state.coins, leader = t.state.leader;
  fish[0].satiety = 5; out.hungry = t.nextHint();
  fish.forEach((f) => { f.satiety = 100; f.affection = 0; });
  t.state.leader = fish.find((f) => t.fishSys.canLead(f)) || null;
  const egg = t.layEgg(fish[0], fish[1]); egg.t = 120;
  out.egg = t.nextHint();
  const i = t.eggs.indexOf(egg); if (i >= 0) t.eggs.splice(i, 1);
  t.scene.remove(egg.mesh); egg.mesh.material.dispose();
  t.state.coins = 0;
  out.calm = t.nextHint();
  t.state.coins = coins; t.state.leader = leader;
  fish.forEach((f, k) => { f.satiety = sat[k]; f.affection = aff[k]; f.breedAt = ba[k]; });
  return out;
});
check('下一步 says who is hungry, how long the eggs need and when to relax',
  /饿了/.test(hints.hungry) && /孵化/.test(hints.egg) && /鱼不会死/.test(hints.calm), JSON.stringify(hints));
await page.click('#btnGoals');
await sleep(1500);
const hintLine = await page.evaluate(() => ({ dom: document.querySelector('#goals .hintline span')?.textContent || '', want: window.__tank.nextHint() }));
check('the 今日目标 panel shows that suggestion', hintLine.dom === hintLine.want && hintLine.dom.length > 0, JSON.stringify(hintLine));
await page.keyboard.press('Escape');

// ── the fish card: the pet cooldown is visible and the price is explained
// the blueprint puffer may still be cooling down from the body-plan check, so start from a clean slate
await page.evaluate(() => { const t = window.__tank; const p = t.fish.find((x) => x.sp.id === 'puffer'); p.petCd = 0; t.select(p); });
await sleep(500);
await page.click('#iPet');
await sleep(400);
const cd = await page.evaluate(() => {
  const t = window.__tank, f = t.state.sel;
  return { disabled: document.getElementById('iPet').disabled, text: document.getElementById('iPet').textContent, price: document.getElementById('iPrice').textContent, want: t.priceParts(f), again: t.fishSys.pet(f) };
});
check('the 抚摸 button shows its cooldown and refuses a second pet', cd.disabled && /抚摸 \d/.test(cd.text) && cd.again === 0, JSON.stringify(cd));
check('the card says how the sell price is put together', cd.price === cd.want && /基础 \d+/.test(cd.price), `${cd.price}  |  ${cd.want}`);

// ── a ring shows where a fish or a decoration will land before the click
await page.keyboard.press('Digit3');
await page.mouse.move(520, 300);
await sleep(500);
const pvFish = await page.evaluate(() => ({ on: window.__tank.preview.visible, op: window.__tank.preview.material.opacity }));
await page.keyboard.press('Digit4');
await page.mouse.move(540, 320);
await sleep(500);
const pvDecor = await page.evaluate(() => ({ on: window.__tank.preview.visible, flat: window.__tank.preview.rotation.x !== 0 }));
await page.keyboard.press('Digit1');
await page.mouse.move(560, 340);
await sleep(500);
const pvOff = await page.evaluate(() => window.__tank.preview.visible);
check('the placement preview follows the pointer in 放鱼 and 装饰 and hides in 观赏',
  pvFish.on && pvFish.op > 0.2 && pvDecor.on && pvDecor.flat && pvOff === false, JSON.stringify({ pvFish, pvDecor, pvOff }));

// ── selling a fish
const seller = await page.evaluate(() => { const t = window.__tank; const f = t.fish.find((x) => x.sp.id === 'koi'); t.select(f); return { id: f.id, price: t.sellPrice(f) }; });
await sleep(400);
const cFish0 = (await info()).coins;
await page.click('#iSell');
await sleep(150);
const midFish = (await info()).fish;
await page.click('#iSell');
await sleep(300);
a = await info();
check('卖出 asks for a second click and then pays the price', midFish === a.fish + 1 && a.coins >= cFish0 + seller.price, `fish ${midFish} -> ${a.fish}, coins ${cFish0} -> ${a.coins} (price ${seller.price})`);

// ── decoration aura
const aura = await page.evaluate(() => {
  const t = window.__tank, f = t.fish[0];
  const it = t.addDecor('kelp', { x: f.x, z: f.z });
  t.refreshBuffs();
  return { grow: f.buff.grow, reach: t.decorReach(it) };
});
check('a decoration buffs the fish swimming next to it', aura.grow > 0 && aura.reach >= 1, JSON.stringify(aura));
await page.evaluate(() => { const t = window.__tank; t.select(t.fish[0]); });
await sleep(400);
const buffLine = await page.evaluate(() => document.getElementById('iBuff').textContent);
check('the fish card shows the bonus', /成长 \+\d+%/.test(buffLine), buffLine);

// ── growth while the tank was closed
const off = await page.evaluate(() => {
  const t = window.__tank, f = t.fish[0];
  const g0 = f.growth, s0 = f.satiety;
  t.applyOffline(3600);
  return { g0, g1: f.growth, max: f.sp.growMax, s0, s1: f.satiety };
});
check('an hour away grows the fish a little and makes it hungrier', off.g1 > off.g0 && off.s1 < off.s0,
  `growth ${off.g0.toFixed(2)} -> ${off.g1.toFixed(2)} of ${off.max}, satiety ${off.s0.toFixed(1)} -> ${off.s1.toFixed(1)}`);
const day = await page.evaluate(() => {
  const t = window.__tank, f = t.fish[0];
  f.satiety = 80;
  const g0 = f.growth;
  t.applyOffline(86400 * 5);
  return { g0, g1: f.growth, max: f.sp.growMax };
});
check('five days away are credited as one day at most', day.g1 - day.g0 < day.max * 0.2, `growth ${day.g0.toFixed(2)} -> ${day.g1.toFixed(2)} of ${day.max}`);

// ── the little behaviours: 贴贴, 抚摸分级, 打盹, 鱼之间互动, 装饰互动, 回来啦
// every check works on a few fish taken out of the tank (window.__all), so the positions are known
await page.evaluate(() => {
  const t = window.__tank;
  t.setMode('view'); t.select(null); t.fx.food.length = 0; window.__all = [...t.fish];
  window.__reset = (f) => { f.satiety = 80; f.affection = 0; f.act = null; f.napT = 0; f.cuddleT = 0; f.greetT = 0; f.scootT = 0; f.joy = 0; f.target = null; f.excited = 0; f.led = false; f.bond = null; f.partner = null; f.petCd = 0; };
});

const cuddle = await page.evaluate(() => {
  const t = window.__tank, f = window.__all.filter((x) => !x.sp.jelly && !x.sp.school).sort((a, b) => b.sp.speed - a.sp.speed)[0];
  t.fish.length = 0; t.fish.push(f);
  __reset(f); f.affection = 60; f.x = 1; f.y = 2.5; f.z = 0; f.heading = 0;
  f.len = f.sp.len[0] * 0.85;                               // 固定身长，免得随机到最长时贴前玻璃的 z 上限刚好擦边
  t.fishSys.startCuddle(f, 0.5);
  const z0 = f.z, still = f.cuddleT;
  let top = 0;
  for (let i = 0; i < 150; i++) { t.frame(1 / 30); top = Math.max(top, f.z); }
  return { sp: f.sp.id, z0, top: +top.toFixed(2), still };
});
check('贴贴: a fish that likes you swims to the front glass and rubs along it', cuddle.still > 0 && cuddle.z0 < 1 && cuddle.top > 2.4, JSON.stringify(cuddle));

const tiers = await page.evaluate(() => {
  const t = window.__tank, f = window.__all.find((x) => !x.sp.jelly && !x.sp.school && !x.sp.puff);
  t.fish.length = 0; t.fish.push(f);
  const out = {};
  for (const [name, aff] of [['stranger', 0], ['known', 30], ['close', 60], ['best', 90]]) {
    __reset(f); f.affection = aff;
    out[name] = { tier: t.fishSys.pet(f), scoot: f.scootT > 0, cuddle: f.cuddleT > 0, joy: +f.joy.toFixed(2) };
  }
  return out;
});
check('a pet lands differently as the fish gets to know you (陌生 → 挚友)', tiers.stranger.tier === 1 && tiers.stranger.scoot && !tiers.stranger.cuddle
  && tiers.known.tier === 2 && !tiers.known.scoot && !tiers.known.cuddle
  && tiers.close.tier === 3 && tiers.close.cuddle && tiers.best.tier === 4 && tiers.best.cuddle && tiers.best.joy > tiers.close.joy, JSON.stringify(tiers));

const nap = await page.evaluate(() => {
  const t = window.__tank, f = window.__all.find((x) => !x.sp.jelly && !x.sp.school);
  t.fish.length = 0; t.fish.push(f);
  __reset(f); f.x = 0; f.y = 2.5; f.z = 0; f.napCd = 0;
  const started = t.fishSys.startNap(f);
  for (let i = 0; i < 90; i++) t.frame(1 / 30);
  const mid = { napT: f.napT, sprite: f.spriteKind, speed: f.speed };
  const tier = t.fishSys.pet(f);
  return { started, mid, tier, woke: f.napT === 0 && f.spriteKind === 'heart' };
});
check('打盹: a fish dozes off, shows Zz and wakes up when petted', nap.started && nap.mid.napT > 0 && nap.mid.sprite === 'zz' && nap.mid.speed < 0.25 && nap.woke && nap.tier === 1, JSON.stringify(nap));

const social = await page.evaluate(() => {
  const t = window.__tank, pool = window.__all.filter((x) => !x.sp.jelly && !x.sp.school);
  const a = pool[0], b = pool[1];
  t.fish.length = 0; t.fish.push(a, b);
  __reset(a); __reset(b);
  a.x = -1.5; a.y = 2.6; a.z = 0; b.x = 1.5; b.y = 2.6; b.z = 0;
  let kind = null;
  for (let i = 0; i < 40 && !kind; i++) {
    t.fishSys.trySocial();
    kind = a.act ? a.act.type : b.act ? b.act.type : null;
    if (a.napT > 0 || b.napT > 0) kind = 'nap';
  }
  const linked = !!(a.act && b.act && a.act.pair === b.act.pair) || (a.napT > 0 && b.napT > 0);
  const p0 = [a.x, a.z, b.x, b.z];
  for (let i = 0; i < 60; i++) t.frame(1 / 30);
  return { kind, linked, both: a.napT > 0 && b.napT > 0, moved: Math.hypot(a.x - p0[0], a.z - p0[1]) + Math.hypot(b.x - p0[2], b.z - p0[3]) };
});
check('two free fish start playing together (绕圈 / 追逐 / 打招呼 / 一起打盹)',
  !!social.kind && social.linked && (social.kind === 'nap' ? social.both : social.moved > 0.3), JSON.stringify(social));

// ── a fish must never vanish: an activity that ends, or a nap that is woken up, used to leave the
// steering goal unset, which turned its height into NaN and the fish stopped being drawn
const gone = await page.evaluate(() => {
  const t = window.__tank, pool = window.__all.filter((x) => !x.sp.jelly && !x.sp.school);
  const a = pool[0], b = pool[1];
  const ok = (f) => Number.isFinite(f.x + f.y + f.z + f.heading + f.speed);
  const out = { rescues0: t.fishSys.rescues() };
  // 1) every kind of activity, run to its natural end
  t.fish.length = 0; t.fish.push(a, b);
  const kinds = new Set();
  for (let round = 0; round < 40; round++) {
    __reset(a); __reset(b); a.satiety = 80; b.satiety = 80;
    a.x = -1.2; a.y = 2.6; a.z = 0; b.x = 1.2; b.y = 2.6; b.z = 0;
    let kind = null;
    for (let i = 0; i < 40 && !kind; i++) {
      t.fishSys.trySocial();
      kind = a.act ? a.act.type : b.act ? b.act.type : null;
      if (a.napT > 0 || b.napT > 0) kind = 'nap';
    }
    if (!kind) continue;
    kinds.add(kind);
    if (kind !== 'nap') { a.act.t = 0.05; b.act.t = 0.05; } else { a.napT = 0.05; b.napT = 0.05; }
    for (let i = 0; i < 30; i++) t.frame(1 / 30);
    if (!ok(a) || !ok(b)) { out.bad = { round, kind, a: [a.x, a.y, a.z], b: [b.x, b.y, b.z] }; return out; }
  }
  out.kinds = [...kinds];
  // 2) a nap that is woken up by hunger
  __reset(a); a.satiety = 80; a.x = 0; a.y = 2.5; a.z = 0;
  t.fishSys.startNap(a, true); a.satiety = 5;              // it wakes on the next frame
  for (let i = 0; i < 20; i++) t.frame(1 / 30);
  out.nap = ok(a);
  // 3) a decoration activity that is cut short
  const d = t.decor.find((x) => x.def.id === 'arch') || t.decor[0];
  __reset(a); a.satiety = 80; a.x = 0; a.y = 2.5; a.z = 0;
  if (d && t.fishSys.startDecorUse(a, d)) { a.act.t = 0.02; for (let i = 0; i < 20; i++) t.frame(1 / 30); }
  out.decor = ok(a);
  out.rescues = t.fishSys.rescues();
  return out;
});
check('an activity that ends, or a nap that is woken up, never makes a fish disappear', !gone.bad && gone.nap && gone.decor && gone.rescues === gone.rescues0, JSON.stringify(gone));

const used = await page.evaluate(() => {
  const t = window.__tank, pool = window.__all.filter((x) => !x.sp.jelly && !x.sp.school);
  const f = pool[2] || pool[0];
  t.fish.length = 0; t.fish.push(f);
  __reset(f);
  t.decorSys.clear();
  const arch = t.addDecor('arch', { x: 0, z: 0, r: Math.PI / 2 }), chest = t.addDecor('treasure', { x: 2.5, z: 0.5, r: 0 }), kelp = t.addDecor('kelp', { x: -2.5, z: 0.5, r: 0 });
  const out = {};
  // the arch lies along x (rot = 90°), so the fish has to end up on the other side of it
  f.x = 2.4; f.y = 0.6; f.z = 0; f.heading = Math.PI;
  out.arch = t.fishSys.startDecorUse(f, arch);
  const side0 = f.x;
  for (let i = 0; i < 300 && f.act; i++) t.frame(1 / 30);
  out.archSide = [side0, +f.x.toFixed(2)]; out.archDone = !f.act;
  // the chest: it settles on top
  __reset(f); f.x = 2.5; f.y = 2.2; f.z = 1.2;
  out.chest = t.fishSys.startDecorUse(f, chest);
  for (let i = 0; i < 120; i++) t.frame(1 / 30);
  out.chestY = +f.y.toFixed(2); out.chestH = chest.h; out.chestDist = +Math.hypot(f.x - chest.x, f.z - chest.z).toFixed(2);
  // the kelp: it tucks itself in
  __reset(f); f.x = -2.5; f.y = 2.2; f.z = 1.2;
  out.kelp = t.fishSys.startDecorUse(f, kelp);
  for (let i = 0; i < 120; i++) t.frame(1 / 30);
  out.kelpDist = +Math.hypot(f.x - kelp.x, f.z - kelp.z).toFixed(2); out.kelpR = kelp.r;
  return out;
});
check('fish use the decorations: through the arch, onto the chest, into the kelp',
  used.arch && used.archDone && used.archSide[0] > 0 && used.archSide[1] < -0.5
  && used.chest && used.chestDist < 0.5 && used.chestY > used.chestH
  && used.kelp && used.kelpDist < used.kelpR * 0.7, JSON.stringify(used));

// 跟手: a mouse pointer resting over the tank draws the fish that like you
const idle = await page.evaluate(() => {
  const t = window.__tank, pool = window.__all.filter((x) => !x.sp.jelly);
  t.fish.length = 0;
  const near = pool[0], far = pool[1], stranger = pool[2];
  for (const f of [near, far, stranger]) { __reset(f); f.satiety = 20; t.fish.push(f); }   // too hungry to be picked for playing or napping
  near.affection = 90; far.affection = 70; stranger.affection = 10;
  near.x = -1.0; near.y = 2.6; near.z = -0.3; far.x = 1.0; far.y = 2.8; far.z = -0.3; stranger.x = 0; stranger.y = 3; stranger.z = -1.6;
  for (const f of [near, far, stranger]) { f.gx = f.x + (f === stranger ? 0 : f.x); f.gy = f.y; f.gz = f.z - 2.2; f.retarget = 99; }   // no new wander goal while the test runs
  return { n: t.fish.length };
});
await page.mouse.move(470, 300);
await page.mouse.move(480, 310);                    // the last move counts as "now"
await sleep(6000);
const idle2 = await page.evaluate(() => {
  const t = window.__tank, [near, far, stranger] = t.fish;
  const at = t.idle;
  return { active: at.active, d: [near, far, stranger].map((f) => +Math.hypot(f.x - at.x, f.y - at.y, f.z - at.z).toFixed(2)) };
});
check('跟手: a resting pointer brings over the fish that like you, and leaves strangers alone',
  idle2.active && idle2.d[0] < 1.2 && idle2.d[1] < 1.2 && idle2.d[2] > Math.max(idle2.d[0], idle2.d[1]) + 0.3, JSON.stringify(idle2));
await page.mouse.move(100, 20);                     // off the tank, onto the title bar

const welcome = await page.evaluate(() => {
  const t = window.__tank;
  t.fish.length = 0; for (const f of window.__all) t.fish.push(f);
  const sum = t.applyOffline(7200, true);
  const open = t.ui.backOpen();
  const lines = [...document.querySelectorAll('#backList li')].map((n) => n.textContent);
  const greeted = t.fish.filter((f) => f.greetT > 0).length;
  for (let i = 0; i < 150; i++) t.frame(1 / 30);
  const front = t.fish.filter((f) => f.z > 2.0).length;
  t.ui.hideBack();
  return { secs: sum.secs, fish: sum.fish, open, lines, greeted, front, closed: !t.ui.backOpen() };
});
check('回来啦 sums up the time away and the fish come to the front glass',
  welcome.open && welcome.secs === 7200 && welcome.lines.length >= 3 && /2 小时/.test(welcome.lines[0]) && welcome.greeted > 0 && welcome.front > 0 && welcome.closed, JSON.stringify(welcome));

// ── save export and import go through a dialog (Android's WebView has no window.prompt)
// the once-a-second tick may still be about to pay for the fish that was just sold, so let it
// settle before the purse is written into the save
await sleep(1600);
await page.click('#btnSet');
await page.click('#settings [data-act="export"]');
const sv = await page.evaluate(() => {
  const v = document.getElementById('dlgText').value;
  let json = null;
  try { json = JSON.parse(v); } catch (e) { /* reported by the check */ }
  return { open: document.getElementById('dlg').classList.contains('show'), len: v.length, json };
});
check('导出存档 shows the save text in a dialog', sv.open && sv.len > 100 && !!sv.json && sv.json.v === 1 && Array.isArray(sv.json.fish)
  && Number.isFinite(sv.json.coins) && !!sv.json.codex && Array.isArray(sv.json.offers) && Array.isArray(sv.json.eggs), `chars=${sv.len}`);
await page.click('#dlg [data-act="dlgCancel"]');
check('the dialog closes', !(await page.evaluate(() => document.getElementById('dlg').classList.contains('show'))));
await page.evaluate(() => { const t = window.__tank; t.fishSys.clear(); t.decorSys.clear(); });
const emptied = (await info()).fish;
await page.click('#settings [data-act="import"]');
await page.evaluate((text) => { document.getElementById('dlgText').value = text; }, JSON.stringify(sv.json));
await page.click('#dlg [data-act="dlgOk"]');
await sleep(400);
const back = await info();
check('导入存档 restores the exported tank', emptied === 0 && back.fish === sv.json.fish.length && back.decor === sv.json.decor.length && back.coins === sv.json.coins,
  `${emptied} -> ${back.fish}/${back.decor}, coins ${back.coins}`);

// ── a save from before coins, the codex and the shop still opens: it gets the starting coins,
// and whatever is already in the tank counts as discovered
const oldSave = {
  v: 1, savedAt: Date.now(),
  fish: [
    { id: 'old1', sp: 'koi', name: '老鱼', x: -1, y: 2, z: 0, h: 0, sat: 60, aff: 30, gr: 20, born: Date.now(), len: 1.1 },
    { id: 'old2', sp: 'ray', name: '老鳐', x: 1, y: 2, z: 0, h: 0, sat: 60, aff: 0, gr: 5, born: Date.now(), len: 1.4 },
  ],
  decor: [{ id: 'od1', t: 'coral', x: 0, z: 0, r: 0, s: 1, c: 0 }],
  settings: { theme: 'neon', bloom: true, sound: true, autoFeed: false, quality: 'high' },
  goals: {},
};
await page.click('#settings [data-act="import"]');
await page.evaluate((text) => { document.getElementById('dlgText').value = text; }, JSON.stringify(oldSave));
await page.click('#dlg [data-act="dlgOk"]');
await sleep(500);
const migrated = await page.evaluate(() => {
  const t = window.__tank, d = t.codexData();
  return {
    fish: t.fish.length, decor: t.decor.length, coins: t.state.coins, offers: t.shopData().offers.length,
    sp: d.sp.filter((x) => x.got).map((x) => x.id), decorGot: d.decor.filter((x) => x.got).map((x) => x.id),
    names: t.fish.map((f) => f.name).sort(), traits: t.fish.every((f) => !!f.trait),
  };
});
const fullOld = await page.evaluate(() => window.__tank.goals.describe().items.some((i) => i.kind === 'full' && i.done));
check('an old save opens with the starting coins and a back-filled codex',
  migrated.fish === 2 && migrated.decor === 1 && migrated.coins === 60 + (fullOld ? 15 : 0) && migrated.offers === 3
  && migrated.sp.join() === 'koi,ray' && migrated.decorGot.join() === 'coral' && migrated.traits
  && migrated.names.includes('老鱼') && migrated.names.includes('老鳐'), `${JSON.stringify(migrated)} (the "nobody is hungry" goal pays ${fullOld ? 15 : 0})`);
// put the tank from before back, so the reload check below still has something to find
await page.click('#settings [data-act="import"]');
await page.evaluate((text) => { document.getElementById('dlgText').value = text; }, JSON.stringify(sv.json));
await page.click('#dlg [data-act="dlgOk"]');
await sleep(400);
await page.keyboard.press('Escape');

// ── persistence
await page.evaluate(() => window.__tank.save());
const before = await info();
await page.reload({ waitUntil: 'load' });
await ready();
await sleep(800);
const after = await info();
const named = await page.evaluate(() => window.__tank.fish.some((f) => f.name === '测试鱼'));
check('the tank survives a reload', after.fish === before.fish && after.decor === before.decor && after.coins === before.coins && named,
  `${before.fish}/${before.decor}/${before.coins} -> ${after.fish}/${after.decor}/${after.coins}`);

// ── settings and chrome
await page.click('#btnSet');
await page.click('#settings [data-k="theme"][data-v="matrix"]');
const th = await page.evaluate(() => ({ s: window.__tank.state.settings.theme, css: document.documentElement.style.getPropertyValue('--a') }));
check('the theme switch applies', th.s === 'matrix' && th.css === '#3dff7a', JSON.stringify(th));
await page.click('#settings [data-k="bloom"][data-v="false"]');
check('bloom can be switched off', (await page.evaluate(() => window.__tank.bloom.enabled)) === false);
await page.click('#settings [data-k="bloom"][data-v="true"]');
await page.keyboard.press('Escape');
check('Esc closes the settings', !(await page.evaluate(() => document.getElementById('settings').classList.contains('show'))));

// ── the tank itself can be upgraded: a bigger glass box, more room, and it costs coins
await page.click('#btnSet');
const tankUI = await page.evaluate(() => ({
  info: (document.querySelector('#settings .tankinfo') || {}).textContent || '',
  btn: !!document.querySelector('#settings [data-act="upgradeTank"]'),
}));
check('the settings show the tank and the next one',
  /标准缸/.test(tankUI.info) && /宽屏缸/.test(tankUI.info) && tankUI.btn, JSON.stringify(tankUI));
const up = await page.evaluate(() => {
  const t = window.__tank;
  t.state.coins = 5000; t.ui.setCoins(5000);
  const before = t.state.coins;
  const btn = document.querySelector('#settings [data-act="upgradeTank"]');
  btn.click();                                   // the first click only arms it
  const armed = btn.textContent;
  btn.click();
  for (let i = 0; i < 20; i++) t.frame(1 / 60);  // the title bar refreshes a few times a second
  const sizes = [];
  t.scene.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.type === 'PlaneGeometry') sizes.push(+o.geometry.parameters.width.toFixed(2)); });
  return {
    armed, tier: t.state.tank, coins: t.state.coins, before,
    floor: sizes.includes(12), pane: sizes.includes(11.98),
    cap: t.tankState().fish, stat: document.getElementById('stFish').textContent,
    save: JSON.parse(localStorage.getItem('cybertank.save.v1') || '{}').tank,
  };
});
check('upgrading the tank makes the glass bigger, charges for it and is written to the save',
  up.armed === '确认？' && up.tier === 1 && up.coins === up.before - 600 && up.floor && up.pane
  && up.cap === 52 && up.stat.endsWith('/52') && up.save === 1, JSON.stringify(up));
await page.keyboard.press('Escape');
await page.click('#btnShop');
await page.click('#btnCodex');
await page.keyboard.press('KeyH');
const hidden = await page.evaluate(() => ['bar', 'modes', 'palette', 'info', 'settings', 'goals', 'roster', 'shop', 'codex'].every((id) => getComputedStyle(document.getElementById(id)).display === 'none'));
check('H hides the interface, panels included', await page.evaluate(() => document.body.classList.contains('clean')) && hidden);
await sleep(300);
await page.screenshot({ path: path.join(out, 'smoke-clean.png') });
await page.keyboard.press('KeyH');
check('H shows it again', !(await page.evaluate(() => document.body.classList.contains('clean'))));

// ── 重置鱼缸 gives a bare tank again
await page.keyboard.press('Escape');
await page.click('#btnSet');
await page.click('#settings [data-act="reset"]');
await sleep(150);
const rs0 = await info();
await page.click('#settings [data-act="reset"]');
await sleep(400);
const rs1 = await info();
const fullAgain = await page.evaluate(() => window.__tank.goals.describe().items.some((i) => i.kind === 'full' && i.done));
check('重置鱼缸 needs a second click and gives a bare tank again', rs0.fish > 1 && rs1.fish === 1 && rs1.decor === 0 && rs1.eggs === 0 && rs1.coins === 60 + (fullAgain ? 15 : 0), JSON.stringify(rs1));
await page.keyboard.press('Escape');

// ── an empty tank and no coins would be a dead end, so a free fry turns up
await page.evaluate(() => { const t = window.__tank; t.fishSys.clear(); t.state.coins = 0; t.ui.setCoins(0); });
await page.waitForFunction(() => window.__tank.fish.length === 1, { timeout: 8000 });
const free = await page.evaluate(() => ({ toast: document.getElementById('toast').textContent, sp: window.__tank.fish[0].sp.id }));
check('an empty tank with no coins gets a free fry', /送了你一条小鱼/.test(free.toast) && free.sp === 'neon', JSON.stringify(free));

// ── save safety: an import can be undone, and a save that cannot be read is kept exactly as it was
const safety = await page.evaluate(() => {
  const t = window.__tank;
  t.fishSys.clear(); t.decorSys.clear(); t.state.coins = 321;
  t.addFish('koi', { instant: true, name: '备份鱼' });
  t.save();
  const before = { fish: t.fish.length, coins: t.state.coins };
  const backed = t.backupNow();
  t.applySave({ v: 1, fish: [{ id: 'n1', sp: 'neon', name: '新鱼', x: 0, y: 2, z: 0 }], decor: [], settings: {}, goals: {}, coins: 5, codex: {}, offers: [] });
  t.save();
  const imported = t.fish.length;
  const restored = t.restoreBackup();
  return { before, backed, hasBackup: !!t.readBackup(), imported, restored, after: { fish: t.fish.length, coins: t.state.coins, name: t.fish[0] && t.fish[0].name } };
});
check('恢复上一版 brings back the tank from before the last import',
  safety.backed && safety.hasBackup && safety.imported === 1 && safety.restored
  && safety.after.fish === safety.before.fish && safety.after.coins === safety.before.coins && safety.after.name === '备份鱼', JSON.stringify(safety));

const BROKEN = '{"v":1,"fish":[{"sp":"koi","name":"坏掉';
const badScript = await page.evaluateOnNewDocument((raw) => { localStorage.setItem('cybertank.save.v1', raw); }, BROKEN);
await page.reload({ waitUntil: 'load' });
await ready();
await sleep(900);
const broken = await page.evaluate(() => ({
  open: document.getElementById('dlg').classList.contains('show'),
  title: document.getElementById('dlgTitle').textContent,
  text: document.getElementById('dlgText').value,
  kept: localStorage.getItem('cybertank.save.v1.broken'),
  fish: window.__tank.fish.length,
  ok: document.getElementById('dlgOk').textContent,
  cancel: document.getElementById('dlgCancel').textContent,
}));
check('a save that cannot be read is kept as it is and explained instead of being thrown away',
  broken.open && /存档读取失败/.test(broken.title) && broken.text === BROKEN && broken.kept === BROKEN && broken.fish === 1
  && broken.ok === '复制原文' && broken.cancel === '恢复上一版', JSON.stringify({ ...broken, text: broken.text.length + ' chars' }));
await page.click('#dlg [data-act="dlgCancel"]');
await sleep(600);
const recovered = await page.evaluate(() => ({ dlg: document.getElementById('dlg').classList.contains('show'), fish: window.__tank.fish.length, name: window.__tank.fish[0] && window.__tank.fish[0].name, coins: window.__tank.state.coins }));
check('the notice offers the previous version, and one click restores it',
  !recovered.dlg && recovered.fish === 1 && recovered.name === '备份鱼' && recovered.coins >= 321, JSON.stringify(recovered));
// 这个注入脚本会在每次导航时把坏存档写回去，只属于上面这一项检查，做完就摘掉
await page.removeScriptToEvaluateOnNewDocument(badScript.identifier);

// ── a save whose positions are missing or not numbers (JSON has no NaN, it becomes null) must
// still give back every fish, and a long run must never produce a position that is not a number
const mended = await page.evaluate(() => {
  const t = window.__tank;
  const draw = t.composer.render; t.composer.render = () => {};     // 3000 frames of physics, no need to draw them
  const fish = [
    { id: 'm1', sp: 'neon', name: '缺高度', x: 1, y: null, z: 0.5 },
    { id: 'm2', sp: 'shark', name: '全空', x: null, y: null, z: null, h: null },
    { id: 'm3', sp: 'gold', name: '正常', x: -1, y: 2, z: -0.5 },
  ];
  t.applySave({ v: 1, fish, decor: [{ id: 'd1', t: 'kelp', x: -2, z: -1, r: 1, s: 1, c: 0 }, { id: 'd2', t: 'arch', x: 1.2, z: 0.4, r: 2, s: 1, c: 0 }], settings: {}, goals: {}, coins: 100, codex: {}, offers: [] });
  const before = t.fishSys.mended();
  for (let i = 0; i < 240; i++) t.frame(1 / 30);
  const ok = t.fish.every((f) => Number.isFinite(f.x + f.y + f.z + f.heading + f.speed));
  const wrote = JSON.stringify(t.fishSys.serialize());
  // a long soak with a full tank: nothing may ever need rescuing
  t.seedDefault();
  for (const sp of ['neon', 'neon', 'puffer', 'shark', 'gold', 'flying', 'betta', 'koi', 'jelly', 'ray']) t.addFish(sp, { instant: true });
  const r0 = t.fishSys.rescues();
  for (let i = 0; i < 3000; i++) t.frame(1 / 30);
  const soak = t.fish.every((f) => Number.isFinite(f.x + f.y + f.z + f.heading + f.speed));
  t.composer.render = draw;
  return { mended: before, ok, nulls: /"y":null/.test(wrote), r0, rescues: t.fishSys.rescues(), soak, n: t.fish.length };
});
check('a save with missing positions gives every fish back, and a long run never loses one',
  mended.mended === 2 && mended.ok && !mended.nulls && mended.rescues === mended.r0 && mended.soak, JSON.stringify(mended));

// ── the size of the tank is part of the save: it comes back the size it was left at.
// A second page is used, because this one reloads with a deliberately broken save injected.
await page.evaluate(() => { const t = window.__tank; t.state.coins = 9999; t.applyTank(1); t.save(); });
const page2 = await browser.newPage();
await page2.goto(url, { waitUntil: 'load' });
await page2.waitForFunction('window.__tank && window.__tank.ready', { timeout: 60000 });
await sleep(700);
const tankBack = await page2.evaluate(() => {
  const t = window.__tank, s = t.tankState();
  return { tier: t.state.tank, name: s.name, size: s.size, cap: s.fish, stat: document.getElementById('stFish').textContent };
});
await page2.close();
check('the tank comes back the size it was left at',
  tankBack.tier === 1 && tankBack.name === '宽屏缸' && tankBack.size[0] === 12 && tankBack.cap === 52 && tankBack.stat.endsWith('/52'), JSON.stringify(tankBack));

// ── the ten new fish: the catalogue, the new body plans, and the little acts they came with
const NEW10 = ['sword', 'sail', 'guppy', 'catfish', 'salamander', 'mech-crab', 'mech-turtle', 'mech-octopus', 'mech-jelly', 'mech-drone'];
await page.keyboard.press('Digit3');
await sleep(250);
const cat10 = await page.evaluate((ids) => {
  const t = window.__tank, sp = t.species;
  const row = (id) => { const s = sp.find((x) => x.id === id); return s ? { id, name: s.name, price: s.price, rarity: s.rarity, kind: s.kind, len: s.len[0] } : null; };
  return {
    total: sp.length,
    rows: ids.map(row),
    palette: [...document.querySelectorAll('#palette [data-fish]')].map((b) => b.dataset.fish),
    codex: t.codexData().sp.length,
    smallest: sp.reduce((a, b) => (b.len[0] < a.len[0] ? b : a)).id,
    first15: sp.slice(0, 15).map((x) => x.id).join(','),
  };
}, NEW10);
check('the ten 1.3 fish are still in the catalogue, and only the ordinary one is in the palette',
  cat10.total === 70 && cat10.rows.every((r) => r && r.price > 0 && r.rarity >= 0 && r.rarity <= 2)
  && cat10.palette.includes('guppy') && !cat10.palette.includes('sword') && !cat10.palette.includes('mech-drone')
  && cat10.smallest === 'guppy' && cat10.codex === 35
  && cat10.first15 === 'neon,gold,koi,jelly,eel,betta,clown,puffer,ray,shark,flying,angel,seahorse,dragon,angler',
  JSON.stringify({ total: cat10.total, codex: cat10.codex, palette: cat10.palette, rows: cat10.rows.map((r) => `${r.name}·${r.price}·R${r.rarity}`) }));

// ── the ten 1.4 species, the four new mutations, and the card codex
const NEW14 = ['candy', 'goby', 'disc', 'lion', 'pike', 'mandarin', 'oar', 'whale', 'phoenix', 'aurora'];
const cat14 = await page.evaluate((ids) => {
  const t = window.__tank, sp = t.species;
  const row = (id) => { const s = sp.find((x) => x.id === id); return s ? { id, name: s.name, price: s.price, rarity: s.rarity, pat: s.pat, kind: s.kind } : null; };
  const raws = ids.map(row);
  return {
    total: sp.length, codex: t.codexData().sp.length,
    rows: raws, pats: raws.map((r) => r && r.pat),
    tail: sp.filter((s) => !s.real).slice(-10).map((x) => x.id).join(','),
    palette: [...document.querySelectorAll('#palette [data-fish]')].map((b) => b.dataset.fish),
    smallest: sp.reduce((a, b) => (b.len[0] < a.len[0] ? b : a)).id,
    first15: sp.slice(0, 15).map((x) => x.id).join(','),
  };
}, NEW14);
check('ten more 1.4 species are appended with their own patterns and a spread of rarities',
  cat14.total === 70 && cat14.codex === 35 && cat14.rows.every((r) => r && r.kind === 0 && r.price > 0 && r.rarity >= 0 && r.rarity <= 2)
  && new Set(cat14.pats).size === 10 && cat14.pats.every((p) => p >= 21 && p <= 30)
  && cat14.tail === NEW14.join(',')
  && cat14.palette.length === 12 && ['candy', 'goby', 'disc'].every((id) => cat14.palette.includes(id))
  && !['lion', 'pike', 'whale', 'phoenix', 'aurora'].some((id) => cat14.palette.includes(id))
  && cat14.smallest === 'guppy'
  && cat14.first15 === 'neon,gold,koi,jelly,eel,betta,clown,puffer,ray,shark,flying,angel,seahorse,dragon,angler',
  JSON.stringify({ ...cat14, rows: cat14.rows.map((r) => r && `${r.name}·${r.price}·R${r.rarity}·p${r.pat}`) }));
await page.keyboard.press('Digit1');
await sleep(150);

const ten2 = await page.evaluate(() => {
  const t = window.__tank;
  const env = { food: [], decor: [], attractor: { active: false }, chasers: 0, leader: null, camera: t.camera };
  const saved = t.fish.slice();
  const mine = [];
  const mk = (sp, o) => { const f = t.addFish(sp, { x: 0, y: 3, z: 0, gr: 999, instant: true, aff: 0, sat: 100, ...o }); mine.push(f); return f; };
  const only = (list) => { t.fish.length = 0; for (const f of list) t.fish.push(f); };
  const box = (f) => {
    const a = f.mesh.geometry.attributes.position.array;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < a.length; i += 3) {
      if (a[i] < x0) x0 = a[i]; if (a[i] > x1) x1 = a[i];
      if (a[i + 1] < y0) y0 = a[i + 1]; if (a[i + 1] > y1) y1 = a[i + 1];
    }
    return { x: x1 - x0, y: y1 - y0 };
  };
  const parts = (f) => [...new Set(Array.from(f.mesh.geometry.attributes.aPart.array))].sort((a, b) => a - b);
  // ── the body plans (2.2 起外形会随机，这里固定中性基因型比较各鱼种本来的身形)
  const body = {};
  const NEUTRAL = { g: { c: 'CC', p: 'PP', f: 'Ff', b: 'Bb' } };
  for (const id of ['sword', 'sail', 'guppy', 'catfish', 'salamander', 'mech-crab', 'mech-turtle', 'mech-octopus', 'mech-jelly', 'mech-drone', 'flying', 'dragon']) {
    const f = mk(id, NEUTRAL);
    body[id] = { box: box(f), parts: parts(f), verts: f.mesh.geometry.attributes.position.count, kind: f.mat.uniforms.uKind.value, pat: f.sp.pat };
  }
  const water = t.tankState().size[1] - 0.5;
  const acts = {};

  // 剑鱼：朝一个方向直线猛冲
  {
    const f = mk('sword', { x: -2, y: 3, z: 0 });
    only([f]);
    f.dashCd = 0;
    t.fishSys.update(1 / 30, 0, env);
    const started = f.dashT > 0;
    const h0 = f.heading;
    for (let i = 1; i <= 30; i++) t.fishSys.update(1 / 30, i / 30, env);
    acts.dash = { started, speed: f.speed, sp: f.sp.speed, turn: Math.abs(f.heading - h0) };
  }
  // 旗鱼：跃出水面，但出不了玻璃缸
  {
    const f = mk('sail', { x: 0, y: water - 1.2, z: 0 });
    only([f]);
    f.jumpCd = 0;
    t.fishSys.update(1 / 30, 0, env);
    const started = f.jumpT > 0, vy = f.jumpVy;
    const y0 = f.y;
    let maxY = f.y;
    for (let i = 1; i <= 45; i++) { t.fishSys.update(1 / 30, i / 30, env); maxY = Math.max(maxY, f.y); }
    acts.jump = { started, vy, rose: maxY - y0, maxY, water };
  }
  // 孔雀鱼：成群游动（对照组是两条各游各的金鱼）。
  // 鱼出生时的小偏移来自 Math.random，这里固定种子，免得随机偏移恰好让两条鱼凑在一起而误判。
  {
    const realRandom = Math.random;
    let seed = 2024;
    Math.random = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let tt = Math.imul(seed ^ (seed >>> 15), 1 | seed); tt = (tt + Math.imul(tt ^ (tt >>> 7), 61 | tt)) ^ tt; return ((tt ^ (tt >>> 14)) >>> 0) / 4294967296; };
    try {
      // sat 29：让这一对不参加按真实时钟触发的「鱼和鱼一起玩」（那件事由会话时钟决定，没法用种子复现），
      // 这里只比较：群游的孔雀鱼 vs 各游各的金鱼。
      // 计时器本身仍会被 update 扣减（到点会吞掉两个随机数），先用固定种子把它重置一遍，结果才可复现。
      only([]); t.fishSys.loadEggs([]); t.fishSys.update(10, 0, env);
      const a = mk('guppy', { x: -1.2, y: 3, z: 0, sat: 29 }), b = mk('guppy', { x: 1.2, y: 3, z: 0, sat: 29 });
      const c = mk('gold', { x: -1.2, y: 3, z: 0, sat: 29 }), d = mk('gold', { x: 1.2, y: 3, z: 0, sat: 29 });
      only([a, b]);
      let gs = 0, gn = 0;
      for (let i = 0; i < 240; i++) { t.fishSys.update(1 / 30, i / 30, env); if (i > 120) { gs += Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); gn++; } }
      only([c, d]);
      let cs = 0, cn = 0;
      for (let i = 0; i < 240; i++) { t.fishSys.update(1 / 30, i / 30, env); if (i > 120) { cs += Math.hypot(c.x - d.x, c.y - d.y, c.z - d.z); cn++; } }
      acts.school = { guppy: gs / gn, control: cs / cn, flag: a.sp.school === true };
    } finally { Math.random = realRandom; }
  }
  // 机械蟹：永远侧对前进方向
  {
    const f = mk('mech-crab', { x: 0, y: 1, z: 0 });
    only([f]);
    for (let i = 0; i < 40; i++) t.fishSys.update(1 / 30, i / 30, env);
    acts.crab = { off: Math.abs(f.mesh.rotation.y - (-f.heading - Math.PI / 2)), moved: Math.hypot(f.x, f.z), flag: f.sp.sideways === true };
  }
  // 机械章鱼：过一会儿换一套霓虹配色
  {
    const f = mk('mech-octopus', { x: 0, y: 3, z: 0 });
    only([f]);
    const c0 = f.mat.uniforms.uColA.value.getHexString();
    for (let i = 0; i < 420; i++) t.fishSys.update(1 / 30, i / 30, env);
    acts.octo = { c0, c1: f.mat.uniforms.uColA.value.getHexString() };
  }
  // 机械水母：上下漂
  {
    const f = mk('mech-jelly', { x: 0, y: 3, z: 0 });
    only([f]);
    // 给它一个正上方的目标：不然第一个随机目标可能和它同高，垂直速度就看运气了
    f.retarget = 99; f.gx = f.x; f.gy = f.y + 1.4; f.gz = f.z;
    let lo = 9, hi = -9, vy = 0;
    for (let i = 0; i < 240; i++) {
      t.fishSys.update(1 / 30, i / 30, env);
      lo = Math.min(lo, f.y); hi = Math.max(hi, f.y); vy = Math.max(vy, Math.abs(f.vy));
    }
    acts.jelly = { range: hi - lo, vy, flag: f.sp.float === true };
  }
  // 潜航无人机：沿着自己的环形航线巡逻
  {
    const f = mk('mech-drone', { x: 1.6, y: 3, z: 0 });
    only([f]);
    // 固定巡逻环并让鱼从环上出发：否则随机的环心/起点会让 min 和 path 跟着随机数抖
    f.patrolSet = true; f.patrolA = 0; f.pCx = 0; f.pCz = 0; f.pCy = 3; f.pR = 1.6;
    const ds = [];
    let path = 0, px = f.x, pz = f.z;
    for (let i = 0; i < 600; i++) {
      t.fishSys.update(1 / 30, i / 30, env);
      ds.push(Math.hypot(f.x - f.pCx, f.z - f.pCz));
      path += Math.hypot(f.x - px, f.z - pz); px = f.x; pz = f.z;
    }
    acts.drone = { max: Math.max(...ds), min: Math.min(...ds), path, r: f.pR, flag: f.sp.patrol === true };
  }  // put the tank back and take the fish we made out of the scene
  only(saved);
  for (const f of mine) { t.scene.remove(f.mesh); t.scene.remove(f.sprite); f.mat.dispose(); f.sprite.material.dispose(); }
  return { body, acts, water };
});
check('the new fish get new bodies: a sword, a sail, whiskers, little legs, and three machines',
  ten2.body.sword.parts.includes(5) && ten2.body.catfish.parts.includes(6)
  && ten2.body.sail.box.y > ten2.body.flying.box.y * 1.8
  && ten2.body.salamander.verts > ten2.body.dragon.verts && ten2.body.salamander.box.x > ten2.body.salamander.box.y * 2
  && ten2.body['mech-crab'].kind === 6 && ten2.body['mech-turtle'].kind === 6
  && ten2.body['mech-octopus'].kind === 7 && ten2.body['mech-jelly'].kind === 7
  && ten2.body['mech-drone'].kind === 8
  && ten2.body['mech-crab'].verts !== ten2.body['mech-turtle'].verts
  && ten2.body['mech-octopus'].verts !== ten2.body['mech-jelly'].verts
  && ten2.body['mech-drone'].verts !== ten2.body['mech-crab'].verts,
  JSON.stringify({ sword: ten2.body.sword.parts, catfish: ten2.body.catfish.parts, sailY: [ten2.body.sail.box.y, ten2.body.flying.box.y], salamander: [ten2.body.salamander.verts, ten2.body.dragon.verts], kinds: [ten2.body['mech-crab'].kind, ten2.body['mech-turtle'].kind, ten2.body['mech-octopus'].kind, ten2.body['mech-jelly'].kind, ten2.body['mech-drone'].kind] }));
check('霓虹剑鱼 dashes in a straight line, 量子旗鱼 jumps out of the water but stays in the glass',
  ten2.acts.dash.started && ten2.acts.dash.speed > ten2.acts.dash.sp * 1.6 && ten2.acts.dash.turn < 1.2
  && ten2.acts.jump.started && ten2.acts.jump.vy > 4 && ten2.acts.jump.rose > 0.2
  && ten2.acts.jump.maxY > ten2.acts.jump.water - 0.5 && ten2.acts.jump.maxY <= ten2.acts.jump.water - 0.2,
  JSON.stringify(ten2.acts.dash) + ' | ' + JSON.stringify(ten2.acts.jump));
check('光谱孔雀鱼 swims in a shoal, and the mechanical ones do their own thing',
  ten2.acts.school.flag && ten2.acts.school.guppy < 1.7 && ten2.acts.school.guppy < ten2.acts.school.control - 0.3
  && ten2.acts.crab.flag && ten2.acts.crab.off < 0.01 && ten2.acts.crab.moved > 0.15
  && ten2.acts.octo.c0 !== ten2.acts.octo.c1
  && ten2.acts.jelly.flag && ten2.acts.jelly.vy > 0.02
  && ten2.acts.drone.flag && ten2.acts.drone.path > 3 && (ten2.acts.drone.max - ten2.acts.drone.min) > 0.1
  && ten2.acts.drone.max < ten2.acts.drone.r * 2 && ten2.acts.drone.min > ten2.acts.drone.r * 0.1,
  JSON.stringify({ school: ten2.acts.school, crab: ten2.acts.crab, octo: ten2.acts.octo, jelly: ten2.acts.jelly, drone: ten2.acts.drone }));

// ── the ten new fish live in the tank for a long time without a single one going wrong
const ten3 = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  const ids = ['sword', 'sail', 'guppy', 'catfish', 'salamander', 'mech-crab', 'mech-turtle', 'mech-octopus', 'mech-jelly', 'mech-drone'];
  for (const id of ids) t.addFish(id, { instant: true, gr: 999, aff: 0, sat: 100 });
  const r0 = t.fishSys.rescues();
  const draw = t.composer.render; t.composer.render = () => {};
  for (let i = 0; i < 3000; i++) t.frame(1 / 30);
  t.composer.render = draw;
  const water = t.tankState().size[1] - 0.5;
  return {
    n: t.fish.length,
    kinds: [...new Set(t.fish.map((f) => f.sp.id))].length,
    rescues: t.fishSys.rescues() - r0,
    finite: t.fish.every((f) => Number.isFinite(f.x + f.y + f.z + f.heading + f.speed + f.pitch + f.bank)),
    inside: t.fish.every((f) => f.y >= 0 && f.y <= water && Math.abs(f.x) < 8 && Math.abs(f.z) < 5),
    nulls: /"y":null/.test(JSON.stringify(t.fishSys.serialize())),
  };
});
check('all ten new fish swim for a long time without one of them going wrong or getting lost',
  ten3.n === 11 && ten3.kinds === 11 && ten3.rescues === 0 && ten3.finite && ten3.inside && !ten3.nulls, JSON.stringify(ten3));

// ── 鱼的尺寸：成鱼占的长度就是它的 len，最大的鱼也远小于鱼缸；巨型变异读档不会越长越大
const sizeChk = await page.evaluate(() => {
  const t = window.__tank, water = t.tankState().size[1] - 0.5, tankW = t.tankState().size[0];
  const saved = t.fish.slice();
  const only = (list) => { t.fish.length = 0; for (const f of list) t.fish.push(f); };
  only([]);
  const box = (f) => {
    const a = f.mesh.geometry.attributes.position.array;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < a.length; i += 3) {
      if (a[i] < x0) x0 = a[i]; if (a[i] > x1) x1 = a[i];
      if (a[i + 1] < y0) y0 = a[i + 1]; if (a[i + 1] > y1) y1 = a[i + 1];
    }
    return Math.max(x1 - x0, y1 - y0) * f.mesh.scale.x;      // 成鱼：最长的一维
  };
  const rows = [];
  for (const s of t.species) {
    for (const mut of [null, 'giant']) {
      const f = t.addFish(s.id, { instant: true, gr: s.growMax, mut, aff: 0, sat: 100 });
      rows.push({ id: s.id, mut: mut || '-', len: f.len, size: box(f) });
      t.fishSys.remove(f);
    }
  }
  // 存了再读：巨型变异的长度必须一模一样（以前每读一次档就再乘一次 1.3）
  const g = t.addFish('shark', { instant: true, gr: 60, mut: 'giant' });
  const len0 = g.len;
  const ser = t.fishSys.serialize();
  t.fishSys.remove(g);
  t.fishSys.load(ser);
  const len1 = t.fish[0].len;
  t.fishSys.remove(t.fish[0]);
  // 一份被反复放大坏了的老存档（5.5 长的巨型鲨鱼）读回来会被收回本鱼种的上限
  t.fishSys.load([{ id: 'x1', sp: 'shark', name: '巨', x: 0, y: 2, z: 0, len: 5.5, mut: 'giant', gr: 60 }]);
  const len2 = t.fish[0].len;
  t.fishSys.remove(t.fish[0]);
  only(saved);
  return {
    rows, water, tankW, len0, len1, len2,
    maxRatio: Math.max(...rows.map((r) => r.size / tankW)),
    maxSize: Math.max(...rows.map((r) => r.size)),
    maxH: Math.max(...rows.map((r) => r.size)),
    worstFit: Math.max(...rows.map((r) => Math.abs(r.size - r.len) / r.len)),
  };
});
check('every fish is the size its len says, and even the biggest one fits the tank',
  sizeChk.worstFit < 0.02 && sizeChk.maxRatio < 0.3 && sizeChk.maxSize < sizeChk.water * 0.6, JSON.stringify(sizeChk));
check('a giant stays the same size across a save and a load, and a bloated old save is brought back to the limit',
  Math.abs(sizeChk.len0 - sizeChk.len1) < 0.002 && sizeChk.len0 > 2.0 && sizeChk.len0 <= 2.0 * 1.3 * 1.02 + 1e-6
  && sizeChk.len2 <= 2.0 * 1.3 * 1.02 + 1e-6 && sizeChk.len2 < 3, JSON.stringify({ len0: sizeChk.len0, len1: sizeChk.len1, len2: sizeChk.len2 }));

// ── 灵性互动：亲近学会小把戏、伙伴同演、结伴同行；缸里随缘的小游戏：戳泡泡、缸底闪光
const life = await page.evaluate(() => {
  const t = window.__tank, real = Math.random, out = {};
  const env = { food: [], decor: [], attractor: { active: false }, idle: { active: false }, poke: { active: false }, chasers: 0, leader: null, camera: t.camera };
  const saved = t.fish.slice(), mine = [];
  const only = (list) => { t.fish.length = 0; for (const f of list) t.fish.push(f); };
  const add = (sp, o) => { const f = t.addFish(sp, { instant: true, gr: 999, sat: 100, ...o }); mine.push(f); return f; };
  only([]);
  // 1) 亲近的门槛一过就学会一个小把戏，有提示也有金币
  const a = add('gold', { aff: 48, x: 0, y: 3, z: 0 });
  const c0 = t.state.coins, before = a.trick;
  a.petCd = 0; t.fishSys.pet(a);
  out.learn = { before, after: a.trick, valid: t.tricks.some((x) => x.id === a.trick), coins: t.state.coins - c0, toast: document.getElementById('toast').textContent };
  // 2) 翻滚把戏：身体真的转起来，头顶冒星，结束后照常游，数值始终有限
  const b = add('neon', { aff: 60, x: 0, y: 3, z: 0 });
  b.trick = 'roll'; b.trickT = 0; b.trickCd = 0; b.napCd = 999; b.retarget = 99;
  only([b]);
  const started = t.fishSys.startTrick(b), star = b.spriteKind === 'star' && b.spriteT > 0;
  out.savedTk = t.fishSys.serialize()[0].tk;
  const q0 = b.mesh.quaternion.toArray();
  let maxQ = 0;
  for (let i = 0; i < 75; i++) {
    t.fishSys.update(1 / 30, i / 30, env);
    const q = b.mesh.quaternion.toArray();
    maxQ = Math.max(maxQ, Math.abs(q[0] - q0[0]) + Math.abs(q[1] - q0[1]) + Math.abs(q[2] - q0[2]) + Math.abs(q[3] - q0[3]));
  }
  out.roll = { started, star, maxQ, done: b.trickT, finite: [b.x, b.y, b.z, b.heading, b.pitch, b.bank].every(Number.isFinite) };
  // 3) 伙伴跟着一起演，转圈把戏真的在转
  const p1 = add('gold', { aff: 70, x: 0, y: 3, z: 0 }), p2 = add('gold', { aff: 70, x: 0.8, y: 3, z: 0 });
  p1.trick = 'spin'; p2.trick = 'loop'; p1.trickT = p2.trickT = 0; p1.trickCd = p2.trickCd = 999; p1.napCd = p2.napCd = 999;   // 这一帧别让它自己先演起来，由下面手动开场
  p1.excited = p2.excited = 0.9;                        // 别让这一帧正好被随机触发的「一起玩」抢走
  p1.bond = p2.id; p2.bond = p1.id;
  only([p1, p2]);
  t.fishSys.update(1 / 30, 0, env);
  // 这一帧可能随机挑中了「贴贴」之类的动作，会把伙伴占成忙碌；手动开场前先清掉
  for (const q of [p1, p2]) { q.cuddleT = 0; q.greetT = 0; q.act = null; q.target = null; q.napT = 0; q.scootT = 0; }
  const join = t.fishSys.startTrick(p1);
  let spin = 0, h = p1.heading;
  for (let i = 0; i < 30; i++) { t.fishSys.update(1 / 30, i / 30, env); spin += Math.abs(Math.atan2(Math.sin(p1.heading - h), Math.cos(p1.heading - h))); h = p1.heading; }
  out.partner = { join, aOn: p1.trickT > 0, bOn: p2.trickT > 0, spin, finite: [p1.x, p2.x, p1.y, p2.y].every(Number.isFinite) };
  // 4) 结伴同行：闲逛时挑的位置就在伙伴身边
  const w1 = add('gold', { aff: 0, x: -2.5, y: 3, z: 0 }), w2 = add('gold', { aff: 0, x: 2.5, y: 3, z: 0 });
  w1.bond = w2.id; w2.bond = w1.id; w1.trick = w2.trick = null; w1.napCd = w2.napCd = 999; w1.retarget = 0; w2.retarget = 0;
  only([w1, w2]);
  Math.random = () => 0.1;
  t.fishSys.update(1 / 30, 0, env);
  Math.random = real;
  out.travel = { dx: Math.abs(w1.gx - w2.x), dz: Math.abs(w1.gz - w2.z), near: Math.abs(w1.gx - w2.x) <= 0.91 && Math.abs(w1.gz - w2.z) <= 0.71 };
  // put the tank back and take out the fish we made
  for (const m of mine) { only([m]); t.fishSys.remove(m); }
  only(saved);
  return out;
});
check('a fish that gets to 亲近 learns a trick, and a trick really moves the fish it belongs to',
  life.learn.before === null && life.learn.valid && life.learn.after && life.learn.coins === 20 && /学会了小把戏/.test(life.learn.toast)
  && life.roll.started && life.roll.star && life.roll.maxQ > 1.5 && life.roll.done === 0 && life.roll.finite && life.savedTk === 'roll',
  JSON.stringify({ learn: life.learn, roll: life.roll, tk: life.savedTk }));
check('a 伙伴 joins the trick, spins along, and the two like to swim side by side',
  life.partner.join && life.partner.aOn && life.partner.bOn && life.partner.spin > 3 && life.partner.finite && life.travel.near,
  JSON.stringify({ partner: life.partner, travel: life.travel }));

// ── 敲缸：在观赏里点一下空白水面，亲近的鱼会游过来
await page.keyboard.press('Digit1');
await sleep(150);
const poke0 = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  const f = t.addFish('neon', { instant: true, gr: 999, aff: 60, sat: 100, x: -1.5, y: 3, z: 0 });
  f.trickCd = 999; f.napCd = 999; f.retarget = 99;
  t.select(null);
  const s = t.screenOf({ x: 1.2, y: 3, z: 0, kind: 'fish' });
  return { sx: s[0], sy: s[1], fish: [f.x, f.z] };
});
await page.mouse.click(poke0.sx, poke0.sy);
await sleep(120);
const poke1 = await page.evaluate(() => {
  const t = window.__tank, f = t.fish[0];
  const out = { set: t.poke.until > t.state.time, sel: t.state.sel ? (t.state.sel.name || t.state.sel.kind) : null, mode: t.state.mode };
  const env = { food: t.fx.food, decor: t.decor, attractor: { active: false }, idle: { active: false }, poke: t.poke, chasers: 0, leader: null, camera: t.camera };
  out.d0 = Math.hypot(f.x - t.poke.x, f.z - t.poke.z);
  t.poke.active = true;
  for (let i = 0; i < 120; i++) t.fishSys.update(1 / 30, i / 30, env);
  out.d1 = Math.hypot(f.x - t.poke.x, f.z - t.poke.z);
  return out;
});
check('tapping the empty water makes the nearby 亲近 fish come over to look',
  poke1.set && poke1.mode === 'view' && !poke1.sel && poke1.d0 > 1.8 && poke1.d1 < poke1.d0 - 1.2, JSON.stringify(poke1));

// ── 戳泡泡：真鼠标点破一颗（+1 金币），再把剩下两颗点破，整簇奖励到账
const pop0 = await page.evaluate(() => {
  const t = window.__tank;
  t.goals.checkAch({ fish: t.fish.length, decor: t.decor.length });     // 先把到点的里程碑结掉，金币差额才只来自这一次点击
  const c0 = t.state.coins;
  const id = t.fx.spawnPop(0, 0, 3, t.playCfg);
  t.play.cluster = { id, total: 3, popped: 0, x: 0, z: 0 };
  const b = t.fx.pops.find((x) => !x.dead), s = t.screenOf({ x: b.x, y: b.y, z: b.z, kind: 'fish' });
  return { c0, sx: s[0], sy: s[1] };
});
await page.mouse.click(pop0.sx, pop0.sy);
await sleep(150);
const pop1 = await page.evaluate((c0) => {
  const t = window.__tank, left0 = t.fx.pops.filter((b) => !b.dead).length;
  const got1 = t.state.coins - c0, c1 = t.state.coins;
  let n = 0;
  for (;;) { const b = t.fx.pops.find((x) => !x.dead); if (!b) break; const s = t.screenOf({ x: b.x, y: b.y, z: b.z, kind: 'fish' }); if (!t.collectAt(s[0], s[1])) break; n++; }
  return { left0, got1, n, rest: t.state.coins - c1, toast: document.getElementById('toast').textContent, total: t.play.cluster.total };
}, pop0.c0);
check('a bright bubble pops with a real click, and popping the whole cluster pays the bonus',
  pop1.left0 === 2 && pop1.got1 === 1 && pop1.n === 2 && pop1.rest === 2 + 4 && pop1.total === 0 && /泡泡全戳破了/.test(pop1.toast),
  JSON.stringify({ ...pop1, cfg: { coin: 1, bonus: 4 } }));

// ── 缸底闪光：真鼠标点一下，挖到一小袋金币
const dig0 = await page.evaluate(() => {
  const t = window.__tank;
  t.goals.checkAch({ fish: t.fish.length, decor: t.decor.length });     // 同上：别让里程碑的金币混进来
  const c0 = t.state.coins;
  t.fx.spawnDig(0.4, 0.3, 20);
  const d = t.fx.digs[t.fx.digs.length - 1];
  t.frame(1 / 60);
  const s = t.screenOf({ x: d.x, y: 0.45, z: d.z, kind: 'fish' });
  return { c0, sx: s[0], sy: s[1] };
});
await page.mouse.click(dig0.sx, dig0.sy);
await sleep(150);
const dig1 = await page.evaluate((c0) => {
  const t = window.__tank;
  return { coins: t.state.coins - c0, left: t.fx.digs.filter((g) => !g.dead).length };
}, dig0.c0);
check('a sparkle on the floor pays a few coins with a real click',
  dig1.coins >= 4 && dig1.coins <= 9 && dig1.left === 0, JSON.stringify(dig1));

// ── 随缘出现：要先摆上对应的装饰才会冒；出现的位置就在那件装饰旁边；飘走的泡泡不扣任何东西；
// 频率也调低了（2.1：BUBBLE_EVERY 90～180 秒、DIG_EVERY 150～280 秒，缸底一次只闪一个）
const auto = await page.evaluate(() => {
  const t = window.__tank;
  t.resetPlay();
  const c0 = t.state.coins, p0 = t.fx.pops.filter((b) => !b.dead).length, g0 = t.fx.digs.filter((g) => !g.dead).length;
  // ① 空的缸：到点了也什么都不会冒，计时器停在 0 等着装饰
  t.play.bubT = 0.001; t.play.digT = 0.001;
  t.frame(0.05);
  const noDecor = { pops: t.fx.pops.filter((b) => !b.dead).length, digs: t.fx.digs.filter((g) => !g.dead).length, bubT: t.play.bubT, digT: t.play.digT };
  // ② 只摆一件跟泡泡、闪光都无关的装饰（水草）：仍然不解锁
  const kelp = t.addDecor('kelp', { x: 0, z: 0 });
  t.play.bubT = 0.001; t.play.digT = 0.001;
  t.frame(0.05);
  const kelpOnly = { pops: t.fx.pops.filter((b) => !b.dead).length, digs: t.fx.digs.filter((g) => !g.dead).length };
  t.decorSys.remove(kelp); t.resetPlay();
  // ③ 摆上气泡柱和沉没宝箱：一簇泡泡和一点闪光只在它们旁边出现
  const vent = t.addDecor('vent', { x: -3, z: -0.8 }), chest = t.addDecor('treasure', { x: 2.5, z: 0.6 });
  t.play.bubT = 0.001; t.play.digT = 0.001;
  t.frame(0.05);
  const pops = t.fx.pops.filter((b) => !b.dead), digs = t.fx.digs.filter((g) => !g.dead);
  const p1 = pops.length, g1 = digs.length, total = t.play.cluster.total;
  const popD = pops.length ? Math.max(...pops.map((b) => Math.hypot(b.x - vent.x, b.z - vent.z))) : 99;
  const digD = digs.length ? Math.hypot(digs[0].x - chest.x, digs[0].z - chest.z) : 99;
  // 让其中一颗自己漂出水面：这一簇的奖励没了，但金币一分不少
  const b = t.fx.pops.find((x) => !x.dead); b.y = 99;
  t.frame(1 / 30); t.frame(1 / 30);
  const out = {
    c0, p0, g0, noDecor, kelpOnly, p1, g1, total, popD: +popD.toFixed(2), digD: +digD.toFixed(2),
    afterEscape: t.fx.pops.filter((x) => !x.dead).length, cluster: t.play.cluster.total, coins: t.state.coins - c0,
    every: [t.playCfg.BUBBLE_EVERY[0], t.playCfg.BUBBLE_EVERY[1], t.playCfg.DIG_EVERY[0], t.playCfg.DIG_EVERY[1]],
    count: t.playCfg.BUBBLE_COUNT.slice(),
  };
  t.decorSys.remove(vent); t.decorSys.remove(chest); t.resetPlay();
  out.clean = { pops: t.fx.pops.filter((x) => !x.dead).length, digs: t.fx.digs.filter((x) => !x.dead).length, decor: t.decor.length };
  return out;
});
check('bubbles and floor sparkles need their decoration first, then show up beside it, and a bubble that floats away costs nothing',
  auto.p0 === 0 && auto.g0 === 0 && auto.noDecor.pops === 0 && auto.noDecor.digs === 0 && auto.noDecor.bubT === 0 && auto.noDecor.digT === 0
  && auto.kelpOnly.pops === 0 && auto.kelpOnly.digs === 0
  && auto.p1 >= 3 && auto.p1 <= auto.count[1] && auto.total === auto.p1 && auto.g1 === 1 && auto.popD < 1.9 && auto.digD < 2.0
  && auto.afterEscape === auto.p1 - 1 && auto.cluster === 0 && auto.coins === 0
  && auto.every[0] >= 90 && auto.every[1] >= 180 && auto.every[2] >= 150 && auto.every[3] >= 280 && auto.clean.pops === 0 && auto.clean.digs === 0 && auto.clean.decor === 0,
  JSON.stringify(auto));

// ── 1.5：鱼种速度差距、贴底鱼始终贴底、小把戏要成鱼才能学会
const feel = await page.evaluate(() => {
  const t = window.__tank, saved = t.fish.slice(), mine = [], out = {};
  const only = (list) => { t.fish.length = 0; for (const f of list) t.fish.push(f); };
  const add = (sp, o) => { const f = t.addFish(sp, { instant: true, sat: 100, ...o }); mine.push(f); return f; };
  // ① 不同鱼种的实际速度（speedOf）拉开距离：旗鱼最快要 1.6 左右，金鱼 0.43，水母只有 0.13
  const so = (id) => t.fishSys.speedOf(t.species.find((s) => s.id === id));
  out.speed = { sail: so('sail'), sword: so('sword'), flying: so('flying'), gold: so('gold'), catfish: so('catfish'), jelly: so('jelly') };
  // ② 贴底鱼：跟着高处的光标、被敲缸吸引、自由游动时都一直贴在缸底；普通鱼在同样的环境里会游上去
  only([]);
  const env = { food: [], decor: [], attractor: { x: 2, y: 4.2, z: 0, active: true }, idle: { active: false }, poke: { x: 0, y: 4.5, z: 0, active: true }, chasers: 0, leader: null, camera: t.camera };
  out.bottom = {};
  const realRnd = Math.random;
  let kr = 0; const seqR = [0.11, 0.53, 0.87, 0.29, 0.71, 0.05, 0.61, 0.39];   // 固定随机，免得随机性格让结果飘
  Math.random = () => seqR[kr++ % seqR.length];
  // 清掉之前留下的鱼卵，并把「鱼和鱼一起玩」的计时器用固定序列重置：
  // 否则它会带着真实时间里剩下的秒数进入这里，吞掉几个随机数，让每轮结果不一样。
  t.fishSys.loadEggs([]); only([]); t.fishSys.update(10, 0, env);
  for (const id of ['goby', 'mech-crab', 'catfish', 'salamander', 'eel', 'gold']) {
    // 固定性格：随机到「慵懒」时普通鱼也会贴着缸底，金鱼就测不出「普通鱼会游上去」了
    const f = add(id, { gr: 999, aff: 0, x: -3, y: 1.0, z: 0, tr: 'glutton' });
    f.trickCd = 999; f.napCd = 999; f.retarget = 0;
    only([f]);
    let lo = 9, hi = -9, moved = 0, px = f.x, pz = f.z;
    env.attractor.active = true;                                // 每条鱼都从「跟着高处的光标」开始（上一条鱼把光标关掉了）
    for (let i = 0; i < 360; i++) {
      if (i === 180) env.attractor.active = false;              // 之后不再跟着光标，只剩敲缸和自由游动（给慢吞吞的金鱼留够 6 秒游上去）
      t.fishSys.update(1 / 30, i / 30, env);
      if (i >= 30) { lo = Math.min(lo, f.y); hi = Math.max(hi, f.y); moved += Math.hypot(f.x - px, f.z - pz); }
      px = f.x; pz = f.z;
    }
    out.bottom[id] = { lo: +lo.toFixed(2), hi: +hi.toFixed(2), moved: +moved.toFixed(2), bottom: f.sp.bottom === true };
  }
  Math.random = realRnd;
  out.bottomIds = t.species.filter((s) => s.bottom).map((s) => s.id).sort();
  for (const m of mine.splice(0)) { only([m]); t.fishSys.remove(m); }
  // ③ 小把戏：幼鱼（哪怕已经亲近）学不会；长成成鱼的那一刻又已亲近，才当场学会并奖励 20 金币
  const g = t.goals;
  for (const it of g.describe().items) if (!it.done) g.bump(it.kind, 99);
  g.checkAch({ fish: t.fish.length, decor: t.decor.length });
  const fry = add('gold', { aff: 49, gr: 5, x: 0, y: 3, z: 0 });
  only([fry]);
  const c0 = t.state.coins;
  fry.petCd = 0; t.fishSys.pet(fry);
  out.fry = { adult: fry.growth >= fry.sp.growMax * 0.75, aff: fry.affection, trick: fry.trick, coins: t.state.coins - c0 };
  fry.petCd = 0; t.fishSys.pet(fry);
  out.stillFry = { trick: fry.trick };
  const near = add('gold', { aff: 60, gr: 29.8, sat: 50, x: 0, y: 3, z: 0 });
  only([near]);
  const adultBefore = near.growth >= near.sp.growMax * 0.75, c1 = t.state.coins;
  const env2 = { food: [{ x: near.x, y: near.y, z: near.z, dead: false, claims: 0 }], decor: [], attractor: { active: false }, idle: { active: false }, poke: { active: false }, chasers: 0, leader: null, camera: t.camera };
  t.fishSys.update(1 / 30, 0, env2);
  out.growToAdult = { adultBefore, adultAfter: near.growth >= near.sp.growMax * 0.75, trick: near.trick, valid: t.tricks.some((x) => x.id === near.trick), coins: t.state.coins - c1, toast: document.getElementById('toast').textContent };
  // ④ 老存档：已经亲近的幼鱼读回来不补把戏；亲近的成鱼补上
  for (const m of mine.splice(0)) { only([m]); t.fishSys.remove(m); }
  only([]);
  t.fishSys.load([{ id: 'oldfry', sp: 'gold', name: '小不点', aff: 60, gr: 5 }]);
  const loadFry = { trick: t.fish[0].trick, adult: t.fish[0].growth >= t.fish[0].sp.growMax * 0.75 };
  t.fishSys.remove(t.fish[0]);
  t.fishSys.load([{ id: 'oldadult', sp: 'gold', name: '老伙计', aff: 60, gr: 40 }]);
  const loadAdult = { trick: t.fish[0].trick, valid: t.tricks.some((x) => x.id === t.fish[0].trick) };
  t.fishSys.remove(t.fish[0]);
  out.load = { loadFry, loadAdult };
  // ⑤ 贴底鱼不演「翻跟头」（会腾空），随机挑到的只能是另外三个
  const bottomTricks = new Set();
  for (let i = 0; i < 60; i++) {
    const f = add('goby', { aff: 60, gr: 25, x: 0, y: 0.3, z: 0 });
    bottomTricks.add(f.trick);
    only([f]); t.fishSys.remove(f); mine.pop();
  }
  out.bottomTricks = [...bottomTricks].sort();
  for (const m of mine.splice(0)) { only([m]); t.fishSys.remove(m); }
  only(saved);
  return out;
});
check('1.5 fish species differ clearly in speed, and the bottom dwellers stay on the tank floor',
  feel.speed.sail > 1.55 && feel.speed.sword > 1.25 && feel.speed.flying > 1.4 && feel.speed.gold < 0.47 && feel.speed.catfish < 0.4 && feel.speed.jelly < 0.16
  && feel.speed.sail / feel.speed.gold > 3.5 && feel.speed.sail / feel.speed.catfish > 4.2
  && feel.bottomIds.join() === 'axolotl,bichir,catfish,cherry,clam,cory,eel,fiddler,goby,hermit,horseshoe,mech-crab,mussel,mystery,nerite,newt,pacman,pearloyster,ramshorn,salamander,scallop,trumpet'
  && ['goby', 'mech-crab', 'catfish', 'salamander', 'eel'].every((id) => feel.bottom[id].bottom && feel.bottom[id].hi < 0.95 && feel.bottom[id].lo > 0.1 && feel.bottom[id].moved > 1)
  && feel.bottom.gold.bottom === false && feel.bottom.gold.hi > 2.0,
  JSON.stringify({ speed: feel.speed, bottom: feel.bottom, ids: feel.bottomIds }));
check('1.5 a trick is only learned by an adult fish at 亲近, and old saves back-fill only adults',
  feel.fry.adult === false && feel.fry.aff >= 50 && feel.fry.trick === null && feel.fry.coins === 0
  && feel.stillFry.trick === null
  && feel.growToAdult.adultBefore === false && feel.growToAdult.adultAfter && feel.growToAdult.valid && feel.growToAdult.coins === 20 && /学会了小把戏/.test(feel.growToAdult.toast)
  && feel.load.loadFry.adult === false && feel.load.loadFry.trick === null && feel.load.loadAdult.valid
  && feel.bottomTricks.join() === 'bubbles,roll,spin',
  JSON.stringify({ fry: feel.fry, stillFry: feel.stillFry, grown: feel.growToAdult, load: feel.load, bottomTricks: feel.bottomTricks }));

// ── 1.4 的四种新变异：外观、透明材质与卖价；变异按稀有度加权掉落
// （放在最后跑：这几项会造鱼，消耗 Math.random，不打扰前面那些依赖随机种子的检查）
const muts14 = await page.evaluate(() => {
  const t = window.__tank, saved = t.fish.slice();
  t.fish.length = 0;
  const out = {};
  for (const id of ['hue', 'albino', 'giant', 'neon', 'gold', 'ghost', 'rainbow']) {
    const f = t.addFish('koi', { gr: 50, instant: true, mut: id, x: 0, y: 3, z: 0, aff: 0, sat: 100 });
    const withMut = t.sellPrice(f);
    f.mut = null;
    out[id] = {
      cols: f.cols.map((c) => c.toLowerCase()), alpha: f.mat.uniforms.uAlpha.value,
      neon: f.mat.uniforms.uNeon.value, foil: f.mat.uniforms.uFoil.value,
      ghost: f.mat.uniforms.uGhost.value, iris: f.mat.uniforms.uIris.value,
      transparent: f.mat.transparent, depthWrite: f.mat.depthWrite,
      ratio: withMut / t.sellPrice(f),
    };
    t.fishSys.remove(f);
  }
  const roll = {};
  for (let i = 0; i < 2300; i++) { const m = t.rollMutation(() => (i + 0.5) / 2300); roll[m.id] = (roll[m.id] || 0) + 1; }
  t.fish.length = 0; for (const f of saved) t.fish.push(f);
  return { out, roll };
});
check('the four new mutations change how a fish looks, and every mutation still doubles the price',
  muts14.out.neon.neon === 1 && muts14.out.neon.foil === 0 && muts14.out.neon.ghost === 0 && muts14.out.neon.iris === 0
  && muts14.out.gold.foil === 1 && muts14.out.gold.cols[0] === '#ffe08a' && muts14.out.gold.iris === 0
  && muts14.out.ghost.ghost === 1 && muts14.out.ghost.transparent && !muts14.out.ghost.depthWrite && Math.abs(muts14.out.ghost.alpha - 0.45) < 1e-6
  && muts14.out.rainbow.iris === 1 && muts14.out.rainbow.ghost === 0
  && muts14.out.hue.iris === 0 && muts14.out.albino.cols[0] === '#f2fbff'
  && Object.values(muts14.out).every((m) => Math.abs(m.ratio - 2) < 1e-6),
  JSON.stringify(muts14.out));
check('mutations roll by rarity: common 6, rare 3, epic 1',
  muts14.roll.hue === 600 && muts14.roll.albino === 300 && muts14.roll.giant === 300
  && muts14.roll.neon === 600 && muts14.roll.gold === 300 && muts14.roll.ghost === 100 && muts14.roll.rainbow === 100,
  JSON.stringify(muts14.roll));

// ════════════════════════════════════════════════════════════════════════════
// 1.5: codex filters / big plate / set rewards, lock & buy back, the full rookie guide,
// 留影, the volume slider and the 关于 block, and the new fields in the save file.
// ════════════════════════════════════════════════════════════════════════════

// settle everything that could move the purse on its own, so the coin arithmetic below is exact
await page.evaluate(() => {
  const t = window.__tank, g = t.goals;
  for (const it of g.describe().items) if (!it.done) g.bump(it.kind, 99);
  g.checkAch({ fish: t.fish.length, decor: t.decor.length });
});
await sleep(700);

// ── 图鉴：进度条、集齐奖励、筛选、搜索和大图
await page.evaluate(() => { const t = window.__tank; t.earn(1000); t.previewAll(); });
await page.click('#btnCodex');
await sleep(300);
const cx0 = await page.evaluate(() => {
  const t = window.__tank, d = t.codexData();
  return {
    secs: document.querySelectorAll('#codex .sec').length,
    pbars: document.querySelectorAll('#codex .sec .pbar').length,
    sets: document.querySelectorAll('#codex .cxset').length,
    setsDone: document.querySelectorAll('#codex .cxset.done').length,
    wantSets: d.sets.length, wantDone: d.sets.filter((s) => s.done).length,
    filter: !!document.getElementById('cxFilter'), search: !!document.getElementById('cxSearch'),
    cards: document.querySelectorAll('#codex .cx-card').length,
    got: document.querySelectorAll('#codex .cx-card.got').length,
    wantGot: d.sp.filter((x) => x.got).length + d.decor.filter((x) => x.got).length + d.mut.filter((x) => x.got).length + (d.combo || []).filter((x) => x.got).length,
  };
});
check('1.5 the codex keeps its groups and gains progress bars, set rewards and a filter bar (2.5: 6 classic sets until the realistic codex unlocks)',
  cx0.secs === 4 && cx0.pbars === 4 && cx0.sets === 6 && cx0.sets === cx0.wantSets && cx0.setsDone === cx0.wantDone
  && cx0.filter && cx0.search && cx0.cards === 65 && cx0.got === cx0.wantGot && cx0.got > 0,
  JSON.stringify(cx0));
await page.click('#cxFilter [data-cxf="got"]');
await sleep(200);
const cxGot = await page.evaluate(() => ({ cards: document.querySelectorAll('#codex .cx-card').length, allGot: [...document.querySelectorAll('#codex .cx-card')].every((c) => c.classList.contains('got')), on: document.querySelector('#cxFilter [data-cxf="got"]').classList.contains('on') }));
await page.click('#cxFilter [data-cxf="unk"]');
await sleep(200);
const cxUnk = await page.evaluate(() => ({ cards: document.querySelectorAll('#codex .cx-card').length, noneGot: [...document.querySelectorAll('#codex .cx-card')].every((c) => !c.classList.contains('got')) }));
await page.click('#cxFilter [data-cxf="all"]');
await sleep(150);
check('1.5 the codex filters to 已发现 and 未发现',
  cxGot.cards === cx0.got && cxGot.allGot && cxGot.on && cxUnk.cards === 65 - cx0.got && cxUnk.noneGot, JSON.stringify({ cxGot, cxUnk }));
const gotName = await page.evaluate(() => window.__tank.codexData().sp.find((x) => x.got).name);
await page.click('#cxSearch');
await page.type('#cxSearch', gotName.slice(0, 1));
await sleep(250);
const cxQ = await page.evaluate(() => ({
  focus: document.activeElement && document.activeElement.id,
  cards: document.querySelectorAll('#codex .cx-card').length,
  names: [...document.querySelectorAll('#codex .cx-card.got b')].map((b) => b.textContent),
}));
check('1.5 searching the codex keeps the focus in the box and narrows the cards',
  cxQ.focus === 'cxSearch' && cxQ.cards >= 1 && cxQ.cards < 65 && cxQ.names.length >= 1, JSON.stringify(cxQ));
await page.evaluate(() => { const el = document.getElementById('cxSearch'); el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); });
await sleep(150);
await page.click('#codex .cx-card.got');
await sleep(250);
const bigGot = await page.evaluate(() => {
  const el = document.getElementById('cxBig');
  return {
    open: el.classList.contains('show'), name: document.getElementById('cxBigName').textContent,
    img: !!el.querySelector('.bigart img'), tip: (el.querySelector('.cxbtext') || {}).textContent || '',
    how: (el.querySelector('.cxbhow') || {}).textContent || '', want: window.__tank.codexData().sp.find((x) => x.got).name,
  };
});
check('1.5 clicking a card opens a plate with the big picture and where to find it',
  bigGot.open && bigGot.name === bigGot.want && bigGot.img && bigGot.tip.length > 4 && /怎么遇到/.test(bigGot.how) && bigGot.how.length > 8, JSON.stringify(bigGot));
await page.keyboard.press('Escape');
await sleep(150);
const bigClosed = await page.evaluate(() => ({ big: document.getElementById('cxBig').classList.contains('show'), codex: document.getElementById('codex').classList.contains('show') }));
check('1.5 Esc closes the big plate and leaves the codex open', !bigClosed.big && bigClosed.codex, JSON.stringify(bigClosed));
await page.click('#codex .cx-card:not(.got)');
await sleep(250);
const bigUnk = await page.evaluate(() => {
  const el = document.getElementById('cxBig');
  return { open: el.classList.contains('show'), name: document.getElementById('cxBigName').textContent, how: (el.querySelector('.cxbhow') || {}).textContent || '', text: (el.querySelector('.cxbtext') || {}).textContent || '' };
});
check('1.5 an unseen entry opens a hint of where to meet it',
  bigUnk.open && bigUnk.name === '？？？' && /怎么遇到/.test(bigUnk.how) && bigUnk.how.length > 10 && /还没发现/.test(bigUnk.text), JSON.stringify(bigUnk));
await page.keyboard.press('Escape');
await sleep(120);
await page.keyboard.press('Escape');
await sleep(150);
const closedCx = await page.evaluate(() => ({ codex: document.getElementById('codex').classList.contains('show'), big: document.getElementById('cxBig').classList.contains('show') }));
check('1.5 Esc closes the codex again', !closedCx.codex && !closedCx.big, JSON.stringify(closedCx));

// completing a set pays exactly once
const setChk = await page.evaluate(() => {
  const t = window.__tank;
  const c0 = t.state.coins;
  const list = t.species.filter((s) => s.rarity === 0 && !s.real && !t.state.codex.sp[s.id]);
  for (const s of list) t.discover('sp', s.id, true);
  const d = t.codexData();
  const after = t.state.coins;
  const again = t.checkCodexSets();
  return {
    c0, delta: after - c0, wantPay: list.length * 10, listed: list.length, again: again.length, againCoins: t.state.coins - after,
    setDone: d.sets.find((s) => s.id === 'sp0').done, claimed: t.state.codexSets.sp0 === 1, snap: !!t.snapshot().codexSets.sp0,
    stillOpen: d.sets.filter((s) => !s.done && s.got >= s.total).map((s) => s.id), claims: Object.keys(t.state.codexSets).length,
  };
});
check('1.5 finishing a set of the codex pays the set reward once, and only once',
  setChk.listed === 11 && setChk.delta === setChk.wantPay + 80 && setChk.setDone && setChk.claimed && setChk.snap && setChk.again === 0 && setChk.againCoins === 0 && setChk.stillOpen.length === 0,
  JSON.stringify(setChk));

// ── 锁定 / 买回
const lock0 = await page.evaluate(() => { const t = window.__tank, f = t.fish[0]; f.locked = false; t.select(f); return { id: f.id, name: f.name, price: t.sellPrice(f), coins: t.state.coins }; });
await sleep(450);
await page.click('#iLock');
await sleep(300);
const lock1 = await page.evaluate(() => {
  const t = window.__tank, f = t.state.sel;
  return { locked: !!f.locked, btn: document.getElementById('iLock').textContent, sellDisabled: document.getElementById('iSell').disabled, cls: document.getElementById('iLock').classList.contains('on'), toast: document.getElementById('toast').textContent };
});
check('1.5 锁定 locks the fish and disables its sell button', lock1.locked && lock1.btn === '已锁定' && lock1.sellDisabled && lock1.cls && /已锁定/.test(lock1.toast), JSON.stringify(lock1));
const cLocked = (await info()).coins, fLocked = (await info()).fish;
await page.click('#iSell');
await sleep(120);
await page.click('#iSell');
await sleep(250);
const stayed = await page.evaluate(() => ({ fish: window.__tank.fish.length, coins: window.__tank.state.coins }));
check('1.5 a locked fish cannot be sold', stayed.fish === fLocked && stayed.coins === cLocked, JSON.stringify(stayed));
await page.click('#iLock');
await sleep(300);
const unlock = await page.evaluate(() => ({ locked: !!window.__tank.state.sel.locked, btn: document.getElementById('iLock').textContent, sellDisabled: document.getElementById('iSell').disabled }));
check('1.5 tapping 锁定 again unlocks the fish', !unlock.locked && unlock.btn === '锁定' && !unlock.sellDisabled, JSON.stringify(unlock));
const cSell2 = (await info()).coins;
await page.click('#iSell');
await sleep(150);
const fishAfterArm = (await info()).fish;
await page.click('#iSell');
await sleep(350);
const sold1 = await page.evaluate(() => {
  const t = window.__tank;
  return { fish: t.fish.length, coins: t.state.coins, bb: t.state.buyback ? { name: t.state.buyback.name, price: t.state.buyback.price, id: t.state.buyback.entry.id } : null };
});
check('1.5 selling a fish keeps it in the shop for buying back',
  fishAfterArm === sold1.fish + 1 && sold1.coins === cSell2 + lock0.price && sold1.bb && sold1.bb.price === lock0.price && sold1.bb.id === lock0.id, JSON.stringify({ cSell2, sold1 }));
await page.click('#btnShop');
await sleep(300);
const bbUi = await page.evaluate(() => {
  const b = document.querySelector('#shop [data-buyback]');
  return { has: !!b, text: b ? b.textContent : '', offers: document.querySelectorAll('#shop .offer').length, reset: (document.getElementById('shopReset') || {}).textContent || '' };
});
check('1.5 the fish shop shows the refresh countdown and the fish just sold',
  bbUi.has && /买回/.test(bbUi.text) && bbUi.offers === 3 && /刷新/.test(bbUi.reset) && bbUi.has !== undefined, JSON.stringify(bbUi));
const bb1 = await page.evaluate((id) => {
  const t = window.__tank, b = document.querySelector('#shop [data-buyback]');
  const c0 = t.state.coins;
  if (b) b.click();
  const f = t.fish.find((x) => x.id === id);
  return { c0, back: !!f, name: f ? f.name : '', fish: t.fish.length, coins: t.state.coins, bb: t.state.buyback, sel: t.state.sel === f, toast: document.getElementById('toast').textContent };
}, lock0.id);
await sleep(350);
const bb2 = await page.evaluate(() => ({ fish: window.__tank.fish.length, coins: window.__tank.state.coins, bb: window.__tank.state.buyback, btn: !!document.querySelector('#shop [data-buyback]'), open: document.getElementById('shop').classList.contains('show') }));
check('1.5 买回 brings the same fish back for the same price and is a one-time offer',
  bb1.back && bb1.name === lock0.name && bb1.fish === 1 && bb1.coins === bb1.c0 - lock0.price && bb1.bb === null && bb1.sel && !bb2.btn && bb2.fish === 1 && bb2.bb === null && /买回了/.test(bb1.toast), JSON.stringify({ price: lock0.price, bb1, bb2 }));
await page.keyboard.press('Escape');
await sleep(150);

// ── 新手引导：真实操作走完四步（放鱼 → 喂食 → 摸鱼 → 图鉴）并拿到奖励
await page.evaluate(() => { const t = window.__tank; t.state.guideDone = false; });
const guide0 = await page.evaluate(() => { const t = window.__tank; const r = t.startGuide(); const c = document.getElementById('coach'); return { r, step: t.guideStep(), open: c.classList.contains('show'), text: c.textContent, coins: t.state.coins }; });
check('1.5 startGuide shows step 1 of 4 (放鱼)', guide0.r && guide0.step === 0 && guide0.open && /1\/4/.test(guide0.text) && /放鱼/.test(guide0.text), JSON.stringify(guide0));
await page.click('#coachDo');
await sleep(200);
const gMode = await page.evaluate(() => ({ mode: window.__tank.state.mode, step: window.__tank.guideStep() }));
check('1.5 去放鱼 switches to the fish mode', gMode.mode === 'fish' && gMode.step === 0, JSON.stringify(gMode));
await page.click('#palette [data-fish="gold"]');
await page.mouse.click(480, 330);
await sleep(350);
const gPlace = await page.evaluate(() => { const t = window.__tank; return { fish: t.fish.length, step: t.guideStep(), text: document.getElementById('coach').textContent, coins: t.state.coins }; });
check('1.5 placing a fish moves the guide to step 2 (喂食)', gPlace.fish === 2 && gPlace.step === 1 && /2\/4/.test(gPlace.text) && /喂食/.test(gPlace.text) && gPlace.coins === guide0.coins - 30, JSON.stringify(gPlace));
const gWrong = await page.evaluate(() => ({ r: window.__tank.guideEvent('codex'), step: window.__tank.guideStep() }));
check('1.5 a guide event for another step is ignored', gWrong.r === false && gWrong.step === 1, JSON.stringify(gWrong));
await page.click('#coachDo');
await sleep(200);
const gFeedMode = await page.evaluate(() => window.__tank.state.mode);
await page.mouse.click(500, 300);
await page.waitForFunction(() => window.__tank.guideStep() === 2, { timeout: 45000 });
const gFeed = await page.evaluate(() => ({ mode: window.__tank.state.mode, step: window.__tank.guideStep(), text: document.getElementById('coach').textContent }));
check('1.5 feeding the fish moves the guide to step 3 (逗鱼)', gFeedMode === 'feed' && gFeed.step === 2 && /3\/4/.test(gFeed.text) && /逗鱼/.test(gFeed.text), JSON.stringify({ gFeedMode, ...gFeed }));
await page.click('#coachDo');
await sleep(200);
const petSpot = await page.evaluate(() => {
  const t = window.__tank, f = t.fish[t.fish.length - 1], other = t.fish[0];
  f.x = 0; f.y = 3; f.z = 0; f.gx = 0; f.gy = 3; f.gz = 0; f.target = null; f.retarget = 99; f.petCd = 0;
  other.x = -3; other.y = 3.4; other.z = -1;
  const p = t.screenOf(f);
  return { x: p[0], y: p[1], mode: t.state.mode };
});
await page.mouse.click(petSpot.x, petSpot.y);
await page.waitForFunction(() => window.__tank.guideStep() === 3, { timeout: 5000 });
const gPet = await page.evaluate(() => ({ step: window.__tank.guideStep(), text: document.getElementById('coach').textContent, aff: window.__tank.fish[window.__tank.fish.length - 1].affection }));
check('1.5 petting a fish in 逗鱼 moves the guide to step 4 (图鉴)', petSpot.mode === 'play' && gPet.step === 3 && /4\/4/.test(gPet.text) && /图鉴/.test(gPet.text) && gPet.aff > 0, JSON.stringify({ petSpot, gPet }));
const gBeforeDone = (await info()).coins;
await page.click('#coachDo');
await sleep(300);
const gDone = await page.evaluate(() => {
  const t = window.__tank;
  return { step: t.guideStep(), done: t.state.guideDone, coach: document.getElementById('coach').classList.contains('show'), codex: document.getElementById('codex').classList.contains('show'), coins: t.state.coins, toast: document.getElementById('toast').textContent, snap: t.snapshot().guideDone };
});
check('1.5 打开图鉴 finishes the guide, closes the bar and pays 30 coins',
  gDone.step === -1 && gDone.done && !gDone.coach && gDone.codex && gDone.coins === gBeforeDone + 30 && /新手引导完成/.test(gDone.toast) && gDone.snap, JSON.stringify(gDone));
await page.keyboard.press('Escape');
await sleep(150);

// ── 留影
await page.keyboard.press('Digit1');
await sleep(150);
await page.click('#btnPhoto');
await sleep(300);
const ph0 = await page.evaluate(() => {
  const vis = (id) => getComputedStyle(document.getElementById(id)).display !== 'none';
  return { on: window.__tank.state.photo, body: document.body.classList.contains('photo'), bar: vis('photoBar'), hidden: !vis('bar') && !vis('modes') && !vis('codex') && !vis('info') && !vis('coach'), peek: !vis('peek'), sel: window.__tank.state.sel ? window.__tank.state.sel.kind : null };
});
check('1.5 the 留影 button hides the interface and shows the photo bar',
  ph0.on && ph0.body && ph0.bar && ph0.hidden && ph0.peek && ph0.sel === null, JSON.stringify(ph0));
const phAz0 = await page.evaluate(() => window.__tank.cam.tAz);
await page.mouse.move(480, 340);
await page.mouse.down();
await page.mouse.move(560, 350, { steps: 6 });
await page.mouse.up();
await sleep(150);
const phDrag = await page.evaluate(() => ({ az: window.__tank.cam.tAz, sel: window.__tank.state.sel, mode: window.__tank.state.mode, food: window.__tank.fx.food.length }));
await page.keyboard.press('Digit4');
await page.keyboard.press('KeyF');
await page.keyboard.press('KeyH');
await sleep(200);
const phKeys = await page.evaluate(() => ({ az: window.__tank.cam.tAz, sel: window.__tank.state.sel, mode: window.__tank.state.mode, photo: window.__tank.state.photo, food: window.__tank.fx.food.length, clean: document.body.classList.contains('clean') }));
check('1.5 in 留影 a drag only turns the camera and the other shortcuts are ignored',
  Math.abs(phDrag.az - phAz0) > 0.05 && phDrag.sel === null && phKeys.sel === null && phKeys.mode === 'view' && phKeys.photo && phKeys.food === phDrag.food && !phKeys.clean, JSON.stringify({ phAz0, phDrag, phKeys }));
await page.click('#photoSnap');
await page.waitForFunction(() => { const i = document.getElementById('shotImg'); return document.getElementById('shot').classList.contains('show') && i.complete && i.naturalWidth > 0; }, { timeout: 10000 });
const shot1 = await page.evaluate(() => {
  const t = window.__tank, img = document.getElementById('shotImg');
  return { open: document.getElementById('shot').classList.contains('show'), src: img.src.slice(0, 22), len: img.src.length, w: img.naturalWidth, h: img.naturalHeight, last: t.lastShot().length, photo: t.state.photo, toast: document.getElementById('toast').textContent };
});
check('1.5 拍照 captures the canvas into a PNG picture and shows it',
  shot1.open && shot1.src === 'data:image/png;base64,' && shot1.len > 20000 && shot1.w > 200 && shot1.h > 150 && shot1.photo && shot1.last === shot1.len, JSON.stringify(shot1));
const savedOk = await page.evaluate(() => {
  const calls = [];
  window.CTHost = { saveImage: (u) => { calls.push(u.length); return 'ok'; } };
  const r1 = window.__tank.saveShot();
  const r2 = window.__tank.saveShot();
  delete window.CTHost;
  return { r1, r2, calls, toast: document.getElementById('toast').textContent };
});
check('1.5 保存图片 hands the picture to the Android bridge and reports where it went',
  savedOk.r1 === 'ok' && savedOk.r2 === 'ok' && savedOk.calls.length === 2 && savedOk.calls.every((n) => n > 20000) && /相册/.test(savedOk.toast), JSON.stringify({ ...savedOk, calls: savedOk.calls.map((n) => n > 20000) }));
const savedBrowser = await page.evaluate(() => {
  window.CTHost = { saveImage: () => 'fail' };                 // a bridge that could not write falls back to a download
  const r = window.__tank.saveShot();
  delete window.CTHost;
  return { r, toast: document.getElementById('toast').textContent };
});
check('1.5 without a working bridge 保存图片 falls back to a browser download', savedBrowser.r === 'ok' && /图片已保存：赛博鱼缸-\d{8}-\d{6}\.png/.test(savedBrowser.toast), JSON.stringify(savedBrowser));
await page.click('#shotAgain');
await sleep(200);
const again = await page.evaluate(() => ({ shot: document.getElementById('shot').classList.contains('show'), photo: window.__tank.state.photo, bar: getComputedStyle(document.getElementById('photoBar')).display !== 'none' }));
check('1.5 继续拍 closes the picture and stays in 留影', !again.shot && again.photo && again.bar, JSON.stringify(again));
await page.keyboard.press('KeyP');
await sleep(250);
const phOff = await page.evaluate(() => ({ photo: window.__tank.state.photo, body: document.body.classList.contains('photo'), bar: getComputedStyle(document.getElementById('bar')).display !== 'none', modes: getComputedStyle(document.getElementById('modes')).display !== 'none', photoBar: getComputedStyle(document.getElementById('photoBar')).display !== 'none' }));
check('1.5 P leaves 留影 and brings the interface back', !phOff.photo && !phOff.body && phOff.bar && phOff.modes && !phOff.photoBar, JSON.stringify(phOff));
await page.click('#btnPhoto');
await sleep(200);
await page.click('#photoExit');
await sleep(200);
const phExitBtn = await page.evaluate(() => window.__tank.state.photo);
const phBack = await page.evaluate(() => { window.__tank.setPhoto(true); const r = window.__tankBack(); return { r, photo: window.__tank.state.photo }; });
check('1.5 退出留影 and the back hook both leave photo mode', phExitBtn === false && phBack.r === true && phBack.photo === false, JSON.stringify({ phExitBtn, phBack }));

// ── 设置：音量滑杆、环境音开关和「关于」
await page.click('#btnSet');
await sleep(250);
const set0 = await page.evaluate(() => {
  const t = window.__tank, vol = document.getElementById('setVol'), a = t.audio();
  return {
    hasVol: !!vol, vol: vol ? vol.value : '', label: (document.getElementById('setVolV') || {}).textContent || '',
    ambient: !!document.querySelector('#settings [data-k="ambient"]'),
    about: (document.getElementById('setAbout') || {}).textContent || '', audio: a, settings: t.state.settings,
  };
});
check('1.5 settings gains a volume slider, an ambience switch and an 关于 block',
  set0.hasVol && set0.vol === String(Math.round(set0.settings.soundVol * 100)) && set0.label === set0.vol + '%'
  && set0.ambient && /v2\.5/.test(set0.about) && !/新增|调整|调优|美化/.test(set0.about) && !/写实/.test(set0.about)
  && /图鉴 鱼 \d+\/35/.test(set0.about) && /装饰 \d+\/15/.test(set0.about) && /变异 \d+\/7/.test(set0.about) && /组合 \d+\/8/.test(set0.about) && /存档 \d+(\.\d+)? KB/.test(set0.about),
  JSON.stringify({ ...set0, audio: set0.audio }));
await page.evaluate(() => { const el = document.getElementById('setVol'); el.value = '35'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await sleep(200);
const set1 = await page.evaluate(() => {
  const t = window.__tank, el = document.getElementById('setVol');
  return { vol: t.state.settings.soundVol, label: document.getElementById('setVolV').textContent, audio: t.audio().vol, slider: el ? el.value : '', open: document.getElementById('settings').classList.contains('show'), snap: t.snapshot().settings.soundVol };
});
check('1.5 dragging the volume slider changes the volume live without rebuilding the panel',
  Math.abs(set1.vol - 0.35) < 1e-6 && set1.label === '35%' && Math.abs(set1.audio - 0.35) < 1e-6 && set1.slider === '35' && set1.open && Math.abs(set1.snap - 0.35) < 1e-6, JSON.stringify(set1));
await page.click('#settings [data-k="ambient"][data-v="false"]');
await sleep(200);
const set2 = await page.evaluate(() => ({ amb: window.__tank.state.settings.ambient, audio: window.__tank.audio().ambient, onFalse: document.querySelector('#settings [data-k="ambient"][data-v="false"]').classList.contains('on'), onTrue: document.querySelector('#settings [data-k="ambient"][data-v="true"]').classList.contains('on') }));
check('1.5 the 环境音 switch turns the ambience off and back on', set2.amb === false && set2.audio === false && set2.onFalse && !set2.onTrue, JSON.stringify(set2));
await page.click('#settings [data-k="ambient"][data-v="true"]');
await sleep(200);
await page.evaluate(() => { const el = document.getElementById('setVol'); el.value = '70'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await sleep(150);
const set3 = await page.evaluate(() => ({ amb: window.__tank.state.settings.ambient, audio: window.__tank.audio().ambient, vol: window.__tank.state.settings.soundVol }));
check('1.5 turning 环境音 back on restores it', set3.amb === true && set3.audio === true && Math.abs(set3.vol - 0.7) < 1e-6, JSON.stringify(set3));
await page.keyboard.press('Escape');
await sleep(150);
check('1.5 Esc closes the settings again', !(await page.evaluate(() => document.getElementById('settings').classList.contains('show'))));

// ── 新字段写进存档：锁定的鱼和鱼店里等着买回的鱼，重新打开后都还在
const prep = await page.evaluate(() => { const t = window.__tank; const f = t.fish[0]; f.locked = false; t.select(f); return f.id; });
await sleep(450);
await page.click('#iLock');
await sleep(250);
await page.evaluate(() => { const t = window.__tank; const g = t.addFish('neon', { name: '待卖鱼', instant: true, x: 1, y: 3, z: 0 }); t.select(g); });
await sleep(450);
await page.click('#iSell');
await sleep(150);
await page.click('#iSell');
await sleep(350);
const preReload = await page.evaluate(() => {
  const t = window.__tank, lk = t.fish.find((x) => !!x.locked), bb = t.state.buyback;
  t.save();
  const raw = JSON.parse(localStorage.getItem('cybertank.save.v1') || '{}');
  return {
    fish: t.fish.length, coins: t.state.coins, locked: lk ? lk.name : '', lockedId: lk ? lk.id : '',
    bb: bb ? { name: bb.name, price: bb.price } : null, guideDone: raw.guideDone, sp0: raw.codexSets && raw.codexSets.sp0,
    rawBb: raw.buyback ? raw.buyback.name : '', lk: raw.fish ? raw.fish.some((f) => !!f.lk) : false,
  };
});
check('1.5 the save file carries the guide flag, the claimed sets, the lock and the fish waiting to be bought back',
  preReload.locked !== '' && preReload.guideDone === true && preReload.sp0 === 1 && preReload.bb && preReload.rawBb === preReload.bb.name && preReload.lk
  && (await page.evaluate((id) => JSON.parse(localStorage.getItem('cybertank.save.v1')).fish.find((f) => f.id === id).lk === true, prep)),
  JSON.stringify(preReload));
await page.reload({ waitUntil: 'load' });
await ready();
await sleep(900);
const post = await page.evaluate(() => {
  const t = window.__tank, lk = t.fish.find((x) => !!x.locked), bb = t.state.buyback;
  const rs = t.readSave(), raw = rs.raw || '';
  return {
    fish: t.fish.length, coins: t.state.coins, locked: lk ? lk.name : '', lockedId: lk ? lk.id : '',
    bb: bb ? { name: bb.name, price: bb.price } : null, guide: t.state.guideDone, sp0: !!t.state.codexSets.sp0,
    help: document.getElementById('help').classList.contains('show'), coach: document.getElementById('coach').classList.contains('show'),
    rs: { broken: rs.broken, has: !!rs.data, len: raw.length, head: raw.slice(0, 90) },
  };
});
check('1.5 a locked fish and the fish waiting in the shop come back after a reload, and the guide stays done',
  post.fish === preReload.fish && post.coins === preReload.coins && post.lockedId === preReload.lockedId && post.locked === preReload.locked && post.locked !== ''
  && post.bb && post.bb.name === preReload.bb.name && post.bb.price === preReload.bb.price && post.guide === true && post.sp0 && !post.help && !post.coach,
  JSON.stringify({ preReload: { ...preReload, coins: preReload.coins }, post }));

// ════════════════════════════════════════════════════════════════════════════
// 1.6: 鱼语气泡、鱼缸剧场、装饰机关、造景共鸣、鱼店小零食、鱼缸日报，以及它们的存档
// ════════════════════════════════════════════════════════════════════════════

// ── 鱼语气泡：极少冒一句，尽量不重复；只显示在头顶；留影里不显示
const moodRes = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  const f = t.addFish('neon', { instant: true, x: 0, y: 3, z: 0, gr: 500, sat: 60, aff: 30 });
  t.frame(1 / 60);
  const out = { cfg: { gap: t.moodCfg.GAP.slice(), max: t.moodCfg.MAX, first: t.moodCfg.FIRST.slice(), recent: t.moodCfg.RECENT } };
  out.wait0 = +t.moodWait().toFixed(2);
  const draw = t.composer.render; t.composer.render = () => {};
  const fishMoods = () => document.querySelectorAll('#moods .mood:not([data-mood="visitor"])').length;   // 2.0 访客的夸夸话也挂在 #moods 里，这里只数鱼的语气泡
  for (let i = 0; i < 20; i++) t.frame(0.5);                 // 开头 10 秒里不会冒泡
  out.early = fishMoods();
  const waitLeft = t.moodWait();
  const untilFirst = Math.ceil(waitLeft / 0.5);              // 正好跑到第一条气泡冒出来的那一帧
  for (let i = 0; i < untilFirst; i++) t.frame(0.5);
  out.waitAfter = +t.moodWait().toFixed(2);
  t.frame(1 / 60);
  out.one = fishMoods();
  for (let i = 0; i < 240; i++) t.frame(0.5);                // 接下来 120 秒也不会有第二句（整缸间隔至少 150 秒）
  out.after120wait = +t.moodWait().toFixed(2);
  t.composer.render = draw;
  const seq = []; for (let i = 0; i < 4; i++) seq.push(t.moodLine(f));
  out.seq = seq; out.distinct = new Set(seq).size;
  const line = t.moodLine(f), text = t.mood(f);
  t.frame(1 / 60);
  const el = document.querySelector(`#moods .mood[data-mood="${f.id}"]`);
  out.line = line; out.text = text; out.dom = el ? el.textContent : ''; out.op = el ? el.style.opacity : ''; out.left = el ? el.style.left : '';
  const more = [];
  for (let i = 0; i < 3; i++) more.push(t.addFish('gold', { instant: true, x: -1 + i, y: 3, z: 0, sat: 60, aff: 30 }));
  for (const g of [f, ...more]) t.mood(g);
  t.frame(1 / 60);
  out.count = fishMoods();
  t.setPhoto(true);
  t.frame(1 / 60);
  out.photoDom = fishMoods();
  out.photoText = t.mood(f);
  t.setPhoto(false);
  return out;
});
check('1.6 fish mumble rarely and freshly above their heads, at most two at once, hidden in 留影',
  moodRes.cfg.gap[0] >= 260 && moodRes.cfg.gap[1] >= 560 && moodRes.cfg.first[0] >= 90 && moodRes.cfg.first[1] >= 210 && moodRes.cfg.max <= 2 && moodRes.cfg.recent >= 12
  && moodRes.wait0 > 89 && moodRes.wait0 <= 210 && moodRes.early === 0 && moodRes.waitAfter >= 260 && moodRes.waitAfter <= 560
  && moodRes.one === 1 && moodRes.after120wait > 100
  && moodRes.distinct === 4 && moodRes.line.length > 0 && moodRes.text.length > 0 && !moodRes.seq.includes(moodRes.line) && moodRes.line !== moodRes.text
  && moodRes.dom === moodRes.text && moodRes.op === '1' && /px$/.test(moodRes.left)
  && moodRes.count >= 1 && moodRes.count <= moodRes.cfg.max && moodRes.photoDom === 0 && moodRes.photoText === '',
  JSON.stringify(moodRes));

// ── 鱼缸剧场：点霓虹拱门 / 量子传送门开演；没鱼会小把戏、冷却中都给出理由
const showRes = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  const fry = t.addFish('neon', { instant: true, gr: 0, aff: 0, sat: 60, x: -2.4, y: 3, z: 0 });
  fry.trickCd = 999; fry.napCd = 999; fry.retarget = 99;
  const arch = t.addDecor('arch', { x: 0, z: 0 });
  const out = {};
  out.noTrick = t.gadget(arch);
  out.noTrickToast = document.getElementById('toast').textContent;
  out.until0 = t.showInfo().until;
  const f = t.addFish('neon', { instant: true, gr: 999, aff: 60, sat: 100, x: -1.8, y: 3, z: 0 });
  f.trick = f.trick || 'spin'; f.trickT = 0; f.trickCd = 999; f.napCd = 999; f.retarget = 99;
  out.start = t.gadget(arch);
  const s0 = t.showInfo();
  out.until = s0.until; out.cd = s0.cd; out.startToast = document.getElementById('toast').textContent;
  const draw = t.composer.render; t.composer.render = () => {};
  for (let i = 0; i < 90; i++) t.frame(1 / 30);            // 3 秒：鱼上台、冒彩蛋泡泡
  const mid = t.showInfo();
  out.calls = mid.calls; out.midUntil = mid.until;
  out.pops = t.fx.pops.filter((b) => !b.dead).length;
  out.during = t.gadget(arch);
  for (let i = 0; i < 360; i++) t.frame(1 / 30);           // 再 12 秒：演完
  const end = t.showInfo();
  out.endUntil = end.until; out.endToast = document.getElementById('toast').textContent;
  out.cdTry = t.gadget(arch);
  out.cdToast = document.getElementById('toast').textContent;
  t.composer.render = draw;
  // 量子传送门也是舞台
  t.resetPlay();
  t.decorSys.remove(arch);
  const portal = t.addDecor('portal', { x: 0.5, z: 0 });
  out.portal = t.gadget(portal);
  out.portalUntil = t.showInfo().until;
  t.resetPlay();
  return out;
});
check('1.6 the arch and the portal start the fish theatre once tricks are learned, with a cooldown and egg bubbles',
  showRes.noTrick === false && /还没有鱼学会小把戏/.test(showRes.noTrickToast) && showRes.until0 === 0
  && showRes.start === true && showRes.until > 12 && showRes.until <= 14 && showRes.cd > 150 && /鱼缸剧场开演啦/.test(showRes.startToast)
  && showRes.calls >= 1 && showRes.midUntil > 0 && showRes.pops >= 2 && showRes.during === false
  && showRes.endUntil <= 0 && /演出结束/.test(showRes.endToast)
  && showRes.cdTry === false && /歇 \d+ 秒再开演/.test(showRes.cdToast)
  && showRes.portal === true && showRes.portalUntil > 0,
  JSON.stringify(showRes));

// ── 装饰机关：点装饰的小反应，各 18 秒冷却，留影里不触发
const gadgetRes = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  const out = {};
  const shell = t.addDecor('shell', { x: 0, z: 0 });
  const c0 = t.state.coins;
  const r1 = t.gadget(shell), r2 = t.gadget(shell);
  out.shell = { r1, r2, coins: t.state.coins - c0 };
  t.state.time += 31;
  out.shell.again = t.gadget(shell); out.shell.coins2 = t.state.coins - c0;
  const chest = t.addDecor('treasure', { x: 2, z: 0 });
  const c1 = t.state.coins; out.chestR = t.gadget(chest);
  out.chest = t.state.coins - c1;
  const srv = t.addDecor('server', { x: -2, z: 0 });
  out.srvR = t.gadget(srv); out.srvToast = document.getElementById('toast').textContent;
  const f = t.addFish('neon', { instant: true, x: 0, y: 2.2, z: 0, aff: 10, sat: 100 });
  const cr = t.addDecor('crystal', { x: 0, z: 0 });
  const a0 = f.affection;
  out.crR = t.gadget(cr); out.da = f.affection - a0;
  const kelp = t.addDecor('kelp', { x: 1, z: 1 });
  out.kelp = t.gadget(kelp);
  t.setPhoto(true); t.state.time += 30;
  out.photo = t.gadget(shell);
  t.setPhoto(false);
  return out;
});
check('1.6 clicking a decoration pokes its little gadget — coins, a log line, a happy fish — once per 30 seconds',
  gadgetRes.shell.r1 === true && gadgetRes.shell.r2 === false && gadgetRes.shell.coins === 1
  && gadgetRes.shell.again === true && gadgetRes.shell.coins2 === 2
  && gadgetRes.chestR === true && gadgetRes.chest === 2
  && gadgetRes.srvR === true && /^\[日志\]/.test(gadgetRes.srvToast)
  && gadgetRes.crR === true && gadgetRes.da > 0.2
  && gadgetRes.kelp === true && gadgetRes.photo === false,
  JSON.stringify(gadgetRes));

// ── 造景共鸣：同主题 3 件生效、不叠加、少一件就停下；两个主题可以同时生效
const sceneRes = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  const f = t.addFish('neon', { instant: true, x: -3.6, y: 2.6, z: 0, gr: 100, sat: 100, aff: 20 });
  const out = {};
  t.refreshBuffs();
  out.zero = t.sceneList().map((s) => ({ id: s.id, count: s.count, on: s.on }));
  out.scene0 = t.state.scene; out.grow0 = f.buff.grow;
  const add = (id, x, z) => t.addDecor(id, { x, z });
  const h1 = add('coral', 2.4, 1.4), h2 = add('crystal', 3.4, 1.4);
  t.refreshBuffs();
  out.two = { holo: t.sceneList().find((s) => s.id === 'holo'), scene: t.state.scene, grow: f.buff.grow };
  const h3 = add('shell', 2.4, -1.4);
  t.refreshBuffs();
  out.three = {
    holo: t.sceneList().find((s) => s.id === 'holo'), scene: t.state.scene, grow: f.buff.grow, aff: f.buff.aff,
    toast: document.getElementById('toast').textContent, log: (t.state.log[t.state.log.length - 1] || {}).s || '',
  };
  add('coral', 3.4, -1.4);
  t.refreshBuffs();
  out.four = { scene: t.state.scene, grow: f.buff.grow, count: t.sceneList().find((s) => s.id === 'holo').count };
  t.decorSys.remove(h1); t.decorSys.remove(h2);                 // 只剩 h3 + 第四件：2 件，不够了
  t.refreshBuffs();
  out.off = {
    holo: t.sceneList().find((s) => s.id === 'holo'), scene: t.state.scene, grow: f.buff.grow, aff: f.buff.aff,
    toast: document.getElementById('toast').textContent,
  };
  add('coral', 2.4, 1.4);
  add('kelp', 2.2, 1.8); add('vent', 3.2, 1.8); add('arch', 2.2, -1.8);
  t.refreshBuffs();
  out.both = { scene: t.state.scene, grow: f.buff.grow, aff: f.buff.aff, party: t.sceneList().find((s) => s.id === 'party') };
  return out;
});
const near = (v, w) => Math.abs(v - w) < 1e-6;
check('1.6 three decorations of one theme resonate for every fish, never stack, and stop when the set breaks',
  sceneRes.zero.every((s) => s.count === 0 && !s.on) && sceneRes.scene0 === '' && sceneRes.grow0 === 0
  && sceneRes.two.holo.count === 2 && !sceneRes.two.holo.on && sceneRes.two.scene === '' && sceneRes.two.grow === 0
  && sceneRes.three.holo.count === 3 && sceneRes.three.holo.on && sceneRes.three.scene === 'holo'
  && near(sceneRes.three.grow, 0.10) && sceneRes.three.aff === 0
  && /造景共鸣/.test(sceneRes.three.toast) && /全息幻境/.test(sceneRes.three.toast) && /造景共鸣生效/.test(sceneRes.three.log)
  && sceneRes.four.count === 4 && sceneRes.four.scene === 'holo' && near(sceneRes.four.grow, 0.10)
  && sceneRes.off.holo.count === 2 && !sceneRes.off.holo.on && sceneRes.off.scene === '' && sceneRes.off.grow === 0
  && /造景共鸣歇下来了/.test(sceneRes.off.toast)
  && sceneRes.both.scene === 'holo,party' && near(sceneRes.both.grow, 0.10) && near(sceneRes.both.aff, 0.10) && sceneRes.both.party.on,
  JSON.stringify(sceneRes));

// ── 造景共鸣的水色：生效时微微偏向主题色（主题底色保持不变时，uA 会向主题色靠近）
const tintRes = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.refreshBuffs();
  const draw = t.composer.render; t.composer.render = () => {};
  for (let i = 0; i < 80; i++) t.frame(0.05);
  const base = { r: t.U.uA.value.r, g: t.U.uA.value.g, b: t.U.uA.value.b };
  for (const [id, x, z] of [['coral', -3.2, -1.6], ['crystal', 3.2, -1.6], ['shell', 0, 1.8]]) t.addDecor(id, { x, z });
  t.refreshBuffs();
  for (let i = 0; i < 80; i++) t.frame(0.05);
  const after = { r: t.U.uA.value.r, g: t.U.uA.value.g, b: t.U.uA.value.b };
  t.composer.render = draw;
  const dist = Math.hypot(after.r - base.r, after.g - base.g, after.b - base.b);
  return { dist, scene: t.state.scene, base, after };
});
check('1.6 an active scene gently tints the water toward its colour',
  tintRes.scene === 'holo' && tintRes.dist > 0.1, JSON.stringify({ ...tintRes, dist: +tintRes.dist.toFixed(3) }));

// ── 鱼店小零食：买了当场用掉，全体鱼 +1 亲密；每种每天一份，跨天刷新
const treatRes = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  const f1 = t.addFish('neon', { instant: true, x: -1, y: 2.4, z: 0, aff: 10, sat: 100 });
  const f2 = t.addFish('gold', { instant: true, x: 1, y: 2.4, z: 0, aff: 10, sat: 100 });
  t.earn(200);
  const out = {};
  const c0 = t.state.coins, a0 = [f1.affection, f2.affection];
  out.r1 = t.buyTreat('rainbow');
  out.c1 = t.state.coins - c0;
  out.da = [f1.affection - a0[0], f2.affection - a0[1]];
  out.t1 = document.getElementById('toast').textContent;
  out.r2 = t.buyTreat('rainbow');
  out.c2 = t.state.coins - c0;
  out.t2 = document.getElementById('toast').textContent;
  out.rStar = t.buyTreat('starlight');
  out.rLove = t.buyTreat('love');
  out.total = t.state.coins - c0;
  out.shop = t.shopData().treats.map((x) => ({ id: x.id, left: x.left }));
  out.log = t.state.log.slice(-4).map((e) => e.s);
  t.state.treats = {}; t.state.coins = 0;
  out.poor = t.buyTreat('love');
  out.poorToast = document.getElementById('toast').textContent;
  t.earn(50); t.state.offerDay = 'd-1';
  out.rolled = t.rollOffers();
  out.soonLeft = t.shopData().treats.map((x) => x.left);
  out.rAgain = t.buyTreat('rainbow');
  return out;
});
check('1.6 shop treats are used on the spot, cheer every fish, sell once a day each and come back with the new day',
  treatRes.r1 === true && treatRes.c1 === -15 && treatRes.da.every((d) => d > 0.2) && /彩虹糖/.test(treatRes.t1)
  && treatRes.r2 === false && treatRes.c2 === -15 && /今天已经买过了/.test(treatRes.t2)
  && treatRes.rStar === true && treatRes.rLove === true && treatRes.total === -50
  && treatRes.shop.length === 3 && treatRes.shop.every((x) => x.left === 0)
  && treatRes.log[0] === '在鱼店买了彩虹糖' && treatRes.log[1] === '在鱼店买了星光片' && treatRes.log[2] === '在鱼店买了爱心饵'
  && treatRes.poor === false && /金币不够/.test(treatRes.poorToast)
  && treatRes.rolled === true && treatRes.soonLeft.every((n) => n === 1) && treatRes.rAgain === true,
  JSON.stringify(treatRes));

// ── 鱼店面板上的小零食与日报入口：真点一下
await page.evaluate(() => { const t = window.__tank; t.goals.checkAch({ fish: t.fish.length, decor: t.decor.length }); t.earn(300); t.ui.closePanels(); });
await page.click('#btnShop');
await sleep(250);
const shopUi16 = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('#shop .treat')].map((b) => ({ id: b.dataset.treat, coin: (b.querySelector('.coin') || {}).textContent || '' }));
  return { n: rows.length, rows, loveEnabled: !(document.querySelector('#shop [data-treat="love"]') || {}).disabled };
});
await page.click('#shop [data-treat="love"]');
await sleep(250);
const treatUi16 = await page.evaluate(() => {
  const t = window.__tank, b = document.querySelector('#shop [data-treat="love"]');
  return { bought: !!t.state.treats.love, disabled: !!b.disabled, coin: b.querySelector('.coin').textContent, left: t.shopData().treats.map((x) => x.left) };
});
check('1.6 the fish shop lists the three treats and a click buys one on the spot',
  shopUi16.n === 3 && shopUi16.rows.every((r) => r.id && r.coin) && shopUi16.loveEnabled
  && treatUi16.bought && treatUi16.disabled && treatUi16.coin === '今天已买' && treatUi16.left.join() === '0,1,0',
  JSON.stringify({ shopUi16, treatUi16 }));

// ── 鱼缸日报：设置里的入口、按天日志、鱼的小传、Esc / 返回键关闭
await page.evaluate(() => { const t = window.__tank; t.logEvent('日报小测', t.fish[0].id); t.ui.closePanels(); });
await page.click('#btnSet');
await sleep(250);
const diaryBtn16 = await page.evaluate(() => !!document.querySelector('#settings [data-act="diary"]'));
await page.click('#settings [data-act="diary"]');
await sleep(300);
const diaryUi16 = await page.evaluate(() => {
  const t = window.__tank, d = document.getElementById('diary');
  return {
    open: d.classList.contains('show'), setOpen: document.getElementById('settings').classList.contains('show'),
    rows: [...d.querySelectorAll('.drow span')].map((n) => n.textContent),
    bios: d.querySelectorAll('.bio').length, fish: t.fish.length,
    firstBio: (d.querySelector('.bio') || {}).textContent || '', fish0: t.fish[0].name,
    data: t.diaryData(),
  };
});
await page.keyboard.press('Escape');
await sleep(150);
const escDiary16 = await page.evaluate(() => ({ open: window.__tank.ui.diaryOpen(), any: ['goals', 'roster', 'shop', 'codex', 'settings', 'diary'].some((id) => document.getElementById(id).classList.contains('show')) }));
const backDiary16 = await page.evaluate(() => {
  const t = window.__tank; t.ui.showDiary(true);
  const r = window.__tankBack();
  return { r, open: t.ui.diaryOpen() };
});
check('1.6 鱼缸日报 opens from the settings, lists the day log and each fish’s story, and closes with Esc or back',
  diaryBtn16 && diaryUi16.open && !diaryUi16.setOpen
  && diaryUi16.rows.some((r) => /日报小测/.test(r)) && diaryUi16.rows[0] === '日报小测'
  && diaryUi16.bios === diaryUi16.fish && /日报小测/.test(diaryUi16.firstBio) && diaryUi16.firstBio.includes(diaryUi16.fish0)
  && diaryUi16.data.days.length >= 1 && diaryUi16.data.total >= 1 && diaryUi16.data.days[0].items[0].s === '日报小测'
  && diaryUi16.data.bios.some((b) => b.lines.some((l) => /日报小测/.test(l)))
  && !escDiary16.open && !escDiary16.any && backDiary16.r === true && !backDiary16.open,
  JSON.stringify({ diaryBtn16, diaryUi16: { ...diaryUi16, data: { days: diaryUi16.data.days.length, total: diaryUi16.data.total, bios: diaryUi16.data.bios.length } }, escDiary16, backDiary16 }));

const emptyDiary16 = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  t.ui.showDiary(true);
  const d = document.getElementById('diary');
  const out = { rows: d.querySelectorAll('.drow').length, text: d.textContent, bio: (d.querySelector('.bio') || {}).textContent || '' };
  t.ui.showDiary(false);
  return out;
});
check('1.6 an empty diary says so sweetly',
  emptyDiary16.rows === 0 && /还什么都没有记下来/.test(emptyDiary16.text) && /还没有故事/.test(emptyDiary16.bio),
  JSON.stringify(emptyDiary16));

// ── 1.6 的新字段写进存档：小零食、日志、生效造景；旧存档和坏日志仍然读得进来
const pre16 = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame(); t.earn(100);
  t.buyTreat('rainbow');
  t.logEvent('存档测试', t.fish[0].id);
  t.save();
  const raw = JSON.parse(localStorage.getItem('cybertank.save.v1') || '{}');
  return {
    log: t.state.log.length, total: t.diaryData().total,
    rawTreat: !!(raw.treats && raw.treats.rainbow), rawDay: raw.treatDay, rawLog: Array.isArray(raw.log) ? raw.log.length : -1,
    rawLast: raw.log && raw.log.length ? raw.log[raw.log.length - 1].s : '',
  };
});
await page.reload({ waitUntil: 'load' });
await ready();
await sleep(700);
const post16 = await page.evaluate(() => {
  const t = window.__tank;
  return {
    log: t.state.log.length, last: (t.state.log[t.state.log.length - 1] || {}).s || '',
    treat: !!t.state.treats.rainbow, treatDay: t.state.treatDay, total: t.diaryData().total, scene: t.state.scene,
  };
});
check('1.6 the treats, the diary log and the active scene are saved and come back after a reload',
  pre16.log >= 2 && pre16.total === pre16.log && pre16.rawTreat && pre16.rawDay && pre16.rawLog === pre16.log && pre16.rawLast === '存档测试'
  && post16.log === pre16.log && post16.last === '存档测试' && post16.treat && post16.total === pre16.total && post16.scene === '',
  JSON.stringify({ pre16, post16 }));

const legacy16 = await page.evaluate(() => {
  const t = window.__tank, d = new Date();
  const dk = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;     // 鱼店 key 的写法（dayKey）
  t.applySave({ v: 1, fish: [{ id: 'n1', sp: 'neon', name: '老鱼', x: 0, y: 2, z: 0 }], decor: [], settings: {}, goals: {}, coins: 10, codex: {}, offers: [] });
  const old = { log: t.state.log.length, treats: Object.keys(t.state.treats).length, treatDay: t.state.treatDay, scene: t.state.scene };
  t.applySave({
    v: 1, fish: [], decor: [], settings: {}, goals: {}, coins: 10, codex: {}, offers: [],
    treats: { rainbow: 1, bogus: 1 }, treatDay: dk,
    log: [{ d: '2026-01-01', tm: '08:00', s: '早上的事', fid: 'x' }, { d: 'bad' }, { s: '无日期' }, { d: '2026-01-02', tm: '09:00', s: 'x'.repeat(99) }],
  });
  const bad = {
    log: t.state.log.length, s1: t.state.log[0] ? t.state.log[0].s : '', s2: t.state.log[1] ? t.state.log[1].s.length : 0,
    treats: Object.keys(t.state.treats).join(','), days: t.diaryData().days.length, today: t.diaryData().today,
  };
  return { dk, old, bad };
});
check('1.6 old saves without the new fields still load, and broken log entries are dropped or trimmed',
  legacy16.old.log === 0 && legacy16.old.treats === 0 && legacy16.old.treatDay === legacy16.dk && legacy16.old.scene === ''
  && legacy16.bad.log === 2 && legacy16.bad.s1 === '早上的事' && legacy16.bad.s2 === 60
  && legacy16.bad.treats === 'rainbow' && legacy16.bad.days === 2 && /^\d{4}-\d{2}-\d{2}$/.test(legacy16.bad.today),
  JSON.stringify(legacy16));

// ══ 1.7 玩具：小黄鸭漂在水面、霓虹皮球在缸底滚、鱼找它们玩、追光小鱼、玩具角落 ══
// ── 装饰面板上的两件新玩具和第四个造景主题
await page.click('#modes [data-mode="decor"]');
await sleep(200);
const toyPal = await page.evaluate(() => {
  const t = window.__tank;
  const g = (id) => { const b = document.querySelector(`#palette [data-decor="${id}"]`); return b ? { fx: b.querySelector('.fx').textContent, tip: b.querySelector('.tx small').textContent, coin: b.querySelector('.coin').textContent, glyph: b.querySelector('.sw').textContent } : null; };
  return {
    n: document.querySelectorAll('#palette [data-decor]').length, duck: g('duck'), ball: g('ball'), music: g('music'),
    scenes: [...document.querySelectorAll('#palette .sc')].map((s) => ({ name: s.querySelector('b').textContent, count: s.querySelector('em').textContent, on: s.classList.contains('on') })),
    need: t.scenes.map((s) => ({ id: s.id, need: s.need, aff: s.buff.aff || 0 })),
    cfg: { visit: t.toyCfg.VISIT, duckAff: t.toyCfg.DUCK_AFF, ballAff: t.toyCfg.BALL_AFF, play: t.toyCfg.DUCK_PLAY },
  };
});
await page.click('#modes [data-mode="view"]');
await sleep(150);
check('1.7/1.8 the palette lists the duck, the neon ball and the music box with their rules, and the toy corner scene',
  toyPal.n === 15 && toyPal.duck && /只漂在水面/.test(toyPal.duck.fx) && /亲密 \+15%/.test(toyPal.duck.fx) && /水面/.test(toyPal.duck.tip)
  && toyPal.ball && /成长 \+10%/.test(toyPal.ball.fx) && !/水面/.test(toyPal.ball.fx)
  && toyPal.music && /亲密 \+12%/.test(toyPal.music.fx) && /旋律/.test(toyPal.music.fx) && toyPal.music.coin === '80' && toyPal.music.glyph === '♪'
  && toyPal.scenes.length === 4 && toyPal.scenes[3].name === '玩具角落' && toyPal.scenes[3].count === '0/2'
  && toyPal.need.find((s) => s.id === 'toy').need === 2 && near(toyPal.need.find((s) => s.id === 'toy').aff, 0.12)
  && toyPal.cfg.visit > 0 && toyPal.cfg.duckAff > 0 && toyPal.cfg.ballAff > 0,
  JSON.stringify(toyPal));

// ── 小黄鸭只能漂在水面：贴着水位、自己漂、被夹在缸里、不和缸底装饰互撞
const toyWater = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  const out = {};
  const duck = t.addDecor('duck', { x: 9, z: 0 });                 // 放远远的会被收回缸里
  const kelp = t.addDecor('kelp', { x: 0, z: 0, r: 0 });
  const duck2 = t.addDecor('duck', { x: 0, z: 0 });
  t.decorSys.resolve(duck2);                                       // 水面玩具不和缸底的水草互撞
  out.duck = { surface: !!duck.def.surface, id: duck.def.id, price: duck.def.price, grp: duck.def.grp, aff: duck.def.effect.aff, x: +duck.x.toFixed(2) };
  out.resolve = { duckX: +duck2.x.toFixed(3), duckZ: +duck2.z.toFixed(3), kelpX: +kelp.x.toFixed(3), kelpZ: +kelp.z.toFixed(3) };
  out.y0 = { duck: +duck.group.position.y.toFixed(2), kelp: +kelp.group.position.y.toFixed(2) };
  const x0 = duck2.x, z0 = duck2.z;
  const draw = t.composer.render; t.composer.render = () => {};
  let ymin = 9, ymax = -9;
  for (let i = 0; i < 120; i++) {
    t.frame(1 / 30);
    const y = duck2.group.position.y; ymin = Math.min(ymin, y); ymax = Math.max(ymax, y);
  }
  t.composer.render = draw;
  out.y1 = { min: +ymin.toFixed(2), max: +ymax.toFixed(2) };
  out.drift = +Math.hypot(duck2.x - x0, duck2.z - z0).toFixed(2);
  out.inTank = Math.abs(duck2.x) <= 5 - duck2.r && Math.abs(duck2.z) <= 3 - duck2.r;
  const s = t.screenOf(duck2);
  out.pick = t.pickDecor(s[0], s[1]) === duck2;
  out.rot = Math.abs(duck2.group.rotation.x) + Math.abs(duck2.group.rotation.z);
  const ball = t.addDecor('ball', { x: 1.5, z: -1.5, c: 0 });
  out.ball = { surface: !!ball.def.surface, y: ball.group.position.y, roller: !!(ball.group.userData.ball), grp: ball.def.grp, grow: ball.def.effect.grow, price: ball.def.price };
  out.ring = (() => { t.select(duck2); const r = t.state.sel === duck2; t.select(null); return r; })();
  return out;
});
check('1.7 the duck only floats on the water surface: clamped in the tank, bobbing at the waterline, drifting on its own, picked where it floats',
  toyWater.duck.surface && toyWater.duck.id === 'duck' && toyWater.duck.price === 60 && toyWater.duck.grp === 'toy' && toyWater.duck.aff > 0.1
  && Math.abs(toyWater.duck.x - (5 - 0.42 - 0.12)) < 0.01
  && toyWater.resolve.duckX === 0 && toyWater.resolve.duckZ === 0 && toyWater.resolve.kelpX === 0 && toyWater.resolve.kelpZ === 0
  && toyWater.y0.duck > 5.4 && toyWater.y0.kelp === 0
  && toyWater.y1.min > 5.4 && toyWater.y1.max < 5.56
  && toyWater.drift > 0.08 && toyWater.inTank && toyWater.pick && toyWater.rot > 0.001
  && toyWater.ball.surface === false && toyWater.ball.y === 0 && toyWater.ball.roller && toyWater.ball.grp === 'toy' && toyWater.ball.grow > 0 && toyWater.ball.price === 90
  && toyWater.ring,
  JSON.stringify(toyWater));

// ── 真点一下水面：用鼠标在装饰模式放下小黄鸭，落点在水面；再拖一下，仍然贴在水面
await page.evaluate(() => {
  const t = window.__tank;
  const g = t.goals; for (const it of g.describe().items) if (!it.done) g.bump(it.kind, 99);
});
await sleep(2200);                                  // 让到点的目标奖励先结清，金币差额只来自这一次购买
await page.evaluate(() => { const t = window.__tank; t.newGame(); for (const g of t.fish.slice()) t.fishSys.remove(g); t.decorSys.clear(); t.earn(500); t.select(null); });
await page.click('#modes [data-mode="decor"]');
await sleep(200);
await page.click('#palette [data-decor="duck"]');
await sleep(150);
const wpt = await page.evaluate(() => {
  const t = window.__tank, cv = t.renderer.domElement;
  for (const [wx, wz] of [[0, 0], [-1.5, 0.2], [1.5, 0.2], [-2.5, -0.3], [2.5, -0.3], [0, 0.8], [0, -0.8], [-1.2, -0.8], [1.2, -0.8]]) {
    const [sx, sy] = t.screenOf({ kind: 'decor', x: wx, z: wz, h: 0, def: { surface: true } });
    if (sx < 70 || sx > innerWidth - 70 || sy < 90 || sy > innerHeight - 170) continue;
    if (document.elementFromPoint(sx, sy) !== cv) continue;
    return [Math.round(sx), Math.round(sy), wx, wz];
  }
  return null;
});
check('1.7 the test finds a spot on the water surface to click', !!wpt, JSON.stringify(wpt));
const coinB = (await info()).coins;
await page.mouse.click(wpt[0], wpt[1]);
await sleep(350);
const duckPlaced = await page.evaluate(() => {
  const t = window.__tank, it = t.state.sel;
  if (!it || it.kind !== 'decor') return { sel: false };
  return { sel: true, id: it.def.id, x: +it.x.toFixed(2), z: +it.z.toFixed(2), y: +it.group.position.y.toFixed(2), n: t.decor.length, coins: t.state.coins };
});
check('1.7 clicking the water in 装饰 buys and places the duck floating on the surface, not on the floor',
  duckPlaced.sel && duckPlaced.id === 'duck' && duckPlaced.n === 1 && Math.abs(duckPlaced.y - 5.5) < 0.12
  && Math.abs(duckPlaced.x - wpt[2]) < 1.5 && Math.abs(duckPlaced.z - wpt[3]) < 1.5
  && duckPlaced.coins === coinB - 60 + CODEX_DECOR,
  JSON.stringify({ duckPlaced, wpt, coinB }));
const dragDuck = await (async () => {
  const s = await page.evaluate(() => { const t = window.__tank, it = t.state.sel, p = t.screenOf(it); return { sx: Math.round(p[0]), sy: Math.round(p[1]), x: it.x, z: it.z }; });
  await page.mouse.move(s.sx, s.sy);
  await page.mouse.down();
  await page.mouse.move(s.sx - 60, s.sy + 14, { steps: 6 });
  await page.mouse.move(s.sx - 90, s.sy + 24, { steps: 4 });
  await page.mouse.up();
  await sleep(300);
  const d = await page.evaluate(() => {
    const t = window.__tank, it = t.state.sel;
    return { id: it && it.def.id, y: it ? +it.group.position.y.toFixed(2) : -1, x: it ? +it.x.toFixed(2) : 0, z: it ? +it.z.toFixed(2) : 0, n: t.decor.length, coins: t.state.coins };
  });
  return { s, d };
})();
check('1.7 dragging the duck moves it along the water and it stays on the surface',
  dragDuck.d.id === 'duck' && dragDuck.d.n === 1 && dragDuck.d.coins === coinB - 60 + CODEX_DECOR
  && Math.abs(dragDuck.d.y - 5.5) < 0.12 && Math.hypot(dragDuck.d.x - dragDuck.s.x, dragDuck.d.z - dragDuck.s.z) > 0.05,
  JSON.stringify(dragDuck));
await page.click('#modes [data-mode="view"]');
await sleep(150);

// ── 鱼会自己找小黄鸭玩：游到它下面围着蹭、摇曳小黄鸭、第一次玩只加一次亲密，日报有记录，鱼语会念叨它
const duckPlay = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  const draw = t.composer.render; t.composer.render = () => {};
  const duck = t.addDecor('duck', { x: 0, z: -0.6 });
  const f = t.addFish('neon', { instant: true, x: 0.4, y: 4.7, z: -0.4, gr: 100, sat: 95, aff: 30 });
  const a0 = f.affection, log0 = t.state.log.length;
  const out = {};
  out.ok = t.fishSys.startDecorUse(f, duck);
  out.sub = f.act && f.act.sub; out.dur = f.act ? +f.act.t.toFixed(2) : 0;
  let duckMood = '';
  for (let k = 0; k < 80 && !duckMood; k++) { const m = t.mood(f); if (/小黄鸭|嘎嘎/.test(m)) duckMood = m; }
  out.mood = duckMood;
  let near = 9, wig = 0, push = 0, aAtGive = 0, aAfter = 0, sumD = 0;
  for (let i = 0; i < 160; i++) {
    t.frame(1 / 30);
    const dd = Math.hypot(f.x - duck.x, f.z - duck.z);
    near = Math.min(near, dd); if (i >= 130) sumD += dd;
    wig = Math.max(wig, duck.wigT || 0);
    push = Math.max(push, Math.hypot(duck.pushX || 0, duck.pushZ || 0));
    if (i === 90 && out.ok && f.act && f.act.gave) aAfter = f.affection;   // 玩了一会儿之后的亲近
  }
  out.near = +near.toFixed(2); out.wig = +wig.toFixed(2); out.push = +push.toFixed(2);
  out.keep = +(sumD / 30).toFixed(2); out.fy = +f.y.toFixed(2);
  out.da = +(f.affection - a0).toFixed(2); out.after = +(aAfter - a0).toFixed(2);
  out.y = +duck.group.position.y.toFixed(2);
  out.log = t.state.log.slice(log0).map((e) => e.s).join('|');
  out.gave = !!(f.act && f.act.gave);
  t.composer.render = draw;
  return out;
});
check('1.7 a fish swims under the duck to nuzzle and play with it: the duck wobbles and gets pushed, the fish grows a little closer once, and the diary notes it',
  duckPlay.ok === true && duckPlay.sub === 'duck' && duckPlay.dur >= 6 && duckPlay.dur <= 11
  && duckPlay.near < 1.35 && duckPlay.keep < 1.9 && duckPlay.fy > 4.3 && duckPlay.wig > 0.5 && duckPlay.push > 0.05
  && duckPlay.da > 0.2 && duckPlay.da < 0.85 && duckPlay.after > 0.2 && duckPlay.y > 5.4
  && /小黄鸭/.test(duckPlay.log) && /小黄鸭|嘎嘎/.test(duckPlay.mood),
  JSON.stringify(duckPlay));

// ── 霓虹皮球：鱼追着顶、球滚起来、底栖鱼也能顶；贴底鱼够不到水面上的小黄鸭，水母谁都不找
const ballPlay = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  const draw = t.composer.render; t.composer.render = () => {};
  const ball = t.addDecor('ball', { x: 2.0, z: 0 });
  const duck = t.addDecor('duck', { x: 0, z: 1.2 });
  const eel = t.addFish('eel', { instant: true, x: 1.7, y: 0.5, z: 0.2, gr: 100, sat: 95, aff: 30 });
  const out = {};
  out.eelDuck = t.fishSys.startDecorUse(eel, duck);                // 贴底鱼够不到水面
  out.eelBall = t.fishSys.startDecorUse(eel, ball);
  out.sub = eel.act && eel.act.sub; out.dur = eel.act ? +eel.act.t.toFixed(2) : 0;
  let moved = 0, maxV = 0, rolled = 0;
  const a0 = eel.affection;
  for (let i = 0; i < 180; i++) {
    t.frame(1 / 30);
    moved = Math.max(moved, Math.hypot(ball.x - 2.0, ball.z));
    maxV = Math.max(maxV, Math.hypot(ball.vx || 0, ball.vz || 0));
    const ro = ball.group.userData.ball; rolled = Math.max(rolled, Math.abs(ro.rotation.x) + Math.abs(ro.rotation.z));
  }
  out.moved = +moved.toFixed(2); out.maxV = +maxV.toFixed(2); out.rolled = +rolled.toFixed(2);
  out.da = +(eel.affection - a0).toFixed(2);
  out.inTank = Math.abs(ball.x) <= 5 - ball.r + 0.001 && Math.abs(ball.z) <= 3 - ball.r + 0.001;
  out.ballY = ball.group.position.y;
  out.log = t.state.log.map((e) => e.s).join('|');
  // 水母浮在水里，不会去找玩具
  const jelly = t.addFish('jelly', { instant: true, x: 0, y: 3, z: 0, gr: 100, sat: 95 });
  out.jellyDuck = t.fishSys.startDecorUse(jelly, duck);
  out.jellyBall = t.fishSys.startDecorUse(jelly, ball);            // 水母不顶球
  t.composer.render = draw;
  return out;
});
check('1.7 fish chase and headbutt the neon ball around the floor — bottom dwellers too — while the floating duck is out of their reach and jellies ignore toys',
  ballPlay.eelDuck === false && ballPlay.eelBall === true && ballPlay.sub === 'ball' && ballPlay.dur >= 6 && ballPlay.dur <= 12
  && ballPlay.moved > 0.4 && ballPlay.maxV > 0.8 && ballPlay.rolled > 0.05
  && ballPlay.da > 0.2 && ballPlay.da < 0.85 && ballPlay.inTank && ballPlay.ballY === 0
  && /皮球/.test(ballPlay.log) && ballPlay.jellyDuck === false && ballPlay.jellyBall === false,
  JSON.stringify(ballPlay));

// ── 追光小鱼：鱼围着迷你飞碟的扫描光打转，越转越起劲
const ufoPlay = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  const draw = t.composer.render; t.composer.render = () => {};
  // 固定随机序列，免得鱼临时起意去做别的事，绕着飞碟的最近距离每次不一样
  const realRnd = Math.random; let k = 11; Math.random = () => { k = (Math.imul(k, 1664525) + 1013904223) >>> 0; return k / 4294967296; };
  const ufo = t.addDecor('ufo', { x: -2, z: 0 });
  const f = t.addFish('neon', { instant: true, x: -0.9, y: 1.2, z: 0.5, gr: 100, sat: 95, aff: 30 });
  const out = {};
  out.ok = t.fishSys.startDecorUse(f, ufo);
  out.sub = f.act && f.act.sub;
  let minR = 9, maxR = 0, maxExc = 0, maxY = 0, minY = 9;
  for (let i = 0; i < 150; i++) {
    t.frame(1 / 30);
    const d = Math.hypot(f.x - ufo.x, f.z - ufo.z);
    minR = Math.min(minR, d); maxR = Math.max(maxR, d);
    maxExc = Math.max(maxExc, f.excited); maxY = Math.max(maxY, f.y); minY = Math.min(minY, f.y);
  }
  out.minR = +minR.toFixed(2); out.maxR = +maxR.toFixed(2); out.exc = +maxExc.toFixed(2);
  out.y = [+minY.toFixed(2), +maxY.toFixed(2)]; out.still = !!(f.act && f.act.sub === 'chase');
  Math.random = realRnd;
  t.composer.render = draw;
  return out;
});
check('1.7 fish circle the little flying saucer’s scan beam without cutting through it, staying around it and getting worked up',
  ufoPlay.ok === true && ufoPlay.sub === 'chase' && ufoPlay.still && ufoPlay.minR > 0.9 && ufoPlay.minR < 1.9 && ufoPlay.maxR < 2.4
  && ufoPlay.exc > 0.25 && ufoPlay.y[0] > 0.3 && ufoPlay.y[1] < 2.4,
  JSON.stringify(ufoPlay));

// ── 点一下玩具：小黄鸭嘎嘎叫并晃起来、皮球被弹开；各 30 秒一次（2.1 起），留影里不触发
const toyGadget = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  const out = {};
  const duck = t.addDecor('duck', { x: 0, z: 0 });
  const f = t.addFish('neon', { instant: true, x: 0.4, y: 4.8, z: 0, gr: 100, sat: 95, aff: 20 });
  const a0 = f.affection;
  out.duckR = t.gadget(duck); out.duckToast = document.getElementById('toast').textContent;
  out.wig = +duck.wigT.toFixed(2); out.da = +(f.affection - a0).toFixed(2);
  out.duckAgain = t.gadget(duck);                                  // 冷却中
  t.state.time += 31; out.duckAgain2 = t.gadget(duck);
  const ball = t.addDecor('ball', { x: 2, z: 0 });
  out.ballR = t.gadget(ball); out.ballToast = document.getElementById('toast').textContent;
  out.ballV = +Math.hypot(ball.vx || 0, ball.vz || 0).toFixed(2);
  t.state.time += 31; t.setPhoto(true); out.photo = t.gadget(ball); t.setPhoto(false);
  return out;
});
check('1.7 clicking the duck quacks and wobbles it, clicking the ball sends it rolling; both wait 30 seconds and stay quiet in 留影',
  toyGadget.duckR === true && /嘎嘎/.test(toyGadget.duckToast) && toyGadget.wig > 0.9 && toyGadget.da > 0.2
  && toyGadget.duckAgain === false && toyGadget.duckAgain2 === true
  && toyGadget.ballR === true && /皮球/.test(toyGadget.ballToast) && toyGadget.ballV > 2 && toyGadget.photo === false,
  JSON.stringify(toyGadget));

// ── 皮球的物理：滚动、撞缸壁弹回、撞到缸底装饰弹开，最后停在缸里（不会滚出去）
const ballPhys = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  const draw = t.composer.render; t.composer.render = () => {};
  const out = {};
  const ball = t.addDecor('ball', { x: 2, z: 0 });
  const roller = ball.group.userData.ball, roll0 = roller.rotation.z;
  t.kickBall(ball, 5, 0);
  let maxX = -9, minVx = 9;
  for (let i = 0; i < 300; i++) { t.frame(1 / 30); maxX = Math.max(maxX, ball.x); minVx = Math.min(minVx, ball.vx || 0); }
  out.wall1 = { maxX: +maxX.toFixed(2), wall: +(5 - ball.r - 0.14).toFixed(2), minVx: +minVx.toFixed(2), x: +ball.x.toFixed(2), stop: +Math.hypot(ball.vx || 0, ball.vz || 0).toFixed(3), rolled: +(roller.rotation.z - roll0).toFixed(2), y: ball.group.position.y };
  // 撞上水草：弹回并向反方向滚
  ball.x = 0; ball.z = 0; ball.vx = 0; ball.vz = 0; roller.rotation.set(0, 0, 0);
  t.addDecor('kelp', { x: 1.2, z: 0 });
  t.kickBall(ball, 5, 0);
  let maxX2 = -9, minX2 = 9, minVx2 = 9;
  for (let i = 0; i < 300; i++) { t.frame(1 / 30); maxX2 = Math.max(maxX2, ball.x); minX2 = Math.min(minX2, ball.x); minVx2 = Math.min(minVx2, ball.vx || 0); }
  out.kelp = { maxX: +maxX2.toFixed(2), minX: +minX2.toFixed(2), minVx: +minVx2.toFixed(2), x: +ball.x.toFixed(2), y: +ball.group.position.y.toFixed(2) };
  out.rot0 = +roller.rotation.z.toFixed(2);
  t.composer.render = draw;
  return out;
});
check('1.7 the ball rolls as it moves, bounces back off the glass wall and off a floor decoration, and comes to rest inside the tank',
  Math.abs(ballPhys.wall1.maxX - ballPhys.wall1.wall) < 0.02 && ballPhys.wall1.minVx < -0.1 && ballPhys.wall1.x > 3.2 && ballPhys.wall1.x <= ballPhys.wall1.wall + 0.001
  && ballPhys.wall1.stop === 0 && Math.abs(ballPhys.wall1.rolled) > 2 && ballPhys.wall1.y === 0
  && ballPhys.kelp.maxX < 0.62 && ballPhys.kelp.minVx < -0.5 && ballPhys.kelp.minX < -0.5 && ballPhys.kelp.y === 0
  && Math.abs(ballPhys.rot0) > 2,
  JSON.stringify(ballPhys));

// ── 玩具角落：小黄鸭 + 霓虹皮球两件就共鸣（全体鱼亲密 +12%），少一件就停
const toyScene = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  const f = t.addFish('neon', { instant: true, x: -3.6, y: 2.6, z: 0, gr: 100, sat: 100, aff: 20 });
  const out = {};
  t.refreshBuffs();
  out.zero = { toy: t.sceneList().find((s) => s.id === 'toy'), scene: t.state.scene, aff: f.buff.aff };
  const duck = t.addDecor('duck', { x: 0, z: 0 });
  t.refreshBuffs();
  out.one = { toy: t.sceneList().find((s) => s.id === 'toy'), scene: t.state.scene, aff: f.buff.aff };
  t.addDecor('ball', { x: 2, z: 0 });
  t.refreshBuffs();
  out.two = {
    toy: t.sceneList().find((s) => s.id === 'toy'), scene: t.state.scene, aff: f.buff.aff,
    toast: document.getElementById('toast').textContent, log: (t.state.log[t.state.log.length - 1] || {}).s || '',
  };
  t.decorSys.remove(duck);
  t.refreshBuffs();
  out.off = { toy: t.sceneList().find((s) => s.id === 'toy'), scene: t.state.scene, aff: f.buff.aff, toast: document.getElementById('toast').textContent };
  return out;
});
check('1.7 the toy corner resonates with just the duck and the ball: every fish gets +12% affection, and it stops when the pair breaks',
  !toyScene.zero.toy.on && toyScene.zero.scene === '' && toyScene.zero.aff === 0 && toyScene.zero.toy.need === 2
  && toyScene.one.toy.count === 1 && !toyScene.one.toy.on && toyScene.one.scene === '' && toyScene.one.aff === 0
  && toyScene.two.toy.count === 2 && toyScene.two.toy.on && toyScene.two.scene === 'toy' && near(toyScene.two.aff, 0.12)
  && /造景共鸣/.test(toyScene.two.toast) && /玩具角落/.test(toyScene.two.toast) && /造景共鸣生效：玩具角落/.test(toyScene.two.log)
  && toyScene.off.toy.count === 1 && !toyScene.off.toy.on && toyScene.off.scene === '' && toyScene.off.aff === 0 && /同主题装饰不够了/.test(toyScene.off.toast),
  JSON.stringify(toyScene));

// ── 玩具随存档保存：重新打开页面，小黄鸭还漂在水面、皮球还在地上
const toySavePre = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  const duck = t.addDecor('duck', { x: -1, z: 0.5, c: 2 }), ball = t.addDecor('ball', { x: 1.5, z: -0.5, c: 1 });
  t.decorSys.moveTo(duck, -1.2, 0.6); t.decorSys.moveTo(ball, 1.4, -0.4);
  t.save();
  const raw = JSON.parse(localStorage.getItem('cybertank.save.v1') || '{}');
  return (raw.decor || []).map((d) => ({ t: d.t, x: d.x, z: d.z, c: d.c }));
});
await page.reload({ waitUntil: 'load' });
await ready();
await sleep(900);
const toySavePost = await page.evaluate(() => {
  const t = window.__tank;
  return {
    items: t.decor.map((d) => ({ t: d.t, surface: !!d.def.surface, y: +d.group.position.y.toFixed(2), x: +d.x.toFixed(2), z: +d.z.toFixed(2), c: d.color, roller: !!(d.group.userData.ball) })),
    scene: t.state.scene, n: t.decor.length,
  };
});
const duckSaved = toySavePost.items.find((d) => d.t === 'duck'), ballSaved = toySavePost.items.find((d) => d.t === 'ball');
check('1.7 the duck and the ball are saved with the tank and come back in the same spots after a reload',
  toySavePre.length === 2 && toySavePre.some((d) => d.t === 'duck' && d.c === 2) && toySavePre.some((d) => d.t === 'ball' && d.c === 1)
  && toySavePost.n === 2 && !!duckSaved && !!ballSaved
  && duckSaved.surface && duckSaved.y > 5.4 && duckSaved.y < 5.56 && duckSaved.c === 2 && Math.abs(duckSaved.x + 1.2) < 0.5 && Math.abs(duckSaved.z - 0.6) < 0.5
  && !ballSaved.surface && ballSaved.y === 0 && ballSaved.roller && ballSaved.c === 1 && Math.abs(ballSaved.x - 1.4) < 0.05 && Math.abs(ballSaved.z + 0.4) < 0.05
  && toySavePost.scene === 'toy',
  JSON.stringify({ toySavePre, toySavePost }));

// ══ 1.8 逗鱼光点笔、八音盒、装饰组合彩蛋、每条鱼的心头好 ══
// ── 帮助和规则和数值
const info18 = await page.evaluate(() => {
  const t = window.__tank, el = document.getElementById('help'), h = el.textContent || '';
  return {
    help: { lure: /逗鱼光点笔/.test(h) && /按住拖动/.test(h) && /<b>L<\/b>/.test(el.innerHTML), music: /八音盒/.test(h) && /奏一小段旋律/.test(h), combo: /装饰组合/.test(h) && /200 金币/.test(h), fav: /心头好/.test(h) },
    combos: t.combos.length, comboTip: t.combos.every((c) => c.id && c.name && c.a && c.b && c.r > 0 && c.color && c.fx && c.tip),
    lure: { chance: t.lureCfg.CHANCE, aff: t.lureCfg.AFF, gap: t.lureCfg.AFF_GAP, linger: t.lureCfg.LINGER, reach: t.lureCfg.REACH, play: t.lureCfg.PLAY },
    music: { secs: t.musicCfg.SECS, chance: t.musicCfg.CHANCE, play: t.musicCfg.PLAY },
    fav: t.favCfg, comboEvery: t.comboCfg.EVERY,
  };
});
check('1.8 the help and the rules cover the lure pen, the music box, the eight decoration combos and each fish’s favourite',
  info18.help.lure && info18.help.music && info18.help.combo && info18.help.fav
  && info18.combos === 8 && info18.comboTip
  && info18.lure.chance > 0 && info18.lure.aff > 0 && info18.lure.gap > 0 && info18.lure.linger > 0 && info18.lure.play[1] > info18.lure.play[0]
  && info18.music.secs === 10 && info18.music.chance > 0 && info18.music.play[0] >= 6
  && info18.fav.TOY_BONUS > 0 && info18.fav.DECOR_BONUS > 0 && info18.comboEvery[1] > info18.comboEvery[0],
  JSON.stringify(info18));

// ── 八音盒：点一下奏约 10 秒，滚筒转起来、音符飘出来；鱼会绕着它跟着摇摆
const musicBox = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  const out = {};
  const mus = t.addDecor('music', { x: 0, z: 0 });
  out.def = { price: mus.def.price, grp: mus.def.grp, aff: mus.def.effect.aff, range: mus.def.range, r: mus.def.r, h: mus.def.h, surface: !!mus.def.surface };
  out.kids = mus.group.children.length;
  const drum = mus.group.children[1], notes = mus.group.children[3];
  const r0 = drum.rotation.x;
  const draw = t.composer.render; t.composer.render = () => {};
  for (let i = 0; i < 40; i++) t.frame(1 / 30);
  out.idleSpin = +(drum.rotation.x - r0).toFixed(3);
  out.noteHidden = ![...notes.children].some((n) => n.visible);
  const f = t.addFish('neon', { instant: true, x: 0.5, y: 1.4, z: 0.2, gr: 100, sat: 95, aff: 30, tr: 'lively' });   // 固定性格，舞步快慢不会随机飘
  out.gadget = t.gadget(mus);
  out.toast = document.getElementById('toast').textContent;
  out.until = +(mus.playUntil - t.state.time).toFixed(2);
  const r1 = drum.rotation.x;
  for (let i = 0; i < 12; i++) t.frame(1 / 30);
  t.composer.render = draw;
  out.spin = +(drum.rotation.x - r1).toFixed(2);
  out.noteShown = [...notes.children].some((n) => n.visible);
  out.dance = t.fishSys.startDecorUse(f, mus);
  out.sub = f.act && f.act.sub; out.dur = f.act ? +f.act.t.toFixed(2) : 0; out.fav = f.fav;
  let minD = 9, maxD = 0, exc = 0, keep = 0, kn = 0;
  const draw2 = t.composer.render; t.composer.render = () => {};
  for (let i = 0; i < 120; i++) { t.frame(1 / 30); const d = Math.hypot(f.x - mus.x, f.z - mus.z); minD = Math.min(minD, d); maxD = Math.max(maxD, d); exc = Math.max(exc, f.excited); if (i >= 90) { keep += d; kn++; } }
  t.composer.render = draw2;
  out.orbit = [+minD.toFixed(2), +maxD.toFixed(2)]; out.keep = +(keep / kn).toFixed(2); out.exc = +exc.toFixed(2);
  out.mood = (() => { let m = ''; for (let k = 0; k < 60 && !m; k++) { const s = t.mood(f); if (/八音盒|旋律/.test(s)) m = s; } return m; })();
  out.log = t.state.log.map((e) => e.s).join('|');
  return out;
});
check('1.8 the music box winds its drum when clicked, plays for ten seconds with notes floating up, and a fish dances around it to the tune',
  musicBox.def.price === 80 && musicBox.def.grp === 'toy' && near(musicBox.def.aff, 0.12) && musicBox.def.range === 2.6 && !musicBox.def.surface
  && musicBox.kids === 4 && musicBox.idleSpin > 0.1 && musicBox.idleSpin < 0.6 && musicBox.noteHidden
  && musicBox.gadget === true && /八音盒/.test(musicBox.toast) && /摇摆|叮叮咚咚/.test(musicBox.toast) && musicBox.until > 9.5 && musicBox.until <= 10.01
  && musicBox.spin > 2 && musicBox.noteShown && musicBox.dance === true && musicBox.sub === 'dance' && musicBox.dur >= 6 && musicBox.dur <= 9
  && musicBox.keep > 0.75 && musicBox.keep < 1.35 && musicBox.orbit[1] < 1.8 && musicBox.exc > 0.15 && /八音盒|旋律/.test(musicBox.mood)
  && /八音盒/.test(musicBox.log) && musicBox.fav === 'music',
  JSON.stringify(musicBox));

// ── 每条鱼的心头好：第一次陪哪件装饰玩就记住它；信息卡 / 日报 / 鱼语都能看到；喜好在存档里来回
const favTest = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  const out = {};
  const ball = t.addDecor('ball', { x: 1.2, z: 0 });
  const f = t.addFish('neon', { instant: true, x: 0.8, y: 0.8, z: 0.2, gr: 100, sat: 95, aff: 20 });
  out.none = f.fav;
  out.ok = t.fishSys.startDecorUse(f, ball);
  out.fav = f.fav;
  out.log = t.state.log.map((e) => e.s).join('|');
  out.bio = (t.diaryData().bios.find((b) => b.id === f.id) || {}).fav || '';
  let mood = ''; for (let k = 0; k < 80 && !mood; k++) { const s = t.mood(f); if (/最喜欢霓虹皮球|等会儿去找霓虹皮球/.test(s)) mood = s; }
  out.mood = mood;
  const draw = t.composer.render; t.composer.render = () => {};
  t.select(f); t.frame(0.25);
  out.row1 = (document.getElementById('iTrait') || {}).textContent || '';
  t.decorSys.remove(ball); t.refreshBuffs(); t.frame(0.25);
  out.row2 = (document.getElementById('iTrait') || {}).textContent || '';
  t.select(null);
  t.composer.render = draw;
  out.badFav = t.addFish('neon', { instant: true, fav: 'bogus' }).fav;
  out.goodFav = t.addFish('neon', { instant: true, fav: 'kelp' }).fav;
  out.snapFav = t.snapshot().fish.map((e) => e.fav).filter(Boolean).sort().join(',');
  // 旧存档和坏偏好：坏 fav 丢掉、旧存档照常读、组合列表只留认识的
  const base = t.snapshot();
  t.applySave({ ...base, fish: [{ id: 'ff1', sp: 'neon', name: '老鱼', x: 0, y: 2, z: 0, fav: 'duck' }, { id: 'ff2', sp: 'neon', name: '怪鱼', x: 1, y: 2, z: 0, fav: 'bogus' }], decor: [], combos: ['duckball', 'bogus', 'duckball'] });
  out.loaded = { combos: t.state.combos.slice(), favs: t.fish.map((x) => x.fav) };
  t.applySave({ ...base, fish: [{ id: 'ff3', sp: 'neon', name: '旧鱼', x: 0, y: 2, z: 0 }], decor: [], combos: undefined });
  out.legacy = { combos: t.state.combos.slice(), favs: t.fish.map((x) => x.fav) };
  t.newGame();
  return out;
});
check('1.8 a fish remembers the first decoration it plays with as its favourite: the info card, the diary and the mood bubbles show it, and it survives save, load and bad data',
  favTest.none === null && favTest.ok === true && favTest.fav === 'ball' && /最喜欢霓虹皮球/.test(favTest.log)
  && favTest.bio === '霓虹皮球' && !!favTest.mood
  && /心头好/.test(favTest.row1) && /霓虹皮球/.test(favTest.row1) && /就在缸里/.test(favTest.row1)
  && /心头好/.test(favTest.row2) && /缸里还没有/.test(favTest.row2)
  && favTest.badFav === null && favTest.goodFav === 'kelp' && favTest.snapFav === 'ball,kelp'
  && favTest.loaded.combos.join() === 'duckball' && favTest.loaded.favs.join() === 'duck,'
  && favTest.legacy.combos.length === 0 && favTest.legacy.favs.join() === '',
  JSON.stringify(favTest));

// ── 逗鱼光点笔：拿起 / 自动放下、光点在缸里跟着走、鱼追光点、追到加一次亲密、熄了鱼就散开
const lurePlay = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  const out = {};
  t.setLure(true);
  out.on = { lure: t.state.lure, btn: document.getElementById('btnLure').classList.contains('on'), toast: document.getElementById('toast').textContent };
  t.setMode('feed');
  out.autoOff = { lure: t.state.lure, btn: document.getElementById('btnLure').classList.contains('on') };
  t.setMode('view'); t.setLure(true);
  const sx = Math.round(innerWidth * 0.5), sy = Math.round(innerHeight * 0.5);
  t.lureStart(sx, sy);
  out.start = { active: t.lure.active, hold: t.lure.hold, x: +t.lure.tx.toFixed(2), y: +t.lure.ty.toFixed(2), z: +t.lure.tz.toFixed(2) };
  out.clamp = Math.abs(t.lure.tx) <= 4.5 && t.lure.ty >= 0.77 - 1e-4 && t.lure.ty <= 5.0 + 1e-4 && Math.abs(t.lure.tz) <= 2.5 + 1e-4;
  const f = t.addFish('neon', { instant: true, x: Math.max(-3.6, Math.min(3.6, t.lure.x + 1.2)), y: Math.max(0.9, Math.min(4.2, t.lure.y)), z: Math.max(-1.6, Math.min(1.6, t.lure.z)), gr: 100, sat: 95, aff: 20 });
  const eel = t.addFish('eel', { instant: true, x: 0, y: 0.5, z: 0, gr: 100, sat: 95, aff: 20 });
  out.noLure = { eel: t.fishSys.startLure(eel), ok: t.fishSys.startLure(f), type: f.act && f.act.type };
  if (f.act && f.act.type === 'lure') f.act.t = 15;          // 一次追光本来随机 4～8 秒；这里拉长，保证整个 5 秒窗口里都在追（不受随机时长影响）
  const a0 = f.affection;
  let near = 9, exc = 0, hot = 0;
  const draw = t.composer.render; t.composer.render = () => {};
  for (let i = 0; i < 150; i++) {
    t.frame(1 / 30);
    near = Math.min(near, Math.hypot(f.x - t.lure.x, f.y - t.lure.y, f.z - t.lure.z));
    exc = Math.max(exc, f.excited);
    if (f.act && f.act.type === 'lure') hot++;
  }
  t.composer.render = draw;
  out.near = +near.toFixed(2); out.exc = +exc.toFixed(2); out.hot = hot;
  out.da = +(f.affection - a0).toFixed(2);
  out.log = t.state.log.map((e) => e.s).join('|');
  t.setLure(false);
  out.off = { active: t.lure.active, hold: t.lure.hold };
  const draw2 = t.composer.render; t.composer.render = () => {};
  t.frame(1 / 30);
  t.composer.render = draw2;
  out.scatter = !(f.act && f.act.type === 'lure');
  // 松手后光点多亮一会儿（LINGER），自己会熄
  t.setLure(true); t.lureStart(sx, sy); t.lureRelease();
  out.rel = { hold: t.lure.hold, active: t.lure.active };
  const draw3 = t.composer.render; t.composer.render = () => {};
  for (let i = 0; i < 30; i++) t.frame(1 / 30);
  out.stays = t.lure.active;
  for (let i = 0; i < 45; i++) t.frame(1 / 30);
  t.composer.render = draw3;
  out.gone = { active: t.lure.active, hold: t.lure.hold };
  t.setLure(false);
  return out;
});
check('1.8 the lure pen lights a glowing point that fish chase in circles, pays one affection bump on the first catch, and fades a moment after the pen is put down',
  lurePlay.on.lure === true && lurePlay.on.btn && /光点笔/.test(lurePlay.on.toast)
  && lurePlay.autoOff.lure === false && !lurePlay.autoOff.btn
  && lurePlay.start.active && lurePlay.start.hold && lurePlay.clamp
  && lurePlay.noLure.eel === false && lurePlay.noLure.ok === true && lurePlay.noLure.type === 'lure'
  && lurePlay.near < 0.6 && lurePlay.exc > 0.3 && lurePlay.hot > 140 && lurePlay.da > 0.2 && lurePlay.da < 0.9
  && /追着光点/.test(lurePlay.log)
  && lurePlay.off.active === false && !lurePlay.off.hold && lurePlay.scatter
  && lurePlay.rel.hold === false && lurePlay.rel.active === true && lurePlay.stays === true && lurePlay.gone.active === false && !lurePlay.gone.hold,
  JSON.stringify(lurePlay));

// ── 真实按键 L 和鼠标拖动：拿着光点笔时拖动是逗鱼，不转镜头、不选中；再按 L 放下
await page.evaluate(() => { const t = window.__tank; t.newGame(); t.setMode('view'); t.select(null); t.setLure(false); });
await sleep(200);
const lureKey0 = await page.evaluate(() => { const t = window.__tank; return { lure: t.state.lure, az: t.cam.tAz, el: t.cam.tEl }; });
await page.keyboard.press('KeyL');
await sleep(200);
const lureKey1 = await page.evaluate(() => ({ lure: window.__tank.state.lure, btn: document.getElementById('btnLure').classList.contains('on'), toast: document.getElementById('toast').textContent }));
await page.mouse.move(480, 330);
await page.mouse.down();
await page.mouse.move(540, 360, { steps: 6 });
await page.mouse.move(590, 390, { steps: 4 });
const lureMid = await page.evaluate(() => { const t = window.__tank; return { active: t.lure.active, hold: t.lure.hold, drag: t.lureDrag(), tx: +t.lure.tx.toFixed(2), ty: +t.lure.ty.toFixed(2), tz: +t.lure.tz.toFixed(2) }; });
await page.mouse.up();
await sleep(300);
const lureEnd = await page.evaluate(() => { const t = window.__tank; return { active: t.lure.active, hold: t.lure.hold, drag: t.lureDrag(), az: t.cam.tAz, el: t.cam.tEl, sel: t.state.sel ? t.state.sel.kind : null, mode: t.state.mode }; });
await page.keyboard.press('KeyL');
await sleep(200);
const lureOff = await page.evaluate(() => ({ lure: window.__tank.state.lure, btn: document.getElementById('btnLure').classList.contains('on'), active: window.__tank.lure.active }));
check('1.8 L picks up the lure pen: dragging in 观赏 moves the glowing point instead of turning the camera or selecting anything, and L again puts it away',
  lureKey0.lure === false && lureKey1.lure === true && lureKey1.btn && /光点笔/.test(lureKey1.toast)
  && lureMid.active && lureMid.hold && lureMid.drag && Math.abs(lureMid.tx) <= 4.5 && Math.abs(lureMid.tz) <= 2.5 + 1e-4
  && lureEnd.active && !lureEnd.hold && !lureEnd.drag && lureEnd.sel === null && lureEnd.mode === 'view'
  && Math.abs(lureEnd.az - lureKey0.az) < 1e-6 && Math.abs(lureEnd.el - lureKey0.el) < 1e-6
  && lureOff.lure === false && !lureOff.btn && lureOff.active === false,
  JSON.stringify({ lureKey0, lureKey1, lureMid, lureEnd, lureOff }));

// ── 装饰组合：摆近了才生效、提示 + 日记、按计时冒小彩蛋、拉开就停但图鉴里留着
const comboLive = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  const out = {};
  const duck = t.addDecor('duck', { x: 0, z: 0 });
  const ball = t.addDecor('ball', { x: 3.0, z: 0 });          // 3.0 > 2.6：还够不着
  duck.tx = duck.x + 1e-3; duck.tz = duck.z; duck.driftAt = 1e9;   // 这一场测试里让鸭子别乱漂（tx 非 0 才不会被重新挑落点）
  t.refreshCombos();
  out.none = { active: t.comboActive().length, got: t.state.combos.length };
  t.decorSys.moveTo(ball, 1.4, 0.2);
  const draw = t.composer.render; t.composer.render = () => {};
  t.frame(0.5); t.frame(0.5); t.frame(0.2);                   // 慢速 tick 走过 1 秒：发现组合
  out.on = { active: t.comboActive(), got: t.state.combos.slice(), toast: document.getElementById('toast').textContent, log: (t.state.log[t.state.log.length - 1] || {}).s || '' };
  out.st0 = t.comboState().find((x) => x.id === 'duckball') || null;
  for (let i = 0; i < 1000; i++) {                            // 2.1：组合彩蛋间隔 12～26 秒，多等一会儿；一触发就停
    t.frame(1 / 30);
    const st = t.comboState().find((x) => x.id === 'duckball');
    if (st && st.at > -999) break;
  }
  t.composer.render = draw;
  out.st1 = t.comboState().find((x) => x.id === 'duckball') || null;
  t.decorSys.moveTo(ball, 4.0, 0);
  t.refreshCombos();
  out.off = { active: t.comboActive().length, state: t.comboState().length, gotStay: t.state.combos.includes('duckball') };
  return out;
});
check('1.8 a pair of decorations placed close enough is discovered with a toast and a diary note, fires its little effect on a timer, and stops when pulled apart while staying in the codex',
  comboLive.none.active === 0 && comboLive.none.got === 0
  && comboLive.on.active.join() === 'duckball' && comboLive.on.got.join() === 'duckball'
  && /发现装饰组合：鸭鸭顶球/.test(comboLive.on.toast) && /发现了装饰组合「鸭鸭顶球」/.test(comboLive.on.log)
  && !!comboLive.st0 && comboLive.st0.next > 0
  && !!comboLive.st1 && comboLive.st1.at > 0 && comboLive.st1.at >= comboLive.st0.next - 0.02 && comboLive.st1.next > comboLive.st1.at
  && comboLive.off.active === 0 && comboLive.off.state === 0 && comboLive.off.gotStay,
  JSON.stringify(comboLive));

// ── 八个组合全部摆成：一个个被记进图鉴，集齐发 200 金币且只发一次
const comboAll = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  const cols = [[-3.4, 1.8], [-1.0, 1.8], [1.4, 1.8], [3.6, 1.8], [-3.4, -1.8], [-1.0, -1.8], [1.4, -1.8], [3.6, -1.8]];
  const before = t.state.coins;
  for (let i = 0; i < t.combos.length; i++) {
    const cb = t.combos[i], cx = cols[i][0], cz = cols[i][1];
    t.addDecor(cb.a, { x: cx, z: cz });
    t.addDecor(cb.b, { x: cx + 0.7, z: cz });
  }
  t.refreshCombos();
  const out = {
    active: t.comboActive().sort(), got: t.state.combos.slice().sort(), set: !!t.state.codexSets.combo,
    earned: t.state.coins - before, logs: t.state.log.map((e) => e.s).join('|'), state: t.comboState().map((x) => x.id).sort(),
    sets: t.codexData().sets.filter((s) => s.kind === 'combo').map((s) => ({ id: s.id, name: s.name, reward: s.reward, got: s.got, total: s.total, done: s.done })),
  };
  const c2 = t.state.coins; t.refreshCombos(); out.again = t.state.coins - c2;
  return out;
});
check('1.8 all eight pairs can be placed at once: each is recorded, the combo set pays 200 coins once, and every combo gets a timer',
  comboAll.active.length === 8 && comboAll.got.length === 8 && comboAll.set && comboAll.earned === 200 && comboAll.again === 0
  && /装饰组合集齐/.test(comboAll.logs) && comboAll.state.length === 8
  && comboAll.sets.length === 1 && comboAll.sets[0].name === '装饰组合集齐' && comboAll.sets[0].reward === 200 && comboAll.sets[0].total === 8 && comboAll.sets[0].got === 8 && comboAll.sets[0].done,
  JSON.stringify(comboAll));

// ── 图鉴里的装饰组合一栏：八张卡、稀有度写「组合」、集齐徽章已领；点开大图写着怎么摆
await page.click('#btnCodex');
await sleep(350);
const cxCombo = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('#codex .cx-card[data-kind="combo"]')];
  return {
    n: cards.length, got: cards.filter((c) => c.classList.contains('got')).length,
    rar: [...new Set(cards.map((c) => c.querySelector('.rar').textContent))], thumbs: cards.filter((c) => c.querySelector('.thumb.deco')).length,
    name: cards[0] ? cards[0].querySelector('b').textContent : '',
    secs: [...document.querySelectorAll('#codex .sec > span')].map((s) => s.textContent),
    sets: [...document.querySelectorAll('#codex .cxset')].map((s) => ({ name: s.querySelector('b').textContent, done: s.classList.contains('done'), coin: s.querySelector('.coin').textContent })),
  };
});
check('1.8 the codex has a group for the decoration combos: eight cards tagged 组合, and the combo set is marked as claimed',
  cxCombo.n === 8 && cxCombo.got === 8 && cxCombo.rar.length === 1 && cxCombo.rar[0] === '组合' && cxCombo.thumbs === 8
  && cxCombo.name && cxCombo.name !== '？？？' && cxCombo.secs.join() === '鱼种,装饰,变异,装饰组合'
  && cxCombo.sets.some((s) => s.name === '装饰组合集齐' && s.done && s.coin === '已领'),
  JSON.stringify(cxCombo));
await page.click('#codex .cx-card[data-kind="combo"]');
await sleep(250);
const bigCombo = await page.evaluate(() => {
  const el = document.getElementById('cxBig');
  return { open: el.classList.contains('show'), name: document.getElementById('cxBigName').textContent, meta: (el.querySelector('.cxbmeta') || {}).textContent || '', how: (el.querySelector('.cxbhow') || {}).textContent || '', art: (el.querySelector('.bigart.deco') || {}).textContent || '' };
});
check('1.8 clicking a combo card opens the big plate that says which two decorations to place and how close',
  bigCombo.open && bigCombo.name !== '？？？' && /组合/.test(bigCombo.meta) && /装饰组合/.test(bigCombo.meta) && /把.+和.+摆在 /.test(bigCombo.how) && bigCombo.art.length > 0,
  JSON.stringify(bigCombo));
await page.keyboard.press('Escape');
await sleep(120);
await page.keyboard.press('Escape');
await sleep(150);
const cxClosed = await page.evaluate(() => ({ big: document.getElementById('cxBig').classList.contains('show'), codex: document.getElementById('codex').classList.contains('show') }));
check('1.8 Esc closes the combo plate and then the codex', !cxClosed.big && !cxClosed.codex, JSON.stringify(cxClosed));

// ════════════════════════════════════════════════════════════════════════════
// 2.0: 缸里寻宝、水族乐队、留影相框与贴纸、漂流瓶、鱼缸访客、夜晚模式、家谱与节目单
// （2.0 原有的鱼的饰品与送朋友一条鱼已取消，见下面的移除检查）
// ════════════════════════════════════════════════════════════════════════════

// ── 帮助、规则与 2.0 的数值
const info20 = await page.evaluate(() => {
  const t = window.__tank, h = document.getElementById('help').textContent || '';
  return {
    help: {
      acc: /小礼帽|蝴蝶结|小皇冠|点一下就戴上|摘下来/.test(h), hunt: /寻宝/.test(h), band: /水族乐队/.test(h), photo: /相框/.test(h) && /贴纸/.test(h),
      bottle: /漂流瓶/.test(h), visitor: /访客/.test(h), gift: /CTFISH1|礼物码|收下礼物|编成/.test(h), night: /夜晚/.test(h) && /流星/.test(h), family: /家谱/.test(h) && /节目单/.test(h),
    },
    hunt: { reward: t.huntCfg.REWARD, aff: t.huntCfg.AFF },
    band: { rows: t.bandCfg.ROWS.map((r) => r.id), steps: t.bandCfg.STEPS, loops: t.bandCfg.LOOPS, beat: t.bandCfg.BEAT, def: t.bandCfg.DEFAULT.map((r) => r.length) },
    bottle: { every: t.bottleCfg.EVERY.slice(), life: t.bottleCfg.LIFE, coin: t.bottleCfg.COIN.slice(), egg: t.bottleCfg.EGG_CHANCE, mut: t.bottleCfg.MUT_CHANCE },
    vis: { n: t.visitorsCfg.length, lines: t.visitorsCfg.map((v) => v.lines.length), stay: t.visCfg.STAY, gift: t.visCfg.GIFT.slice() },
    photo: { frames: t.photoCfg.FRAMES.map((f) => f.id), stickers: t.photoCfg.STICKERS.map((s) => s.id), max: t.photoCfg.MAX, cap: t.photoCfg.CAPTION },
  };
});
check('2.0 the help and the rules cover the seven remaining toys: treasure hunt, aquarium band, photo frames, drifting bottles, visitors, night mode and the family/stage list (accessories and gift fish are gone)',
  !info20.help.acc && !info20.help.gift && info20.help.hunt && info20.help.band && info20.help.photo && info20.help.bottle && info20.help.visitor && info20.help.night && info20.help.family
  && info20.hunt.reward === 8 && info20.hunt.aff > 0
  && info20.band.rows.length === 4 && info20.band.steps === 8 && info20.band.loops === 2 && info20.band.beat > 0 && info20.band.def.length === 4 && info20.band.def.every((n) => n === 8)
  && info20.bottle.every[1] > info20.bottle.every[0] && info20.bottle.life > 0 && info20.bottle.coin[1] > info20.bottle.coin[0] && info20.bottle.egg > 0 && info20.bottle.mut > 0
  && info20.vis.n === 4 && info20.vis.lines.every((n) => n >= 2) && info20.vis.stay > 0 && info20.vis.gift[1] > info20.vis.gift[0]
  && info20.photo.frames.length === 5 && info20.photo.frames[0] === 'none' && info20.photo.stickers.length === 6 && info20.photo.max === 12 && info20.photo.cap === 24,
  JSON.stringify(info20));

// ── 2.0 的鱼的饰品与送朋友一条鱼已取消：信息卡、设置和运行时都不再有入口；寻宝也不再带饰品
const goneTest = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear(); t.setMode('view');
  const f = t.addFish('neon', { name: '普通鱼', instant: true, x: 0, y: 2.4, z: 0, gr: 100, sat: 90, aff: 30 });
  t.select(f); t.frame(0.25);
  const out = {};
  out.sys = { accCfg: 'accCfg' in t, setAcc: 'setAcc' in t, giftCode: 'giftCode' in t, giftShare: 'giftShare' in t, giftTake: 'giftTake' in t, giftDecode: 'giftDecode' in t };
  out.card = {
    accNodes: document.querySelectorAll('#iAcc, .accrow, .accbtn, .acclbl').length,
    accBtn: document.querySelectorAll('#info [data-act^="acc:"]').length,
    giftBtn: document.querySelectorAll('#info [data-act="gift"]').length,
    text: (document.getElementById('info') || {}).textContent || '',
  };
  out.noAcc = !('acc' in f) && !('accSp' in f);
  out.snap = t.snapshot().fish.find((x) => x.id === f.id);
  out.snapKeys = Object.keys(out.snap).sort();
  t.ui.showSettings(true);
  out.setting = { giftIn: document.querySelectorAll('#settings [data-act="giftIn"]').length, about: (document.getElementById('setAbout') || {}).textContent || '' };
  t.ui.showSettings(false);
  t.huntStart();
  out.hunt = t.hunt();
  out.huntText = t.huntInfo().text;
  t.huntStop(true);
  t.select(null);
  return out;
});
check('2.0 the accessory row and the gift buttons are gone from the fish card and the settings, and the tank no longer exposes accessories or gift codes',
  !goneTest.sys.accCfg && !goneTest.sys.setAcc && !goneTest.sys.giftCode && !goneTest.sys.giftShare && !goneTest.sys.giftTake && !goneTest.sys.giftDecode
  && goneTest.card.accNodes === 0 && goneTest.card.accBtn === 0 && goneTest.card.giftBtn === 0 && !/饰品|送朋友/.test(goneTest.card.text)
  && goneTest.noAcc && !('ac' in goneTest.snap) && !goneTest.snapKeys.includes('ac')
  && goneTest.setting.giftIn === 0 && /v2\.5/.test(goneTest.setting.about) && !/饰品|送朋友|送礼物|收下礼物|新增|调整/.test(goneTest.setting.about)
  && goneTest.hunt && goneTest.hunt.sp === 'neon' && goneTest.hunt.mut === null && Object.keys(goneTest.hunt).sort().join() === 'mut,sp'
  && /^找出霓虹.+鱼$/.test(goneTest.huntText) && !/饰品/.test(goneTest.huntText),
  JSON.stringify(goneTest));

// 旧存档里残留的饰品字段 ac 读档时被忽略，鱼照常游、父母 id 照常读，也不会重新长出饰品
const oldAccTest = await page.evaluate(() => {
  const t = window.__tank;
  const base = t.snapshot();
  t.applySave({ ...base, fish: [
    { id: 'a1', sp: 'neon', name: '旧饰品鱼', x: 0, y: 2, z: 0, ac: 'crown', pi: ['p1', 'p2'] },
    { id: 'a2', sp: 'gold', name: '坏饰品', x: 1, y: 2, z: 0, ac: 'bogus', pi: ['only-one'] },
  ], decor: [] });
  const draw = t.composer.render; t.composer.render = () => {};
  for (let i = 0; i < 5; i++) t.frame(1 / 30);
  t.composer.render = draw;
  return {
    n: t.fish.length,
    keys: t.fish.map((x) => 'acc' in x || 'accSp' in x),
    pi0: t.fish[0].parentIds, pi1: t.fish[1].parentIds, id0: t.fish[0].id,
    snapAc: t.snapshot().fish.map((x) => 'ac' in x),
    cols: t.fish.map((x) => x.cols.length),
  };
});
check('2.0 an old save that still carries an accessory field loads cleanly, keeps the parents list, and brings no accessory back',
  oldAccTest.n === 2 && oldAccTest.keys.every((v) => !v) && oldAccTest.pi0.join() === 'p1,p2' && oldAccTest.pi1 === null && oldAccTest.id0 === 'a1'
  && oldAccTest.snapAc.every((v) => !v) && oldAccTest.cols.every((n) => n >= 3),
  JSON.stringify(oldAccTest));

// ── 鱼缸寻宝：点错不扣、点对得 8 金币和一点亲密、记一次寻宝；随时能停；空缸不让开始
const huntTest = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  t.setMode('view');
  const out = {};
  const f = t.addFish('neon', { name: '宝藏鱼', instant: true, x: 0, y: 2.2, z: 0, gr: 60, sat: 90, aff: 10 });
  out.none = { hunt: t.hunt(), info: t.huntInfo(), tip: document.getElementById('huntTip').classList.contains('show') };
  out.start = t.huntStart();
  const g2 = t.addFish('gold', { name: '路人鱼', instant: true, x: 0.8, y: 2.2, z: 0, gr: 60, sat: 90, aff: 10 });
  out.hunt = t.hunt();
  out.info = t.huntInfo();
  out.tip = { show: document.getElementById('huntTip').classList.contains('show'), text: document.getElementById('huntTip').textContent, body: document.body.classList.contains('hunting'), drop: !!document.querySelector('#huntTip [data-act="huntDrop"]') };
  const c0 = t.state.coins, a0 = f.affection, h0 = t.state.hunts;
  out.wrongRet = t.huntClick(g2);
  out.wrong = { coins: t.state.coins - c0, aff: +(f.affection - a0).toFixed(2), hunts: t.state.hunts - h0, still: !!t.hunt(), tip: document.getElementById('huntTip').classList.contains('show'), toast: document.getElementById('toast').textContent };
  out.rightRet = t.huntClick(f);
  out.right = { coins: t.state.coins - c0, aff: +(f.affection - a0).toFixed(2), hunts: t.state.hunts - h0, hunt: t.hunt(), info: t.huntInfo(), toast: document.getElementById('toast').textContent, log: t.state.log.map((e) => e.s).join('|'), tip: document.getElementById('huntTip').classList.contains('show'), body: document.body.classList.contains('hunting') };
  out.after = { snapHunts: t.snapshot().hunts };
  out.noHunt = t.huntClick(f);
  t.huntStart();
  out.stop = { ret: t.huntStop(), hunt: t.hunt(), tip: document.getElementById('huntTip').classList.contains('show'), body: document.body.classList.contains('hunting'), again: t.huntStop() };
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  out.empty = { ret: t.huntStart(), toast: document.getElementById('toast').textContent };
  return out;
});
check('2.0 the treasure hunt names a fish in the tank: a wrong tap costs nothing, the right tap pays 8 coins and a little affection, a hunt is counted, and it can be stopped or refused on an empty tank',
  huntTest.none.hunt === null && huntTest.none.info === null && !huntTest.none.tip
  && huntTest.start === true && huntTest.hunt && huntTest.hunt.sp === 'neon' && huntTest.hunt.mut === null && !('acc' in huntTest.hunt)
  && /^找出霓虹.+鱼$/.test(huntTest.info.text) && huntTest.info.hunts === 0
  && huntTest.tip.show && /寻宝/.test(huntTest.tip.text) && huntTest.tip.text.includes(huntTest.info.text) && huntTest.tip.body && huntTest.tip.drop
  && huntTest.wrongRet === false && huntTest.wrong.coins === 0 && huntTest.wrong.aff === 0 && huntTest.wrong.hunts === 0 && huntTest.wrong.still && huntTest.wrong.tip && /不是这一条/.test(huntTest.wrong.toast)
  && huntTest.rightRet === true && huntTest.right.coins === 8 && huntTest.right.aff > 0.5 && huntTest.right.hunts === 1 && huntTest.right.hunt === null && huntTest.right.info === null
  && /找到啦/.test(huntTest.right.toast) && /寻宝找到了 宝藏鱼/.test(huntTest.right.log) && !huntTest.right.tip && !huntTest.right.body
  && huntTest.after.snapHunts === 1 && huntTest.noHunt === false
  && huntTest.stop.ret === true && huntTest.stop.hunt === null && !huntTest.stop.tip && !huntTest.stop.body && huntTest.stop.again === false
  && huntTest.empty.ret === false && /还没有鱼/.test(huntTest.empty.toast),
  JSON.stringify(huntTest));

// 真实的点击：今日目标面板 → 开始寻宝 → 顶部横幅 → 不找了
await page.evaluate(() => {
  const t = window.__tank;
  t.newGame(); for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear(); t.setMode('view');
  t.addFish('neon', { name: '寻宝鱼', instant: true, x: 0, y: 2.2, z: 0, gr: 60, sat: 90, aff: 10 });
});
await sleep(200);
await page.click('#btnGoals');
await sleep(300);
const huntUi0 = await page.evaluate(() => ({ open: document.getElementById('goals').classList.contains('show'), btn: (document.getElementById('goalsHunt') || {}).textContent || '', card: (document.querySelector('#goals .hunt') || {}).textContent || '' }));
await page.click('#goalsHunt');
await sleep(300);
const huntUi1 = await page.evaluate(() => ({ hunt: window.__tank.hunt(), tip: document.getElementById('huntTip').classList.contains('show'), tipText: document.getElementById('huntTip').textContent || '', hunting: document.body.classList.contains('hunting'), btn: (document.getElementById('goalsHunt') || {}).textContent || '' }));
await page.click('#huntTip [data-act="huntDrop"]');
await sleep(250);
const huntUi2 = await page.evaluate(() => ({ hunt: window.__tank.hunt(), tip: document.getElementById('huntTip').classList.contains('show'), hunting: document.body.classList.contains('hunting'), btn: (document.getElementById('goalsHunt') || {}).textContent || '', toast: document.getElementById('toast').textContent }));
await page.click('#goals .x');
await sleep(150);
check('2.0 the treasure hunt starts from the 今日目标 panel and stops from the banner at the top',
  huntUi0.open && huntUi0.btn === '开始寻宝' && /鱼缸寻宝/.test(huntUi0.card) && /8 金币/.test(huntUi0.card)
  && !!huntUi1.hunt && huntUi1.hunt.sp === 'neon' && huntUi1.tip && /寻宝/.test(huntUi1.tipText) && /找出/.test(huntUi1.tipText) && huntUi1.hunting && huntUi1.btn === '不找了'
  && huntUi2.hunt === null && !huntUi2.tip && !huntUi2.hunting && huntUi2.btn === '开始寻宝' && /不找了/.test(huntUi2.toast),
  JSON.stringify({ huntUi0, huntUi1, huntUi2 }));

// ── 水族乐队：八音盒信息卡上的入口、4 行 × 8 拍、点格子开关、默认 / 清空 / 随机 / 合奏、Esc 关闭、存档来回
const bandTest = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  const out = {};
  const mus = t.addDecor('music', { x: 0, z: 0 });
  t.select(mus);
  const ib = document.getElementById('iBand');
  out.entry = { exists: !!ib, text: ib ? ib.textContent : '', act: ib ? ib.dataset.act : '' };
  t.select(null);
  out.data0 = { rows: t.bandData().rows.map((r) => r.name), steps: t.bandData().steps, grid: t.bandData().grid };
  t.openBand();
  out.open = { panel: document.getElementById('band').classList.contains('show'), api: t.bandOpen(), cells: document.querySelectorAll('#band .bcell').length, rows: document.querySelectorAll('#band .brow').length, on: document.querySelectorAll('#band .bcell.on').length, title: (document.querySelector('#band .hd b') || {}).textContent || '', btns: [...document.querySelectorAll('#band [data-bact]')].map((b) => b.dataset.bact).sort() };
  return out;
});
check('2.0 the music box info card opens the aquarium band: four rows by eight beats, default rhythm on, with play / random / default / clear buttons',
  bandTest.entry.exists && bandTest.entry.act === 'band' && /水族乐队/.test(bandTest.entry.text)
  && bandTest.data0.rows.join() === '八音盒,贝壳铃,气泡鼓,晶体钟琴' && bandTest.data0.steps === 8 && bandTest.data0.grid.length === 4 && bandTest.data0.grid.every((r) => r.length === 8)
  && bandTest.open.panel && bandTest.open.api && bandTest.open.cells === 32 && bandTest.open.rows === 4 && bandTest.open.on === 17 && bandTest.open.title === '水族乐队'
  && bandTest.open.btns.join() === 'clear,play,preset,random',
  JSON.stringify(bandTest));
await page.click('#band .bcell[data-br="0"][data-bc="0"]');
await sleep(200);
const bandUi1 = await page.evaluate(() => ({ g00: window.__tank.bandData().grid[0][0], on: document.querySelector('#band .bcell[data-br="0"][data-bc="0"]').classList.contains('on'), onN: document.querySelectorAll('#band .bcell.on').length, snap: JSON.stringify(window.__tank.snapshot().band[0]) }));
await page.click('#band [data-bact="clear"]');
await sleep(200);
const bandUi2 = await page.evaluate(() => ({ any: window.__tank.bandData().grid.some((r) => r.some((v) => v)), onN: document.querySelectorAll('#band .bcell.on').length }));
await page.click('#band [data-bact="preset"]');
await sleep(200);
const bandUi3 = await page.evaluate(() => ({ grid: window.__tank.bandData().grid, onN: document.querySelectorAll('#band .bcell.on').length }));
await page.click('#bandPlay');
await sleep(250);
const bandUi4 = await page.evaluate(() => ({ toast: document.getElementById('toast').textContent, log: window.__tank.state.log.map((e) => e.s).join('|') }));
await page.keyboard.press('Escape');
await sleep(200);
const bandUi5 = await page.evaluate(() => ({ open: document.getElementById('band').classList.contains('show'), api: window.__tank.bandOpen() }));
check('2.0 clicking a beat toggles it, 清空 empties the grid, 默认 restores the rhythm, 合奏 plays with a toast and a diary note, and Esc closes the panel',
  bandUi1.g00 === 0 && !bandUi1.on && bandUi1.onN === 16 && bandUi1.snap.startsWith('[0,')
  && bandUi2.any === false && bandUi2.onN === 0
  && JSON.stringify(bandUi3.grid) === JSON.stringify(await page.evaluate(() => window.__tank.bandCfg.DEFAULT)) && bandUi3.onN === 17
  && /水族乐队开始合奏/.test(bandUi4.toast) && /水族乐队合奏了一段/.test(bandUi4.log)
  && !bandUi5.open && !bandUi5.api,
  JSON.stringify({ bandUi1, bandUi2, bandUi3: bandUi3.onN, bandUi4, bandUi5 }));

const bandSave = await page.evaluate(() => {
  const t = window.__tank;
  const out = {};
  t.openBand();
  t.bandAct({ type: 'toggle', r: 1, c: 1 });
  out.toggle = { v: t.bandData().grid[1][1], row: t.bandData().grid[1].join(''), domOn: document.querySelectorAll('#band .bcell.on').length };
  t.bandAct({ type: 'random' });
  const rg = t.bandData().grid;
  out.rand = { rows: rg.length, steps: rg.every((r) => r.length === 8), each: rg.every((r) => r.some((v) => v)), bits: rg.every((r) => r.every((v) => v === 0 || v === 1)), domOn: document.querySelectorAll('#band .bcell.on').length };
  out.snap = t.snapshot().band.length;
  const base = t.snapshot();
  t.applySave({ ...base, band: [[1, 0, 0, 0, 0, 0, 0, 1], [0, 1, 0, 0, 0, 0, 1, 0], [0, 0, 1, 0, 0, 1, 0, 0], [0, 0, 0, 1, 1, 0, 0, 0]] });
  out.loaded = t.bandData().grid.map((r) => r.join(''));
  t.applySave({ ...base, band: [[1, 2], [3]] });
  const rawBand = t.state.band;
  out.bad = rawBand === null && t.bandData().grid.length === 4 && t.bandData().grid.every((r) => r.length === 8) && t.bandData().grid[0].every((v) => v === 1);
  t.applySave({ ...base, band: undefined });
  out.legacy = t.state.band === null && t.bandData().grid[0].every((v) => v === 1);
  t.ui.closePanels();
  return out;
});
check('2.0 the band grid saves and loads with the tank, a random beat keeps one note per row, and bad or missing data falls back to the default rhythm',
  bandSave.toggle.v === 1 && bandSave.toggle.row === '11101010' && bandSave.toggle.domOn === 18
  && bandSave.rand.rows === 4 && bandSave.rand.steps && bandSave.rand.each && bandSave.rand.bits && bandSave.rand.domOn >= 4 && bandSave.rand.domOn <= 32
  && bandSave.snap === 4 && bandSave.loaded.join() === '10000001,01000010,00100100,00011000'
  && bandSave.bad && bandSave.legacy,
  JSON.stringify(bandSave));

// ── 留影相框 / 贴纸 / 标题：只在照片上生效、预览与合成同步、合成的 PNG 和弹出的照片一致、贴纸与字数上限
const photoTest = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  t.addFish('neon', { name: '模特鱼', instant: true, x: 0, y: 2.4, z: 0, gr: 100, sat: 90, aff: 30 });
  const out = {};
  out.frames = document.querySelectorAll('#pfFrames [data-pf]').length;
  out.stickers = document.querySelectorAll('#pfStickers [data-ps]').length;
  out.outside = { stamp: t.photoStampSticker(400, 300), pick: t.photoToolState().pick, n: t.photoFx.stickers.length, compose: t.composePhoto() };
  t.setPhoto(true);
  out.enter = { photo: t.state.photo, tools: t.photoToolState(), bar: getComputedStyle(document.getElementById('photoBar')).display !== 'none', body: document.body.classList.contains('photo') };
  t.photoFrame('polaroid');
  t.photoSticker('heart');
  out.pick = t.photoToolState();
  out.stamp1 = t.photoStampSticker(240, 170);
  t.photoCaption('你好，赛博鱼缸');
  out.caption = t.photoToolState();
  out.ui1 = {
    frame: document.getElementById('photoFx').className, sticks: document.querySelectorAll('#pfStickLayer .pfstick').length,
    cap: document.getElementById('pfCapText').textContent, capShow: document.getElementById('pfCapText').style.display,
    count: document.getElementById('pfCount').textContent, capIn: document.getElementById('pfCapIn').value,
    fOn: (document.querySelector('#pfFrames .on') || { dataset: {} }).dataset.pf || '', sOn: (document.querySelector('#pfStickers .on') || { dataset: {} }).dataset.ps || '',
  };
  const url = t.photoSnap();
  out.composed = { png: url.startsWith('data:image/png;base64,'), len: url.length, last: url === t.lastShot(), img: document.getElementById('shotImg').src === url, shot: document.getElementById('shot').classList.contains('show'), lastPng: t.lastShot().startsWith('data:image/png'), compDiff: t.composePhoto() === url };
  out.stickerAt = t.photoOverlayData().stickers[0];
  for (let i = 0; i < 16; i++) t.photoStampSticker(60 + i * 20, 240);
  out.maxN = t.photoFx.stickers.length;
  out.maxToast = document.getElementById('toast').textContent;
  t.photoCaption('一二三四五六七八九十一二三四五六七八九十一二三四五六七八');
  out.capMax = t.photoFx.caption.length;
  t.photoClear();
  out.cleared = { st: t.photoToolState(), sticks: document.querySelectorAll('#pfStickLayer .pfstick').length, cap: document.getElementById('pfCapText').textContent, count: document.getElementById('pfCount').textContent, frameCls: document.getElementById('photoFx').className, capIn: document.getElementById('pfCapIn').value };
  // 没有相框 / 贴纸 / 标题时不合成（直接拍原画布）
  t.setPhoto(false); t.setPhoto(true);
  out.reenter = { photo: t.state.photo, tools: t.photoToolState(), img: document.getElementById('shot').classList.contains('show'), compose: t.composePhoto() };
  t.setPhoto(false);
  return out;
});
check('2.0 photo mode adds frames, stickers and a caption that show in the live preview and are drawn into the saved picture: the snap equals the last shot, caps at 12 stickers and 24 characters, clears on re-entry and does not touch the tank when left alone',
  photoTest.frames === 5 && photoTest.stickers === 6
  && photoTest.outside.stamp === false && photoTest.outside.pick === '' && photoTest.outside.n === 0 && photoTest.outside.compose === ''
  && photoTest.enter.photo && photoTest.enter.bar && photoTest.enter.body && photoTest.enter.tools.frame === 'none' && photoTest.enter.tools.caption === '' && photoTest.enter.tools.count === 0 && photoTest.enter.tools.pick === ''
  && photoTest.pick.frame === 'polaroid' && photoTest.pick.pick === 'heart' && photoTest.pick.count === 0 && photoTest.stamp1 === true
  && photoTest.caption.caption === '你好，赛博鱼缸' && photoTest.caption.count === 1
  && /f-polaroid/.test(photoTest.ui1.frame) && photoTest.ui1.sticks === 1 && photoTest.ui1.cap === '你好，赛博鱼缸' && photoTest.ui1.capShow === 'block' && photoTest.ui1.count === '1/12' && photoTest.ui1.capIn === '你好，赛博鱼缸' && photoTest.ui1.fOn === 'polaroid' && photoTest.ui1.sOn === 'heart'
  && photoTest.composed.png && photoTest.composed.len > 20000 && photoTest.composed.last && photoTest.composed.img && photoTest.composed.shot && photoTest.composed.lastPng && photoTest.composed.compDiff
  && Math.abs(photoTest.stickerAt.x - 0.25) < 1e-6 && Math.abs(photoTest.stickerAt.y - 0.25) < 1e-6
  && photoTest.maxN === 12 && /最多贴 12 张/.test(photoTest.maxToast) && photoTest.capMax === 24
  && photoTest.cleared.st.frame === 'polaroid' && photoTest.cleared.st.caption === '' && photoTest.cleared.st.count === 0 && photoTest.cleared.st.pick === '' && photoTest.cleared.sticks === 0 && photoTest.cleared.cap === '' && photoTest.cleared.count === '' && photoTest.cleared.capIn === ''
  && photoTest.reenter.photo && photoTest.reenter.tools.frame === 'none' && photoTest.reenter.tools.caption === '' && photoTest.reenter.tools.count === 0 && !photoTest.reenter.img && photoTest.reenter.compose === '',
  JSON.stringify(photoTest));

// 真实的点击：留影工具条选霓虹相框 + 🐟 贴纸 + 打字 → 点画面贴上去 → 拍照 → 继续拍 → 退出
await page.evaluate(() => { window.__tank.setPhoto(true); });
await sleep(300);
await page.click('#pfFrames [data-pf="neon"]');
await sleep(120);
await page.click('#pfStickers [data-ps="fish"]');
await page.evaluate(() => { const el = document.getElementById('pfCapIn'); el.value = '拍照啦'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await sleep(200);
const phUi0 = await page.evaluate(() => ({ st: window.__tank.photoToolState(), frameCls: document.getElementById('photoFx').className, pickOn: (document.querySelector('#pfStickers .on') || { dataset: {} }).dataset.ps || '', fOn: (document.querySelector('#pfFrames .on') || { dataset: {} }).dataset.pf || '', capText: document.getElementById('pfCapText').textContent }));
const camBefore = await page.evaluate(() => [window.__tank.cam.tAz, window.__tank.cam.tEl]);
await page.mouse.click(480, 300);
await sleep(300);
const phUi1 = await page.evaluate((cb) => {
  const t = window.__tank, s = t.photoOverlayData().stickers, last = s[s.length - 1] || {};
  return { n: s.length, id: last.id, x: +(last.x || 0).toFixed(3), y: +(last.y || 0).toFixed(3), sticks: document.querySelectorAll('#pfStickLayer .pfstick').length, count: document.getElementById('pfCount').textContent, photo: t.state.photo, sel: !!t.state.sel, cam: Math.abs(t.cam.tAz - cb[0]) < 1e-6 && Math.abs(t.cam.tEl - cb[1]) < 1e-6 };
}, camBefore);
await page.click('#photoSnap');
await sleep(700);
const phUi2 = await page.evaluate(() => { const t = window.__tank, url = t.lastShot(); return { shot: document.getElementById('shot').classList.contains('show'), png: url.startsWith('data:image/png;base64,'), img: document.getElementById('shotImg').src === url, len: url.length, photo: t.state.photo }; });
await page.click('#shotAgain');
await sleep(250);
const phUi3 = await page.evaluate(() => ({ shot: document.getElementById('shot').classList.contains('show'), photo: window.__tank.state.photo, bar: getComputedStyle(document.getElementById('photoBar')).display !== 'none', picks: window.__tank.photoOverlayData().stickers.length, cap: window.__tank.photoToolState().caption }));
await page.click('#photoExit');
await sleep(300);
const phUi4 = await page.evaluate(() => ({ photo: window.__tank.state.photo, body: document.body.classList.contains('photo'), bar: getComputedStyle(document.getElementById('photoBar')).display !== 'none', st: window.__tank.photoToolState() }));
check('2.0 the photo bar picks a neon frame, a fish sticker and a caption, a tap on the picture stamps the sticker without turning the camera or selecting a fish, 拍照 keeps the composed image and 退出留影 leaves',
  phUi0.st.frame === 'neon' && phUi0.st.pick === 'fish' && phUi0.st.caption === '拍照啦' && phUi0.st.count === 0 && /f-neon/.test(phUi0.frameCls) && /pick/.test(phUi0.frameCls) && phUi0.pickOn === 'fish' && phUi0.fOn === 'neon' && phUi0.capText === '拍照啦'
  && phUi1.n === 1 && phUi1.id === 'fish' && Math.abs(phUi1.x - 0.5) < 0.01 && Math.abs(phUi1.y - 300 / 680) < 0.01 && phUi1.sticks === 1 && phUi1.count === '1/12' && phUi1.photo && !phUi1.sel && phUi1.cam
  && phUi2.shot && phUi2.png && phUi2.img && phUi2.len > 20000 && phUi2.photo
  && !phUi3.shot && phUi3.photo && phUi3.bar && phUi3.picks === 1 && phUi3.cap === '拍照啦'
  && !phUi4.photo && !phUi4.body && !phUi4.bar && phUi4.st.frame === 'neon',
  JSON.stringify({ phUi0, phUi1, phUi2: { ...phUi2, len: phUi2.len > 20000 }, phUi3, phUi4 }));

// ── 神秘漂流瓶：定时漂来、不点自己漂走；点开是金币或一条彩蛋鱼；次数存档
const bottleTest = await page.evaluate(() => {
  const t = window.__tank, real = Math.random;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  const out = {};
  out.b0 = { on: t.bottle.on, next: +t.bottle.next.toFixed(2) };
  out.spawn = t.bottleNow().on;
  out.b1 = { on: t.bottle.on, life: t.bottle.life, toast: document.getElementById('toast').textContent, log: t.state.log.map((e) => e.s).join('|') };
  const cExp = t.state.coins;
  t.updateBottle(t.bottleCfg.LIFE + 0.5);
  out.expire = { on: t.bottle.on, coins: t.state.coins - cExp, toast: document.getElementById('toast').textContent };
  try {
    Math.random = () => 0.98;
    t.bottleNow();
    const before = t.state.coins, nb = t.state.bottles;
    out.openCoin = t.openBottle();
    out.coin = { gain: t.state.coins - before, bottles: t.state.bottles - nb, on: t.bottle.on, toast: document.getElementById('toast').textContent, log: t.state.log.map((e) => e.s).join('|'), again: t.openBottle() };
  } finally { Math.random = real; }
  try {
    Math.random = () => 0.1;
    const n0 = t.fish.length, nb = t.state.bottles;
    t.bottleNow();
    out.openEgg = t.openBottle();
    const nf = t.fish[t.fish.length - 1];
    out.egg = { added: t.fish.length - n0, sp: nf.sp.id, rarity: nf.sp.rarity, mut: nf.mut || null, sel: t.state.sel === nf, bottles: t.state.bottles - nb, toast: document.getElementById('toast').textContent, log: t.state.log.map((e) => e.s).join('|') };
  } finally { Math.random = real; }
  out.snap = { bottles: t.snapshot().bottles };
  const base = t.snapshot();
  t.applySave({ ...base, bottles: 7 });
  out.loaded = t.state.bottles;
  t.applySave({ ...base, bottles: 'oops' });
  out.bad = t.state.bottles;
  t.bottleClear();
  out.cleared = { on: t.bottle.on, next: t.bottle.next };
  t.newGame();
  return out;
});
check('2.0 a drifting bottle floats in on a timer and leaves quietly if ignored; opening it gives coins or a surprise fish from the rarer pools with a mutation, and the count is saved',
  bottleTest.b0.on === false && bottleTest.b0.next >= 260 && bottleTest.b0.next <= 500
  && bottleTest.spawn === true && bottleTest.b1.on && bottleTest.b1.life === 55 && /小瓶子|漂流瓶/.test(bottleTest.b1.toast) && /漂来一个漂流瓶/.test(bottleTest.b1.log)
  && bottleTest.expire.on === false && bottleTest.expire.coins === 0
  && bottleTest.openCoin === true && bottleTest.coin.gain === 26 && bottleTest.coin.bottles === 1 && !bottleTest.coin.on && /漂流瓶里装着金币/.test(bottleTest.coin.toast) && /打开漂流瓶，得到 26 金币/.test(bottleTest.coin.log) && bottleTest.coin.again === false
  && bottleTest.openEgg === true && bottleTest.egg.added === 1 && bottleTest.egg.rarity === 2 && !!bottleTest.egg.mut && bottleTest.egg.sel && bottleTest.egg.bottles === 1 && /漂流瓶里游出一条/.test(bottleTest.egg.toast) && /打开漂流瓶，游出一条/.test(bottleTest.egg.log)
  && bottleTest.snap.bottles === 2 && bottleTest.loaded === 7 && bottleTest.bad === 0 && !bottleTest.cleared.on && bottleTest.cleared.next >= 260 && bottleTest.cleared.next <= 500,
  JSON.stringify(bottleTest));

// ── 鱼缸访客：隔一阵来一位，夸夸鱼、留份 6–14 金币的小礼物就走；日报里有访客手册；存档记住来过谁
const visTest = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  t.addFish('neon', { name: '受访鱼', instant: true, x: 0, y: 2.2, z: 0, gr: 50, sat: 90, aff: 20 });
  const out = {};
  out.defs = t.visitorsCfg.map((v) => ({ id: v.id, name: v.name, glyph: v.glyph, lines: v.lines.length }));
  out.stay = t.visCfg.STAY; out.gift = t.visCfg.GIFT.slice(); out.say = t.visCfg.SAY_EVERY;
  out.before = { on: t.visitor.on, next: +t.visitor.next.toFixed(2) };
  out.started = t.visitorStart();
  const v = t.visitor, def = v.def, id = def.id, lines = def.lines.slice();
  out.on = { on: v.on, id, name: def.name, recorded: t.state.visitors[id] === 1, toast: document.getElementById('toast').textContent, log: t.state.log.map((e) => e.s).join('|'), rig: t.visitorRig.visible, model: t.visitorRig.current === id && t.visitorRig.models[id].group.visible };
  out.again = t.visitorStart();
  const draw = t.composer.render; t.composer.render = () => {};
  let sawMood = false, moodText = '', maxSay = 0;
  const steps = Math.ceil(t.visCfg.STAY / 0.2) + 8;
  for (let i = 0; i < steps; i++) {
    t.frame(0.2);
    const el = document.querySelector('#moods [data-mood="visitor"]');
    if (el) { sawMood = true; moodText = el.textContent; }
    if (v.say > 0 && v.sayText) maxSay = Math.max(maxSay, v.sayText.length);
  }
  t.composer.render = draw;
  const logStr = t.state.log.map((e) => e.s).join('|');
  const gm = /留下了 (\d+) 金币/.exec(logStr);
  out.giftOut = { n: gm ? +gm[1] : -1, log: /留下了 \d+ 金币/.test(logStr), praised: logStr.includes(def.name) };
  out.after = { on: t.visitor.on, def: t.visitor.def, toast: document.getElementById('toast').textContent, next: +t.visitor.next.toFixed(2), rig: t.visitorRig.visible, cur: t.visitorRig.current };
  out.mood = { saw: sawMood, text: moodText, inLines: lines.includes(moodText), maxSay };
  t.ui.showDiary(true);
  const visEls = [...document.querySelectorAll('#diary .vis')], gotEls = [...document.querySelectorAll('#diary .vis.got')];
  out.diary = { panel: document.getElementById('diary').classList.contains('show'), n: visEls.length, got: gotEls.length, names: gotEls.map((e) => e.querySelector('b').textContent), dataGot: t.diaryData().visitors.filter((x) => x.got).map((x) => x.id), title: /访客手册/.test(document.getElementById('diary').textContent) };
  t.ui.showDiary(false);
  out.snap = { visitors: Object.keys(t.snapshot().visitors) };
  const base = t.snapshot();
  t.applySave({ ...base, visitors: { ...base.visitors, bogus: 1 } });
  out.loaded = Object.keys(t.state.visitors);
  t.visitorClear();
  out.cleared = { on: t.visitor.on, visible: t.visitorRig.visible, cur: t.visitorRig.current };
  t.newGame();
  return out;
});
check('2.0 a visitor swims in on a timer, says a friendly line above their head, leaves a 6–14 coin gift, waves goodbye, and is kept in the diary visitor book and the save',
  visTest.defs.length === 4 && visTest.defs.every((d) => d.id && d.name && d.glyph && d.lines >= 2) && visTest.stay === 17 && visTest.gift[0] === 6 && visTest.gift[1] === 14 && visTest.say > 0
  && !visTest.before.on && visTest.before.next >= 180 && visTest.before.next <= 300
  && visTest.started === true && visTest.on.on && visTest.on.recorded && visTest.on.rig && visTest.on.model && /鱼缸来了位访客/.test(visTest.on.toast) && /鱼缸来了位访客/.test(visTest.on.log) && visTest.again === false
  && visTest.giftOut.n >= 6 && visTest.giftOut.n <= 14 && visTest.giftOut.log && visTest.giftOut.praised
  && !visTest.after.on && visTest.after.def === null && !visTest.after.rig && visTest.after.cur === '' && /游走了/.test(visTest.after.toast) && visTest.after.next >= 720 && visTest.after.next <= 1200
  && visTest.mood.saw && visTest.mood.text.length > 0 && visTest.mood.inLines
  && visTest.diary.panel && visTest.diary.title && visTest.diary.n === 4 && visTest.diary.got === 1 && visTest.diary.names[0] === visTest.on.name && visTest.diary.dataGot.join() === visTest.on.id
  && visTest.snap.visitors.join() === visTest.on.id && visTest.loaded.length === 1 && visTest.loaded[0] === visTest.on.id && !visTest.cleared.on && !visTest.cleared.visible && visTest.cleared.cur === '',
  JSON.stringify(visTest));

// ── 2.4 访客：来得更少（首次 3～5 分钟、之后 12～20 分钟），而且四位访客都是有体积、会动的 3D 模型
const vis3dTest = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  t.addFish('neon', { name: '看客鱼', instant: true, x: 0, y: 2.2, z: 0, gr: 50, sat: 90, aff: 20 });
  t.visitorClear();
  const out = {};
  out.cfg = { first: t.visCfg.FIRST.slice(), every: t.visCfg.EVERY.slice(), stay: t.visCfg.STAY };
  out.before = { next: +t.visitor.next.toFixed(2), visible: t.visitorRig.visible, current: t.visitorRig.current };
  out.models = t.visitorModels();
  out.ids = Object.keys(t.visitorRig.models);
  out.allHidden = out.ids.every((x) => t.visitorRig.models[x].group.visible === false);
  let sprites = 0, meshes = 0;
  t.visitorRig.root.traverse((o) => { if (o.isSprite) sprites++; if (o.isMesh) meshes++; });
  out.rootSprites = sprites; out.rootMeshes = meshes;
  const draw = t.composer.render; t.composer.render = () => {};
  // 让访客改成从左边进场、快进到鱼缸中间附近，观察模型、朝向、淡入、位置和动作
  t.visitorStart();
  const v = t.visitor;
  out.id = v.def.id;
  v.side = -1; v.stay = 60; v.t = 28; v.z = 0; v.zc = 0; v.y = 2.9; v.gave = true; v.sayT = 999; v.say = 0;
  for (let i = 0; i < 12; i++) t.frame(1 / 30);
  const hash = () => {
    const g = t.visitorRig.models[out.id].group; let h = 0;
    g.traverse((o) => {
      if (o === g) return;
      h = (h * 31 + Math.round(o.position.x * 1000) + Math.round(o.position.y * 1000) * 7 + Math.round(o.position.z * 1000) * 13
        + Math.round(o.rotation.x * 100) * 17 + Math.round(o.rotation.y * 100) * 19 + Math.round(o.rotation.z * 100) * 23) % 1000000007;
    });
    return h;
  };
  const h1 = hash();
  const p1 = { x: +v.x.toFixed(3), py: +v.py.toFixed(3), rin: +t.visitorRig.root.position.x.toFixed(3), riny: +t.visitorRig.root.position.y.toFixed(3), yaw: +t.visitorRig.root.rotation.y.toFixed(3), fade: +v.fade.toFixed(3) };
  for (let i = 0; i < 12; i++) t.frame(1 / 30);
  const h2 = hash();
  const p2 = { x: +v.x.toFixed(3), rin: +t.visitorRig.root.position.x.toFixed(3), fade: +v.fade.toFixed(3) };
  out.walk = {
    current: t.visitorRig.current, shown: t.visitorRig.visible, active: t.visitorRig.models[out.id].group.visible,
    othersHidden: out.ids.filter((x) => x !== out.id).every((x) => !t.visitorRig.models[x].group.visible),
    p1, p2, anim: h1 !== h2, h1, h2,
  };
  // 四位访客都能换上来、各自显示
  out.switch = {};
  for (const cid of out.ids) {
    t.visitorRig.show(cid); t.frame(0.1);
    out.switch[cid] = t.visitorRig.current === cid && t.visitorRig.visible && t.visitorRig.models[cid].group.visible;
  }
  // 快进到访客离开：模型收起，下一次按新的长间隔计时
  t.visitorRig.show(out.id);
  v.stay = v.t + 0.4;
  for (let i = 0; i < 12 && t.visitor.on; i++) t.frame(0.2);
  out.gone = { on: t.visitor.on, visible: t.visitorRig.visible, current: t.visitorRig.current, fade: t.visitor.fade, next: +t.visitor.next.toFixed(2) };
  t.visitorClear();
  out.cleared = { visible: t.visitorRig.visible, current: t.visitorRig.current };
  t.composer.render = draw;
  t.newGame();
  return out;
});
check('2.4 visitors come far less often (3–5 minutes at first, then 12–20 minutes) and all four are real animated 3D models instead of an emoji sprite',
  vis3dTest.cfg.first[0] === 180 && vis3dTest.cfg.first[1] === 300 && vis3dTest.cfg.every[0] === 720 && vis3dTest.cfg.every[1] === 1200 && vis3dTest.cfg.stay === 17
  && vis3dTest.before.next >= 180 && vis3dTest.before.next <= 300 && !vis3dTest.before.visible && vis3dTest.before.current === ''
  && vis3dTest.ids.join() === 'diver,bot,turtle,octo' && vis3dTest.rootSprites === 0 && vis3dTest.rootMeshes >= 80 && vis3dTest.allHidden
  && Object.values(vis3dTest.models).every((m) => m.sprites === 0 && m.meshes >= 10 && m.tris >= 1500 && m.w >= 0.5 && m.w <= 2.2 && m.h >= 0.5 && m.h <= 2.2 && m.d >= 0.4 && m.top > 0.3)
  && vis3dTest.walk.current === vis3dTest.id && vis3dTest.walk.shown && vis3dTest.walk.active && vis3dTest.walk.othersHidden
  && Math.abs(vis3dTest.walk.p1.rin - vis3dTest.walk.p1.x) < 0.02 && Math.abs(vis3dTest.walk.p1.riny - vis3dTest.walk.p1.py) < 0.01 && vis3dTest.walk.p1.yaw > 0.2 && vis3dTest.walk.p1.fade > 0.5 && vis3dTest.walk.anim
  && vis3dTest.walk.p2.rin > vis3dTest.walk.p1.rin && Math.abs(vis3dTest.walk.p2.fade - vis3dTest.walk.p1.fade) < 0.15,
  JSON.stringify(vis3dTest));
check('2.4 the 3D visitor rig swaps between the four models, hides when the visit ends and keeps the longer timer',
  vis3dTest.ids.every((id) => vis3dTest.switch[id]) && !vis3dTest.gone.on && !vis3dTest.gone.visible && vis3dTest.gone.current === ''
  && vis3dTest.gone.next >= 720 && vis3dTest.gone.next <= 1200 && !vis3dTest.cleared.visible && vis3dTest.cleared.current === '',
  JSON.stringify({ switch: vis3dTest.switch, gone: vis3dTest.gone, cleared: vis3dTest.cleared }));

// ── 家谱、跟屁虫与节目单，以及这些字段随存档来回
const familyTest = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  const out = {};
  const mom = t.addFish('neon', { id: 'mom1', name: '鱼妈妈', instant: true, x: 0, y: 2.4, z: 0, gr: 100, sat: 20, aff: 15, tk: 'spin' });
  const dad = t.addFish('gold', { id: 'dad1', name: '鱼爸爸', instant: true, x: 1.2, y: 2.4, z: 0.4, gr: 100, sat: 20, aff: 15, tk: 'roll' });
  const kid = t.addFish('neon', { id: 'kid1', name: '鱼宝宝', instant: true, x: -3.4, y: 1.2, z: -1.4, gr: 8, sat: 10, aff: 5, gen: 2, pn: ['鱼妈妈', '鱼爸爸'], pi: ['mom1', 'dad1'] });
  out.family = { pi: kid.parentIds, pn: kid.parents };
  const draw = t.composer.render; t.composer.render = () => {};
  t.select(kid); t.frame(0.25);
  out.kidCard = (document.getElementById('iTrait') || {}).textContent || '';
  t.select(mom); t.frame(0.25);
  out.momCard = (document.getElementById('iTrait') || {}).textContent || '';
  t.select(null);
  let d0 = Math.hypot(kid.x - mom.x, kid.y - mom.y, kid.z - mom.z), dMin = d0;
  for (let i = 0; i < 150; i++) { t.frame(1 / 30); dMin = Math.min(dMin, Math.hypot(kid.x - mom.x, kid.y - mom.y, kid.z - mom.z)); }
  out.follow = { d0: +d0.toFixed(2), dMin: +dMin.toFixed(2), led: !!kid.led };
  // 节目单：幼鱼没学会把戏不能上；有把戏的成鱼能上、能下；拉进存档
  t.toggleStage(kid);
  out.stageKid = { list: t.showList().length, toast: document.getElementById('toast').textContent };
  t.toggleStage(mom);
  out.stageMom = { list: t.showList().slice(), toast: document.getElementById('toast').textContent };
  t.select(mom); t.frame(0.25);
  out.stageBtn = { on: document.getElementById('iStage').classList.contains('on'), text: document.getElementById('iStage').textContent, title: document.getElementById('iStage').title };
  t.select(null);
  t.toggleStage(dad);
  out.stageTwo = { list: t.showList().slice(), snap: t.snapshot().showList.slice() };
  // 剧场开演：节目单上的鱼按顺序轮流上台（鱼妈妈 → 鱼爸爸 → …）
  for (const f of [mom, dad]) { f.target = null; f.act = null; f.napT = 0; f.cuddleT = 0; f.greetT = 0; f.trickT = 0; f.trickCd = 999; f.satiety = 90; }
  out.showStart = t.startShow();
  const seq = [];
  let pm = 0, pd = 0;
  for (let i = 0; i < 30; i++) {
    t.frame(0.1);
    if (mom.trickT > pm + 0.5 && mom.trickT > 1) seq.push(mom.name);
    if (dad.trickT > pd + 0.5 && dad.trickT > 1) seq.push(dad.name);
    pm = mom.trickT; pd = dad.trickT;
  }
  out.showSeq = seq;
  out.showInfo = t.showInfo();
  t.composer.render = draw;
  // 存档：父母 / 把戏 / 节目单 来回；坏 id 被忽略
  const base = t.snapshot();
  t.applySave({ ...base, showList: ['mom1', 'nope', 5] });
  out.stageLoad = { list: t.showList().slice() };
  const draw3 = t.composer.render; t.composer.render = () => {};
  t.frame(1.1);                                          // 慢速 tick：不在缸里的 id 从节目单上清掉
  t.composer.render = draw3;
  out.stageClean = t.showList().slice();
  const lm = t.fish.find((f) => f.id === 'mom1'), lk = t.fish.find((f) => f.id === 'kid1');
  out.stageLoad.tk = lm ? lm.trick : ''; out.stageLoad.kidPi = lk ? lk.parentIds : null; out.stageLoad.kidGen = lk ? lk.gen : 0;
  t.select(null);
  // 从节目单上下来
  t.toggleStage(lm);
  out.beforeSell = t.showList().slice();
  return out;
});
check('2.0 hatchlings know their parents and trail them, show a family and stage button on the info card, can be listed for the theatre show in order, and all of it survives save and load',
  familyTest.family.pi.join() === 'mom1,dad1' && familyTest.family.pn.join() === '鱼妈妈,鱼爸爸'
  && /父母/.test(familyTest.kidCard) && /鱼妈妈 × 鱼爸爸/.test(familyTest.kidCard)
  && /子女/.test(familyTest.momCard) && /1 条/.test(familyTest.momCard)
  && familyTest.follow.d0 > 3 && familyTest.follow.dMin < 2.2 && familyTest.follow.dMin < familyTest.follow.d0 - 1 && !familyTest.follow.led
  && familyTest.stageKid.list === 0 && /还没学会小把戏/.test(familyTest.stageKid.toast)
  && familyTest.stageMom.list.join() === 'mom1' && /排上了节目单/.test(familyTest.stageMom.toast)
  && familyTest.stageBtn.on && familyTest.stageBtn.text === '下节目单' && /第 1 位/.test(familyTest.stageBtn.title)
  && familyTest.stageTwo.list.join() === 'mom1,dad1' && familyTest.stageTwo.snap.join() === 'mom1,dad1'
  && familyTest.showStart === true && familyTest.showSeq.length >= 2 && familyTest.showSeq[0] === '鱼妈妈' && familyTest.showSeq[1] === '鱼爸爸' && familyTest.showInfo.calls >= 2 && familyTest.showInfo.until > 0
  && familyTest.stageLoad.list.join() === 'mom1,nope' && familyTest.stageClean.join() === 'mom1' && familyTest.stageLoad.tk === 'spin' && familyTest.stageLoad.kidPi.join() === 'mom1,dad1' && familyTest.stageLoad.kidGen === 2
  && familyTest.beforeSell.length === 0,
  JSON.stringify(familyTest));

// ── 夜晚模式与节日主题：自动 / 开 / 关、uniform 平滑过渡、辉光与曝光跟着变、流星只在夜里划过、三个节日主题
const nightTest = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  const out = {};
  out.def = t.state.settings.night;
  t.state.settings.night = 'off'; out.offTarget = t.nightTarget();
  t.updateNight(30);
  out.atOff = { night: t.night(), target: t.nightTarget() };
  out.bloomOff = +t.bloom.strength.toFixed(3); out.expOff = +t.renderer.toneMappingExposure.toFixed(3);
  t.state.settings.night = 'on'; out.onTarget = t.nightTarget();
  t.updateNight(0.2);
  out.mid = t.night();
  for (let i = 0; i < 40; i++) t.updateNight(0.5);
  out.atOn = { night: t.night(), U: t.U.uNight.value };
  out.bloomOn = +t.bloom.strength.toFixed(3); out.expOn = +t.renderer.toneMappingExposure.toFixed(3);
  t.resetMeteor(); t.meteor.next = 0;
  t.updateMeteor(0.05);
  out.metOn = { active: t.meteor.active };
  t.updateMeteor(0.3);
  out.metMid = { active: t.meteor.active, t: +t.meteor.t.toFixed(2) };
  t.updateMeteor(2);
  out.metEnd = { active: t.meteor.active };
  t.state.settings.night = 'off'; t.updateNight(30);
  t.resetMeteor(); t.meteor.next = 0;
  t.updateMeteor(1);
  out.metOff = { active: t.meteor.active, night: t.night() };
  const base = t.snapshot();
  t.applySave({ ...base, settings: { ...base.settings, night: 'bogus' } });
  out.badNight = t.state.settings.night;
  t.state.settings.night = 'auto'; t.updateNight(60);
  out.back = { night: t.state.settings.night, val: +t.night().toFixed(3), target: t.nightTarget() };
  return out;
});
check('2.0 night mode dims the tank smoothly between off and on (bloom up, exposure down), is saved with auto/on/off and falls back to auto on bad data, and shooting stars only streak across at night',
  nightTest.def === 'auto' && nightTest.offTarget === 0 && nightTest.atOff.night === 0 && nightTest.atOff.target === 0 && nightTest.bloomOff === 0.5 && nightTest.expOff === 1
  && nightTest.onTarget === 1 && nightTest.mid > 0.05 && nightTest.mid < 0.5
  && nightTest.atOn.night === 1 && nightTest.atOn.U === 1 && nightTest.bloomOn > nightTest.bloomOff + 0.1 && nightTest.expOn < nightTest.expOff - 0.1
  && nightTest.metOn.active && nightTest.metMid.active && nightTest.metMid.t > 0.2 && !nightTest.metEnd.active
  && nightTest.metOff.night === 0 && !nightTest.metOff.active
  && nightTest.badNight === 'auto' && nightTest.back.night === 'auto' && Math.abs(nightTest.back.val - nightTest.back.target) < 0.01,
  JSON.stringify(nightTest));

// 设置界面：夜晚开关与节日主题按钮
await page.click('#btnSet');
await sleep(350);
const themeUi = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('#settings [data-k="theme"]')], nb = [...document.querySelectorAll('#settings [data-k="night"]')];
  return {
    themes: btns.map((b) => ({ v: b.dataset.v, t: b.textContent, on: b.classList.contains('on') })),
    nights: nb.map((b) => ({ v: b.dataset.v, t: b.textContent })),
    nightOn: (nb.find((b) => b.classList.contains('on')) || { dataset: {} }).dataset.v,
    stateTheme: window.__tank.state.settings.theme,
  };
});
await page.click('#settings [data-k="theme"][data-v="spring"]');
await sleep(300);
const themeUi1 = await page.evaluate(() => ({ theme: window.__tank.state.settings.theme, on: (document.querySelector('#settings [data-k="theme"].on') || { dataset: {} }).dataset.v || '', uAmt: +window.__tank.cyber.uniforms.uAmt.value.toFixed(2) }));
await page.click('#settings [data-k="night"][data-v="on"]');
await sleep(250);
const themeUi2 = await page.evaluate(() => ({ night: window.__tank.state.settings.night, target: window.__tank.nightTarget(), on: (document.querySelector('#settings [data-k="night"].on') || { dataset: {} }).dataset.v || '' }));
await page.evaluate(() => { const t = window.__tank; for (let i = 0; i < 40; i++) t.updateNight(1); });
await sleep(150);
const themeUi3 = await page.evaluate(() => ({ night: +window.__tank.night().toFixed(2) }));
await page.click('#settings [data-k="night"][data-v="auto"]');
await page.click('#settings [data-k="theme"][data-v="neon"]');
await sleep(250);
const themeUi4 = await page.evaluate(() => { const t = window.__tank; t.updateNight(60); return { night: t.state.settings.night, theme: t.state.settings.theme, val: +t.night().toFixed(2), target: t.nightTarget(), uAmt: +t.cyber.uniforms.uAmt.value.toFixed(2) }; });
await page.keyboard.press('Escape');
await sleep(150);
check('2.0 the settings panel gains a 夜晚 switch (自动 / 开 / 关) and three festival themes (新春 / 月夜 / 雪夜); changing them applies at once and auto follows the clock',
  themeUi.nightOn === 'auto' && themeUi.nights.map((b) => b.v).join() === 'auto,on,off' && themeUi.nights.map((b) => b.t).join() === '自动,开,关'
  && themeUi.themes.some((b) => b.v === 'spring' && /新春/.test(b.t)) && themeUi.themes.some((b) => b.v === 'moon' && /月夜/.test(b.t)) && themeUi.themes.some((b) => b.v === 'snow' && /雪夜/.test(b.t))
  && themeUi.themes.filter((b) => b.on).length === 1 && themeUi.themes.some((b) => b.on && b.v === themeUi.stateTheme)
  && themeUi1.theme === 'spring' && themeUi1.on === 'spring' && themeUi1.uAmt < 0.6
  && themeUi2.night === 'on' && themeUi2.target === 1 && themeUi2.on === 'on'
  && themeUi3.night === 1
  && themeUi4.night === 'auto' && themeUi4.theme === 'neon' && Math.abs(themeUi4.val - themeUi4.target) < 0.01 && themeUi4.uAmt === 1,
  JSON.stringify({ themeUi, themeUi1, themeUi2, themeUi3, themeUi4 }));

await page.evaluate(() => { window.__tank.newGame(); window.__tank.ui.closePanels(); });

// ════════════════════════════════════════════════════════════════════════════
// 2.1：鱼的习性、游泳速度与性格区隔化；各类随缘事件进一步降频
// ════════════════════════════════════════════════════════════════════════════

// ── 习性、游速档位、性格加权与行为差异
const diver21 = await page.evaluate(() => {
  const t = window.__tank, out = {};
  const habits = t.habitCfg, species = t.species, traits = t.traitCfg;
  out.badHabit = species.filter((s) => !habits[s.habit] || !habits[s.habit].name || !habits[s.habit].tip).map((s) => s.id);
  const count = {}; for (const s of species) count[s.habit] = (count[s.habit] || 0) + 1;
  out.count = count;
  out.newTraits = traits.filter((x) => x.id === 'curious' || x.id === 'playful').map((x) => `${x.name}:${!!x.tip && x.tip.length > 0}`);
  const sp = traits.map((x) => x.speed || 1);
  out.traitSpeed = { max: Math.max(...sp), min: Math.min(...sp) };
  const so = (id) => t.fishSys.speedOf(species.find((s) => s.id === id));
  out.speed = { sail: +so('sail').toFixed(3), flying: +so('flying').toFixed(3), sword: +so('sword').toFixed(3), pike: +so('pike').toFixed(3), candy: +so('candy').toFixed(3), neon: +so('neon').toFixed(3), shark: +so('shark').toFixed(3), koi: +so('koi').toFixed(3), oar: +so('oar').toFixed(3), ray: +so('ray').toFixed(3), betta: +so('betta').toFixed(3), gold: +so('gold').toFixed(3), angel: +so('angel').toFixed(3), seahorse: +so('seahorse').toFixed(3), jelly: +so('jelly').toFixed(3) };
  // 性格按习性加权抽取：固定伪随机序列抽 300 次，比较不同习性的鱼种
  const real = Math.random;
  let sd = 12345;
  Math.random = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
  const sample = (id, n) => { const s = species.find((x) => x.id === id), c = {}; for (let i = 0; i < n; i++) { const k = t.fishSys.pickTrait(s).id; c[k] = (c[k] || 0) + 1; } return c; };
  const calm = sample('puffer', 300), hunt = sample('sword', 300), play = sample('gold', 300), school = sample('neon', 300);
  Math.random = real;
  const frac = (o, ids) => +(ids.reduce((sum, k) => sum + (o[k] || 0), 0) / 300).toFixed(2);
  out.dist = {
    calmLazyShy: frac(calm, ['lazy', 'shy']), calmLivelyPlayful: frac(calm, ['lively', 'playful']),
    huntFast: frac(hunt, ['lively', 'glutton', 'playful']), huntLazyShy: frac(hunt, ['lazy', 'shy']),
    playPlayfulCurious: frac(play, ['playful', 'curious']), schoolLivelyCurious: frac(school, ['lively', 'curious']),
  };
  // 同样的随机数、同样的性格：贪玩的鱼会跑去找皮球玩，悠闲的鱼不会
  t.newGame();
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.decorSys.clear();
  const ball = t.addDecor('ball', { x: 1.5, z: 0 });
  const env = { food: [], decor: [ball], attractor: { active: false }, chasers: 0, leader: null, camera: t.camera };
  const pl = t.addFish('gold', { instant: true, gr: 999, aff: 0, sat: 90, x: 0, y: 2.4, z: 0, tr: 'lively' });
  const ca = t.addFish('angel', { instant: true, gr: 999, aff: 0, sat: 90, x: 0, y: 2.4, z: 0, tr: 'lively' });
  pl.napCd = ca.napCd = 999; pl.trickCd = ca.trickCd = 999; pl.retarget = ca.retarget = 0;
  t.fish.length = 0; t.fish.push(pl, ca);
  Math.random = () => 0.25;       // 贪玩：0.18×1.65×1.2≈0.356 > 0.25 ✓；悠闲：0.18×0.8×1.2≈0.173 < 0.25 ✗
  t.fishSys.update(1 / 30, 0, env);
  Math.random = real;
  out.habitAct = { play: pl.act ? (pl.act.sub || pl.act.type) : null, calm: ca.act ? (ca.act.sub || ca.act.type) : null, playHabit: pl.sp.habit, calmHabit: ca.sp.habit };
  t.fishSys.remove(pl); t.fishSys.remove(ca); t.decorSys.remove(ball);
  // 信息卡与图鉴都能看到习性 / 游速
  const sword = t.addFish('sword', { instant: true, gr: 999, aff: 20, sat: 80, x: 0, y: 2.5, z: 0 });
  const draw = t.composer.render; t.composer.render = () => {};
  t.select(sword); t.frame(0.25);
  out.card = (document.getElementById('iTrait') || {}).textContent || '';
  out.rows = document.querySelectorAll('#iTrait .tl').length;
  t.select(null);
  t.composer.render = draw;
  out.codex = { sword: (t.codexData().sp.find((x) => x.id === 'sword') || {}).habit || '', gold: (t.codexData().sp.find((x) => x.id === 'gold') || {}).habit || '', neon: (t.codexData().sp.find((x) => x.id === 'neon') || {}).habit || '' };
  t.fishSys.remove(sword);
  return out;
});
check('2.1 every species has a habit, speed falls into clear tiers that a personality can only nudge, and 好奇 / 淘气 join the weighted personalities',
  diver21.badHabit.length === 0 && Object.keys(diver21.count).length === 7
  && diver21.count.calm >= 6 && diver21.count.play >= 5 && diver21.count.roam >= 6 && diver21.count.hunt >= 4 && diver21.count.school === 5 && diver21.count.drift === 2 && diver21.count.bottom === 22
  && diver21.newTraits.join() === '好奇:true,淘气:true'
  && diver21.traitSpeed.max <= 1.1 && diver21.traitSpeed.max / diver21.traitSpeed.min <= 1.3
  && diver21.speed.sail > 1.7 && diver21.speed.flying > 1.5 && diver21.speed.sword > 1.35 && diver21.speed.pike > 1.28 && diver21.speed.candy > 1.2 && diver21.speed.neon > 1.1
  && diver21.speed.shark < 0.92 && diver21.speed.koi < 0.8 && Math.abs(diver21.speed.koi - 0.75) < 0.02 && diver21.speed.gold < 0.44 && diver21.speed.gold > 0.4
  && diver21.speed.angel < 0.38 && diver21.speed.seahorse < 0.27 && diver21.speed.jelly < 0.13
  && diver21.speed.sail / diver21.speed.gold > 4 && diver21.speed.sail / diver21.speed.jelly > 14
  && diver21.dist.calmLazyShy > 0.42 && diver21.dist.calmLivelyPlayful < 0.18
  && diver21.dist.huntFast > 0.58 && diver21.dist.huntLazyShy < 0.18
  && diver21.dist.playPlayfulCurious > 0.4 && diver21.dist.schoolLivelyCurious > 0.38
  && diver21.habitAct.playHabit === 'play' && diver21.habitAct.calmHabit === 'calm' && diver21.habitAct.play === 'ball' && diver21.habitAct.calm === null
  && /性格/.test(diver21.card) && /习性/.test(diver21.card) && /猎手/.test(diver21.card) && /游速/.test(diver21.card) && /飞快/.test(diver21.card) && diver21.rows >= 5
  && diver21.codex.sword === '猎手' && diver21.codex.gold === '贪玩' && diver21.codex.neon === '群游',
  JSON.stringify({ count: diver21.count, traitSpeed: diver21.traitSpeed, speed: diver21.speed, dist: diver21.dist, habitAct: diver21.habitAct, codex: diver21.codex, rows: diver21.rows, badHabit: diver21.badHabit }));

// ── 各类随缘事件进一步降频，帮助与关于文案同步
const freq21 = await page.evaluate(() => {
  const t = window.__tank, h = document.getElementById('help').textContent || '';
  const tr = (id) => t.traitCfg.find((x) => x.id === id) || {};
  t.resetMeteor();
  return {
    life: { cuddle: t.life.CUDDLE_CHANCE, nap: t.life.NAP_CHANCE, napLazy: t.life.NAP_LAZY_CHANCE, napCd: t.life.NAP_COOLDOWN.slice(), social: t.life.SOCIAL_EVERY.slice(), decor: t.life.DECOR_CHANCE, trick: t.life.TRICK_CHANCE, trickCd: t.life.TRICK_COOLDOWN.slice(), bond: t.life.BOND_TRAVEL, dash: t.life.DASH_COOLDOWN.slice(), dashFirst: t.life.DASH_FIRST.slice(), jump: t.life.JUMP_COOLDOWN.slice(), jumpFirst: t.life.JUMP_FIRST.slice() },
    play: { bub: t.playCfg.BUBBLE_EVERY.slice(), dig: t.playCfg.DIG_EVERY.slice(), digMax: t.playCfg.DIG_MAX },
    mood: { gap: t.moodCfg.GAP.slice(), first: t.moodCfg.FIRST.slice() },
    toys: { visit: t.toyCfg.VISIT, log: t.toyCfg.TOY_LOG_GAP },
    lure: { chance: t.lureCfg.CHANCE, log: t.lureCfg.LOG_GAP },
    music: t.musicCfg.CHANCE,
    combo: t.comboCfg.EVERY.slice(),
    bottle: t.bottleCfg.EVERY.slice(),
    visit: { every: t.visCfg.EVERY.slice(), first: t.visCfg.FIRST.slice(), say: t.visCfg.SAY_EVERY },
    gadget: t.gadgetCfg.COOLDOWN,
    show: { cd: t.showCfg.COOLDOWN, every: t.showCfg.EVERY, bub: t.showCfg.BUBBLE_EVERY.slice() },
    meteor: +t.meteor.next.toFixed(2),
    traits: { curious: tr('curious'), playful: tr('playful') },
    help: { habit: /习性/.test(h) && /群游/.test(h) && /猎手/.test(h) && /贪玩/.test(h) && /底栖/.test(h) && /漂浮/.test(h), traits: /好奇/.test(h) && /淘气/.test(h), freq: /30 秒/.test(h) && /12～26 秒/.test(h) && /2\.1 习性/.test(h) },
  };
});
check('2.1 every special little event is noticeably rarer, and the help explains the seven habits and the two new personalities',
  freq21.life.cuddle <= 0.06 && freq21.life.nap <= 0.03 && freq21.life.napLazy <= 0.1 && freq21.life.napCd[0] >= 70
  && freq21.life.social[0] >= 9 && freq21.life.decor <= 0.14 && freq21.life.trick <= 0.08 && freq21.life.trickCd[0] >= 45 && freq21.life.bond < 0.4
  && freq21.life.dash[0] >= 18 && freq21.life.dashFirst[0] >= 14 && freq21.life.jump[0] >= 18 && freq21.life.jumpFirst[0] >= 14
  && freq21.play.bub[0] >= 90 && freq21.play.bub[1] >= 180 && freq21.play.dig[0] >= 150 && freq21.play.digMax === 1
  && freq21.mood.gap[0] >= 260 && freq21.mood.first[0] >= 90
  && freq21.toys.visit <= 0.2 && freq21.toys.log >= 200 && freq21.lure.chance <= 0.45 && freq21.lure.log >= 200 && freq21.music <= 0.36
  && freq21.combo[0] >= 12 && freq21.bottle[0] >= 260 && freq21.visit.every[0] >= 230 && freq21.visit.first[0] >= 70 && freq21.visit.say >= 4
  && freq21.gadget >= 30 && freq21.show.cd >= 150 && freq21.show.every >= 0.6 && freq21.show.bub[0] >= 3.4
  && freq21.meteor >= 30 && freq21.meteor <= 70
  && freq21.traits.curious.lure > 1.3 && freq21.traits.curious.toy > 1.3 && freq21.traits.curious.decor > 1.3
  && freq21.traits.playful.trick > 1.4 && freq21.traits.playful.bond > 1.2
  && freq21.help.habit && freq21.help.traits && freq21.help.freq,
  JSON.stringify(freq21));

// ════════════════════════════════════════════════════════════════════════════
// 2.2：外观随机（花色 / 花纹 / 鳍型 / 体型 / 公母二态）与孟德尔遗传
// ════════════════════════════════════════════════════════════════════════════

// ── 基因表、显性顺序、表型与文字
const genes22 = await page.evaluate(() => {
  const t = window.__tank, G = t.fishSys.genetics, gcfg = t.geneCfg, acfg = t.appearCfg, out = {};
  out.cfg = {
    loci: Object.keys(gcfg).join(','),
    counts: ['color', 'pattern', 'fin', 'body'].map((k) => gcfg[k].alleles.length).join(','),
    weights: ['color', 'pattern', 'fin', 'body'].map((k) => +gcfg[k].alleles.reduce((s, a) => s + a.w, 0).toFixed(3)).join(','),
    alleles: ['color', 'pattern', 'fin', 'body'].map((k) => gcfg[k].alleles.map((a) => a.id).join('')).join(','),
    tips: ['color', 'pattern', 'fin', 'body'].every((k) => gcfg[k].name && gcfg[k].tip && gcfg[k].alleles.every((a) => a.name && a.tip)),
    dimorphic: acfg.DIMORPHIC.slice().sort().join(','), finMid: acfg.FIN_MID, bodyMid: acfg.BODY_MID, sex: [acfg.SEX.X, acfg.SEX.Y].join(','),
  };
  const koi = t.species.find((s) => s.id === 'koi'), betta = t.species.find((s) => s.id === 'betta');
  // 存档格式：字符串 / 对象 / 数组都能读，一对等位总把显性排在前面
  const p1 = G.parseGenotype('WC|OP|fF|Bb|YX', betta);
  const p2 = G.parseGenotype({ c: ['C', 'W'], p: ['B', 'O'], f: ['f', 'F'], b: ['b', 'B'], s: 'XY' }, koi);
  const p3 = G.parseGenotype(['WS', 'GB', 'FF', 'bb', 'XX'], betta);
  const p4 = G.parseGenotype('CWPOfFBb', koi);
  out.parse = { p1: G.genotypeStr(p1), p2: G.genotypeStr(p2), p3: G.genotypeStr(p3), p4: G.genotypeStr(p4), koiS: p2.s || null, def: G.genotypeStr(G.defaultGenotype()), bad: G.parseGenotype('nope', koi), junk: G.parseGenotype({ c: 'XZ', p: '??', f: 'qq', b: '' }, koi) && G.genotypeStr(G.parseGenotype({ c: 'XZ', p: '??', f: 'qq', b: '' }, koi)) };
  const ph = (g) => { const x = G.phenotypeOf(G.parseGenotype(g, betta)); return [x.color, x.pattern, x.fin, x.body, x.sex || '-'].join('/'); };
  out.pheno = {
    ws: ph({ c: 'WS', p: 'GB', f: 'Ff', b: 'Bb' }), cc: ph({ c: 'CC', p: 'PP', f: 'FF', b: 'BB' }),
    ss: ph({ c: 'SS', p: 'TG', f: 'ff', b: 'bb' }), xs: ph({ c: 'CW', p: 'PO', f: 'Ff', b: 'Bb', s: 'XX' }),
  };
  out.names = {
    koiC: G.appearText(koi, G.parseGenotype({ c: 'WS', p: 'OB', f: 'FF', b: 'bb' }, koi)),
    bettaM: G.appearText(betta, G.parseGenotype({ c: 'CW', p: 'PP', f: 'Ff', b: 'Bb', s: 'XY' }, betta)),
    bettaF: G.appearText(betta, G.parseGenotype({ c: 'CW', p: 'PP', f: 'Ff', b: 'Bb', s: 'XX' }, betta)),
    koiGenes: G.genesText(koi, G.parseGenotype('CWPOfFBb', koi)),
    bettaGenes: G.genesText(betta, G.parseGenotype('CW|PO|Ff|Bb|XY', betta)),
    dim: ['betta', 'guppy', 'phoenix', 'mandarin', 'lion', 'koi', 'neon', 'ray'].map((id) => `${id}:${G.dimorphic(id)}`).join(','),
  };
  return out;
});
check('2.2 four loci of appearance genes with allele tables, dominance order and phenotype names',
  genes22.cfg.loci === 'color,pattern,fin,body' && genes22.cfg.counts === '6,6,2,2' && genes22.cfg.weights === '1,1,1,1'
  && genes22.cfg.alleles === 'CWKMDS,POBITG,Ff,Bb' && genes22.cfg.tips
  && genes22.cfg.dimorphic === 'betta,guppy,lion,mandarin,phoenix' && genes22.cfg.finMid === '标准' && genes22.cfg.bodyMid === '匀称' && genes22.cfg.sex === '小母鱼,小公鱼'
  && genes22.parse.p1 === 'CW|PO|Ff|Bb|XY' && genes22.parse.p2 === 'CW|OB|Ff|Bb' && genes22.parse.p2 && genes22.parse.koiS === null
  && genes22.parse.p3 === 'WS|BG|FF|bb|XX' && genes22.parse.p4 === 'CW|PO|Ff|Bb' && genes22.parse.def === 'CC|PP|Ff|Bb'
  && genes22.parse.bad === null && genes22.parse.junk === 'CC|PP|Ff|Bb'
  && genes22.pheno.ws === 'W/B/mid/mid/-' && genes22.pheno.cc === 'C/P/big/round/-'
  && genes22.pheno.ss === 'S/T/small/slim/-' && genes22.pheno.xs === 'C/P/mid/mid/f'
  && genes22.names.koiC === '暖霞 · 波点 · 大尾大帆 · 修长' && genes22.names.bettaM === '小公鱼 · 原色 · 原花纹 · 标准 · 匀称' && genes22.names.bettaF === '小母鱼 · 原色 · 原花纹 · 标准 · 匀称'
  && genes22.names.koiGenes === '花色 CW · 花纹 PO · 鳍型 Ff · 体型 Bb' && genes22.names.bettaGenes === '花色 CW · 花纹 PO · 鳍型 Ff · 体型 Bb · 公母 XY'
  && genes22.names.dim === 'betta:true,guppy:true,phoenix:true,mandarin:true,lion:true,koi:false,neon:false,ray:false',
  JSON.stringify(genes22));

// ── 孟德尔分离比：3:1（复等位显性）、1:2:1（不完全显性）、1:1（公母）、自由组合
const mendel22 = await page.evaluate(() => {
  const t = window.__tank, G = t.fishSys.genetics, real = Math.random;
  const koi = t.species.find((s) => s.id === 'koi'), betta = t.species.find((s) => s.id === 'betta');
  let sd = 20260222;
  Math.random = () => { sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0; return sd / 4294967296; };
  const count = (n, sp, ga, gb) => {
    const c = { c: {}, p: {}, f: {}, b: {}, s: {} };
    for (let i = 0; i < n; i++) {
      const g = G.mendelGenotype(ga, gb, sp), ph = G.phenotypeOf(g);
      c.c[ph.color] = (c.c[ph.color] || 0) + 1; c.p[ph.pattern] = (c.p[ph.pattern] || 0) + 1;
      c.f[ph.fin] = (c.f[ph.fin] || 0) + 1; c.b[ph.body] = (c.b[ph.body] || 0) + 1;
      if (ph.sex) c.s[ph.sex] = (c.s[ph.sex] || 0) + 1;
      if (ph.color === 'W' && ph.pattern === 'O') c.wo = (c.wo || 0) + 1;
    }
    return c;
  };
  const N = 4000;
  const a = count(N, koi, { c: 'WS', p: 'OB', f: 'Ff', b: 'Bb' }, { c: 'WS', p: 'OB', f: 'Ff', b: 'Bb' });
  const b = count(N, betta, { c: 'CC', p: 'PP', f: 'FF', b: 'BB', s: 'XY' }, { c: 'CC', p: 'PP', f: 'FF', b: 'BB', s: 'XX' });
  const c1 = count(1000, koi, { c: 'WS', p: 'PP', f: 'Ff', b: 'Bb' }, { c: 'SS', p: 'PP', f: 'Ff', b: 'Bb' });
  // 纯合子只给一种配子
  const h = G.mendelGenotype({ c: 'WW', p: 'OO', f: 'FF', b: 'bb' }, { c: 'WW', p: 'OO', f: 'FF', b: 'bb' }, koi);
  Math.random = real;
  const r = (o, k) => +(o[k] / N).toFixed(3);
  return {
    color: { W: r(a.c, 'W'), S: r(a.c, 'S'), n: Object.keys(a.c).length },
    pattern: { O: r(a.p, 'O'), B: r(a.p, 'B'), n: Object.keys(a.p).length },
    fin: { big: r(a.f, 'big'), mid: r(a.f, 'mid'), small: r(a.f, 'small') },
    body: { round: r(a.b, 'round'), mid: r(a.b, 'mid'), slim: r(a.b, 'slim') },
    sex: { m: r(b.s, 'm'), f: r(b.s, 'f') }, koiSex: Object.keys(a.s).length,
    joint: r(a, 'wo'),
    cross: { W: +(c1.c.W / 1000).toFixed(3), S: +(c1.c.S / 1000).toFixed(3) },
    homo: G.genotypeStr(h),
  };
});
check('2.2 Mendel holds: dominant 3:1, incomplete 1:2:1, sex 1:1, loci assort independently and pure lines breed true',
  Math.abs(mendel22.color.W - 0.75) < 0.03 && Math.abs(mendel22.color.S - 0.25) < 0.03 && mendel22.color.n === 2
  && Math.abs(mendel22.pattern.O - 0.75) < 0.03 && Math.abs(mendel22.pattern.B - 0.25) < 0.03 && mendel22.pattern.n === 2
  && Math.abs(mendel22.fin.big - 0.25) < 0.03 && Math.abs(mendel22.fin.mid - 0.5) < 0.03 && Math.abs(mendel22.fin.small - 0.25) < 0.03
  && Math.abs(mendel22.body.round - 0.25) < 0.03 && Math.abs(mendel22.body.mid - 0.5) < 0.03 && Math.abs(mendel22.body.slim - 0.25) < 0.03
  && Math.abs(mendel22.sex.m - 0.5) < 0.04 && Math.abs(mendel22.sex.f - 0.5) < 0.04 && mendel22.koiSex === 0
  && Math.abs(mendel22.joint - 0.5625) < 0.035
  && Math.abs(mendel22.cross.W - 0.5) < 0.05 && Math.abs(mendel22.cross.S - 0.5) < 0.05
  && mendel22.homo === 'WW|OO|FF|bb',
  JSON.stringify(mendel22));

// ── 每条鱼的外观：配色、花纹 shader、鳍型 / 体型几何、公母二态、野生分布、存读档与旧存档 / 旧蛋
const appear22 = await page.evaluate(() => {
  const t = window.__tank, G = t.fishSys.genetics, out = {};
  const env = { food: [], decor: [], attractor: { active: false }, chasers: 0, leader: null, camera: t.camera };
  const saved = t.fish.slice();
  const add = (sp, o = {}) => t.addFish(sp, { x: 0, y: 3, z: 0, gr: 999, instant: true, aff: 0, sat: 100, ...o });
  t.fish.length = 0;
  const koi = t.species.find((s) => s.id === 'koi'), betta = t.species.find((s) => s.id === 'betta');
  const a = add('koi', { g: { c: 'WS', p: 'OB', f: 'FF', b: 'bb' } });
  const a2 = add('koi', { g: { c: 'WS', p: 'OB', f: 'FF', b: 'bb' } });
  const d = add('koi', { g: { c: 'SS', p: 'GB', f: 'ff', b: 'BB' } });
  const e = add('koi', { g: { c: 'CC', p: 'PP', f: 'Ff', b: 'Bb' } });
  out.koi = {
    g: G.genotypeStr(a.g), ph: a.ph, shape: a.shape, pat: a.mat.uniforms.uPat.value, cols: a.cols, base: a.baseCols,
    appear: t.fishSys.appearance(a), genes: t.fishSys.geneText(a),
    sameGeo: a.mesh.geometry === a2.mesh.geometry, diffGeo: a.mesh.geometry !== d.mesh.geometry,
    dg: G.genotypeStr(d.g), dph: d.ph, dshape: d.shape, dpat: d.mat.uniforms.uPat.value,
    eg: G.genotypeStr(e.g), eShape: e.shape, ePat: e.mat.uniforms.uPat.value, eCols: e.cols.join(), spCols: koi.cols.join(),
    palW: G.paletteFor(koi, G.parseGenotype({ c: 'WS', p: 'PP', f: 'Ff', b: 'Bb' }, koi)).join(),
    palS: G.paletteFor(koi, G.parseGenotype({ c: 'SS', p: 'PP', f: 'Ff', b: 'Bb' }, koi)).join(),
    swap: [koi.cols[1], koi.cols[0], koi.cols[2]].join(),
  };
  // 公母二态：同样的鳍型 / 体型基因，公鱼鳍尾更大、颜色更艳，母鱼更圆润柔和
  const m = add('betta', { g: { c: 'CW', p: 'PP', f: 'Ff', b: 'Bb', s: 'XY' } });
  const f0 = add('betta', { g: { c: 'CW', p: 'PP', f: 'Ff', b: 'Bb', s: 'XX' } });
  const m2 = add('betta', { g: { c: 'CC', p: 'PP', f: 'Ff', b: 'Bb', s: 'XY' } });
  const f2 = add('betta', { g: { c: 'CC', p: 'PP', f: 'Ff', b: 'Bb', s: 'XX' } });
  const hsl = (f) => { const h = {}; f.mat.uniforms.uColA.value.getHSL(h); return { s: +h.s.toFixed(3), l: +h.l.toFixed(3) }; };
  out.betta = {
    mShape: m.shape, fShape: f0.shape, mAppear: t.fishSys.appearance(m), fAppear: t.fishSys.appearance(f0),
    mGenes: t.fishSys.geneText(m), geomDiff: m.mesh.geometry !== f0.mesh.geometry,
    mHsl: hsl(m2), fHsl: hsl(f2), mCols: m2.cols.join(), fCols: f2.cols.join(),
  };
  // 花纹只作用于鱼形 / 刺豚 / 海马 / 灯笼鱼；鳐鱼、水母、机械体保持原纹路
  const ray = add('ray', { g: { c: 'CC', p: 'GG', f: 'Ff', b: 'Bb' } });
  const jelly = add('jelly', { g: { c: 'CC', p: 'TT', f: 'Ff', b: 'Bb' } });
  const crab = add('mech-crab', { g: { c: 'CC', p: 'BB', f: 'Ff', b: 'Bb' } });
  const puffer = add('puffer', { g: { c: 'CC', p: 'OO', f: 'Ff', b: 'Bb' } });
  const sea = add('seahorse', { g: { c: 'CC', p: 'II', f: 'Ff', b: 'Bb' } });
  const ang = add('angler', { g: { c: 'CC', p: 'GG', f: 'Ff', b: 'Bb' } });
  out.pat = {
    ray: [ray.mat.uniforms.uPat.value, t.fishSys.appearance(ray)].join('|'), jelly: [jelly.mat.uniforms.uPat.value, t.fishSys.appearance(jelly)].join('|'),
    crab: [crab.mat.uniforms.uPat.value, t.fishSys.appearance(crab)].join('|'),
    puffer: puffer.mat.uniforms.uPat.value, sea: sea.mat.uniforms.uPat.value, ang: ang.mat.uniforms.uPat.value, koiP: e.mat.uniforms.uPat.value,
  };
  // 野生基因型：同一颗种子稳定，不同种子能抽到各种花色；花色符合显性比例，二态鱼种公母约一半一半
  const g1 = G.rollGenotypeFrom(koi, 0.371), g2 = G.rollGenotypeFrom(koi, 0.371), g3 = G.rollGenotypeFrom(koi, 0.372);
  const cK = {}; let koiS = 0;
  for (let i = 0; i < 3000; i++) {
    const g = G.rollGenotypeFrom(koi, (i + 0.5) / 3000), ph = G.phenotypeOf(g);
    cK[ph.color] = (cK[ph.color] || 0) + 1; if (g.s) koiS++;
  }
  const dS = { XX: 0, XY: 0 };
  for (let i = 0; i < 1000; i++) dS[G.rollGenotypeFrom(betta, (i + 0.5) / 1000).s]++;
  out.wild = {
    det: G.genotypeStr(g1) === G.genotypeStr(g2), diff: G.genotypeStr(g1) !== G.genotypeStr(g3),
    color: Object.fromEntries(Object.entries(cK).map(([k, v]) => [k, +(v / 3000).toFixed(3)])), koiS, dS,
  };
  // 存档：g 与 sd 存下来，读回去基因型 / 配色 / 外形 / 花纹都不变
  const ser = t.fishSys.serialize().find((o) => o.id === a.id);
  t.fishSys.load([ser]);
  const back = t.fish[t.fish.length - 1];
  out.save = {
    g: ser.g, sd: ser.sd, hasCols: Array.isArray(ser.cols), serCols: (ser.cols || []).join(),
    backG: G.genotypeStr(back.g), backCols: back.cols.join(), backShape: back.shape, backPat: back.mat.uniforms.uPat.value, backPh: back.ph,
    mseedDiff: Math.abs(back.mseed - a.mseed), fitSame: Math.abs(back.fit - a.fit) < 1e-9,
  };
  // 旧存档：只有 cols 的鱼按颜色补基因、外观保持原样；没有 cols 的鱼用默认基因型；没有 g 的斗鱼按 id 稳定定公母
  const oldCols = ['#c060ff', '#33d6ff', '#141030'];
  t.fishSys.load([
    { id: 'oldu1', sp: 'koi', name: '老鱼', x: 0, y: 2, z: 0, len: 1.1, gr: 30, aff: 20, sat: 70, tr: 'lively', cols: oldCols },
    { id: 'oldu2', sp: 'koi', name: '老鱼二', x: 0.5, y: 2, z: 0.5, len: 1.0, gr: 30, aff: 20, sat: 70 },
    { id: 'oldu3', sp: 'betta', name: '老斗鱼', x: 1, y: 2, z: 0, len: 0.6, gr: 30, aff: 20, sat: 70 },
  ]);
  const of1 = t.fish.find((x) => x.id === 'oldu1'), of2 = t.fish.find((x) => x.id === 'oldu2'), of3 = t.fish.find((x) => x.id === 'oldu3');
  out.old = {
    raw: oldCols.join(),
    g1: G.genotypeStr(of1.g), cols1: of1.baseCols.join(), shown1: of1.cols.join(), homo1: of1.g.c[0] === of1.g.c[1],
    g2: G.genotypeStr(of2.g), cols2: of2.baseCols.join(), spCols: koi.cols.join(), shape2: of2.shape,
    g3: G.genotypeStr(of3.g), sexId: G.sexFromId('oldu3'), sex3: of3.g.s, shape3: of3.shape,
  };
  // 旧蛋没有 g：从蛋的颜色反推花色，颜色保持蛋的颜色
  t.fishSys.loadEggs([]);
  t.fishSys.loadEggs([{ id: 'eggo1', x: 0, z: 0, t: 0, sp: 'koi', gen: 2, cols: koi.cols.slice(), a: 'none', b: 'none' }]);
  t.fishSys.update(1 / 30, 0, env);
  const babyOld = t.fish[t.fish.length - 1];
  out.oldEgg = { g: G.genotypeStr(babyOld.g), cols: babyOld.baseCols.join(), want: koi.cols.join(), sp: babyOld.sp.id };
  // 新蛋：带 g 与颜色；读档后孵化基因不变
  t.fishSys.loadEggs([]);
  const egg = t.layEgg(a, d);
  const ee = t.fishSys.serializeEggs()[0];
  out.egg = { g: ee.g, eggG: G.genotypeStr(egg.g), cols: ee.cols.join(), want: G.paletteFor(koi, egg.g).join(), a: egg.a === a.id && egg.b === d.id };
  egg.t = 0;
  t.fishSys.update(1 / 30, 0, env);
  const baby = t.fish[t.fish.length - 1];
  out.eggHatch = { g: G.genotypeStr(baby.g), same: G.genotypeStr(baby.g) === G.genotypeStr(G.parseGenotype(egg.g, baby.sp)), cols: baby.baseCols.join() === egg.cols.join(), gen: baby.gen, parents: baby.parents };
  // 鱼卡：外观 / 基因 / 有伙伴时的后代预测
  const pa = add('koi', { g: { c: 'WS', p: 'OB', f: 'Ff', b: 'Bb' } }), pb = add('koi', { g: { c: 'WS', p: 'OB', f: 'Ff', b: 'Bb' } });
  pa.name = '小斑'; pb.name = '小花';
  pa.bond = pb.id; pb.bond = pa.id; pa.partner = pb; pb.partner = pa;
  const draw = t.composer.render; t.composer.render = () => {};
  t.select(pa); t.frame(0.25);
  const tr = document.getElementById('iTrait');
  out.card = {
    text: tr.textContent, rows: tr.querySelectorAll('.tl').length, mdl: tr.querySelectorAll('.mdl').length,
    lines: [...tr.querySelectorAll('.mdl div')].map((x) => x.textContent).join(' | '),
    preview: t.fishSys.breedPreview(pa, pb),
  };
  t.select(null); t.composer.render = draw;
  t.fishSys.loadEggs([]);
  for (const f of t.fish.slice()) t.fishSys.remove(f);
  t.fish.length = 0; for (const f of saved) t.fish.push(f);
  return out;
});
check('2.2 every fish gets random colours, a pattern id, a fin/body shape with its own cached mesh, and the five dimorphic species show males bigger and brighter',
  appear22.koi.g === 'WS|OB|FF|bb' && JSON.stringify(appear22.koi.ph) === JSON.stringify({ color: 'W', pattern: 'O', fin: 'big', body: 'slim', sex: null })
  && appear22.koi.shape.tail === 1.16 && appear22.koi.shape.fin === 1.16 && appear22.koi.shape.bulk === 0.9
  && appear22.koi.pat === 31 && appear22.koi.cols.join() !== appear22.koi.spCols && appear22.koi.cols.join() === appear22.koi.base.join()
  && appear22.koi.appear === '暖霞 · 波点 · 大尾大帆 · 修长' && /花色 WS/.test(appear22.koi.genes) && /体型 bb/.test(appear22.koi.genes)
  && appear22.koi.sameGeo && appear22.koi.diffGeo
  && appear22.koi.dg === 'SS|BG|ff|BB' && appear22.koi.dph.fin === 'small' && appear22.koi.dph.body === 'round' && appear22.koi.dshape.tail === 0.84 && appear22.koi.dshape.fin === 0.84 && appear22.koi.dshape.bulk === 1.1 && appear22.koi.dpat === 32
  && appear22.koi.eg === 'CC|PP|Ff|Bb' && appear22.koi.eShape.tail === 1 && appear22.koi.eShape.fin === 1 && appear22.koi.eShape.bulk === 1 && appear22.koi.ePat === 2 && appear22.koi.eCols === appear22.koi.spCols
  && appear22.koi.palW !== appear22.koi.spCols && appear22.koi.palS === appear22.koi.swap
  && appear22.betta.mShape.tail === 1.15 && appear22.betta.mShape.fin === 1.12 && appear22.betta.mShape.bulk === 0.97
  && appear22.betta.fShape.tail === 0.87 && appear22.betta.fShape.fin === 0.9 && appear22.betta.fShape.bulk === 1.05
  && appear22.betta.mAppear.startsWith('小公鱼 · ') && appear22.betta.fAppear.startsWith('小母鱼 · ') && /公母 XY/.test(appear22.betta.mGenes)
  && appear22.betta.geomDiff && appear22.betta.mHsl.s > appear22.betta.fHsl.s && appear22.betta.mHsl.l > appear22.betta.fHsl.l && appear22.betta.mCols !== appear22.betta.fCols
  && appear22.pat.ray === '6|原色 · 标准 · 匀称' && appear22.pat.jelly === '3|原色 · 标准 · 匀称' && appear22.pat.crab === '11|原色 · 标准 · 匀称'
  && appear22.pat.puffer === 31 && appear22.pat.sea === 33 && appear22.pat.ang === 35 && appear22.pat.koiP === 2,
  JSON.stringify({ koi: appear22.koi, betta: appear22.betta, pat: appear22.pat }));

check('2.2 wild fish roll varied genotypes from their own seed (no extra dice), recessive colours stay rare, and dimorphic fish are half male half female',
  appear22.wild.det && appear22.wild.diff && appear22.wild.koiS === 0
  && Math.abs(appear22.wild.dS.XX - 500) < 60 && Math.abs(appear22.wild.dS.XY - 500) < 60
  && Math.abs(appear22.wild.color.C - 0.422) < 0.05 && Math.abs(appear22.wild.color.W - 0.23) < 0.05 && Math.abs(appear22.wild.color.K - 0.17) < 0.05
  && Math.abs(appear22.wild.color.M - 0.114) < 0.04 && Math.abs(appear22.wild.color.D - 0.046) < 0.03 && appear22.wild.color.S > 0.004 && appear22.wild.color.S < 0.034,
  JSON.stringify(appear22.wild));

check('2.2 genes, colours and shape survive a save and load, while old saves and old eggs fill in genes from their colours without changing how they look',
  appear22.save.g === 'WS|OB|FF|bb' && typeof appear22.save.sd === 'number' && appear22.save.hasCols && appear22.save.serCols === appear22.koi.cols.join()
  && appear22.save.backG === 'WS|OB|FF|bb' && appear22.save.backCols === appear22.koi.cols.join() && JSON.stringify(appear22.save.backShape) === JSON.stringify(appear22.koi.shape)
  && appear22.save.backPat === 31 && JSON.stringify(appear22.save.backPh) === JSON.stringify(appear22.koi.ph) && appear22.save.mseedDiff < 1e-4 && appear22.save.fitSame
  && appear22.old.homo1 && /^[CWKMDS]{2}\|PP\|Ff\|Bb$/.test(appear22.old.g1) && appear22.old.cols1 === appear22.old.raw && appear22.old.shown1 === appear22.old.raw
  && appear22.old.g2 === 'CC|PP|Ff|Bb' && appear22.old.cols2 === appear22.old.spCols && appear22.old.shape2.tail === 1 && appear22.old.shape2.fin === 1 && appear22.old.shape2.bulk === 1
  && appear22.old.sex3 === appear22.old.sexId && /^(XX|XY)$/.test(appear22.old.g3.slice(-2)) && appear22.old.shape3.tail !== 1
  && appear22.oldEgg.g === 'CC|PP|Ff|Bb' && appear22.oldEgg.sp === 'koi' && appear22.oldEgg.cols === appear22.oldEgg.want
  && appear22.egg.g === appear22.egg.eggG && appear22.egg.cols === appear22.egg.want && appear22.egg.a
  && appear22.eggHatch.g === appear22.egg.g && appear22.eggHatch.same && appear22.eggHatch.cols && appear22.eggHatch.gen === 2 && Array.isArray(appear22.eggHatch.parents) && appear22.eggHatch.parents.length === 2,
  JSON.stringify({ save: appear22.save, old: appear22.old, oldEgg: appear22.oldEgg, egg: appear22.egg, eggHatch: appear22.eggHatch }));

check('2.2 the fish card shows 外观 and 基因 rows, and a bonded pair gets a Mendel 后代预测 block',
  /外观/.test(appear22.card.text) && /暖霞 · 波点 · 标准 · 匀称/.test(appear22.card.text) && /基因/.test(appear22.card.text)
  && /花色 WS/.test(appear22.card.text) && /后代预测（和 小花）/.test(appear22.card.text) && appear22.card.rows >= 8 && appear22.card.mdl === 1
  && /暖霞 75% · 换彩 25%/.test(appear22.card.lines) && /波点 75% · 环带 25%/.test(appear22.card.lines)
  && /标准 50% · 大尾大帆 25% · 小尾短帆 25%/.test(appear22.card.lines) && /匀称 50% · 圆润 25% · 修长 25%/.test(appear22.card.lines)
  && appear22.card.preview.length === 4 && appear22.card.preview[0].k === '花色' && appear22.card.preview[0].v === '暖霞 75% · 换彩 25%'
  && appear22.card.preview[1].v === '波点 75% · 环带 25%' && appear22.card.preview[2].v === '标准 50% · 大尾大帆 25% · 小尾短帆 25%' && appear22.card.preview[3].v === '匀称 50% · 圆润 25% · 修长 25%',
  JSON.stringify(appear22.card));

const help22 = await page.evaluate(() => {
  const h = document.getElementById('help').textContent || '';
  return { help: /2\.5 新增/.test(h) && /写实物种/.test(h) && /2\.4 新增/.test(h) && /3D 模型/.test(h) && /2\.3 调整/.test(h) && /2\.2 外观与孟德尔遗传/.test(h) && /波点/.test(h) && /环带/.test(h) && /斜纹/.test(h) && /星点/.test(h) && /渐变/.test(h) && /换彩/.test(h) && /小公鱼/.test(h) && /小母鱼/.test(h) && /孟德尔/.test(h) && /不完全显性/.test(h) };
});
check('2.2 the help explains the appearance genes and Mendel breeding (and the 2.5 realistic species)', help22.help, JSON.stringify(help22));

// ════════════════════════════════════════════════════════════════════════════
// 2.5: collecting all 35 classic species unlocks 35 realistic species
// (11 sea fish, 8 freshwater fish, 4 snails, 4 bivalves, 4 arthropods, 4 amphibians)
// ════════════════════════════════════════════════════════════════════════════
const r25 = await page.evaluate(() => {
  const t = window.__tank;
  t.newGame();
  const sp = t.species, classic = sp.filter((s) => !s.real), real = sp.filter((s) => s.real);
  const rar = (arr) => [0, 1, 2].map((r) => arr.filter((s) => s.rarity === r).length);
  const groups = {}; for (const s of real) groups[s.group] = (groups[s.group] || 0) + 1;
  const d = t.codexData();
  return {
    total: sp.length, classic: classic.length, real: real.length,
    classicRar: rar(classic), realRar: rar(real),
    groups, groupN: Object.keys(groups).length, kinds: [...new Set(real.map((s) => s.kind))].sort((a, b) => a - b),
    ids: new Set(sp.map((s) => s.id)).size,
    classicIds: t.classicIds.length, realIds: t.realIds.length, lastClassic: t.classicIds[t.classicIds.length - 1],
    classicHead: t.classicIds.slice(0, 15).join(','),
    realAllHaveGroup: real.every((s) => typeof s.group === 'string' && s.group.length > 0 && s.pat >= 40),
    locked: {
      realOpen: t.realOpen(), allClassic: t.allClassicGot(), flag: t.state.realUnlocked, snap: t.snapshot().realUnlocked,
      offers: t.state.offers.length, offerReal: t.state.offers.filter((o) => !!sp.find((s) => s.id === o.sp).real).length,
      classicGot: d.classicGot, classicTotal: d.classicTotal, realGot: d.realGot, realTotal: d.realTotal, unlocked: d.realUnlocked,
      spTotal: d.sp.length, sets: d.sets.length, setIds: d.sets.map((s) => s.id).join(','), hasReal: d.sp.some((x) => x.real),
      classicInData: d.sp.filter((x) => !x.real).length,
    },
  };
});
check('2.5 the catalogue grows to 70 species: the 35 classic ones unchanged, 35 realistic ones across six groups appended',
  r25.total === 70 && r25.classic === 35 && r25.real === 35 && r25.ids === 70
  && r25.classicRar.join() === '12,12,11' && r25.realRar.join() === '13,11,11'
  && r25.groupN === 6 && r25.groups['海鱼'] === 11 && r25.groups['淡水鱼'] === 8 && r25.groups['螺'] === 4 && r25.groups['贝类'] === 4
  && r25.groups['节肢动物'] === 4 && r25.groups['两栖动物'] === 4 && r25.kinds.join() === '9,10,11,12,13,14,15' && r25.realAllHaveGroup
  && r25.classicIds === 35 && r25.realIds === 35 && r25.lastClassic === 'aurora'
  && r25.classicHead === 'neon,gold,koi,jelly,eel,betta,clown,puffer,ray,shark,flying,angel,seahorse,dragon,angler'
  && !r25.locked.realOpen && !r25.locked.allClassic && !r25.locked.flag && r25.locked.snap === undefined && !r25.locked.unlocked
  && r25.locked.offers === 3 && r25.locked.offerReal === 0 && r25.locked.classicGot === 1 && r25.locked.classicTotal === 35
  && r25.locked.realGot === 0 && r25.locked.realTotal === 35 && !r25.locked.hasReal && r25.locked.classicInData === 35
  && r25.locked.spTotal === 35 && r25.locked.sets === 6 && r25.locked.setIds === 'sp0,sp1,sp2,decor,mut,combo',
  JSON.stringify(r25));

await page.click('#modes [data-mode="fish"]');
await sleep(200);
const palLock = await page.evaluate(() => ({
  mode: window.__tank.state.mode,
  fish: [...document.querySelectorAll('#palette [data-fish]')].map((b) => b.dataset.fish),
  tabs: [...document.querySelectorAll('#palette [data-paltab]')].map((b) => b.dataset.paltab),
}));
check('2.5 before the unlock the palette only lists the 12 classic ordinary fish and has no realistic tab',
  palLock.mode === 'fish' && palLock.fish.length === 12 && palLock.fish.includes('guppy') && !palLock.fish.includes('tang') && palLock.tabs.length === 0, JSON.stringify(palLock));

await page.click('#btnCodex');
await sleep(250);
const cxLock25 = await page.evaluate(() => ({
  segs: [...document.querySelectorAll('#codex .sec > span')].map((s) => s.textContent).join(','),
  cards: document.querySelectorAll('#codex .cx-card').length,
  real: document.querySelectorAll('#codex .rar.rreal').length,
  sets: document.querySelectorAll('#codex .cxset').length,
  setNames: [...document.querySelectorAll('#codex .cxset b')].map((b) => b.textContent).join(','),
  spoiler: /写实/.test(document.getElementById('codex').textContent),
  lock: document.querySelectorAll('#codex .cxlock').length,
}));
check('2.5 before the unlock the realistic codex is not pre-unlocked at all: no group, no cards, no sets, no spoilers',
  cxLock25.segs === '鱼种,装饰,变异,装饰组合' && !cxLock25.spoiler && cxLock25.lock === 0
  && cxLock25.cards === 65 && cxLock25.real === 0 && cxLock25.sets === 6 && !/写实/.test(cxLock25.setNames) && !/全图鉴/.test(cxLock25.setNames),
  JSON.stringify(cxLock25));
await page.keyboard.press('Escape');
await sleep(150);

// 再多收集几种经典鱼也不会提前解锁：只有把 35 种全部集齐才开
const stillLocked = await page.evaluate(() => {
  const t = window.__tank, out = {};
  for (const id of t.classicIds.slice(0, 20)) if (!t.state.codex.sp[id]) t.discover('sp', id, true);
  const d = t.codexData();
  out.got = d.classicGot; out.open = t.realOpen(); out.flag = t.state.realUnlocked; out.hasReal = d.sp.some((x) => x.real); out.sets = d.sets.length;
  // 34 种（只差最后一种）也仍然锁着
  for (const id of t.classicIds.slice(20, -1)) if (!t.state.codex.sp[id]) t.discover('sp', id, true);
  const d2 = t.codexData();
  out.near = { got: d2.classicGot, open: t.realOpen(), flag: t.state.realUnlocked, hasReal: d2.sp.some((x) => x.real), sets: d2.sets.length, spTotal: d2.sp.length };
  return out;
});
check('2.5 collecting 20 or even 34 of the 35 classic fish still keeps the realistic codex locked',
  stillLocked.got === 20 && !stillLocked.open && !stillLocked.flag && !stillLocked.hasReal && stillLocked.sets === 6
  && stillLocked.near.got === 34 && !stillLocked.near.open && !stillLocked.near.flag && !stillLocked.near.hasReal && stillLocked.near.sets === 6 && stillLocked.near.spTotal === 35,
  JSON.stringify(stillLocked));

const lockPlace0 = await page.evaluate(() => {
  const t = window.__tank;
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.state.pickFish = 'tang';
  return { fish: t.fish.length, coins: t.state.coins };
});
await page.mouse.click(480, 330);
await sleep(300);
const lockPlace1 = await page.evaluate(() => ({ fish: window.__tank.fish.length, coins: window.__tank.state.coins, toast: document.getElementById('toast').textContent }));
check('2.5 a realistic fish cannot be placed into the tank before the unlock',
  lockPlace1.fish === 0 && lockPlace1.coins === lockPlace0.coins && /集齐 35 种经典鱼后解锁写实物种/.test(lockPlace1.toast),
  JSON.stringify({ lockPlace0, lockPlace1 }));

const bottleLock = await page.evaluate(() => {
  const t = window.__tank, real = Math.random;
  try {
    Math.random = () => 0.1;
    t.bottleClear(); t.bottleNow();
    const n0 = t.fish.length;
    t.openBottle();
    const f = t.fish[t.fish.length - 1];
    return { added: t.fish.length - n0, sp: f.sp.id, real: !!f.sp.real, rarity: f.sp.rarity };
  } finally { Math.random = real; }
});
check('2.5 before the unlock a bottle never hands out a realistic species', bottleLock.added === 1 && !bottleLock.real && bottleLock.rarity === 2, JSON.stringify(bottleLock));

const unlock25 = await page.evaluate(() => {
  const t = window.__tank, out = {};
  const last = t.classicIds[t.classicIds.length - 1];
  const c0 = t.state.coins;
  for (const id of t.classicIds.slice(0, -1)) if (!t.state.codex.sp[id]) t.discover('sp', id, true);
  out.loop = {
    got: t.classicIds.filter((id) => t.state.codex.sp[id]).length, open: t.realOpen(), flag: t.state.realUnlocked,
    sets: Object.keys(t.state.codexSets).sort().join(','), offers: t.state.offers.length,
  };
  const c1 = t.state.coins;
  out.last = { id: last, ret: t.discover('sp', last, false), delta: t.state.coins - c1 };
  const sp = t.species;
  out.after = {
    open: t.realOpen(), flag: t.state.realUnlocked, snap: t.snapshot().realUnlocked === true,
    toast: document.getElementById('toast').textContent,
    offers: t.state.offers.map((o) => { const s = sp.find((x) => x.id === o.sp); return (s.real ? 'R' : 'C') + s.rarity; }).join(','),
    sets: Object.keys(t.state.codexSets).sort().join(','),
    classicGot: t.codexData().classicGot, realGot: t.codexData().realGot, realTotal: t.codexData().realTotal,
    log: t.state.log.map((e) => e.s).join('|'),
  };
  return out;
});
check('2.5 discovering the 35th classic species unlocks the realistic ones: +200 coins, two extra shop offers, a toast and a diary line',
  unlock25.last.id === 'aurora' && unlock25.last.ret === true
  && unlock25.loop.got === 34 && unlock25.loop.open === false && unlock25.loop.flag === false && unlock25.loop.sets === 'sp0,sp1' && unlock25.loop.offers === 3
  && unlock25.last.delta === 150 + 200 + 200
  && unlock25.after.open && unlock25.after.flag && unlock25.after.snap
  && /图鉴解锁：极光燕鱼 \+150 金币/.test(unlock25.after.toast) && /集齐「史诗鱼种集齐」\+200/.test(unlock25.after.toast)
  && /解锁 35 种写实物种/.test(unlock25.after.toast) && /\+200 金币/.test(unlock25.after.toast)
  && /^C0,C1,C[12],R1,R[12]$/.test(unlock25.after.offers)
  && unlock25.after.sets === 'sp0,sp1,sp2' && unlock25.after.classicGot === 35 && unlock25.after.realGot === 0 && unlock25.after.realTotal === 35
  && /解锁了 35 种写实物种/.test(unlock25.after.log),
  JSON.stringify(unlock25));

const pal2 = await page.evaluate(() => ({
  tabs: [...document.querySelectorAll('#palette [data-paltab]')].map((b) => b.dataset.paltab).join(','),
  on: (document.querySelector('#palette [data-paltab].on') || {}).dataset ? document.querySelector('#palette [data-paltab].on').dataset.paltab : '',
  fish: [...document.querySelectorAll('#palette [data-fish]')].map((b) => b.dataset.fish),
}));
check('2.5 after the unlock the palette gains a classic / realistic tab switcher',
  pal2.tabs === 'classic,real' && pal2.on === 'classic' && pal2.fish.length === 12 && !pal2.fish.includes('tang'), JSON.stringify(pal2));
await page.click('#palette [data-paltab="real"]');
await sleep(200);
const pal3 = await page.evaluate(() => ({
  on: document.querySelector('#palette [data-paltab].on').dataset.paltab,
  fish: [...document.querySelectorAll('#palette [data-fish]')].map((b) => b.dataset.fish),
  coins: [...document.querySelectorAll('#palette [data-fish] .coin')].map((c) => Number(c.textContent)),
}));
check('2.5 the realistic tab lists the 13 realistic ordinary species with their own prices',
  pal3.on === 'real' && pal3.fish.join() === 'tang,yelltang,butterfly,sardine,zebra,molly,platy,cory,ramshorn,trumpet,mussel,clam,cherry'
  && pal3.coins.length === 13 && pal3.coins.every((n) => n > 0), JSON.stringify(pal3));

await page.click('#palette [data-fish="tang"]');
await sleep(120);
const pickTang = await page.evaluate(() => ({ pick: window.__tank.state.pickFish, on: (document.querySelector('#palette [data-fish].on') || {}).dataset ? document.querySelector('#palette [data-fish].on').dataset.fish : '' }));
await page.evaluate(() => { const t = window.__tank, g = t.goals; for (const it of g.describe().items) if (!it.done) g.bump(it.kind, 99); g.checkAch({ fish: t.fish.length, decor: t.decor.length }); });
const cPlace0 = await page.evaluate(() => window.__tank.state.coins);
await page.mouse.click(480, 330);
await sleep(350);
const placeReal = await page.evaluate(() => {
  const t = window.__tank, f = t.fish[t.fish.length - 1];
  return { fish: t.fish.length, sp: f.sp.id, real: !!f.sp.real, uFin: !!f.mat.uniforms.uFinCol, uEye: !!f.mat.uniforms.uEyeCol, coins: t.state.coins, got: t.codexData().realGot, sel: t.state.sel === f, toast: document.getElementById('toast').textContent };
});
check('2.5 a realistic ordinary fish can be put in from the realistic tab, uses the realistic material and pays its 20-coin codex reward',
  pickTang.pick === 'tang' && pickTang.on === 'tang' && placeReal.fish === 2 && placeReal.sp === 'tang' && placeReal.real
  && placeReal.uFin && placeReal.uEye && placeReal.sel && placeReal.got === 1 && placeReal.coins === cPlace0 - 55 + 20
  && /图鉴解锁：蓝倒吊 \+20 金币/.test(placeReal.toast),
  JSON.stringify({ pickTang, cPlace0, placeReal }));

await page.click('#btnCodex');
await sleep(350);
const cxReal = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('#codex .cx-card')];
  const secs = [...document.querySelectorAll('#codex .sec')].map((s) => ({ name: s.querySelector('span').textContent, em: (s.querySelector('em') || {}).textContent || '' }));
  return {
    secs: secs.map((s) => s.name).join(','),
    spSec: (secs.find((s) => s.name === '鱼种') || {}).em || '',
    realEm: (secs.find((s) => s.name === '写实物种') || {}).em || '',
    cards: cards.length, realCards: cards.filter((c) => c.querySelector('.rar.rreal')).length,
    rars: document.querySelectorAll('#codex .rar.rreal').length,
    lock: document.querySelectorAll('#codex .cxlock').length, sets: document.querySelectorAll('#codex .cxset').length,
    setNames: [...document.querySelectorAll('#codex .cxset b')].map((b) => b.textContent).join(','),
  };
});
check('2.5 after the unlock the codex shows 35 realistic cards with the 写实 badge, the 写实 sets and no lock note',
  cxReal.secs === '鱼种,写实物种,装饰,变异,装饰组合' && cxReal.spSec === '35/35' && cxReal.realEm === '1/35'
  && cxReal.cards === 100 && cxReal.realCards === 35 && cxReal.rars === 35 && cxReal.lock === 0 && cxReal.sets === 11
  && /写实普通集齐/.test(cxReal.setNames) && /写实稀有集齐/.test(cxReal.setNames) && /写实史诗集齐/.test(cxReal.setNames) && /写实图鉴集齐/.test(cxReal.setNames) && /全图鉴/.test(cxReal.setNames),
  JSON.stringify(cxReal));
await page.click('#codex .cx-card[data-id="tang"]');
await sleep(250);
const bigReal = await page.evaluate(() => {
  const el = document.getElementById('cxBig');
  return { open: el.classList.contains('show'), name: document.getElementById('cxBigName').textContent, meta: (el.querySelector('.cxbmeta') || {}).textContent || '', how: (el.querySelector('.cxbhow') || {}).textContent || '', text: (el.querySelector('.cxbtext') || {}).textContent || '' };
});
check('2.5 a realistic codex card opens a big plate with its group and its realistic hint',
  bigReal.open && bigReal.name === '蓝倒吊' && /写实/.test(bigReal.meta) && /海鱼/.test(bigReal.meta) && /鱼种/.test(bigReal.meta) && /写实/.test(bigReal.how) && bigReal.text.length > 6, JSON.stringify(bigReal));
await page.keyboard.press('Escape');
await sleep(120);
await page.keyboard.press('Escape');
await sleep(150);

const bottleReal = await page.evaluate(() => {
  const t = window.__tank, real = Math.random;
  t.bottleClear(); t.bottleNow();
  const n0 = t.fish.length, r0 = t.codexData().realGot;
  try {
    Math.random = () => 0.1;                         // 彩蛋鱼 → 史诗 → 写实池（55%）→ 池中第 2 种（金枪鱼）
    const ok = t.openBottle();
    const f = t.fish[t.fish.length - 1];
    return { ok, added: t.fish.length - n0, sp: f.sp.id, real: !!f.sp.real, rarity: f.sp.rarity, mut: f.mut || null, gotDelta: t.codexData().realGot - r0, toast: document.getElementById('toast').textContent };
  } finally { Math.random = real; }
});
check('2.5 after the unlock a bottle can hand out a realistic species and pays its realistic codex reward',
  bottleReal.ok && bottleReal.added === 1 && bottleReal.sp === 'tuna' && bottleReal.real && bottleReal.rarity === 2
  && bottleReal.gotDelta === 1 && /漂流瓶里游出/.test(bottleReal.toast), JSON.stringify(bottleReal));

const realBreed = await page.evaluate(() => {
  const t = window.__tank, real = Math.random;
  const env = { food: [], decor: [], attractor: { active: false }, idle: { active: false }, poke: { active: false }, chasers: 0, leader: null, camera: t.camera };
  t.select(null);
  for (const g of t.fish.slice()) t.fishSys.remove(g);
  t.fishSys.loadEggs([]);
  const a = t.addFish('tang', { gr: 999, instant: true, aff: 60, sat: 90, tr: 'glutton', x: 0, y: 2.4, z: 0 });
  const b = t.addFish('tang', { gr: 999, instant: true, aff: 60, sat: 90, tr: 'glutton', x: 0.6, y: 2.4, z: 0 });
  const aAdult = t.fishSys.canBreed(a) && t.fishSys.canBreed(b);  // 产卵后会有冷却，先记下成鱼可繁殖
  const egg = t.layEgg(a, b);
  const out = { eggSp: egg.sp, eggGen: egg.gen, eggG: t.fishSys.genetics.genotypeStr(egg.g), eggCols: egg.cols.length, aAdult };
  let baby = null;
  try {
    Math.random = () => 0.5;
    egg.t = 0;
    t.fishSys.update(1 / 30, 0, env);
    baby = t.fish[t.fish.length - 1];
  } finally { Math.random = real; }
  out.hatch = baby ? { sp: baby.sp.id, real: !!baby.sp.real, gen: baby.gen, g: t.fishSys.genetics.genotypeStr(baby.g), eye: !!baby.mat.uniforms.uEyeCol, fin: !!baby.mat.uniforms.uFinCol, parents: (baby.parents || []).length, eggs: t.eggs.length, mut: baby.mut || null } : null;
  const ghost = t.addFish('tuna', { gr: 999, instant: true, mut: 'ghost', x: 1, y: 2.4, z: 0 });
  out.mut = { ghost: ghost.mat.uniforms.uGhost.value, alpha: ghost.mat.uniforms.uAlpha.value, transparent: ghost.mat.transparent, depthWrite: ghost.mat.depthWrite, iris: ghost.mat.uniforms.uIris.value, eye: !!ghost.mat.uniforms.uEyeCol, fin: !!ghost.mat.uniforms.uFinCol };
  ghost.mut = null;
  const base = t.sellPrice(ghost);
  ghost.mut = 'ghost';
  out.mutSell = t.sellPrice(ghost) / base;
  return out;
});
check('2.5 realistic fish breed with Mendel inheritance, hatch into realistic babies and keep the realistic shader under mutations',
  realBreed.eggSp === 'tang' && realBreed.eggGen === 2 && realBreed.eggG.split('|').length === 4 && realBreed.eggCols === 3 && realBreed.aAdult
  && realBreed.hatch && realBreed.hatch.sp === 'tang' && realBreed.hatch.real && realBreed.hatch.gen === 2 && realBreed.hatch.g.split('|').length === 4
  && realBreed.hatch.eye && realBreed.hatch.fin && realBreed.hatch.parents === 2 && realBreed.hatch.eggs === 0 && realBreed.hatch.mut === null
  && realBreed.mut.ghost === 1 && Math.abs(realBreed.mut.alpha - 0.45) < 1e-6 && realBreed.mut.transparent && !realBreed.mut.depthWrite && realBreed.mut.iris === 0 && realBreed.mut.eye && realBreed.mut.fin
  && Math.abs(realBreed.mutSell - 2) < 1e-6,
  JSON.stringify(realBreed));

const save25 = await page.evaluate(() => {
  const t = window.__tank;
  const snap = JSON.parse(JSON.stringify(t.snapshot()));
  const out = { snapUnlocked: snap.realUnlocked === true, sets: Object.keys(snap.codexSets).sort().join(','), coins: snap.coins, realGot: t.codexData().realGot };
  t.newGame();
  out.fresh = { open: t.realOpen(), flag: t.state.realUnlocked, coins: t.state.coins };
  t.applySave(snap);
  out.loaded = {
    open: t.realOpen(), flag: t.state.realUnlocked, coins: t.state.coins, realGot: t.codexData().realGot,
    offers: t.state.offers.map((o) => { const s = t.species.find((x) => x.id === o.sp); return (s.real ? 'R' : 'C') + s.rarity; }).join(','),
    fish: t.fish.map((f) => f.sp.id).join(','), sets: Object.keys(t.state.codexSets).sort().join(','),
  };
  // 旧存档：已集齐 35 种经典鱼，但没有 realUnlocked 字段，也没领过写实解锁奖励
  const legacy = JSON.parse(JSON.stringify(snap));
  delete legacy.realUnlocked;
  legacy.coins = 500; legacy.offers = []; legacy.offerDay = '';
  legacy.codexSets = { sp0: 1, sp1: 1, sp2: 1 };
  t.newGame();
  t.applySave(legacy);
  out.legacy = {
    open: t.realOpen(), flag: t.state.realUnlocked, snap: t.snapshot().realUnlocked === true,
    coins: t.state.coins, offers: t.state.offers.length,
    offerReal: t.state.offers.filter((o) => !!t.species.find((s) => s.id === o.sp).real).length,
    log: t.state.log.map((e) => e.s).join('|'), sets: Object.keys(t.state.codexSets).sort().join(','),
  };
  return out;
});
check('2.5 the unlock flag survives a save and load, and an old save with all 35 classic fish unlocks silently once with the 200-coin reward',
  save25.snapUnlocked && save25.sets === 'sp0,sp1,sp2' && save25.realGot === 2
  && save25.fresh.open === false && save25.fresh.flag === false && save25.fresh.coins === 60
  && save25.loaded.open && save25.loaded.flag && save25.loaded.coins === save25.coins && save25.loaded.realGot === save25.realGot
  && /^C0,C1,C[12],R1,R[12]$/.test(save25.loaded.offers)
  && /tang/.test(save25.loaded.fish) && /tuna/.test(save25.loaded.fish) && save25.loaded.sets === 'sp0,sp1,sp2'
  && save25.legacy.open && save25.legacy.flag && save25.legacy.snap && save25.legacy.coins === 700
  && save25.legacy.offers === 5 && save25.legacy.offerReal === 2 && /解锁了 35 种写实物种/.test(save25.legacy.log) && save25.legacy.sets === 'sp0,sp1,sp2',
  JSON.stringify(save25));

check('no console errors', errors.length === 0, errors.slice(0, 5).join(' | '));
console.log(results.every(Boolean) ? 'ALL PASS' : 'SOME FAILED');
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]);
process.exit(results.every(Boolean) ? 0 : 1);
