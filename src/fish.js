// Fish: seven procedurally built species, a hologram-style shader, steering AI
// (wander / school / beg / chase food / follow the cursor), and the light
// "care" stats: satiety, affection and growth. Fish never die.
import * as THREE from 'three';
import { TAU, clamp, lerp, smoothstep, angleDiff, damp, easeOutBack, uid, rnd, pick } from './util.js';
import { IN, T, HUNGER_PER_SEC, CARE, TRAITS, HABITS, BOND, BREED, LIMITS, MUTATIONS, rollMutation, ECON, LIFE, TRICKS, TOYS, LURE, MUSIC, FAV, GENES, APPEAR } from './world.js';
import { COMMON_GLSL } from './glsl.js';

// kind: 0 = fish, 1 = ray, 2 = jellyfish, 3 = puffer, 4 = seahorse, 5 = anglerfish.
// pat: fragment pattern id.
// depth: preferred swimming height band.  decay: hunger rate multiplier.
// bottom: true = a bottom dweller (eel, catfish, salamander, crab, goby): it stays on the
// tank floor and crawls/swims along it instead of roaming the whole tank.
// price: coins for a fry.  rarity: 0 普通, 1 稀有, 2 史诗 (rare and epic fish are only sold as
// daily special offers, never from the ordinary palette).
export const SPECIES = [
  { id: 'neon', name: '霓虹灯鱼', tip: '成群游动的小鱼，侧线发出青色荧光', len: [0.5, 0.62], h: 0.3, w: 0.15, ped: 0.1, tail: { len: 0.3, spread: 0.22, fork: 0.55 }, dorsal: [0.42, 0.6, 0.1], speed: 1.0, depth: [1.4, 4.4], school: true, turn: 3.2, pat: 0, kind: 0, cols: ['#19e6ff', '#ff2fd0', '#0b1830'], decay: 1.2, growMax: 30, price: 20, rarity: 0 },
  { id: 'gold', name: '量子金鱼', tip: '圆滚滚的双尾金鱼，全身泛起暖光', len: [0.62, 0.8], h: 0.42, w: 0.3, ped: 0.12, tail: { len: 0.5, spread: 0.34, fork: 0.15, double: true }, dorsal: [0.3, 0.66, 0.14], speed: 0.5, depth: [0.9, 3.6], turn: 1.8, pat: 1, kind: 0, cols: ['#ffb347', '#ff5a1f', '#3a1408'], decay: 1.0, growMax: 40, price: 30, rarity: 0 },
  { id: 'koi', name: '赛博锦鲤', tip: '白底发光斑纹，体内流淌着电路', len: [0.95, 1.25], h: 0.28, w: 0.21, ped: 0.09, tail: { len: 0.3, spread: 0.22, fork: 0.5 }, dorsal: [0.28, 0.62, 0.1], speed: 0.75, depth: [0.8, 3.2], turn: 1.6, pat: 2, kind: 0, cols: ['#ff2fd0', '#19e6ff', '#1a2038'], decay: 1.0, growMax: 50, price: 45, rarity: 0 },
  { id: 'jelly', name: '数据水母', tip: '半透明全息水母，缓慢脉动着漂浮', len: [0.7, 0.95], jelly: true, speed: 0.2, depth: [1.6, 4.5], turn: 0, pat: 3, kind: 2, cols: ['#b46bff', '#19e6ff', '#140a30'], decay: 0.6, growMax: 30, price: 60, rarity: 0 },
  { id: 'eel', name: '光纤鳗', tip: '身体像一根流动的光纤，喜欢贴着缸底', len: [1.5, 1.8], h: 0.1, w: 0.09, ped: 0.08, sM: 0.1, eel: true, tail: { len: 0.1, spread: 0.05, fork: 0 }, dorsal: [0.1, 0.95, 0.03], speed: 0.7, depth: [0.5, 1.4], turn: 2.0, pat: 5, kind: 0, cols: ['#7bffb2', '#19e6ff', '#06201a'], decay: 0.9, growMax: 45, price: 70, rarity: 0, bottom: true },
  { id: 'betta', name: '霓虹斗鱼', tip: '拖着长长尾鳍的斗鱼，鳍像飘带一样散开', len: [0.55, 0.7], h: 0.3, w: 0.16, ped: 0.07, tail: { len: 0.55, spread: 0.42, fork: 0.1 }, dorsal: [0.25, 0.8, 0.28], pect: 1.6, speed: 0.55, depth: [0.9, 3.4], turn: 2.2, pat: 1, kind: 0, cols: ['#ff2fd0', '#3d7bff', '#1a0b30'], decay: 1.0, growMax: 35, price: 35, rarity: 0 },
  { id: 'clown', name: '电路小丑鱼', tip: '橙白相间的小丑鱼，喜欢在装饰之间钻来钻去', len: [0.5, 0.62], h: 0.34, w: 0.2, ped: 0.1, tail: { len: 0.28, spread: 0.24, fork: 0.1 }, dorsal: [0.3, 0.7, 0.12], speed: 0.8, depth: [0.8, 3.0], turn: 2.6, pat: 7, kind: 0, cols: ['#ff7a1a', '#ffffff', '#1b1030'], decay: 1.1, growMax: 30, price: 45, rarity: 0 },
  { id: 'puffer', name: '刺豚', tip: '受惊或吃饱就会鼓成一颗带刺的球', len: [0.42, 0.55], puff: true, speed: 0.45, depth: [0.9, 3.2], turn: 1.6, pat: 8, kind: 3, cols: ['#7bffb2', '#ffe14a', '#0a2a22'], decay: 1.0, growMax: 35, price: 55, rarity: 0 },
  { id: 'ray', name: '幽灵鳐', tip: '展开光翼的鳐鱼，在水中滑翔', len: [1.3, 1.6], ray: true, speed: 0.6, depth: [0.8, 2.6], turn: 0.9, pat: 6, kind: 1, cols: ['#19e6ff', '#ff2fd0', '#101a36'], decay: 1.1, growMax: 50, price: 150, rarity: 1 },
  { id: 'shark', name: '机械鲨', tip: '钢铁之躯的霸主，巡视整个鱼缸', len: [1.7, 2.0], h: 0.24, w: 0.2, ped: 0.06, tail: { len: 0.34, spread: 0.3, fork: 0.75 }, dorsal: [0.34, 0.5, 0.2], pect: 2.6, speed: 0.85, depth: [1.6, 4.2], turn: 1.0, pat: 4, kind: 0, cols: ['#19e6ff', '#ff3b5c', '#1b2233'], decay: 1.6, growMax: 60, price: 180, rarity: 1 },
  { id: 'flying', name: '滑翔飞鱼', tip: '胸鳍像翅膀一样张开，总在水面上方巡游', len: [0.6, 0.75], h: 0.22, w: 0.14, ped: 0.08, tail: { len: 0.3, spread: 0.2, fork: 0.45 }, dorsal: [0.5, 0.7, 0.08], pect: 2.6, speed: 1.25, depth: [2.6, 4.8], turn: 2.4, pat: 0, kind: 0, cols: ['#19e6ff', '#ffe14a', '#0b1830'], decay: 1.3, growMax: 35, price: 220, rarity: 1 },
  { id: 'angel', name: '全息神仙鱼', tip: '身姿高耸、背鳍如帆，游起来慢悠悠', len: [0.7, 0.85], h: 0.75, w: 0.14, ped: 0.08, tail: { len: 0.4, spread: 0.36, fork: 0.35 }, dorsal: [0.25, 0.75, 0.55], speed: 0.45, depth: [1.2, 4.2], turn: 1.6, pat: 1, kind: 0, cols: ['#b46bff', '#ffc24a', '#160a30'], decay: 0.9, growMax: 40, price: 260, rarity: 1 },
  { id: 'seahorse', name: '海马', tip: '直立着游，喜欢用尾巴勾住水草和珊瑚', len: [0.55, 0.7], upright: true, perch: true, speed: 0.35, depth: [0.8, 3.6], turn: 1.4, pat: 9, kind: 4, cols: ['#ffc24a', '#19e6ff', '#2a1a06'], decay: 0.9, growMax: 40, price: 240, rarity: 1 },
  { id: 'dragon', name: '黄金龙鱼', tip: '披着金鳞的长身龙鱼，背鳍像一排船帆', len: [1.5, 1.8], h: 0.26, w: 0.2, ped: 0.1, sM: 0.3, eel: true, tail: { len: 0.1, spread: 0.05, fork: 0 }, dorsal: [0.15, 0.85, 0.14], speed: 0.75, depth: [1.0, 3.4], turn: 1.5, pat: 5, kind: 0, cols: ['#ffe14a', '#ff7a1a', '#a8650f'], decay: 1.2, growMax: 60, price: 600, rarity: 2 },
  { id: 'angler', name: '灯笼鱼', tip: '深海来的猎手，头顶的光球越养越亮', len: [0.7, 0.9], glow: true, speed: 0.5, depth: [0.6, 2.2], turn: 1.2, pat: 10, kind: 5, cols: ['#b46bff', '#ffe14a', '#120a26'], decay: 1.1, growMax: 55, price: 680, rarity: 2 },
  // ── 新鱼种一律追加在末尾：SPECIES 的下标决定每条鱼的游动节奏，改动顺序会改掉已有鱼的摆动
  { id: 'sword', name: '霓虹剑鱼', tip: '吻部拖着一柄发光长剑，偶尔会朝一个方向直线猛冲', len: [1.4, 1.75], h: 0.22, w: 0.13, ped: 0.05, sM: 0.4, bill: 0.35, tail: { len: 0.32, spread: 0.26, fork: 0.72 }, dorsal: [0.36, 0.66, 0.12], pect: 1.6, speed: 1.15, depth: [1.6, 4.4], turn: 2.6, pat: 16, kind: 0, cols: ['#bfe6ff', '#19e6ff', '#0b1830'], decay: 1.1, growMax: 55, price: 260, rarity: 1, dash: true },
  { id: 'sail', name: '量子旗鱼', tip: '背鳍高得像一面旗，靠着水面游时会跃出水面', len: [1.5, 1.8], h: 0.3, w: 0.14, ped: 0.05, sM: 0.42, sailFin: true, tail: { len: 0.34, spread: 0.28, fork: 0.78 }, dorsal: [0.24, 0.76, 0.46], pect: 2.4, speed: 1.35, depth: [2.6, 4.9], turn: 2.4, pat: 17, kind: 0, cols: ['#ff7a1a', '#19e6ff', '#1a2038'], decay: 1.2, growMax: 60, price: 520, rarity: 2, jump: true },
  { id: 'guppy', name: '光谱孔雀鱼', tip: '身上会闪过一片光谱的斑点，便宜到可以养一大群', len: [0.25, 0.35], h: 0.2, w: 0.09, ped: 0.05, tail: { len: 0.34, spread: 0.24, fork: 0.2 }, dorsal: [0.4, 0.72, 0.12], speed: 1.0, depth: [1.6, 4.2], turn: 3.4, pat: 18, kind: 0, school: true, cols: ['#ff5fa2', '#ffe14a', '#1a0b30'], decay: 1.3, growMax: 20, price: 25, rarity: 0 },
  { id: 'catfish', name: '电路鲶鱼', tip: '贴着缸底慢慢爬，嘴角两撇触须一直晃', len: [1.0, 1.3], h: 0.24, w: 0.24, ped: 0.08, sM: 0.45, barbel: 0.18, tail: { len: 0.24, spread: 0.2, fork: 0.15 }, dorsal: [0.45, 0.68, 0.08], speed: 0.45, depth: [0.5, 1.6], turn: 1.6, pat: 19, kind: 0, cols: ['#7bffb2', '#3a2a1a', '#06201a'], decay: 0.9, growMax: 45, price: 190, rarity: 1, bottom: true },
  { id: 'salamander', name: '霓虹娃娃鱼', tip: '细长的身子贴着缸底爬，身上亮着一串霓虹灯', len: [1.3, 1.6], h: 0.17, w: 0.17, ped: 0.06, sM: 0.5, eel: true, legs: 4, tail: { len: 0.1, spread: 0.05, fork: 0 }, dorsal: [0.1, 0.95, 0.04], speed: 0.4, depth: [0.5, 2.0], turn: 2.0, pat: 20, kind: 0, cols: ['#b46bff', '#19e6ff', '#140a30'], decay: 0.9, growMax: 55, price: 460, rarity: 2, bottom: true },
  { id: 'mech-crab', name: '机械蟹', tip: '永远横着爬着走，两只大钳子偶尔开合', len: [0.7, 0.9], h: 0.26, w: 0.62, ped: 0.08, speed: 0.5, depth: [0.4, 1.6], turn: 1.6, pat: 11, kind: 6, mech: 'crab', cols: ['#ff9a3d', '#5d6c92', '#1a0b04'], decay: 0.9, growMax: 40, price: 240, rarity: 1, sideways: true, bottom: true },
  { id: 'mech-turtle', name: '机械海龟', tip: '拱壳下面藏着四片金属桨鳍，慢慢划着水', len: [1.2, 1.5], h: 0.34, w: 0.5, ped: 0.08, speed: 0.35, depth: [0.6, 2.6], turn: 1.2, pat: 12, kind: 6, mech: 'turtle', cols: ['#7bffb2', '#34405e', '#06201a'], decay: 0.8, growMax: 55, price: 480, rarity: 2 },
  { id: 'mech-octopus', name: '机械章鱼', tip: '六条金属触手慢慢摆动，还会换上别的霓虹配色', len: [0.9, 1.2], h: 0.4, w: 0.4, ped: 0.08, speed: 0.55, depth: [1.0, 4.0], turn: 1.4, pat: 13, kind: 7, mech: 'octopus', cols: ['#ff5fa2', '#b46bff', '#140a30'], decay: 0.9, growMax: 50, price: 540, rarity: 2 },
  { id: 'mech-jelly', name: '机械水母', tip: '金属钟罩有节律地开合，上上下下慢慢漂着', len: [0.8, 1.05], h: 0.4, w: 0.4, ped: 0.08, float: true, speed: 0.25, depth: [2.0, 4.8], turn: 0, pat: 14, kind: 7, mech: 'jelly', cols: ['#19e6ff', '#c8d8ff', '#0b1830'], decay: 0.6, growMax: 40, price: 420, rarity: 2 },
  { id: 'mech-drone', name: '潜航无人机', tip: '沿着一条缓慢的环形航线巡逻，顶灯一闪一闪', len: [0.8, 1.0], h: 0.3, w: 0.34, ped: 0.08, speed: 0.7, depth: [1.2, 4.6], turn: 1.6, pat: 15, kind: 8, cols: ['#ffe14a', '#5d6c92', '#1b2233'], decay: 0.8, growMax: 50, price: 700, rarity: 2, patrol: true },
  // ── 1.4 再添十种，同样追加在末尾
  { id: 'candy', name: '糖豆灯鱼', tip: '身上一圈圈糖豆色的发光条纹，喜欢挤成一小群', len: [0.26, 0.36], h: 0.24, w: 0.1, ped: 0.05, tail: { len: 0.32, spread: 0.24, fork: 0.3 }, dorsal: [0.4, 0.7, 0.1], speed: 1.05, depth: [1.6, 4.2], school: true, turn: 3.4, pat: 21, kind: 0, cols: ['#ff8ad8', '#7bffb2', '#1b1030'], decay: 1.3, growMax: 20, price: 22, rarity: 0 },
  { id: 'goby', name: '荧光虾虎鱼', tip: '趴在缸底的小家伙，脸颊鼓鼓的会发光', len: [0.34, 0.46], h: 0.24, w: 0.15, ped: 0.08, sM: 0.45, pect: 2.0, tail: { len: 0.26, spread: 0.2, fork: 0.15 }, dorsal: [0.3, 0.7, 0.16], speed: 0.55, depth: [0.5, 1.6], turn: 2.2, pat: 22, kind: 0, cols: ['#ffe14a', '#7bffb2', '#0a2018'], decay: 1.0, growMax: 25, price: 42, rarity: 0, bottom: true },
  { id: 'disc', name: '光盘丽丽鱼', tip: '圆圆扁扁像一张光盘，身上的光环一圈圈转', len: [0.55, 0.68], h: 0.62, w: 0.12, ped: 0.06, sM: 0.42, tail: { len: 0.28, spread: 0.24, fork: 0.2 }, dorsal: [0.3, 0.8, 0.22], speed: 0.5, depth: [1.0, 3.4], turn: 1.9, pat: 23, kind: 0, cols: ['#19e6ff', '#ff5fa2', '#120a30'], decay: 1.0, growMax: 35, price: 55, rarity: 0 },
  { id: 'lion', name: '霓虹狮子鱼', tip: '宽大的胸鳍像两把扇子，身上是火焰般的斑纹', len: [0.78, 0.98], h: 0.34, w: 0.2, ped: 0.07, sM: 0.4, pect: 3.2, tail: { len: 0.34, spread: 0.3, fork: 0.3 }, dorsal: [0.22, 0.82, 0.32], speed: 0.5, depth: [1.0, 3.2], turn: 1.8, pat: 24, kind: 0, cols: ['#ff5a3d', '#ffe14a', '#2a0a12'], decay: 1.0, growMax: 45, price: 340, rarity: 1 },
  { id: 'pike', name: '电光狗鱼', tip: '修长的猎手，会突然朝一个方向直线猛冲', len: [1.25, 1.55], h: 0.19, w: 0.13, ped: 0.05, sM: 0.38, pect: 1.6, tail: { len: 0.3, spread: 0.24, fork: 0.7 }, dorsal: [0.62, 0.8, 0.1], speed: 1.1, depth: [1.2, 3.6], turn: 2.8, pat: 25, kind: 0, cols: ['#7bffb2', '#ffe14a', '#0b2018'], decay: 1.1, growMax: 50, price: 390, rarity: 1, dash: true },
  { id: 'mandarin', name: '七彩麒麟鱼', tip: '身上像打翻了调色盘，斑斓的色块缓缓游动', len: [0.42, 0.56], h: 0.38, w: 0.2, ped: 0.08, sM: 0.4, pect: 1.6, tail: { len: 0.3, spread: 0.28, fork: 0.3 }, dorsal: [0.28, 0.74, 0.2], speed: 0.45, depth: [0.6, 1.9], turn: 2.0, pat: 27, kind: 0, cols: ['#19e6ff', '#ff7a1a', '#0b1030'], decay: 0.9, growMax: 35, price: 460, rarity: 1 },
  { id: 'oar', name: '皇带鱼', tip: '银亮的长身子顶着一排红色背鳍，像一条飘动的缎带', len: [1.8, 2.1], h: 0.16, w: 0.1, ped: 0.05, sM: 0.15, eel: true, tail: { len: 0.1, spread: 0.05, fork: 0 }, dorsal: [0.08, 0.92, 0.3], speed: 0.65, depth: [1.2, 3.8], turn: 1.8, pat: 28, kind: 0, cols: ['#c8d8ff', '#ff3b5c', '#0b1430'], decay: 1.1, growMax: 60, price: 520, rarity: 1 },
  { id: 'whale', name: '星穹鲸鲨', tip: '满身星点的大块头，慢悠悠地巡游，像一片移动的星空', len: [1.85, 2.15], h: 0.4, w: 0.36, ped: 0.08, sM: 0.38, pect: 3.0, tail: { len: 0.42, spread: 0.4, fork: 0.7 }, dorsal: [0.34, 0.56, 0.18], speed: 0.6, depth: [1.4, 4.2], turn: 0.9, pat: 26, kind: 0, cols: ['#3d7bff', '#19e6ff', '#0b1830'], decay: 1.4, growMax: 70, price: 880, rarity: 2 },
  { id: 'phoenix', name: '烈焰凤凰鱼', tip: '尾鳍像凤凰的尾羽一样拖得很长，游动时像一团流动的火', len: [0.9, 1.15], h: 0.44, w: 0.16, ped: 0.06, sM: 0.4, pect: 2.0, tail: { len: 0.66, spread: 0.5, fork: 0.12 }, dorsal: [0.18, 0.86, 0.46], speed: 0.6, depth: [1.0, 3.6], turn: 1.8, pat: 29, kind: 0, cols: ['#ff7a1a', '#ff2fd0', '#2a0a14'], decay: 1.0, growMax: 55, price: 760, rarity: 2 },
  { id: 'aurora', name: '极光燕鱼', tip: '高挑的燕鱼，身上的极光像帘子一样缓缓流动', len: [0.75, 0.95], h: 0.68, w: 0.12, ped: 0.06, sM: 0.4, pect: 1.8, tail: { len: 0.55, spread: 0.4, fork: 0.3 }, dorsal: [0.2, 0.82, 0.5], speed: 0.5, depth: [1.4, 4.4], turn: 1.7, pat: 30, kind: 0, cols: ['#3dffb0', '#b46bff', '#0a1030'], decay: 0.9, growMax: 50, price: 820, rarity: 2 },
  // ── 2.5 写实物种：集齐上面 35 种经典鱼后解锁。全新追加在末尾，不改动前面 35 种的顺序。
  // real: true 表示写实物种；group 是分类（海鱼 / 淡水鱼 / 螺 / 贝类 / 节肢动物 / 两栖动物）。
  // 它们用独立的写实着色器与建模函数（kind 9 写实鱼、10 螺、11 贝类、12 虾蟹、13 蟹/寄居蟹/鲎、14 蛙、15 蝾螈）。
  // 海鱼（11）
  { id: 'tang', name: '蓝倒吊', tip: '蓝得像一块宝石，尾巴却是一抹亮黄，总爱贴着珊瑚游', group: '海鱼', real: true, len: [0.72, 0.9], h: 0.48, w: 0.13, ped: 0.09, sM: 0.38, tailType: 'fork', tail: { len: 0.32, spread: 0.28, fork: 0.75 }, dorsalType: 'long', dorsal: [0.2, 0.86, 0.13], anal: 0.12, pect: 1.6, speed: 0.85, depth: [1.0, 3.6], turn: 2.4, pat: 49, kind: 9, cols: ['#2a63d8', '#0b1730', '#b7d3f2'], finCol: '#ffd23c', eye: '#141820', decay: 1.05, growMax: 42, price: 55, rarity: 0 },
  { id: 'yelltang', name: '黄金吊', tip: '高高扁扁的一片亮黄，像一片会游动的柠檬', group: '海鱼', real: true, len: [0.68, 0.84], h: 0.62, w: 0.11, ped: 0.07, sM: 0.42, tailType: 'truncate', tail: { len: 0.26, spread: 0.26, fork: 0.12 }, dorsalType: 'long', dorsal: [0.16, 0.88, 0.22], anal: 0.22, pect: 1.4, speed: 0.75, depth: [0.9, 3.4], turn: 2.0, pat: 40, kind: 9, cols: ['#ffd21f', '#ffe36a', '#fff3b0'], finCol: '#ffe066', eye: '#161616', decay: 1.0, growMax: 40, price: 50, rarity: 0 },
  { id: 'butterfly', name: '月光蝶', tip: '白底橘纹的蝴蝶鱼，眼睛上有一道黑眼罩', group: '海鱼', real: true, len: [0.6, 0.75], h: 0.55, w: 0.09, ped: 0.06, sM: 0.42, tailType: 'truncate', tail: { len: 0.22, spread: 0.22, fork: 0.15 }, dorsalType: 'spiny', dorsal: [0.28, 0.84, 0.18], anal: 0.2, pect: 1.3, speed: 0.6, depth: [0.9, 3.2], turn: 2.2, pat: 47, kind: 9, cols: ['#f6efe2', '#ff8a1f', '#e2d6bf'], finCol: '#f4e6cf', eye: '#1b1b1b', decay: 0.95, growMax: 38, price: 45, rarity: 0 },
  { id: 'sardine', name: '沙丁鱼', tip: '银亮的小鱼挤成一群，侧线泛着蓝光', group: '海鱼', real: true, len: [0.34, 0.44], h: 0.24, w: 0.12, ped: 0.06, sM: 0.34, tailType: 'fork', tail: { len: 0.3, spread: 0.22, fork: 0.85 }, dorsalType: 'soft', dorsal: [0.42, 0.62, 0.1], pect: 1.2, speed: 1.1, depth: [1.6, 4.2], turn: 3.4, pat: 48, kind: 9, cols: ['#8fb7d9', '#2b5b8c', '#eef4f8'], finCol: '#dbe7f0', eye: '#1a1a1a', school: true, decay: 1.25, growMax: 24, price: 28, rarity: 0 },
  { id: 'snapper', name: '红鲷', tip: '一身喜庆的粉红，身上撒着淡淡的浅色斑点', group: '海鱼', real: true, len: [0.72, 0.9], h: 0.44, w: 0.17, ped: 0.1, sM: 0.38, tailType: 'fork', tail: { len: 0.32, spread: 0.28, fork: 0.72 }, dorsalType: 'spiny', dorsal: [0.26, 0.78, 0.15], anal: 0.11, pect: 1.7, speed: 0.8, depth: [1.0, 3.4], turn: 2.0, pat: 43, kind: 9, cols: ['#e2556b', '#ffd6c9', '#f7b4bd'], finCol: '#f08a98', eye: '#d9c27a', decay: 1.1, growMax: 45, price: 220, rarity: 1 },
  { id: 'grouper', name: '石斑鱼', tip: '石头一样沉稳的大嘴鱼，身上是一块块斑驳的迷彩', group: '海鱼', real: true, len: [0.9, 1.12], h: 0.42, w: 0.2, ped: 0.11, sM: 0.36, belly: 1.05, tailType: 'round', tail: { len: 0.28, spread: 0.3, fork: 0.05 }, dorsalType: 'spiny', dorsal: [0.22, 0.82, 0.16], anal: 0.1, pect: 1.8, speed: 0.55, depth: [0.7, 2.4], turn: 1.6, pat: 44, kind: 9, cols: ['#8f6a45', '#5a3d22', '#d8c3a5'], finCol: '#a9865f', eye: '#c9a24a', decay: 1.0, growMax: 55, price: 300, rarity: 1 },
  { id: 'parrot', name: '鹦嘴鱼', tip: '长着一张像鹦鹉喙的嘴，青绿的身子缀着粉色的斑', group: '海鱼', real: true, len: [0.85, 1.05], h: 0.42, w: 0.19, ped: 0.1, sM: 0.38, tailType: 'truncate', tail: { len: 0.3, spread: 0.28, fork: 0.35 }, dorsalType: 'spiny', dorsal: [0.22, 0.82, 0.14], anal: 0.1, pect: 1.6, beak: true, speed: 0.7, depth: [0.9, 3.2], turn: 1.9, pat: 44, kind: 9, cols: ['#2fb894', '#ff7f9e', '#bfe9d9'], finCol: '#5fd3b4', eye: '#e8b04a', decay: 1.05, growMax: 50, price: 280, rarity: 1 },
  { id: 'boxfish', name: '角箱鲀', tip: '方方正正的黄色小盒子，头顶还长着两只小角', group: '海鱼', real: true, len: [0.5, 0.62], h: 0.44, w: 0.34, ped: 0.12, sM: 0.34, boxy: true, tailType: 'fan', tail: { len: 0.24, spread: 0.24, fork: 0.05 }, dorsalType: 'soft', dorsal: [0.55, 0.72, 0.12], anal: 0.08, pect: 1.6, horn: true, speed: 0.45, depth: [0.8, 2.6], turn: 2.0, pat: 43, kind: 9, cols: ['#ffd23f', '#2b2416', '#fff1b8'], finCol: '#ffe27a', eye: '#1a1a1a', decay: 0.95, growMax: 35, price: 240, rarity: 1 },
  { id: 'barracuda', name: '梭鱼', tip: '细长银亮的海上猎手，会突然像箭一样冲出去', group: '海鱼', real: true, len: [1.2, 1.45], h: 0.2, w: 0.13, ped: 0.07, sM: 0.3, tailType: 'crescent', tail: { len: 0.32, spread: 0.24, fork: 0.88 }, dorsalType: 'twin', dorsal: [0.3, 0.42, 0.08], anal: 0.07, pect: 1.4, speed: 1.25, depth: [1.4, 4.2], turn: 2.6, pat: 41, kind: 9, cols: ['#b9c6cf', '#3f4d57', '#eef3f5'], finCol: '#d3dde3', eye: '#d9c27a', dash: true, decay: 1.2, growMax: 60, price: 640, rarity: 2 },
  { id: 'tuna', name: '金枪鱼', tip: '流线型的大块头，背深腹银，尾鳍像一弯新月', group: '海鱼', real: true, len: [1.45, 1.75], h: 0.44, w: 0.25, ped: 0.06, sM: 0.32, tailType: 'crescent', tail: { len: 0.4, spread: 0.36, fork: 0.95 }, dorsalType: 'spiny', dorsal: [0.28, 0.56, 0.18], anal: 0.1, pect: 2.2, speed: 1.05, depth: [1.8, 4.6], turn: 1.6, pat: 40, kind: 9, cols: ['#264a7a', '#12233d', '#dfe6ec'], finCol: '#cfd9e0', eye: '#c9c27a', dash: true, decay: 1.4, growMax: 65, price: 880, rarity: 2 },
  { id: 'mahi', name: '鲯鳅', tip: '额头上隆起的绿色大鱼，背鳍从头顶一直飘到尾巴', group: '海鱼', real: true, len: [1.3, 1.55], h: 0.4, w: 0.16, ped: 0.05, sM: 0.25, hump: 0.16, belly: 1.05, tailType: 'crescent', tail: { len: 0.42, spread: 0.38, fork: 0.9 }, dorsalType: 'long', dorsal: [0.06, 0.94, 0.34], anal: 0.1, pect: 2.0, speed: 1.1, depth: [1.6, 4.4], turn: 1.8, pat: 43, kind: 9, cols: ['#5fc93e', '#ffd43b', '#e6f5b8'], finCol: '#2e9ad6', eye: '#e8d27a', decay: 1.25, growMax: 60, price: 760, rarity: 2 },
  // 淡水鱼（8）
  { id: 'zebra', name: '斑马鱼', tip: '银蓝色的小鱼身上有几道平行条纹，喜欢成群游动', group: '淡水鱼', real: true, len: [0.32, 0.42], h: 0.2, w: 0.1, ped: 0.06, sM: 0.34, tailType: 'fork', tail: { len: 0.26, spread: 0.18, fork: 0.5 }, dorsalType: 'soft', dorsal: [0.42, 0.62, 0.09], pect: 1.2, speed: 1.05, depth: [1.4, 4.0], turn: 3.4, pat: 42, kind: 9, cols: ['#a9c7e8', '#2a66c8', '#f0f6fb'], finCol: '#cfe1f2', eye: '#1a1a1a', school: true, decay: 1.25, growMax: 22, price: 25, rarity: 0 },
  { id: 'molly', name: '黑玛丽', tip: '通体乌黑发亮，游起来像一小块会摆尾的墨玉', group: '淡水鱼', real: true, len: [0.42, 0.55], h: 0.32, w: 0.15, ped: 0.09, sM: 0.4, tailType: 'fan', tail: { len: 0.34, spread: 0.32, fork: 0.05 }, dorsalType: 'soft', dorsal: [0.3, 0.72, 0.14], pect: 1.4, speed: 0.7, depth: [1.2, 3.6], turn: 2.0, pat: 40, kind: 9, cols: ['#1b1d22', '#343a46', '#4a5160'], finCol: '#2a2d34', eye: '#b9c4d0', decay: 1.05, growMax: 30, price: 30, rarity: 0 },
  { id: 'platy', name: '月光鱼', tip: '橘红的小身子点缀着黑斑，尾巴像一把小扇子', group: '淡水鱼', real: true, len: [0.38, 0.5], h: 0.3, w: 0.14, ped: 0.08, sM: 0.4, tailType: 'fan', tail: { len: 0.28, spread: 0.26, fork: 0.05 }, dorsalType: 'soft', dorsal: [0.32, 0.68, 0.12], pect: 1.3, speed: 0.85, depth: [1.2, 3.6], turn: 2.4, pat: 43, kind: 9, cols: ['#f2643a', '#2a1a18', '#ffd9a8'], finCol: '#ff9a5e', eye: '#f2e2b0', decay: 1.15, growMax: 26, price: 32, rarity: 0 },
  { id: 'cory', name: '鼠鱼', tip: '贴着缸底的小装甲鱼，嘴边两撇小胡子一抖一抖', group: '淡水鱼', real: true, len: [0.36, 0.48], h: 0.28, w: 0.24, ped: 0.08, sM: 0.38, belly: 0.82, tailType: 'fork', tail: { len: 0.26, spread: 0.2, fork: 0.55 }, dorsalType: 'soft', dorsal: [0.28, 0.52, 0.24], anal: 0.06, pect: 2.0, barbel: 0.12, adipose: true, speed: 0.5, depth: [0.5, 1.4], turn: 2.2, pat: 43, kind: 9, cols: ['#b9a27d', '#4d3d2a', '#e9dfc8'], finCol: '#cbb894', eye: '#2a2018', bottom: true, decay: 0.95, growMax: 30, price: 42, rarity: 0 },
  { id: 'discus', name: '七彩神仙鱼', tip: '圆滚滚的彩色圆盘，身上有一道道竖纹，慢悠悠地游', group: '淡水鱼', real: true, len: [0.75, 0.92], h: 0.95, w: 0.1, ped: 0.08, sM: 0.42, tailType: 'fan', tail: { len: 0.16, spread: 0.24, fork: 0.02 }, dorsalType: 'long', dorsal: [0.14, 0.88, 0.36], anal: 0.34, pect: 1.5, speed: 0.45, depth: [1.0, 3.2], turn: 1.6, pat: 41, kind: 9, cols: ['#e86a3a', '#2aa6b8', '#ffe0c2'], finCol: '#e99a5a', eye: '#e2452f', decay: 0.95, growMax: 45, price: 360, rarity: 1 },
  { id: 'oscar', name: '地图鱼', tip: '深色身子上铺着橘红的斑块，像一张会游的地图', group: '淡水鱼', real: true, len: [0.85, 1.05], h: 0.46, w: 0.2, ped: 0.11, sM: 0.38, belly: 1.05, tailType: 'round', tail: { len: 0.3, spread: 0.3, fork: 0.05 }, dorsalType: 'long', dorsal: [0.2, 0.76, 0.2], anal: 0.14, pect: 1.7, speed: 0.65, depth: [1.0, 3.2], turn: 1.8, pat: 44, kind: 9, cols: ['#3a3a2c', '#ff7a2a', '#9a8f70'], finCol: '#5a4a2a', eye: '#d9a441', decay: 1.1, growMax: 50, price: 260, rarity: 1 },
  { id: 'bichir', name: '恐龙鱼', tip: '长条形的老古董，背上排着一串小鳍，喜欢贴着缸底', group: '淡水鱼', real: true, len: [1.0, 1.25], h: 0.2, w: 0.16, ped: 0.1, sM: 0.58, belly: 0.9, tailType: 'fan', tail: { len: 0.18, spread: 0.16, fork: 0.05 }, dorsalType: 'long', dorsal: [0.18, 0.85, 0.08], anal: 0.05, pect: 1.5, speed: 0.45, depth: [0.5, 1.5], turn: 2.0, pat: 44, kind: 9, cols: ['#8a8a5a', '#3a3524', '#d9d2a8'], finCol: '#a8a06e', eye: '#c9b06a', bottom: true, decay: 0.95, growMax: 50, price: 300, rarity: 1 },
  { id: 'flowerhorn', name: '罗汉鱼', tip: '额头上鼓起一个圆圆的肉瘤，一身红艳艳的彩斑', group: '淡水鱼', real: true, len: [0.85, 1.05], h: 0.52, w: 0.2, ped: 0.11, sM: 0.38, hump: 0.28, belly: 1.05, tailType: 'fan', tail: { len: 0.3, spread: 0.32, fork: 0.05 }, dorsalType: 'long', dorsal: [0.18, 0.84, 0.26], anal: 0.18, pect: 1.8, speed: 0.65, depth: [0.9, 3.0], turn: 1.8, pat: 43, kind: 9, cols: ['#e8574a', '#ff9fa8', '#ffe3d6'], finCol: '#ff8a8f', eye: '#e8c06a', decay: 1.15, growMax: 55, price: 720, rarity: 2 },
  // 螺（4）
  { id: 'ramshorn', name: '红苹果螺', tip: '扁扁的红色螺旋壳，慢慢啃着缸底的小家伙', group: '螺', real: true, len: [0.34, 0.46], h: 0.38, w: 0.34, shellType: 'ramshorn', speed: 0.25, depth: [0.5, 1.3], turn: 1.8, pat: 50, kind: 10, cols: ['#c9402e', '#ff8a5a', '#f2b8a0'], finCol: '#e06a48', eye: '#1a1210', bottom: true, decay: 0.8, growMax: 28, price: 35, rarity: 0 },
  { id: 'trumpet', name: '宝塔螺', tip: '高塔一样的细长螺壳，喜欢一头扎进缸底慢慢挪', group: '螺', real: true, len: [0.42, 0.56], h: 0.5, w: 0.28, shellType: 'trumpet', speed: 0.22, depth: [0.5, 1.2], turn: 1.6, pat: 50, kind: 10, cols: ['#7a5a3a', '#d9b884', '#c9b090'], finCol: '#9a7a52', eye: '#1a1210', bottom: true, decay: 0.8, growMax: 30, price: 30, rarity: 0 },
  { id: 'nerite', name: '斑马洋葱螺', tip: '圆圆亮亮的壳上绕着黑黄相间的条纹', group: '螺', real: true, len: [0.32, 0.42], h: 0.38, w: 0.32, shellType: 'nerite', speed: 0.24, depth: [0.5, 1.4], turn: 1.8, pat: 50, kind: 10, cols: ['#d9a024', '#2a2018', '#f2d48a'], finCol: '#c99424', eye: '#141210', bottom: true, decay: 0.8, growMax: 32, price: 180, rarity: 1 },
  { id: 'mystery', name: '黄金神秘螺', tip: '金黄色的圆壳像一颗小果子，壳口总盖着圆圆的厣', group: '螺', real: true, len: [0.38, 0.5], h: 0.42, w: 0.36, shellType: 'mystery', speed: 0.24, depth: [0.5, 1.4], turn: 1.8, pat: 50, kind: 10, cols: ['#f2b81f', '#8a5a10', '#ffe9a8'], finCol: '#e0a61c', eye: '#141210', bottom: true, decay: 0.8, growMax: 35, price: 200, rarity: 1 },
  // 贝类（4）
  { id: 'mussel', name: '河蚌', tip: '两片长长的壳微微张着，默默滤着水里的浮游生物', group: '贝类', real: true, len: [0.55, 0.72], h: 0.36, w: 0.24, valveType: 'mussel', speed: 0.12, depth: [0.5, 1.2], turn: 1.2, pat: 51, kind: 11, cols: ['#5a6b4a', '#2a3324', '#b9c2a0'], finCol: '#6f8058', eye: '#0d0d0d', bottom: true, filter: true, decay: 0.7, growMax: 35, price: 45, rarity: 0 },
  { id: 'clam', name: '文蛤', tip: '圆圆润润的浅色贝壳，偶尔张开一条小缝', group: '贝类', real: true, len: [0.4, 0.52], h: 0.4, w: 0.3, valveType: 'clam', speed: 0.12, depth: [0.5, 1.2], turn: 1.2, pat: 51, kind: 11, cols: ['#d9c7a0', '#8a6a4a', '#f5eed9'], finCol: '#c9b48a', eye: '#0d0d0d', bottom: true, filter: true, decay: 0.7, growMax: 30, price: 35, rarity: 0 },
  { id: 'scallop', name: '扇贝', tip: '一把会开合的橘粉色小扇子，壳边还排着一圈小眼睛', group: '贝类', real: true, len: [0.42, 0.56], h: 0.46, w: 0.28, valveType: 'scallop', speed: 0.18, depth: [0.5, 1.4], turn: 1.4, pat: 51, kind: 11, cols: ['#e8845a', '#ffd9c2', '#7a3a2a'], finCol: '#f29468', eye: '#0d0d0d', bottom: true, filter: true, decay: 0.75, growMax: 35, price: 220, rarity: 1 },
  { id: 'pearloyster', name: '珍珠贝', tip: '粗糙的深色贝壳里藏着一颗会泛虹彩的珍珠', group: '贝类', real: true, len: [0.5, 0.65], h: 0.42, w: 0.3, valveType: 'pearloyster', speed: 0.1, depth: [0.5, 1.2], turn: 1.2, pat: 51, kind: 11, cols: ['#4a3f52', '#b9a8c9', '#f0e9f5'], finCol: '#6a5a72', eye: '#0d0d0d', bottom: true, filter: true, decay: 0.75, growMax: 40, price: 560, rarity: 2 },
  // 节肢动物（4）
  { id: 'cherry', name: '樱花虾', tip: '通体粉红半透明的小虾，长须一抖一抖地贴着缸底找吃的', group: '节肢动物', real: true, len: [0.3, 0.42], h: 0.2, w: 0.16, crustType: 'shrimp', speed: 0.6, depth: [0.5, 1.6], turn: 2.6, pat: 40, kind: 12, cols: ['#e8452a', '#ff9a8a', '#ffe1d6'], finCol: '#ff8a70', eye: '#141010', bottom: true, decay: 1.0, growMax: 24, price: 38, rarity: 0 },
  { id: 'fiddler', name: '招潮蟹', tip: '一只大钳子举得高高的，横着身子在缸底巡逻', group: '节肢动物', real: true, len: [0.38, 0.5], h: 0.26, w: 0.34, crabType: 'fiddler', sideways: true, speed: 0.55, depth: [0.5, 1.4], turn: 2.0, pat: 40, kind: 13, cols: ['#e85a3a', '#ffb08a', '#f6e2c8'], finCol: '#ff8a5a', eye: '#141010', bottom: true, decay: 0.95, growMax: 32, price: 210, rarity: 1 },
  { id: 'hermit', name: '寄居蟹', tip: '背着借来的螺旋壳，一受惊就把身子缩进去', group: '节肢动物', real: true, len: [0.5, 0.65], h: 0.42, w: 0.38, crabType: 'hermit', sideways: true, speed: 0.45, depth: [0.5, 1.5], turn: 1.8, pat: 50, kind: 13, cols: ['#b77a4a', '#3a2a20', '#f2d9b8'], finCol: '#c98a5a', eye: '#141010', bottom: true, decay: 0.9, growMax: 38, price: 540, rarity: 2 },
  { id: 'horseshoe', name: '鲎', tip: '圆拱形的甲壳后面拖着一条细长的尾剑，是从远古游来的活化石', group: '节肢动物', real: true, len: [0.7, 0.9], h: 0.3, w: 0.5, crabType: 'horseshoe', speed: 0.35, depth: [0.5, 1.2], turn: 1.4, pat: 40, kind: 13, cols: ['#6b5a3a', '#3a2e1e', '#c9b68a'], finCol: '#8a7650', eye: '#1a140c', bottom: true, decay: 0.85, growMax: 45, price: 620, rarity: 2 },
  // 两栖动物（4）
  { id: 'pacman', name: '角蛙', tip: '圆滚滚的一团，蹲在缸底张着大嘴等食物', group: '两栖动物', real: true, len: [0.4, 0.55], h: 0.42, w: 0.4, amphType: 'pacman', speed: 0.25, depth: [0.5, 1.2], turn: 1.6, pat: 43, kind: 14, cols: ['#b9c24a', '#6b4a2a', '#f2e8b8'], finCol: '#c9b95a', eye: '#d9a441', bottom: true, decay: 0.85, growMax: 36, price: 480, rarity: 2 },
  { id: 'treefrog', name: '红眼树蛙', tip: '一身翠绿，一双红宝石似的大眼睛，橘色的脚趾很醒目', group: '两栖动物', real: true, len: [0.4, 0.52], h: 0.28, w: 0.24, amphType: 'treefrog', speed: 0.5, depth: [0.8, 2.6], turn: 2.2, pat: 40, kind: 14, cols: ['#3fbf4a', '#ff8a1f', '#f2f6d0'], finCol: '#ff8a1f', eye: '#ff3b2f', decay: 0.9, growMax: 30, price: 580, rarity: 2 },
  { id: 'newt', name: '东方蝾螈', tip: '背上黑褐色，肚子却亮着橘红色的警告色', group: '两栖动物', real: true, len: [0.42, 0.55], h: 0.22, w: 0.16, amphType: 'newt', speed: 0.4, depth: [0.5, 1.5], turn: 2.0, pat: 91, kind: 15, cols: ['#2e2b26', '#ff7a1a', '#e8e0d0'], finCol: '#4a443a', eye: '#d9c08a', bottom: true, decay: 0.85, growMax: 32, price: 460, rarity: 2 },
  { id: 'axolotl', name: '六角恐龙', tip: '粉粉嫩嫩的小家伙，脑袋两侧长着六簇羽毛似的外鳃', group: '两栖动物', real: true, len: [0.62, 0.8], h: 0.3, w: 0.26, amphType: 'axolotl', speed: 0.35, depth: [0.5, 1.6], turn: 1.8, pat: 90, kind: 15, cols: ['#f2c9cf', '#e2708a', '#fff2f2'], finCol: '#f7b9c6', eye: '#2a1a1a', bottom: true, decay: 0.8, growMax: 42, price: 600, rarity: 2 },
];
// ── 2.1 习性：给每种鱼指定一种生活原型（定义见 world.js 的 HABITS）。不改动 SPECIES 的
// 顺序（下标还决定着摆尾节奏），只在这里按 id 补上 habit 字段。
const HABIT_OF = {
  neon: 'school', guppy: 'school', candy: 'school',
  koi: 'roam', ray: 'roam', flying: 'roam', dragon: 'roam', oar: 'roam', whale: 'roam', 'mech-drone': 'roam',
  shark: 'hunt', angler: 'hunt', sword: 'hunt', sail: 'hunt', pike: 'hunt',
  gold: 'play', betta: 'play', clown: 'play', mandarin: 'play', phoenix: 'play', 'mech-octopus': 'play',
  puffer: 'calm', angel: 'calm', seahorse: 'calm', 'mech-turtle': 'calm', disc: 'calm', lion: 'calm', aurora: 'calm',
  eel: 'bottom', catfish: 'bottom', salamander: 'bottom', 'mech-crab': 'bottom', goby: 'bottom',
  jelly: 'drift', 'mech-jelly': 'drift',
  // 2.5 写实物种
  sardine: 'school', zebra: 'school', cory: 'bottom', bichir: 'bottom',
  tang: 'roam', yelltang: 'roam', snapper: 'roam', grouper: 'roam', parrot: 'roam', oscar: 'roam', platy: 'roam', molly: 'roam', flowerhorn: 'roam', treefrog: 'roam',
  butterfly: 'calm', boxfish: 'calm', discus: 'calm',
  barracuda: 'hunt', tuna: 'hunt', mahi: 'hunt',
  ramshorn: 'bottom', trumpet: 'bottom', nerite: 'bottom', mystery: 'bottom',
  mussel: 'bottom', clam: 'bottom', scallop: 'bottom', pearloyster: 'bottom',
  cherry: 'bottom', fiddler: 'bottom', hermit: 'bottom', horseshoe: 'bottom',
  pacman: 'bottom', newt: 'bottom', axolotl: 'bottom',
};
SPECIES.forEach((s, i) => { s.seed = i * 1.7 + 0.4; s.growMax = s.growMax || 40; s.baseDepth = s.depth.slice(); s.habit = HABITS[HABIT_OF[s.id]] ? HABIT_OF[s.id] : 'roam'; });
// 2.5：经典 35 种全部集齐后解锁写实 35 种（解锁逻辑在 main.js，这里只给出两组 id）
export const CLASSIC_IDS = SPECIES.filter((s) => !s.real).map((s) => s.id);
export const REAL_IDS = SPECIES.filter((s) => s.real).map((s) => s.id);

