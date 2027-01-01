// Tank dimensions, swim bounds, themes and tuning constants. Units are arbitrary
// "tank metres": the glass box is 10 wide, 6 tall and 6 deep.
export const T = { W: 10, H: 6, D: 6, WATER: 5.5, HX: 5, HZ: 3 };

// Where fish may swim (kept clear of the glass and the floor).
export const IN = { X: 4.5, Z: 2.5, Y0: 0.42, Y1: 5.0 };

export const LIMITS = { FISH: 40, DECOR: 24, FOOD: 80 };

// The tank itself can be upgraded: a bigger glass box means more swimming room, more fish and
// more decorations. Every step only ever grows, so whatever is already in the tank stays exactly
// where it is and nothing is ever thrown away.
export const TANKS = [
  { id: 'std', name: '标准缸', tip: '第一只玻璃缸', W: 10, H: 6, D: 6, fish: 40, decor: 24, price: 0 },
  { id: 'wide', name: '宽屏缸', tip: '更宽更深，鱼游得更开', W: 12, H: 6.8, D: 7.2, fish: 52, decor: 30, price: 600 },
  { id: 'grand', name: '巨缸', tip: '一面墙那么大的缸', W: 14, H: 7.6, D: 8.4, fish: 64, decor: 36, price: 2400 },
];

// Applies a tank size to the world constants. Everything else reads them when it runs, so the
// whole tank grows in one call: the glass box, the swim bounds and the room for fish and props.
export function setTankTier(i) {
  const t = TANKS[Math.max(0, Math.min(TANKS.length - 1, Math.floor(i) || 0))];
  T.W = t.W; T.H = t.H; T.D = t.D;
  T.HX = t.W / 2; T.HZ = t.D / 2;
  T.WATER = t.H - 0.5;                 // the water always stops half a unit below the rim
  IN.X = T.HX - 0.5; IN.Z = T.HZ - 0.5;
  IN.Y0 = 0.42; IN.Y1 = T.WATER - 0.5;
  LIMITS.FISH = t.fish; LIMITS.DECOR = t.decor;
  return t;
}

// Satiety points lost per second for a fish with decay 1.0 (100 → 0 in six hours).
export const HUNGER_PER_SEC = 100 / (6 * 3600);

// Care tuning. Growth is a fraction of the species' growMax, so every species takes the same
// real time. It used to be "+1 point per bite", and because a fish only chases food below 92%
// satiety that worked out to roughly one point every 25 minutes: a ten-minute feeding session
// produced no visible growth at all. The first retune went the other way (5%/h), which made a
// well-kept fish an adult in under five hours and credited three days of absence at once.
export const CARE = {
  GROW_PER_HOUR: 0.004,     // natural growth: ~20 days left alone, ~2 days when well kept
  GROW_HUNGRY: 0.4,         // growth multiplier while the fish is hungry (satiety < 25)
  GROW_PER_BITE: 0.01,      // one pellet
  GROW_AFFECTION: 1,        // extra natural growth at 100 affection (so ×2)
  // 亲密涨得比成长快太多时，一转眼就「挚友」了，所以整体放慢：喂一口 +1、摸一下 +2、3 秒才能摸一次，
  // 伙伴 / 默契 / 逗鱼 / 小游戏给的额外亲密也跟着减半。鱼还是不会死、不会掉亲密，只是需要多陪几次。
  AFFECTION_PER_BITE: 1,    // was 2: a few feedings were enough to reach 亲近
  AFFECTION_PER_PET: 2,     // was 3 (2 before that): still worth a click, but 挚友 now takes a few sittings
  PET_COOLDOWN: 3,
  FULL_SATIETY: 96,         // above this a fish ignores food
  BUFF_CAP: 0.6,            // decoration bonuses stack up to +60%
  AFF_CAP: 1.0,             // everything that speeds up affection together caps at +100%
  OFFLINE_CAP: 86400,       // seconds of absence credited when the tank is reopened (one day)
  LEADER_BONUS: 0.25,       // extra growth for a young fish following a 领航鱼
  LEADER_AFF_PER_FRY: 0.05, // the 领航鱼 itself gets attached faster for every fry it leads
  LEADER_AFF_CAP: 0.25,
  LEADER_WAIT_DIST: 3,      // a 领航鱼 slows down when its fry fall this far behind
  LEADER_WAIT_SPEED: 0.6,
  BOND_AFFECTION: 0.5,      // petting a fish also cheers its partner up (was 1; halved with the rest)
  BOND_LEVEL_SECS: 600,     // time together per level of 默契
  BOND_LEVEL_MAX: 3,
  BOND_PET_SECS: 30,        // petting either partner counts as time together
  BOND_PET_AFF: 0.5,        // extra affection per pet per level of 默契 (was 1)
  BOND_REJOIN: 1.6,         // partners drift back together once they are this far apart
  PLAY_AFF_SECS: 5,         // a lively fish being played with gains affection this often
  PLAY_AFF_DIST: 1.2,
  PLAY_AFF: 0.5,            // was 1
  INHERIT_TRAIT: 0.5,       // chance that a hatchling takes one parent's personality
};

