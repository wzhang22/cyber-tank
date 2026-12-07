// Daily goals and one-off milestones. The module owns a small state object so the save file
// stays a plain snapshot; main.js forwards events and renders whatever describe() returns.
import { mulberry32 } from './util.js';

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const prevDay = (key) => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d - 1)); };
const seedOf = (key) => { let h = 2166136261; for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

// Three of these are picked per day. state: true means "is the tank in this condition now"
// rather than "did the player do this N times". Only things that can always be done in a day
// are in the pool: with slow growth "让鱼长大" could take days, and "让鱼更亲近" is impossible
// once every fish is already a 挚友.
const POOL = [
  { kind: 'feed', label: (n) => `投喂 ${n} 口`, targets: [8, 12, 16] },
  { kind: 'pet', label: (n) => `抚摸 ${n} 次`, targets: [4, 6, 8] },
  { kind: 'fish', label: (n) => `放 ${n} 条鱼`, targets: [1, 2, 3] },
  { kind: 'decor', label: (n) => `摆 ${n} 件装饰`, targets: [1, 2] },
  { kind: 'full', label: () => '让所有鱼都不饿', targets: [1], state: true },
];

// Lifetime counters each event feeds.
const TOTAL_OF = { feed: 'feed', pet: 'pet', fish: 'fish', decor: 'decor', grow: 'grows', level: 'levels', best: 'best', born: 'born', sold: 'sold' };

// One-off milestones. test() sees the lifetime counters plus whatever live values main.js passes
// (current fish and decoration counts).
const ACH = [
  { id: 'grow1', name: '初长成', desc: '第一条鱼长大', test: (s) => s.grows >= 1 },
  { id: 'friend1', name: '第一次熟悉', desc: '有一条鱼达到「熟悉」', test: (s) => s.levels >= 1 },
  { id: 'best1', name: '挚友', desc: '有一条鱼达到「挚友」', test: (s) => s.best >= 1 },
  { id: 'born1', name: '新生命', desc: '第一条小鱼孵化', test: (s) => s.born >= 1 },
  { id: 'sold1', name: '第一桶金', desc: '卖出第一条鱼', test: (s) => s.sold >= 1 },
  { id: 'fish20', name: '热闹', desc: '鱼缸里有 20 条鱼', test: (s) => s.fish >= 20 },
  { id: 'fish40', name: '满员', desc: '鱼缸满员（40 条）', test: (s) => s.fish >= 40 },
  { id: 'decor12', name: '布景师', desc: '摆满 12 件装饰', test: (s) => s.decor >= 12 },
  { id: 'feed100', name: '投喂达人', desc: '累计投喂 100 口', test: (s) => s.feed >= 100 },
  { id: 'pet50', name: '抚摸达人', desc: '累计抚摸 50 次', test: (s) => s.pet >= 50 },
  { id: 'streak3', name: '坚持三天', desc: '连续 3 天完成今日目标', test: (s) => s.streak >= 3 },
  { id: 'streak7', name: '一周不落', desc: '连续 7 天完成今日目标', test: (s) => s.streak >= 7 },
];

const labelOf = (it) => { const p = POOL.find((x) => x.kind === it.kind); return p ? p.label(it.target) : it.kind; };

export function createGoals(hooks = {}) {
  const st = { day: '', items: [], streak: 0, lastDone: '', ach: {}, total: { feed: 0, pet: 0, fish: 0, decor: 0, grows: 0, levels: 0, best: 0, born: 0, sold: 0 } };

  function roll(day) {
    const rng = mulberry32(seedOf(day));
    const pool = [...POOL], items = [];
    while (items.length < 3 && pool.length) {
      const p = pool.splice(Math.floor(rng() * pool.length), 1)[0];
      items.push({ kind: p.kind, target: p.targets[Math.floor(rng() * p.targets.length)], progress: 0, done: false });
    }
    return items;
  }

  // Roll today's goals once per calendar day. Returns true when the set changed.
  function ensure() {
    const today = dayKey();
    if (st.day === today) return false;
    if (st.day && st.lastDone !== prevDay(today)) st.streak = 0;      // a day went by unfinished
    st.day = today;
    st.items = roll(today);
    return true;
  }

  function checkAll() {
    if (!st.items.length || st.items.some((i) => !i.done) || st.lastDone === st.day) return;
    st.streak++; st.lastDone = st.day;
    hooks.onAllDone?.(st.streak);
  }

  function bump(kind, n = 1) {
    ensure();
    const key = TOTAL_OF[kind];
    if (key) st.total[key] += n;
    for (const it of st.items) {
      if (it.kind !== kind || it.done) continue;
      it.progress = Math.min(it.target, it.progress + n);
      if (it.progress >= it.target) { it.done = true; hooks.onGoal?.(labelOf(it)); }
    }
    checkAll();
  }

  // for state goals: on = the condition holds right now
  function setState(kind, on) {
    ensure();
    for (const it of st.items) {
      if (it.kind !== kind || it.done) continue;
      it.progress = on ? it.target : 0;
      if (on) { it.done = true; hooks.onGoal?.(labelOf(it)); }
    }
    checkAll();
  }

  function checkAch(live = {}) {
    const s = { ...st.total, streak: st.streak, ...live };
    for (const a of ACH) if (!st.ach[a.id] && a.test(s)) { st.ach[a.id] = 1; hooks.onAch?.(a); }
  }

  function describe() {
    ensure();
    return {
      day: st.day, streak: st.streak,
      done: st.items.filter((i) => i.done).length,
      items: st.items.map((it) => ({ kind: it.kind, text: labelOf(it), progress: it.progress, target: it.target, done: it.done })),
      ach: ACH.map((a) => ({ id: a.id, name: a.name, desc: a.desc, got: !!st.ach[a.id] })),
    };
  }

  const serialize = () => JSON.parse(JSON.stringify(st));

  function load(data) {
    const d = data && typeof data === 'object' ? data : {};
    st.day = typeof d.day === 'string' ? d.day : '';
    st.streak = Number.isFinite(d.streak) ? Math.max(0, Math.floor(d.streak)) : 0;
    st.lastDone = typeof d.lastDone === 'string' ? d.lastDone : '';
    st.ach = {};
    for (const a of ACH) if (d.ach && d.ach[a.id]) st.ach[a.id] = 1;
    for (const k of Object.keys(st.total)) st.total[k] = d.total && Number.isFinite(d.total[k]) ? d.total[k] : 0;
    st.items = Array.isArray(d.items)
      ? d.items.filter((i) => i && POOL.some((p) => p.kind === i.kind)).map((i) => {
        const target = Math.max(1, Math.floor(i.target) || 1);
        return { kind: i.kind, target, progress: Math.max(0, Math.min(target, Math.floor(i.progress) || 0)), done: !!i.done };
      })
      : [];
    ensure();
  }

  function reset() {
    st.day = ''; st.items = []; st.streak = 0; st.lastDone = ''; st.ach = {};
    for (const k of Object.keys(st.total)) st.total[k] = 0;
    ensure();
  }

  ensure();
  return { ensure, bump, setState, checkAch, describe, serialize, load, reset, state: st };
}