// A taller tank gives the fish a taller band to swim in: every species keeps its own shape of
// band, only stretched with the water column. The base band is kept so this can be called again.
export function setTankHeight(k) {
  const f = Number.isFinite(k) && k > 0 ? k : 1;
  for (const s of SPECIES) s.depth = [s.baseDepth[0] * f, s.baseDepth[1] * f];
}

const NAMES = ['小光', '阿霓', '比特', '零号', '闪闪', '波波', '量子', '像素', '脉冲', '星尘', '回声', '信标', '哈希', '阿福', '泡泡', '豆包', '布丁', '麻薯', '团子', '年糕', '汤圆', '可乐', '雪碧', '奶茶', '咖啡', '芝士', '栗子', '核桃', '花生', '瓜子', '小七', '十一', '阿澈', '小满', '芒种', '冬至', '夏至', '惊蛰', '谷雨', '霜降', '小满', '云朵', '闪电', '磁带', '软盘', '光盘', '路由', '显卡', '风扇', '主板', '电池', '天线', '卫星', '彗星', '流星', '极光', '晨曦', '暮色', '午夜', '黎明'];
const LEVELS = [[0, '陌生'], [20, '熟悉'], [50, '亲近'], [80, '挚友']];

export const stageOf = (f) => (f.growth < f.sp.growMax * 0.3 ? '幼鱼' : f.growth < f.sp.growMax * 0.75 ? '亚成体' : '成鱼');
export const levelOf = (f) => { let n = LEVELS[0][1]; for (const [v, name] of LEVELS) if (f.affection >= v) n = name; return n; };
// 幼鱼 0.6 → 成鱼 1.0：len 就是成鱼在缸里占的长度（最大的那一维）
export const sizeOf = (f) => 0.6 + 0.4 * smoothstep(0, f.sp.growMax, f.growth);

// 漂浮型：真正的水母（半透明、跟着水母的钟罩脉动）和机械水母（金属罩、上下漂）共用同一套漂动逻辑
const floats = (k) => !!(k.jelly || k.float);

// 速度差距放大：以 0.75 为基准做幂次拉伸（2.1 起指数 1.45，原来 1.35）。
// 现在旗鱼能到 1.76、飞鱼 1.57、剑鱼 1.40，金鱼 0.42、海马 0.25、水母 0.11；再配合性格只做
// ±12% 的小修正后，不同鱼种的游速档位不会被随机性格抹平，快慢一眼就分得出来。
const speedOf = (k) => 0.75 * Math.pow(Math.max(0.05, k.speed) / 0.75, 1.45);

// 2.1 习性：查出一只鱼的生活原型；某个倍率没写就当 1（兴趣倍率）或 0（范围等）。
const habitOf = (k) => HABITS[k && k.habit] || HABITS.roam;
// 某个行为兴趣的综合倍率：习性 × 性格（任一没写就乘 1）
const hmul = (tr, hb, key) => (tr && tr[key] != null ? tr[key] : 1) * (hb && hb[key] != null ? hb[key] : 1);

// 2.1 性格按习性加权抽取：群游的鱼多活泼好奇，猎手多贪吃好动，贪玩的鱼多淘气好奇，
// 悠闲和底栖的鱼多慵懒害羞。抽一次仍然只消耗一个 Math.random()。
const HABIT_TRAITS = {
  school: { lively: 3, curious: 2, playful: 1.5, clingy: 2, glutton: 1.2, shy: 1, lazy: 0.5 },
  roam: { lively: 2, curious: 1.5, glutton: 1.5, playful: 1.2, clingy: 1, shy: 0.8, lazy: 1 },
  hunt: { glutton: 2, lively: 2.2, playful: 1.5, curious: 1, clingy: 0.8, shy: 0.5, lazy: 0.4 },
  play: { playful: 2.8, curious: 2.4, lively: 2.2, clingy: 1.4, glutton: 1, shy: 0.6, lazy: 0.4 },
  calm: { lazy: 2.8, shy: 1.8, clingy: 1.8, glutton: 1, curious: 0.7, playful: 0.5, lively: 0.5 },
  bottom: { lazy: 2, glutton: 2, shy: 1.4, clingy: 1, curious: 1, playful: 0.8, lively: 0.7 },
  drift: { lazy: 2, shy: 1.5, curious: 1, clingy: 1, glutton: 1, playful: 0.4, lively: 0.4 },
};
function pickTrait(sp) {
  const w = HABIT_TRAITS[sp && sp.habit];
  if (!w) return pick(TRAITS);
  let total = 0;
  for (const t of TRAITS) total += w[t.id] || 1;
  let r = Math.random() * total;
  for (const t of TRAITS) { r -= w[t.id] || 1; if (r < 0) return t; }
  return TRAITS[0];
}

// 机械章鱼会在几套霓虹配色之间慢慢切换
const OCTO_PALETTES = [
  ['#ff5fa2', '#b46bff', '#140a30'],
  ['#19e6ff', '#7bffb2', '#06201a'],
  ['#ffe14a', '#ff7a1a', '#2a1408'],
].map((p) => p.map((h) => new THREE.Color(h)));

// ───────────────────────────── growth ─────────────────────────────
// Growth is kept in "points" (0..growMax) so old saves stay valid, but every source adds a
// fraction of growMax: that way a bite and an hour of waiting are worth the same for a neon
// tetra and for a shark.
const NO_BUFF = { grow: 0, aff: 0, hunger: 0 };
const buffOf = (f) => f.buff || NO_BUFF;
const grow = (f, frac) => { f.growth = Math.min(f.sp.growMax, f.growth + frac * f.sp.growMax); };
const growthRate = (f) => CARE.GROW_PER_HOUR / 3600
  * (f.satiety < 25 ? CARE.GROW_HUNGRY : 1)
  * (1 + CARE.GROW_AFFECTION * f.affection / 100)
  * (1 + buffOf(f).grow)
  * (f.led ? 1 + CARE.LEADER_BONUS : 1);          // following a 领航鱼
// a glutton keeps eating up to 100%; everybody else stops at FULL_SATIETY
const fullAt = (f) => (f.trait ? f.trait.full : CARE.FULL_SATIETY);
const mixHex = (h1, h2, t) => '#' + new THREE.Color(h1).lerp(new THREE.Color(h2), t).getHexString();
const shiftHue = (hex, d) => { const c = new THREE.Color(hex), hsl = {}; c.getHSL(hsl); c.setHSL((hsl.h + d) % 1, hsl.s, hsl.l); return '#' + c.getHexString(); };
// what a mutation does to the colours a fish was born with
const mutCols = (base, mut) => {
  if (mut === 'hue') return base.map((h, i) => shiftHue(h, i === 0 ? 0.33 : i === 1 ? 0.18 : 0.05));
  if (mut === 'albino') return ['#f2fbff', '#bfe6ff', '#3a4a66'];
  if (mut === 'gold') return ['#ffe08a', '#ffb020', '#5a3a0a'];
  if (mut === 'ghost') return ['#d8f4ff', '#8fd8ff', '#22344e'];
  // 流光的颜色在 place() 里随时间流动；这里先给一组静态的彩虹色，预览和图标都靠它
  if (mut === 'rainbow') return base.map((h, i) => shiftHue(h, i * 0.11));
  return base;
};

// ───────────────────────────── 2.2 外观基因（孟德尔遗传） ─────────────────────────────
// 每个基因座有两条等位基因：花色 c / 花纹 p 是复等位（GENES 里排在前面的显性，排在前面的那条
// 表现出来），鳍型 f / 体型 b 不完全显性（杂合 = 中间款），公母 s 只有二态鱼种才有
// （母 XX、公 XY）。纯外观：不影响成长、饥饿、卖价。
const LOCI = [['c', 'color'], ['p', 'pattern'], ['f', 'fin'], ['b', 'body']];
const BASE_SHAPE = { tail: 1, fin: 1, bulk: 1 };
// 花纹等位的 shader 编号（31–35 对应 FISH_FS 里 2.2 新增的五种花纹）
const ALT_PAT = { O: 31, B: 32, I: 33, T: 34, G: 35 };
const dimorphic = (sp) => APPEAR.DIMORPHIC.includes(typeof sp === 'string' ? sp : sp && sp.id);

// 本地 LCG：把种子摊成确定的 0..1 序列。野生基因型直接复用 f.seed，读档与测试都稳定，
// 而且不额外消耗 Math.random。
function prngFromSeed(seed) {
  let a = Math.floor((Number.isFinite(seed) ? seed : 0.5) * 4294967296) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const alleleDef = (locus, id) => GENES[locus].alleles.find((a) => a.id === id) || null;
// 一对等位按「显性在前」排成固定顺序；不认识的等位丢掉：只剩一条就纯合，两条都不认识就用默认基因型
const DEFAULT_PAIR = { color: 'CC', pattern: 'PP', fin: 'Ff', body: 'Bb' };
function normPair(locus, a, b) {
  const al = GENES[locus].alleles;
  const va = alleleDef(locus, a) ? a : null, vb = alleleDef(locus, b) ? b : null;
  if (!va && !vb) return DEFAULT_PAIR[locus];
  const x = va || vb, y = vb || va;
  return al.findIndex((q) => q.id === x) <= al.findIndex((q) => q.id === y) ? x + y : y + x;
}
const sexPair = (s) => (String(s == null ? '' : Array.isArray(s) ? s.join('') : s).toUpperCase().includes('Y') ? 'XY' : 'XX');
// 旧存档 / 旧蛋没有 g 时由 id 稳定地定公母，不消耗随机数
const sexFromId = (id) => { let h = 0; const t = String(id || ''); for (let i = 0; i < t.length; i++) h = (Math.imul(h, 31) + t.charCodeAt(i)) >>> 0; return h % 2 ? 'XY' : 'XX'; };
const defaultGenotype = () => ({ c: 'CC', p: 'PP', f: 'Ff', b: 'Bb' });
// 存档格式：g 可以是 "CW|PO|Ff|Bb|XY" 这样的字符串、同名字段的对象，或 ['CW','PO','Ff','Bb','XY'] 数组
function parseGenotype(raw, sp) {
  if (!raw) return null;
  let o = null;
  if (typeof raw === 'string') {
    const seg = raw.trim().split(/[\s|,/]+/).filter(Boolean);
    if (seg.length >= 4) o = { c: seg[0], p: seg[1], f: seg[2], b: seg[3], s: seg[4] };
    else { const t = raw.replace(/[\s|,/]+/g, ''); if (t.length >= 8) o = { c: t.slice(0, 2), p: t.slice(2, 4), f: t.slice(4, 6), b: t.slice(6, 8), s: t.slice(8, 10) }; }
  } else if (Array.isArray(raw)) {
    if (raw.length >= 4) o = { c: raw[0], p: raw[1], f: raw[2], b: raw[3], s: raw[4] };
  } else if (typeof raw === 'object') o = raw;
  if (!o) return null;
  const two = (v) => (Array.isArray(v) ? v.join('') : String(v == null ? '' : v));
  const g = {
    c: normPair('color', two(o.c)[0], two(o.c)[1]),
    p: normPair('pattern', two(o.p)[0], two(o.p)[1]),
    f: normPair('fin', two(o.f)[0], two(o.f)[1]),
    b: normPair('body', two(o.b)[0], two(o.b)[1]),
  };
  if (dimorphic(sp)) { const sv = two(o.s != null ? o.s : o.sex); g.s = sv ? sexPair(sv) : null; }
  return g;
}
function genotypeStr(g) { return g ? [g.c, g.p, g.f, g.b].concat(g.s ? [g.s] : []).join('|') : undefined; }
// 基因型 → 表型：花色、花纹取显性那条；鳍型 / 体型按 F / B 的个数分三档；公母看有没有 Y
const FIN_NAME = { big: GENES.fin.alleles[0].name, mid: APPEAR.FIN_MID, small: GENES.fin.alleles[1].name };
const BODY_NAME = { round: GENES.body.alleles[0].name, mid: APPEAR.BODY_MID, slim: GENES.body.alleles[1].name };
const SEX_NAME = { f: APPEAR.SEX.X, m: APPEAR.SEX.Y };
function phenotypeOf(g) {
  const nF = (g.f[0] === 'F' ? 1 : 0) + (g.f[1] === 'F' ? 1 : 0);
  const nB = (g.b[0] === 'B' ? 1 : 0) + (g.b[1] === 'B' ? 1 : 0);
  return {
    color: g.c[0], pattern: g.p[0],
    fin: nF === 2 ? 'big' : nF === 1 ? 'mid' : 'small',
    body: nB === 2 ? 'round' : nB === 1 ? 'mid' : 'slim',
    sex: g.s ? (g.s.includes('Y') ? 'm' : 'f') : null,
  };
}
// 表型 → 外形倍率：鳍型决定尾/鳍大小，体型决定身子胖瘦；二态鱼种的公鱼更大更艳、母鱼更小巧
function shapeOf(ph) {
  let tail = ph.fin === 'big' ? 1.16 : ph.fin === 'small' ? 0.84 : 1;
  let fin = tail, bulk = ph.body === 'round' ? 1.1 : ph.body === 'slim' ? 0.9 : 1;
  if (ph.sex === 'm') { fin *= 1.12; tail *= 1.15; bulk *= 0.97; }
  else if (ph.sex === 'f') { fin *= 0.9; tail *= 0.87; bulk *= 1.05; }
  const r3 = (v) => Math.round(v * 1000) / 1000;
  return { tail: r3(tail), fin: r3(fin), bulk: r3(bulk) };
}
// 花纹只加在鱼形 / 刺豚 / 海马 / 灯笼鱼上（鳐鱼、水母、机械体保持本来的纹路）
const patternApplies = (sp) => sp.kind === 0 || sp.kind === 3 || sp.kind === 4 || sp.kind === 5 || sp.kind === 9 || !!sp.real;
const patIdFor = (sp, ph) => (patternApplies(sp) && ALT_PAT[ph.pattern] ? ALT_PAT[ph.pattern] : sp.pat);

// 花色配色：以鱼种本来的三色为底做 HSL 变换（原色不变，换彩交换主色与辅色），
// 再按公母微调浓淡。按「鱼种:花色:公母」缓存，返回新数组，避免被别处改掉。
const PAL_T = { W: [0.035, 1.06, 1.03], K: [-0.05, 0.92, 1.05], M: [0.02, 0.72, 1.16], D: [-0.02, 1.08, 0.80] };
const hslOf = (hex) => { const c = new THREE.Color(hex), o = {}; c.getHSL(o); return o; };
const hexOf = (h, s, l) => { const c = new THREE.Color(); c.setHSL(((h % 1) + 1) % 1, clamp(s, 0, 1), clamp(l, 0, 1)); return '#' + c.getHexString(); };
const shiftHsl = (hex, hd, sm, lm) => { const o = hslOf(hex); return hexOf(o.h + hd, o.s * sm, o.l * lm); };
function allelePalette(sp, allele, sex) {
  const base = sp.cols;
  let cols;
  if (allele === 'S') cols = [base[1], base[0], base[2]];
  else if (allele === 'C' || !PAL_T[allele]) cols = base.slice();
  else {
    const t = PAL_T[allele];
    cols = base.map((h, i) => { const k = i === 2 ? 0.5 : 1; return shiftHsl(h, t[0] * k, 1 + (t[1] - 1) * k, 1 + (t[2] - 1) * k); });
  }
  if (sex === 'm' || sex === 'f') {
    const sm = sex === 'm' ? 1.1 : 0.9, lm = sex === 'm' ? 1.03 : 0.97;
    cols = cols.map((h) => { const o = hslOf(h); return hexOf(o.h, o.s * sm, o.l * lm); });
  }
  return cols;
}
const palCache = new Map();
function paletteFor(sp, g) {
  const sex = g.s ? (g.s.includes('Y') ? 'm' : 'f') : null;
  const key = `${sp.id}:${g.c[0]}:${sex || '-'}`;
  let v = palCache.get(key);
  if (!v) { v = allelePalette(sp, g.c[0], sex); palCache.set(key, v); }
  return v.slice();
}
// 旧存档只有 cols 没有 g：按各花色调色板与它的 RGB 距离找最接近的花色等位（平手取靠前的显性）
function genotypeFromCols(sp, cols) {
  const g = defaultGenotype();
  if (!Array.isArray(cols) || cols.length < 2) return g;
  const target = cols.map((h) => new THREE.Color(h));
  let best = 'C', bestD = Infinity;
  for (const a of GENES.color.alleles) {
    const p = allelePalette(sp, a.id, null);
    let d = 0;
    for (let i = 0; i < 3; i++) {
      const c = new THREE.Color(p[i] || p[p.length - 1]), t = target[Math.min(i, target.length - 1)];
      d += (c.r - t.r) ** 2 + (c.g - t.g) ** 2 + (c.b - t.b) ** 2;
    }
    if (d < bestD - 1e-9) { bestD = d; best = a.id; }
  }
  g.c = best + best;
  return g;
}
// 孟德尔遗传：一次 Math.random 做种子，之后全在本地 LCG 里走；每个基因座从双亲各拿一条等位，
// 各基因座独立自由组合。公母：二态鱼种的子代各从双亲拿一条性染色体（YY 视为 XY）。
function mendelGenotype(ga, gb, sp) {
  const rng = prngFromSeed(Math.random());
  const pick1 = (pair) => (pair ? pair[rng() < 0.5 ? 0 : 1] : null);
  const dg = defaultGenotype();
  const child = (locus, key) => normPair(locus, pick1((ga && ga[key]) || dg[key]), pick1((gb && gb[key]) || dg[key]));
  const g = { c: child('color', 'c'), p: child('pattern', 'p'), f: child('fin', 'f'), b: child('body', 'b') };
  if (dimorphic(sp)) {
    const sa = ga && ga.s ? sexPair(ga.s) : (rng() < 0.5 ? 'XX' : 'XY');
    const sb = gb && gb.s ? sexPair(gb.s) : (rng() < 0.5 ? 'XX' : 'XY');
    const x = (pick1(sa) || 'X') + (pick1(sb) || 'X');
    g.s = x.includes('Y') ? 'XY' : 'XX';
  }
  return g;
}
// 野生个体（鱼店、漂流瓶、开局送的鱼……）：按等位权重各抽两条，公母硬币一枚
function rollGenotypeFrom(sp, seed) {
  const rng = prngFromSeed(seed);
  const draw = (locus) => {
    const al = GENES[locus].alleles;
    let total = 0; for (const a of al) total += a.w;
    let r = rng() * total;
    for (const a of al) { r -= a.w; if (r < 0) return a.id; }
    return al[0].id;
  };
  const g = {};
  for (const [key, locus] of LOCI) g[key] = normPair(locus, draw(locus), draw(locus));
  if (dimorphic(sp)) g.s = rng() < 0.5 ? 'XX' : 'XY';
  return g;
}
const rollGenotype = (sp) => rollGenotypeFrom(sp, Math.random());

// 鱼卡上的文字：外观（公母 / 花色 / 花纹 / 鳍型 / 体型）与基因型（两字符一对）
function appearText(sp, g) {
  if (!g) return '';
  const ph = phenotypeOf(g), c = (alleleDef('color', ph.color) || GENES.color.alleles[0]).name;
  const p = (alleleDef('pattern', ph.pattern) || GENES.pattern.alleles[0]).name;
  const out = [];
  if (dimorphic(sp)) out.push(ph.sex === 'm' ? SEX_NAME.m : SEX_NAME.f);
  out.push(c);
  if (patternApplies(sp)) out.push(p);
  out.push(FIN_NAME[ph.fin], BODY_NAME[ph.body]);
  return out.join(' · ');
}
function genesText(sp, g) {
  if (!g) return '';
  const out = [`花色 ${g.c}`, `花纹 ${g.p}`, `鳍型 ${g.f}`, `体型 ${g.b}`];
  if (dimorphic(sp)) out.push(`公母 ${g.s || 'XX'}`);
  return out.join(' · ');
}
// 后代预测：每个基因座按配子 50/50 算出表型概率（不算公母），只用于鱼卡里的孟德尔提示
const phenoOfLocus = (locus, pair) => {
  if (locus === 'color' || locus === 'pattern') return pair[0];
  if (locus === 'fin') { const n = (pair[0] === 'F' ? 1 : 0) + (pair[1] === 'F' ? 1 : 0); return n === 2 ? 'big' : n === 1 ? 'mid' : 'small'; }
  const n = (pair[0] === 'B' ? 1 : 0) + (pair[1] === 'B' ? 1 : 0);
  return n === 2 ? 'round' : n === 1 ? 'mid' : 'slim';
};
function locusPreview(locus, pa, pb, names, order0) {
  const al = GENES[locus].alleles, def = al[0].id + al[0].id;
  const p = pa || def, q = pb || def, counts = new Map();
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const ph = phenoOfLocus(locus, normPair(locus, p[i], q[j]));
    counts.set(ph, (counts.get(ph) || 0) + 1);
  }
  const order = order0 || al.map((x) => x.id);
  return [...counts.entries()].sort((u, v) => v[1] - u[1] || order.indexOf(u[0]) - order.indexOf(v[0]))
    .map(([id, n]) => `${names[id] || id} ${Math.round((n / 4) * 100)}%`).join(' · ');
}
function breedPreview(a, b) {
  if (!a || !b) return [];
  const ga = a.g || defaultGenotype(), gb = b.g || defaultGenotype();
  const colorNames = Object.fromEntries(GENES.color.alleles.map((x) => [x.id, x.name]));
  const patNames = Object.fromEntries(GENES.pattern.alleles.map((x) => [x.id, x.name]));
  const lines = [{ k: '花色', v: locusPreview('color', ga.c, gb.c, colorNames) }];
  if (patternApplies(a.sp) || patternApplies(b.sp)) lines.push({ k: '花纹', v: locusPreview('pattern', ga.p, gb.p, patNames) });
  lines.push({ k: '鳍型', v: locusPreview('fin', ga.f, gb.f, FIN_NAME, ['big', 'mid', 'small']) });
  lines.push({ k: '体型', v: locusPreview('body', ga.b, gb.b, BODY_NAME, ['round', 'mid', 'slim']) });
  return lines;
}

// ───────────────────────────── geometry ─────────────────────────────
class FB {
  constructor() { this.pos = []; this.part = []; this.up = []; this.eye = []; this.idx = []; this.n = 0; }
  v(x, y, z, part, up, ex = 0, ey = 0) { this.pos.push(x, y, z); this.part.push(part); this.up.push(up); this.eye.push(ex, ey); return this.n++; }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 1));
    g.setAttribute('aUp', new THREE.Float32BufferAttribute(this.up, 1));
    g.setAttribute('aEye', new THREE.Float32BufferAttribute(this.eye, 2));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