// Personalities. speed scales cruising speed, beg is how often a hungry fish comes to the front
// glass, follow scales how tightly it trails the cursor in 逗鱼, full is the satiety above which
// it ignores food. The rest are the small bonuses that make each personality worth having;
// every one of them only ever helps.
// 2.1：性格之间的差别拉大了，并新增「好奇」「淘气」两种（一共 7 种）。speed 只做小幅修正
// （0.88～1.10），让鱼种自己的游速档位保持清晰；toy / decor / music / lure / cuddle / nap /
// trick / bond 分别是挑新目标时对玩具、装饰、八音盒、光点、贴贴、打盹、小把戏、结伴同游的
// 兴趣倍率，chase 是追食时的速度倍率。每种鱼的性格按它的习性加权抽取（见 fish.js 的
// HABIT_TRAITS），所以同一鱼种的性格也各有偏向。
export const TRAITS = [
  { id: 'glutton', name: '贪吃', tip: '看到食物就冲，吃到 100% 才停，每口多长 20%，追食时游得特别急', speed: 1.0, beg: 0.9, follow: 1, full: 100, biteGrow: 1.2, chase: 1.1, toy: 0.9, decor: 0.9, music: 0.9, lure: 0.9, cuddle: 0.9, nap: 0.9, trick: 0.9, bond: 0.9 },
  { id: 'shy', name: '害羞', tip: '怕生：逗鱼时离得远，不爱凑热闹，混熟了才肯靠近；抚摸多给 50% 亲密', speed: 0.96, beg: 0.25, follow: 0.45, full: 96, shy: true, petAff: 1.5, toy: 0.8, decor: 0.85, music: 0.8, lure: 0.8, cuddle: 0.55, nap: 1.0, trick: 0.8, bond: 0.8 },
  { id: 'lively', name: '活泼', tip: '游得比同类快一截，最爱跟着光标跑和表演小把戏；逗它玩会慢慢变亲近', speed: 1.1, beg: 0.6, follow: 1.3, full: 96, playAff: true, toy: 1.2, decor: 1.05, music: 1.15, lure: 1.15, cuddle: 1.05, nap: 0.75, trick: 1.45, bond: 1.1 },
  { id: 'clingy', name: '粘人', tip: '总想待在你身边，讨食勤、爱贴着前玻璃；抚摸多给 25% 亲密', speed: 1.02, beg: 0.85, follow: 1.5, full: 96, petAff: 1.25, toy: 1.0, decor: 1.0, music: 1.05, lure: 1.05, cuddle: 1.5, nap: 0.95, trick: 0.95, bond: 1.2 },
  { id: 'lazy', name: '慵懒', tip: '慢吞吞，喜欢贴着缸底歇着，饿得慢、爱打盹，对玩的不太上心', speed: 0.88, beg: 0.4, follow: 0.6, full: 96, bottom: true, hunger: 0.85, toy: 0.6, decor: 0.85, music: 0.85, lure: 0.6, cuddle: 1.1, nap: 1.9, trick: 0.55, bond: 0.9 },
  { id: 'curious', name: '好奇', tip: '看到光点、玩具和装饰就想凑过去看看，好奇心最重', speed: 1.02, beg: 0.5, follow: 1.05, full: 96, toy: 1.5, decor: 1.45, music: 1.3, lure: 1.55, cuddle: 0.95, nap: 0.8, trick: 1.0, bond: 1.0 },
  { id: 'playful', name: '淘气', tip: '最爱上蹿下跳：爱表演小把戏，也爱追着别的鱼打闹', speed: 1.05, beg: 0.7, follow: 0.95, full: 96, toy: 1.3, decor: 1.15, music: 1.2, lure: 1.1, cuddle: 0.9, nap: 0.7, trick: 1.6, bond: 1.35, chase: 1.08 },
];

// ── 2.1 鱼的习性：每种鱼都有一种生活原型，决定它平时怎么逛、爱不爱凑热闹。
// toy / decor / music / lure / cuddle / nap / trick / bond 是各行为兴趣的倍率；
// roam 是闲逛范围（1 = 全缸，小一点就绕着自己的地盘转）；pace 是两次挑目标之间的时间倍率
// （小一点 = 更爱换地方）；y 是它喜欢待的高度带（占鱼种 depth 区间的哪一段比例，默认整段）。
export const HABITS = {
  school: { name: '群游', tip: '爱成群结队，跟着鱼群一起绕缸巡游', toy: 0.9, decor: 0.9, music: 1.0, lure: 1.0, cuddle: 0.9, nap: 0.8, trick: 0.9, bond: 0.9, roam: 0.85, pace: 1.0, y: [0, 1] },
  roam: { name: '巡游', tip: '喜欢绕着整个鱼缸兜大圈，目标挑得又远又稳', toy: 1.0, decor: 0.9, music: 0.9, lure: 0.95, cuddle: 1.0, nap: 0.8, trick: 1.05, bond: 1.0, roam: 1.15, pace: 1.1, y: [0, 1] },
  hunt: { name: '猎手', tip: '游得飞快，时不时直线冲刺，很少停下来玩', toy: 0.55, decor: 0.5, music: 0.65, lure: 1.15, cuddle: 0.7, nap: 0.55, trick: 0.75, bond: 0.7, roam: 1.05, pace: 0.85, y: [0.35, 1] },
  play: { name: '贪玩', tip: '最爱找玩具和装饰玩，听到音乐也会凑过去摇摆', toy: 1.65, decor: 1.45, music: 1.4, lure: 1.25, cuddle: 1.05, nap: 0.85, trick: 1.2, bond: 1.15, roam: 0.95, pace: 0.9, y: [0, 0.85] },
  calm: { name: '悠闲', tip: '慢条斯理地游，喜欢打盹和贴着前玻璃发呆', toy: 0.8, decor: 1.0, music: 1.1, lure: 0.75, cuddle: 1.45, nap: 1.7, trick: 0.9, bond: 0.95, roam: 0.8, pace: 1.2, y: [0, 0.7] },
  bottom: { name: '底栖', tip: '贴着缸底爬来爬去，喜欢钻到装饰旁边', toy: 0.95, decor: 1.35, music: 1.0, lure: 0.55, cuddle: 0.85, nap: 1.0, trick: 0.9, bond: 0.95, roam: 0.9, pace: 1.0, y: [0, 1] },
  drift: { name: '漂浮', tip: '顺着水流慢慢漂，上下起伏，不爱凑热闹', toy: 0, decor: 0.9, music: 0.9, lure: 0, cuddle: 0.65, nap: 0.6, trick: 0.7, bond: 0.5, roam: 0.85, pace: 1.15, y: [0.15, 1] },
};

