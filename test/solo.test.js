import test from 'node:test';
import assert from 'node:assert/strict';
import { countsOf, makeRng, matchKey, parseKinds } from '../src/engine/tiles.js';
import { shanten } from '../src/engine/shanten.js';
import { scoreHand } from '../src/engine/score.js';
import { LAYOUTS } from '../src/solo/layouts.js';
import { Shanghai, dealSolvable, isFree, today } from '../src/solo/shanghai.js';
import { SLOTS, TRIPLE_LEVELS, Triple, isOpen, tripleSpec } from '../src/solo/triple.js';
import { LINK_LEVELS, Link } from '../src/solo/link.js';
import { GALLERY, QUIZ_LENGTH, discardQuestion, galleryHand, rateDiscards, waitsQuestion } from '../src/solo/quiz.js';

/** 随机拆解，多试几次；能拆完说明确实有解 */
function solve(tiles, tries, rng) {
  for (let t = 0; t < tries; t++) {
    let rest = tiles.slice();
    for (;;) {
      const free = rest.filter((x) => isFree(x, rest));
      const pairs = [];
      free.forEach((a, i) => free.slice(i + 1).forEach((b) => { if (matchKey(a.kind) === matchKey(b.kind)) pairs.push([a, b]); }));
      if (!pairs.length) break;
      pairs.sort((p, q) => q[0].z + q[1].z - p[0].z - p[1].z + (rng() - 0.5) * 3);
      rest = rest.filter((x) => !pairs[0].includes(x));
    }
    if (!rest.length) return true;
  }
  return false;
}

test('叠叠消：牌山张数为偶数、不重叠、不悬空', () => {
  for (const { name, cells } of LAYOUTS) {
    assert.equal(cells.length % 2, 0, name);
    assert.ok(cells.length <= 144, name);
    assert.equal(new Set(cells.map(String)).size, cells.length, name);
    for (const [x, y, z] of cells) {
      assert.ok(!cells.some((o) => o[2] === z && (o[0] !== x || o[1] !== y) && Math.abs(o[0] - x) < 0.99 && Math.abs(o[1] - y) < 0.99), `${name} 同层重叠`);
      if (z) assert.ok(cells.some((o) => o[2] === z - 1 && Math.abs(o[0] - x) < 0.99 && Math.abs(o[1] - y) < 0.99), `${name} 悬空`);
    }
  }
  assert.equal(LAYOUTS.at(-1).cells.length, 144);
});

test('叠叠消：每一关都摆得出，独立求解器能拆完', () => {
  const rng = makeRng(1);
  LAYOUTS.forEach(({ name }, level) => {
    for (let seed = 0; seed < 3; seed++) {
      const g = new Shanghai({ level, seed });
      const count = new Map();
      for (const t of g.tiles) count.set(matchKey(t.kind), (count.get(matchKey(t.kind)) ?? 0) + 1);
      for (const [k, n] of count) assert.ok(n % 2 === 0 && n <= 4, `${name} ${k} ${n}`);
    }
    assert.ok(solve(new Shanghai({ level, seed: 9 }).tiles, 1500, rng), name);
  });
});

test('叠叠消：配对、撤回、提示、洗牌、存档', () => {
  let g = new Shanghai({ level: 3, seed: 5 });
  const total = g.tiles.length;
  const [a, b] = g.moves()[0];
  assert.equal(g.match(a, a), false);
  assert.ok(g.match(a, b));
  assert.equal(g.tiles.length, total - 2);
  assert.ok(g.undo());
  assert.equal(g.tiles.length, total);
  assert.equal(g.stars, 3);
  const buried = g.tiles.find((t) => !g.isFree(t.id));
  const twin = g.tiles.find((t) => t !== buried && matchKey(t.kind) === matchKey(buried.kind));
  assert.equal(g.match(buried.id, twin.id), false, '压住的不能拿');
  g = Shanghai.restore(JSON.parse(JSON.stringify(g)));
  // 一路按提示走，走不动就洗牌，最终一定能清空
  for (let i = 0; !g.won; i++) {
    assert.ok(i < 400);
    const h = g.hint();
    if (h) assert.ok(g.match(...h)); else g.shuffle();
  }
  assert.equal(g.stars, 1);
});

