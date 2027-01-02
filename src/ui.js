// HUD: title bar, mode bar, palette, info card, settings, toasts. The module only
// renders DOM and forwards user intent through callbacks; state lives in main.js.
import { MODES, THEMES, LIMITS, ECON, PHOTO } from './world.js';
import { SPECIES } from './fish.js';
import { DECOR, effectText, unlockText } from './decor.js';
import { host } from './host.js';

// Touch devices have no wheel and no keyboard, so the page grows its own buttons for the
// shortcuts and swaps the mode hints. The Android shell tags its user agent so the
// browser-only fullscreen button can be hidden there.
const mq = (q) => (typeof matchMedia === 'function' ? matchMedia(q).matches : false);
export const IS_TOUCH = mq('(pointer: coarse)') || (navigator.maxTouchPoints > 0 && !mq('(any-pointer: fine)'));
export const IS_APP = /CyberTankApp/.test(navigator.userAgent || '');

const ICON = {
  view: '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  feed: '<svg viewBox="0 0 24 24"><circle cx="12" cy="6" r="2"/><circle cx="6.5" cy="14" r="2"/><circle cx="17" cy="13" r="2"/><circle cx="11" cy="19.5" r="1.6"/></svg>',
  fish: '<svg viewBox="0 0 24 24"><path d="M2 12c3.5-5 9.5-6 14-3l5-3.5v13L16 15c-4.5 3-10.5 2-14-3z"/><circle cx="7.5" cy="11" r=".8"/></svg>',
  decor: '<svg viewBox="0 0 24 24"><path d="M12 2l6 7.5L12 22 6 9.5z"/><path d="M6 9.5h12M12 2v20"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.4a4.2 4.2 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20z"/></svg>',
};
const GLYPH = { kelp: '♣', coral: '✿', crystal: '◆', server: '▤', slab: '▮', vent: '◎', arch: '∩', shell: '◐', ruin: '▦', treasure: '▣', ufo: '◉', portal: '◯', duck: '🦆', ball: '⬤', music: '♪',
  duckball: '🦆', bubblekelp: '❀', goldruin: '✧', beamgate: '⌁', holoshell: '❍', serverlab: '▤', crystalruin: '✸', archmusic: '♫' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function createUI(cb) {
  const $ = (id) => document.getElementById(id);
  if (host.isHost) document.body.classList.add('host');
  if (IS_TOUCH) document.body.classList.add('touch');
  if (IS_APP) document.body.classList.add('app');
  let mode = 'view', pickFish = SPECIES[0].id, pickDecor = DECOR[0].id, infoKey = '', toastTimer = 0, settings = {}, coins = 0;
  let palTab = 'classic', counts = {};                 // 2.5 放鱼列表的「经典 / 写实」分页与各鱼种数量
  const RAR = (r) => ECON.RARITY_NAME[r] || ECON.RARITY_NAME[0];
  const realOpen = () => !!(codexData && codexData.realUnlocked);

  // ── mode bar
  const modeBtns = MODES.map((m, i) => {
    const b = document.createElement('button');
    b.dataset.mode = m.id; b.title = `${m.name}（${i + 1}）`;
    b.innerHTML = `<kbd>${i + 1}</kbd>${ICON[m.id]}<span>${m.name}</span>`;
    b.addEventListener('click', () => cb.mode(m.id));
    $('modes').appendChild(b);
    return b;
  });

  // ── palette: what you can put in the tank right now, with its price
  function renderPalette() {
    const el = $('palette');
    if (mode === 'fish') {
      const open = realOpen();
      if (palTab === 'real' && !open) palTab = 'classic';
      const tabs = open ? `<div class="paltab"><button data-paltab="classic" class="${palTab === 'classic' ? 'on' : ''}">经典</button><button data-paltab="real" class="${palTab === 'real' ? 'on' : ''}">写实</button></div>` : '';
      const list = SPECIES.filter((s) => s.rarity === 0 && (palTab === 'real') === !!s.real);
      const tip = palTab === 'real' ? '写实普通种可以直接放养 · 写实稀有和史诗出现在鱼店今日特供和漂流瓶里' : '稀有和史诗鱼种只出现在「鱼店」的今日特供里';
      el.innerHTML = '<h4>选择鱼种</h4>' + tabs + list.map((s) => `<button class="pick${s.id === pickFish ? ' on' : ''}${coins < s.price ? ' poor' : ''}" data-fish="${s.id}"><i class="sw" style="background:linear-gradient(135deg,${s.cols[0]},${s.cols[1]})"></i><span class="tx"><b>${s.name}</b><small>${s.tip}</small></span><span class="ct" data-ct="${s.id}">${counts[s.id] ? '×' + counts[s.id] : ''}</span><span class="coin">${s.price}</span></button>`).join('') + `<div class="sub">${tip}</div>`;
    } else if (mode === 'decor') {
      const sc = cb.scenes ? cb.scenes() : [];
      const scenesHtml = sc.length ? `<div class="scenes">${sc.map((s) => `<div class="sc${s.on ? ' on' : ''}" style="--c:${esc(s.color)}" title="${esc(s.tip)}"><i></i><b>${esc(s.name)}</b><em>${s.count}/${s.need}</em><small>${esc(s.tip)}</small></div>`).join('')}</div>` : '';
      el.innerHTML = '<h4>选择装饰</h4>' + DECOR.map((d) => `<button class="pick${d.id === pickDecor ? ' on' : ''}${coins < d.price ? ' poor' : ''}" data-decor="${d.id}"><i class="sw" style="background:${d.palette[0]}">${GLYPH[d.id] || '◇'}</i><span class="tx"><b>${d.name}</b><small>${d.tip}</small><small class="fx">${effectText(d.effect)}${d.surface ? ' · 只漂在水面' : ''}${d.id === 'music' ? ' · 点一下会奏旋律' : ''}${d.unlock ? ` · ${unlockText(d.unlock)}` : ''}</small></span><span class="coin">${d.price}</span></button>`).join('') + scenesHtml;
    }
  }
  $('palette').addEventListener('click', (e) => {
    const t = e.target.closest('[data-paltab]'), f = e.target.closest('[data-fish]'), d = e.target.closest('[data-decor]');
    if (t) { palTab = t.dataset.paltab; sfxTick(); renderPalette(); return; }
    if (f) { pickFish = f.dataset.fish; cb.pickFish(pickFish); sfxTick(); renderPalette(); }
    if (d) { pickDecor = d.dataset.decor; cb.pickDecor(pickDecor); sfxTick(); renderPalette(); }
  });
  const sfxTick = () => cb.sound('click');

  // ── info card
  const fishCard = (s) => `
    <div class="hd"><i class="dot" style="color:${s.cols[0]}"></i><input id="iName" maxlength="8" value="${esc(s.name)}" title="点击改名"><button class="x" data-act="deselect" title="关闭">✕</button></div>
    <div class="sub" id="iSub"></div>
    <div id="iBuff"></div>
    <div id="iTrait"></div>
    <div class="row"><label>饱食</label><div class="bar"><i id="bSat"></i></div><span id="vSat"></span></div>
    <div class="row"><label>亲密</label><div class="bar aff"><i id="bAff"></i></div><span id="vAff"></span></div>
    <div class="row"><label>成长</label><div class="bar gr"><i id="bGr"></i></div><span id="vGr"></span></div>
    <div class="btns"><button data-act="pet" id="iPet">抚摸</button><button data-act="feedOne">喂它</button><button data-act="follow" id="iFollow">跟随</button><button data-act="lead" id="iLead">领航</button><button data-act="lock" id="iLock">锁定</button><button data-act="stage" id="iStage" title="排进鱼缸剧场的节目单">上节目单</button><button data-act="sell" class="warn" data-confirm="1" data-label="卖出" id="iSell">卖出</button></div>
    <div class="sellinfo" id="iPrice"></div>`;
  const decorCard = (s) => `
    <div class="hd"><i class="dot" style="color:${s.def.palette[s.color % s.def.palette.length]}"></i><b>${s.def.name}</b><button class="x" data-act="deselect" title="关闭">✕</button></div>
    <div class="sub" id="iSub">${s.def.tip}</div>
    <div id="iBuff"></div>
    <div class="btns">${s.def.id === 'music' ? '<button data-act="band" id="iBand" title="编一段 4 行 × 8 拍的小合奏">水族乐队</button>' : ''}<button data-act="rotL" title="逆时针（Q）">⟲</button><button data-act="rotR" title="顺时针（E）">⟳</button><button data-act="smaller" title="缩小">－</button><button data-act="bigger" title="放大">＋</button><button data-act="recolor">换色</button><button data-act="sellDecor" class="warn" data-confirm="1" data-label="卖出" id="iSellD">卖出</button></div>`;

  // destructive buttons need a second click within three seconds
  function armed(btn) {
    if (btn.dataset.armed) { delete btn.dataset.armed; btn.classList.remove('armed'); btn.textContent = btn.dataset.label; return true; }
    btn.dataset.armed = '1'; btn.classList.add('armed'); btn.textContent = '确认？';
    setTimeout(() => { if (btn.isConnected && btn.dataset.armed) { delete btn.dataset.armed; btn.classList.remove('armed'); btn.textContent = btn.dataset.label; } }, 3000);
    return false;
  }
  const runAct = (btn) => { const a = btn.dataset.act; if (btn.dataset.confirm && !armed(btn)) return; cb.act(a); };

  $('info').addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) { sfxTick(); runAct(b); } });
  $('info').addEventListener('change', (e) => { if (e.target.id === 'iName') cb.rename(e.target.value); });
  $('info').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });

  function setInfo(sel) {
    const el = $('info');
    if (!sel) { el.classList.remove('show'); infoKey = ''; return; }
    const key = sel.kind + ':' + sel.id;
    if (key !== infoKey) { infoKey = key; el.innerHTML = sel.kind === 'fish' ? fishCard(sel) : decorCard(sel); }
    el.classList.add('show');
  }

  // The trait block is a set of labelled rows instead of one wrapped paragraph, so the eye can
  // find 性格 / 阶段 / 繁殖 at a glance. The stage sentence arrives as "幼鱼：…", so split it.
  const tl = (k, v, sub) => `<div class="tl"><i>${k}</i><span>${esc(v)}${sub ? `<em>${esc(sub)}</em>` : ''}</span></div>`;
  const splitStage = (s) => { const i = String(s).indexOf('：'); return i > 0 ? [s.slice(0, i), s.slice(i + 1)] : [s, '']; };

  function updateInfo(d) {
    if (!d) return;
    const txt = (id, v) => { const n = $(id); if (n) n.textContent = v; };
    const wid = (id, v) => { const n = $(id); if (n) n.style.width = v + '%'; };
    const html = (id, h) => { const n = $(id); if (n && n.innerHTML !== h) n.innerHTML = h; };
    txt('iBuff', d.buff || '');
    // the price is written only while the button is not waiting for its confirming click
    const sell = (id) => { const b = $(id); if (b && !b.dataset.armed) html(id, `卖出 <b class="coin">${d.price}</b>`); };
    if (d.kind === 'fish') {
      txt('iSub', `${d.spName} · ${d.stage}${d.gen > 1 ? ` · 第 ${d.gen} 代` : ''}${d.mut ? ` · ${d.mut}` : ''}`);
      wid('bSat', d.sat); txt('vSat', Math.round(d.sat) + '%');
      wid('bAff', d.aff); txt('vAff', d.level);
      wid('bGr', d.gr); txt('vGr', Math.round(d.gr) + '%');
      const [stage, stageTip] = splitStage(d.ability);
      const rows = [tl('性格', d.trait, d.traitTip), tl('习性', d.habit, d.habitTip), tl('游速', d.speed, d.speedTip)];
      if (d.appear) rows.push(tl('外观', d.appear));
      if (d.genes) rows.push(tl('基因', d.genes));
      if (d.fav) rows.push(tl('心头好', d.fav, d.favHere ? '就在缸里，会更常去找它玩' : '缸里还没有，摆上它会多去找它玩'));
      if (d.bond) rows.push(tl('伙伴', d.bond, `默契 ${'★'.repeat(d.bondLv)}${'☆'.repeat(3 - d.bondLv)}`));
      if (d.parents) rows.push(tl('父母', d.parents.join(' × ')));
      if (d.kids) rows.push(tl('子女', `${d.kids} 条`));
      rows.push(tl('把戏', d.trick || '还没学会', d.trickTip));
      rows.push(tl('阶段', stage, stageTip), tl('繁殖', d.breed));
      if (d.mendel) {                              // 2.2 孟德尔遗传：和伙伴的后代外观预测
        rows.push(`<div class="mdl"><b>后代预测（和 ${esc(d.mendel.partner)}）</b>${d.mendel.lines.map((l) => `<div><i>${esc(l.k)}</i><span>${esc(l.v)}</span></div>`).join('')}</div>`);
      }
      html('iTrait', rows.join(''));
      const stb = $('iStage');
      if (stb) {
        stb.classList.toggle('on', !!d.onStage);
        stb.textContent = d.onStage ? '下节目单' : '上节目单';
        stb.title = d.onStage ? `节目单第 ${d.stageIdx} 位：点一下从节目单上下来` : (d.trick ? '排进剧场节目单，表演时按顺序轮流上台' : '学会小把戏后才能上节目单');
      }
      txt('iPrice', d.priceParts);
      const pb = $('iPet');
      if (pb) {                                   // the cooldown is shown, so a refused pet never looks like a bug
        const cd = d.petCd > 0.05 ? d.petCd : 0;
        pb.disabled = cd > 0;
        pb.textContent = cd > 0 ? `抚摸 ${cd.toFixed(1)}s` : '抚摸';
        pb.style.setProperty('--cd', `${Math.round((1 - cd / d.petCdMax) * 100)}%`);
      }
      const fb = $('iFollow');
      if (fb) { fb.classList.toggle('on', !!d.follow); fb.textContent = d.follow ? '取消跟随' : '跟随'; }
      const lb = $('iLead');
      if (lb) { lb.classList.toggle('on', !!d.lead); lb.disabled = !d.canLead; lb.textContent = d.lead ? '取消领航' : '领航'; lb.title = d.canLead ? '让小鱼跟着它长大' : '长大成鱼后才能当领航鱼'; }
      const kbb = $('iLock');
      if (kbb) { kbb.classList.toggle('on', !!d.locked); kbb.textContent = d.locked ? '已锁定' : '锁定'; kbb.title = d.locked ? '已锁定：不会被误卖，点一下解锁' : '锁定这条鱼，避免误卖'; }
      const sl = $('iSell');
      if (sl && !d.locked) { sl.disabled = false; sl.title = ''; }
      else if (sl) { sl.disabled = true; sl.title = '已锁定，先在左边解锁才能卖出'; }
      sell('iSell');
    } else sell('iSellD');
  }

  // ── settings
  function renderSettings() {
    const seg = (k, opts) => `<div class="seg">${opts.map(([v, label]) => `<button data-k="${k}" data-v="${v}" class="${String(settings[k]) === String(v) ? 'on' : ''}">${label}</button>`).join('')}</div>`;
    const sv = cb.saveState ? cb.saveState() : { backupAt: 0, broken: false };
    const when = sv.backupAt ? new Date(sv.backupAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    const vol = Math.round((Number.isFinite(+settings.soundVol) ? +settings.soundVol : 0.7) * 100);
    const tk = cb.tankState ? cb.tankState() : null;
    const tankGrp = tk ? `<div class="grp"><label>鱼缸</label><div class="tankinfo">现在是 <b>${tk.name}</b> · ${tk.size.join(' × ')}<br>最多 ${tk.fish} 条鱼 · ${tk.decor} 件装饰${tk.next ? `<br>下一缸 <b>${tk.next.name}</b> · ${tk.next.size.join(' × ')} · 最多 ${tk.next.fish} 条鱼 / ${tk.next.decor} 件装饰` : '<br>已经是最大的缸了'}</div></div>` : '';
    const upBtn = tk && tk.next ? `<button data-act="upgradeTank" data-confirm="1" data-label="升级鱼缸 · ${tk.next.price}">升级鱼缸 · ${tk.next.price}</button>` : '';
    const kb = sv.size ? (sv.size / 1024).toFixed(1) : '0.0';
    // 关于只写版本号、图鉴进度和存档大小；不写各版本游戏内容的说明文字
    const about = `<div class="grp"><label>关于</label><div class="tankinfo" id="setAbout">赛博鱼缸 <b>v${esc(sv.version || '2.5')}</b> · 图鉴 鱼 ${sv.spGot ?? 0}/${sv.spTotal ?? 0} · 装饰 ${sv.decorGot ?? 0}/${sv.decorTotal ?? 0} · 变异 ${sv.mutGot ?? 0}/${sv.mutTotal ?? 0} · 组合 ${sv.comboGot ?? 0}/${sv.comboTotal ?? 0}<br>存档 ${kb} KB${sv.backupAt ? ` · 上次备份 ${when}` : ''}</div></div>`;
    $('settings').innerHTML = `
      <div class="hd"><b>设置</b><button class="x" data-act="closeSet" title="关闭">✕</button></div>
      <div class="grp"><label>主题</label>${seg('theme', Object.entries(THEMES).map(([k, t]) => [k, t.name]))}</div>
      <div class="grp"><label>夜晚</label>${seg('night', [['auto', '自动'], ['on', '开'], ['off', '关']])}</div>
      <div class="grp"><label>辉光</label>${seg('bloom', [[true, '开'], [false, '关']])}</div>
      <div class="grp"><label>声音</label>${seg('sound', [[true, '开'], [false, '关']])}</div>
      <div class="grp"><label>音量</label><input id="setVol" class="vol" type="range" min="0" max="100" step="5" value="${vol}" aria-label="音量"><span id="setVolV" class="volv">${vol}%</span></div>
      <div class="grp"><label>环境音</label>${seg('ambient', [[true, '开'], [false, '关']])}</div>
      <div class="grp"><label>自动喂食</label>${seg('autoFeed', [[true, '开'], [false, '关']])}</div>
      <div class="grp"><label>画质</label>${seg('quality', [['high', '高'], ['low', '省电']])}</div>
      ${tankGrp}
      <div class="btns"><button data-act="help">操作说明</button>${upBtn}<button data-act="diary">鱼缸日报</button><button data-act="export">导出存档</button><button data-act="import">导入存档</button><button data-act="restore"${sv.backupAt ? '' : ' disabled'} title="${sv.backupAt ? `回到 ${when} 的鱼缸` : '还没有备份：导入存档或重置鱼缸时会自动留一份'}">恢复上一版</button>${sv.broken ? '<button data-act="broken">损坏的存档</button>' : ''}<button data-act="reset" class="warn" data-confirm="1" data-label="重置鱼缸">重置鱼缸</button></div>
      ${about}`;
  }
  $('settings').addEventListener('input', (e) => {
    if (e.target.id !== 'setVol') return;
    const v = Math.max(0, Math.min(100, Math.round(+e.target.value || 0)));
    const lab = $('setVolV'); if (lab) lab.textContent = v + '%';
    settings.soundVol = v / 100;                       // 只更新数值；主进程只调音量，不重画面板
    cb.setting('soundVol', settings.soundVol);
  });
  $('settings').addEventListener('click', (e) => {
    const k = e.target.closest('[data-k]'), a = e.target.closest('[data-act]');
    if (k) { const v = k.dataset.v; settings[k.dataset.k] = v === 'true' ? true : v === 'false' ? false : v; sfxTick(); cb.setting(k.dataset.k, settings[k.dataset.k]); renderSettings(); }
    if (a) { sfxTick(); runAct(a); }
  });

  // ── goals, roster, shop, codex and the save dialog
  let goalsData = null, rosterRows = [], rosterSort = 'sat', dlgCb = null, dlgCancel = null, shopData = null, codexData = null, hintText = '';
  let bandInfo = null, huntNow = null;
  const PANELS = ['settings', 'goals', 'roster', 'shop', 'codex', 'diary', 'band'];

  function renderGoals() {
    if (!goalsData) return;
    const d = goalsData, h = cb.huntInfo ? cb.huntInfo() : huntNow;
    $('goals').innerHTML = `
      <div class="hd"><b>今日目标</b><button class="x" title="关闭">✕</button></div>
      <div class="sub">${d.day} · 已完成 ${d.done}/${d.items.length}${d.streak ? ` · 连续 ${d.streak} 天` : ''}</div>
      <div class="hintline"><i>下一步</i><span>${esc(hintText)}</span></div>
      ${d.items.map((it) => `<div class="gitem${it.done ? ' done' : ''}"><b>${it.done ? '✓ ' : ''}${esc(it.text)}</b><div class="bar"><i style="width:${Math.round(100 * it.progress / it.target)}%"></i></div><span>${it.progress}/${it.target}</span></div>`).join('')}
      <div class="sec">小游戏</div>
      <div class="hunt${h ? ' on' : ''}">
        <div class="tx">${h ? `<b>寻宝中：${esc(h.text)}</b><small>点中它就算找到 · 已经找到 ${h.hunts || 0} 次 · 点错不扣任何东西</small>` : '<b>鱼缸寻宝</b><small>缸里会指定一条鱼，点中它得 8 金币 · 点错不扣任何东西</small>'}</div>
        <button data-act="hunt" id="goalsHunt">${h ? '不找了' : '开始寻宝'}</button>
      </div>
      <div class="sec">里程碑</div>
      ${d.ach.map((a) => `<div class="ach${a.got ? ' got' : ''}"><i>${a.got ? '★' : '·'}</i><b>${a.name}</b><span>${a.desc}</span></div>`).join('')}`;
  }

  const SORTS = [['sat', '饱食'], ['aff', '亲密'], ['gr', '成长'], ['name', '名字']];
  const sortRows = (rows) => [...rows].sort((a, b) => (rosterSort === 'name' ? a.name.localeCompare(b.name, 'zh') : a[rosterSort] - b[rosterSort]));
  const rosterRow = (r) => `<button class="rrow${r.sel ? ' on' : ''}" data-id="${r.id}" title="${esc(r.name)} · ${r.spName} · ${r.level} · 卖出 ${r.price} 金币${r.locked ? ' · 已锁定' : ''}"><i class="dot" style="color:${r.color}"></i><b>${esc(r.name)}</b><small>${esc(r.trait)}${r.gen > 1 ? ` · ${r.gen}代` : ''}${r.mut ? ` · ${esc(r.mut)}` : ''}${r.locked ? ' · 已锁' : ''}</small><span class="mini"><i style="width:${Math.round(r.sat)}%"></i></span><span class="mini aff"><i style="width:${Math.round(r.aff)}%"></i></span><span class="mini gr"><i style="width:${Math.round(r.gr)}%"></i></span></button>`;
  let rosterOrder = [];

  // The rows are rebuilt only when the set of fish or the sort order changes. Bars move every
  // second, and replacing the buttons that often makes a click land on a row that was swapped
  // out underneath the pointer.
  function renderRoster(rebuild) {
    const byId = new Map(rosterRows.map((r) => [r.id, r]));
    const stale = rebuild || rosterRows.length !== rosterOrder.length || rosterOrder.some((id) => !byId.has(id));
    if (stale) {
      rosterOrder = sortRows(rosterRows).map((r) => r.id);
      $('roster').innerHTML = `
      <div class="hd"><b>鱼的名册</b><button class="x" title="关闭">✕</button></div>
      <div class="grp"><label>排序</label><div class="seg">${SORTS.map(([k, label]) => `<button data-sort="${k}" class="${k === rosterSort ? 'on' : ''}">${label}</button>`).join('')}</div></div>
      <div class="sub">条形依次是饱食 · 亲密 · 成长，点一条鱼镜头会跟着它</div>
      ${rosterOrder.length ? rosterOrder.map((id) => rosterRow(byId.get(id))).join('') : '<div class="sub">鱼缸里还没有鱼</div>'}`;
      return;
    }
    for (const id of rosterOrder) {
      const r = byId.get(id), el = $('roster').querySelector(`[data-id="${id}"]`);
      if (!el) continue;
      el.classList.toggle('on', !!r.sel);
      const bars = el.querySelectorAll('.mini i');
      if (bars[0]) bars[0].style.width = Math.round(r.sat) + '%';
      if (bars[1]) bars[1].style.width = Math.round(r.aff) + '%';
      if (bars[2]) bars[2].style.width = Math.round(r.gr) + '%';
    }
  }

  // The fish shop: three daily specials, the only source of rare and epic fish. It also keeps
  // the fish you sold last, so a sale is never a mistake you cannot undo.
  let shopResetAt = 0, shopTick = 0;
  function resetText(ms) {
    if (!(ms > 0)) return '马上刷新';
    const m = Math.ceil(ms / 60000);
    return m >= 60 ? `还有 ${Math.floor(m / 60)} 小时 ${m % 60} 分刷新` : `还有 ${m} 分钟刷新`;
  }
  function renderShop() {
    if (!shopData) return;
    const d = shopData, full = d.room <= 0;
    shopResetAt = Date.now() + (Number.isFinite(d.untilReset) ? d.untilReset : 0);
    const bb = d.buyback;
    const bbHtml = bb ? `<div class="sec">刚刚卖掉的</div><button class="bbrow${d.coins < bb.price || full ? ' poor' : ''}" data-buyback="1" title="按卖出价把这条鱼原样买回来"><i class="dot" style="color:#ffd76a"></i><span class="tx"><b>买回 ${esc(bb.name)}</b><small>${esc(bb.spName)}${bb.mut ? ' · ' + esc(bb.mut) : ''}${bb.locked ? ' · 已锁' : ''} · 按原价买回，亲密和伙伴都还在</small></span><span class="coin">${bb.price}</span></button>` : '';
    $('shop').innerHTML = `
      <div class="hd"><b>鱼店</b><button class="x" title="关闭">✕</button></div>
      <div class="sub">金币 <b>${d.coins}</b> · 鱼缸还能放 ${Math.max(0, d.room)} 条 · <span id="shopReset">${resetText(d.untilReset)}</span></div>
      <div class="sec">今日特供</div>
      ${d.offers.length ? d.offers.map((o) => `<button class="offer${d.coins < o.price || full ? ' poor' : ''}" data-buy="${o.id}"><i class="dot" style="color:${o.color}"></i><span class="tx"><b>${esc(o.name)}</b><small>${RAR(o.rarity)}${o.mut ? ' · ' + esc(o.mut) : ''} · ${esc(o.tip)}</small></span><span class="coin">${o.price}</span></button>`).join('') : '<div class="sub">今天的特供卖完了，明天再来</div>'}
      ${bbHtml}
      <div class="sec">小零食</div>
      ${(d.treats || []).map((t) => `<button class="treat${t.left <= 0 ? ' sold' : d.coins < t.price ? ' poor' : ''}" data-treat="${t.id}"${t.left <= 0 ? ' disabled' : ''}><span class="tx"><b>${esc(t.name)}</b><small>${esc(t.tip)}</small></span><span class="coin">${t.left <= 0 ? '今天已买' : t.price}</span></button>`).join('')}
      <div class="sub">把鱼养大、喂熟再卖出，能赚回比买它更多的金币；孵出来的小鱼是白赚的。</div>`;
  }
  // the countdown only rewrites its own text node, so the panel is not rebuilt every second
  clearInterval(shopTick);
  shopTick = setInterval(() => {
    const n = $('shopReset');
    if (n && shopData) n.textContent = resetText(shopResetAt - Date.now());
  }, 1000);

  // The codex: each entry is a card with a preview, its rarity and a one-line description.
  // Unseen entries keep their silhouette, rarity and a ？？？ name. A toolbar filters the cards,
  // a card opens a larger plate with where to find it, and each completed set pays once.
  const rar = (r) => (r === -1 ? '<span class="rar r3">组合</span>' : `<span class="rar r${r || 0}">${RAR(r)}</span>`);
  let codexFilter = 'all', codexQuery = '', cxBig = null;
  function codexCard(x, kind) {
    const got = x.got;
    const thumb = kind === 'decor' || kind === 'combo'
      ? `<div class="thumb deco${got ? '' : ' unk'}" style="--c:${got ? esc(x.color || '#19e6ff') : '#5d6c92'}"><i>${got ? (GLYPH[x.id] || '◇') : '?'}</i></div>`
      : `<div class="thumb${got ? '' : ' unk'}">${x.img ? `<img src="${x.img}" alt="" draggable="false">` : '<i class="ph"></i>'}${got ? '' : '<i class="q">?</i>'}</div>`;
    return `<div class="cx-card${got ? ' got' : ''}" data-kind="${kind}" data-id="${esc(x.id)}">
      ${thumb}
      <div class="cx-bd">
        <div class="cx-top"><b>${got ? esc(x.name) : '？？？'}</b>${x.real ? '<span class="rar rreal">写实</span>' : ''}${rar(x.rarity)}</div>
        <p class="cx-tip">${got ? esc(x.tip) : '未发现'}</p>
      </div>
    </div>`;
  }
  const cxSetsHtml = (d) => (d.sets || []).map((s) => `<div class="cxset${s.done ? ' done' : ''}" data-set="${esc(s.id)}" title="收集进度 ${s.got}/${s.total} · 集齐奖励 ${s.reward} 金币"><i>${s.done ? '★' : '☆'}</i><b>${esc(s.name)}</b><span class="coin">${s.done ? '已领' : '+' + s.reward}</span></div>`).join('');
  function cxGroupsHtml(d) {
    if (!d) return '';
    const q = codexQuery.trim().toLowerCase();
    const keep = (x) => (codexFilter === 'all' || (codexFilter === 'got') === !!x.got)
      && (!q || (x.got ? x.name : '？？？').toLowerCase().includes(q));
    const sec = (title, list, kind) => {
      const shown = list.filter(keep);
      if (!shown.length) return '';
      const got = list.filter((x) => x.got).length;
      return `<div class="sec"><span>${title}</span><em>${got}/${list.length}</em><i class="pbar"><b style="width:${Math.round(100 * got / Math.max(1, list.length))}%"></b></i></div><div class="cgrid">${shown.map((x) => codexCard(x, kind)).join('')}</div>`;
    };
    const classic = d.sp.filter((x) => !x.real), real = d.sp.filter((x) => x.real);
    // 2.5：写实物种不预先解锁——codexData 在集齐 35 种经典鱼之前根本不给写实条目，这一栏和解锁前的锁定提示都不出现；解锁后才像经典一样分组显示
    return (sec('鱼种', classic, 'sp') + sec('写实物种', real, 'sp') + sec('装饰', d.decor, 'decor') + sec('变异', d.mut, 'mut') + sec('装饰组合', d.combo || [], 'combo')) || '<div class="sub">没有符合条件的图鉴</div>';
  }
  function renderCodex() {
    if (!codexData) return;
    const d = codexData;
    const on = (k) => (codexFilter === k ? ' on' : '');
    $('codex').innerHTML = `<div class="hd"><b>图鉴</b><button class="x" title="关闭">✕</button></div>
      <div class="cxtool">
        <div class="seg" id="cxFilter"><button data-cxf="all" class="${on('all').trim()}">全部</button><button data-cxf="got" class="${on('got').trim()}">已发现</button><button data-cxf="unk" class="${on('unk').trim()}">未发现</button></div>
        <input id="cxSearch" type="search" placeholder="搜索名字" value="${esc(codexQuery)}" maxlength="12" autocomplete="off" spellcheck="false">
      </div>
      <div id="cxsets" class="cxsets">${cxSetsHtml(d)}</div>
      <div id="codexList">${cxGroupsHtml(d)}</div>`;
  }
  function cxFind(kind, id) {
    if (!codexData) return null;
    const list = kind === 'sp' ? codexData.sp : kind === 'decor' ? codexData.decor : kind === 'combo' ? (codexData.combo || []) : codexData.mut;
    const x = (list || []).find((it) => it.id === id);
    return x ? { x, kind } : null;
  }
  function closeCxBig() {
    if (!cxBig) return;
    cxBig = null;
    const el = $('cxBig'); if (el) el.classList.remove('show');
  }
  function renderCxBig() {
    const el = $('cxBig'); if (!el) return;
    if (!cxBig) { el.classList.remove('show'); return; }
    const hit = cxFind(cxBig.kind, cxBig.id);
    if (!hit) { cxBig = null; el.classList.remove('show'); return; }
    const { x, kind } = hit, got = !!x.got;
    const art = kind === 'decor' || kind === 'combo'
      ? `<div class="bigart deco${got ? '' : ' unk'}" style="--c:${got ? esc(x.color || '#19e6ff') : '#5d6c92'}"><i>${got ? (GLYPH[x.id] || '◇') : '?'}</i></div>`
      : `<div class="bigart${got ? '' : ' unk'}">${x.img ? `<img src="${x.img}" alt="" draggable="false">` : '<i class="ph"></i>'}${got ? '' : '<i class="q">?</i>'}</div>`;
    const kindName = kind === 'sp' ? '鱼种' : kind === 'decor' ? '装饰' : kind === 'combo' ? '装饰组合' : '变异';
    $('cxBigName').textContent = got ? x.name : '？？？';
    $('cxBigBody').innerHTML = `${art}
      <div class="cxbmeta">${rar(x.rarity)}${x.real ? '<span class="rreal">写实</span>' : ''}<span>${kindName}</span>${got && x.real && x.group ? `<span>${esc(x.group)}</span>` : ''}${got && x.habit ? `<span>${esc(x.habit)}</span>` : ''}${got ? '<span>已发现</span>' : '<span class="unk">未发现</span>'}</div>
      <p class="cxbtext">${got ? esc(x.tip) : '还没发现这一条，遇到它之后这里会记下来。'}</p>
      <p class="cxbhow">怎么遇到：${esc(x.hint || '')}</p>`;
    el.classList.add('show');
  }
  function openCxBig(kind, id) { cxBig = { kind, id }; renderCxBig(); }

  // ── 2.0 水族乐队：4 行 × 8 拍的格子，点亮的拍子响
  function renderBand() {
    if (!bandInfo && cb.band) bandInfo = cb.band();
    const d = bandInfo;
    if (!d) { $('band').innerHTML = '<div class="hd"><b>水族乐队</b><button class="x" title="关闭">✕</button></div><div class="sub">还没有准备好</div>'; return; }
    const rows = d.rows.map((r, ri) => `
      <div class="brow" data-br="${ri}">
        <div class="bname" title="${esc(r.tip)}"><i>${r.glyph}</i><b>${esc(r.name)}</b></div>
        <div class="bcells">${d.grid[ri].map((v, ci) => `<button class="bcell${v ? ' on' : ''}" data-br="${ri}" data-bc="${ci}" title="${esc(r.name)} 第 ${ci + 1} 拍"></button>`).join('')}</div>
      </div>`).join('');
    $('band').innerHTML = `<div class="hd"><b>水族乐队</b><button class="x" title="关闭">✕</button></div>
      <div class="sub">点亮格子排出自己的节奏（4 行 × 8 拍），点「合奏」响两遍；只影响声音与画面，不改任何数值</div>
      <div class="bgrid">${rows}</div>
      <div class="btns"><button data-bact="play" id="bandPlay">♪ 合奏</button><button data-bact="random">随机</button><button data-bact="preset">默认</button><button data-bact="clear">清空</button></div>`;
  }
  function setBand(d) { bandInfo = d; if ($('band').classList.contains('show')) renderBand(); }
  const openBand = () => { bandInfo = cb.band ? cb.band() : null; showPanel('band', true); };

  // only one of the panels is open at a time; they sit on the left, so the palette
  // (also on the left) steps aside while one is open
  function showPanel(name, on) {
    for (const p of PANELS) $(p).classList.toggle('show', !!on && p === name);
    document.body.classList.toggle('has-panel', !!on);   // not "panel": that class carries the panel look
    if (!(on && name === 'codex')) closeCxBig();
    if (on && name === 'goals') renderGoals();
    if (on && name === 'roster') { if (cb.roster) rosterRows = cb.roster(); renderRoster(true); }   // fresh list the moment it opens
    if (on && name === 'shop') renderShop();
    if (on && name === 'codex') renderCodex();
    if (on && name === 'diary') renderDiary();
    if (on && name === 'band') renderBand();
    if (on && name && cb.panelOpen) cb.panelOpen(name);
  }
  const showSettings = (on) => { if (on) renderSettings(); showPanel('settings', on); };
  const closePanels = () => showPanel('', false);

  $('goals').addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    if (a) { sfxTick(); if (cb.act) cb.act(a.dataset.act); renderGoals(); return; }
    if (e.target.closest('.x')) { sfxTick(); showPanel('goals', false); }
  });
  $('band').addEventListener('click', (e) => {
    if (e.target.closest('.x')) { sfxTick(); showPanel('band', false); return; }
    const cell = e.target.closest('.bcell');
    if (cell) { sfxTick(); if (cb.bandAct) cb.bandAct({ type: 'toggle', r: +cell.dataset.br, c: +cell.dataset.bc }); return; }
    const a = e.target.closest('[data-bact]');
    if (a) { sfxTick(); if (cb.bandAct) cb.bandAct({ type: a.dataset.bact }); }
  });
  $('roster').addEventListener('click', (e) => {
    const s = e.target.closest('[data-sort]'), r = e.target.closest('[data-id]');
    if (s) { rosterSort = s.dataset.sort; sfxTick(); renderRoster(true); }
    else if (r) { sfxTick(); cb.rosterPick(r.dataset.id); }
    else if (e.target.closest('.x')) { sfxTick(); showPanel('roster', false); }
  });
  $('shop').addEventListener('click', (e) => {
    const b = e.target.closest('[data-buy]'), bb = e.target.closest('[data-buyback]'), tr = e.target.closest('[data-treat]');
    if (b) { sfxTick(); cb.buy(b.dataset.buy); }
    else if (bb) { sfxTick(); cb.buyBack && cb.buyBack(); }
    else if (tr) { sfxTick(); cb.buyTreat && cb.buyTreat(tr.dataset.treat); }
    else if (e.target.closest('.x')) { sfxTick(); showPanel('shop', false); }
  });
  $('codex').addEventListener('click', (e) => {
    if (e.target.closest('.x')) { sfxTick(); showPanel('codex', false); return; }
    const f = e.target.closest('[data-cxf]');
    if (f) {
      codexFilter = f.dataset.cxf; sfxTick();
      const box = $('cxFilter');
      if (box) for (const b of box.children) b.classList.toggle('on', b.dataset.cxf === codexFilter);
      const list = $('codexList'); if (list) list.innerHTML = cxGroupsHtml(codexData);
      return;
    }
    const c = e.target.closest('.cx-card');
    if (c) { sfxTick(); openCxBig(c.dataset.kind, c.dataset.id); }
  });
  $('codex').addEventListener('input', (e) => {
    if (e.target.id !== 'cxSearch') return;
    codexQuery = e.target.value;                       // 只重画列表，输入框保留焦点和输入法状态
    const list = $('codexList'); if (list) list.innerHTML = cxGroupsHtml(codexData);
  });

  // ── 1.6 鱼缸日报：按天的日志 + 每条鱼的小传
  function renderDiary() {
    const d = (cb.diary && cb.diary()) || { today: '', days: [], bios: [], total: 0 };
    const dayTitle = (ds) => { const p = String(ds).split('-'); return `${+p[1] || 0} 月 ${+p[2] || 0} 日${ds === d.today ? ' · 今天' : ''}`; };
    const daysHtml = d.days.length
      ? d.days.map((day) => `<div class="sec"><span>${dayTitle(day.d)}</span><em>${day.items.length}</em></div>${day.items.map((e) => `<div class="drow"><i>${esc(e.tm)}</i><span>${esc(e.s)}</span></div>`).join('')}`).join('')
      : '<div class="sub">还什么都没有记下来… 养养鱼、逛逛鱼店，这里就会热闹起来</div>';
    const biosHtml = d.bios.length
      ? d.bios.map((b) => `<div class="bio"><div class="hd"><i class="dot" style="color:${esc(b.color)}"></i><b>${esc(b.name)}</b><small>${b.fav ? `心头好 ${esc(b.fav)} · ` : ''}${b.lines.length ? `最近 ${b.lines.length} 件事` : '还没有故事'}</small></div>${b.lines.length ? `<ul>${b.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}</div>`).join('')
      : '<div class="sub">鱼缸里还没有鱼</div>';
    const vis = d.visitors || [];
    const visGot = vis.filter((v) => v.got).length;
    const visHtml = vis.length
      ? `<div class="sec"><span>访客手册</span><em>${visGot}/${vis.length}</em></div>` + vis.map((v) => `<div class="vis${v.got ? ' got' : ''}"><i>${v.got ? v.glyph : '？'}</i><div class="tx"><b>${v.got ? esc(v.name) : '？？？'}</b><small>${v.got ? esc(v.line) : '还没来过：隔一阵会有访客游进鱼缸'}</small></div></div>`).join('')
      : '';
    $('diary').innerHTML = `<div class="hd"><b>鱼缸日报</b><button class="x" title="关闭">✕</button></div>
      <div class="sub">一共记了 ${d.total || 0} 件小事 · 只记录，不催你</div>
      <div class="sec"><span>最近几天</span></div>${daysHtml}
      <div class="sec"><span>鱼的小传</span></div>${biosHtml}${visHtml}`;
  }
  $('diary').addEventListener('click', (e) => {
    if (e.target.closest('.x')) { sfxTick(); showPanel('diary', false); }
  });
  // 大图弹层：点背景、✕ 或按钮都关掉
  $('cxBig').addEventListener('click', (e) => {
    if (e.target.id === 'cxBig' || e.target.closest('#cxBigX')) { sfxTick(); closeCxBig(); }
  });

  // The save text used to go through window.prompt, which Android's WebView does not implement:
  // it returned null there, so importing silently did nothing. A textarea works everywhere.
  function showDlg(o) {
    dlgCb = o.onOk || null; dlgCancel = o.onCancel || null;
    $('dlgTitle').textContent = o.title || '存档';
    $('dlgSub').textContent = o.sub || '';
    $('dlgText').value = o.value || '';
    $('dlgText').readOnly = !!o.readonly;
    $('dlgOk').textContent = o.ok || '确定';
    $('dlgCancel').textContent = o.cancel || '取消';
    $('dlg').classList.add('show');
    if (!o.readonly) $('dlgText').focus();
  }
  function closeDlg() { $('dlg').classList.remove('show'); dlgCb = null; dlgCancel = null; }
  $('dlg').addEventListener('click', (e) => {
    if (e.target.id === 'dlg') { closeDlg(); return; }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    sfxTick();
    if (b.dataset.act === 'dlgOk') { const fn = dlgCb, v = $('dlgText').value; closeDlg(); if (fn) fn(v); }
    else { const fn = dlgCancel; closeDlg(); if (fn) fn(); }
  });

  // 回来啦: a short note on what happened while the tank was closed. It sits at the top and
  // never covers the tank, so the fish can be seen coming to the glass underneath it.
  let backTimer = 0;
  function hideBack() { clearTimeout(backTimer); $('back').classList.remove('show'); }
  function showBack(sum, fmt) {
    const li = [`离开了 <b>${esc(fmt(sum.secs))}</b>${sum.capped ? '（离开太久，只按一天算）' : ''}`];
    if (sum.grown.length) li.push(`<b>${esc(sum.grown.slice(0, 3).join('、'))}</b>${sum.grown.length > 3 ? ' 等' : ''}长大了`);
    else if (sum.pct >= 0.05) li.push(`都长大了一点点（成长 +${sum.pct.toFixed(1)}%）`);
    if (sum.born) li.push(`孵出了 <b>${sum.born}</b> 条小鱼`);
    li.push(sum.hungry ? `有 <b>${sum.hungry}</b> 条鱼饿了，去喂喂它们` : '鱼儿都还吃得饱');
    li.push('它们到前玻璃来迎你了');
    $('backSub').textContent = `鱼缸里有 ${sum.fish} 条鱼`;
    $('backList').innerHTML = li.map((t) => `<li>${t}</li>`).join('');
    $('back').classList.add('show');
    clearTimeout(backTimer);
    backTimer = setTimeout(hideBack, 15000);
  }
  $('backX').addEventListener('click', () => { sfxTick(); hideBack(); });

  // ── window chrome
  $('btnSet').addEventListener('click', () => { sfxTick(); showSettings(!$('settings').classList.contains('show')); });
  $('btnGoals').addEventListener('click', () => { sfxTick(); showPanel('goals', !$('goals').classList.contains('show')); });
  $('btnRoster').addEventListener('click', () => { sfxTick(); showPanel('roster', !$('roster').classList.contains('show')); });
  $('btnShop').addEventListener('click', () => { sfxTick(); showPanel('shop', !$('shop').classList.contains('show')); });
  $('btnCodex').addEventListener('click', () => { sfxTick(); showPanel('codex', !$('codex').classList.contains('show')); });
  $('btnPhoto').addEventListener('click', () => { sfxTick(); cb.photo && cb.photo(); });
  $('btnLure').addEventListener('click', () => { sfxTick(); cb.lure && cb.lure(); });
  $('btnPin').addEventListener('click', () => cb.pin());
  $('btnMin').addEventListener('click', () => host.send({ type: 'min' }));
  $('btnClose').addEventListener('click', () => host.send({ type: 'close' }));
  $('btnFull').addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); });
  // touch-only stand-ins for the R / F / H shortcuts
  $('btnReset').addEventListener('click', () => { sfxTick(); cb.reset(); });
  $('btnFeed').addEventListener('click', () => { sfxTick(); cb.feedRandom(); });
  $('btnHide').addEventListener('click', () => { sfxTick(); cb.clean(true); });
  $('stHungry').addEventListener('click', () => cb.feedRandom());
  $('peek').addEventListener('click', () => cb.clean(false));
  $('helpGo').addEventListener('click', () => { sfxTick(); showHelp(false); if (cb.helpClosed) cb.helpClosed(); });
  $('help').addEventListener('click', (e) => { if (e.target.id === 'help') showHelp(false); });
  $('bar').addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    if (host.isHost) { e.preventDefault(); host.send({ type: 'drag' }); }
  });
  $('grips').addEventListener('pointerdown', (e) => {
    const g = e.target.closest('[data-dir]');
    if (g && e.button === 0 && host.isHost) { e.preventDefault(); host.send({ type: 'resize', dir: g.dataset.dir }); }
  });

  function showHelp(on) { $('help').classList.toggle('show', !!on); }

  // ── 新手引导条：一条小提示 + 「去放鱼」和「跳过」
  function setCoach(d) {
    const el = $('coach'); if (!el) return;
    if (!d) { el.classList.remove('show'); el.innerHTML = ''; return; }
    el.innerHTML = `<div class="tx"><i>新手引导 ${d.step}/${d.total}</i><span>${esc(d.text)}</span></div><button id="coachSkip" title="跳过引导（不拿奖励）">跳过</button><button id="coachDo">${esc(d.btn)}</button>`;
    el.classList.add('show');
  }
  $('coach').addEventListener('click', (e) => {
    if (e.target.closest('#coachSkip')) { sfxTick(); if (cb.coach) cb.coach('skip'); }
    else if (e.target.closest('#coachDo')) { sfxTick(); if (cb.coach) cb.coach('do'); }
  });

  // ── 1.6 鱼语气泡：每帧由 main.js 给出 { id, text, x, y, a, c }，这里只把节点摆到位
  const moodEls = new Map();
  function setMoods(list) {
    const box = $('moods'); if (!box) return;
    const seen = new Set();
    for (const m of list || []) {
      seen.add(m.id);
      let el = moodEls.get(m.id);
      if (!el) { el = document.createElement('div'); el.className = 'mood'; el.dataset.mood = String(m.id); box.appendChild(el); moodEls.set(m.id, el); }
      if (el.textContent !== m.text) el.textContent = m.text;
      el.style.left = m.x.toFixed(1) + 'px';
      el.style.top = m.y.toFixed(1) + 'px';
      el.style.setProperty('--c', m.c || 'var(--a)');
      el.style.opacity = m.a >= 1 ? '1' : Math.max(0, m.a).toFixed(2);
    }
    for (const [id, el] of moodEls) if (!seen.has(id)) { el.remove(); moodEls.delete(id); }
  }

  // ── 留影：照片弹层与留影工具栏
  function setPhoto(on) { document.body.classList.toggle('photo', !!on); }
  function showShot(url) { $('shotImg').src = url; $('shot').classList.add('show'); }
  function hideShot() { $('shot').classList.remove('show'); }
  // 2.0 相框 / 贴纸 / 标题：工具条状态与画面上的实时预览
  (function initPhotoTools() {
    const fb = $('pfFrames'), sb = $('pfStickers');
    if (fb) fb.innerHTML = PHOTO.FRAMES.map((f) => `<button data-pf="${f.id}" title="相框：${esc(f.name)}">${esc(f.name)}</button>`).join('');
    if (sb) sb.innerHTML = PHOTO.STICKERS.map((s) => `<button data-ps="${s.id}" title="贴纸：${esc(s.name)}">${s.glyph}</button>`).join('');
  })();
  function setPhotoTools(d) {
    if (!d) return;
    const fb = $('pfFrames');
    if (fb) for (const b of fb.children) b.classList.toggle('on', b.dataset.pf === d.frame);
    const sb = $('pfStickers');
    if (sb) for (const b of sb.children) b.classList.toggle('on', b.dataset.ps === d.pick);
    const inp = $('pfCapIn');
    if (inp && inp.value !== (d.caption || '')) inp.value = d.caption || '';
    const cnt = $('pfCount');
    if (cnt) cnt.textContent = d.count ? `${d.count}/${PHOTO.MAX}` : '';
  }
  function setPhotoOverlay(d) {
    const box = $('photoFx'); if (!box) return;
    d = d || { frame: 'none', caption: '', stickers: [], pick: '' };
    const frame = d.frame || 'none';
    box.classList.toggle('f-polaroid', frame === 'polaroid');
    box.classList.toggle('f-neon', frame === 'neon');
    box.classList.toggle('f-warm', frame === 'warm');
    box.classList.toggle('f-stamp', frame === 'stamp');
    box.classList.toggle('pick', !!d.pick);
    const sl = $('pfStickLayer');
    if (sl) sl.innerHTML = (d.stickers || []).map((s) => { const sd = PHOTO.STICKERS.find((x) => x.id === s.id); return sd ? `<span class="pfstick" style="left:${(s.x * 100).toFixed(2)}%;top:${(s.y * 100).toFixed(2)}%">${sd.glyph}</span>` : ''; }).join('');
    const ct = $('pfCapText');
    if (ct) { ct.textContent = d.caption || ''; ct.style.display = d.caption ? 'block' : 'none'; }
  }
  // 2.0 寻宝横幅（顶部）
  function setHunt(d) {
    huntNow = d || null;
    document.body.classList.toggle('hunting', !!d);
    const el = $('huntTip'); if (!el) return;
    if (!d) { el.classList.remove('show'); el.innerHTML = ''; return; }
    el.innerHTML = `<i>★</i><span><b>寻宝</b>：${esc(d.text)}</span><button data-act="huntDrop">不找了</button>`;
    el.classList.add('show');
  }
  $('huntTip').addEventListener('click', (e) => { if (e.target.closest('[data-act]')) { sfxTick(); if (cb.act) cb.act('hunt'); } });
  $('photoBar').addEventListener('click', (e) => {
    if (e.target.closest('#photoSnap')) { if (cb.photoSnap) cb.photoSnap(); }
    else if (e.target.closest('#photoExit')) { sfxTick(); if (cb.photoExit) cb.photoExit(); }
    else if (e.target.closest('[data-pf]')) { if (cb.photoFrame) cb.photoFrame(e.target.closest('[data-pf]').dataset.pf); }
    else if (e.target.closest('[data-ps]')) { if (cb.photoSticker) cb.photoSticker(e.target.closest('[data-ps]').dataset.ps); }
    else if (e.target.closest('#pfClear')) { if (cb.photoClear) cb.photoClear(); }
  });
  $('photoBar').addEventListener('input', (e) => {
    if (e.target.id === 'pfCapIn' && cb.photoCaption) cb.photoCaption(e.target.value);
  });
  $('shot').addEventListener('click', (e) => {
    if (e.target.id === 'shot' || e.target.closest('#shotClose') || e.target.closest('#shotAgain')) { sfxTick(); hideShot(); }
    else if (e.target.closest('#shotSave')) { sfxTick(); if (cb.shotSave) cb.shotSave(); }
    else if (e.target.closest('#shotExit')) { sfxTick(); if (cb.photoExit) cb.photoExit(); }
  });

  return {
    setMode(m) {
      mode = m;
      modeBtns.forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
      const def = MODES.find((x) => x.id === m);
      $('hint').textContent = (IS_TOUCH && def.hintTouch) || def.hint;
      $('palette').classList.toggle('show', m === 'fish' || m === 'decor');
      renderPalette();
      closePanels();
    },
    setPicks(fish, decor) {
      pickFish = fish; pickDecor = decor;
      const sp = SPECIES.find((s) => s.id === fish);
      if (sp && sp.real && realOpen()) palTab = 'real'; else if (sp && !sp.real) palTab = 'classic';
      renderPalette();
    },
    setCounts(c) { counts = { ...c }; for (const s of SPECIES) { const n = document.querySelector(`[data-ct="${s.id}"]`); if (n) n.textContent = counts[s.id] ? '×' + counts[s.id] : ''; } },
    setInfo, updateInfo, showSettings, showHelp, closePanels,
    setCoach, openCodex: () => showPanel('codex', true),
    setMoods, showDiary: (on) => showPanel('diary', on), diaryOpen: () => $('diary').classList.contains('show'),
    setPhoto, showShot, hideShot, setPhotoTools, setPhotoOverlay, setHunt, openBand, setBand,
    setLure(on) { $('btnLure').classList.toggle('on', !!on); },
    setGoals(d) { goalsData = d; if ($('goals').classList.contains('show')) renderGoals(); },
    setHint(t) { if (t === hintText) return; hintText = t; if ($('goals').classList.contains('show')) renderGoals(); },
    setRoster(rows) { rosterRows = rows; if ($('roster').classList.contains('show')) renderRoster(false); },
    setShop(d) { shopData = d; if ($('shop').classList.contains('show')) renderShop(); },
    setCodex(d) {
      const wasOpen = realOpen();
      codexData = d;
      if (mode === 'fish' && realOpen() !== wasOpen) renderPalette();      // 解锁/重置后放鱼列表的「写实」分页跟着变
      if (!$('codex').classList.contains('show')) return;
      // 面板已经搭好时只换内容，搜索框和它的焦点留在原地
      const list = $('codexList');
      if (list && $('cxsets')) { $('cxsets').innerHTML = cxSetsHtml(d); list.innerHTML = cxGroupsHtml(d); renderCxBig(); }
      else renderCodex();
    },
    setCoins(n) {
      coins = n;
      const el = $('stCoins'); if (el) el.textContent = n;
      if (mode === 'fish' || mode === 'decor') renderPalette();
      if ($('shop').classList.contains('show')) renderShop();
    },
    showDlg, closeDlg, showBack, hideBack,
    setSettings(st) { settings = { ...st }; if ($('settings').classList.contains('show')) renderSettings(); },
    setTank() { if ($('settings').classList.contains('show')) renderSettings(); },
    setTheme(th) {
      const s = document.documentElement.style;
      s.setProperty('--a', th.a); s.setProperty('--b', th.b);
      // a theme may tint the HUD too; one that does not falls back to the default in :root
      for (const [k, v] of [['--panel', th.panel], ['--txt', th.txt], ['--dim', th.dim]]) { if (v) s.setProperty(k, v); else s.removeProperty(k); }
    },
    setStat(d) {
      $('stFish').textContent = `${d.fish}/${LIMITS.FISH}`;
      $('stDecor').textContent = String(d.decor);
      $('stAvg').textContent = d.fish ? Math.round(d.avg) + '%' : '–';
      const h = $('stHungry');
      h.hidden = !d.hungry;
      if (d.hungry) h.textContent = `${d.hungry} 条鱼饿了 · 点我投喂`;
    },
    setPin(on) { $('btnPin').classList.toggle('on', !!on); },
    setClean(on) { document.body.classList.toggle('clean', !!on); },
    toast(text, ms = 2200) {
      const t = $('toast');
      t.textContent = text; t.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => t.classList.remove('show'), ms);
    },
    hideVeil() { $('veil').classList.add('gone'); },
    helpOpen: () => $('help').classList.contains('show'),
    settingsOpen: () => $('settings').classList.contains('show'),
    goalsOpen: () => $('goals').classList.contains('show'),
    rosterOpen: () => $('roster').classList.contains('show'),
    shopOpen: () => $('shop').classList.contains('show'),
    codexOpen: () => $('codex').classList.contains('show'),
    bandOpen: () => $('band').classList.contains('show'),
    dlgOpen: () => $('dlg').classList.contains('show'),
    backOpen: () => $('back').classList.contains('show'),
    cxBigOpen: () => !!cxBig,
    closeCxBig,
    shotOpen: () => $('shot').classList.contains('show'),
  };
}