// ── 2.2 外观基因：孟德尔遗传（纯外观，不影响数值、成长或卖价）
// 每个基因座有两条等位基因：花色 c 和花纹 p 是复等位系列（排在前面的显性，排在前面的那条
// 表现出来），鳍型 f 和体型 b 是不完全显性（杂合子表现为中间款），公母 s 只有有公母差别的
// 鱼种才有（母 XX、公 XY）。每条鱼从爸妈那里各拿一条等位基因，不同基因座之间自由组合。
// 每个等位基因的 w 是野生个体（鱼店、漂流瓶等）抽到它的权重。
export const GENES = {
  color: {
    name: '花色', key: 'c', tip: '决定整条鱼的配色：显性的那条会表现出来，隐性的会悄悄传给下一代',
    alleles: [
      { id: 'C', name: '原色', tip: '这个鱼种本来的配色，显性', w: 0.24 },
      { id: 'W', name: '暖霞', tip: '偏暖的霞光色，对冷雾 / 月白 / 墨染 / 换彩显性', w: 0.17 },
      { id: 'K', name: '冷雾', tip: '偏冷的雾青色，对月白 / 墨染 / 换彩显性', w: 0.17 },
      { id: 'M', name: '月白', tip: '浅淡的月白色，对墨染 / 换彩显性', w: 0.15 },
      { id: 'D', name: '墨染', tip: '浓一些的墨色，对换彩显性', w: 0.14 },
      { id: 'S', name: '换彩', tip: '主色和辅色互换，最隐性：两条都带才会出现', w: 0.13 },
    ],
  },
  pattern: {
    name: '花纹', key: 'p', tip: '决定身上的纹样（机械体、水母和鳐鱼保持原来的纹路）',
    alleles: [
      { id: 'P', name: '原花纹', tip: '这个鱼种本来的纹样，显性', w: 0.36 },
      { id: 'O', name: '波点', tip: '圆圆的波点，对环带 / 斜纹 / 星点 / 渐变显性', w: 0.15 },
      { id: 'B', name: '环带', tip: '一圈圈环带，对斜纹 / 星点 / 渐变显性', w: 0.13 },
      { id: 'I', name: '斜纹', tip: '斜斜的条纹，对星点 / 渐变显性', w: 0.13 },
      { id: 'T', name: '星点', tip: '一闪一闪的小星点，对渐变显性', w: 0.12 },
      { id: 'G', name: '渐变', tip: '双色柔光渐变，最隐性', w: 0.11 },
    ],
  },
  fin: {
    name: '鳍型', key: 'f', tip: '决定尾鳍和背鳍的大小：大尾大帆、标准、小尾短帆（不完全显性）',
    alleles: [
      { id: 'F', name: '大尾大帆', tip: '尾鳍和背鳍都更大更长', w: 0.5 },
      { id: 'f', name: '小尾短帆', tip: '尾鳍和背鳍都小巧一些', w: 0.5 },
    ],
  },
  body: {
    name: '体型', key: 'b', tip: '决定身材：圆润、匀称、修长（不完全显性）',
    alleles: [
      { id: 'B', name: '圆润', tip: '身子更圆更饱满', w: 0.5 },
      { id: 'b', name: '修长', tip: '身子更细长', w: 0.5 },
    ],
  },
};
export const APPEAR = {
  // 有公母差别的鱼种：公鱼鳍更长、尾巴更大、颜色更艳，母鱼小巧柔和一些（纯外观）
  DIMORPHIC: ['betta', 'guppy', 'phoenix', 'mandarin', 'lion'],
  FIN_MID: '标准', BODY_MID: '匀称',
  SEX: { X: '小母鱼', Y: '小公鱼' },
};

// Two fish that stay close for a while become 伙伴; a pair of adult fish that like each other
// and are close together lay an egg.
export const BOND = { RANGE: 1.6, SECS: 45 };
export const BREED = {
  NEED_AFFECTION: 50,       // both parents must be at least 亲近
  RANGE: 3.2,               // and close to each other
  COOLDOWN: 1800,           // seconds before the same fish can breed again
  HATCH: 180,               // seconds an egg takes to hatch
  MAX_EGGS: 2,
};

