// 连连看：两张相同的牌用不超过两个拐角的线相连就能消除，部分关卡消除后牌会移动。
import { ALL_FACES, makeRng, shuffle } from '../engine/tiles.js';

export const FLOWS = {
  still: '不动', down: '向下落', up: '向上升', left: '向左靠', right: '向右靠', center: '向中间收',
};
// size 是竖屏的 [列, 行]，wide 是横屏的
export const LINK_LEVELS = [
  { flow: 'still', size: [6, 6], wide: [9, 4], kinds: 9, time: 110 },
  { flow: 'down', size: [6, 6], wide: [9, 4], kinds: 9, time: 110 },
  { flow: 'still', size: [6, 8], wide: [8, 6], kinds: 12, time: 130 },
  { flow: 'left', size: [6, 8], wide: [8, 6], kinds: 12, time: 130 },
  { flow: 'down', size: [6, 8], wide: [8, 6], kinds: 14, time: 125 },
  { flow: 'up', size: [7, 8], wide: [8, 7], kinds: 14, time: 140 },
  { flow: 'center', size: [7, 8], wide: [8, 7], kinds: 16, time: 140 },
  { flow: 'down', size: [8, 9], wide: [12, 6], kinds: 18, time: 165 },
  { flow: 'right', size: [8, 9], wide: [12, 6], kinds: 20, time: 160 },
  { flow: 'still', size: [8, 9], wide: [12, 6], kinds: 24, time: 155 },
  { flow: 'center', size: [8, 10], wide: [10, 8], kinds: 26, time: 170 },
  { flow: 'down', size: [8, 10], wide: [10, 8], kinds: 30, time: 160 },
];

export class Link {
  constructor({ level = 0, wide = true, seed = Math.floor(Math.random() * 2 ** 32) } = {}) {
    const spec = LINK_LEVELS[level];
    const rng = makeRng(seed);
    [this.cols, this.rows] = wide ? spec.wide : spec.size;
    this.mode = 'link';
    this.level = level;
    this.seed = seed;
    this.time = spec.time;
    this.limit = spec.time;
    this.score = 0;
    this.combo = 0;
    this.tools = { hint: 3, shuffle: 3 };
    this.shuffles = 0;
    const pool = shuffle(Array.from({ length: ALL_FACES }, (_, k) => k), rng).slice(0, spec.kinds);
    const pairs = Array.from({ length: (this.cols * this.rows) / 2 }, (_, i) => pool[i % pool.length]);
    const kinds = shuffle(pairs.flatMap((k) => [k, k]), rng);
    /** 每格是 { id, kind } 或 null，按行存 */
    this.cells = kinds.map((kind, id) => ({ id, kind }));
    this.settle();
  }

  static restore(data) { return Object.assign(Object.create(Link.prototype), data); }

  get flow() { return LINK_LEVELS[this.level].flow; }
  get left() { return this.cells.filter(Boolean).length; }
  get won() { return this.left === 0; }
  get lost() { return this.time <= 0 && !this.won; }
  at(x, y) { return x >= 0 && y >= 0 && x < this.cols && y < this.rows ? this.cells[y * this.cols + x] : null; }
  find(id) {
    const i = this.cells.findIndex((c) => c?.id === id);
    return i < 0 ? null : { x: i % this.cols, y: Math.floor(i / this.cols) };
  }

  /** 两格之间的连线：返回拐点（含首尾），连不上返回 null。可以走到外面一圈。 */
  path(a, b) {
    const clear = (x1, y1, x2, y2) => { // 两点间（不含端点）没有牌
      const dx = Math.sign(x2 - x1);
      const dy = Math.sign(y2 - y1);
      for (let x = x1 + dx, y = y1 + dy; x !== x2 || y !== y2; x += dx, y += dy) if (this.at(x, y)) return false;
      return true;
    };
    const empty = (x, y) => (x === a.x && y === a.y) || (x === b.x && y === b.y) || !this.at(x, y);
    let best = null;
    const offer = (points) => {
      const line = points.filter((p, i) => !i || p.x !== points[i - 1].x || p.y !== points[i - 1].y);
      const length = line.slice(1).reduce((s, p, i) => s + Math.abs(p.x - line[i].x) + Math.abs(p.y - line[i].y), 0);
      if (!best || line.length < best.line.length || (line.length === best.line.length && length < best.length)) best = { line, length };
    };
    const seg = (p, q) => (p.x === q.x && p.y === q.y) || clear(p.x, p.y, q.x, q.y);
    for (let x = -1; x <= this.cols; x++) {
      const [p, q] = [{ x, y: a.y }, { x, y: b.y }];
      if (empty(p.x, p.y) && empty(q.x, q.y) && seg(a, p) && seg(p, q) && seg(q, b)) offer([a, p, q, b]);
    }
    for (let y = -1; y <= this.rows; y++) {
      const [p, q] = [{ x: a.x, y }, { x: b.x, y }];
      if (empty(p.x, p.y) && empty(q.x, q.y) && seg(a, p) && seg(p, q) && seg(q, b)) offer([a, p, q, b]);
    }
    return best?.line ?? null;
  }

