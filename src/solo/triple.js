// 三张收：从层叠的牌堆里点牌进槽，三张相同消除，七格装满算输。
import { KINDS, makeRng, shuffle } from '../engine/tiles.js';

export const SLOTS = 7;
export const TRIPLE_LEVELS = 20;
export const TRIPLE_COLS = 7;

const covers = (a, b) => a.z > b.z && Math.abs(a.x - b.x) < 0.99 && Math.abs(a.y - b.y) < 0.99;
export const isOpen = (tile, tiles) => !tiles.some((o) => covers(o, tile));

/** 关卡难度：张数、花样、层数逐关增加 */
export const tripleSpec = (level) => ({
  tiles: Math.min(150, 27 + level * 9 - (level > 9 ? (level - 9) * 3 : 0)),
  kinds: Math.min(20, 5 + level),
  layers: Math.min(7, 3 + Math.floor(level / 3)),
  rows: Math.min(7, 5 + Math.floor(level / 4)),
});

/** 左右对称地铺位置，奇偶层错开半格，越靠中间越密 */
function place({ tiles: count, layers, rows: height }, rng) {
  const cells = [];
  const perLayer = Math.ceil(count / layers);
  for (let z = 0; cells.length < count; z++) {
    const half = z % 2 ? 0.5 : 0;
    const w = TRIPLE_COLS - (z % 2);
    const h = height - (z % 2);
    const side = Math.ceil(w / 2);
    const spots = Array.from({ length: h * side }, (_, i) => {
      const x = i % side;
      const y = Math.floor(i / side);
      return [x, y, Math.hypot((x - (w - 1) / 2) * 0.8, y - (h - 1) / 2) + rng() * 2.4];
    }).sort((a, b) => a[2] - b[2]);
    let n = 0;
    for (const [cx, cy] of spots) {
      if (n >= perLayer || cells.length >= count) break;
      for (const x of new Set([cx, w - 1 - cx])) {
        if (cells.length < count) { cells.push([x + half, cy + half, z]); n++; }
      }
    }
  }
  return cells;
}

/**
 * 按能通关的取牌顺序发牌：同时最多凑两组，因此照着取，槽里不会超过五张。
 * open 是已经在槽里、还没凑齐的花样 [{kind, need}]，先把它们补齐。
 */
function assign(cells, triples, rng, open = []) {
  const kinds = new Array(cells.length);
  let rest = cells.map(([x, y, z], i) => ({ i, x, y, z }));
  const first = open.slice().sort((a, b) => a.need - b.need);
  const queue = triples.slice();
  const active = [];
  while (rest.length) {
    if (first.length) { if (!active.length) active.push(first.shift()); }
    else while (active.length < 2 && queue.length) active.push({ kind: queue.pop(), need: 3 });
    const group = active[Math.floor(rng() * active.length)];
    const free = rest.filter((t) => isOpen(t, rest));
    const pick = free[Math.floor(rng() * free.length)];
    kinds[pick.i] = group.kind;
    rest = rest.filter((t) => t !== pick);
    if (--group.need === 0) active.splice(active.indexOf(group), 1);
  }
  return kinds;
}

export class Triple {
  constructor({ level = 0, seed = Math.floor(Math.random() * 2 ** 32) } = {}) {
    const rng = makeRng(seed);
    const spec = tripleSpec(level);
    const cells = place(spec, rng);
    const pool = shuffle(Array.from({ length: KINDS }, (_, k) => k), rng).slice(0, spec.kinds);
    const triples = shuffle(Array.from({ length: spec.tiles / 3 }, (_, i) => pool[i % pool.length]), rng);
    const kinds = assign(cells, triples, rng);
    this.mode = 'triple';
    this.level = level;
    this.seed = seed;
    this.tiles = cells.map(([x, y, z], id) => ({ id, x, y, z, kind: kinds[id] }));
    this.slot = []; // 槽里的牌，同花样挨在一起
    this.aside = []; // 移出的牌，随时可取
    this.picked = []; // 取牌顺序，撤回用
    this.tools = { undo: 1, out: 1, shuffle: 1 };
    this.seconds = 0;
    this.shuffles = 0;
  }

  static restore(data) { return Object.assign(Object.create(Triple.prototype), data); }

  get won() { return !this.tiles.length && !this.slot.length && !this.aside.length; }
  get lost() { return this.slot.length >= SLOTS; }
  get total() { return tripleSpec(this.level).tiles; }

  /** 点一张。返回 null 表示不能点，否则返回 { tile, cleared } */
  pick(id) {
    if (this.lost) return null;
    let tile = this.aside.find((t) => t.id === id);
    if (tile) this.aside = this.aside.filter((t) => t !== tile);
    else {
      tile = this.tiles.find((t) => t.id === id);
      if (!tile || !isOpen(tile, this.tiles)) return null;
      this.tiles = this.tiles.filter((t) => t !== tile);
    }
    const at = this.slot.findLastIndex((t) => t.kind === tile.kind);
    this.slot.splice(at < 0 ? this.slot.length : at + 1, 0, tile);
    const same = this.slot.filter((t) => t.kind === tile.kind);
    if (same.length < 3) { this.picked.push(tile.id); return { tile, cleared: null }; }
    this.slot = this.slot.filter((t) => t.kind !== tile.kind);
    this.picked = this.picked.filter((p) => !same.some((t) => t.id === p));
    return { tile, cleared: same };
  }

  undo() {
    const id = this.picked.at(-1);
    const tile = this.slot.find((t) => t.id === id);
    if (!this.tools.undo || !tile) return false;
    this.tools.undo--;
    this.picked.pop();
    this.slot = this.slot.filter((t) => t !== tile);
    this.tiles.push(tile);
    return true;
  }

  moveOut() {
    if (!this.tools.out || !this.slot.length) return false;
    this.tools.out--;
    const out = this.slot.splice(0, 3);
    this.aside.push(...out);
    this.picked = this.picked.filter((p) => !out.some((t) => t.id === p));
    return true;
  }

  shuffle() {
    if (!this.tools.shuffle || !this.tiles.length) return false;
    this.tools.shuffle--;
    this.shuffles++;
    const rng = makeRng(this.seed + this.shuffles * 104729);
    const held = new Map();
    for (const t of [...this.slot, ...this.aside]) held.set(t.kind, (held.get(t.kind) ?? 0) + 1);
    const count = new Map();
    for (const t of this.tiles) count.set(t.kind, (count.get(t.kind) ?? 0) + 1);
    const open = [];
    const triples = [];
    for (const [kind, n] of count) {
      const need = (3 - ((held.get(kind) ?? 0) % 3)) % 3;
      if (need) open.push({ kind, need });
      for (let i = 0; i < (n - need) / 3; i++) triples.push(kind);
    }
    const kinds = assign(this.tiles.map((t) => [t.x, t.y, t.z]), shuffle(triples, rng), rng, open);
    this.tiles.forEach((t, i) => { t.kind = kinds[i]; });
    return true;
  }

  /** 三件道具都没用是三星 */
  get stars() { return Math.max(1, this.tools.undo + this.tools.out + this.tools.shuffle); }
}