// Economy. Coins buy fish and decorations; a fish that has grown up and got to know you sells
// for more than it cost, so the loop is: buy a fry, raise it, sell it, buy something better.
export const ECON = {
  START_COINS: 60,
  STAGE_VALUE: { '幼鱼': 0.25, '亚成体': 0.55, '成鱼': 1 },
  LEVEL_BONUS: { '陌生': 0, '熟悉': 0.1, '亲近': 0.2, '挚友': 0.35 },
  GEN_BONUS: 0.1,           // per generation above the first
  MUT_BONUS: 2,             // a mutated individual sells for twice as much
  DECOR_REFUND: 0.5,        // selling a decoration returns half its price
  OFFER_MARKUP: [1, 1.5, 2],   // daily special offers by rarity
  HATCH_MUTATION: 0.12,     // chance that a hatched baby is a mutant
  OFFER_MUTATION: 0.25,     // chance that a daily offer is a mutant
  GOAL_REWARD: 15, ALL_GOALS_REWARD: 30, ACH_REWARD: 40, TRICK_REWARD: 20,
  GUIDE_REWARD: 30,         // 完成第一次的新手引导
  CODEX_REWARD: { sp: [10, 40, 150], decor: [5, 20, 60], mut: [30] },
  RARITY_NAME: ['普通', '稀有', '史诗'],
};

// 图鉴集齐奖励：收齐某一档稀有度的鱼种、收齐装饰、收齐变异，以及全图鉴。
// 每个套装只奖励一次，记录在存档的 codexSets 里。
export const CODEX_SETS = [
  { id: 'sp0', kind: 'sp', rarity: 0, name: '普通鱼种集齐', reward: 80 },
  { id: 'sp1', kind: 'sp', rarity: 1, name: '稀有鱼种集齐', reward: 120 },
  { id: 'sp2', kind: 'sp', rarity: 2, name: '史诗鱼种集齐', reward: 200 },
  { id: 'decor', kind: 'decor', name: '装饰集齐', reward: 150 },
  { id: 'mut', kind: 'mut', name: '变异集齐', reward: 120 },
  { id: 'combo', kind: 'combo', name: '装饰组合集齐', reward: 200 },
  { id: 'all', kind: 'all', name: '全图鉴', reward: 300 },
];

export const APP = { version: '2.2' };

// Rare individuals. A mutation changes the look (and the price), never the behaviour.
// rarity: 0 普通, 1 稀有, 2 史诗 (shown on the codex card and used to weight the roll).
// base: the species used for the codex preview thumbnail.
export const MUTATIONS = [
  { id: 'hue', name: '异色', tip: '颜色发生了偏移，和同类不一样', rarity: 0, base: 'koi' },
  { id: 'albino', name: '白化', tip: '通体发白，鳞片近乎透明', rarity: 1, base: 'gold' },
  { id: 'giant', name: '巨型', tip: '体型比同类大一圈', rarity: 1, base: 'shark' },
  { id: 'neon', name: '荧光', tip: '浑身透出一圈很亮的荧光，暗处格外显眼', rarity: 0, base: 'neon' },
  { id: 'gold', name: '金箔', tip: '通体镀上一层流光金箔，一动就闪', rarity: 1, base: 'koi' },
  { id: 'ghost', name: '幽灵', tip: '身体半透明，像水里的一抹幽影', rarity: 2, base: 'angler' },
  { id: 'rainbow', name: '流光', tip: '身上的颜色缓缓流动，一刻不停地变换', rarity: 2, base: 'betta' },
];
// 变异按稀有度加权掉落：普通 6 / 稀有 3 / 史诗 1；不管哪一种，卖价都一样翻倍。
const MUT_WEIGHT = [6, 3, 1];
export function rollMutation(rnd = Math.random) {
  let total = 0;
  for (const m of MUTATIONS) total += MUT_WEIGHT[m.rarity || 0];
  let r = rnd() * total;
  for (const m of MUTATIONS) { r -= MUT_WEIGHT[m.rarity || 0]; if (r < 0) return m; }
  return MUTATIONS[0];
}

// soft: 0 keeps the full lens treatment, 1 turns it down (less fringe and vignette, a wider
// glow) so a warm palette reads as candlelight rather than as neon. panel / txt / dim tint the
// HUD so the interface belongs to the theme instead of staying cold blue under an orange tank.
export const THEMES = {
  neon: { name: '霓虹青', a: '#19e6ff', b: '#ff2fd0', c: '#7bffb2', bg0: '#0b1436', bg1: '#03050c', soft: 0 },
  matrix: { name: '矩阵绿', a: '#3dff7a', b: '#ffb020', c: '#9dffea', bg0: '#07200f', bg1: '#020604', soft: 0 },
  violet: { name: '紫金', a: '#a56bff', b: '#ffc24a', c: '#ff7ad9', bg0: '#170c30', bg1: '#05030b', soft: 0 },
  warm: { name: '落日橙', a: '#ffb163', b: '#ff6f8e', c: '#ffe7a3', bg0: '#2e1820', bg1: '#0e070a', soft: 1, panel: 'rgba(30,16,18,.78)', txt: '#fff0df', dim: '#c9a79c' },
  // 2.0 节日主题：新春红 / 月夜金 / 雪夜绿，随时可以在设置里换，配夜晚模式更应景
  spring: { name: '新春红', a: '#ff5a5a', b: '#ffc24a', c: '#ffe1a8', bg0: '#2a0a10', bg1: '#0c0305', soft: 1, panel: 'rgba(30,12,12,.78)', txt: '#fff0e6', dim: '#d0a89c' },
  moon: { name: '月夜金', a: '#ffd98a', b: '#7b9cff', c: '#fff3c4', bg0: '#0c1430', bg1: '#03050e', soft: 1, panel: 'rgba(14,18,34,.78)', txt: '#fff6e0', dim: '#b6ad94' },
  snow: { name: '雪夜绿', a: '#7bffb2', b: '#ff6b6b', c: '#eaffe9', bg0: '#06201a', bg1: '#020806', soft: 0 },
};