// 2.2 把鳍型 / 体型 / 公母的倍率摊到鱼种参数上，再交给原来的建模函数：每条鱼的外形都烘进
// 自己那份几何体里，缩放仍是等比的，所以成鱼占的长度始终等于 len。
function shapeSpec(sp, sh) {
  const k = { ...sp };
  k.h = sp.h * sh.bulk; k.w = sp.w * sh.bulk; k.ped = sp.ped * sh.bulk;
  k.tail = { ...sp.tail, len: sp.tail.len * sh.tail, spread: sp.tail.spread * (1 + (sh.tail - 1) * 0.75) };
  k.dorsal = [sp.dorsal[0], sp.dorsal[1], sp.dorsal[2] * sh.fin];
  k.pect = (sp.pect || 1) * sh.fin;
  if (sp.bill) k.bill = sp.bill * sh.fin;
  if (sp.barbel) k.barbel = sp.barbel * (0.9 + 0.1 * sh.fin);
  return k;
}
// 机械体的体型基因：把高和宽一起缩放，法线重算
function scaleYZ(g, s) {
  if (s === 1) return g;
  const a = g.attributes.position.array;
  for (let i = 1; i < a.length; i += 3) { a[i] *= s; a[i + 2] *= s; }
  g.attributes.position.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

// Local frame: snout at +0.5, tail stalk at -0.5, +Y up, Z lateral.
// aPart: 0 body, 1 fin, 2 eye.   aUp: normalised height on the body.
function fishGeometry(k) {
  const fb = new FB(), hh = k.h * 0.5, ped = k.ped * 0.5, sM = k.sM || 0.36;
  const shape = (s) => (s < sM ? Math.sqrt(1 - (1 - s / sM) ** 2) : ped / hh + (1 - ped / hh) * (1 - smoothstep(0, 1, (s - sM) / (1 - sM))));
  const top = (s) => hh * shape(s), bot = (s) => hh * 0.94 * shape(s), wid = (s) => k.w * 0.5 * Math.pow(shape(s), 0.85);
  const X = (s) => 0.5 - s;
  const NS = k.eel ? 44 : 18, NR = k.eel ? 8 : 10, rings = [];
  for (let j = 0; j <= NS; j++) {
    const s = j / NS, ring = [];
    for (let i = 0; i < NR; i++) {
      const a = (i / NR) * TAU, cy = Math.cos(a), sz = Math.sin(a), y = (cy >= 0 ? top(s) : bot(s)) * cy;
      ring.push(fb.v(X(s), y, wid(s) * sz * (1 - 0.18 * cy * cy), 0, y / hh));
    }
    rings.push(ring);
  }
  for (let j = 0; j < NS; j++) for (let i = 0; i < NR; i++) {
    const i2 = (i + 1) % NR;
    fb.quad(rings[j][i], rings[j + 1][i], rings[j + 1][i2], rings[j][i2]);
  }
  const cap = fb.v(X(1) - 0.015, 0, 0, 0, 0);
  for (let i = 0; i < NR; i++) fb.idx.push(rings[NS][i], cap, rings[NS][(i + 1) % NR]);

  const strip = (base, edge, n, up) => {
    const a = [], b = [];
    for (let i = 0; i <= n; i++) { const t = i / n; a.push(fb.v(base(t)[0], base(t)[1], base(t)[2], 1, up)); b.push(fb.v(edge(t)[0], edge(t)[1], edge(t)[2], 1, up)); }
    for (let i = 0; i < n; i++) fb.quad(a[i], a[i + 1], b[i + 1], b[i]);
  };
  const tl = k.tail;
  const tailBase = (t) => [X(1) + 0.02, lerp(-ped, ped, t), 0];
  const tailEdge = (t) => {
    const u = 2 * t - 1, f = 1 - tl.fork * (1 - Math.pow(Math.abs(u), 1.4));
    return [X(1) - tl.len * f, lerp(-tl.spread, tl.spread, u), 0];
  };
  if (tl.double) for (const side of [-1, 1]) {
    const r = side * 0.5;
    strip(tailBase, (t) => { const e = tailEdge(t); return [e[0], e[1] * Math.cos(r), e[1] * Math.sin(r)]; }, 6, 0);
  } else strip(tailBase, tailEdge, 6, 0);

  const [d0, d1, dh] = k.dorsal;
  if (k.sailFin) {
    // 一张立起来的帆：从背脊升起，帆的顶边向左右两边张开，所以正面看也是立体的
    const N = 14, rows = [], pos = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, s = lerp(d0, d1, t);
      const hgt = dh * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.65)), 0.7) + 0.006;
      const zw = k.w * 0.78 * (0.25 + 0.75 * Math.sin(Math.PI * t));
      const bx = X(s), by = top(s) * 0.96, ax = bx - hgt * 0.4, ay = top(s) + hgt;
      rows.push([fb.v(bx, by, 0, 1, 1), fb.v(ax, ay, zw, 1, 1), fb.v(ax, ay, -zw, 1, 1)]);
      pos.push({ bx, by, ax, ay });
    }
    for (let i = 0; i < N; i++) {
      const A = rows[i], B = rows[i + 1], p = pos[i], q = pos[i + 1];
      // 参照点在帆骨上：这样两片帆面的法线分别朝上、朝外
      const cx = (p.ax + q.ax) / 2, cy = (p.by + q.by) / 2;
      quadOut(fb, A[0], B[0], B[1], A[1], cx, cy, 0);
      quadOut(fb, A[0], A[2], B[2], B[0], cx, cy, 0);
    }
  } else {
    strip((t) => { const s = lerp(d0, d1, t); return [X(s), top(s) * 0.97, 0]; },
      (t) => { const s = lerp(d0, d1, t), h = dh * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.65)), 0.7) + 0.004; return [X(s) - h * 0.4, top(s) + h, 0]; }, k.eel ? 16 : 6, 1);
  }
  if (!k.eel) strip((t) => { const s = lerp(0.68, 0.82, t); return [X(s), -bot(s) * 0.97, 0]; },
    (t) => { const s = lerp(0.68, 0.82, t), h = 0.075 * Math.sin(Math.PI * Math.pow(t, 0.6)) + 0.004; return [X(s) - h * 0.5, -bot(s) - h, 0]; }, 4, -1);

  const pf = k.pect || 1;
  for (const side of [-1, 1]) {
    const s = 0.25, ax = X(s), ay = -bot(s) * 0.35, az = side * wid(s) * 0.9;
    fb.quad(fb.v(ax, ay, az, 1, -0.3), fb.v(ax - 0.06 * pf, ay + 0.035 * pf, az + side * 0.085 * pf, 1, -0.3), fb.v(ax - 0.15 * pf, ay - 0.03 * pf, az + side * 0.06 * pf, 1, -0.3), fb.v(ax - 0.05 * pf, ay - 0.05 * pf, az + side * 0.02, 1, -0.3));
    if (!k.eel) {
      const s2 = 0.5, px = X(s2), py = -bot(s2) * 0.85, pz = side * wid(s2) * 0.5;
      fb.quad(fb.v(px, py, pz, 1, -0.8), fb.v(px - 0.04, py - 0.02, pz + side * 0.04, 1, -0.8), fb.v(px - 0.1, py - 0.07, pz + side * 0.025, 1, -0.8), fb.v(px - 0.03, py - 0.06, pz, 1, -0.8));
    }
    // eye
    const er = 0.022 * (k.h / 0.27) + 0.006, ex = X(0.085), ey = top(0.085) * 0.28, ez = side * wid(0.085) * 0.9, rows = [];
    for (let j = 0; j <= 3; j++) {
      const phi = (j / 3) * Math.PI, row = [];
      for (let i = 0; i < 6; i++) {
        const th = (i / 6) * TAU;
        row.push(fb.v(ex + Math.cos(phi) * Math.cos(th) * er, ey + Math.cos(phi) * Math.sin(th) * er, ez + Math.sin(phi) * er * 0.6, 2, 0, Math.cos(phi) * Math.cos(th), Math.cos(phi) * Math.sin(th)));
      }
      rows.push(row);
    }
    for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) {
      const i2 = (i + 1) % 6;
      fb.quad(rows[j][i], rows[j + 1][i], rows[j + 1][i2], rows[j][i2]);
    }
  }
  // 剑鱼的长吻：一段向前伸出去、四棱收尖的刀刃（自带发光，是 part 5）
  if (k.bill) {
    const N = 10, x0 = 0.42, bl = k.bill, rows = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, x = x0 + bl * t;
      const hh = lerp(0.042, 0.003, t), ww = lerp(0.04, 0.005, t);
      rows.push([fb.v(x, hh, ww, 5, t), fb.v(x, hh, -ww, 5, t), fb.v(x, -hh, -ww, 5, t), fb.v(x, -hh, ww, 5, t)]);
    }
    for (let i = 0; i < N; i++) {
      const A = rows[i], B = rows[i + 1], cx = x0 + bl * ((i + 0.5) / N);
      for (let q = 0; q < 4; q++) {
        const q2 = (q + 1) % 4;
        quadOut(fb, A[q], A[q2], B[q2], B[q], cx, 0, 0);
      }
    }
  }
  // 鲶鱼的两撇触须：从嘴角伸出去、越靠尖端越细（part 6，着色器里单独摆动）
  if (k.barbel) {
    for (const side of [-1, 1]) {
      const N = 8, rows = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const x = X(0.05) + k.barbel * (1.1 * Math.sin(t * 1.4) - 0.25 * t);
        const y = -0.035 - 0.075 * t * t;
        const z = side * (wid(0.05) * 0.85 + 0.055 * Math.sin(t * 1.2));
        rows.push([fb.v(x, y + 0.007, z, 6, t), fb.v(x, y - 0.007, z, 6, t)]);
      }
      for (let i = 0; i < N; i++) {
        const A = rows[i], B = rows[i + 1];
        quadOut(fb, A[0], A[1], B[1], B[0], X(0.05), -0.05, side * wid(0.05));
      }
    }
  }
  // 娃娃鱼的四条小腿
  if (k.legs) {
    for (const side of [-1, 1]) {
      for (const s of [0.3, 0.58]) {
        cone(fb, X(s), -bot(s) * 0.75, side * wid(s) * 0.65, 0.05, -1, side * 0.5, 0.024, 0.085, 1);
      }
    }
  }
  return fb.build();
}

// Ray: flat body, snout at +0.5, wings along Z. aUp carries the flap weight (0 at the spine, 1 at the tip).
function rayGeometry(v = BASE_SHAPE) {
  const fb = new FB(), NX = 16, NZ = 12, X = (s) => 0.5 - s;
  const half = (s) => (0.5 * Math.pow(Math.sin(Math.PI * Math.pow(clamp(s / 0.8, 0, 1), 0.62)), 0.8) + 0.012) * v.tail;
  const thick = (s) => (0.075 * Math.pow(Math.sin(Math.PI * Math.pow(clamp(s / 0.8, 0, 1), 0.5)), 0.8) + 0.004) * v.bulk;
  for (const sign of [1, -1]) {
    const grid = [];
    for (let j = 0; j <= NX; j++) {
      const s = (j / NX) * 0.8, row = [];
      for (let i = 0; i <= NZ; i++) {
        const u = (i / NZ) * 2 - 1, a = Math.abs(u);
        row.push(fb.v(X(s) - a * a * 0.1, sign * thick(s) * Math.pow(1 - a, 1.5) * (sign > 0 ? 1 : 0.7), half(s) * u, 0, a));
      }
      grid.push(row);
    }
    for (let j = 0; j < NX; j++) for (let i = 0; i < NZ; i++) {
      if (sign > 0) fb.quad(grid[j][i], grid[j + 1][i], grid[j + 1][i + 1], grid[j][i + 1]);
      else fb.quad(grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]);
    }
  }
  // tail whip
  const a = [], b = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10, x = X(0.8) - t * 0.5 * v.tail, w = 0.016 * (1 - t) + 0.003; a.push(fb.v(x, 0, -w, 0, 0)); b.push(fb.v(x, 0, w, 0, 0)); }
  for (let i = 0; i < 10; i++) fb.quad(a[i], a[i + 1], b[i + 1], b[i]);
  return fb.build();
}

// Jellyfish: dome (aPart 0, aUp 0 at the top → 1 at the rim) plus tentacles (aPart 4, aUp 0 at the root → 1 at the tip).
function jellyGeometry(v = BASE_SHAPE) {
  const fb = new FB(), SEG = 22, bu = v.bulk;
  const lathe = (prof, scallop) => {
    const rings = [];
    prof.forEach(([r, y], j) => {
      const ring = [];
      for (let i = 0; i < SEG; i++) {
        const a = (i / SEG) * TAU, rr = r * (1 + (scallop && j >= prof.length - 3 ? 0.06 * Math.sin(a * 8) : 0));
        ring.push(fb.v(Math.cos(a) * rr, y, Math.sin(a) * rr, 0, j / (prof.length - 1)));
      }
      rings.push(ring);
    });
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < SEG; i++) {
      const i2 = (i + 1) % SEG;
      fb.quad(rings[j][i], rings[j + 1][i], rings[j + 1][i2], rings[j][i2]);
    }
  };
  const dome = (prof) => prof.map(([r, y]) => [r * bu, y * bu]);
  lathe(dome([[0.0, 0.3], [0.13, 0.285], [0.25, 0.24], [0.35, 0.17], [0.42, 0.08], [0.455, 0.0], [0.46, -0.06], [0.41, -0.1]]), true);
  lathe(dome([[0.0, 0.2], [0.14, 0.18], [0.25, 0.11], [0.31, 0.02]]), false);
  const ribbon = (ang, r, y0, y1, w0, w1, n) => {
    const cx = Math.cos(ang), cz = Math.sin(ang), tx = -cz, tz = cx, a = [], b = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, w = lerp(w0, w1, t), y = lerp(y0, y1, t);
      a.push(fb.v(cx * r - tx * w, y, cz * r - tz * w, 4, t)); b.push(fb.v(cx * r + tx * w, y, cz * r + tz * w, 4, t));
    }
    for (let i = 0; i < n; i++) fb.quad(a[i], a[i + 1], b[i + 1], b[i]);
  };
  for (let i = 0; i < 10; i++) ribbon((i / 10) * TAU, 0.38 * bu, -0.06 * bu, (-1.25 - (i % 3) * 0.12) * v.tail, 0.014, 0.004, 10);
  for (let i = 0; i < 4; i++) ribbon((i / 4) * TAU + 0.4, 0.1 * bu, 0.06 * bu, -0.85 * v.tail, 0.06, 0.02, 8);
  return fb.build();
}

// ── helpers for the shapes below ───────────────────────────────────────────
// The shaders light the outside of a body only, so every triangle is wound to face away from a
// point inside the shape instead of trusting the order the vertices happened to be written in.
function orientTri(fb, k, cx, cy, cz) {
  const p = fb.pos, idx = fb.idx, a = idx[k] * 3, b = idx[k + 1] * 3, c = idx[k + 2] * 3;
  const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
  const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const mx = (p[a] + p[b] + p[c]) / 3 - cx, my = (p[a + 1] + p[b + 1] + p[c + 1]) / 3 - cy, mz = (p[a + 2] + p[b + 2] + p[c + 2]) / 3 - cz;
  if (nx * mx + ny * my + nz * mz < 0) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
}
const triOut = (fb, a, b, c, cx, cy, cz) => { fb.idx.push(a, b, c); orientTri(fb, fb.idx.length - 3, cx, cy, cz); };
const quadOut = (fb, a, b, c, d, cx, cy, cz) => { fb.quad(a, b, c, d); const n = fb.idx.length; orientTri(fb, n - 6, cx, cy, cz); orientTri(fb, n - 3, cx, cy, cz); };
// close a ring with a fan around one vertex; (ix,iy,iz) is a point inside the shape
function capFan(fb, ring, vx, vy, vz, part, up, ix, iy, iz) {
  const c = fb.v(vx, vy, vz, part, up), n = ring.length;
  for (let i = 0; i < n; i++) triOut(fb, ring[i], ring[(i + 1) % n], c, ix, iy, iz);
}
// piecewise-linear profile through [t, value] pairs
const pl = (t, pts) => {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (t <= pts[i][0]) { const [t0, v0] = pts[i - 1], [t1, v1] = pts[i]; return v0 + (v1 - v0) * (t - t0) / (t1 - t0); }
  return pts[pts.length - 1][1];
};
// Catmull-Rom through a list of [x, y] points, t in 0..1
function cr2(pts, t) {
  const n = pts.length - 1, f = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), u = f - i;
  const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n, i + 2)];
  const c = (k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u * u * u);
  return [c(0), c(1)];
}
// sweep an elliptical ring along a path in the XY plane. rx is the radius inside the plane, rz
// across it; upOf(t) is what the shader gets as aUp.
function sweep(fb, pts, NS, NR, rxOf, rzOf, part, upOf) {
  const rings = [], centers = [];
  for (let j = 0; j <= NS; j++) {
    const t = j / NS, [x, y] = cr2(pts, t), [xa, ya] = cr2(pts, t - 0.01), [xb, yb] = cr2(pts, t + 0.01);
    let tx = xb - xa, ty = yb - ya; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    const rx = rxOf(t), rz = rzOf(t), ring = [];
    for (let i = 0; i < NR; i++) {
      const a = (i / NR) * TAU, c = Math.cos(a) * rx, s = Math.sin(a) * rz;
      ring.push(fb.v(x - ty * c, y + tx * c, s, part, upOf(t)));
    }
    rings.push(ring); centers.push([x, y]);
  }
  for (let j = 0; j < NS; j++) for (let i = 0; i < NR; i++) {
    const i2 = (i + 1) % NR, cx = (centers[j][0] + centers[j + 1][0]) / 2, cy = (centers[j][1] + centers[j + 1][1]) / 2;
    quadOut(fb, rings[j][i], rings[j + 1][i], rings[j + 1][i2], rings[j][i2], cx, cy, 0);
  }
  return { rings, centers };
}
// a small cone standing on (bx,by,bz) and pointing along (dx,dy,dz); aUp runs 0 at the base → 1 at the tip
function cone(fb, bx, by, bz, dx, dy, dz, rb, h, part) {
  const dl = Math.hypot(dx, dy, dz) || 1, ox = dx / dl, oy = dy / dl, oz = dz / dl;
  let e1x = -oz, e1y = 0, e1z = ox, el = Math.hypot(e1x, e1z);
  if (el < 1e-3) { e1x = 1; e1z = 0; el = 1; }
  e1x /= el; e1z /= el;
  const e2x = oy * e1z - oz * e1y, e2y = oz * e1x - ox * e1z, e2z = ox * e1y - oy * e1x;
  const base = [];
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU, c = Math.cos(a) * rb, s = Math.sin(a) * rb; base.push(fb.v(bx + e1x * c + e2x * s, by + e1y * c + e2y * s, bz + e1z * c + e2z * s, part, 0)); }
  const tip = fb.v(bx + ox * h, by + oy * h, bz + oz * h, part, 1);
  for (let i = 0; i < 5; i++) triOut(fb, base[i], base[(i + 1) % 5], tip, bx - ox * 0.05, by - oy * 0.05, bz - oz * 0.05);
}
function ball(fb, cx, cy, cz, r, part, up) {
  const NS = 8, NR = 10, rings = [];
  for (let j = 0; j <= NS; j++) {
    const ph = (j / NS) * Math.PI, ring = [];
    for (let i = 0; i < NR; i++) { const th = (i / NR) * TAU; ring.push(fb.v(cx + r * Math.sin(ph) * Math.cos(th), cy + r * Math.cos(ph), cz + r * Math.sin(ph) * Math.sin(th), part, up)); }
    rings.push(ring);
  }
  for (let j = 0; j < NS; j++) for (let i = 0; i < NR; i++) { const i2 = (i + 1) % NR; quadOut(fb, rings[j][i], rings[j + 1][i], rings[j + 1][i2], rings[j][i2], cx, cy, cz); }
}
// a round eye facing sideways; flat < 1 squashes it against the body
function addEye(fb, ex, ey, ez, er, flat = 0.6) {
  const rows = [];
  for (let j = 0; j <= 3; j++) {
    const phi = (j / 3) * Math.PI, row = [];
    for (let i = 0; i < 6; i++) {
      const th = (i / 6) * TAU;
      row.push(fb.v(ex + Math.cos(phi) * Math.cos(th) * er, ey + Math.cos(phi) * Math.sin(th) * er, ez + Math.sin(phi) * er * flat, 2, 0, Math.cos(phi) * Math.cos(th), Math.cos(phi) * Math.sin(th)));
    }
    rows.push(row);
  }
  for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) { const i2 = (i + 1) % 6; fb.quad(rows[j][i], rows[j + 1][i], rows[j + 1][i2], rows[j][i2]); }
}
const finStrip = (fb, base, edge, n, up = 0) => {
  const a = [], b = [];
  for (let i = 0; i <= n; i++) { const t = i / n, p = base(t), q = edge(t); a.push(fb.v(p[0], p[1], p[2], 1, up)); b.push(fb.v(q[0], q[1], q[2], 1, up)); }
  for (let i = 0; i < n; i++) fb.quad(a[i], a[i + 1], b[i + 1], b[i]);
};

// Puffer: a ridged ball with short spikes. kind 3 inflates the whole model and pushes the spikes
// out, so the spikes are their own part (3) with aUp 0 at the base → 1 at the tip.
function pufferGeometry(v = BASE_SHAPE) {
  const fb = new FB(), C = 0.05, R = 0.4 * v.bulk, NS = 22, NR = 22, rings = [];
  for (let j = 0; j <= NS; j++) {
    const u = (2 * j) / NS - 1, r = R * Math.sqrt(Math.max(0, 1 - u * u)), ring = [];
    for (let i = 0; i < NR; i++) {
      const a = (i / NR) * TAU, ridge = 1 + 0.025 * Math.cos(a * 10);
      ring.push(fb.v(C + R * u, r * ridge * Math.cos(a) * 0.96, r * ridge * Math.sin(a) * 0.9, 0, Math.cos(a)));
    }
    rings.push(ring);
  }
  for (let j = 0; j < NS; j++) for (let i = 0; i < NR; i++) { const i2 = (i + 1) % NR; quadOut(fb, rings[j][i], rings[j + 1][i], rings[j + 1][i2], rings[j][i2], C, 0, 0); }
  for (const [u, n, off] of [[-0.72, 6, 0], [-0.4, 8, 0.5], [-0.05, 9, 0], [0.3, 8, 0.5]]) {     // four rows of spikes, none on the face
    const r = R * Math.sqrt(1 - u * u);
    for (let i = 0; i < n; i++) {
      const a = ((i + off) / n) * TAU, x = C + R * u, y = r * Math.cos(a) * 0.96, z = r * Math.sin(a) * 0.9;
      cone(fb, x, y, z, x - C, y, z, 0.03 * v.fin, 0.045 * v.fin, 3);
    }
  }
  const tx0 = C - R * 0.88;
  finStrip(fb, (t) => [tx0, lerp(-0.06, 0.06, t) * (0.6 + 0.4 * v.tail), 0], (t) => [tx0 - 0.198 * v.tail, lerp(-0.15, 0.15, t) * (0.55 + 0.45 * v.tail), 0], 4);
  for (const side of [-1, 1]) {
    const x = C + 0.02, y = -0.03, z = side * R * 0.86, pf = v.fin;
    fb.quad(fb.v(x, y, z, 1, 0), fb.v(x - 0.05 * pf, y + 0.05 * pf, z + side * 0.09 * pf, 1, 0), fb.v(x - 0.14 * pf, y - 0.02 * pf, z + side * 0.07 * pf, 1, 0), fb.v(x - 0.05 * pf, y - 0.05 * pf, z + side * 0.01 * pf, 1, 0));
    addEye(fb, C + R * 0.6 + 0.012, R * 0.44 + 0.012, side * (R * 0.59 + 0.014), 0.07, 0.9);
  }
  return fb.build();
}

// Seahorse: an upright S-shaped body swept along a spine, with a snout, a coronet and a dorsal
// fin. aUp runs 0 at the head → 1 at the tip of the curled tail, which is what the shader sways.
function seahorseGeometry(v = BASE_SHAPE) {
  const fb = new FB(), bu = v.bulk;
  const SP = [[0.02, 0.46], [-0.05, 0.37], [-0.07, 0.25], [0.03, 0.13], [0.11, 0.0], [0.07, -0.14], [-0.02, -0.25], [-0.05, -0.35], [0.02, -0.44], [0.11, -0.43], [0.14, -0.36], [0.09, -0.32]];
  const rx = (t) => pl(t, [[0, 0.078], [0.1, 0.052], [0.28, 0.085], [0.42, 0.105], [0.6, 0.06], [0.8, 0.03], [1, 0.012]]) * bu;
  const rz = (t) => rx(t) * pl(t, [[0, 0.85], [0.3, 0.6], [1, 0.7]]);
  const body = sweep(fb, SP, 44, 12, rx, rz, 0, (t) => t);
  const snout = sweep(fb, [[0.04, 0.44], [0.15, 0.42], [0.27, 0.385]], 6, 8, (t) => pl(t, [[0, 0.046], [0.7, 0.024], [1, 0.033]]) * bu, (t) => pl(t, [[0, 0.042], [0.7, 0.022], [1, 0.03]]) * bu, 0, () => 0.02);
  const capAt = (sw, j, r, part, up) => {                       // close one end of a swept tube
    const [x, y] = sw.centers[j], [x2, y2] = sw.centers[j === 0 ? 1 : j - 1], dx = x - x2, dy = y - y2, dl = Math.hypot(dx, dy) || 1;
    capFan(fb, sw.rings[j], x + (dx / dl) * r, y + (dy / dl) * r, 0, part, up, x2, y2, 0);
  };
  capAt(body, 0, 0.07, 0, 0);
  capAt(body, 44, 0.012, 0, 1);
  capAt(snout, 6, 0.02, 0, 0.02);
  const fa = [], fb2 = [];                                       // dorsal fin on the back
  for (let i = 0; i <= 8; i++) {
    const k = i / 8, t = lerp(0.26, 0.5, k), [x, y] = cr2(SP, t), r = rx(t) * 0.9, h = 0.1 * v.fin * Math.sin(Math.PI * k) + 0.004;
    fa.push(fb.v(x - r, y, 0, 1, t)); fb2.push(fb.v(x - r - h, y - h * 0.25, 0, 1, t));
  }
  for (let i = 0; i < 8; i++) fb.quad(fa[i], fa[i + 1], fb2[i + 1], fb2[i]);
  for (const [x, h] of [[0.0, 0.075], [-0.04, 0.05], [0.035, 0.05]]) triOut(fb, fb.v(x - 0.022, 0.5, 0, 1, 0), fb.v(x + 0.022, 0.5, 0, 1, 0), fb.v(x - 0.012, 0.5 + h, 0, 1, 0), 0, 0, 0);   // coronet
  for (const side of [-1, 1]) addEye(fb, 0.06, 0.45, side * 0.066 * bu, 0.03, 0.85);
  return fb.build();
}

// Anglerfish: a big-headed body with a wide mouth, teeth (part 3), a lure (part 4) and the
// glowing bulb on its end (part 5).
function anglerGeometry(v = BASE_SHAPE) {
  const fb = new FB(), NS = 20, NR = 16, rings = [], bu = v.bulk;
  const prof = (t) => pl(t, [[0, 0.13], [0.12, 0.27], [0.32, 0.36], [0.55, 0.3], [0.8, 0.16], [1, 0.05]]) * bu;
  const X = (t) => 0.45 - 0.85 * t;
  for (let j = 0; j <= NS; j++) {
    const t = j / NS, r = prof(t), ring = [];
    for (let i = 0; i < NR; i++) {
      const a = (i / NR) * TAU, cy = Math.cos(a);
      ring.push(fb.v(X(t), r * cy * (cy < 0 ? 1.06 : 1), r * Math.sin(a) * 0.85, 0, cy));
    }
    rings.push(ring);
  }
  for (let j = 0; j < NS; j++) for (let i = 0; i < NR; i++) { const i2 = (i + 1) % NR; quadOut(fb, rings[j][i], rings[j + 1][i], rings[j + 1][i2], rings[j][i2], X((j + 0.5) / NS), 0, 0); }
  capFan(fb, rings[0], 0.3, -0.02 * bu, 0, 0, -0.9, 0, 0, 0);          // the inside of the mouth
  capFan(fb, rings[NS], X(1) - 0.02, 0, 0, 0, 0, 0, 0, 0);        // tail root
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU, y = 0.13 * bu * Math.cos(a), z = 0.13 * 0.85 * bu * Math.sin(a);
    cone(fb, 0.45, y, z, 0.07, -y * 0.55, -z * 0.55, 0.02 * bu, 0.075 * bu, 3);
  }
  const tx0 = X(1) + 0.02;
  finStrip(fb, (t) => [tx0, lerp(-0.05, 0.05, t), 0], (t) => [tx0 - 0.12 * v.tail, lerp(-0.18, 0.18, t) * (0.6 + 0.4 * v.tail), 0], 4);
  for (const side of [-1, 1]) {
    const x = 0.02 * bu, y = -0.05 * bu, z = side * 0.25 * bu, pf = v.fin * bu;
    fb.quad(fb.v(x, y, z, 1, 0), fb.v(x - 0.06 * pf, y + 0.05 * pf, z + side * 0.1 * pf, 1, 0), fb.v(x - 0.16 * pf, y - 0.03 * pf, z + side * 0.08 * pf, 1, 0), fb.v(x - 0.06 * pf, y - 0.06 * pf, z + side * 0.01 * pf, 1, 0));
    addEye(fb, 0.28 * bu, 0.145 * bu, side * 0.245 * bu, 0.045 * bu, 0.9);
  }
  sweep(fb, [[0.1, 0.28], [0.15, 0.47], [0.29, 0.6], [0.44, 0.57]].map(([x, y]) => [x * bu, y * bu]), 10, 5, (t) => 0.015 - 0.007 * t, (t) => 0.015 - 0.007 * t, 4, (t) => t);
  ball(fb, 0.47 * bu, 0.555 * bu, 0, 0.055 * bu, 5, 1);
  return fb.build();
}

// ── 机械体（kind 6/7/8）共用的零件 ─────────────────────────────────────────
// 一段方截面的锥形杆：从 A 到 B，aUp 从 0（根）走到 1（尖），着色器据此做步态摆动。
function strut(fb, a, b, r0, r1, part, up0 = 0, up1 = 1) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const dl = Math.hypot(dx, dy, dz) || 1;
  const ox = dx / dl, oy = dy / dl, oz = dz / dl;
  let e1x = -oz, e1y = 0, e1z = ox, el = Math.hypot(e1x, e1z);
  if (el < 1e-3) { e1x = 1; e1y = 0; e1z = 0; el = 1; }
  e1x /= el; e1z /= el;
  const e2x = oy * e1z - oz * e1y, e2y = oz * e1x - ox * e1z, e2z = ox * e1y - oy * e1x;
  const ringAt = (p, r, up) => {
    const out = [];
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * TAU + Math.PI / 4, c = Math.cos(ang) * r, s = Math.sin(ang) * r;
      out.push(fb.v(p[0] + e1x * c + e2x * s, p[1] + e1y * c + e2y * s, p[2] + e1z * c + e2z * s, part, up));
    }
    return out;
  };
  const A = ringAt(a, r0, up0), B = ringAt(b, r1, up1);
  const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, cz = (a[2] + b[2]) / 2;
  for (let i = 0; i < 4; i++) {
    const i2 = (i + 1) % 4;
    quadOut(fb, A[i], A[i2], B[i2], B[i], cx, cy, cz);
  }
}
// 一片扁桨：从 R 到 T，沿 wdir 展开；aUp 从根走到尖。
function blade(fb, r, t, wdir, w0, w1, part, N = 6) {
  const rows = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const px = lerp(r[0], t[0], u), py = lerp(r[1], t[1], u), pz = lerp(r[2], t[2], u);
    const w = lerp(w0, w1, u) * Math.sin(Math.PI * (0.12 + 0.88 * u));
    rows.push([fb.v(px + wdir[0] * w, py + wdir[1] * w, pz + wdir[2] * w, part, u), fb.v(px - wdir[0] * w, py - wdir[1] * w, pz - wdir[2] * w, part, u)]);
  }
  for (let i = 0; i < N; i++) {
    const A = rows[i], B = rows[i + 1];
    fb.quad(A[0], A[1], B[1], B[0]);
  }
}
// 绕 Y 轴的车削面：prof 是一串 [半径, 高度]。
function lathe(fb, prof, part, upOf, scallop) {
  const SEG = 22, rings = [];
  prof.forEach(([r, y], j) => {
    const ring = [];
    for (let i = 0; i < SEG; i++) {
      const a = (i / SEG) * TAU, rr = r * (scallop && j >= prof.length - 2 ? 1 + 0.05 * Math.sin(a * 8) : 1);
      ring.push(fb.v(Math.cos(a) * rr, y, Math.sin(a) * rr, part, upOf ? upOf(j / (prof.length - 1)) : j / (prof.length - 1)));
    }
    rings.push(ring);
  });
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < SEG; i++) {
    const i2 = (i + 1) % SEG;
    quadOut(fb, rings[j][i], rings[j + 1][i], rings[j + 1][i2], rings[j][i2], 0, (prof[j][1] + prof[j + 1][1]) / 2, 0);
  }
  return rings;
}
// 一圈平环（发光的裙边）
function annulus(fb, r0, r1, y, part, N = 28) {
  const a0 = [], a1 = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU, c = Math.cos(a), s = Math.sin(a);
    a0.push(fb.v(c * r0, y, s * r0, part, 0));
    a1.push(fb.v(c * r1, y, s * r1, part, 1));
  }
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; fb.quad(a0[i], a0[j], a1[j], a1[i]); }
}
// 一只椭球壳（壳体、机身）
function ellipsoid(fb, cx, rx, ry, rz, part, seg = 14, ring = 20, upOf) {
  const rings = [];
  for (let j = 0; j <= seg; j++) {
    const u = (2 * j) / seg - 1, r = Math.sqrt(Math.max(0, 1 - u * u)), rr = [];
    for (let i = 0; i < ring; i++) {
      const a = (i / ring) * TAU;
      rr.push(fb.v(cx + rx * u, ry * r * Math.cos(a), rz * r * Math.sin(a), part, upOf ? upOf(j / seg) : Math.cos(a)));
    }
    rings.push(rr);
  }
  for (let j = 0; j < seg; j++) for (let i = 0; i < ring; i++) {
    const i2 = (i + 1) % ring;
    quadOut(fb, rings[j][i], rings[j + 1][i], rings[j + 1][i2], rings[j][i2], cx, 0, 0);
  }
  return rings;
}

// kind 6 —— 机械甲壳。mech: 'crab' 是扁平宽壳 + 两条大钳 + 六条分节腿；
// 'turtle' 是圆拱壳 + 四片桨状鳍。腿与鳍的 aUp 表示从根到尖，着色器拿它做步态摆动。
function mechShellGeometry(sp, v = BASE_SHAPE) {
  const fb = new FB();
  if (sp.mech === 'turtle') {
    // ── 机械海龟：圆拱壳 + 头 + 四片桨鳍
    ellipsoid(fb, 0, 0.4, 0.28, 0.35, 0, 14, 20);
    annulus(fb, 0.2, 0.36, -0.02, 1, 24);                       // 壳沿的一圈金属边
    strut(fb, [0.34, -0.02, 0], [0.44, -0.03, 0], 0.09, 0.07, 0, 0, 0.2);   // 脖子
    ball(fb, 0.5, -0.02, 0, 0.1, 0, 0);                        // 头
    for (const side of [-1, 1]) {
      addEye(fb, 0.53, 0.03, side * 0.055, 0.03, 0.85);
      strut(fb, [0.16, -0.08, side * 0.22], [0.28, -0.16, side * 0.44], 0.08, 0.06, 1, 0, 0.6);
      blade(fb, [0.28, -0.16, side * 0.44], [0.46, -0.12, side * 0.58], [0.55, 0.83, 0], 0.05, 0.16, 1, 5);
      strut(fb, [-0.24, -0.1, side * 0.2], [-0.34, -0.18, side * 0.38], 0.07, 0.05, 1, 0, 0.6);
      blade(fb, [-0.34, -0.18, side * 0.38], [-0.48, -0.13, side * 0.48], [0.55, 0.83, 0], 0.05, 0.13, 1, 5);
    }
    cone(fb, -0.38, -0.06, 0, -1, -0.15, 0, 0.05, 0.13, 1);     // 小尾巴
    return scaleYZ(fb.build(), v.bulk);
  }
  // ── 机械蟹：扁平宽壳 + 两条大钳 + 六条分节腿
  ellipsoid(fb, 0.0, 0.34, 0.13, 0.4, 0, 12, 20);
  annulus(fb, 0.14, 0.28, 0.05, 1, 24);                          // 壳顶的装甲边
  for (const side of [-1, 1]) {
    // 钳子：手臂 + 上下两片钳口（part 7 / part 8，着色器里开合）
    strut(fb, [0.16, 0.0, side * 0.24], [0.48, 0.04, side * 0.34], 0.07, 0.06, 1, 0, 0.25);
    strut(fb, [0.48, 0.04, side * 0.34], [0.62, 0.1, side * 0.33], 0.06, 0.05, 7, 0, 0.45);
    strut(fb, [0.62, 0.1, side * 0.33], [0.92, 0.06, side * 0.28], 0.05, 0.014, 7, 0.45, 1);
    strut(fb, [0.48, 0.0, side * 0.34], [0.62, -0.06, side * 0.33], 0.06, 0.05, 8, 0, 0.45);
    strut(fb, [0.62, -0.06, side * 0.33], [0.92, -0.05, side * 0.28], 0.05, 0.014, 8, 0.45, 1);
    // 六条腿：每条两节，向外下方伸
    for (let i = 0; i < 3; i++) {
      const x = 0.18 - i * 0.2;
      strut(fb, [x, -0.05, side * 0.3], [x - 0.03, -0.01, side * 0.5], 0.045, 0.034, 1, 0, 0.5);
      strut(fb, [x - 0.03, -0.01, side * 0.5], [x - 0.1, -0.26, side * 0.58], 0.034, 0.012, 1, 0.5, 1);
    }
    // 眼睛架在细杆上
    strut(fb, [0.24, 0.07, side * 0.1], [0.33, 0.24, side * 0.14], 0.02, 0.015, 1, 0, 1);
    addEye(fb, 0.35, 0.28, side * 0.15, 0.04, 0.9);
  }
  return scaleYZ(fb.build(), v.bulk);
}