test('叠叠消：只剩竖叠的一摞时，洗牌会摊平', () => {
  const g = new Shanghai({ level: 0, seed: 1 });
  g.tiles = [{ id: 0, x: 0, y: 0, z: 0, kind: 3 }, { id: 1, x: 0, y: 0, z: 1, kind: 3 }];
  assert.equal(g.moves().length, 0);
  assert.equal(dealSolvable([[0, 0, 0], [0, 0, 1]], [[3, 3]], makeRng(1)), null);
  g.shuffle();
  assert.equal(g.moves().length, 1);
});

test('每日一局：同一天相同，不同天不同', () => {
  const kinds = (d) => new Shanghai({ daily: d }).tiles.map((t) => t.kind).join();
  assert.equal(kinds('2026-12-23'), kinds('2026-12-23'));
  assert.notEqual(kinds('2026-12-23'), kinds('2026-12-24'));
  assert.equal(today(new Date(2026, 0, 5)), '2026-01-05');
});

/** 三张收求解：优先补齐槽里已有的，否则深度优先试 */
function solveTriple(game, budget) {
  let left = budget;
  const seen = new Set();
  const walk = (g) => {
    if (g.won) return true;
    if (g.lost || left-- <= 0) return false;
    const key = g.tiles.map((t) => t.id).join() + '|' + g.slot.length;
    if (seen.has(key)) return false;
    seen.add(key);
    const open = g.tiles.filter((t) => isOpen(t, g.tiles));
    const have = (k) => g.slot.filter((t) => t.kind === k).length;
    const near = (k) => open.filter((t) => t.kind === k).length;
    const rate = (t) => (have(t.kind) + near(t.kind) >= 3 ? 10 : 0) + have(t.kind) * 3 + t.z * 0.5;
    for (const t of open.sort((a, b) => rate(b) - rate(a)).slice(0, 5)) {
      const next = Triple.restore({ ...g, slot: g.slot.slice(), picked: g.picked.slice() });
      next.pick(t.id);
      if (walk(next)) return true;
    }
    return false;
  };
  return walk(game);
}

test('三张收：张数是三的倍数，前几关能被独立求解器解开', () => {
  for (let level = 0; level < TRIPLE_LEVELS; level++) {
    const g = new Triple({ level, seed: level + 1 });
    assert.equal(g.tiles.length, tripleSpec(level).tiles);
    assert.equal(g.tiles.length % 3, 0);
    const count = new Map();
    for (const t of g.tiles) count.set(t.kind, (count.get(t.kind) ?? 0) + 1);
    for (const n of count.values()) assert.equal(n % 3, 0);
    if (level < 8) assert.ok(solveTriple(g, 6000), `第 ${level + 1} 关`);
  }
});

test('三张收：压住的不能点、三张消除、满七格输、道具', () => {
  const g = new Triple({ level: 6, seed: 3 });
  const under = g.tiles.find((t) => !isOpen(t, g.tiles));
  assert.equal(g.pick(under.id), null);
  g.tiles = [1, 1, 1, 2, 3, 4, 5, 6, 7, 8].map((kind, id) => ({ id, x: id * 2, y: 0, z: 0, kind }));
  assert.equal(g.pick(0).cleared, null);
  g.pick(1);
  assert.equal(g.pick(2).cleared.length, 3);
  assert.equal(g.slot.length, 0);
  assert.equal(g.undo(), false, '已消除的不能撤回');
  g.pick(3);
  assert.ok(g.undo());
  assert.equal(g.tiles.length, 7);
  assert.equal(g.undo(), false, '每关一次');
  for (const id of [3, 4, 5]) g.pick(id);
  assert.ok(g.moveOut());
  assert.equal(g.slot.length, 0);
  assert.ok(g.pick(3), '移出的可以再拿');
  g.tiles = Array.from({ length: SLOTS }, (_, i) => ({ id: 50 + i, x: i * 2, y: 0, z: 0, kind: 10 + i }));
  g.aside = [];
  g.slot = [];
  for (const t of g.tiles.slice()) g.pick(t.id);
  assert.ok(g.lost);
  assert.equal(g.pick(4), null);
});

