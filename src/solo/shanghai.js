// 叠叠消（上海麻将）。状态是普通数据，可以直接存档。
import { KINDS, makeRng, matchKey, shuffle } from '../engine/tiles.js';
import { LAYOUTS } from './layouts.js';

const overlap = (a, b) => Math.abs(a.x - b.x) < 0.99 && Math.abs(a.y - b.y) < 0.99;

/** 上面没压牌，且左右至少一侧空着 */
export function isFree(tile, tiles) {
  let left = false;
  let right = false;
  for (const o of tiles) {
    if (o === tile) continue;
    if (o.z > tile.z && overlap(o, tile)) return false;
    if (o.z === tile.z && Math.abs(o.y - tile.y) < 0.99) {
      if (Math.abs(o.x - tile.x + 1) < 0.01) left = true;
      if (Math.abs(o.x - tile.x - 1) < 0.01) right = true;
    }
    if (left && right) return false;
  }
  return true;
}

/** 够用的对子：每种牌四张成两对，四季和四君子各两对 */
function pickPairs(count, rng) {
  const groups = Array.from({ length: KINDS }, (_, k) => [[k, k], [k, k]]);
  groups.push(...[34, 38].map((base) => { const f = shuffle([0, 1, 2, 3], rng).map((i) => base + i); return [[f[0], f[1]], [f[2], f[3]]]; }));
  return shuffle(groups, rng).flat().slice(0, count);
}

/**
 * 倒着摆牌：在完整牌山上反复取走两张可拿的，取走的顺序就是一种解法，再给每一步发一对牌。
 * 所以结果一定能拆完。位置本身无解（如两张竖叠）时返回 null。
 */
export function dealSolvable(cells, pairs, rng) {
  for (let attempt = 0; attempt < 60; attempt++) {
    let rest = cells.map(([x, y, z], i) => ({ i, x, y, z }));
    const kinds = new Array(cells.length);
    const deck = shuffle(pairs.slice(), rng);
    while (rest.length) {
      const free = rest.filter((t) => isFree(t, rest));
      if (free.length < 2) break;
      // 偏向先拿高处，避免最后剩下竖叠的一摞
      const weighted = shuffle(free, rng).sort((a, b) => (b.z - a.z) * 0.6 + (rng() - 0.5) * 2);
      const [a, b] = weighted;
      [kinds[a.i], kinds[b.i]] = deck.pop();
      rest = rest.filter((t) => t !== a && t !== b);
    }
    if (!rest.length) return kinds;
  }
  return null;
}

export class Shanghai {
  /** @param {{level?:number, seed?:number, daily?:string}} o daily 为日期时按日期定牌 */
  constructor({ level = 0, seed = Math.floor(Math.random() * 2 ** 32), daily = null } = {}) {
    if (daily) {
      seed = [...daily].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
      level = 3 + (seed % (LAYOUTS.length - 3));
    }
    const rng = makeRng(seed);
    const { cells } = LAYOUTS[level];
    const kinds = dealSolvable(cells, pickPairs(cells.length / 2, rng), rng);
    this.mode = 'shanghai';
    this.level = level;
    this.seed = seed;
    this.daily = daily;
    this.tiles = cells.map(([x, y, z], id) => ({ id, x, y, z, kind: kinds[id] }));
    this.gone = []; // 消掉的对子，后进先出，用于撤回
    this.aids = 0; // 用过几次提示和洗牌
    this.seconds = 0;
    this.shuffles = 0;
  }

  static restore(data) { return Object.assign(Object.create(Shanghai.prototype), data); }

  get name() { return LAYOUTS[this.level].name; }
  get won() { return this.tiles.length === 0; }
  isFree(id) { const t = this.tiles.find((o) => o.id === id); return !!t && isFree(t, this.tiles); }

  /** 现在能消的全部对子 */
  moves() {
    const free = this.tiles.filter((t) => isFree(t, this.tiles));
    const out = [];
    free.forEach((a, i) => free.slice(i + 1).forEach((b) => { if (matchKey(a.kind) === matchKey(b.kind)) out.push([a.id, b.id]); }));
    return out;
  }

  /** 消一对；不能消返回 false */
  match(a, b) {
    const [s, t] = [a, b].map((id) => this.tiles.find((o) => o.id === id));
    if (!s || !t || s === t || matchKey(s.kind) !== matchKey(t.kind)) return false;
    if (!isFree(s, this.tiles) || !isFree(t, this.tiles)) return false;
    this.tiles = this.tiles.filter((o) => o !== s && o !== t);
    this.gone.push([s, t]);
    return true;
  }

  undo() {
    const pair = this.gone.pop();
    if (pair) this.tiles.push(...pair);
    return !!pair;
  }

  /** 提示一对：优先能解开更多新牌的 */
  hint() {
    const before = this.tiles.filter((t) => isFree(t, this.tiles)).length;
    let best = null;
    for (const [a, b] of this.moves()) {
      const rest = this.tiles.filter((t) => t.id !== a && t.id !== b);
      const gain = rest.filter((t) => isFree(t, rest)).length - before;
      if (!best || gain > best.gain) best = { pair: [a, b], gain };
    }
    if (best) this.aids++;
    return best?.pair ?? null;
  }

  /** 剩余的牌重新发，仍保证有解；剩下的形状无解时改摊平 */
  shuffle() {
    this.shuffles++;
    this.aids++;
    const rng = makeRng(this.seed + this.shuffles * 104729);
    const byKey = new Map();
    for (const t of this.tiles) byKey.set(matchKey(t.kind), [...(byKey.get(matchKey(t.kind)) ?? []), t.kind]);
    const pairs = [...byKey.values()].flatMap((ks) => Array.from({ length: ks.length / 2 }, (_, i) => [ks[2 * i], ks[2 * i + 1]]));
    let kinds = dealSolvable(this.tiles.map((t) => [t.x, t.y, t.z]), pairs, rng);
    if (!kinds) {
      const n = this.tiles.length;
      const w = Math.min(8, Math.ceil(Math.sqrt(n)) + 1);
      const mid = (axis, size) => { // 摆在桌子中央
        const v = LAYOUTS[this.level].cells.map((c) => c[axis]);
        return (Math.min(...v) + Math.max(...v) - size + 1) / 2;
      };
      const x0 = mid(0, Math.min(n, w));
      const y0 = mid(1, Math.ceil(n / w));
      this.tiles.forEach((t, i) => { t.x = x0 + (i % w); t.y = y0 + Math.floor(i / w); t.z = 0; });
      kinds = dealSolvable(this.tiles.map((t) => [t.x, t.y, t.z]), pairs, rng);
      this.gone = []; // 位置变了，之前的撤回记录作废
    }
    this.tiles.forEach((t, i) => { t.kind = kinds[i]; });
  }

  get stars() { return this.aids === 0 ? 3 : this.aids === 1 ? 2 : 1; }
}

export const today = (d = new Date()) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