// kind 7 —— 机械触手。mech: 'octopus' 是圆顶头 + 六条分节触手；
// 'jelly' 是金属钟罩 + 四根硬质触手杆 + 一圈发光环。
function mechArmGeometry(sp, v = BASE_SHAPE) {
  const fb = new FB();
  if (sp.mech === 'jelly') {
    // ── 机械水母：金属钟罩 + 发光环 + 四根硬杆
    lathe(fb, [[0.0, 0.42], [0.13, 0.4], [0.26, 0.33], [0.35, 0.19], [0.4, 0.05], [0.41, -0.05], [0.37, -0.1]], 0, (t) => t);
    annulus(fb, 0.28, 0.46, -0.14, 5, 30);                        // 罩沿的一圈发光环
    strut(fb, [0, 0.4, 0], [0, 0.47, 0], 0.03, 0.02, 1, 0, 1);  // 顶部的小天线
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4, cx = Math.cos(a), cz = Math.sin(a);
      strut(fb, [cx * 0.34, -0.08, cz * 0.34], [cx * 0.31, -0.36, cz * 0.31], 0.03, 0.022, 1, 0, 0.5);
      strut(fb, [cx * 0.31, -0.36, cz * 0.31], [cx * 0.24, -0.74, cz * 0.24], 0.022, 0.008, 1, 0.5, 1);
    }
    return scaleYZ(fb.build(), v.bulk);
  }
  // ── 机械章鱼：圆顶头 + 六条分节触手
  lathe(fb, [[0.0, 0.36], [0.13, 0.35], [0.25, 0.29], [0.34, 0.18], [0.39, 0.05], [0.4, -0.04], [0.35, -0.09]], 0, (t) => t);
  annulus(fb, 0.28, 0.38, -0.09, 1, 26);                       // 头与触手之间的金属颈圈
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.25, cx = Math.cos(a), cz = Math.sin(a);
    strut(fb, [cx * 0.26, -0.05, cz * 0.26], [cx * 0.4, -0.24, cz * 0.4], 0.065, 0.048, 1, 0, 0.34);
    strut(fb, [cx * 0.4, -0.24, cz * 0.4], [cx * 0.36, -0.46, cz * 0.36], 0.048, 0.03, 1, 0.34, 0.68);
    strut(fb, [cx * 0.36, -0.46, cz * 0.36], [cx * 0.24, -0.68, cz * 0.24], 0.03, 0.012, 1, 0.68, 1);
  }
  for (const side of [-1, 1]) {
    strut(fb, [0.1, 0.16, side * 0.16], [0.14, 0.2, side * 0.28], 0.03, 0.024, 1, 0, 1);
    addEye(fb, 0.15, 0.2, side * 0.3, 0.05, 0.85);
  }
  ball(fb, 0, 0.36, 0, 0.05, 5, 1);                            // 头顶的小灯
  return scaleYZ(fb.build(), v.bulk);
}

// kind 8 —— 潜航无人机：硬壳机身 + 侧面推进鳍 + 顶部一盏会闪的灯。
function mechDroneGeometry(v = BASE_SHAPE) {
  const fb = new FB();
  ellipsoid(fb, 0, 0.38, 0.15, 0.15, 0, 14, 20);
  cone(fb, 0.3, 0, 0, 1, 0, 0, 0.1, 0.16, 0);                     // 头锥
  cone(fb, -0.34, 0, 0, -1, 0, 0, 0.09, 0.16, 0);                  // 尾喷口
  annulus(fb, 0.04, 0.12, -0.09, 5, 20);                          // 机腹的指示环
  annulus(fb, 0.07, 0.13, -0.02, 5, 20);                          // 尾喷口的指示环
  for (const side of [-1, 1]) {
    // 两条后掠的推进臂，臂端是一盏小灯
    strut(fb, [0.08, -0.01, side * 0.11], [-0.26, -0.03, side * 0.29], 0.04, 0.022, 1, 0, 1);
    ball(fb, -0.28, -0.03, side * 0.3, 0.032, 5, 1);
    addEye(fb, 0.34, 0.03, side * 0.055, 0.035, 0.8);              // 头部两侧的镜头
  }
  strut(fb, [0, 0.12, 0], [0, 0.22, 0], 0.024, 0.02, 1, 0, 1);
  ball(fb, 0, 0.25, 0, 0.055, 5, 1);                                // 顶灯（会闪）
  return scaleYZ(fb.build(), v.bulk);
}

// ── 2.5 写实物种共用的建模零件 ───────────────────────────────────────────────
// Catmull-Rom through a list of [x, y, z] points, t in 0..1
function cr3(pts, t) {
  const n = pts.length - 1, f = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), u = f - i;
  const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n, i + 2)];
  const c = (k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u * u * u);
  return [c(0), c(1), c(2)];
}
// 一根沿 3D 路径 Sweep 的细管：触须、虾须、蝾螈外鳃、虹吸管都用它。
function tube3(fb, pts, NS, NR, rOf, part, upOf) {
  const rings = [], centers = [];
  for (let j = 0; j <= NS; j++) {
    const t = j / NS, [x, y, z] = cr3(pts, t);
    const [xa, ya, za] = cr3(pts, Math.max(0, t - 0.02)), [xb, yb, zb] = cr3(pts, Math.min(1, t + 0.02));
    let tx = xb - xa, ty = yb - ya, tz = zb - za; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    const ux = 0, uy = Math.abs(ty) > 0.9 ? 0 : 1, uz = Math.abs(ty) > 0.9 ? 1 : 0;
    let e1x = ty * uz - tz * uy, e1y = tz * ux - tx * uz, e1z = tx * uy - ty * ux;
    const l1 = Math.hypot(e1x, e1y, e1z) || 1; e1x /= l1; e1y /= l1; e1z /= l1;
    const e2x = ty * e1z - tz * e1y, e2y = tz * e1x - tx * e1z, e2z = tx * e1y - ty * e1x;
    const r = rOf(t), ring = [];
    for (let i = 0; i < NR; i++) {
      const a = (i / NR) * TAU, c = Math.cos(a) * r, s = Math.sin(a) * r;
      ring.push(fb.v(x + e1x * c + e2x * s, y + e1y * c + e2y * s, z + e1z * c + e2z * s, part, upOf ? upOf(t) : t));
    }
    rings.push(ring); centers.push([x, y, z]);
  }
  for (let j = 0; j < NS; j++) for (let i = 0; i < NR; i++) {
    const i2 = (i + 1) % NR;
    quadOut(fb, rings[j][i], rings[j + 1][i], rings[j + 1][i2], rings[j][i2], centers[j][0], centers[j][1], centers[j][2]);
  }
  const c0 = centers[0], c1 = centers[NS];
  capFan(fb, rings[0], c0[0], c0[1], c0[2], part, upOf ? upOf(0) : 0, centers[1][0], centers[1][1], centers[1][2]);
  capFan(fb, rings[NS], c1[0], c1[1], c1[2], part, upOf ? upOf(1) : 1, centers[NS - 1][0], centers[NS - 1][1], centers[NS - 1][2]);
  return { rings, centers };
}

// kind 9 —— 写实鱼：体型轮廓按 sM / belly / hump / boxy 变化，带背鳍、臀鳍、脂鳍、胸鳍、腹鳍、
// 各型尾鳍，以及鹦鹉鱼的喙和箱鲀的角。part 0 身体、1 鳍、2 眼、6 触须、7 喙/角。
function realFishGeometry(sp, v = BASE_SHAPE) {
  const fb = new FB(), fin = v.fin || 1, tailK = v.tail || 1, bulk = v.bulk || 1;
  const hh = sp.h * 0.5 * bulk, ped = sp.ped * 0.5 * bulk, sM = sp.sM || 0.36, boxy = !!sp.boxy;
  const shape = (s) => {
    if (boxy) { const q = 1 - Math.pow(Math.min(1, Math.abs((s - 0.45) / 0.52)), 4); return Math.pow(Math.max(0.04, q), 0.38); }
    return s < sM ? Math.sqrt(Math.max(0, 1 - (1 - s / sM) ** 2)) : ped / hh + (1 - ped / hh) * (1 - smoothstep(0, 1, (s - sM) / (1 - sM)));
  };
  const hump = sp.hump || 0, botMul = sp.belly || 1;
  const top = (s) => hh * shape(s) * (1 + hump * Math.exp(-(((s - 0.24) / 0.14) ** 2)));
  const bot = (s) => hh * 0.94 * shape(s) * botMul;
  const wid = (s) => sp.w * 0.5 * bulk * Math.pow(shape(s), 0.82);
  const X = (s) => 0.5 - s;
  const NS = sM > 0.5 ? 30 : 20, NR = 12, rings = [];
  for (let j = 0; j <= NS; j++) {
    const s = j / NS, ring = [];
    for (let i = 0; i < NR; i++) {
      const a = (i / NR) * TAU, cy = Math.cos(a), sz = Math.sin(a), y = (cy >= 0 ? top(s) : bot(s)) * cy;
      ring.push(fb.v(X(s), y, wid(s) * sz * (1 - 0.16 * cy * cy), 0, y / hh));
    }
    rings.push(ring);
  }
  for (let j = 0; j < NS; j++) for (let i = 0; i < NR; i++) {
    const i2 = (i + 1) % NR;
    fb.quad(rings[j][i], rings[j + 1][i], rings[j + 1][i2], rings[j][i2]);
  }
  const cap = fb.v(X(1) - 0.015, 0, 0, 0, 0);
  for (let i = 0; i < NR; i++) fb.idx.push(rings[NS][i], cap, rings[NS][(i + 1) % NR]);

  const strip = (base, edge, n, up) => {
    const a = [], b = [];
    for (let i = 0; i <= n; i++) { const t = i / n, p = base(t), q = edge(t); a.push(fb.v(p[0], p[1], p[2], 1, up)); b.push(fb.v(q[0], q[1], q[2], 1, up)); }
    for (let i = 0; i < n; i++) fb.quad(a[i], a[i + 1], b[i + 1], b[i]);
  };
  // tail
  const tl = Object.assign({ len: 0.3, spread: 0.24, fork: 0.5 }, sp.tail || {});
  tl.len *= tailK; tl.spread *= (1 + (tailK - 1) * 0.75);
  const tx0 = X(1) + 0.02, tailType = sp.tailType || 'fork';
  strip((t) => [tx0, lerp(-ped, ped, t), 0], (t) => {
    const u = 2 * t - 1, a = Math.abs(u);
    let f;
    if (tailType === 'crescent') f = 1 - 0.94 * (1 - Math.pow(a, 1.7));
    else if (tailType === 'fan' || tailType === 'round') f = Math.sqrt(Math.max(0, 1 - 0.72 * a * a));
    else if (tailType === 'truncate') f = 1 - 0.12 * Math.pow(a, 3);
    else f = 1 - tl.fork * (1 - Math.pow(a, 1.4));
    let x = X(1) - tl.len * f;
    if (tailType === 'lyre') x -= tl.len * 0.25 * Math.pow(a, 3);
    return [x, lerp(-tl.spread, tl.spread, u), 0];
  }, 8, 0);
  // dorsal fin
  const dd = sp.dorsal || [0.3, 0.7, 0.12], d0 = dd[0], d1 = dd[1], dh = dd[2] * fin, dorsalType = sp.dorsalType || 'soft';
  if (dorsalType === 'twin') {
    for (const [a0, a1] of [[0.3, 0.44], [0.54, 0.68]]) strip(
      (t) => { const s = lerp(a0, a1, t); return [X(s), top(s) * 0.97, 0]; },
      (t) => { const s = lerp(a0, a1, t), h = dh * 0.85 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.65)), 0.7) + 0.004; return [X(s) - h * 0.4, top(s) + h, 0]; }, 5, 1);
  } else strip(
    (t) => { const s = lerp(d0, d1, t); return [X(s), top(s) * 0.97, 0]; },
    (t) => {
      const s = lerp(d0, d1, t);
      let h = dh * Math.pow(Math.sin(Math.PI * Math.pow(t, dorsalType === 'long' ? 0.55 : 0.65)), dorsalType === 'long' ? 0.55 : 0.7) + 0.004;
      if (dorsalType === 'spiny') h *= 0.78 + 0.22 * Math.abs(Math.sin(t * Math.PI * 6));
      return [X(s) - h * 0.4, top(s) + h, 0];
    }, dorsalType === 'long' ? 14 : 8, 1);
  // anal fin
  const analH = (sp.anal != null ? sp.anal : 0.08) * fin;
  if (analH > 0.012) strip(
    (t) => { const s = lerp(0.66, 0.84, t); return [X(s), -bot(s) * 0.97, 0]; },
    (t) => { const s = lerp(0.66, 0.84, t), h = analH * Math.sin(Math.PI * Math.pow(t, 0.6)) + 0.003; return [X(s) - h * 0.45, -bot(s) - h, 0]; }, 5, -1);
  // adipose fin
  if (sp.adipose) strip(
    (t) => { const s = lerp(0.8, 0.88, t); return [X(s), top(s) * 0.95, 0]; },
    (t) => { const s = lerp(0.8, 0.88, t), h = 0.05 * fin * Math.sin(Math.PI * t) + 0.003; return [X(s) - h * 0.5, top(s) + h, 0]; }, 3, 1);
  // paired fins (pectoral + pelvic) as small fans
  const pairFin = (s, yFrac, len, drop, out, up) => {
    for (const side of [-1, 1]) {
      const ax = X(s), ay = -bot(s) * yFrac, az = side * wid(s) * 0.86;
      const v1 = fb.v(ax, ay, az, 1, up);
      const v2 = fb.v(ax - len * 0.55, ay - drop * 0.3, az + side * out * 0.8, 1, up);
      const v3 = fb.v(ax - len, ay - drop, az + side * out, 1, up);
      const v4 = fb.v(ax - len * 0.45, ay - drop * 0.55 - 0.006, az + side * 0.012, 1, up);
      triOut(fb, v1, v2, v4, X(s), -bot(s) * 0.2, 0);
      triOut(fb, v2, v3, v4, X(s), -bot(s) * 0.2, 0);
    }
  };
  const pf = sp.pect || 1;
  pairFin(0.25, 0.32, 0.11 * pf, 0.06 * pf, 0.11 * pf, -0.2);
  if (!sp.boxy) pairFin(0.5, 0.9, 0.07 * pf, 0.045 * pf, 0.03 * pf, -0.8);
  // eyes
  const er = 0.024 * (Math.max(sp.h, 0.2) / 0.27) + 0.007;
  const ex = X(0.1), ey = top(0.1) * 0.3, ez = wid(0.1) * 0.92;
  for (const side of [-1, 1]) addEye(fb, ex, ey, side * ez, er, 0.85);
  // barbels
  if (sp.barbel) for (const side of [-1, 1]) {
    const N = 8, rows = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = X(0.05) + sp.barbel * (1.1 * Math.sin(t * 1.4) - 0.25 * t);
      const y = -0.035 - 0.075 * t * t;
      const z = side * (wid(0.05) * 0.85 + sp.barbel * 0.3 * Math.sin(t * 1.2));
      rows.push([fb.v(x, y + 0.007, z, 6, t), fb.v(x, y - 0.007, z, 6, t)]);
    }
    for (let i = 0; i < N; i++) { const A = rows[i], B = rows[i + 1]; quadOut(fb, A[0], A[1], B[1], B[0], X(0.05), -0.05, side * wid(0.05)); }
  }
  // parrotfish beak
  if (sp.beak) for (const sy of [-1, 1]) cone(fb, 0.4, sy * 0.032 * (sp.h / 0.4), 0, 1, sy * 0.22, 0, 0.045 * (sp.h / 0.4), 0.12, 7);
  // boxfish horns
  if (sp.horn) for (const side of [-1, 1]) cone(fb, X(0.15), top(0.15) * 0.92, side * wid(0.15) * 0.5, -0.18, 1, side * 0.28, 0.036, 0.15, 7);
  return fb.build();
}

// kind 10 —— 螺：软体腹足（part 0）、壳（part 1）、眼（part 2）、触角（part 3，aUp 0→1 摆动）
function snailGeometry(sp, v = BASE_SHAPE) {
  const fb = new FB(), bu = v.bulk || 1, fu = v.fin || 1;
  const type = sp.shellType || 'ramshorn';
  // 腹足
  sweep(fb, [[-0.34, -0.14], [-0.12, -0.12], [0.1, -0.12], [0.28, -0.11], [0.38, -0.08]], 18, 10,
    (t) => (0.045 + 0.03 * Math.sin(Math.PI * t)) * bu, (t) => (0.05 + 0.12 * Math.sin(Math.PI * Math.min(1, t * 1.15))) * bu, 0, (t) => -1 + 0.3 * t);
  // 头颈
  sweep(fb, [[0.26, -0.1], [0.33, -0.02], [0.36, 0.05]], 8, 8, (t) => 0.06 * bu * (0.7 + 0.3 * t), (t) => 0.07 * bu * (0.7 + 0.3 * t), 0, () => 0);
  // 两对触角
  for (const side of [-1, 1]) {
    tube3(fb, [[0.34, 0.05, side * 0.045 * bu], [0.41, 0.16, side * 0.07 * bu], [0.44, 0.26, side * 0.085 * bu]], 8, 6, (t) => (0.018 - 0.01 * t) * bu, 3, (t) => t);
    addEye(fb, 0.44, 0.27, side * 0.085 * bu, 0.026 * bu, 0.8);
    tube3(fb, [[0.35, -0.04, side * 0.05 * bu], [0.42, -0.1, side * 0.08 * bu], [0.45, -0.16, side * 0.09 * bu]], 6, 5, (t) => (0.012 - 0.007 * t) * bu, 3, (t) => t);
  }
  const sh = (sp.h / 0.38) * bu;
  if (type === 'ramshorn') {
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14, a = -Math.PI * 0.5 + t * TAU * 1.75, r = (0.05 + 0.26 * Math.pow(t, 0.85)) * sh;
      pts.push([-0.02 + Math.cos(a) * r, 0.12 + Math.sin(a) * r, 0]);
    }
    tube3(fb, pts, 44, 8, (t) => (0.055 + 0.075 * t) * sh * fu, 1, (t) => t);
  } else if (type === 'trumpet') {
    const NS = 18, NR = 12, rings = [];
    for (let j = 0; j <= NS; j++) {
      const t = j / NS, y = -0.08 + t * 0.52 * sh, whorl = t * 4.6;
      const bulge = 0.78 + 0.22 * Math.abs(Math.sin(whorl * Math.PI));
      const r = (0.045 + 0.2 * Math.pow(1 - t, 0.85)) * sh * bulge * (1 + 0.04 * Math.sin(whorl * 6.28));
      const ox = (-0.04 + 0.04 * Math.sin(t * Math.PI * 3.0)) * sh, ring = [];
      for (let i = 0; i < NR; i++) { const a = (i / NR) * TAU; ring.push(fb.v(ox + Math.cos(a) * r, y, Math.sin(a) * r * 0.92, 1, t)); }
      rings.push(ring);
    }
    for (let j = 0; j < NS; j++) for (let i = 0; i < NR; i++) { const i2 = (i + 1) % NR; quadOut(fb, rings[j][i], rings[j + 1][i], rings[j + 1][i2], rings[j][i2], -0.04 * sh, -0.08 + ((j + 0.5) / NS) * 0.52 * sh, 0); }
    const top = fb.v(-0.04 * sh, -0.08 + 0.56 * sh, 0, 1, 1);
    for (let i = 0; i < NR; i++) triOut(fb, rings[NS][i], rings[NS][(i + 1) % NR], top, -0.04 * sh, 0.1 * sh, 0);
    const bot = fb.v(-0.04 * sh, -0.1 * sh, 0, 1, 0);
    for (let i = 0; i < NR; i++) triOut(fb, rings[0][(i + 1) % NR], rings[0][i], bot, -0.04 * sh, 0.1 * sh, 0);
  } else {
    const tall = type === 'mystery' ? 1.0 : 0.82, R = 0.26 * sh, cy = 0.11 * sh;
    const prof = [];
    for (let j = 0; j <= 12; j++) { const t = j / 12, a = t * Math.PI; prof.push([Math.max(0.001, Math.sin(a) * R * (0.85 + 0.15 * Math.sin(a))), cy - Math.cos(a) * R * tall * 0.9]); }
    const SEG = 18, rings = [];
    for (let j = 0; j <= 12; j++) {
      const [r, y] = prof[j], ring = [];
      for (let i = 0; i < SEG; i++) { const a2 = (i / SEG) * TAU; ring.push(fb.v(-0.04 * sh + Math.cos(a2) * r, y, Math.sin(a2) * r * 0.92, 1, j / 12)); }
      rings.push(ring);
    }
    for (let j = 0; j < 12; j++) for (let i = 0; i < SEG; i++) { const i2 = (i + 1) % SEG; quadOut(fb, rings[j][i], rings[j + 1][i], rings[j + 1][i2], rings[j][i2], -0.04 * sh, cy, 0); }
    const spTop = fb.v(-0.04 * sh, cy + R * tall + 0.16 * sh, 0, 1, 1), last = rings[12];
    for (let i = 0; i < SEG; i++) triOut(fb, last[i], last[(i + 1) % SEG], spTop, -0.04 * sh, cy, 0);
    ball(fb, -0.04 * sh, cy + R * tall + 0.1 * sh, 0, 0.045 * sh, 1, 1);
  }
  return fb.build();
}

// kind 11 —— 贝类：两片微微鼓起的壳（part 1 为 +z 壳、part 2 为 -z 壳，aUp 0 铰合部→1 壳缘），
// 里面是软体（part 0）、珍珠（part 3）和扇贝的小眼睛（part 4）。
function bivalveGeometry(sp, v = BASE_SHAPE) {
  const fb = new FB(), bu = v.bulk || 1, fu = v.fin || 1;
  const type = sp.valveType || 'clam';
  let hx = -0.3, hy = -0.12, a0 = 0.12, a1 = 1.5, R0 = 0.58, bulge = 0.18, axS = 1, ayS = 1, wav = 0, ribs = 0;
  if (type === 'mussel') { hx = -0.45; hy = 0.02; a0 = -0.12; a1 = 0.5; R0 = 0.8; bulge = 0.12; axS = 1; ayS = 0.72; }
  else if (type === 'scallop') { hx = 0; hy = -0.34; a0 = 0.7; a1 = 2.44; R0 = 0.56; bulge = 0.16; axS = 0.95; ayS = 0.95; wav = 0.04; ribs = 9; }
  else if (type === 'pearloyster') { hx = -0.3; hy = -0.12; a0 = 0.05; a1 = 1.55; R0 = 0.62; bulge = 0.21; axS = 0.95; ayS = 0.95; wav = 0.035; ribs = 3; }
  bulge *= bu; R0 *= fu;
  for (const side of [1, -1]) {
    const NRA = 16, NR = 8, grid = [];
    for (let j = 0; j <= NR; j++) {
      const rr = j / NR, row = [];
      for (let i = 0; i <= NRA; i++) {
        const u = i / NRA, a = a0 + (a1 - a0) * u;
        const R = R0 * (1 + wav * Math.sin(u * Math.PI * ribs));
        const rad = R * Math.pow(rr, 0.86);
        const px = hx + Math.cos(a) * rad * axS, py = hy + Math.sin(a) * rad * ayS;
        const z = side * bulge * Math.sin(Math.PI * rr) * (0.55 + 0.45 * Math.sin(Math.PI * u));
        row.push(fb.v(px, py, z, side > 0 ? 1 : 2, rr));
      }
      grid.push(row);
    }
    for (let j = 0; j < NR; j++) for (let i = 0; i < NRA; i++) fb.quad(grid[j][i], grid[j + 1][i], grid[j + 1][i + 1], grid[j][i + 1]);
  }
  // 软体 / 外套膜
  const midA = (a0 + a1) / 2, mx = hx + Math.cos(midA) * R0 * 0.45 * axS, my = hy + Math.sin(midA) * R0 * 0.45 * ayS;
  ball(fb, mx, my, 0, R0 * 0.21, 0, 0.5);
  ball(fb, mx - R0 * 0.12, my + 0.02, bulge * 0.35, R0 * 0.13, 0, 0.7);
  ball(fb, mx - R0 * 0.12, my + 0.02, -bulge * 0.35, R0 * 0.13, 0, 0.7);
  if (type === 'pearloyster') ball(fb, mx + R0 * 0.06, my + 0.02, 0, R0 * 0.14, 3, 1);
  if (type === 'scallop') for (const side of [1, -1]) for (let i = 0; i < 7; i++) {
    const a = a0 + (a1 - a0) * (i + 0.5) / 7, R = R0 * 0.96;
    ball(fb, hx + Math.cos(a) * R * axS, hy + Math.sin(a) * R * ayS, side * 0.012, 0.016 * bu, 4, 0);
  }
  return fb.build();
}

// kind 12 —— 虾类：头胸甲（part 0）、分节腹部（part 1，aUp 从头胸→尾扇）、眼（2）、
// 长须（3，aUp 0→1 摆动）、步足（4）、钳臂（5）、上/下钳指（6/7）。
function crustGeometry(sp, v = BASE_SHAPE) {
  const fb = new FB(), bu = v.bulk || 1, fu = v.fin || 1, tu = v.tail || 1;
  const claw = (sp.crustType === 'crayfish' ? 1.5 : 0.78) * fu;
  // 头胸甲
  sweep(fb, [[-0.08, 0.02], [0.08, 0.04], [0.24, 0.03], [0.38, 0.0], [0.47, -0.03]], 14, 10,
    (t) => (0.085 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.8)) + 0.02) * bu,
    (t) => (0.075 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.8)) + 0.018) * bu, 0, (t) => t);
  cone(fb, 0.46, -0.01, 0, 1, 0.08, 0, 0.03 * bu, 0.14 * fu, 0);              // 额剑
  // 腹部
  const sw = sweep(fb, [[-0.06, 0.02], [-0.22, 0.05], [-0.38, 0.03], [-0.5, -0.02], [-0.6, -0.06]], 18, 9,
    (t) => (0.1 - 0.055 * t) * (0.86 + 0.14 * Math.abs(Math.sin(t * Math.PI * 4))) * bu,
    (t) => (0.09 - 0.048 * t) * (0.86 + 0.14 * Math.abs(Math.sin(t * Math.PI * 4))) * bu, 1, (t) => t);
  capFan(fb, sw.rings[18], sw.centers[18][0] - 0.01, sw.centers[18][1], 0, 1, 1, sw.centers[17][0], sw.centers[17][1], 0);
  // 尾扇
  const tbx = -0.6, tby = -0.06;
  for (const [dy, dx] of [[-0.17, -0.16], [-0.04, -0.21], [0.11, -0.16]]) {
    triOut(fb, fb.v(tbx + 0.01, tby, 0, 1, 1), fb.v(tbx + dx, tby + dy, 0.02, 1, 1), fb.v(tbx - 0.02, tby + dy * 0.35, 0, 1, 1), tbx, tby, 0);
  }
  // 长须 + 小触角
  for (const side of [-1, 1]) {
    tube3(fb, [[0.4, 0.06, side * 0.04 * bu], [0.54, 0.15, side * 0.12 * bu], [0.66, 0.22, side * 0.2 * bu], [0.76, 0.24, side * 0.26 * bu]], 14, 5, (t) => (0.012 - 0.006 * t) * bu, 3, (t) => t);
    tube3(fb, [[0.42, 0.03, side * 0.025 * bu], [0.5, 0.08, side * 0.06 * bu], [0.56, 0.1, side * 0.09 * bu]], 8, 4, (t) => (0.008 - 0.003 * t) * bu, 3, (t) => t);
    addEye(fb, 0.4, 0.075, side * 0.055 * bu, 0.036 * bu, 0.85);
  }
  // 步足
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
    const x = 0.2 - i * 0.11, z = side * 0.07 * bu;
    strut(fb, [x, -0.03 * bu, z], [x - 0.03, -0.1 * bu, side * 0.16 * bu], 0.016 * bu, 0.012 * bu, 4, 0, 0.5);
    strut(fb, [x - 0.03, -0.1 * bu, side * 0.16 * bu], [x - 0.08, -0.18 * bu, side * 0.2 * bu], 0.012 * bu, 0.004 * bu, 4, 0.5, 1);
  }
  // 螯
  for (const side of [-1, 1]) {
    strut(fb, [0.26, -0.04 * bu, side * 0.06 * bu], [0.4, -0.07 * bu, side * 0.13 * bu], 0.024 * bu, 0.02 * bu, 5, 0, 0.5);
    strut(fb, [0.4, -0.07 * bu, side * 0.13 * bu], [0.52, -0.05 * bu, side * 0.17 * bu], 0.03 * bu * claw, 0.02 * bu * claw, 6, 0, 0.5);
    strut(fb, [0.52, -0.05 * bu, side * 0.17 * bu], [0.66, -0.04 * bu, side * 0.19 * bu], 0.018 * bu * claw, 0.005 * bu * claw, 6, 0.5, 1);
    strut(fb, [0.4, -0.09 * bu, side * 0.13 * bu], [0.52, -0.09 * bu, side * 0.17 * bu], 0.026 * bu * claw, 0.018 * bu * claw, 7, 0, 0.5);
    strut(fb, [0.52, -0.09 * bu, side * 0.17 * bu], [0.65, -0.08 * bu, side * 0.19 * bu], 0.016 * bu * claw, 0.005 * bu * claw, 7, 0.5, 1);
  }
  return fb.build();
}

// kind 13 —— 招潮蟹 / 寄居蟹 / 鲎：甲壳（0）、步足（1，aUp 步态）、眼（2）、
// 钳臂（3）、上/下钳指（4/5）、寄居蟹的壳（6）、鲎的尾剑（7）。
function crabRealGeometry(sp, v = BASE_SHAPE) {
  const fb = new FB(), bu = v.bulk || 1, fu = v.fin || 1;
  const type = sp.crabType || 'fiddler';
  if (type === 'horseshoe') {
    const NS = 12, NR = 18, rings = [];
    for (let j = 0; j <= NS; j++) {
      const t = j / NS, a = t * Math.PI * 0.5, y = 0.02 + Math.cos(a) * 0.22 * bu, rr = Math.sin(a), ring = [];
      for (let i = 0; i < NR; i++) {
        const ang = (i / NR) * TAU;
        ring.push(fb.v(Math.cos(ang) * 0.44 * bu * rr + (Math.cos(ang) > 0 ? 0.04 * bu : 0), y, Math.sin(ang) * 0.36 * bu * rr, 0, Math.max(0, Math.cos(a))));
      }
      rings.push(ring);
    }
    for (let j = 0; j < NS; j++) for (let i = 0; i < NR; i++) {
      const i2 = (i + 1) % NR, cx = Math.cos((i + 0.5) / NR * TAU) * 0.2 * bu;
      quadOut(fb, rings[j][i], rings[j + 1][i], rings[j + 1][i2], rings[j][i2], 0, 0.1 * bu, 0);
    }
    const bc = fb.v(0, 0.01, 0, 0, 0);
    for (let i = 0; i < NR; i++) triOut(fb, rings[NS][i], rings[NS][(i + 1) % NR], bc, 0, 0.1 * bu, 0);
    // tail spine
    cone(fb, -0.38 * bu, 0.06, 0, -1, 0.05, 0, 0.055 * bu, 0.62 * fu, 7);
    // eyes on the front dome sides
    for (const side of [-1, 1]) addEye(fb, 0.3 * bu, 0.15 * bu, side * 0.16 * bu, 0.04 * bu, 0.75);
    // small front appendages
    for (const side of [-1, 1]) strut(fb, [0.28 * bu, -0.02, side * 0.06 * bu], [0.4 * bu, -0.12 * bu, side * 0.08 * bu], 0.035 * bu, 0.02 * bu, 1, 0, 1);
    return fb.build();
  }
  // body carapace
  ellipsoid(fb, 0, 0.3 * bu, 0.13 * bu, 0.24 * bu, 0, 12, 18);
  if (type === 'hermit') {
    // borrowed spiral shell on the back
    ball(fb, -0.1 * bu, 0.2 * bu, 0, 0.3 * bu, 6, 0.4);
    ball(fb, -0.22 * bu, 0.36 * bu, 0, 0.16 * bu, 6, 0.8);
    ball(fb, -0.3 * bu, 0.48 * bu, 0, 0.085 * bu, 6, 1);
  }
  // eye stalks
  for (const side of [-1, 1]) {
    strut(fb, [0.18 * bu, 0.1 * bu, side * 0.07 * bu], [0.27 * bu, 0.24 * bu, side * 0.1 * bu], 0.025 * bu, 0.018 * bu, 0, 0, 1);
    addEye(fb, 0.28 * bu, 0.27 * bu, side * 0.105 * bu, 0.04 * bu, 0.85);
  }
  // walking legs: three per side
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
    const x = (0.14 - i * 0.13) * bu;
    strut(fb, [x, -0.04 * bu, side * 0.18 * bu], [x + 0.02 * bu, -0.01 * bu, side * 0.36 * bu], 0.038 * bu, 0.026 * bu, 1, 0, 0.5);
    strut(fb, [x + 0.02 * bu, -0.01 * bu, side * 0.36 * bu], [x - 0.03 * bu, -0.2 * bu, side * 0.44 * bu], 0.026 * bu, 0.01 * bu, 1, 0.5, 1);
  }
  // claws: fiddler has one giant claw, hermit two modest ones
  for (const side of [-1, 1]) {
    const sc = (type === 'fiddler' ? (side > 0 ? 1.65 : 0.5) : 0.9) * fu;
    strut(fb, [0.16 * bu, 0.02 * bu, side * 0.16 * bu], [0.36 * bu, 0.06 * bu, side * 0.3 * bu], 0.035 * bu * sc, 0.03 * bu * sc, 3, 0, 0.5);
    strut(fb, [0.36 * bu, 0.06 * bu, side * 0.3 * bu], [0.56 * bu, 0.1 * bu, side * 0.34 * bu], 0.045 * bu * sc, 0.03 * bu * sc, 4, 0, 0.5);
    strut(fb, [0.56 * bu, 0.1 * bu, side * 0.34 * bu], [0.78 * bu, 0.13 * bu, side * 0.37 * bu], 0.03 * bu * sc, 0.008 * bu * sc, 4, 0.5, 1);
    strut(fb, [0.36 * bu, 0.0, side * 0.3 * bu], [0.56 * bu, 0.02 * bu, side * 0.34 * bu], 0.038 * bu * sc, 0.026 * bu * sc, 5, 0, 0.5);
    strut(fb, [0.56 * bu, 0.02 * bu, side * 0.34 * bu], [0.76 * bu, 0.04 * bu, side * 0.37 * bu], 0.026 * bu * sc, 0.008 * bu * sc, 5, 0.5, 1);
  }
  return fb.build();
}

// kind 14 —— 两栖蛙类：身体（0）、后腿（1，aUp 蹬水）、眼（2）、前腿（3）、鸣囊（4，aUp 鼓动）
function frogGeometry(sp, v = BASE_SHAPE) {
  const fb = new FB(), bu = v.bulk || 1;
  const type = sp.amphType || 'treefrog';
  if (type === 'pacman') {
    ellipsoid(fb, 0, 0.4 * bu, 0.32 * bu, 0.36 * bu, 0, 12, 16);
    for (const side of [-1, 1]) {
      ball(fb, 0.17 * bu, 0.24 * bu, side * 0.2 * bu, 0.085 * bu, 0, 1);
      addEye(fb, 0.19 * bu, 0.27 * bu, side * 0.215 * bu, 0.06 * bu, 0.85);
      strut(fb, [-0.2 * bu, -0.18 * bu, side * 0.24 * bu], [0.02 * bu, -0.23 * bu, side * 0.36 * bu], 0.07 * bu, 0.055 * bu, 1, 0, 0.5);
      strut(fb, [0.02 * bu, -0.23 * bu, side * 0.36 * bu], [-0.24 * bu, -0.22 * bu, side * 0.42 * bu], 0.055 * bu, 0.04 * bu, 1, 0.5, 1);
      strut(fb, [0.2 * bu, -0.18 * bu, side * 0.18 * bu], [0.3 * bu, -0.26 * bu, side * 0.24 * bu], 0.045 * bu, 0.035 * bu, 3, 0, 1);
    }
    ball(fb, 0.16 * bu, -0.12 * bu, 0, 0.14 * bu, 4, 1);
    return fb.build();
  }
  // tree frog
  sweep(fb, [[-0.28, 0.02], [0.0, 0.04], [0.24, 0.03], [0.38, 0.0]], 16, 12,
    (t) => (0.075 + 0.05 * Math.sin(Math.PI * Math.min(1, t * 1.15))) * bu,
    (t) => (0.07 + 0.09 * Math.sin(Math.PI * Math.min(1, t * 1.1))) * bu, 0, (t) => t);
  ball(fb, 0.4 * bu, 0.01, 0, 0.085 * bu, 0, 0);
  for (const side of [-1, 1]) {
    ball(fb, 0.37 * bu, 0.09 * bu, side * 0.09 * bu, 0.07 * bu, 0, 1);
    addEye(fb, 0.4 * bu, 0.12 * bu, side * 0.105 * bu, 0.062 * bu, 0.85);
    strut(fb, [-0.18 * bu, -0.04 * bu, side * 0.12 * bu], [-0.02 * bu, -0.07 * bu, side * 0.27 * bu], 0.055 * bu, 0.045 * bu, 1, 0, 0.45);
    strut(fb, [-0.02 * bu, -0.07 * bu, side * 0.27 * bu], [-0.28 * bu, -0.1 * bu, side * 0.32 * bu], 0.045 * bu, 0.03 * bu, 1, 0.45, 0.8);
    for (let k = 0; k < 3; k++) {
      const a = (k - 1) * 0.5;
      strut(fb, [-0.28 * bu, -0.1 * bu, side * 0.32 * bu], [-0.38 * bu - Math.cos(a) * 0.03, -0.11 * bu, side * (0.32 + 0.05 * Math.sin(a)) * bu], 0.02 * bu, 0.012 * bu, 1, 0.8, 1);
    }
    strut(fb, [0.2 * bu, -0.06 * bu, side * 0.14 * bu], [0.27 * bu, -0.17 * bu, side * 0.23 * bu], 0.038 * bu, 0.026 * bu, 3, 0, 0.6);
    strut(fb, [0.27 * bu, -0.17 * bu, side * 0.23 * bu], [0.34 * bu, -0.2 * bu, side * 0.26 * bu], 0.026 * bu, 0.016 * bu, 3, 0.6, 1);
  }
  ball(fb, 0.3 * bu, -0.06 * bu, 0, 0.07 * bu, 4, 1);
  return fb.build();
}