test('三张收：中途洗牌后张数仍能凑齐', () => {
  const g = new Triple({ level: 5, seed: 8 });
  for (let i = 0; i < 4; i++) g.pick(g.tiles.find((t) => isOpen(t, g.tiles)).id);
  const before = g.tiles.length;
  assert.ok(g.shuffle());
  assert.equal(g.tiles.length, before);
  const count = new Map();
  for (const t of [...g.tiles, ...g.slot]) count.set(t.kind, (count.get(t.kind) ?? 0) + 1);
  for (const n of count.values()) assert.equal(n % 3, 0);
});

test('连连看：连线规则', () => {
  const g = new Link({ level: 0, wide: false, seed: 1 });
  g.cols = 4; g.rows = 3;
  const set = (rows) => { g.cells = rows.join('').split('').map((ch, id) => (ch === '.' ? null : { id, kind: ch.charCodeAt(0) })); };
  const link = (x1, y1, x2, y2) => g.path({ x: x1, y: y1 }, { x: x2, y: y2 });
  set(['ab.a', 'cccc', '.d.d']);
  assert.equal(link(0, 0, 3, 0).length, 4, '绕外圈两个拐角');
  assert.equal(link(1, 2, 3, 2).length, 2, '直线');
  set(['abcd', 'eafg', 'hijk']);
  assert.equal(link(0, 0, 1, 1), null, '被围住');
  set(['.bcd', 'eafg', 'hijk']);
  assert.equal(link(1, 1, 3, 2), null);
});

test('连连看：每关都能打完，移动方向正确，始终有可消的', () => {
  LINK_LEVELS.forEach((spec, level) => {
    for (const wide of [true, false]) {
      let g = new Link({ level, wide, seed: level * 2 + 1 });
      assert.equal(g.left % 2, 0);
      while (!g.won) {
        const move = g.findMove();
        assert.ok(move);
        assert.ok(g.match(...move));
        if (g.flow === 'down') for (let x = 0; x < g.cols; x++) for (let y = 1; y < g.rows; y++) assert.ok(!(g.at(x, y - 1) && !g.at(x, y)), '下落后不悬空');
        if (g.left === 10) g = Link.restore(JSON.parse(JSON.stringify(g)));
      }
      assert.ok(g.stars >= 1);
    }
  });
});

test('学堂：听牌题答案完整，打牌题最优唯一', () => {
  for (let i = 0; i < QUIZ_LENGTH; i++) {
    const q = waitsQuestion(i, 77);
    assert.ok(q.waits.length);
    assert.ok(q.waits.every((k) => Math.floor(k / 9) === q.suit));
    const d = discardQuestion(i, 77);
    assert.equal(d.hand.length, 14);
    assert.equal(d.answers[0].shanten, shanten(countsOf(d.hand)));
  }
  const [best] = rateDiscards(countsOf(parseKinds('234m567m345p67s99s1z')));
  assert.deepEqual([best.kind, best.shanten, best.count], [parseKinds('1z')[0], 0, 8]);
});

test('番种图鉴：每个例子都真的含有该番种', () => {
  for (const g of GALLERY) {
    const r = scoreHand(galleryHand(g));
    assert.ok(r, `${g.name} 没有胡`);
    const hit = r.fans.find((f) => f.name === g.name);
    assert.ok(hit, `${g.name}：${r.fans.map((f) => f.name)}`);
    assert.equal(hit.fan, g.fan, g.name);
  }
});
