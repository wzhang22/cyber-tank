// HUD: title bar, mode bar, palette, info card, settings, toasts. The module only
// renders DOM and forwards user intent through callbacks; state lives in main.js.
import { MODES, THEMES, LIMITS, ECON } from './world.js';
import { SPECIES } from './fish.js';
import { DECOR, effectText } from './decor.js';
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
const GLYPH = { kelp: '♣', coral: '✿', crystal: '◆', server: '▤', slab: '▮', vent: '◎', arch: '∩', shell: '◐', ruin: '▦', treasure: '▣', ufo: '◉', portal: '◯' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function createUI(cb) {
  const $ = (id) => document.getElementById(id);
  if (host.isHost) document.body.classList.add('host');
  if (IS_TOUCH) document.body.classList.add('touch');
  if (IS_APP) document.body.classList.add('app');
  let mode = 'view', pickFish = SPECIES[0].id, pickDecor = DECOR[0].id, infoKey = '', toastTimer = 0, settings = {}, coins = 0;
  const RAR = (r) => ECON.RARITY_NAME[r] || ECON.RARITY_NAME[0];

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
      el.innerHTML = '<h4>选择鱼种</h4>' + SPECIES.filter((s) => s.rarity === 0).map((s) => `<button class="pick${s.id === pickFish ? ' on' : ''}${coins < s.price ? ' poor' : ''}" data-fish="${s.id}"><i class="sw" style="background:linear-gradient(135deg,${s.cols[0]},${s.cols[1]})"></i><span class="tx"><b>${s.name}</b><small>${s.tip}</small></span><span class="ct" data-ct="${s.id}"></span><span class="coin">${s.price}</span></button>`).join('') + '<div class="sub">稀有和史诗鱼种只出现在「鱼店」的今日特供里</div>';
    } else if (mode === 'decor') {
      el.innerHTML = '<h4>选择装饰</h4>' + DECOR.map((d) => `<button class="pick${d.id === pickDecor ? ' on' : ''}${coins < d.price ? ' poor' : ''}" data-decor="${d.id}"><i class="sw" style="background:${d.palette[0]}">${GLYPH[d.id] || '◇'}</i><span class="tx"><b>${d.name}</b><small>${d.tip}</small><small class="fx">${effectText(d.effect)}</small></span><span class="coin">${d.price}</span></button>`).join('');
    }
  }
  $('palette').addEventListener('click', (e) => {
    const f = e.target.closest('[data-fish]'), d = e.target.closest('[data-decor]');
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
    <div class="btns"><button data-act="pet" id="iPet">抚摸</button><button data-act="feedOne">喂它</button><button data-act="follow" id="iFollow">跟随</button><button data-act="lead" id="iLead">领航</button><button data-act="sell" class="warn" data-confirm="1" data-label="卖出" id="iSell">卖出</button></div>
    <div class="sellinfo" id="iPrice"></div>`;
  const decorCard = (s) => `
    <div class="hd"><i class="dot" style="color:${s.def.palette[s.color % s.def.palette.length]}"></i><b>${s.def.name}</b><button class="x" data-act="deselect" title="关闭">✕</button></div>
    <div class="sub" id="iSub">${s.def.tip}</div>
    <div id="iBuff"></div>
    <div class="btns"><button data-act="rotL" title="逆时针（Q）">⟲</button><button data-act="rotR" title="顺时针（E）">⟳</button><button data-act="smaller" title="缩小">－</button><button data-act="bigger" title="放大">＋</button><button data-act="recolor">换色</button><button data-act="sellDecor" class="warn" data-confirm="1" data-label="卖出" id="iSellD">卖出</button></div>`;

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
      const rows = [tl('性格', d.trait, d.traitTip)];
      if (d.bond) rows.push(tl('伙伴', d.bond, `默契 ${'★'.repeat(d.bondLv)}${'☆'.repeat(3 - d.bondLv)}`));
      if (d.parents) rows.push(tl('父母', d.parents.join(' × ')));
      rows.push(tl('把戏', d.trick || '还没学会', d.trickTip));
      rows.push(tl('阶段', stage, stageTip), tl('繁殖', d.breed));
      html('iTrait', rows.join(''));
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
      sell('iSell');
    } else sell('iSellD');
  }

  // ── settings
  function renderSettings() {
    const seg = (k, opts) => `<div class="seg">${opts.map(([v, label]) => `<button data-k="${k}" data-v="${v}" class="${String(settings[k]) === String(v) ? 'on' : ''}">${label}</button>`).join('')}</div>`;
    const sv = cb.saveState ? cb.saveState() : { backupAt: 0, broken: false };
    const when = sv.backupAt ? new Date(sv.backupAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    const tk = cb.tankState ? cb.tankState() : null;
    const tankGrp = tk ? `<div class="grp"><label>鱼缸</label><div class="tankinfo">现在是 <b>${tk.name}</b> · ${tk.size.join(' × ')}<br>最多 ${tk.fish} 条鱼 · ${tk.decor} 件装饰${tk.next ? `<br>下一缸 <b>${tk.next.name}</b> · ${tk.next.size.join(' × ')} · 最多 ${tk.next.fish} 条鱼 / ${tk.next.decor} 件装饰` : '<br>已经是最大的缸了'}</div></div>` : '';
    const upBtn = tk && tk.next ? `<button data-act="upgradeTank" data-confirm="1" data-label="升级鱼缸 · ${tk.next.price}">升级鱼缸 · ${tk.next.price}</button>` : '';
    $('settings').innerHTML = `
      <div class="hd"><b>设置</b><button class="x" data-act="closeSet" title="关闭">✕</button></div>
      <div class="grp"><label>主题</label>${seg('theme', Object.entries(THEMES).map(([k, t]) => [k, t.name]))}</div>
      <div class="grp"><label>辉光</label>${seg('bloom', [[true, '开'], [false, '关']])}</div>
      <div class="grp"><label>声音</label>${seg('sound', [[true, '开'], [false, '关']])}</div>
      <div class="grp"><label>自动喂食</label>${seg('autoFeed', [[true, '开'], [false, '关']])}</div>
      <div class="grp"><label>画质</label>${seg('quality', [['high', '高'], ['low', '省电']])}</div>
      ${tankGrp}
      <div class="btns"><button data-act="help">操作说明</button>${upBtn}<button data-act="export">导出存档</button><button data-act="import">导入存档</button><button data-act="restore"${sv.backupAt ? '' : ' disabled'} title="${sv.backupAt ? `回到 ${when} 的鱼缸` : '还没有备份：导入存档或重置鱼缸时会自动留一份'}">恢复上一版</button>${sv.broken ? '<button data-act="broken">损坏的存档</button>' : ''}<button data-act="reset" class="warn" data-confirm="1" data-label="重置鱼缸">重置鱼缸</button></div>`;
  }
  $('settings').addEventListener('click', (e) => {
    const k = e.target.closest('[data-k]'), a = e.target.closest('[data-act]');
    if (k) { const v = k.dataset.v; settings[k.dataset.k] = v === 'true' ? true : v === 'false' ? false : v; sfxTick(); cb.setting(k.dataset.k, settings[k.dataset.k]); renderSettings(); }
    if (a) { sfxTick(); runAct(a); }
  });

  // ── goals, roster, shop, codex and the save dialog
  let goalsData = null, rosterRows = [], rosterSort = 'sat', dlgCb = null, dlgCancel = null, shopData = null, codexData = null, hintText = '';
  const PANELS = ['settings', 'goals', 'roster', 'shop', 'codex'];

  function renderGoals() {
    if (!goalsData) return;
    const d = goalsData;
    $('goals').innerHTML = `
      <div class="hd"><b>今日目标</b><button class="x" title="关闭">✕</button></div>
      <div class="sub">${d.day} · 已完成 ${d.done}/${d.items.length}${d.streak ? ` · 连续 ${d.streak} 天` : ''}</div>
      <div class="hintline"><i>下一步</i><span>${esc(hintText)}</span></div>
      ${d.items.map((it) => `<div class="gitem${it.done ? ' done' : ''}"><b>${it.done ? '✓ ' : ''}${esc(it.text)}</b><div class="bar"><i style="width:${Math.round(100 * it.progress / it.target)}%"></i></div><span>${it.progress}/${it.target}</span></div>`).join('')}
      <div class="sec">里程碑</div>
      ${d.ach.map((a) => `<div class="ach${a.got ? ' got' : ''}"><i>${a.got ? '★' : '·'}</i><b>${a.name}</b><span>${a.desc}</span></div>`).join('')}`;
  }

  const SORTS = [['sat', '饱食'], ['aff', '亲密'], ['gr', '成长'], ['name', '名字']];
  const sortRows = (rows) => [...rows].sort((a, b) => (rosterSort === 'name' ? a.name.localeCompare(b.name, 'zh') : a[rosterSort] - b[rosterSort]));
  const rosterRow = (r) => `<button class="rrow${r.sel ? ' on' : ''}" data-id="${r.id}" title="${esc(r.name)} · ${r.spName} · ${r.level} · 卖出 ${r.price} 金币"><i class="dot" style="color:${r.color}"></i><b>${esc(r.name)}</b><small>${esc(r.trait)}${r.gen > 1 ? ` · ${r.gen}代` : ''}${r.mut ? ` · ${esc(r.mut)}` : ''}</small><span class="mini"><i style="width:${Math.round(r.sat)}%"></i></span><span class="mini aff"><i style="width:${Math.round(r.aff)}%"></i></span><span class="mini gr"><i style="width:${Math.round(r.gr)}%"></i></span></button>`;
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

  // The fish shop: three daily specials, the only source of rare and epic fish.
  function renderShop() {
    if (!shopData) return;
    const d = shopData, full = d.room <= 0;
    $('shop').innerHTML = `
      <div class="hd"><b>鱼店</b><button class="x" title="关闭">✕</button></div>
      <div class="sub">金币 <b>${d.coins}</b> · 鱼缸还能放 ${Math.max(0, d.room)} 条 · 每天刷新一次</div>
      <div class="sec">今日特供</div>
      ${d.offers.length ? d.offers.map((o) => `<button class="offer${d.coins < o.price || full ? ' poor' : ''}" data-buy="${o.id}"><i class="dot" style="color:${o.color}"></i><span class="tx"><b>${esc(o.name)}</b><small>${RAR(o.rarity)}${o.mut ? ' · ' + esc(o.mut) : ''} · ${esc(o.tip)}</small></span><span class="coin">${o.price}</span></button>`).join('') : '<div class="sub">今天的特供卖完了，明天再来</div>'}
      <div class="sub">把鱼养大、喂熟再卖出，能赚回比买它更多的金币；孵出来的小鱼是白赚的。</div>`;
  }

  // The codex: each entry is a card with a preview, its rarity and a one-line description.
  // Unseen entries keep their silhouette, rarity and a ？？？ name.
  const rar = (r) => `<span class="rar r${r || 0}">${RAR(r)}</span>`;
  function codexCard(x, kind) {
    const got = x.got;
    const thumb = kind === 'decor'
      ? `<div class="thumb deco${got ? '' : ' unk'}" style="--c:${got ? esc(x.color || '#19e6ff') : '#5d6c92'}"><i>${got ? (GLYPH[x.id] || '◇') : '?'}</i></div>`
      : `<div class="thumb${got ? '' : ' unk'}">${x.img ? `<img src="${x.img}" alt="" draggable="false">` : '<i class="ph"></i>'}${got ? '' : '<i class="q">?</i>'}</div>`;
    return `<div class="cx-card${got ? ' got' : ''}" data-kind="${kind}" data-id="${esc(x.id)}">
      ${thumb}
      <div class="cx-bd">
        <div class="cx-top"><b>${got ? esc(x.name) : '？？？'}</b>${rar(x.rarity)}</div>
        <p class="cx-tip">${got ? esc(x.tip) : '未发现'}</p>
      </div>
    </div>`;
  }
  function renderCodex() {
    if (!codexData) return;
    const d = codexData;
    const sec = (title, list, kind) => `<div class="sec">${title} ${list.filter((x) => x.got).length}/${list.length}</div><div class="cgrid">${list.map((x) => codexCard(x, kind)).join('')}</div>`;
    $('codex').innerHTML = `<div class="hd"><b>图鉴</b><button class="x" title="关闭">✕</button></div>${sec('鱼种', d.sp, 'sp')}${sec('装饰', d.decor, 'decor')}${sec('变异', d.mut, 'mut')}`;
  }

  // only one of the panels is open at a time; they sit on the left, so the palette
  // (also on the left) steps aside while one is open
  function showPanel(name, on) {
    for (const p of PANELS) $(p).classList.toggle('show', !!on && p === name);
    document.body.classList.toggle('has-panel', !!on);   // not "panel": that class carries the panel look
    if (on && name === 'goals') renderGoals();
    if (on && name === 'roster') { if (cb.roster) rosterRows = cb.roster(); renderRoster(true); }   // fresh list the moment it opens
    if (on && name === 'shop') renderShop();
    if (on && name === 'codex') renderCodex();
  }
  const showSettings = (on) => { if (on) renderSettings(); showPanel('settings', on); };
  const closePanels = () => showPanel('', false);

  $('goals').addEventListener('click', (e) => { if (e.target.closest('.x')) { sfxTick(); showPanel('goals', false); } });
  $('roster').addEventListener('click', (e) => {
    const s = e.target.closest('[data-sort]'), r = e.target.closest('[data-id]');
    if (s) { rosterSort = s.dataset.sort; sfxTick(); renderRoster(true); }
    else if (r) { sfxTick(); cb.rosterPick(r.dataset.id); }
    else if (e.target.closest('.x')) { sfxTick(); showPanel('roster', false); }
  });
  $('shop').addEventListener('click', (e) => {
    const b = e.target.closest('[data-buy]');
    if (b) { sfxTick(); cb.buy(b.dataset.buy); }
    else if (e.target.closest('.x')) { sfxTick(); showPanel('shop', false); }
  });
  $('codex').addEventListener('click', (e) => { if (e.target.closest('.x')) { sfxTick(); showPanel('codex', false); } });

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
  $('helpGo').addEventListener('click', () => { sfxTick(); showHelp(false); });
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
    setPicks(fish, decor) { pickFish = fish; pickDecor = decor; renderPalette(); },
    setCounts(counts) { for (const s of SPECIES) { const n = document.querySelector(`[data-ct="${s.id}"]`); if (n) n.textContent = counts[s.id] ? '×' + counts[s.id] : ''; } },
    setInfo, updateInfo, showSettings, showHelp, closePanels,
    setGoals(d) { goalsData = d; if ($('goals').classList.contains('show')) renderGoals(); },
    setHint(t) { if (t === hintText) return; hintText = t; if ($('goals').classList.contains('show')) renderGoals(); },
    setRoster(rows) { rosterRows = rows; if ($('roster').classList.contains('show')) renderRoster(false); },
    setShop(d) { shopData = d; if ($('shop').classList.contains('show')) renderShop(); },
    setCodex(d) { codexData = d; if ($('codex').classList.contains('show')) renderCodex(); },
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
    dlgOpen: () => $('dlg').classList.contains('show'),
    backOpen: () => $('back').classList.contains('show'),
  };
}