// kind 15 —— 蝾螈 / 六角恐龙：身体（0）、尾鳍（1，aUp 0→1）、眼（2）、四肢（3）、
// 外鳃（4，aUp 0→1 摆动）。axolotl 有六簇羽毛状外鳃，newt 没有。
function amphibGeometry(sp, v = BASE_SHAPE) {
  const fb = new FB(), bu = v.bulk || 1, fu = v.fin || 1, tu = v.tail || 1;
  const ax = sp.amphType === 'axolotl', pxs = ax ? 1.0 : 0.9;
  const body = [[0.46, 0.02], [0.34, 0.03], [0.16, 0.03], [0.0, 0.02], [-0.2, 0.01], [-0.42, 0.0]];
  const sw = sweep(fb, body, 26, 12,
    (t) => (ax ? 0.065 + 0.03 * Math.exp(-(((t - 0.1) / 0.12) ** 2)) : 0.055 + 0.03 * Math.sin(Math.PI * Math.min(1, t * 1.2))) * bu * pxs,
    (t) => (ax ? 0.1 + 0.1 * Math.exp(-(((t - 0.08) / 0.12) ** 2)) - 0.07 * t : 0.07 + 0.06 * Math.sin(Math.PI * Math.min(1, t * 1.15))) * bu,
    0, (t) => t);
  capFan(fb, sw.rings[0], sw.centers[0][0] + 0.03, sw.centers[0][1], 0, 0, 0, sw.centers[1][0], sw.centers[1][1], 0);
  capFan(fb, sw.rings[26], sw.centers[26][0] - 0.02, sw.centers[26][1], 0, 0, 1, sw.centers[25][0], sw.centers[25][1], 0);
  // tail fin (top + bottom rays)
  for (const dir of [1, -1]) {
    const ra = [], rb = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10, x = lerp(-0.12, -0.64, t), yb = dir * (0.022 + 0.02 * (1 - t));
      const h = (ax ? 0.16 : 0.085) * Math.sin(Math.PI * Math.pow(t, 0.7)) * tu * fu + 0.004;
      ra.push(fb.v(x, yb, 0, 1, t)); rb.push(fb.v(x - 0.03, yb + dir * h, 0, 1, t));
    }
    for (let i = 0; i < 10; i++) fb.quad(ra[i], ra[i + 1], rb[i + 1], rb[i]);
  }
  // eyes
  for (const side of [-1, 1]) addEye(fb, 0.37 * pxs, (ax ? 0.085 : 0.07) * bu, side * (ax ? 0.08 : 0.068) * bu, 0.026 * bu, 0.8);
  // legs
  for (const side of [-1, 1]) for (const [lx, lz] of [[0.2, 0.1], [-0.15, 0.09]]) {
    const xx = lx * pxs;
    strut(fb, [xx, -0.03 * bu, side * lz * bu], [xx - 0.04, -0.085 * bu, side * (lz + 0.1) * bu], 0.026 * bu, 0.016 * bu, 3, 0, 1);
    for (let k = -1; k <= 1; k++) strut(fb, [xx - 0.04, -0.085 * bu, side * (lz + 0.1) * bu], [xx - 0.05 + k * 0.03, -0.1 * bu, side * (lz + 0.115) * bu + k * 0.025], 0.009 * bu, 0.004 * bu, 3, 1, 1);
  }
  // external gills (axolotl only)
  if (ax) for (const side of [-1, 1]) for (let g = 0; g < 3; g++) {
    const gx = 0.29 - g * 0.035, gy = 0.08 + (1 - g) * 0.035, gz = side * 0.1 * bu;
    const tip = [gx - 0.12, gy + 0.06 + (g - 1) * 0.01, side * (0.2 + 0.02 * g)];
    tube3(fb, [[gx, gy, gz], [gx - 0.05, gy + 0.04, side * 0.15], tip], 8, 5, (t) => (0.018 - 0.011 * t) * bu, 4, (t) => t);
    for (let k = 0; k < 4; k++) {
      const t = 0.35 + k * 0.17, bx = lerp(gx, tip[0], t), by = lerp(gy, tip[1], t), bz = lerp(gz, tip[2], t);
      cone(fb, bx, by, bz, -0.25, 0.5 * (k % 2 ? 1 : -1), side * 0.35, 0.012 * bu, 0.075 * bu, 4);
    }
  }
  return fb.build();
}

// ───────────────────────────── shaders ─────────────────────────────
const FISH_VS = /* glsl */ `
attribute float aPart; attribute float aUp; attribute vec2 aEye;
uniform float uTime, uPhase, uAmp, uTurn, uWave, uW0, uKind, uSeed, uPuff;
varying vec3 vLocal; varying vec3 vN; varying vec3 vW; varying float vPart; varying float vUp; varying vec2 vEye;
${COMMON_GLSL}
void main(){
  vec3 p = position;
  float s = 0.5 - p.x;
  if (uKind < 0.5) {                       // fish / eel: travelling wave down the body, plus a bend into turns
    float w = s * (uW0 + (1.0 - uW0) * s);
    p.z += sin(s * uWave - uPhase) * uAmp * w + uTurn * w * 0.35;
    if (aPart > 5.5) {                     // the catfish's whiskers: they trail behind the head
      p.z += sin(uTime * 2.6 + uSeed * 20.0 + aUp * 2.2) * 0.055 * aUp;
      p.y += cos(uTime * 2.1 + uSeed * 11.0) * 0.03 * aUp;
    }
  } else if (uKind < 1.5) {                // ray: wings flap
    p.y += sin(uPhase * 0.6 - aUp * 2.4 + 0.8) * aUp * aUp * 0.3 * uAmp;
    p.z += uTurn * s * s * 0.2;
  } else if (uKind < 2.5) {                // jellyfish: squeeze the bell, trail the tentacles
    float c = spow(0.5 + 0.5 * sin(uPhase), 2.0);
    if (aPart < 0.5) {
      p.xz *= mix(1.0, 0.72, c * aUp);
      p.y += c * aUp * 0.09;
    } else {
      float t = aUp;
      p.xz *= mix(1.0, 0.8, c * (1.0 - t));
      p.xz += vec2(sin(uTime * 1.3 + t * 5.0 + uSeed * 20.0), cos(uTime * 1.1 + t * 4.3 + uSeed * 11.0)) * t * 0.07;
      p.y -= t * 0.14 * c;
    }
  } else if (uKind < 3.5) {                // puffer: the whole body swells and the spikes stand out
    p *= 1.0 + 0.35 * uPuff;
    if (aPart > 2.5 && aPart < 3.5) p += normalize(position - vec3(0.05, 0.0, 0.0)) * aUp * 0.09 * uPuff;
    p.z += sin(s * 5.0 - uPhase) * uAmp * 0.6 * step(0.5, aPart) * step(aPart, 1.5) + uTurn * s * s * 0.15;
  } else if (uKind < 4.5) {                // seahorse: upright; the tail curls and sways, the dorsal fin flutters
    float t = aUp * aUp;
    p.z += sin(uPhase * 0.5 - aUp * 3.2) * uAmp * 1.1 * t;
    p.x += sin(uPhase * 0.5 - aUp * 3.2 + 1.3) * uAmp * 0.4 * t;
    p.y += sin(uPhase * 0.5) * 0.02;
    if (aPart > 0.5 && aPart < 1.5) p.z += sin(uTime * 16.0 + p.y * 26.0) * 0.022;
  } else if (uKind < 5.5) {                // angler: the lure sways and the bulb follows it
    p.z += sin(uPhase * 0.5 + aUp * 2.5) * (0.03 + uAmp * 0.7) * aUp * step(3.5, aPart);
    p.z += sin(s * 4.0 - uPhase) * uAmp * 0.45 * s * s + uTurn * s * s * 0.15;
  } else if (uKind < 6.5) {                // mech shell: the legs step, the flippers paddle, the claws open
    float t = aUp;
    float jaw = 0.5 + 0.5 * sin(uTime * 0.9 + uSeed * 20.0);
    if (aPart > 6.5 && aPart < 7.5) p.y += (0.015 + 0.055 * jaw) * t;      // 上钳口张开
    else if (aPart > 7.5) p.y -= (0.015 + 0.055 * jaw) * t;                // 下钳口张开
    else if (aPart > 0.5 && aPart < 1.5) {
      p.x += sin(uTime * 3.4 + t * 2.6 + uSeed * 30.0) * t * 0.075;       // 步态
      p.y += cos(uTime * 3.4 + t * 2.6 + uSeed * 30.0) * t * t * 0.03;
    }
    p.z += uTurn * 0.6 * (0.5 - p.x);
  } else if (uKind < 7.5) {                // mech arms: the tentacles wave, the bell breathes
    float t = aUp;
    if (aPart > 0.5 && aPart < 1.5) {
      p.x += sin(uTime * 1.7 + t * 4.6 + uSeed * 20.0) * t * 0.085;
      p.z += cos(uTime * 1.4 + t * 3.9 + uSeed * 13.0) * t * 0.065;
      p.y -= t * 0.025;
    }
    float c = spow(0.5 + 0.5 * sin(uTime * 1.6 + uSeed * 10.0), 2.0);
    if (aPart < 0.5) { p.xz *= mix(1.0, 0.84, c * aUp * 0.7); p.y += c * aUp * 0.05; }
    else if (aPart > 4.5) p.y += c * 0.02;                                 // 发光环跟着呼吸
  } else {                                 // mech drone: the thrusters buzz, the hull rocks a little
    if (aPart > 0.5 && aPart < 1.5) p.x += sin(uTime * 32.0) * 0.007;
    p.y += sin(uTime * 2.3 + uSeed * 20.0) * 0.006;
    p.z += uTurn * 0.5 * (0.5 - p.x);
  }
  vLocal = position; vPart = aPart; vUp = aUp; vEye = aEye;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const FISH_FS = /* glsl */ `
