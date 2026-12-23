// 向听数：还差几张有效牌才听牌。听牌为 0，已胡为 -1。
// 各函数的 wild 参数是癞子的牌面（没有则为 -1），癞子可以顶任何一张牌。
import { YAOCHU } from './tiles.js';

// 每门花色单独拆解后缓存。结果是长度 10 的数组：
// best[p * 5 + m] = 在拆出 m 组面子、p 个将时，最多还能拆出几个搭子；拆不出为 -1。
const numberCache = new Map();
const honorCache = new Map();

function solveSuit(c, size, best) {
  const chow = size === 9;
  const walk = (i, m, t, p) => {
    while (i < size && c[i] === 0) i++;
    if (i === size) {
      const at = p * 5 + m;
      if (t > best[at]) best[at] = t;
      return;
    }
    const a = c[i];
    const b = chow && i + 1 < size ? c[i + 1] : 0;
    const d = chow && i + 2 < size ? c[i + 2] : 0;
    if (a >= 3 && m < 4) { c[i] -= 3; walk(i, m + 1, t, p); c[i] += 3; }
    if (b && d && m < 4) { c[i]--; c[i + 1]--; c[i + 2]--; walk(i, m + 1, t, p); c[i]++; c[i + 1]++; c[i + 2]++; }
    if (a >= 2) {
      c[i] -= 2;
      if (!p) walk(i, m, t, 1);
      walk(i, m, t + 1, p);
      c[i] += 2;
    }
    if (b) { c[i]--; c[i + 1]--; walk(i, m, t + 1, p); c[i]++; c[i + 1]++; }
    if (d) { c[i]--; c[i + 2]--; walk(i, m, t + 1, p); c[i]++; c[i + 2]++; }
    // 这张当孤张
    c[i]--; walk(i, m, t, p); c[i]++;
  };
  walk(0, 0, 0, 0);
}

function suitBlocks(counts, from, size) {
  let key = 0;
  for (let i = 0; i < size; i++) key = key * 5 + counts[from + i];
  const cache = size === 9 ? numberCache : honorCache;
  let best = cache.get(key);
  if (!best) {
    best = new Int8Array(10).fill(-1);
    solveSuit(counts.slice(from, from + size), size, best);
    cache.set(key, best);
  }
  return best;
}

/** 取出癞子：返回去掉癞子后的计数和癞子张数 */
function splitWild(counts, wild) {
  if (wild < 0 || !counts[wild]) return [counts, 0];
  const c = counts.slice();
  c[wild] = 0;
  return [c, counts[wild]];
}

/** 普通型向听数。meldCount 是已副露（含暗杠）的面子数。 */
export function shantenStandard(hand, meldCount = 0, wild = -1) {
  const [counts, wilds] = splitWild(hand, wild);
  const need = 4 - meldCount;
  let acc = suitBlocks(counts, 0, 9);
  for (const [from, size] of [[9, 9], [18, 9], [27, 7]]) {
    const next = suitBlocks(counts, from, size);
    const merged = new Int8Array(10).fill(-1);
    for (let p = 0; p < 2; p++) for (let m = 0; m < 5; m++) {
      const t = acc[p * 5 + m];
      if (t < 0) continue;
      for (let q = 0; q + p < 2; q++) for (let n = 0; n + m < 5; n++) {
        const u = next[q * 5 + n];
        if (u < 0) continue;
        const at = (p + q) * 5 + m + n;
        if (t + u > merged[at]) merged[at] = t + u;
      }
    }
    acc = merged;
  }
  let best = 8;
  for (let p = 0; p < 2; p++) for (let m = 0; m <= need; m++) {
    const t = acc[p * 5 + m];
    if (t < 0) continue;
    const s = 2 * need - 2 * m - Math.min(t, need - m) - p;
    if (s < best) best = s;
  }
  // 手里可用的牌本来就不够时（例如只看一门花色），缺多少张至少差多少步。
  let have = 0;
  for (const n of counts) have += n;
  return Math.max(best, 13 - 3 * meldCount - have) - wilds;
}

/** 七对。四张相同算两个对子（龙七对）。 */
export function shantenPairs(hand, wild = -1) {
  const [counts, wilds] = splitWild(hand, wild);
  let pairs = 0;
  let singles = 0;
  for (const n of counts) { pairs += n >> 1; singles += n & 1; }
  const lack = 7 - pairs;
  // 单张补一张成对；单张不够时，每对要补两张
  return Math.max(lack, 2 * lack - singles) - 1 - wilds;
}

/** 十三幺 */
export function shantenOrphans(counts) {
  let kinds = 0;
  let pair = 0;
  for (const k of YAOCHU) {
    if (counts[k]) kinds++;
    if (counts[k] >= 2) pair = 1;
  }
  return 13 - kinds - pair;
}

/** 碰碰胡：只允许刻子加一对将 */
export function shantenPungs(hand, meldCount = 0, wild = -1) {
  const [counts, wilds] = splitWild(hand, wild);
  let have = 0;
  let triples = 0;
  let pairs = 0;
  for (const n of counts) {
    have += n;
    if (n >= 3) triples++;
    else if (n === 2) pairs++;
  }
  const need = 4 - meldCount;
  const sets = Math.min(need, triples);
  const rest = need - sets;
  const steps = 2 * rest - Math.min(rest + 1, pairs + triples - sets);
  return Math.max(steps, 13 - 3 * meldCount - have) - wilds;
}

export function shanten(counts, meldCount = 0, wild = -1) {
  const s = shantenStandard(counts, meldCount, wild);
  if (meldCount) return s;
  const p = Math.min(s, shantenPairs(counts, wild));
  return wild < 0 ? Math.min(p, shantenOrphans(counts)) : p;
}

export const isWin = (counts, meldCount = 0, wild = -1) => shanten(counts, meldCount, wild) === -1;

/** 听哪些牌。自己已持有四张的牌不算。counts 为 13 张状态。 */
export function waitsOf(counts, melds = [], wild = -1) {
  const out = [];
  if (shanten(counts, melds.length, wild) !== 0) return out;
  const c = counts.slice();
  for (let k = 0; k < c.length; k++) {
    if (c[k] >= 4) continue;
    c[k]++;
    if (isWin(c, melds.length, wild)) out.push(k);
    c[k]--;
  }
  return out;
}
