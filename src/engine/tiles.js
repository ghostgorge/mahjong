// 牌的编号：每张牌有唯一 id 0..135，kind = id >> 2 得到 34 种牌面。
// kind：0-8 一至九万，9-17 一至九筒，18-26 一至九条，27-30 东南西北，31-33 中发白。

export const KINDS = 34;
export const TILE_COUNT = 136;
export const [EAST, SOUTH, WEST, NORTH, ZHONG, FA, BAI] = [27, 28, 29, 30, 31, 32, 33];
export const WIND_NAMES = ['东', '南', '西', '北'];

const NUMERALS = '一二三四五六七八九';
const SUITS = '万筒条';
const HONORS = '东南西北中发白';

export const kindOf = (id) => id >> 2;
/** 0 万，1 筒，2 条，3 字 */
export const suitOf = (kind) => (kind < 27 ? Math.floor(kind / 9) : 3);
/** 数牌 1..9；字牌 1..7 */
export const rankOf = (kind) => (kind < 27 ? (kind % 9) + 1 : kind - 26);
export const isHonor = (kind) => kind >= 27;
export const isDragon = (kind) => kind >= ZHONG;
export const isYaochu = (kind) => kind >= 27 || kind % 9 === 0 || kind % 9 === 8;

export const YAOCHU = Array.from({ length: KINDS }, (_, k) => k).filter(isYaochu);

/** 花牌只在单人玩法里出现：34-37 春夏秋冬，38-41 梅兰竹菊 */
export const FLOWERS = '春夏秋冬梅兰竹菊';
export const ALL_FACES = KINDS + FLOWERS.length;

export const nameOf = (kind) =>
  kind < 27 ? NUMERALS[kind % 9] + SUITS[suitOf(kind)] : kind < KINDS ? HONORS[kind - 27] : FLOWERS[kind - KINDS];

/** 单人玩法里能否配对：四季互配，四君子互配，其余要完全相同 */
export const matchKey = (kind) => (kind < KINDS ? kind : kind < KINDS + 4 ? KINDS : KINDS + 4);

export function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function toCounts(ids) {
  const c = new Array(KINDS).fill(0);
  for (const id of ids) c[kindOf(id)]++;
  return c;
}

/** 一副副露占用的牌面。吃的 kind 记最小的那张。 */
export const meldKinds = (m) =>
  m.type === 'chi' ? [m.kind, m.kind + 1, m.kind + 2]
    : m.type === 'peng' ? [m.kind, m.kind, m.kind]
      : [m.kind, m.kind, m.kind, m.kind];

export const isKong = (m) => m.type === 'angang' || m.type === 'minggang' || m.type === 'bugang';
/** 暗杠不破门清 */
export const isMenqing = (melds) => melds.every((m) => m.type === 'angang');

/** 测试和调试用的速记："123m456p99s1z" → kind 数组（m 万 p 筒 s 条 z 字） */
export function parseKinds(text) {
  const out = [];
  for (const [, digits, suit] of text.replace(/\s/g, '').matchAll(/(\d+)([mpsz])/g)) {
    for (const d of digits) out.push('mpsz'.indexOf(suit) * 9 + Number(d) - 1);
  }
  return out;
}

export function countsOf(kinds) {
  const c = new Array(KINDS).fill(0);
  for (const k of kinds) c[k]++;
  return c;
}

/** 可复现的随机数（mulberry32） */
export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 洗好的牌墙。inPlay 决定哪些牌面参与，默认全部。 */
export function shuffledWall(rng, inPlay = () => true) {
  const wall = Array.from({ length: TILE_COUNT }, (_, i) => i).filter((id) => inPlay(kindOf(id)));
  return shuffle(wall, rng);
}