// The small behaviours that make the fish feel like they live in the tank: rubbing the front
// glass, dozing off, playing with each other and using the decorations. None of them can hurt a
// fish or cost anything; at most they keep it busy for a few seconds.
// 2.1：这些随缘的小互动整体调低了频率（打盹、贴贴、鱼之间玩耍、装饰互动、小把戏都更少见），
// 让鱼缸更像安安静静过日子，偶尔才有一点小惊喜。
export const LIFE = {
  CUDDLE_MIN_AFF: 20,          // from 熟悉 on, a fish may come to the front glass for a cuddle
  CUDDLE_CHANCE: 0.06,         // chance per new wander goal (was 0.1)
  CUDDLE_SECS: [4, 7],
  IDLE_STILL: 1.2,             // seconds the pointer has to rest over the tank …
  IDLE_MIN_AFF: 50,            // … before fish at 亲近 or above drift over to it
  IDLE_RANGE: 5,
  NAP_CHANCE: 0.03,            // was 0.05
  NAP_LAZY_CHANCE: 0.10,       // a 慵懒 fish dozes off more often (was 0.16)
  NAP_SECS: [12, 22],
  NAP_MIN_SATIETY: 45,
  NAP_COOLDOWN: [70, 140],     // was [45, 90]
  SOCIAL_EVERY: [9, 20],       // seconds between attempts to get two fish playing together (was [4, 9])
  SOCIAL_MAX: 2,               // pairs playing at once
  SOCIAL_RANGE: 3.2,
  DECOR_CHANCE: 0.14,          // chance that a new wander goal is "go and use that decoration" (was 0.22)
  BACK_MIN: 300,               // seconds away before the tank says 回来啦
  // 灵性小互动：成鱼混到「亲近」以后会学一个小把戏，自己想起来就表演，伙伴跟着一起做；
  // 走到哪都爱和伙伴结伴；点空白水面「敲缸」，附近的鱼会游过来看看。
  TRICK_MIN_AFF: 50,           // 成鱼 + 亲近（50）才学会小把戏
  TRICK_CHANCE: 0.08,          // chance per new wander goal to show off (was 0.14)
  TRICK_COOLDOWN: [45, 95],    // seconds between two performances (was [25, 55])
  TRICK_PARTNER_RANGE: 3.2,    // a 伙伴 this close joins in
  BOND_TRAVEL: 0.32,           // a wandering fish picks its goal next to its 伙伴 this often (was 0.45)
  POKE_SECS: 2.6,              // how long fish come to look after a tap on the glass
  POKE_MIN_AFF: 50,            // 亲近 and above come over
  POKE_RANGE: 6,
  // 2.1：鱼种招牌动作（剑鱼冲刺、旗鱼跃水）也放慢节奏，不再隔十来秒就来一次
  DASH_FIRST: [14, 26],        // seconds until a swordfish's first dash
  DASH_COOLDOWN: [18, 34],     // seconds between two dashes (was [10, 18])
  JUMP_FIRST: [14, 26],
  JUMP_COOLDOWN: [18, 38],     // seconds between two jumps (was [10, 22])
};

// 小把戏：成鱼混到亲近后学会其中随机一个，表演时完全不动存档里的位置状态，只是几个动作。
export const TRICKS = [
  { id: 'spin', name: '转圈', tip: '原地转一个圈，尾巴甩得飞快', secs: 1.6 },
  { id: 'roll', name: '翻滚', tip: '一边游一边侧着翻两个滚', secs: 1.8 },
  { id: 'loop', name: '翻跟头', tip: '往前翻一个跟头', secs: 1.9 },
  { id: 'bubbles', name: '吐泡泡圈', tip: '吐出一大串亮晶晶的泡泡', secs: 2.3 },
];

// 缸里随缘出现的小游戏：不用管也会自己发生，点一下就收下小奖励，错过了不会少任何东西。
// 亮泡泡和缸底闪光点都要先在缸里摆上对应的装饰才会解锁（见 DECOR 的 unlock 字段）：
// 气泡柱 / 全息珊瑚 / 量子传送门 → 亮泡泡；沉没宝箱 / 遗迹石柱 / 电路石板 → 缸底闪光点。
// 没解锁时计时器停在 0，一摆上对应的装饰，过一会儿就会在它附近冒出来。
// 2.1：亮泡泡和缸底闪光更稀罕了（间隔差不多翻倍，缸底一次只闪一个），点一下的奖励不变。
export const PLAY = {
  BUBBLE_EVERY: [90, 180],     // seconds between two clusters of pop-able bubbles (was [45, 95])
  BUBBLE_COUNT: [3, 4],
  BUBBLE_R: [0.13, 0.19],
  BUBBLE_SPEED: [0.2, 0.38],   // they rise slowly, so there is plenty of time to poke them
  BUBBLE_COIN: 1,              // coins per popped bubble
  BUBBLE_BONUS: 4,             // extra coins when a whole cluster is popped
  BUBBLE_CHEER_R: 3.2,         // fish this close to a pop get happy
  BUBBLE_ALL_AFF: 1,           // affection for fish nearby when a whole cluster is popped (was 2)
  DIG_EVERY: [150, 280],       // seconds between two sparkles on the floor (was [75, 140])
  DIG_MAX: 1,                  // was 2
  DIG_LIFE: 26,                // seconds before a sparkle fades away on its own
  DIG_COIN: [4, 9],
  DIG_CHEER_R: 3,
  DIG_AFF: 0.5,                // was 1
};