uniform vec3 uColA, uColB, uColC;
uniform vec3 uFloor;
uniform float uKind, uPat, uTime, uSeed, uPhase, uFlash, uSel, uAlpha, uPuff, uGlow, uNeon, uFoil, uGhost, uIris;
varying vec3 vLocal; varying vec3 vN; varying vec3 vW; varying float vPart; varying float vUp; varying vec2 vEye;
${COMMON_GLSL}
void main(){
  vec3 N = safeN(vN); vec3 V = safeN(cameraPosition - vW);
  float fres = fresnel(N, V, 2.2);
  float s = 0.5 - vLocal.x;
  vec3 col; vec3 g = vec3(0.0); float alpha = 1.0;
  if (uKind > 1.5 && uKind < 2.5) {        // jellyfish
    if (vPart < 0.5) {
      float band = smoothstep(0.35, 0.5, abs(fract(vLocal.y * 9.0) - 0.5));
      g = uColA * (0.12 + 0.6 * fres + 0.4 * band * vUp) + uColB * 0.6 * spow(vUp, 4.0);
      alpha = 0.14 + 0.5 * fres + 0.3 * spow(vUp, 3.0);
    } else {
      float t = vUp;
      g = mix(uColA, uColB, t) * (0.3 + 0.8 * t) * (0.6 + 0.4 * sin(t * 30.0 - uTime * 3.0));
      alpha = 0.6 * (1.0 - t * 0.6);
    }
    col = uColC * 0.3 + g;
  } else {
    if (uKind > 5.5) {                     // the mechanical ones: brushed metal, circuit lattice, blinking lamps
      vec3 L = normalize(vec3(0.4, 0.85, 0.55));
      vec3 H = normalize(V + L);
      float spec = pow(max(dot(N, H), 0.0), 40.0);
      float broad = pow(max(dot(N, H), 0.0), 6.0);
      float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
      if (vPart > 4.5) {                   // a lamp or a glowing ring
        float b = fract(uTime * 0.8 + uSeed * 9.0);
        float blink = mix(1.0, 0.22, step(0.16, b));
        col = uColC * 0.35;
        g = uColA * (0.9 + 2.0 * uGlow) * blink + uColB * 0.35 * blink;
      } else if (vPart > 1.5) {            // the lens / the eye
        col = vec3(0.0);
        g = (uColA * 1.5 + 0.35) * ss(0.34, 0.56, length(vEye)) + uColA * rim * 0.5;
      } else if (vPart > 0.5) {            // legs, flippers, tentacles: dark steel
        col = uColC * 0.7;
        g = uColB * (0.12 + 0.3 * rim) + uColA * spec * 0.5 + vec3(1.0) * spec * 0.2;
      } else {                             // the shell: metal plates with a circuit lattice
        float dens = 11.0 + mod(uPat, 4.0) * 3.0;        // every machine has its own circuit board
        vec2 cell = vec2(vLocal.x * dens + vLocal.z * 5.0, (vLocal.y + vLocal.z * 1.6) * (dens + 7.0));
        vec2 cf = abs(fract(cell) - 0.5);
        float line = ss(0.45, 0.5, max(cf.x, cf.y));
        float dots = step(0.95, hash21(floor(cell) + uSeed * 23.0));
        float plate = ss(0.42, 0.5, abs(fract(vLocal.x * 5.0 + vLocal.z * 1.2) - 0.5));
        col = mix(uColC * 0.5, uColB * 0.5, 0.3 + 0.5 * plate);
        g = uColA * (line * 0.22 + dots * 0.8) * (0.4 + 0.6 * rim)
          + uColB * broad * 0.4 + uColA * rim * 0.45 + vec3(1.0) * spec * 0.55;
      }
    } else if (uKind > 0.5 && uKind < 1.5) {       // ray: circuit lattice on the wings
      vec2 cell = vec2(abs(vLocal.z) * 10.0, s * 8.0);
      vec2 cf = abs(fract(cell) - 0.5);
      float line = ss(0.44, 0.5, max(cf.x, cf.y));
      float dots = step(0.8, hash21(vec2(floor(cell.x) * 13.0 + floor(cell.y) * 7.0, uSeed * 50.0))) * (1.0 - ss(0.1, 0.2, length(fract(cell) - 0.5)));
      g = uColA * (line * 0.45 + dots * 1.2) * ss(0.03, 0.22, abs(vLocal.z));
      g += uColB * ss(0.4, 0.5, abs(vLocal.z)) * 0.6 + uColA * fres * 0.35;
      g += uColB * (1.0 - ss(0.0, 0.03, abs(vLocal.z))) * 0.35;
      col = uColC;
    } else if (vPart > 5.5) {              // the catfish's whiskers: they glow brighter towards the tip
      col = uColC;
      g = mix(uColA, uColB, vUp) * (0.25 + 1.1 * vUp);
    } else if (vPart > 4.5) {              // angler: the bulb on the lure, brighter as the fish gets to know you
      col = uColC * 0.4; g = uColB * (0.9 + 2.4 * uGlow) * (0.75 + 0.25 * sin(uTime * 3.0 + uSeed * 20.0));
    } else if (vPart > 3.5) {              // angler: the lure
      col = uColC; g = uColA * (0.25 + 0.5 * vUp);
    } else if (vPart > 2.5) {              // puffer spikes / angler teeth: the tips glow
      col = uColC * 0.5; g = uColB * (0.25 + 1.1 * vUp) * (1.0 + 0.9 * uPuff);
    } else if (vPart > 1.5) {              // eye
      col = vec3(0.0); g = (uColA * 1.3 + 0.25) * ss(0.36, 0.58, length(vEye));      // dark pupil, glowing iris
    } else if (vPart > 0.5) {              // fins
      float st = 0.55 + 0.45 * sin(s * 46.0 - uTime * 2.0);
      g = uColB * st * (0.45 + 0.45 * smoothstep(0.9, 1.5, s));
      if (uKind > 2.5 && uKind < 3.5) g = uColB * (0.3 + 0.3 * st);      // a puffer's fins sit mid-body, where the tail glow would not reach
      col = uColC * 0.6;
    } else if (uPat < 0.5) {               // neon tetra: glowing lateral stripe
      float stripe = (1.0 - ss(0.06, 0.24, abs(vUp - 0.12))) * (1.0 - ss(0.75, 1.0, s));
      g = uColA * stripe * 1.25 + uColB * smoothstep(0.72, 1.0, s) * 0.9 + uColA * fres * 0.4;
      col = uColC;
    } else if (uPat < 1.5) {               // goldfish: warm gradient, bright back line
      g = mix(uColB, uColA, smoothstep(-0.6, 0.9, vUp)) * (0.4 + 0.6 * fres);
      g += uColA * (1.0 - ss(0.0, 0.3, abs(vUp - 0.6))) * 0.7;
      col = uColC;
    } else if (uPat < 2.5) {               // koi: glowing patches over circuit traces
      float n = vnoise(vLocal * vec3(3.0, 4.0, 4.0) + uSeed * 37.0);
      float blotch = ss(0.54, 0.6, n);
      float n2 = vnoise(vLocal * vec3(7.0, 9.0, 9.0) + uSeed * 11.0);
      float circuit = smoothstep(0.47, 0.5, n2) * (1.0 - blotch);
      col = mix(uColC, vec3(0.9, 0.92, 1.0) * 0.3, 0.55);
      g = uColA * blotch * 1.05 + uColB * circuit * 0.95 + uColA * fres * 0.4;
    } else if (uPat < 4.5) {               // shark: armour seams and gills
      float seam = smoothstep(0.44, 0.5, abs(fract(s * 6.0 - vUp * 0.6) - 0.5));
      float gill = 1.0 - ss(0.0, 0.03, abs(s - 0.25 - 0.03 * sin(vUp * 6.0)));
      g = uColA * (seam * 0.4 + gill * 1.2) + uColB * fres * 0.7;
      col = uColC * (0.8 + 0.4 * vUp);
    } else if (uPat < 6.5) {               // eel: travelling light rings
      float ring = smoothstep(0.38, 0.5, abs(fract(s * 14.0 - uTime * 0.8) - 0.5));
      g = uColA * ring * 0.85 + uColB * fres * 0.6 + uColB * (1.0 - ss(0.0, 0.25, abs(vUp))) * 0.3;
      col = uColC;
    } else if (uPat < 7.5) {               // clownfish: three pale bands over a glowing body
      float band = min(min(abs(s - 0.22) * 4.0, abs(s - 0.52) * 3.6), abs(s - 0.82) * 4.5);
      float white = 1.0 - ss(0.16, 0.24, band);
      g = uColA * (1.0 - white) * (0.5 + 0.5 * fres) + uColB * white * 0.8;
      col = uColC;
    } else if (uPat < 8.5) {               // puffer: spots on the back, pale belly, brighter when puffed
      vec2 cell = vec2(abs(atan(vLocal.z, vLocal.x - 0.05)) * 3.2, vUp * 3.0);
      vec2 id = floor(cell), f = fract(cell) - 0.5;
      float spot = (1.0 - ss(0.14, 0.3, length(f))) * step(0.4, hash21(id + uSeed * 9.0));
      float belly = 1.0 - ss(0.1, 0.55, vUp);
      g = (uColA * (0.22 + 0.55 * spot + 0.3 * fres) * (1.0 - 0.7 * belly) + uColB * 0.2 * belly) * (1.0 + 0.6 * uPuff);
      col = uColC * (0.75 + 0.45 * vUp);
    } else if (uPat < 9.5) {               // seahorse: bony rings down the body, bright belly ridge
      float ring = smoothstep(0.4, 0.5, abs(fract(vUp * 15.0) - 0.5));
      float ridge = (1.0 - ss(0.0, 0.05, abs(vLocal.z))) * (1.0 - ss(0.0, 0.3, vUp));
      g = uColA * (0.14 + ring * 0.5) + uColB * fres * 0.55 + uColA * ridge * 0.5;
      col = uColC * (0.7 + 0.5 * vUp);
    } else if (uPat < 10.5) {              // angler: dark body, glowing freckles, a lit jaw
      vec2 cell = vLocal.xy * 7.0;
      float fr = (1.0 - ss(0.1, 0.24, length(fract(cell) - 0.5))) * step(0.62, hash21(floor(cell) + uSeed * 7.0));
      float jaw = (1.0 - ss(0.0, 0.07, abs(vLocal.y + 0.05))) * ss(0.15, 0.4, vLocal.x);
      g = uColA * (fr * 0.6 + fres * 0.4) + uColB * jaw * 0.45;
      col = uColC * (0.65 + 0.4 * vUp);
    } else if (uPat < 16.5) {              // swordfish: a dark body with one long glowing line
      float line = (1.0 - ss(0.05, 0.2, abs(vUp - 0.02))) * (1.0 - ss(0.72, 0.95, s));
      g = uColB * line * 1.35 + uColA * fres * 0.3 + uColB * smoothstep(0.7, 1.0, s) * 0.55;
      col = uColC * 0.85;
    } else if (uPat < 17.5) {              // sailfish: hot orange with cyan stripes under the sail
      float band = ss(0.3, 0.42, abs(fract(vUp * 2.5 + vLocal.x * 1.2) - 0.5));
      float belly = 1.0 - ss(0.0, 0.14, abs(vUp + 0.5));
      g = uColA * (0.72 + 0.28 * band) * (0.6 + 0.4 * fres) + uColB * band * 0.5 + uColB * belly * 0.45;
      col = uColC * 0.85;
      col = uColC * 0.85;
    } else if (uPat < 18.5) {              // guppy: a whole spectrum of speckles
      vec2 cell = vLocal.xy * 20.0;
      vec2 id = floor(cell);
      float dot2 = step(0.5, hash21(id + uSeed * 13.0));
      vec3 tone = mix(uColA, uColB, hash21(id + uSeed * 29.0));
      g = tone * (0.22 + 0.55 * dot2) + uColA * fres * 0.7 + uColB * (1.0 - ss(0.0, 0.25, abs(vUp))) * 0.25;
      col = uColC;
    } else if (uPat < 19.5) {              // catfish: a dark back with glowing circuit traces
      vec2 cell = vec2(vLocal.x * 10.0, vUp * 5.0);
      float tr = ss(0.46, 0.5, max(abs(fract(cell.x) - 0.5), abs(fract(cell.y) - 0.5)));
      float fr = step(0.72, hash21(floor(cell) + uSeed * 17.0));
      float back = ss(0.0, 0.5, vUp);
      g = uColA * (tr * 0.35 + fr * 0.5) * (0.4 + 0.6 * back) + uColB * (0.18 + 0.4 * back) + uColA * fres * 0.3;
      col = uColC * 0.8;
    } else if (uPat < 20.5) {              // salamander: a string of neon dots and a bright head
      vec2 cell = vec2(vLocal.x * 12.0, vUp * 7.0);
      float dot2 = (1.0 - ss(0.08, 0.22, length(fract(cell) - 0.5))) * step(0.52, hash21(floor(cell) + uSeed * 23.0));
      float head = 1.0 - ss(0.0, 0.16, s);
      g = uColB * dot2 * 1.0 + uColA * head * 0.45 + uColA * fres * 0.4;
      col = uColC * 0.85;
    } else if (uPat < 21.5) {              // candy tetra: candy bands with glowing sugar dots
      float band = step(0.5, fract(s * 6.0 + 0.15));
      vec2 cell = vLocal.xy * 16.0;
      float dot2 = (1.0 - ss(0.12, 0.3, length(fract(cell) - 0.5))) * step(0.6, hash21(floor(cell) + uSeed * 11.0));
      g = mix(uColA, uColB, band) * (0.45 + 0.35 * fres) + uColA * dot2 * 0.9 + uColB * (1.0 - ss(0.0, 0.25, abs(vUp))) * 0.35;
      col = uColC;
    } else if (uPat < 22.5) {              // goby: glowing cheek patches over a pale belly
      vec2 cell = vec2(vLocal.x * 9.0, vUp * 5.0);
      vec2 id = floor(cell), f = fract(cell) - 0.5;
      float spot = (1.0 - ss(0.14, 0.3, length(f))) * step(0.45, hash21(id + uSeed * 19.0));
      float cheek = 1.0 - ss(0.0, 0.16, length(vLocal.xy - vec2(0.28, 0.02)));
      float belly = (0.6 + 0.4 * fres) * (1.0 - ss(-0.3, 0.15, vUp));
      g = uColA * (0.25 + 0.55 * spot + 0.55 * cheek) + uColB * belly * 0.45 + uColA * fres * 0.35;
      col = uColC * (0.7 + 0.5 * vUp);
    } else if (uPat < 23.5) {              // discus: rainbow rings turning across the disc
      float rr = length(vec2(vLocal.x * 0.85, vLocal.y * 1.35));
      float ring = smoothstep(0.32, 0.5, abs(fract(rr * 7.0 - uTime * 0.35) - 0.5));
      vec3 tone = mix(uColA, uColB, 0.5 + 0.5 * sin(rr * 16.0 - uTime * 1.2));
      g = tone * (0.3 + 0.55 * ring) + uColA * fres * 0.45;
      col = uColC * (0.8 + 0.2 * vUp);
    } else if (uPat < 24.5) {              // lionfish: hot zebra bands with speckles
      float band = step(0.5, fract(s * 9.0 + vUp * 0.35 + 0.1));
      vec2 cell = vLocal.xy * 14.0;
      float speck = (1.0 - ss(0.1, 0.28, length(fract(cell) - 0.5))) * step(0.68, hash21(floor(cell) + uSeed * 7.0));
      g = mix(uColA, uColB, band) * (0.45 + 0.35 * fres) + uColB * speck * 0.55 + uColA * fres * 0.35;
      col = uColC * 0.85;
    } else if (uPat < 25.5) {              // electric pike: a row of lightning dots along the flank
      float line = 1.0 - ss(0.05, 0.22, abs(vUp - 0.08));
      vec2 cell = vec2(vLocal.x * 16.0, vUp * 3.0);
      float dot2 = (1.0 - ss(0.12, 0.3, length(fract(cell) - 0.5))) * step(0.42, hash21(floor(cell) + uSeed * 13.0));
      float back = ss(-0.1, 0.7, vUp);
      g = uColA * (0.15 + 0.55 * back + 0.5 * dot2 * line) + uColB * line * 0.55 + uColA * fres * 0.35;
      col = uColC * (0.75 + 0.35 * back);
    } else if (uPat < 26.5) {              // starry whale shark: a sky of twinkling speckles
      vec2 cell = vLocal.xy * 11.0 + vec2(vUp * 1.5, 0.0);
      vec2 id = floor(cell), f = fract(cell) - 0.5;
      float star = (1.0 - ss(0.05, 0.16, length(f))) * step(0.62, hash21(id + uSeed * 17.0));
      float tw = 0.6 + 0.4 * sin(uTime * 1.5 + hash21(id + 3.0) * 30.0);
      float dots = (1.0 - ss(0.18, 0.32, length(f))) * step(0.55, hash21(id + 41.0));
      g = uColA * (0.18 + 0.45 * dots * (0.5 + 0.5 * vUp)) + uColB * star * 1.1 * tw + uColB * fres * 0.4;
      col = uColC * (0.6 + 0.4 * vUp);
    } else if (uPat < 27.5) {              // mandarin fish: swirling patches of every neon colour
      vec3 p = vec3(vLocal.x * 2.6, vLocal.y * 5.0, uSeed * 3.0);
      float n = vnoise(p + vec3(sin(vLocal.y * 9.0), cos(vLocal.x * 8.0), 0.0) * 0.6 + uSeed * 21.0);
      float n2 = vnoise(p * 1.7 + 9.0 + uSeed * 5.0);
      float hue = n * 0.85 + n2 * 0.15;
      vec3 rb = 0.55 + 0.45 * cos(6.28318 * (hue + vec3(0.0, 0.33, 0.67)));
      g = rb * (0.42 + 0.35 * fres) + uColA * fres * 0.3;
      col = uColC * 0.6;
    } else if (uPat < 28.5) {              // oarfish: mirror-silver body with a glowing spine line
      float line = 1.0 - ss(0.03, 0.16, abs(vUp));
      float ripple = 0.5 + 0.5 * sin(s * 22.0 - uTime * 1.4 + vUp * 2.0);
      float scale2 = step(0.55, hash21(floor(vec2(s * 26.0, vUp * 6.0)) + uSeed * 9.0));
      g = uColB * line * 0.9 + uColA * (0.22 + 0.18 * ripple + 0.12 * scale2) + uColA * fres * 0.55;
      col = uColC * 0.9 + uColA * 0.1;
    } else if (uPat < 29.5) {              // phoenix: flame feathers sweeping back from the head
      float f1 = sin(s * 12.0 - vUp * 5.0 - uTime * 2.2 + uSeed * 7.0) * 0.5 + 0.5;
      float f2 = sin(s * 20.0 + vUp * 7.0 - uTime * 3.1) * 0.5 + 0.5;
      float feather = 1.0 - ss(0.18, 0.38, abs(fract(s * 5.5 + vUp * 1.6) - 0.5));
      float tip = smoothstep(0.35, 1.0, s);
      g = mix(uColA, uColB, f1 * 0.6 + f2 * 0.4) * (0.45 + 0.45 * feather + 0.35 * tip) + uColA * fres * 0.5;
      col = uColC * 0.8;
    } else if (uPat < 30.5) {              // aurora: slow curtains of green, violet and cyan
      float curtain = sin(vLocal.x * 7.0 + sin(vUp * 3.0 + uTime * 0.6) * 1.6 - uTime * 0.9) * 0.5 + 0.5;
      vec3 c1 = mix(uColA, uColB, 0.5 + 0.5 * sin(s * 9.0 - uTime * 0.8));
      vec3 c2 = mix(uColA, vec3(0.35, 0.6, 1.0), 0.6);
      g = mix(c1, c2, curtain) * (0.4 + 0.45 * curtain) + uColA * fres * 0.5 + uColB * smoothstep(0.55, 1.0, s) * 0.3;
      col = uColC * 0.75;
    } else if (uPat < 31.5) {              // 2.2 波点：错开排列的圆点
      vec2 cell = vec2(vLocal.x * 10.0, vUp * 6.0);
      cell.x += mod(floor(cell.y), 2.0) * 0.5;
      vec2 id = floor(cell), f = fract(cell) - 0.5;
      float r = 0.22 + 0.08 * hash21(id + uSeed * 7.0);
      float dot2 = 1.0 - ss(r - 0.06, r + 0.06, length(f));
      vec3 tone = mix(uColA, uColB, step(0.5, hash21(id + uSeed * 13.0)));
      g = mix(uColA, uColB, 0.45) * (0.18 + 0.24 * fres) + tone * dot2 * 0.95 + uColA * fres * 0.25;
      col = uColC * (0.8 + 0.22 * vUp);
    } else if (uPat < 32.5) {              // 2.2 环带：一圈圈发光的环带
      float q = abs(fract(s * 5.0) - 0.5);
      float ring = ss(0.26, 0.4, q), core = ss(0.4, 0.5, q);
      g = uColA * (0.3 + 0.2 * fres) + uColB * ring * 0.85 + uColA * core * 0.55 + uColA * fres * 0.3;
      col = uColC * (0.75 + 0.2 * vUp);
    } else if (uPat < 33.5) {              // 2.2 斜纹：斜斜的亮条纹
      float d = fract(s * 8.0 + vUp * 1.7);
      float stripe = 1.0 - ss(0.2, 0.32, abs(d - 0.5));
      g = mix(uColA, uColB, stripe) * (0.4 + 0.3 * fres) + uColB * stripe * 0.4 + uColA * fres * 0.35;
      col = uColC * (0.8 + 0.2 * vUp);
    } else if (uPat < 34.5) {              // 2.2 星点：一闪一闪的小星点
      vec2 cell = vec2(vLocal.x * 14.0, vUp * 8.0);
      vec2 id = floor(cell), f = fract(cell) - 0.5;
      float rnd2 = hash21(id + uSeed * 17.0);
      float star = (1.0 - ss(0.04, 0.18, length(f))) * step(0.55, rnd2);
      float tw = 0.55 + 0.45 * sin(uTime * 2.0 + rnd2 * 40.0);
      g = uColA * (0.16 + 0.18 * fres) + uColB * star * tw * 1.25 + uColA * fres * 0.3;
      col = uColC * (0.7 + 0.3 * vUp);
    } else {                               // 2.2 渐变：双色柔光渐变
      float t = smoothstep(-0.2, 0.9, vUp) * 0.65 + smoothstep(0.2, 0.9, s) * 0.35;
      vec3 tone = mix(uColA, uColB, t);
      float sh = 0.5 + 0.5 * sin(s * 6.0 - uTime * 0.8);
      g = tone * (0.42 + 0.3 * sh + 0.28 * fres) + uColA * fres * 0.25;
      col = uColC * 0.75;
    }
    col = col * (0.35 + 0.65 * max(dot(N, normalize(vec3(0.3, 1.0, 0.5))), 0.0)) + g;
    col += uFloor * 0.09 * max(-N.y, 0.0);                 // light bounced up from the glowing floor
  }
  // 变异的外观：荧光提亮并带亮边，金箔叠一层流动的金色反光，幽灵的轮廓泛一点幽光
  col += g * (uNeon * 0.85) + uColA * fres * (uNeon * 0.9);
  float sheen = pow(max(0.0, sin(vLocal.x * 16.0 + vLocal.y * 7.0 - uTime * 1.8 + uSeed * 12.0)), 10.0);
  col += vec3(1.0, 0.82, 0.35) * uFoil * (0.35 * sheen + 0.18 * fres + 0.08);
  col += mix(uColA, vec3(0.6, 0.9, 1.0), 0.5) * uGhost * fres * 0.8;
  // 流光：一条沿身体缓缓流动的彩虹色带
  vec3 iris = 0.5 + 0.5 * cos(6.28318 * (s * 1.15 + vUp * 0.22 + uTime * 0.11 + vec3(0.0, 0.33, 0.67)));
  float irisShade = 0.35 + 0.65 * max(dot(N, normalize(vec3(0.3, 1.0, 0.5))), 0.0);
  col = mix(col, iris * irisShade * 1.15 + g * 0.35, uIris * 0.62);
  col += uFlash * vec3(1.0, 0.85, 0.5) * 0.45;
  col += uSel * vec3(0.8, 1.0, 1.0) * fres * 1.6;
  col *= mix(0.7, 1.0, clamp(vW.y / 5.5, 0.0, 1.0));             // darker towards the bottom
  alpha *= uAlpha;
  gl_FragColor = vec4(col, alpha);
}`;

function makeFishMaterial(sp, U, cols, mut, seed, pat) {
  const c = (cols || sp.cols).map((h) => new THREE.Color(h));
  const ghost = mut === 'ghost', neon = mut === 'neon', gold = mut === 'gold';
  const seeThrough = !!sp.jelly || ghost;
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uPhase: { value: 0 }, uAmp: { value: 0.08 }, uTurn: { value: 0 },
      uWave: { value: sp.eel ? 11 : 4.6 }, uW0: { value: sp.eel ? 0.25 : 0 },
      uKind: { value: sp.kind }, uPat: { value: pat ?? sp.pat }, uSeed: { value: seed ?? Math.random() },
      uColA: { value: c[0] }, uColB: { value: c[1] }, uColC: { value: c[2] }, uFloor: U.uB,
      uFlash: { value: 0 }, uSel: { value: 0 },
      uAlpha: { value: (sp.jelly ? 0.85 : 1) * (ghost ? 0.45 : 1) },
      uPuff: { value: 0 }, uGlow: { value: 0.4 },
      uNeon: { value: neon ? 1 : 0 }, uFoil: { value: gold ? 1 : 0 }, uGhost: { value: ghost ? 1 : 0 },
      uIris: { value: mut === 'rainbow' ? 1 : 0 },
    },
    vertexShader: FISH_VS, fragmentShader: FISH_FS,
    side: THREE.DoubleSide, transparent: seeThrough, depthWrite: !seeThrough,
  });
}

// ── 2.5 写实着色器：一套自然光照的「写实」材质，和经典鱼的霓虹全息 shader 完全分开。
// cols 语义：[A 主色/背, B 花纹色, C 腹部/浅色]；uFinCol 鳍/尾/壳的强调色，uEyeCol 虹膜色。
const REAL_VS = /* glsl */ `
attribute float aPart; attribute float aUp; attribute vec2 aEye;
uniform float uTime, uPhase, uAmp, uTurn, uWave, uW0, uKind, uSeed, uPuff;
varying vec3 vLocal; varying vec3 vN; varying vec3 vW; varying float vPart; varying float vUp; varying vec2 vEye;
${COMMON_GLSL}
void main(){
  vec3 p = position;
  float s = 0.5 - p.x;
  if (uKind < 9.5) {                        // real fish: body wave, barbels trail
    float w = s * (uW0 + (1.0 - uW0) * s);
    p.z += sin(s * uWave - uPhase) * uAmp * w + uTurn * w * 0.35;
    if (aPart > 5.5 && aPart < 6.5) {
      p.z += sin(uTime * 2.6 + uSeed * 20.0 + aUp * 2.2) * 0.05 * aUp;
      p.y += cos(uTime * 2.1 + uSeed * 11.0) * 0.025 * aUp;
    }
  } else if (uKind < 10.5) {                // snails: tentacles sway, the body bobs a little
    if (aPart > 2.5 && aPart < 3.5) {
      p.y += sin(uTime * 1.6 + uSeed * 17.0 + aUp * 3.0) * 0.03 * aUp;
      p.z += cos(uTime * 1.3 + uSeed * 9.0 + aUp * 2.4) * 0.025 * aUp;
    }
    p.y += sin(uTime * 0.9 + uSeed * 12.0) * 0.005;
  } else if (uKind < 11.5) {                // bivalves: the two valves part and close
    float open = 0.04 + 0.15 * (0.5 + 0.5 * sin(uTime * 0.7 + uSeed * 20.0));
    if (aPart > 0.5 && aPart < 1.5) p.z += open * aUp;
    else if (aPart > 1.5 && aPart < 2.5) p.z -= open * aUp;
    else if (aPart > 2.5 && aPart < 3.5) p.x += sin(uTime * 0.6 + uSeed * 8.0) * 0.008;
  } else if (uKind < 12.5) {                // shrimp: abdomen flicks, antennae wave, claws open
    float jaw = 0.5 + 0.5 * sin(uTime * 1.4 + uSeed * 20.0);
    if (aPart > 0.5 && aPart < 1.5) {
      p.y += sin(uTime * 2.2 + uSeed * 20.0 + aUp * 2.0) * 0.03 * aUp;
      p.z += sin(uTime * 1.7 + uSeed * 11.0) * 0.025 * aUp * aUp;
    } else if (aPart > 2.5 && aPart < 3.5) {
      p.z += sin(uTime * 2.4 + uSeed * 13.0 + aUp * 4.0) * 0.055 * aUp;
      p.y += cos(uTime * 1.9 + uSeed * 7.0 + aUp * 3.0) * 0.022 * aUp;
    } else if (aPart > 3.5 && aPart < 4.5) {
      p.y += sin(uTime * 5.0 + position.x * 18.0 + uSeed * 20.0) * 0.014 * aUp;
    } else if (aPart > 5.5 && aPart < 6.5) p.y += (0.006 + 0.022 * jaw) * aUp;
    else if (aPart > 6.5) p.y -= (0.006 + 0.022 * jaw) * aUp;
  } else if (uKind < 13.5) {                // crabs / hermit / horseshoe: legs step, claws, tail spine
    float jaw = 0.5 + 0.5 * sin(uTime * 1.1 + uSeed * 20.0);
    if (aPart > 0.5 && aPart < 1.5) {
      p.y += sin(uTime * 4.0 + position.x * 16.0 + uSeed * 20.0) * 0.018 * aUp;
      p.z += cos(uTime * 4.0 + position.x * 16.0 + uSeed * 20.0) * 0.014 * aUp;
    } else if (aPart > 3.5 && aPart < 4.5) p.y += (0.006 + 0.024 * jaw) * aUp;
    else if (aPart > 4.5 && aPart < 5.5) p.y -= (0.006 + 0.024 * jaw) * aUp;
    else if (aPart > 6.5) {
      p.y += sin(uTime * 1.1 + uSeed * 15.0) * 0.035 * aUp * aUp;
      p.z += cos(uTime * 0.9 + uSeed * 15.0) * 0.03 * aUp * aUp;
    }
  } else if (uKind < 14.5) {                // frogs: hind legs kick, the vocal sac pulses
    float hit = 0.5 + 0.5 * sin(uTime * 1.8 + uSeed * 20.0);
    if (aPart > 0.5 && aPart < 1.5) {
      p.z += sin(uTime * 2.0 + uSeed * 20.0 + aUp * 2.0) * 0.045 * aUp;
      p.y += cos(uTime * 2.0 + uSeed * 20.0 + aUp * 2.0) * 0.02 * aUp;
    } else if (aPart > 3.5) {
      p.y -= 0.015 * hit * aUp;
      p.x += 0.012 * hit * aUp;
    }
  } else {                                   // newts / axolotl: tail wave, external gills sway
    float w = s * s;
    p.z += sin(s * (uWave + 2.5) - uPhase) * uAmp * 1.15 * w + uTurn * w * 0.3;
    if (aPart > 0.5 && aPart < 1.5) p.z += sin(s * uWave - uPhase + 0.5) * uAmp * 0.8 * aUp;
    else if (aPart > 3.5 && aPart < 4.5) {
      p.y += sin(uTime * 2.0 + uSeed * 20.0 + aUp * 2.5) * 0.026 * aUp;
      p.z += cos(uTime * 1.6 + uSeed * 13.0 + aUp * 2.0) * 0.02 * aUp;
    }
  }
  vLocal = position; vPart = aPart; vUp = aUp; vEye = aEye;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const REAL_FS = /* glsl */ `
uniform vec3 uColA, uColB, uColC, uFinCol, uEyeCol, uFloor;
uniform float uKind, uPat, uTime, uSeed, uFlash, uSel, uAlpha, uPuff, uGlow, uNeon, uFoil, uGhost, uIris;
varying vec3 vLocal; varying vec3 vN; varying vec3 vW; varying float vPart; varying float vUp; varying vec2 vEye;
${COMMON_GLSL}
vec3 eyeColour(float irisK){
  float rr = length(vEye);
  float prot = ss(0.5, 0.64, rr);                         // dark pupil at the centre
  float ring = ss(0.2, 0.36, rr) * (1.0 - ss(0.5, 0.64, rr));
  vec3 e = mix(uColB * 0.3, uEyeCol, ring);
  e = mix(vec3(0.015), e, ss(0.1, 0.24, rr));             // dark rim
  return mix(e, vec3(0.012, 0.012, 0.016), prot);
}
void main(){
  vec3 N = safeN(vN); vec3 V = safeN(cameraPosition - vW);
  float fres = fresnel(N, V, 2.4);
  float s = 0.5 - vLocal.x;
  vec3 albedo = uColA; float gloss = 0.55; float rimK = 0.35; float transp = 1.0;
  bool isFin = false, isEye = false;
  float n1 = vnoise(vec3(vLocal.x * 7.0, vLocal.y * 7.0, vLocal.z * 5.0 + uSeed * 17.0));
  float n2 = vnoise(vec3(vLocal.x * 15.0 + 3.0, vLocal.y * 13.0, uSeed * 29.0));

  if (uKind < 9.5) {                       // ── 写实鱼
    if (vPart > 1.5 && vPart < 2.5) { isEye = true; albedo = eyeColour(1.0); gloss = 1.0; rimK = 0.2; }
    else if (vPart > 0.5 && vPart < 1.5) { isFin = true; albedo = mix(uFinCol, uColC, 0.18 + 0.32 * vUp); gloss = 0.4; rimK = 0.55; }
    else if (vPart > 6.5) { albedo = mix(uColC, uColB, 0.3) * 0.95; gloss = 0.3; }
    else if (vPart > 5.5) { albedo = mix(uFinCol, uColB, 0.3); gloss = 0.3; }
    else {
      vec3 c = uColA;
      if (uPat > 30.5 && uPat < 31.5) {           // 波点（自然版）
        vec2 cell = vec2(s * 9.0, vUp * 6.0);
        cell.x += mod(floor(cell.y), 2.0) * 0.5;
        vec2 id = floor(cell), f = fract(cell) - 0.5;
        float r = 0.18 + 0.08 * hash21(id + uSeed * 7.0);
        float dot2 = 1.0 - ss(r - 0.05, r + 0.05, length(f));
        c = mix(uColA, mix(uColA, uColB, step(0.5, hash21(id + uSeed * 13.0))), dot2 * 0.9);
      } else if (uPat > 31.5 && uPat < 32.5) {   // 环带（自然版）
        float q = abs(fract(s * 4.5) - 0.5);
        c = mix(uColA, uColB, ss(0.26, 0.42, q) * 0.85);
      } else if (uPat > 32.5 && uPat < 33.5) {   // 斜纹（自然版）
        float d = fract(s * 7.0 + vUp * 1.6);
        c = mix(uColA, uColB, (1.0 - ss(0.22, 0.34, abs(d - 0.5))) * 0.8);
      } else if (uPat > 33.5 && uPat < 34.5) {   // 星点（自然版）
        vec2 cell = vec2(s * 13.0, vUp * 8.0);
        vec2 id = floor(cell), f = fract(cell) - 0.5;
        float star = (1.0 - ss(0.05, 0.18, length(f))) * step(0.5, hash21(id + uSeed * 17.0));
        c = mix(uColA, uColB, star * 0.85);
      } else if (uPat > 34.5 && uPat < 35.5) {   // 渐变（自然版）
        float t = smoothstep(-0.2, 0.9, vUp) * 0.65 + smoothstep(0.2, 0.9, s) * 0.35;
        c = mix(uColA, uColB, t);
      } else if (uPat < 40.5) {                  // 40 自然渐变 / 反荫蔽
        c = mix(uColA, uColB, 0.25 + 0.3 * n1);
      } else if (uPat < 41.5) {                  // 41 竖带
        float bar = smoothstep(0.42, 0.5, abs(fract(s * 6.0 + 0.2 + 0.08 * n1) - 0.5));
        c = mix(uColA, uColB, bar * 0.8);
      } else if (uPat < 42.5) {                  // 42 横纹
        float st = smoothstep(0.34, 0.48, abs(fract(vUp * 4.5 + 0.15) - 0.5));
        c = mix(uColA, uColB, st * 0.85);
      } else if (uPat < 43.5) {                  // 43 斑点
        vec2 cell = vec2(s * 9.0, vUp * 6.0);
        vec2 id = floor(cell), f = fract(cell) - 0.5;
        float r = 0.16 + 0.1 * hash21(id + uSeed * 7.0);
        float sp = (1.0 - ss(r - 0.05, r + 0.05, length(f))) * step(0.35, hash21(id + 3.7 + uSeed * 11.0));
        c = mix(uColA, uColB, sp * 0.9);
      } else if (uPat < 44.5) {                  // 44 斑驳
        float bl = ss(0.46, 0.62, vnoise(vec3(vLocal.x * 6.0, vLocal.y * 6.0, vLocal.z * 4.0 + uSeed * 23.0)));
        c = mix(uColA, uColB, bl * 0.85);
      } else if (uPat < 47.5) {                  // 47 月光蝶：白底橘带 + 黑眼罩
        float band = smoothstep(0.36, 0.46, abs(fract(s * 2.6 - 0.25) - 0.5));
        float mask = 1.0 - ss(0.03, 0.075, abs(s - 0.72));
        c = mix(uColA, uColB, band * 0.75);
        c = mix(c, vec3(0.03, 0.025, 0.02), mask * 0.92);
      } else if (uPat < 48.5) {                  // 48 沙丁鱼：银腹蓝背 + 侧线银光
        c = mix(uColC, uColA, smoothstep(-0.25, 0.55, vUp));
        float line = 1.0 - ss(0.02, 0.12, abs(vUp - 0.08));
        c = mix(c, uColB, line * 0.6);
      } else if (uPat < 49.5) {                  // 49 蓝倒吊：宝蓝身体 + 深色斑块
        vec2 q = vec2((s - 0.42) / 0.34, vUp / 0.55);
        float pal = 1.0 - ss(0.2, 0.44, abs(length(q + vec2(0.35, 0.0)) - 0.55));
        c = mix(uColA, uColB, pal * 0.9);
      } else if (uPat < 90.5) {                  // 90 六角恐龙：粉白皮肤 + 淡褐小斑
        c = mix(uColA, uColC, 0.4 - 0.3 * smoothstep(-0.4, 0.5, vUp));
        c = mix(c, uColB, smoothstep(0.64, 0.78, n2) * 0.35);
      } else if (uPat < 91.5) {                  // 91 蝾螈：深色背 + 橘红腹
        c = mix(uColA, uColB, smoothstep(0.1, -0.25, vUp));
        c = mix(c, uColA * 0.55, smoothstep(0.62, 0.78, n2) * smoothstep(0.05, 0.4, vUp) * 0.5);
      } else { c = mix(uColA, uColB, 0.3 * n1); }
      float belly = smoothstep(0.12, -0.62, vUp);
      float bellyK = (uPat > 47.5 && uPat < 49.5) ? 0.12 : 0.58;
      c = mix(c, uColC, belly * bellyK);
      float scales = 0.5 + 0.5 * sin(vLocal.x * 64.0 + sin(vLocal.y * 44.0 + vLocal.z * 24.0) * 0.9);
      albedo = c * (0.94 + 0.08 * scales);
      gloss = 0.62; rimK = 0.38;
    }
  } else if (uKind < 10.5) {               // ── 螺
    if (vPart > 1.5 && vPart < 2.5) { isEye = true; albedo = eyeColour(0.6); gloss = 1.0; rimK = 0.2; }
    else if (vPart > 0.5 && vPart < 1.5) {
      float ang = atan(vLocal.y - 0.12, vLocal.x + 0.02);
      float spiral = sin(ang * 3.0 + vLocal.y * 18.0 + vLocal.z * 6.0 + uSeed * 6.0);
      albedo = mix(uColA, uColB, ss(0.05, 0.45, spiral) * 0.8);
      albedo = mix(albedo, uColC, 0.22 * (0.5 + 0.5 * sin(vLocal.y * 40.0 + uSeed * 5.0)));
      gloss = 0.9; rimK = 0.5;
    } else {
      albedo = mix(uColC, uFinCol, 0.35 + 0.3 * n1);
      gloss = 0.35; rimK = 0.3;
    }
  } else if (uKind < 11.5) {               // ── 贝类
    if (vPart > 0.5 && vPart < 2.5) {
      float ang = atan(vLocal.y + 0.1, vLocal.x + 0.25);
      float rib = 0.5 + 0.5 * sin(ang * 9.0 + (vLocal.x + vLocal.y) * 8.0);
      float growth = 0.5 + 0.5 * sin(length(vLocal.xy - vec2(-0.28, -0.1)) * 34.0 + uSeed * 4.0);
      albedo = mix(uColA, uColB, 0.3 + 0.35 * rib);
      albedo = mix(albedo, uColC, 0.22 * growth);
      albedo *= 0.78 + 0.22 * vUp;
      gloss = 0.72; rimK = 0.42;
    } else if (vPart > 2.5 && vPart < 3.5) {
      vec3 ir = 0.5 + 0.5 * cos(6.28318 * (length(vLocal.xy) * 14.0 + fres * 1.5 + vec3(0.0, 0.33, 0.67)));
      albedo = mix(uColC, ir, 0.55) * 1.05;
      gloss = 1.0; rimK = 0.85;
    } else if (vPart > 3.5 && vPart < 4.5) {
      albedo = vec3(0.02, 0.03, 0.04) + vec3(0.12, 0.2, 0.26) * fres;
      gloss = 1.0;
    } else {
      albedo = mix(uColC, uFinCol, 0.45 + 0.3 * n1);
      gloss = 0.5;
    }
  } else if (uKind < 12.5) {               // ── 虾
    if (vPart > 1.5 && vPart < 2.5) { isEye = true; albedo = eyeColour(0.6); gloss = 1.0; rimK = 0.2; }
    else if (vPart > 2.5 && vPart < 3.5) { albedo = mix(uFinCol, uColB, 0.3); gloss = 0.3; }
    else if (vPart > 4.5) { albedo = mix(uColB, uFinCol, 0.4) * (0.92 + 0.1 * vUp); gloss = 0.45; }
    else if (vPart > 3.5) { albedo = mix(uColC, uColB, 0.35); gloss = 0.3; }
    else {
      float seg = 0.5 + 0.5 * sin(vLocal.x * 26.0 + vLocal.y * 8.0);
      float stripe = smoothstep(0.55, 0.8, seg);
      albedo = mix(uColA, uColB, stripe * 0.55 + 0.2 * (1.0 - smoothstep(-0.05, 0.08, vUp)));
      albedo = mix(albedo, uColC, 0.22 * smoothstep(0.02, 0.12, vUp));
      gloss = 0.75; rimK = 0.5;
    }
  } else if (uKind < 13.5) {               // ── 招潮蟹 / 寄居蟹 / 鲎
    if (vPart > 1.5 && vPart < 2.5) { isEye = true; albedo = eyeColour(0.6); gloss = 1.0; rimK = 0.2; }
    else if (vPart > 5.5 && vPart < 6.5) {
      float spiral = sin(atan(vLocal.y - 0.2, vLocal.x + 0.1) * 3.0 + vLocal.y * 26.0);
      albedo = mix(uColA, uColB, ss(0.0, 0.5, spiral) * 0.8);
      albedo = mix(albedo, uColC, 0.22);
      gloss = 0.78; rimK = 0.45;
    } else if (vPart > 6.5) { albedo = mix(uColB, uColA, 0.45); gloss = 0.5; }
    else if (vPart > 3.5) { albedo = mix(uColA, uColC, 0.25 + 0.3 * smoothstep(-0.05, 0.1, vUp)); gloss = 0.72; rimK = 0.5; }
    else if (vPart > 0.5 && vPart < 1.5) { albedo = mix(uColB, uColA, 0.5); gloss = 0.45; }
    else {
      float spots = smoothstep(0.58, 0.74, n2);
      albedo = mix(uColA, uColB, 0.15 + 0.45 * spots);
      albedo = mix(albedo, uColC, 0.35 * smoothstep(0.35, -0.25, vUp));
      gloss = 0.82; rimK = 0.5;
    }
  } else if (uKind < 14.5) {               // ── 蛙类
    if (vPart > 1.5 && vPart < 2.5) { isEye = true; albedo = eyeColour(1.0); gloss = 1.0; rimK = 0.2; }
    else if (vPart > 3.5) { albedo = mix(uColC, uFinCol, 0.2); gloss = 0.6; }
    else if (vPart > 2.5) { albedo = mix(uColA, uFinCol, 0.5); gloss = 0.5; }
    else if (vPart > 0.5 && vPart < 1.5) {
      albedo = mix(uColA, uFinCol, 0.3 + 0.45 * smoothstep(0.5, 1.0, vUp));
      gloss = 0.5;
    } else {
      float spots = 0.0;
      if (uPat > 42.5 && uPat < 43.5) {
        vec2 cell = vec2(vLocal.x * 8.0, vLocal.y * 8.0 + vLocal.z * 5.0);
        vec2 id = floor(cell), f = fract(cell) - 0.5;
        spots = (1.0 - ss(0.2, 0.34, length(f))) * step(0.3, hash21(id + uSeed * 9.0));
      }
      albedo = mix(uColA, uColB, spots * 0.8 + 0.14 * n1);
      albedo = mix(albedo, uColC, smoothstep(0.12, -0.45, vUp) * 0.62);
      gloss = 0.62; rimK = 0.5;
    }
  } else {                                 // ── 蝾螈 / 六角恐龙
    if (vPart > 1.5 && vPart < 2.5) { isEye = true; albedo = eyeColour(0.8); gloss = 1.0; rimK = 0.2; }
    else if (vPart > 3.5 && vPart < 4.5) { albedo = mix(uFinCol, uColB, 0.5 + 0.3 * n1); gloss = 0.35; rimK = 0.6; }
    else if (vPart > 2.5) { albedo = mix(uColA, uFinCol, 0.45); gloss = 0.45; }
    else if (vPart > 0.5 && vPart < 1.5) { albedo = mix(uFinCol, uColA, 0.35 + 0.35 * vUp); gloss = 0.4; rimK = 0.55; }
    else {
      if (uPat > 90.5 && uPat < 91.5) {
        float be = smoothstep(0.1, -0.2, vUp);
        albedo = mix(uColA, uColB, be);
        albedo = mix(albedo, uColA * 0.55, smoothstep(0.62, 0.78, n2) * (1.0 - be) * 0.5);
      } else {
        albedo = mix(uColA, uColC, 0.35 - 0.3 * smoothstep(-0.3, 0.4, vUp));
        albedo = mix(albedo, uColB, smoothstep(0.66, 0.8, n2) * 0.4);
      }
      gloss = 0.65; rimK = 0.5;
    }
  }

  // 自然光照：主光 + 补光 + 湿润高光 + 水色轮廓光，底部再叠一点缸底反光
  vec3 L1 = normalize(vec3(0.35, 1.0, 0.55));
  vec3 L2 = normalize(vec3(-0.55, 0.3, -0.75));
  float d1 = max(dot(N, L1), 0.0), d2 = max(dot(N, L2), 0.0), ndv = max(dot(N, V), 0.0);
  vec3 H = normalize(V + L1);
  float spec = pow(max(dot(N, H), 0.0), 42.0) * gloss;
  vec3 col;
  if (isEye) {
    col = albedo * (0.5 + 0.6 * d1) + vec3(1.0, 0.98, 0.95) * pow(max(dot(reflect(-L1, N), V), 0.0), 150.0) * 1.3;
  } else {
    col = albedo * (0.34 + 0.66 * d1 + 0.2 * d2);
    col += vec3(1.0, 0.97, 0.9) * spec * 0.55;
    col += vec3(0.35, 0.55, 0.85) * fres * rimK * 0.45;
    col += uFinCol * fres * (isFin ? 0.35 : 0.0);
    col += uFloor * 0.12 * max(-N.y, 0.0);
  }
  // 变异、选中、闪光：与经典 shader 同一套视觉语言
  col += albedo * (uNeon * 0.7) + uColA * fres * (uNeon * 0.5);
  float sheen = pow(max(0.0, sin(vLocal.x * 16.0 + vLocal.y * 7.0 - uTime * 1.8 + uSeed * 12.0)), 10.0);
  col += vec3(1.0, 0.82, 0.35) * uFoil * (0.4 * sheen + 0.2 * fres + 0.08);
  col += mix(uColA, vec3(0.6, 0.9, 1.0), 0.5) * uGhost * fres * 0.8;
  vec3 iris = 0.5 + 0.5 * cos(6.28318 * (s * 1.15 + vUp * 0.22 + uTime * 0.11 + vec3(0.0, 0.33, 0.67)));
  col = mix(col, iris * (0.35 + 0.65 * d1) * 1.1, uIris * 0.6);
  col += uFlash * vec3(1.0, 0.85, 0.5) * 0.45;
  col += uSel * vec3(0.8, 1.0, 1.0) * fres * 1.6;
  col *= mix(0.72, 1.0, clamp(vW.y / 5.5, 0.0, 1.0));
  float alpha = transp * uAlpha;
  gl_FragColor = vec4(col, alpha);
}`;

function makeRealMaterial(sp, U, cols, mut, seed, pat) {
  const c = (cols || sp.cols).map((h) => new THREE.Color(h));
  const fin = new THREE.Color(sp.finCol || sp.cols[1]);
  const eye = new THREE.Color(sp.eye || '#c9a24a');
  const ghost = mut === 'ghost', neon = mut === 'neon', gold = mut === 'gold';
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uPhase: { value: 0 }, uAmp: { value: 0.08 }, uTurn: { value: 0 },
      uWave: { value: 4.6 }, uW0: { value: 0 },
      uKind: { value: sp.kind }, uPat: { value: pat ?? sp.pat }, uSeed: { value: seed ?? Math.random() },
      uColA: { value: c[0] }, uColB: { value: c[1] }, uColC: { value: c[2] },
      uFinCol: { value: fin }, uEyeCol: { value: eye }, uFloor: U.uB,
      uFlash: { value: 0 }, uSel: { value: 0 },
      uAlpha: { value: ghost ? 0.45 : 1 },
      uPuff: { value: 0 }, uGlow: { value: 0.4 },
      uNeon: { value: neon ? 1 : 0 }, uFoil: { value: gold ? 1 : 0 }, uGhost: { value: ghost ? 1 : 0 },
      uIris: { value: mut === 'rainbow' ? 1 : 0 },
    },
    vertexShader: REAL_VS, fragmentShader: REAL_FS,
    side: THREE.DoubleSide, transparent: ghost, depthWrite: !ghost,
  });
}