  /** 找一对能消的 */
  findMove() {
    const byKind = new Map();
    this.cells.forEach((c, i) => {
      if (c) byKind.set(c.kind, [...(byKind.get(c.kind) ?? []), { id: c.id, x: i % this.cols, y: Math.floor(i / this.cols) }]);
    });
    for (const list of byKind.values()) {
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        if (this.path(list[i], list[j])) return [list[i].id, list[j].id];
      }
    }
    return null;
  }

  /** 消一对。返回连线；不能消返回 null。quick 表示紧接着上一次，算连击。 */
  match(idA, idB, quick = false) {
    const a = this.find(idA);
    const b = this.find(idB);
    if (!a || !b || idA === idB || this.at(a.x, a.y).kind !== this.at(b.x, b.y).kind) return null;
    const line = this.path(a, b);
    if (!line) return null;
    this.cells[a.y * this.cols + a.x] = null;
    this.cells[b.y * this.cols + b.x] = null;
    this.combo = quick ? this.combo + 1 : 1;
    this.score += 10 + 5 * Math.min(this.combo - 1, 10);
    this.time = Math.min(this.limit, this.time + 1.5);
    this.applyFlow();
    this.settle();
    return line;
  }

  /** 消除后按本关的方向移动 */
  applyFlow() {
    const { cols, rows, flow } = this;
    const pack = (line, toEnd) => {
      const kept = line.filter(Boolean);
      const gap = new Array(line.length - kept.length).fill(null);
      return toEnd ? [...gap, ...kept] : [...kept, ...gap];
    };
    if (flow === 'down' || flow === 'up') {
      for (let x = 0; x < cols; x++) {
        const line = pack(Array.from({ length: rows }, (_, y) => this.cells[y * cols + x]), flow === 'down');
        line.forEach((c, y) => { this.cells[y * cols + x] = c; });
      }
    } else if (flow !== 'still') {
      const mid = Math.floor(cols / 2);
      for (let y = 0; y < rows; y++) {
        const row = this.cells.slice(y * cols, (y + 1) * cols);
        const line = flow === 'center' ? [...pack(row.slice(0, mid), true), ...pack(row.slice(mid), false)] : pack(row, flow === 'right');
        line.forEach((c, x) => { this.cells[y * cols + x] = c; });
      }
    }
  }

  /** 没有可消的就重排，直到有为止 */
  settle() {
    this.reshuffled = false;
    for (let i = 0; !this.won && !this.findMove(); i++) {
      this.rearrange();
      this.reshuffled = true;
      if (i > 200) throw new Error('重排失败');
    }
  }

  rearrange() {
    this.shuffles++;
    const rng = makeRng(this.seed + this.shuffles * 104729);
    const spots = this.cells.flatMap((c, i) => (c ? [i] : []));
    const tiles = shuffle(spots.map((i) => this.cells[i]), rng);
    spots.forEach((i, n) => { this.cells[i] = tiles[n]; });
  }

  hint() {
    if (!this.tools.hint) return null;
    this.tools.hint--;
    return this.findMove();
  }

  shuffle() {
    if (!this.tools.shuffle) return false;
    this.tools.shuffle--;
    this.rearrange();
    this.settle();
    return true;
  }

  get stars() { const r = this.time / this.limit; return r > 0.5 ? 3 : r > 0.25 ? 2 : 1; }
}