// 1.6 鱼缸剧场：点霓虹拱门或量子传送门，学会小把戏的鱼轮流上台演一小段；有冷却，表演时
// 冒出来的亮泡泡只是彩蛋（照常能戳，飘走也不扣任何东西）。
export const SHOW = {
  SECS: 14,                    // 一场演出多久
  EVERY: 0.65,                 // 每隔多久请下一条鱼上台（was 0.55）
  COOLDOWN: 150,               // 两场之间歇多久（was 90）
  BUBBLE_EVERY: [3.4, 4.8],    // was [2.6, 3.6]
  BUBBLE_COUNT: 2,
  ARCH: ['arch', 'portal'],    // 能当舞台的装饰
};

// 1.6 装饰机关：在观赏或逗鱼里点一下装饰的小反应（拱门 / 传送门开剧场，见 SHOW）。
export const GADGET = { COOLDOWN: 30, SHELL_COINS: 1, TREASURE_COINS: 2, CHEER_R: 2.6, CHEER_AFF: 0.5 };  // 2.1：冷却 18 → 30 秒

// 1.6 鱼语：鱼偶尔冒一句心里话，只显示在鱼头顶，不改任何数值。
// 频率很低：整缸共用同一个间隔（GAP 秒），隔好几分钟才有一条鱼说一句；最近说过的话会记住，
// 尽量不重复（RECENT 是记住的条数）。2.1：间隔再拉长（FIRST 90～210 秒、GAP 260～560 秒）。
export const MOOD = { GAP: [260, 560], SECS: 3.6, MAX: 2, FIRST: [90, 210], RECENT: 12 };

// 1.7 玩具：小黄鸭只能漂在水面，霓虹皮球在缸底滚来滚去；鱼会自己找它们玩（只增不减，
// 也不会打扰你）。VISIT 是挑新目标时想起玩具的概率，第一次碰到玩具的鱼会多亲近一点。
export const TOYS = {
  // 小黄鸭
  VISIT: 0.18,                    // 鱼挑新目标时想去找玩具的概率（2.1：0.28 → 0.18）
  DUCK_AFF: 0.4,                  // 和小黄鸭玩一次加的亲密（每次玩耍只加一次）
  DUCK_PLAY: [6, 11],             // 一次陪小黄鸭玩多久（秒）
  DUCK_NUDGE: [2.2, 3.4],         // 隔多久蹭一下小黄鸭
  DUCK_DRIFT: 0.16,               // 小黄鸭自己漂得多快
  DUCK_DRIFT_EVERY: [6, 14],      // 隔多久挑一个新的漂移落点
  DUCK_DRIFT_R: 1.8,              // 漂移落点离当前位置最远多少
  DUCK_PUSH: 0.55,                // 被鱼蹭一下，小黄鸭被推开的初速度
  DUCK_PUSH_DAMP: 2.6,            // 推开的滑行速度消散得多快
  TOY_LOG_GAP: 240,               // 日报里「鱼和玩具玩」的记录至少隔多久一条（2.1：120 → 240）
  // 霓虹皮球
  BALL_AFF: 0.4,                  // 顶球玩一次加的亲密（每次玩耍只加一次）
  BALL_PLAY: [6, 12],
  BALL_NUDGE: [0.8, 1.5],         // 追上球之后多久顶一下
  BALL_PUSH: 2.4,                 // 顶一下给球的速度
  BALL_BOUNCE: 0.72,              // 撞到缸壁 / 装饰后还剩多少速度
  BALL_DAMP: 1.7,                 // 滚动时速度衰减得多快
};

// 1.8 逗鱼光点笔：观赏或逗鱼里按住拖动的一粒霓虹光点，鱼会追着它打转（只增不减，没有消耗）
export const LURE = {
  CHANCE: 0.42,                   // 光点亮着时，鱼挑新目标来追光的概率（2.1：0.6 → 0.42）
  AFF: 0.35,                      // 追到光点一次加的亲密（同一条鱼要隔 AFF_GAP 秒才算下一次）
  AFF_GAP: 25,
  PLAY: [4, 8],                   // 一次追光多久（秒）
  LINGER: 2.2,                    // 松手后光点还会停留多久（秒）
  NUDGE: [0.7, 1.4],              // 追上后隔多久「扑」一下光点
  REACH: 0.28,                    // 扑到的距离（另加鱼的体长）
  LOG_GAP: 240,                   // 日报里「鱼追光点」的记录至少隔多久一条（2.1：120 → 240）
};

// 1.8 八音盒：点一下奏一小段旋律，正在响的时候附近的鱼会凑过来跟着摇摆
export const MUSIC = {
  SECS: 10,                       // 一段旋律响多久（秒）
  CHANCE: 0.34,                   // 鱼挑新目标时去八音盒旁边摇摆的概率（2.1：0.5 → 0.34）
  PLAY: [6, 9],                   // 一次摇摆多久（秒）
};

// 1.8 心头好：鱼第一次陪哪件能玩的装饰 / 玩具玩，就把它记成心头好，之后更常去找它（不加数值）
export const FAV = { TOY_BONUS: 0.14, DECOR_BONUS: 0.1 };