function textTexture(text, color, bubble) {
  const c = document.createElement('canvas');
  c.width = c.height = bubble ? 128 : 96;
  const g = c.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (bubble) {
    // 1.9 the hungry mark is a soft round bubble instead of a bare glowing glyph
    const cx = 64, cy = 62, r = 44;
    const bg = g.createRadialGradient(cx, cy - 14, 4, cx, cy, r);
    bg.addColorStop(0, 'rgba(46,26,6,.86)'); bg.addColorStop(1, 'rgba(14,8,3,.66)');
    g.fillStyle = bg;
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
    g.shadowColor = color; g.shadowBlur = 12;
    g.lineWidth = 3.5; g.strokeStyle = color;
    g.beginPath(); g.arc(cx, cy, r - 2, 0, Math.PI * 2); g.stroke();
    g.shadowBlur = 6;
    g.fillStyle = color;
    g.font = 'bold 52px "Microsoft YaHei UI", "Segoe UI Symbol", sans-serif';
    g.fillText(text, cx, cy + 3);
  } else {
    g.font = 'bold 62px "Microsoft YaHei UI", "Segoe UI Symbol", sans-serif';
    g.shadowColor = color; g.shadowBlur = 12;
    g.fillStyle = color;
    g.fillText(text, 48, 50);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ───────────────────────────── system ─────────────────────────────
export function createFishSystem(scene, U, hooks) {
  const fishes = [];
  const geoCache = new Map();
  const tex = { hungry: textTexture('饿', '#ffb940', true), heart: textTexture('♥', '#ff5fa2'), grow: textTexture('✦', '#7bffb2'), zz: textTexture('Zz', '#bfe6ff'), star: textTexture('★', '#ffe14a'), note: textTexture('♪', '#ffd76a') };
  const _e = new THREE.Euler(), _q = new THREE.Quaternion();
  const schoolCache = {};
  let rescued = 0, mended = 0;      // fish put back in the water / saves whose positions had to be replaced

  // 水花：旗鱼跃出水面时，水面上要有一圈光环。主线程没有把 onSplash 钩子交给鱼系统，
  // 所以这里自己画一个（如果将来主线程接上了这个钩子，就两个一起用）。
  const splashRing = new THREE.Mesh(new THREE.RingGeometry(0.66, 1, 36), new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  splashRing.rotation.x = -Math.PI / 2;
  splashRing.position.y = T.WATER;
  splashRing.visible = false;
  splashRing.renderOrder = 8;
  scene.add(splashRing);
  let splashT = 0;
  function splash(x, z) {
    splashRing.position.set(clamp(x, -IN.X, IN.X), T.WATER, clamp(z, -IN.Z, IN.Z));
    splashRing.material.opacity = 0.85;
    splashRing.scale.setScalar(0.2);
    splashRing.visible = true;
    splashT = 0.85;
    hooks.onSplash?.(x, z);
  }

  // 每个模型自己量一遍：几何体是照自己的比例做的（长吻、帆、触须、尾巴都会把包围盒拉长），
  // 同样写 len: 1.5 的鱼，做出来从 0.43 到 1.59 不等。这里记下 1/最大边长，画的时候乘上去，
  // 让「len」真正等于鱼在缸里占多长（最长的那一维），体型才和数字、和彼此对得上。
  const fitOf = (g) => {
    const a = g.attributes.position.array;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < a.length; i += 3) {
      if (a[i] < x0) x0 = a[i]; if (a[i] > x1) x1 = a[i];
      if (a[i + 1] < y0) y0 = a[i + 1]; if (a[i + 1] > y1) y1 = a[i + 1];
    }
    const s = Math.max(x1 - x0, y1 - y0);
    return s > 1e-6 ? 1 / s : 1;
  };
  // 2.2 几何体按「鱼种 + 外形倍率」缓存：同样的鳍型/体型/公母只建一次模型，每条鱼用自己的 fit 缩放
  const isBaseShape = (sh) => !sh || (sh.tail === 1 && sh.fin === 1 && sh.bulk === 1);
  const buildGeo = (sp, sh) => {
    const v = sh || BASE_SHAPE;
    switch (sp.kind) {
      case 1: return rayGeometry(v);
      case 2: return jellyGeometry(v);
      case 3: return pufferGeometry(v);
      case 4: return seahorseGeometry(v);
      case 5: return anglerGeometry(v);
      case 6: return mechShellGeometry(sp, v);
      case 7: return mechArmGeometry(sp, v);
      case 8: return mechDroneGeometry(v);
      case 9: return realFishGeometry(sp, v);
      case 10: return snailGeometry(sp, v);
      case 11: return bivalveGeometry(sp, v);
      case 12: return crustGeometry(sp, v);
      case 13: return crabRealGeometry(sp, v);
      case 14: return frogGeometry(sp, v);
      case 15: return amphibGeometry(sp, v);
      default: return fishGeometry(sh ? shapeSpec(sp, sh) : sp);
    }
  };
  function geoBlock(sp, sh) {
    const base = isBaseShape(sh);
    const key = base ? `${sp.id}|base` : `${sp.id}|${sh.tail.toFixed(3)}:${sh.fin.toFixed(3)}:${sh.bulk.toFixed(3)}`;
    let b = geoCache.get(key);
    if (!b) {
      const g = buildGeo(sp, base ? null : sh);
      b = { g, fit: fitOf(g) };
      geoCache.set(key, b);
      if (base) sp.fit = b.fit;                    // 测试里也用得到
    }
    return b;
  }

  function add(spId, o = {}) {
    const sp = SPECIES.find((s) => s.id === spId) || SPECIES[0];
    // 2.2 baseCols are the colours the fish was born with (given by its colour genes, or kept
    // from an old save's cols); a mutation is applied on top of them, in cols = mutCols(baseCols, mut).
    const hasCols = Array.isArray(o.cols) && o.cols.length === 3;
    const mut = MUTATIONS.some((m) => m.id === o.mut) ? o.mut : null;
    // a save may carry a position that is missing or not a number (JSON has no NaN, it becomes
    // null): anything that is not a finite number gets a fresh spot in the water instead
    const num = (v, d) => (Number.isFinite(v) ? v : d);
    if (['x', 'y', 'z', 'h'].some((k) => o[k] !== undefined && !Number.isFinite(o[k]))) mended++;
    // 巨型变异只放大一次：存档里的 len 已经带着这个 1.3，读档时不能再乘一遍，
    // 否则每重开一次就大 30%，几次之后鱼就撑破鱼缸了。比本鱼种上限还大的旧存档顺手收回上限。
    const mutLen = mut === 'giant' ? 1.3 : 1;
    const maxLen = sp.len[1] * mutLen * 1.02;
    const aff = num(o.aff, 0);
    const f = {
      id: o.id || uid(), kind: 'fish', sp, name: o.name || pick(NAMES),
      x: num(o.x, rnd(-IN.X, IN.X)), y: num(o.y, sp.bottom ? IN.Y0 * 0.45 + 0.25 : rnd(sp.depth[0], sp.depth[1])), z: num(o.z, rnd(-IN.Z, IN.Z)),
      heading: num(o.h, rnd(0, TAU)), pitch: 0, bank: 0, speed: speedOf(sp) * 0.6, phase: rnd(0, TAU), amp: 0.08, turn: 0,
      gx: 0, gy: 0, gz: 0, retarget: 0, target: null, retargetFood: 0, cooldown: 0, excited: 0,
      satiety: num(o.sat, 72), affection: aff, growth: num(o.gr, 0), born: o.born || Date.now(),
      seed: Math.random(), flash: 0, joy: 0, spawn: o.instant ? 1 : 0, petCd: 0, spriteT: 0, spriteKind: '',
      len: clamp(Number.isFinite(o.len) ? o.len : rnd(sp.len[0], sp.len[1]) * mutLen, sp.len[0] * 0.5, maxLen),
      vx: 0, vy: 0, vz: 0, cycle: rnd(0, TAU),
      buff: { grow: 0, aff: 0, hunger: 0 },          // decoration aura, refreshed by main.js
      ox: rnd(-0.9, 0.9), oy: rnd(-0.6, 0.6), oz: rnd(-0.7, 0.7),
      // personality, generation, inherited colours and the relationship fields
      trait: TRAITS.find((t) => t.id === o.tr) || pickTrait(sp),
      gen: o.gen || 1, mut, g: null, baseCols: null, cols: null,
      bond: o.bond || null, partner: null, bondCand: null, bondT: 0,
      bondLv: clamp(Math.floor(o.bl) || 0, 0, CARE.BOND_LEVEL_MAX), bondSecs: 0,          // 默契, earned by time together
      parents: Array.isArray(o.pn) && o.pn.length === 2 ? [String(o.pn[0]), String(o.pn[1])] : null,
      breedAt: o.ba || 0, led: false, leadBonus: 0, leadN: 0, waiting: false,
      puff: 0, playT: 0, inherited: !!o.inherited,
      // the little behaviours: a cuddle at the front glass, a nap, greeting you at the glass,
      // an activity with another fish or with a decoration
      cuddleT: 0, cx: 0, cy: 0, napT: 0, napCd: rnd(20, 70), greetT: 0, greetX: 0, greetY: 0,
      act: null, scootT: 0, scootH: 0, heartAt: 0,
      // 每种鱼自己的招牌动作：冲刺（剑鱼）、跃出水面（旗鱼）、环形巡逻（无人机）
      dashT: 0, dashCd: rnd(LIFE.DASH_FIRST[0], LIFE.DASH_FIRST[1]), dashH: 0,
      jumpT: 0, jumpCd: rnd(LIFE.JUMP_FIRST[0], LIFE.JUMP_FIRST[1]), jumpVy: 0,
      patrolA: rnd(0, TAU), patrolSet: false, pCx: 0, pCy: 0, pCz: 0, pR: 1.4,
      octoT: rnd(0, 12),
      // 灵性小互动：亲近后学会的小把戏（存档里记成 tk），表演时只改动作不改位置
      trick: TRICKS.some((t) => t.id === o.tk) ? o.tk : null, trickT: 0, trickDur: 1, trickA: 0, trickBub: 0, trickCd: rnd(LIFE.TRICK_COOLDOWN[0], LIFE.TRICK_COOLDOWN[1]),
      locked: !!o.lk,                                 // 锁定后不会被误卖
      // 1.8 心头好：第一次陪哪件能玩的装饰 / 玩具玩就记住它（可选字段 fav）；追光点加亲密的冷却
      fav: typeof o.fav === 'string' && Object.prototype.hasOwnProperty.call(USE, o.fav) ? o.fav : null, lureAt: -999,
      // 父母的鱼 id（可选字段 pi，用来做跟屁虫）；旧存档里的饰品字段 ac 不再读取
      parentIds: Array.isArray(o.pi) && o.pi.length === 2 && o.pi[0] && o.pi[1] ? [String(o.pi[0]), String(o.pi[1])] : null,
    };
    f.bondSecs = f.bondLv * CARE.BOND_LEVEL_SECS;
    // 老存档里已经成鱼又亲近的鱼读回来时补上一个小把戏，不弹提示（还是幼鱼/亚成体的先不补）
    if (!f.trick && stageOf(f) === '成鱼' && f.affection >= LIFE.TRICK_MIN_AFF && trickable(f)) f.trick = trickPick(f).id;
    f.gx = f.x; f.gy = f.y; f.gz = f.z;
    // 2.2 基因型：存档有 g 用存档；只有旧 cols 就从颜色反推花色；都没有就按 f.seed 抽一份野生基因型
    // （本地 LCG，不额外消耗 Math.random）。外观由表型决定：配色、花纹、鳍型、体型与公母。
    let g = parseGenotype(o.g, sp);
    if (!g) g = hasCols ? genotypeFromCols(sp, o.cols) : (o.fromSave ? defaultGenotype() : rollGenotypeFrom(sp, f.seed));
    if (dimorphic(sp) && !g.s) g.s = sexFromId(f.id);
    f.g = g; f.ph = phenotypeOf(g); f.shape = shapeOf(f.ph);
    f.baseCols = hasCols ? o.cols.slice() : paletteFor(sp, g);
    f.cols = mutCols(f.baseCols, mut);
    // 花纹的随机种子（存档字段 sd）：和以前一样在造材质时抽一次，读档时用存下来的值，花纹不会变
    const matSeed = Number.isFinite(o.sd) ? o.sd : Math.random();
    f.mseed = matSeed;
    const mat = (sp.real ? makeRealMaterial : makeFishMaterial)(sp, U, f.cols, mut, matSeed, patIdFor(sp, f.ph));
    const block = geoBlock(sp, f.shape);
    const mesh = new THREE.Mesh(block.g, mat);
    f.fit = block.fit;
    mesh.frustumCulled = false;
    mesh.renderOrder = sp.jelly || mut === 'ghost' ? 3 : 0;
    scene.add(mesh);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.hungry, transparent: true, depthTest: false, depthWrite: false, opacity: 0 }));
    sprite.renderOrder = 10; sprite.visible = false; sprite.scale.setScalar(0.42);
    scene.add(sprite);
    f.mesh = mesh; f.mat = mat; f.sprite = sprite;
    fishes.push(f);
    place(f, 0);
    return f;
  }

  function remove(f) {
    const i = fishes.indexOf(f);
    if (i < 0) return;
    fishes.splice(i, 1);
    if (f.bond) { const p = fishes.find((o) => o.id === f.bond); if (p) { p.bond = null; p.partner = null; p.bondLv = 0; p.bondSecs = 0; } }
    scene.remove(f.mesh); scene.remove(f.sprite);
    f.mat.dispose(); f.sprite.material.dispose();
  }

  function clear() { for (const f of [...fishes]) remove(f); for (const e of [...eggs]) removeEgg(e); }

  function place(f, dt) {
    const L = f.len * sizeOf(f), k = f.sp;
    const sc = L * (f.fit || 1) * (f.spawn < 1 ? Math.max(0.001, easeOutBack(clamp(f.spawn, 0, 1))) : 1);
    f.mesh.scale.setScalar(sc);
    if (floats(k)) f.mesh.rotation.set(f.vz * 1.2, f.seed * 6, -f.vx * 1.2);
    else if (k.upright) f.mesh.rotation.set(0, -f.heading, 0);
    else if (k.sideways) f.mesh.rotation.set(f.bank, -f.heading - Math.PI / 2, f.pitch, 'YZX');   // 机械蟹永远侧对前进方向
    else {
      // 小把戏的身体动作：翻滚绕身体长轴转两圈，翻跟头往前翻一圈
      let bank = f.bank, pitch = f.pitch;
      if (f.trickT > 0) {
        const u = clamp(1 - f.trickT / f.trickDur, 0, 1);
        if (f.trick === 'roll') bank += u * TAU * 2;
        else if (f.trick === 'loop') pitch += u * TAU;
      }
      _e.set(bank, -f.heading, pitch, 'YZX'); f.mesh.quaternion.setFromEuler(_e);
    }
    f.mesh.position.set(f.x, f.y, f.z);
    const u = f.mat.uniforms;
    u.uPhase.value = floats(k) ? f.cycle : f.phase;
    u.uAmp.value = f.amp; u.uTurn.value = f.turn;
    u.uPuff.value = f.puff; u.uGlow.value = 0.4 + 0.6 * f.affection / 100;
    u.uFlash.value = f.flash; u.uSel.value = f.sel ? 0.6 + 0.4 * Math.sin(U.uTime.value * 5) : 0;
    // 机械章鱼换配色：每 12 秒换一次，用 2.5 秒平滑过渡
    if (k.mech === 'octopus' && !f.mut) {
      f.octoT += dt || 0;
      const n = OCTO_PALETTES.length, idx = Math.floor(f.octoT / 12) % n;
      const t = clamp((f.octoT % 12) / 2.5, 0, 1);
      const to = OCTO_PALETTES[idx], from = OCTO_PALETTES[(idx + n - 1) % n];
      u.uColA.value.copy(from[0]).lerp(to[0], t);
      u.uColB.value.copy(from[1]).lerp(to[1], t);
      u.uColC.value.copy(from[2]).lerp(to[2], t);
    }
    // 流光变异：身上的颜色一直缓缓地流动
    if (f.mut === 'rainbow') {
      const ph = U.uTime.value * 0.08;
      u.uColA.value.set(f.baseCols[0]).offsetHSL(ph, 0, 0);
      u.uColB.value.set(f.baseCols[1]).offsetHSL(ph + 0.18, 0, 0);
      u.uColC.value.set(f.baseCols[2]).offsetHSL(ph + 0.09, 0, 0);
    }
    let sy = f.y + L * (k.upright ? 0.5 : floats(k) ? 0.35 : 0.28) + 0.32;
    if (f.spriteKind === 'zz' && f.spriteT > 0) sy += 0.1 + 0.08 * Math.sin(U.uTime.value * 1.6 + f.seed * 9);   // a sleeping fish breathes out its Zs
    else if (f.spriteT <= 0 && f.satiety < 25) sy += 0.045 * Math.sin(U.uTime.value * 2.1 + f.seed * 9);        // the hungry bubble bobs a little
    f.sprite.position.set(f.x, sy, f.z);
    const sm = f.sprite.material;
    const want = f.spriteT > 0 ? 0.95 * Math.min(1, f.spriteT * 2) : (f.satiety < 25 ? 0.75 + 0.2 * Math.sin(U.uTime.value * 4 + f.seed * 9) : 0);
    sm.opacity = damp(sm.opacity, want, 8, dt || 0.016);
    f.sprite.visible = sm.opacity > 0.02;
  }

  function showSprite(f, kind, secs) {
    f.sprite.material.map = tex[kind];
    f.spriteKind = kind; f.spriteT = secs;
  }

  // A single bad frame must never cost a fish. Anything non-finite is put straight back into the
  // water, so a fish can never end up with a NaN position (which renders as nothing at all) and
  // can never pass that NaN on to the fish it plays with.
  function rescue(f) {
    const sp = f.sp;
    f.x = rnd(-IN.X, IN.X); f.y = sp.bottom ? IN.Y0 * 0.45 + 0.25 : rnd(sp.depth[0], sp.depth[1]); f.z = rnd(-IN.Z, IN.Z);
    f.heading = rnd(0, TAU); f.pitch = 0; f.bank = 0; f.turn = 0; f.speed = speedOf(sp) * 0.6;
    f.vx = 0; f.vy = 0; f.vz = 0;
    f.gx = f.x; f.gy = f.y; f.gz = f.z; f.retarget = 0;
    f.target = null; f.act = null; f.cuddleT = 0; f.greetT = 0; f.napT = 0; f.scootT = 0;
    f.dashT = 0; f.jumpT = 0; f.jumpVy = 0; f.trickT = 0;
    if (f.spriteKind === 'zz') f.spriteT = 0;
    if (++rescued <= 5) console.warn(`[fish] ${f.name} 的坐标出现了非法值，已放回水里`);
  }
  const sane = (f) => Number.isFinite(f.x + f.y + f.z + f.heading);

  // ── little behaviours ───────────────────────────────────────────────────────
  const busy = (f) => !!(f.act || f.napT > 0 || f.cuddleT > 0 || f.greetT > 0 || f.trickT > 0);
  // 2.0 跟屁虫：幼鱼和亚成体优先跟在爸妈身后，找不到就跟着同种的大鱼；不领航、不加成长
  function parentFollow(f) {
    if (stageOf(f) === '成鱼' || floats(f.sp)) return null;
    const ok = (o) => o !== f && stageOf(o) === '成鱼' && sane(o) && !floats(o.sp) && !busy(o) && !o.target;
    if (f.parentIds) for (const id of f.parentIds) { const p = fishes.find((o) => o.id === id && ok(o)); if (p) return p; }
    return fishes.find((o) => ok(o) && o.sp === f.sp) || null;
  }
  const endAct = (f) => { if (f.act) { f.act = null; f.retarget = 0; } };
  // 小把戏只由自由游动的鱼来演：水母、海马和横着走的机械蟹不参与
  const trickable = (f) => !floats(f.sp) && !f.sp.upright && !f.sp.sideways;
  const trickObj = (id) => TRICKS.find((t) => t.id === id) || null;
  // 贴底的鱼一直贴在缸底，学不会需要腾空的「翻跟头」，在转圈、翻滚、吐泡泡圈里抽一个
  const trickPick = (f) => pick(f.sp.bottom ? TRICKS.filter((t) => t.id !== 'loop') : TRICKS);
  // 表演一个小把戏：不改变位置与存档状态，只是几秒钟的动作；就近的伙伴会跟着一起演
  function startTrick(f, alone) {
    if (f.trickT > 0 || !trickable(f) || busy(f) || f.target) return false;
    const t = trickObj(f.trick);
    if (!t) return false;
    wake(f); endAct(f); f.cuddleT = 0; f.greetT = 0;
    f.trickT = f.trickDur = t.secs; f.trickA = 0; f.trickBub = 0;
    f.trickCd = rnd(LIFE.TRICK_COOLDOWN[0], LIFE.TRICK_COOLDOWN[1]);
    showSprite(f, 'star', t.secs);
    const p = f.partner;
    if (!alone && p && p.trick && Math.hypot(p.x - f.x, p.y - f.y, p.z - f.z) < LIFE.TRICK_PARTNER_RANGE) startTrick(p, true);
    return true;
  }
  // 附近看热闹的鱼：开心地转一下、冒颗爱心，还可以顺便多熟一点（只会加，不会减）
  function cheer(x, y, z, radius, aff) {
    let n = 0;
    for (const f of fishes) {
      if (Math.hypot(f.x - x, f.y - y, f.z - z) > radius) continue;
      f.joy = Math.max(f.joy, 0.35); showSprite(f, 'heart', 1.0);
      if (aff) addAff(f, aff);
      n++;
    }
    return n;
  }
  function wake(f) { if (f.napT > 0) { f.napT = 0; f.napCd = rnd(LIFE.NAP_COOLDOWN[0], LIFE.NAP_COOLDOWN[1]); f.retarget = 0; } if (f.spriteKind === 'zz') f.spriteT = 0; }
  // 贴贴: swim to the front glass and rub along it
  function startCuddle(f, x) {
    if (floats(f.sp)) return false;
    wake(f); endAct(f); f.greetT = 0;
    f.cuddleT = rnd(LIFE.CUDDLE_SECS[0], LIFE.CUDDLE_SECS[1]);
    f.cx = clamp(x ?? f.x + rnd(-1, 1), -IN.X * 0.8, IN.X * 0.8);
    f.cy = f.sp.bottom ? f.y : clamp(f.y, IN.Y0 + 0.6, IN.Y1 - 0.5);
    return true;
  }
  // 打盹: doze off where it is; a 伙伴 that is close by dozes off with it
  function startNap(f, alone) {
    if (floats(f.sp) || f.satiety < LIFE.NAP_MIN_SATIETY) return false;
    endAct(f); f.cuddleT = 0; f.greetT = 0;
    f.napT = rnd(LIFE.NAP_SECS[0], LIFE.NAP_SECS[1]);
    f.napCd = f.napT + rnd(LIFE.NAP_COOLDOWN[0], LIFE.NAP_COOLDOWN[1]);
    showSprite(f, 'zz', f.napT);
    const p = f.partner;
    if (!alone && p && !busy(p) && Math.hypot(p.x - f.x, p.y - f.y, p.z - f.z) < BOND.RANGE * 2) startNap(p, true);
    return true;
  }
  // which decorations a fish may use, and how
  // 1.7：ufo 追光（绕着扫描光打转），duck 水面陪玩，ball 顶球；1.8：music 八音盒旁跟着摇摆
  const USE = { arch: 'through', portal: 'through', treasure: 'perch', kelp: 'hide', ufo: 'chase', duck: 'duck', ball: 'ball', music: 'dance' };
  // 小黄鸭只漂在水面：贴底的、直立的海马、横着走的机械蟹和浮游的水母都够不到它
  const canToy = (k, sub) => sub !== 'duck' || !(k.bottom || k.upright || k.sideways);
  function startDecorUse(f, d) {
    const sub = d && USE[d.def.id];
    if (!sub || busy(f) || f.satiety < 30 || floats(f.sp) || !canToy(f.sp, sub)) return false;
    // 1.8 心头好：第一次陪一件能玩的装饰 / 玩具玩，就把它记下来（只记第一次，不用随机数）
    if (!f.fav) { f.fav = d.def.id; hooks.onFav?.(f, d); }
    if (sub === 'duck' || sub === 'ball') {
      const t = sub === 'duck' ? rnd(TOYS.DUCK_PLAY[0], TOYS.DUCK_PLAY[1]) : rnd(TOYS.BALL_PLAY[0], TOYS.BALL_PLAY[1]);
      f.act = { type: 'decor', sub, d, t, stage: 0, nudge: rnd(0.2, 0.8), gave: false, bub: 1.2 };
    } else if (sub === 'dance') {
      f.act = { type: 'decor', sub, d, t: rnd(MUSIC.PLAY[0], MUSIC.PLAY[1]), stage: 0, bub: 1.2 };
    } else {
      f.act = { type: 'decor', sub, d, t: sub === 'through' ? 10 : rnd(6, 12), stage: 0, bub: 1.2 };
    }
    return true;
  }
  // 1.8 追光点：只能自由游动的鱼来追（贴底鱼、海马、机械蟹和浮游的水母不追光点）
  function startLure(f) {
    if (floats(f.sp) || f.sp.bottom || f.sp.upright || f.sp.sideways || busy(f) || f.target || f.satiety < 30) return false;
    f.act = { type: 'lure', t: rnd(LURE.PLAY[0], LURE.PLAY[1]), nudge: rnd(0.2, 0.7), gave: false, bub: 1.2 };
    return true;
  }
  // two fish that are both free start something together
  let socialT = rnd(3, 6);
  function trySocial() {
    let pairs = 0;
    for (const f of fishes) if (f.act && f.act.pair && f.act.other && f.id < f.act.other.id) pairs++;
    if (pairs >= LIFE.SOCIAL_MAX) return;
    const cand = fishes.filter((f) => !floats(f.sp) && !f.target && !f.led && !busy(f) && f.satiety >= 30 && f.excited < 0.3 && sane(f));
    if (cand.length < 2) return;
    const a = pick(cand);
    let b = null, bd = LIFE.SOCIAL_RANGE;
    for (const o of cand) { if (o === a) continue; const d = Math.hypot(o.x - a.x, o.y - a.y, o.z - a.z); if (d < bd) { bd = d; b = o; } }
    if (!b) return;
    const mates = a.partner === b;
    // 2.1 习性：贪玩的鱼凑在一起时更爱追逐打闹，别的鱼照旧绕圈、打招呼或一起打盹
    const playful = a.sp.habit === 'play' || b.sp.habit === 'play';
    const type = pick(mates ? ['circle', 'circle', 'greet', 'nap'] : playful ? ['chase', 'chase', 'circle', 'greet'] : ['circle', 'chase', 'greet', 'greet']);
    if (type === 'nap') { if (startNap(a, true)) startNap(b, true); return; }
    const pair = {}, t = type === 'circle' ? rnd(6, 9) : type === 'chase' ? rnd(5, 8) : rnd(3.5, 5);
    const dir = Math.random() < 0.5 ? 1 : -1, th = rnd(0, TAU), r = rnd(0.55, 0.8), w = rnd(0.9, 1.3);
    const mid = [clamp((a.x + b.x) / 2, -IN.X + 1.2, IN.X - 1.2), clamp((a.y + b.y) / 2, IN.Y0 + 0.6, IN.Y1 - 0.4), clamp((a.z + b.z) / 2, -IN.Z + 1.1, IN.Z - 1.1)];
    const mk = (o, ph, role) => ({ type, other: o, pair, t, cx: mid[0], cy: mid[1], cz: mid[2], r, w, dir, th: ph, role, bub: 0 });
    a.act = mk(b, th, 'chase'); b.act = mk(a, th + Math.PI, 'run');
  }
  // 回来啦: the fish come to the front glass to say hello
  function greet() {
    const list = fishes.filter((f) => !floats(f.sp) && !f.target).slice(0, 10);
    list.forEach((f, i) => {
      wake(f); endAct(f); f.cuddleT = 0;
      f.greetT = rnd(6, 9);
      f.greetX = list.length === 1 ? 0 : -IN.X * 0.72 + (i / (list.length - 1)) * IN.X * 1.44;
      f.greetY = f.sp.bottom ? IN.Y0 * 0.45 + 0.35 : clamp(rnd(1.3, 3.6), f.sp.depth[0], f.sp.depth[1]);
      showSprite(f, 'heart', 1.6);
    });
    return list.length;
  }

  function pickGoal(f, hunger, env) {
    const k = f.sp, tr = f.trait, hb = habitOf(k);
    const decor = env && env.decor ? env.decor : [];
    const now = env && Number.isFinite(env.time) ? env.time : 0;
    // 1.7 玩具（小黄鸭 / 霓虹皮球 / 追光飞碟）：没有这些的时候 toys 为空，不消耗任何随机数
    const toys = decor.filter((d) => { const u = USE[d.def.id]; return u === 'chase' || (u === 'ball' && !floats(k)) || (u === 'duck' && !floats(k) && canToy(k, 'duck')); });
    // 1.8 心头好：缸里摆着它最喜欢的那件时，更想去找它玩（挑哪件由时间和种子决定，不额外消耗随机数）
    const favToy = f.fav ? toys.filter((d) => d.def.id === f.fav) : [];
    // 2.1：对玩具、装饰、音乐、光点、贴贴、打盹、小把戏、结伴的兴趣 = 基础概率 × 习性 × 性格
    const visit = (TOYS.VISIT + (favToy.length ? FAV.TOY_BONUS : 0)) * hmul(tr, hb, 'toy');
    const useDecos = f.fav ? decor.filter((d) => USE[d.def.id] === 'through' || USE[d.def.id] === 'perch' || USE[d.def.id] === 'hide') : [];
    const favUse = f.fav ? useDecos.filter((d) => d.def.id === f.fav) : [];
    // 1.8 追光点：光点亮着的时候才可能去追（短路掉，不碰随机数）
    const lureOn = !!(env && env.lure && env.lure.active) && !k.bottom && !k.upright && !k.sideways && !floats(k);
    // 1.8 八音盒：只挑正在响的那一个（没在响就不碰随机数）
    const music = decor.filter((d) => d.def.id === 'music' && d.playUntil > now);
    if (hunger && Math.random() < (tr ? tr.beg : 0.6)) {       // beg at the front glass, just under the surface
      f.gx = rnd(-IN.X * 0.8, IN.X * 0.8); f.gy = T.WATER - rnd(0.45, 0.9); f.gz = IN.Z - 0.3;
      f.retarget = rnd(4, 8);
    } else if (lureOn && Math.random() < LURE.CHANCE * hmul(tr, hb, 'lure') && startLure(f)) {
      f.retarget = 99;                                          // 追着光点打转
    } else if (toys.length && Math.random() < visit && startDecorUse(f, favToy.length && Math.sin(f.seed * 97.1 + now * 0.61) > -0.2 ? pick(favToy) : pick(toys))) {
      f.retarget = 99;                                          // 自己跑去找玩具玩
    } else if (music.length && Math.random() < MUSIC.CHANCE * hmul(tr, hb, 'music') && startDecorUse(f, pick(music))) {
      f.retarget = 99;                                          // 去八音盒旁边跟着旋律摇摆
    } else if (k.perch && decor.length && Math.random() < 0.5) {
      // a seahorse hangs beside the nearest decoration (水面上的玩具挂不住，跳过)
      let best = null, bd = 1e9;
      for (const d of decor) { if (d.def.surface) continue; const dd = Math.hypot(d.x - f.x, d.z - f.z); if (dd < bd) { bd = dd; best = d; } }
      if (best) {
        const a = rnd(0, TAU), r = best.r + 0.25;
        f.gx = clamp(best.x + Math.cos(a) * r, -IN.X, IN.X); f.gz = clamp(best.z + Math.sin(a) * r, -IN.Z, IN.Z);
        f.gy = clamp(best.h + 0.3, k.depth[0], k.depth[1]);
        f.retarget = rnd(6, 12);
      } else {
        f.gx = rnd(-IN.X, IN.X); f.gz = rnd(-IN.Z, IN.Z); f.gy = rnd(k.depth[0], k.depth[1]); f.retarget = rnd(5, 11) * (hb.pace || 1);
      }
    } else if (decor.length && Math.random() < (LIFE.DECOR_CHANCE + (favUse.length ? FAV.DECOR_BONUS : 0)) * hmul(tr, hb, 'decor') && startDecorUse(f, favUse.length && Math.sin(f.seed * 83.3 + now * 0.59) > -0.2 ? pick(favUse) : pick(decor.filter((d) => USE[d.def.id] === 'through' || USE[d.def.id] === 'perch' || USE[d.def.id] === 'hide')))) {
      f.retarget = 99;                                          // the activity steers; this only keeps wander from taking over
    } else if (f.trick && f.trickCd <= 0 && Math.random() < LIFE.TRICK_CHANCE * hmul(tr, hb, 'trick') && startTrick(f)) {
      f.retarget = 99;                                          // 自己想起来就表演一个小把戏
    } else if (f.affection >= LIFE.CUDDLE_MIN_AFF && Math.random() < LIFE.CUDDLE_CHANCE * hmul(tr, hb, 'cuddle') && startCuddle(f)) {
      f.retarget = 99;
    } else if (f.napCd <= 0 && !hunger && Math.random() < (tr && tr.bottom ? LIFE.NAP_LAZY_CHANCE : LIFE.NAP_CHANCE) * hmul(tr, hb, 'nap') && startNap(f)) {
      f.retarget = 99;
    } else {
      const p = f.partner, pace = hb.pace || 1;
      if (p && sane(p) && !p.target && !busy(p) && Math.random() < LIFE.BOND_TRAVEL * hmul(tr, hb, 'bond')) {
        // 结伴同行：往伙伴身边挑个位置，两条鱼常常一路一起游
        f.gx = clamp(p.x + rnd(-0.9, 0.9), -IN.X, IN.X); f.gz = clamp(p.z + rnd(-0.7, 0.7), -IN.Z, IN.Z);
        const bLo = k.bottom ? IN.Y0 * 0.45 + 0.2 : k.depth[0], bHi = k.bottom ? IN.Y0 * 0.45 + 0.45 : k.depth[1];
        f.gy = clamp(p.y + rnd(-0.4, 0.4), bLo, bHi); f.retarget = rnd(4, 8) * pace;
      } else {
        // 2.1 习性决定闲逛的范围、速度和高度带：巡游的兜大圈换得慢，猎手换得勤，悠闲的守着自己那一小片
        const rx = IN.X * (hb.roam || 1), rz = IN.Z * (hb.roam || 1);
        f.gx = clamp(f.x + rnd(-rx, rx), -IN.X, IN.X); f.gz = clamp(f.z + rnd(-rz, rz), -IN.Z, IN.Z);
        const yr = hb.y || [0, 1], span = k.depth[1] - k.depth[0];
        const yLo = k.depth[0] + span * clamp(yr[0], 0, 1), yHi = k.depth[0] + span * clamp(yr[1], 0, 1);
        // 贴底鱼只挑缸底的位置；慵懒的鱼也待在下层；其余的按鱼种的高度带 + 习性挑
        f.gy = k.bottom ? IN.Y0 * 0.45 + 0.3 : tr && tr.bottom ? rnd(k.depth[0], k.depth[0] + 0.35) : rnd(yLo, Math.max(yLo, yHi));
        f.retarget = rnd(5, 11) * pace;
      }
    }
  }

  // everything that makes affection grow faster, capped so that nothing runs away
  const affMul = (f) => 1 + Math.min(CARE.AFF_CAP, buffOf(f).aff + (f.leadBonus || 0));
  // 小把戏要成鱼才学得会：得是「成鱼」并且到了「亲近」（水母、海马、机械蟹不参与）
  function maybeLearnTrick(f) {
    if (f.trick || stageOf(f) !== '成鱼' || f.affection < LIFE.TRICK_MIN_AFF || !trickable(f)) return false;
    const t = trickPick(f);
    f.trick = t.id;
    hooks.onTrick?.(f, t);
    return true;
  }
  function addAff(f, n) {
    const lvl = levelOf(f);
    f.affection = Math.min(100, f.affection + n * affMul(f));
    maybeLearnTrick(f);
    if (levelOf(f) !== lvl) hooks.onLevel(f, lvl, levelOf(f));
  }

  function eat(f, p) {
    p.dead = true; f.target = null;
    const before = stageOf(f), tr = f.trait;
    f.satiety = Math.min(100, f.satiety + 7);
    addAff(f, CARE.AFFECTION_PER_BITE);
    grow(f, CARE.GROW_PER_BITE * (tr && tr.biteGrow ? tr.biteGrow : 1));
    f.flash = 1; f.joy = 0.35; f.cooldown = rnd(2, 4.5);
    if (f.sp.puff) f.puff = 1;
    const grew = stageOf(f) !== before;
    if (grew) showSprite(f, 'grow', 2.2);
    hooks.onEat(f, p, grew);
    if (grew) maybeLearnTrick(f);        // 这一口刚好长成成鱼：又已亲近的话当场学会把戏（提示盖在「长成了成鱼」上面）
  }

  // How a pet lands depends on how well the fish knows you: a stranger scoots off, an old
  // friend spins, comes to the front glass and rubs against it. Every tier only ever adds.
  // Returns 0 when the pet was refused (cooldown), otherwise 1..4 for 陌生 / 熟悉 / 亲近 / 挚友.
  function pet(f) {
    if (f.petCd > 0) return 0;
    const tr = f.trait, p = f.partner;
    // personality and 默契 make a pet worth more; both only ever add
    addAff(f, CARE.AFFECTION_PER_PET * (tr && tr.petAff ? tr.petAff : 1) + (p ? Math.min(f.bondLv, p.bondLv) * CARE.BOND_PET_AFF : 0));
    f.flash = 0.8; f.petCd = CARE.PET_COOLDOWN;
    wake(f); endAct(f); f.greetT = 0;
    if (f.sp.puff) f.puff = 1;
    const tier = f.affection < 20 ? 0 : f.affection < 50 ? 1 : f.affection < 80 ? 2 : 3;
    if (tier === 0) {                                   // 陌生: still a little shy, it darts away and comes back
      f.scootT = 0.55; f.scootH = f.heading + Math.PI + rnd(-0.6, 0.6);
      showSprite(f, 'heart', 0.8);
    } else {
      f.joy = [0, 0.45, 0.8, 1.1][tier];
      showSprite(f, 'heart', 1.1 + tier * 0.3);
      if (tier >= 2) startCuddle(f, f.x);
      if (tier === 3 && p) showSprite(p, 'heart', 1.2);
    }
    if (p) {                                   // its 伙伴 is pleased to see it, and it counts as time together
      addAff(p, CARE.BOND_AFFECTION);
      f.bondSecs += CARE.BOND_PET_SECS; p.bondSecs = f.bondSecs;
    }
    return tier + 1;
  }

  function updateFish(f, dt, time, env) {
    const k = f.sp, L = f.len * sizeOf(f), tr = f.trait;
    const hunger = f.satiety < 25;
    const energy = 0.55 + 0.45 * clamp(f.satiety / 60, 0, 1);
    const ks = speedOf(k);
    let want = ks * energy * (0.85 + 0.2 * Math.sin(time * 0.4 + f.seed * 9)) * (tr ? tr.speed : 1);
    if (env.leader === f && f.waiting) want *= CARE.LEADER_WAIT_SPEED;      // the 领航鱼 waits for its fry
    // Every branch below must set all three. They start out as "stay where you are", so a branch
    // that ends early (an activity that just finished, a nap that was just woken up) can never
    // leave them undefined — an undefined goal used to turn f.y into NaN and the fish vanished.
    let gx = f.x, gy = f.y, gz = f.z, arrive = 0.7;

    // food
    f.cooldown -= dt;
    if (f.cooldown <= 0 && f.satiety < fullAt(f) && env.food.length && (f.target || env.chasers < 12)) {
      f.retargetFood -= dt;
      if (!f.target || f.target.dead || f.retargetFood <= 0) {
        let best = null, bs = 1e9;
        for (const p of env.food) {
          if (p.dead || p.claims >= 2) continue;
          const d = Math.hypot(p.x - f.x, p.y - f.y, p.z - f.z) + p.claims * 1.5;
          if (d < bs) { bs = d; best = p; }
        }
        if (best) { if (!f.target) env.chasers++; best.claims++; f.target = best; f.retargetFood = rnd(0.6, 1.4); }
      }
    } else f.target = null;

    let front = false;                                       // heading for the front glass: the wall check is skipped
    if (f.target) {
      const p = f.target, d = Math.hypot(p.x - f.x, p.y - f.y, p.z - f.z);
      f.cuddleT = 0; f.greetT = 0; wake(f); endAct(f);
      gx = p.x; gy = p.y; gz = p.z; arrive = 0;
      f.excited = Math.min(1, f.excited + dt * 1.5);
      want = ks * (1.2 + 1.3 * f.excited) * clamp(d / 0.8, 0.45, 1.2) * (tr && tr.chase ? tr.chase : 1);
      if (d < 0.14 + L * 0.3 + (k.filter ? 0.7 : 0)) { eat(f, p); }      // 滤食的贝类不用追到嘴边
    } else {
      const at = env.attractor, follow = !!(at && at.active);
      const idleAt = env.idle && env.idle.active ? env.idle : null;
      if (!follow) f.excited = Math.max(0, f.excited - dt * 0.4);
      const ld = env.leader && env.leader !== f && stageOf(f) !== '成鱼' ? env.leader : null;
      const par = ld ? null : parentFollow(f);
      // 冲刺（剑鱼）与跃出水面（旗鱼）：两个计时器各自独立，触发时不会打断别的动作
      if (k.dash) {
        f.dashCd -= dt;
        if (f.dashT > 0) f.dashT -= dt;
        else if (f.dashCd <= 0 && !follow && !busy(f)) { f.dashCd = rnd(LIFE.DASH_COOLDOWN[0], LIFE.DASH_COOLDOWN[1]); f.dashT = 1.5; f.dashH = f.heading + rnd(-0.5, 0.5); }
      }
      if (k.jump) {
        f.jumpCd -= dt;
        if (f.jumpCd <= 0 && !follow && !busy(f) && f.y > T.WATER - 1.7) {
          f.jumpCd = rnd(LIFE.JUMP_COOLDOWN[0], LIFE.JUMP_COOLDOWN[1]); f.jumpT = 1.4; f.jumpVy = 5.0;
          splash(f.x, f.z);                           // 水面上一圈水花
          hooks.onBubbles?.(f);                      // 溅起的水滴
        }
      }
      if (follow) {
        f.cuddleT = 0; f.greetT = 0; wake(f); endAct(f);
        // every fish follows, from the first second; affection and personality tighten the circle
        const w = Math.min(1.3, (0.55 + 0.45 * f.affection / 100) * (tr ? tr.follow : 1));
        const a = time * 0.8 + f.seed * 40;
        let r = 0.7 * (1.25 - Math.min(1, w));
        if (tr && tr.shy && f.affection < 20) r = Math.max(r, 1.5);       // a shy fish keeps its distance until it knows you
        gx = at.x + Math.cos(a) * r; gy = at.y + Math.sin(a * 1.3) * 0.4; gz = at.z + Math.sin(a) * r * 0.8;
        arrive = 0.25; want *= 1 + 0.7 * w;
        f.excited = Math.min(1, f.excited + dt * 0.5 * w);
        if (tr && tr.playAff && Math.hypot(at.x - f.x, at.y - f.y, at.z - f.z) < CARE.PLAY_AFF_DIST) {
          f.playT += dt;                                  // a lively fish grows fond of whoever plays with it
          if (f.playT >= CARE.PLAY_AFF_SECS) { f.playT = 0; addAff(f, CARE.PLAY_AFF); }
        }
      } else if (f.napT > 0) {
        // 打盹: it just drifts to a stop until something worth waking up for turns up
        f.napT -= dt;
        if (hunger || (idleAt && f.affection >= LIFE.IDLE_MIN_AFF)) { wake(f); pickGoal(f, hunger, env); gx = f.gx; gy = f.gy; gz = f.gz; }
        else { gx = f.x; gy = f.y; gz = f.z; arrive = 0; want = 0; }
      } else if (f.greetT > 0) {
        // 回来啦: it comes up to the front glass and wiggles at you
        f.greetT -= dt;
        if (f.greetT <= 0) f.retarget = 0;
        gx = f.greetX + Math.sin(time * 2.4 + f.seed * 30) * 0.35; gy = f.greetY + Math.sin(time * 1.7 + f.seed * 11) * 0.15;
        gz = T.HZ - 0.3 - L * 0.12; arrive = 0.25; want = Math.max(want, ks * 1.15); front = true;
      } else if (f.cuddleT > 0) {
        // 贴贴: it rubs along the front glass
        f.cuddleT -= dt;
        if (f.cuddleT <= 0) f.retarget = 0;
        gx = f.cx + Math.sin(time * 1.6 + f.seed * 20) * 0.4; gy = f.cy + Math.sin(time * 2.3 + f.seed * 7) * 0.12;
        gz = T.HZ - 0.28 - L * 0.1; arrive = 0.2; want = Math.max(want, ks * 0.9); front = true;
        if (time - f.heartAt > 2.4) { f.heartAt = time; showSprite(f, 'heart', 1.0); }
      } else if (f.act) {
        const A = f.act, o = A.other;
        A.t -= dt;
        const live = A.t > 0 && (!A.pair || (o && fishes.includes(o) && o.act && o.act.pair === A.pair))
          && (A.type !== 'lure' || !!(env.lure && env.lure.active));      // 光点灭了，追光的鱼就散开
        if (!live || (A.d && !env.decor.includes(A.d))) { endAct(f); pickGoal(f, hunger, env); gx = f.gx; gy = f.gy; gz = f.gz; }
        else if (A.type === 'lure') {                   // 1.8 追光点：贴着光点打转，凑近了「扑」一下
          const L0 = env.lure, a = time * 1.5 + f.seed * 30;
          const rr = 0.14 + L * 0.16;
          gx = clamp(L0.x + Math.cos(a) * rr, -IN.X, IN.X); gz = clamp(L0.z + Math.sin(a) * rr, -IN.Z, IN.Z);
          gy = clamp(L0.y + Math.sin(a * 1.4) * 0.12, Math.max(k.depth[0], IN.Y0 + 0.25), k.depth[1]);
          arrive = 0; want = Math.max(want, ks * 1.28);
          f.excited = Math.min(1, f.excited + dt * 0.7);
          A.bub -= dt; if (A.bub <= 0) { A.bub = 1.3; hooks.onBubbles?.(f); }
          A.nudge -= dt;
          if (A.nudge <= 0 && Math.hypot(L0.x - f.x, L0.y - f.y, L0.z - f.z) < LURE.REACH + L * 0.3) {
            A.nudge = rnd(LURE.NUDGE[0], LURE.NUDGE[1]);
            const gift = !A.gave && time - f.lureAt > LURE.AFF_GAP ? LURE.AFF : 0;    // 同一条鱼隔一会儿才算下一次
            if (gift) f.lureAt = time;
            hooks.onLure?.(f, L0, gift);
            A.gave = true;
            f.joy = Math.max(f.joy, 0.3);
          }
        } else if (A.type === 'decor') {
          const d = A.d;
          if (A.sub === 'through') {                     // in one side of the arch or portal, out of the other
            const s = A.stage ? -1 : 1, off = d.r + 0.55;
            gx = d.x + Math.sin(d.rot) * off * s; gz = d.z + Math.cos(d.rot) * off * s; gy = Math.max(d.h * 0.45, IN.Y0 + 0.25);
            arrive = 0.2; want = Math.max(want, ks * 1.2);
            if (Math.hypot(gx - f.x, gz - f.z) < 0.4) { if (A.stage) endAct(f); else A.stage = 1; }
          } else if (A.sub === 'perch') {                 // settle on top of the chest
            gx = d.x + f.ox * 0.25; gz = d.z + f.oz * 0.25; gy = d.h + 0.3 + L * 0.12;
            // it slows down as it gets there, or it would keep circling a spot it cannot turn into
            want = Math.min(want, ks * 0.6) * clamp(Math.hypot(gx - f.x, gz - f.z) / 0.6, 0.1, 1);
            arrive = 0.3; f.excited = 0;
          } else if (A.sub === 'chase') {                 // 追光：绕着飞碟的扫描光兜圈，越转越起劲
            // 目标点永远在鱼自己当前位置前方一小段弧上的圈上：鱼会顺着圈一直绕，不会一头扎向飞碟中心
            const rr = d.r + 0.6 + L * 0.35;
            const ox = f.x - d.x, oz = f.z - d.z, or = Math.hypot(ox, oz) || 1e-3;
            const ta = Math.atan2(oz, ox) + 0.5;
            gx = d.x + Math.cos(ta) * rr; gz = d.z + Math.sin(ta) * rr;
            gy = k.bottom ? IN.Y0 * 0.45 + 0.3 : clamp(IN.Y0 + 0.6 + Math.sin(time * 1.3 + f.seed * 9) * 0.3, k.depth[0] * 0.5, k.depth[1]);
            arrive = 0; want = Math.max(want, ks * 1.05);
            f.excited = Math.min(1, f.excited + dt * 0.9);     // 每帧先自然回落 0.4，净涨 0.5/秒
            A.bub -= dt; if (A.bub <= 0) { A.bub = 1.6; hooks.onBubbles?.(f); }
          } else if (A.sub === 'duck') {                  // 找小黄鸭：围着它转圈，时不时上去蹭一下
            const a = time * 0.9 + f.seed * 30;
            const rr = d.r + 0.45 + L * 0.2;
            gx = d.x + Math.cos(a) * rr; gz = d.z + Math.sin(a) * rr;
            gy = T.WATER - 0.55 + Math.sin(a * 1.8) * 0.1;
            arrive = 0; want = Math.max(want, ks * 0.95);
            A.nudge -= dt;
            if (A.nudge <= 0 && Math.hypot(d.x - f.x, d.z - f.z) < d.r + 0.62 + L * 0.2) {
              A.nudge = rnd(TOYS.DUCK_NUDGE[0], TOYS.DUCK_NUDGE[1]);
              hooks.onToy?.(f, d, A.gave ? 0 : TOYS.DUCK_AFF);
              A.gave = true;
              f.joy = Math.max(f.joy, 0.3);
            }
          } else if (A.sub === 'ball') {                  // 顶球：追着滚动的皮球顶，球被顶走就再追上去
            const a = time * 1.1 + f.seed * 30;
            const rr = d.r + L * 0.4 + 0.2;
            gx = d.x + Math.cos(a) * rr; gz = d.z + Math.sin(a) * rr;
            gy = k.bottom ? IN.Y0 * 0.45 + 0.3 : IN.Y0 + 0.32;
            arrive = 0; want = Math.max(want, ks * 1.25);
            f.excited = Math.min(1, f.excited + dt * 0.25);
            A.nudge -= dt;
            if (A.nudge <= 0 && Math.hypot(d.x - f.x, d.z - f.z) < d.r + L * 0.4 + 0.28) {
              A.nudge = rnd(TOYS.BALL_NUDGE[0], TOYS.BALL_NUDGE[1]);
              hooks.onToy?.(f, d, A.gave ? 0 : TOYS.BALL_AFF);
              A.gave = true;
              f.joy = Math.max(f.joy, 0.3);
            }
          } else if (A.sub === 'dance') {                 // 1.8 八音盒：围着它摇头摆尾，跟着旋律转圈圈
            const a = time * 0.8 + f.seed * 30;
            const rr = d.r + 0.5 + L * 0.22;
            gx = clamp(d.x + Math.cos(a) * rr, -IN.X, IN.X); gz = clamp(d.z + Math.sin(a) * rr, -IN.Z, IN.Z);
            gy = k.bottom ? IN.Y0 * 0.45 + 0.3 : clamp(0.8 + Math.sin(time * 1.8 + f.seed * 9) * 0.22, k.depth[0], k.depth[1]);
            arrive = 0; want = Math.max(want, ks * 0.9);
            f.excited = Math.min(1, f.excited + dt * 0.6);      // 每帧自然回落 0.4，净涨 0.2/秒，看着更有精神
            A.bub -= dt;
            if (A.bub <= 0) { A.bub = rnd(1.4, 2.2); hooks.onBubbles?.(f); showSprite(f, 'note', 1.4); }
          } else {                                        // hide: tuck itself in among the kelp
            const a = time * 0.3 + f.seed * 30;
            gx = d.x + Math.cos(a) * d.r * 0.35; gz = d.z + Math.sin(a) * d.r * 0.35;
            gy = clamp(d.h * 0.45 + Math.sin(time * 0.5 + f.seed * 9) * d.h * 0.2, IN.Y0 + 0.4, IN.Y1);
            want = Math.min(want, ks * 0.5) * clamp(Math.hypot(gx - f.x, gz - f.z) / 0.6, 0.2, 1);
            arrive = 0.3; f.excited = 0;
          }
        } else if (A.type === 'circle') {                 // 绕圈: the two of them swim a ring around a shared centre
          A.th += A.dir * A.w * dt;
          gx = A.cx + Math.cos(A.th) * A.r; gz = A.cz + Math.sin(A.th) * A.r; gy = A.cy + Math.sin(A.th * 2) * 0.12;
          arrive = 0; want = Math.max(want, ks * 1.3);
        } else if (A.type === 'chase') {                  // 追逐: one runs, the other runs after it
          if (A.role === 'chase') {
            gx = o.x; gy = o.y; gz = o.z; arrive = 0; want = Math.max(want, ks * 1.55);
            if (Math.hypot(o.x - f.x, o.z - f.z) < 0.35 + L * 0.3) { endAct(o); endAct(f); showSprite(f, 'heart', 1.2); }
          } else {
            const ax = f.x - o.x, az = f.z - o.z, al = Math.hypot(ax, az) || 1;
            gx = f.x + (ax / al) * 1.6 + Math.sin(time * 1.3 + f.seed * 20) * 0.6; gz = f.z + (az / al) * 1.6 + Math.cos(time * 1.1 + f.seed * 17) * 0.6;
            gy = f.y + Math.sin(time * 0.9 + f.seed * 5) * 0.3; arrive = 0; want = Math.max(want, ks * 1.35);
          }
        } else {                                          // 打招呼: they meet face to face and blow bubbles
          const ax = f.x - o.x, az = f.z - o.z, al = Math.hypot(ax, az) || 1, gap = 0.42 + (L + o.len) * 0.3;
          gx = o.x + (ax / al) * gap; gz = o.z + (az / al) * gap; gy = lerp(f.y, o.y, 0.5);
          arrive = 0.15; want = Math.max(want, ks * 0.9); f.excited = 0;
          if (al < gap + 0.35) { A.bub -= dt; if (A.bub <= 0) { A.bub = 0.45; hooks.onBubbles?.(f); } }
        }
      } else if (f.dashT > 0) {
        // 冲刺: the swordfish rockets in a straight line
        gx = f.x + Math.cos(f.dashH) * 3; gz = f.z + Math.sin(f.dashH) * 3; gy = f.y;
        arrive = 0; want = Math.max(want, ks * 2.4);
      } else if (f.jumpT > 0) {
        // 跃出水面: the sailfish throws itself up out of the water
        gx = f.x + Math.cos(f.heading) * 2; gz = f.z + Math.sin(f.heading) * 2; gy = f.y + 0.5;
        arrive = 0; want = Math.max(want, ks * 1.6);
      } else if (f.trickT > 0) {
        // 小把戏（计时在 update() 里统一走）：转圈 / 翻滚 / 翻跟头 / 吐泡泡圈
        const u = clamp(1 - f.trickT / f.trickDur, 0, 1);
        if (f.trick === 'spin') {
          f.heading += dt * 9.0;
          gx = f.x + Math.cos(f.heading) * 0.5; gz = f.z + Math.sin(f.heading) * 0.5; gy = f.y; arrive = 0;
          want = Math.min(want, ks * 0.3);
        } else if (f.trick === 'bubbles') {
          gx = f.x + Math.cos(f.heading) * 0.35; gz = f.z + Math.sin(f.heading) * 0.35; gy = f.y; arrive = 0;
          want = Math.min(want, ks * 0.22);
          f.trickBub -= dt;
          if (f.trickBub <= 0) { f.trickBub = 0.26; hooks.onBubbles?.(f); }
        } else {
          gx = f.x + Math.cos(f.heading) * 1.5; gz = f.z + Math.sin(f.heading) * 1.5;
          gy = f.y + (f.trick === 'loop' ? Math.sin(u * Math.PI) * 0.55 : 0);
          arrive = 0; want = Math.min(want, ks * 0.55);
        }
      } else if (ld) {
        // young fish trail the 领航鱼 and grow faster for it
        const back = 0.9 + L;
        gx = ld.x - Math.cos(ld.heading) * back + f.ox * 0.5;
        gy = clamp(ld.y + f.oy * 0.4, k.depth[0] * 0.7, k.depth[1]);
        gz = ld.z - Math.sin(ld.heading) * back + f.oz * 0.5;
        arrive = 0.6; want *= 1.15; f.led = true;
      } else if (par) {
        // 跟屁虫: a fry trails its parents (or an adult of its own kind) around the tank
        const back = 0.85 + L;
        gx = par.x - Math.cos(par.heading) * back + f.ox * 0.4;
        gy = clamp(par.y + f.oy * 0.45, k.depth[0] * 0.7, k.depth[1]);
        gz = par.z - Math.sin(par.heading) * back + f.oz * 0.4;
        arrive = 0.6; want *= 1.12;
      } else if (env.poke && env.poke.active && f.affection >= LIFE.POKE_MIN_AFF && Math.hypot(env.poke.x - f.x, env.poke.z - f.z) < LIFE.POKE_RANGE) {
        // 敲缸: 亲近的鱼游过来看看是谁在敲
        const a = f.seed * 40 + time * 1.2;
        gx = env.poke.x + Math.cos(a) * 0.55; gy = clamp(env.poke.y + Math.sin(a * 1.7) * 0.25, k.depth[0], k.depth[1]); gz = env.poke.z + Math.sin(a) * 0.45;
        arrive = 0.3; want *= 1.05;
      } else if (idleAt && f.affection >= LIFE.IDLE_MIN_AFF && Math.hypot(idleAt.x - f.x, idleAt.y - f.y, idleAt.z - f.z) < LIFE.IDLE_RANGE) {
        // 跟手: the pointer has been resting over the tank, so fish that like you come over
        const a = f.seed * 40 + time * 0.3;
        gx = idleAt.x + Math.cos(a) * 0.6; gy = idleAt.y + Math.sin(a * 1.7) * 0.3; gz = idleAt.z + Math.sin(a) * 0.45;
        arrive = 0.4; want *= 0.95;
      } else if (k.school) {
        const c = schoolCache[k.id] || (schoolCache[k.id] = { x: 0, y: 0, z: 0 });
        c.x = 3.0 * Math.sin(time * 0.19 + k.seed); c.z = 1.7 * Math.sin(time * 0.27 + 1.3 + k.seed); c.y = 2.7 + 1.3 * Math.sin(time * 0.13 + k.seed * 2);
        gx = c.x + f.ox * 1.1 + Math.sin(time * 0.7 + f.seed * 30) * 0.3;
        gy = c.y + f.oy * 0.8;
        gz = c.z + f.oz + Math.cos(time * 0.6 + f.seed * 17) * 0.25;
        arrive = 0.3; want *= clamp(Math.hypot(gx - f.x, gz - f.z) * 1.1, 0.6, 1.9);
      } else if (k.patrol) {
        // 巡逻: the drone keeps to a slow ring of its own
        if (!f.patrolSet) {
          f.patrolSet = true; f.patrolA = rnd(0, TAU);
          f.pCx = rnd(-IN.X * 0.5, IN.X * 0.5); f.pCz = rnd(-IN.Z * 0.4, IN.Z * 0.4);
          f.pCy = rnd(k.depth[0], k.depth[1]); f.pR = rnd(1.1, 2.0);
        }
        const ringW = 0.18;                                 // 慢悠悠地兜一圈，大约半分钟
        f.patrolA += dt * ringW;
        gx = f.pCx + Math.cos(f.patrolA) * f.pR;
        gz = f.pCz + Math.sin(f.patrolA) * f.pR * 0.7;
        gy = clamp(f.pCy + Math.sin(f.patrolA * 1.3) * 0.5, k.depth[0], k.depth[1]);
        // 巡航速度跟着航线走：航线走多快它就飞多快，落后了才稍微加一点速。
        // 以前固定用 k.speed（比航线快了三四倍），它只会在目标点附近兜小圈，还会扫过环心。
        const ringV = ringW * Math.hypot(Math.sin(f.patrolA) * f.pR, Math.cos(f.patrolA) * f.pR * 0.7);
        arrive = 0.25; want = ringV * (1 + clamp(Math.hypot(gx - f.x, gz - f.z) * 1.2, 0, 0.8));
      } else {
        f.retarget -= dt;
        if (f.retarget <= 0 || Math.hypot(f.gx - f.x, f.gy - f.y, f.gz - f.z) < 0.6) pickGoal(f, hunger, env);
        gx = f.gx; gy = f.gy; gz = f.gz;
      }
      // a bonded pair drifts back together when they have drifted apart
      const pt = f.partner;
      if (pt && sane(pt) && !follow && !ld && !par && !busy(f) && Math.hypot(pt.x - f.x, pt.z - f.z) > CARE.BOND_REJOIN) { gx = lerp(gx, pt.x, 0.6); gy = lerp(gy, pt.y, 0.3); gz = lerp(gz, pt.z, 0.6); }
    }
    if (f.scootT > 0) {                                   // a stranger that was petted darts off for a moment
      f.scootT -= dt;
      gx = f.x + Math.cos(f.scootH) * 2; gz = f.z + Math.sin(f.scootH) * 2; gy = f.y; arrive = 0; front = false;
      want = Math.max(want, ks * 2.4);
    }

    // horizontal steering vector
    let dx = gx - f.x, dz = gz - f.z;
    const gd = Math.hypot(dx, dz);
    if (gd > 1e-3) { dx /= gd; dz /= gd; }
    if (arrive > 0 && gd < arrive) { dx *= gd / arrive; dz *= gd / arrive; }
    const mx = IN.X - L * 0.5, mz = IN.Z - L * 0.5;
    dx -= (smoothstep(mx - 0.9, mx + 0.3, f.x) - smoothstep(mx - 0.9, mx + 0.3, -f.x)) * 2.6;
    dz -= (smoothstep(mz - 0.9, mz + 0.3, f.z) - smoothstep(mz - 0.9, mz + 0.3, -f.z)) * (front ? 0 : 2.6);
    let floorY = k.bottom ? IN.Y0 * 0.45 + L * 0.22 : IN.Y0 + L * 0.2;
    for (const d of env.decor) {
      if (d.ghost || d.def.surface || (f.act && f.act.d === d)) continue;      // the decoration it is busy with does not push it away; 水面上的玩具不挡路
      const ox = f.x - d.x, oz = f.z - d.z, od = Math.hypot(ox, oz), reach = d.r + L * 0.45;
      if (od < reach && f.y < d.h + 0.25) {
        // 贴底鱼不会从装饰上面翻过去，所以横向让得更用力一些，只贴着缸底绕开
        const push = (1 - od / reach) * (k.bottom ? 3.4 : 2.4);
        if (od > 1e-3) { dx += (ox / od) * push; dz += (oz / od) * push; } else { dx += Math.cos(f.seed * 50) * push; dz += Math.sin(f.seed * 50) * push; }
        if (!k.bottom) floorY = Math.max(floorY, d.h + 0.2);
      }
    }
    const weak = k.school ? 0.2 : 0.34;
    for (const o of fishes) {
      if (o === f || (f.act && f.act.other === o)) continue;   // two fish playing together do not shove each other apart
      const sx = f.x - o.x, sy = f.y - o.y, sz = f.z - o.z;
      const min = (L + o.len * sizeOf(o)) * (o.sp.school ? weak : 0.34);
      const d2 = sx * sx + sy * sy + sz * sz;
      if (d2 < min * min && d2 > 1e-6) { const d = Math.sqrt(d2), w = (1 - d / min) * 1.3; dx += (sx / d) * w; dz += (sz / d) * w; }
    }

    let desired = f.heading;
    if (Math.hypot(dx, dz) > 0.05) desired = Math.atan2(dz, dx);
    if (f.joy > 0) { f.joy -= dt; f.heading += dt * 9; }
    const dh = angleDiff(desired, f.heading), maxTurn = (k.turn + 2.5 * f.excited) * dt;
    f.heading += clamp(dh, -maxTurn, maxTurn);
    f.bank = damp(f.bank, clamp((-dh / Math.max(dt, 1e-3)) * 0.09, -0.45, 0.45), 5, dt);
    f.turn = damp(f.turn, clamp((dh / Math.max(dt, 1e-3)) * 0.14, -0.7, 0.7), 6, dt);
    f.speed = damp(f.speed, want, 2, dt);
    f.x += Math.cos(f.heading) * f.speed * dt;
    f.z += Math.sin(f.heading) * f.speed * dt;
    f.x = clamp(f.x, -T.HX + L * 0.4 + 0.1, T.HX - L * 0.4 - 0.1);
    // at the front glass a long fish has to stay further back, or its snout pokes out through it
    f.z = clamp(f.z, -T.HZ + 0.25, T.HZ - 0.25 - (front ? Math.max(0, L * 0.5 - 0.25) : 0));

    // 贴底鱼的目标高度被收在缸底上方很窄的一条带里（贴底的鱼贴得紧一些，回到缸底也更快）
    const topY = k.bottom ? Math.min(floorY + 0.18, IN.Y1) : IN.Y1 - (f.target ? 0 : L * 0.15);
    const ty = clamp(gy, floorY, topY), py = f.y;
    f.y = damp(f.y, ty, f.target || k.bottom ? 2.6 : 0.8, dt);
    f.pitch = damp(f.pitch, clamp(Math.atan2(f.y - py, Math.max(f.speed * dt, 1e-4)) * 0.7, -0.55, 0.55), 6, dt);
    // 跃出水面: a real upward push, but never past the glass — the tank always holds the fish in
    if (f.jumpT > 0) {
      f.jumpT -= dt;
      f.jumpVy -= 12 * dt;
      f.y = clamp(f.y + f.jumpVy * dt, IN.Y0 + 0.05, T.WATER - 0.22);
      if (f.jumpVy < -1.2) f.jumpT = 0;
    }
    if (!Number.isFinite(f.x + f.y + f.z + f.heading + f.speed + f.pitch + f.bank)) rescue(f);

    const rel = f.speed / Math.max(ks, 0.01);
    if (k.ray) { f.phase += dt * (2.4 + rel * 2.2); f.amp = damp(f.amp, 0.55 + 0.45 * rel, 3, dt); }
    else { f.phase += dt * (k.eel ? 5 : 7) * (0.35 + rel * 0.75); f.amp = damp(f.amp, 0.05 + 0.075 * Math.min(1.6, rel), 4, dt); }
  }

  function updateJelly(f, dt, time, env) {
    const k = f.sp, ks = speedOf(k);
    f.cycle += dt * (1.5 + 0.5 * f.seed);
    const c = 0.5 + 0.5 * Math.sin(f.cycle);
    f.retarget -= dt;
    const at = env.attractor && env.attractor.active ? env.attractor : null;
    if (at) { f.gx = at.x; f.gy = at.y; f.gz = at.z; }
    else if (f.retarget <= 0 || Math.hypot(f.gx - f.x, f.gy - f.y, f.gz - f.z) < 0.5) pickGoal(f, false, env);
    let dx = f.gx - f.x, dy = f.gy - f.y, dz = f.gz - f.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    const sp = ks * (0.35 + 2.0 * c * c * c);
    f.vx = damp(f.vx, (dx / d) * sp, 1.5, dt); f.vy = damp(f.vy, (dy / d) * sp, 1.5, dt); f.vz = damp(f.vz, (dz / d) * sp, 1.5, dt);
    for (const o of env.decor) {
      if (o.ghost || o.def.surface) continue;
      const ox = f.x - o.x, oz = f.z - o.z, od = Math.hypot(ox, oz), reach = o.r + f.len * 0.5;
      if (od < reach && f.y < o.h + 0.4) { f.vx += (ox / (od || 1)) * dt * 0.6; f.vz += (oz / (od || 1)) * dt * 0.6; f.vy += dt * 0.5; }
    }
    f.x = clamp(f.x + f.vx * dt, -IN.X, IN.X); f.y = clamp(f.y + f.vy * dt, IN.Y0 + 0.6, IN.Y1 + 0.1); f.z = clamp(f.z + f.vz * dt, -IN.Z, IN.Z);
    if (f.satiety < fullAt(f)) for (const p of env.food) {
      if (p.dead) continue;
      if (Math.hypot(p.x - f.x, p.y - f.y, p.z - f.z) < 0.2 + f.len * sizeOf(f) * 0.3) { eat(f, p); break; }
    }
    if (!Number.isFinite(f.x + f.y + f.z + f.vx + f.vy + f.vz)) rescue(f);
  }

  // hunger and natural growth for one step of time
  function tickCare(f, dt) {
    f.satiety = Math.max(0, f.satiety - k_decay(f) * (f.trait.hunger || 1) * HUNGER_PER_SEC * dt * (1 - buffOf(f).hunger));
    if (f.growth < f.sp.growMax) {
      const before = stageOf(f);
      grow(f, growthRate(f) * dt);
      if (stageOf(f) !== before) { showSprite(f, 'grow', 2.2); hooks.onGrow?.(f); maybeLearnTrick(f); }
    }
  }

  // ── relationships: two fish that stay close become 伙伴
  function updateBonds(dt) {
    for (const f of fishes) {
      f.partner = f.bond ? fishes.find((o) => o.id === f.bond) || null : null;
      if (f.bond && !f.partner) f.bond = null;
    }
    // time spent close together raises the pair's 默契, which both partners share
    for (const f of fishes) {
      const p = f.partner;
      if (!p || f.id > p.id) continue;                     // each pair once
      if (Math.hypot(p.x - f.x, p.y - f.y, p.z - f.z) < BOND.RANGE * 1.5) f.bondSecs += dt;
      f.bondLv = p.bondLv = Math.min(CARE.BOND_LEVEL_MAX, Math.floor(f.bondSecs / CARE.BOND_LEVEL_SECS));
    }
    for (const f of fishes) {
      if (f.bond || floats(f.sp)) continue;
      let best = null, bd = BOND.RANGE;
      for (const o of fishes) {
        if (o === f || o.bond || floats(o.sp)) continue;
        const d = Math.hypot(o.x - f.x, o.y - f.y, o.z - f.z);
        if (d < bd) { bd = d; best = o; }
      }
      if (best) {
        if (f.bondCand !== best.id) { f.bondCand = best.id; f.bondT = 0; }
        f.bondT += dt;
        if (f.bondT >= BOND.SECS && !best.bond) {
          f.bond = best.id; best.bond = f.id; f.partner = best; best.partner = f;
          f.bondT = 0; f.bondCand = null;
          hooks.onBond?.(f, best);
        }
      } else if (f.bondT > 0) f.bondT = Math.max(0, f.bondT - dt * 0.5);
    }
  }

  // ── eggs: two adult fish that like each other and are close together lay one
  const eggs = [];
  const eggGeo = new THREE.SphereGeometry(0.1, 14, 10);
  function eggMesh(egg) {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(egg.cols[0]), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    egg.mesh = new THREE.Mesh(eggGeo, mat);
    egg.mesh.position.set(egg.x, 0.14, egg.z);
    scene.add(egg.mesh);
  }
  function layEgg(a, b) {
    const sp = Math.random() < 0.5 ? a.sp : b.sp;
    // 2.2 孟德尔遗传：子代从双亲各拿一条等位基因，卵的颜色就是它将来长成的花色
    const g = mendelGenotype(a.g, b.g, sp);
    const egg = {
      id: uid(), x: clamp((a.x + b.x) / 2, -IN.X + 0.5, IN.X - 0.5), z: clamp((a.z + b.z) / 2, -IN.Z + 0.5, IN.Z - 0.5),
      t: BREED.HATCH, pulse: 0, sp: sp.id, gen: Math.max(a.gen || 1, b.gen || 1) + 1, a: a.id, b: b.id, an: a.name, bn: b.name,
      g, cols: paletteFor(sp, g),
    };
    eggMesh(egg);
    eggs.push(egg);
    a.breedAt = b.breedAt = Date.now() + BREED.COOLDOWN * 1000;
    hooks.onEgg?.(egg, a, b);
    return egg;
  }
  function removeEgg(egg) {
    const i = eggs.indexOf(egg);
    if (i < 0) return;
    eggs.splice(i, 1);
    scene.remove(egg.mesh); egg.mesh.material.dispose();
  }
  function hatch(egg) {
    const mut = Math.random() < ECON.HATCH_MUTATION ? rollMutation().id : null;
    // a hatchling takes after one parent half the time; either way it remembers who they were
    const a = fishes.find((o) => o.id === egg.a), b = fishes.find((o) => o.id === egg.b);
    const inherit = !!(a && b && Math.random() < CARE.INHERIT_TRAIT);
    const tr = inherit ? (Math.random() < 0.5 ? a.trait.id : b.trait.id) : undefined;
    const pn = [egg.an || (a && a.name) || '', egg.bn || (b && b.name) || ''];
    // 2.0 记住爸妈的鱼 id，孵出来后好跟在它们身后（旧存档的蛋没有 a/b 就不传）
    const pi = egg.a && egg.b ? [egg.a, egg.b] : undefined;
    // 2.2 旧存档的蛋没有 g：从蛋的颜色反推花色基因，颜色仍然是蛋的颜色
    const sp = SPECIES.find((s) => s.id === egg.sp) || SPECIES[0];
    const g = parseGenotype(egg.g, sp) || (Array.isArray(egg.cols) ? genotypeFromCols(sp, egg.cols) : rollGenotype(sp));
    if (dimorphic(sp) && !g.s) g.s = sexFromId(egg.id);
    const cols = Array.isArray(egg.cols) ? egg.cols : paletteFor(sp, g);
    const baby = add(egg.sp, { x: egg.x, y: IN.Y0 + 0.6, z: egg.z, gr: 0, sat: 80, aff: 20, gen: egg.gen, g, cols, mut, tr, inherited: inherit, pn: pn[0] && pn[1] ? pn : null, pi });
    removeEgg(egg);
    hooks.onHatch?.(baby, egg);
    return baby;
  }
  function updateEggs(dt) {
    for (const e of [...eggs]) {
      e.t -= dt; e.pulse += dt;
      const s = 1 + 0.18 * Math.sin(e.pulse * 4);
      e.mesh.scale.set(s, s * 1.25, s);
      e.mesh.material.opacity = 0.55 + 0.3 * Math.sin(e.pulse * 4);
      if (e.t <= 0) hatch(e);
    }
  }
  const serializeEggs = () => eggs.map((e) => ({ id: e.id, x: +e.x.toFixed(3), z: +e.z.toFixed(3), t: Math.round(e.t), sp: e.sp, gen: e.gen, g: genotypeStr(e.g), cols: e.cols, a: e.a, b: e.b, an: e.an, bn: e.bn }));
  function loadEggs(list) {
    for (const e of [...eggs]) removeEgg(e);
    for (const o of list || []) {
      if (!SPECIES.some((s) => s.id === o.sp) || !Array.isArray(o.cols)) continue;
      const egg = { ...o, pulse: 0 };
      eggMesh(egg);
      eggs.push(egg);
    }
  }
  const canBreed = (f) => stageOf(f) === '成鱼' && f.affection >= BREED.NEED_AFFECTION && (f.breedAt || 0) <= Date.now();
  const canLead = (f) => stageOf(f) === '成鱼';
  let breedT = 3;
  function breedTick(dt) {
    breedT -= dt;
    if (breedT > 0) return;
    breedT = 4;
    if (eggs.length >= BREED.MAX_EGGS || fishes.length + eggs.length >= LIMITS.FISH) return;
    const ready = fishes.filter(canBreed);
    for (const a of ready) {
      const b = ready.find((o) => o !== a && Math.hypot(o.x - a.x, o.y - a.y, o.z - a.z) < BREED.RANGE);
      if (b) { layEgg(a, b); return; }
    }
  }
  const breedNow = () => { breedT = 0; breedTick(0); };

  function update(dt, time, env) {
    env.time = time;                                           // pickGoal 用它挑正在响的八音盒、心头好的节奏
    for (const p of env.food) p.claims = 0;
    env.chasers = 0;
    if (splashT > 0) {                                        // 水花光环散开又淡掉
      splashT -= dt;
      const k = clamp(1 - splashT / 0.85, 0, 1);
      splashRing.scale.setScalar(0.2 + k * 1.6);
      splashRing.material.opacity = Math.max(0, 0.85 * (1 - k));
      if (splashT <= 0) splashRing.visible = false;
    }
    for (const f of fishes) if (f.target) { f.target.claims++; env.chasers++; }
    for (const f of fishes) { f.leadBonus = 0; f.leadN = 0; f.waiting = false; f.puff = damp(f.puff, 0, 0.5, dt); f.napCd = Math.max(0, f.napCd - dt); f.trickCd = Math.max(0, f.trickCd - dt); }
    socialT -= dt;
    if (socialT <= 0) { socialT = rnd(LIFE.SOCIAL_EVERY[0], LIFE.SOCIAL_EVERY[1]); trySocial(); }
    // the 领航鱼 grows attached faster for every fry it leads, and waits when they fall behind
    const lead = env.leader && fishes.includes(env.leader) && canLead(env.leader) ? env.leader : null;
    if (lead) {
      let n = 0, far = false;
      for (const o of fishes) {
        if (o === lead || stageOf(o) === '成鱼') continue;
        n++;
        if (Math.hypot(o.x - lead.x, o.y - lead.y, o.z - lead.z) > CARE.LEADER_WAIT_DIST) far = true;
      }
      lead.leadN = n; lead.leadBonus = Math.min(CARE.LEADER_AFF_CAP, n * CARE.LEADER_AFF_PER_FRY); lead.waiting = far;
    }
    updateBonds(dt);
    for (const f of fishes) {
      f.led = false;
      tickCare(f, dt);
      f.flash = Math.max(0, f.flash - dt * 3.2);
      f.petCd = Math.max(0, f.petCd - dt);
      if (f.trickT > 0) { f.trickT -= dt; f.trickA += dt; if (f.trickT <= 0) { f.trickT = 0; f.retarget = 0; } }
      f.spriteT = Math.max(0, f.spriteT - dt);
      if (f.spawn < 1) f.spawn = Math.min(1, f.spawn + dt / 0.6);
      if (floats(f.sp)) updateJelly(f, dt, time, env); else updateFish(f, dt, time, env);
      place(f, dt);
    }
    breedTick(dt);
    updateEggs(dt);
  }

  // Hunger and growth for a stretch when the tank was closed, in short chunks so that a long
  // absence is not credited with growth at a satiety the fish never had.
  function offline(sec) {
    const step = 600;
    for (let t = 0; t < sec; t += step) {
      const dt = Math.min(step, sec - t);
      for (const f of fishes) tickCare(f, dt);
    }
    for (const e of [...eggs]) { e.t -= sec; if (e.t <= 0) hatch(e); }      // eggs keep incubating
  }

  // true while at least one fish would still chase food
  const anyHungry = () => fishes.some((f) => f.satiety < fullAt(f));

  const k_decay = (f) => f.sp.decay || 1;

  // nothing non-finite is ever written out: a save with a null coordinate would come back as a
  // fish that cannot be placed
  const r = (v, n, d = 0) => (Number.isFinite(v) ? +v.toFixed(n) : d);
  const sameCols = (a, b) => !!a && !!b && a.length === b.length && a.every((v, i) => String(v).toLowerCase() === String(b[i]).toLowerCase());
  const serialize = () => fishes.map((f) => ({
    id: f.id, sp: f.sp.id, name: f.name, x: r(f.x, 3), y: r(f.y, 3), z: r(f.z, 3), h: r(f.heading, 3),
    sat: r(f.satiety, 1, 72), aff: r(f.affection, 1), gr: r(f.growth, 3), born: f.born, len: r(f.len, 3, 0.6),
    tr: f.trait.id, gen: f.gen, mut: f.mut || undefined, bond: f.bond || undefined, bl: f.bondLv || undefined, pn: f.parents || undefined, ba: f.breedAt || undefined, tk: f.trick || undefined, lk: f.locked || undefined,
    fav: f.fav || undefined,
    pi: f.parentIds || undefined,
    g: genotypeStr(f.g), sd: r(f.mseed, 4),
    cols: sameCols(f.baseCols, f.sp.cols) ? undefined : f.baseCols,
  }));
  const load = (list) => { for (const o of list || []) if (SPECIES.some((s) => s.id === o.sp)) add(o.sp, { ...o, instant: true, fromSave: true }); };

  // 图鉴预览：临时拼出一条鱼（可带变异）交给主线程，用同一套着色器渲成卡片缩略图。
  // 几何体是缓存共享的，只有材质是新的，用完由调用方 dispose。
  function previewMesh(spId, mut) {
    const sp = SPECIES.find((s) => s.id === spId) || SPECIES[0];
    const mid = MUTATIONS.some((m) => m.id === mut) ? mut : null;
    const cols = mutCols(sp.cols, mid);
    const U2 = { uTime: { value: 0.9 }, uB: { value: new THREE.Color('#0b1830') } };
    // 预览的纹样种子是固定的，而且不消耗 Math.random，免得缩略图影响游戏里的随机序列
    const seed = (sp.seed * 0.137 + (mid ? (MUTATIONS.findIndex((m) => m.id === mid) + 1) * 0.173 : 0)) % 1;
    const mat = (sp.real ? makeRealMaterial : makeFishMaterial)(sp, U2, cols, mid, seed);
    mat.uniforms.uPhase.value = 0.9;
    mat.uniforms.uAmp.value = sp.eel ? 0.1 : 0.07;
    mat.uniforms.uGlow.value = 0.75;
    const mesh = new THREE.Mesh(geoBlock(sp, null).g, mat);
    mesh.frustumCulled = false;
    return { sp, mesh, mat, mut: mid };
  }

  // 2.2 鱼卡上的外观 / 基因 / 后代预测
  const appearance = (f) => (f && f.g ? appearText(f.sp, f.g) : '');
  const geneText = (f) => (f && f.g ? genesText(f.sp, f.g) : '');
  const genetics = {
    GENES, APPEAR, dimorphic, parseGenotype, genotypeStr, defaultGenotype, rollGenotype, rollGenotypeFrom, mendelGenotype,
    phenotypeOf, phenotype: phenotypeOf, shapeOf, patIdFor, patternApplies, genotypeFromCols, paletteFor, allelePalette,
    appearText, genesText, breedPreview, sexFromId, prngFromSeed,
  };

  return { fishes, eggs, add, remove, clear, update, pet, serialize, load, serializeEggs, loadEggs, layEgg, breedNow, canBreed, canLead, showSprite, offline, anyHungry, greet, trySocial, startCuddle, startNap, startDecorUse, startLure, startTrick, cheer, previewMesh, speedOf, pickTrait, rescues: () => rescued, mended: () => mended, setTankHeight, appearance, geneText, breedPreview, genetics };
}