// 1.8 装饰组合：两件指定装饰摆得够近（r 以内）就会不时触发的小彩蛋。只影响画面与图鉴收集，
// 不改任何数值；a / b 是两件装饰的 id，fx 决定彩蛋的样子（见 main.js 的 comboBurst）。
export const COMBOS = [
  { id: 'duckball', name: '鸭鸭顶球', a: 'duck', b: 'ball', r: 2.6, color: '#ffd23f', fx: 'quack', tip: '小黄鸭和霓虹皮球摆在一起：鱼把皮球顶到小黄鸭边上时，小黄鸭会跟着「嘎嘎」叫' },
  { id: 'bubblekelp', name: '气泡森林', a: 'vent', b: 'kelp', r: 2.6, color: '#3dff9a', fx: 'bubble', tip: '气泡柱和霓虹水草摆在一起：气泡从水草间升起，荡开一圈圈绿光' },
  { id: 'goldruin', name: '宝藏微光', a: 'treasure', b: 'ruin', r: 2.8, color: '#ffc24a', fx: 'gold', tip: '沉没宝箱和遗迹石柱摆在一起：宝箱旁边的石柱脚下偶尔闪起金光' },
  { id: 'beamgate', name: '传送光路', a: 'ufo', b: 'portal', r: 3.0, color: '#b46bff', fx: 'beam', tip: '迷你飞碟和量子传送门摆在一起：一道光在两者之间来回流动' },
  { id: 'holoshell', name: '珊瑚珍珠', a: 'coral', b: 'shell', r: 2.6, color: '#ff9ad6', fx: 'pearl', tip: '全息珊瑚和霓虹贝壳摆在一起：贝壳里的光珠映着珊瑚的颜色一明一暗' },
  { id: 'serverlab', name: '机房长明', a: 'server', b: 'slab', r: 2.6, color: '#19e6ff', fx: 'blink', tip: '沉没服务器和电路石板摆在一起：服务器的指示灯闪得更有节奏' },
  { id: 'crystalruin', name: '晶石遗迹', a: 'crystal', b: 'ruin', r: 2.6, color: '#7d8cff', fx: 'rune', tip: '能量晶体和遗迹石柱摆在一起：石柱上的铭文跟着晶体一呼一吸' },
  { id: 'archmusic', name: '游园音乐台', a: 'arch', b: 'music', r: 2.8, color: '#ff8fb3', fx: 'stage', tip: '霓虹拱门和八音盒摆在一起：八音盒响起时，拱门的灯会跟着节拍闪' },
];
// 生效中的组合多久触发一次小彩蛋（秒）；2.1：[5, 11] → [12, 26]
export const COMBO = { EVERY: [12, 26] };

// 1.6 造景共鸣：同主题的装饰摆够 need 件，全体鱼就得到一次该主题的加成（每个主题各算一次、
// 摆多少件都只算一次；卖掉一件后不够了就会停下）。装饰上的 grp 字段对应这里的 id。
// 1.7 新增第四个主题「玩具角落」：小黄鸭和霓虹皮球都在时，摆够 2 件就生效；1.8 的八音盒也属于玩具角落。
export const SCENES = [
  { id: 'holo', name: '全息幻境', need: 3, color: '#b46bff', buff: { grow: 0.10 }, tip: '全体鱼 成长 +10%' },
  { id: 'ruin', name: '遗迹探秘', need: 3, color: '#ffc24a', buff: { hunger: 0.10 }, tip: '全体鱼 饥饿速度 −10%' },
  { id: 'party', name: '霓虹派对', need: 3, color: '#19e6ff', buff: { aff: 0.10 }, tip: '全体鱼 亲密 +10%' },
  { id: 'toy', name: '玩具角落', need: 2, color: '#ffd23f', buff: { aff: 0.12 }, tip: '全体鱼 亲密 +12%' },
];

// 1.6 鱼店的小零食：买了当场用掉、放一场小奇观，每条鱼都开心一点；每天每种一份。
export const TREATS = [
  { id: 'rainbow', name: '彩虹糖', price: 15, tip: '撒下一把彩虹泡泡，每条鱼都开心一点' },
  { id: 'starlight', name: '星光片', price: 15, tip: '整缸亮起星光，学会把戏的鱼会一起表演' },
  { id: 'love', name: '爱心饵', price: 20, tip: '成对的鱼冒出爱心，每条鱼都更亲近一点' },
];

export const MODES = [
  { id: 'view', name: '观赏', hint: '拖动旋转视角 · 滚轮缩放 · 点击鱼或装饰查看 · 点空白水面敲敲玻璃、戳破泡泡', hintTouch: '单指拖动旋转视角 · 双指捏合缩放 · 点按鱼或装饰查看 · 点空白处敲敲玻璃、戳破泡泡' },
  { id: 'feed', name: '喂食', hint: '点击或按住拖动投下能量块 · 鱼会来抢食', hintTouch: '点按或按住拖动投下能量块 · 鱼会来抢食' },
  { id: 'fish', name: '放鱼', hint: '先选一种鱼，再点击鱼缸把它放进去（要花金币）', hintTouch: '先选一种鱼，再点按鱼缸把它放进去（要花金币）' },
  { id: 'decor', name: '装饰', hint: '选一件装饰，点击缸底放置（要花金币）· 拖动移动 · 滚轮旋转', hintTouch: '选一件装饰，点按缸底放置（要花金币）· 拖动移动 · 用 ⟲ ⟳ 旋转' },
  { id: 'play', name: '逗鱼', hint: '移动鼠标吸引鱼群 · 点击鱼可以抚摸它 · 点空白处敲敲玻璃、戳破亮泡泡', hintTouch: '手指在缸里滑动吸引鱼群 · 点按鱼可以抚摸它 · 点空白处敲敲玻璃、戳破亮泡泡' },
];

// ── 2.0 鱼的饰品：纯外观，随时能戴能摘，不影响任何数值。dx / dy / size 都是相对鱼身长 L 的比例。
export const ACCESSORIES = [
  { id: 'hat', name: '小礼帽', glyph: '🎩', dx: 0.32, dy: 0.31, size: 0.62 },
  { id: 'bow', name: '蝴蝶结', glyph: '🎀', dx: 0.36, dy: 0.22, size: 0.42 },
  { id: 'crown', name: '小皇冠', glyph: '👑', dx: 0.33, dy: 0.32, size: 0.6 },
  { id: 'phones', name: '耳机', glyph: '🎧', dx: 0.26, dy: 0.27, size: 0.56 },
  { id: 'glasses', name: '墨镜', glyph: '🕶️', dx: 0.36, dy: 0.05, size: 0.44 },
  { id: 'scarf', name: '围巾', glyph: '🧣', dx: 0.2, dy: -0.1, size: 0.56 },
  { id: 'flower', name: '小花', glyph: '🌸', dx: 0.31, dy: 0.3, size: 0.42 },
  { id: 'star', name: '星星', glyph: '⭐', dx: 0.3, dy: 0.34, size: 0.44 },
];

// ── 2.0 鱼缸寻宝：在缸里找出指定的小鱼；点错了只是没反应，不扣任何东西。
export const HUNT = { REWARD: 8, AFF: 1, LOG_GAP: 90 };

// ── 2.0 水族乐队：4 行 × 8 拍的开关格子，点「合奏」把点亮的拍子响两遍；只影响画面与声音。
export const BAND = {
  STEPS: 8, BEAT: 0.28, LOOPS: 2,
  ROWS: [
    { id: 'box', name: '八音盒', glyph: '♪', tip: '主旋律', notes: [523, 587, 659, 784, 880, 784, 659, 587], type: 'triangle', gain: 0.2, dur: 0.22, sub: true },
    { id: 'shell', name: '贝壳铃', glyph: '◐', tip: '清脆的铃声', notes: [1568, 1760, 1568, 1976, 1568, 1760, 1568, 1976], type: 'sine', gain: 0.12, dur: 0.16 },
    { id: 'vent', name: '气泡鼓', glyph: '◎', tip: '咕噜咕噜的鼓点', notes: [130, 110, 146, 130, 110, 130, 146, 98], type: 'square', gain: 0.12, dur: 0.15, to: 62 },
    { id: 'crystal', name: '晶体钟琴', glyph: '◆', tip: '亮晶晶的高音', notes: [2093, 2349, 2637, 2349, 2093, 2637, 2349, 2093], type: 'sine', gain: 0.09, dur: 0.3 },
  ],
  DEFAULT: [
    [1, 1, 1, 1, 1, 1, 1, 1],
    [1, 0, 1, 0, 1, 0, 1, 0],
    [1, 0, 0, 1, 0, 0, 1, 0],
    [0, 0, 1, 0, 0, 0, 1, 0],
  ],
};

// ── 2.0 神秘漂流瓶：水面偶尔漂来一个瓶子，点开是金币，或者孵出一条彩蛋鱼；不点也会自己漂走。
// 2.1：漂来的间隔拉长（[150, 300] → [260, 500] 秒），停留 55 秒不变，看到了有足够时间点。
export const BOTTLE = { EVERY: [260, 500], LIFE: 55, COIN: [10, 26], EGG_CHANCE: 0.4, MUT_CHANCE: 0.5, RARITY: [0.12, 0.38] };

// ── 2.0 鱼缸访客：隔一阵会有一位访客进来逛一圈，夸夸鱼、留份小礼物再离开；只增不减。
export const VISITORS = [
  { id: 'diver', name: '小潜水员', glyph: '🤿', tip: '穿着蓝色潜水服，喜欢看鱼打转', lines: ['哇，这条鱼真神气！', '这里的水好清亮呀', '你们游得真好看'] },
  { id: 'bot', name: '巡逻小机器人', glyph: '🤖', tip: '说话总带着一点电音', lines: ['扫描完成：鱼群状态良好', '发现一条可爱的小鱼', '鱼缸温度：刚刚好'] },
  { id: 'turtle', name: '海龟邮差', glyph: '🐢', tip: '慢悠悠地来，慢悠悠地走', lines: ['慢慢游，不着急～', '给你带来一片小海草', '这里的风景真不错'] },
  { id: 'octo', name: '小章鱼', glyph: '🐙', tip: '八只手都想和鱼击掌', lines: ['嗨！嗨！嗨！', '好多新朋友呀', '可以摸摸你们吗'] },
];
// 2.1：访客更少来（首次 [70, 130] 秒、之后 [230, 450] 秒），说话间隔也稍长一点。
export const VISIT = { EVERY: [230, 450], FIRST: [70, 130], STAY: 17, GIFT: [6, 14], SAY_EVERY: 4.2, SPEED: 0.9 };

// ── 2.0 留影：相框、贴纸和一行字（只在保存的照片上生效，不改鱼缸画面）。
export const PHOTO = {
  FRAMES: [{ id: 'none', name: '无' }, { id: 'polaroid', name: '拍立得' }, { id: 'neon', name: '霓虹' }, { id: 'warm', name: '暖阳' }, { id: 'stamp', name: '邮票' }],
  STICKERS: [
    { id: 'heart', glyph: '❤️', name: '爱心' }, { id: 'star', glyph: '⭐', name: '星星' }, { id: 'fish', glyph: '🐟', name: '小鱼' },
    { id: 'crown', glyph: '👑', name: '皇冠' }, { id: 'flower', glyph: '🌸', name: '小花' }, { id: 'balloon', glyph: '🎈', name: '气球' },
  ],
  MAX: 12, CAPTION: 24,
};

