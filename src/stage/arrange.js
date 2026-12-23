// 把对局状态换算成每张牌的位置。纯计算，不碰画面。
import { kindOf } from '../engine/tiles.js';

const W = 1.04; // 平放时的列距
const H = 1.42; // 平放时的行距
const FLAT = { y: 0.36, rx: -Math.PI / 2 };
const DOWN = { y: 0.36, rx: Math.PI / 2 }; // 牌面朝下
/** 对手手牌的显示次序打乱但固定，免得从打出的位置猜到牌 */
const disguise = (id) => (id * 7919 + 13) % 1009;

/** 还躺在牌河里的弃牌（被吃碰杠胡走的不算） */
const lying = (discards) => discards.filter((d) => !d.claimed);

/** 一家的弃牌：n 列，从左往右、从靠近中心的一侧往外排 */
function pond(discards, cols, place) {
  return lying(discards).map((d, i) => ({ id: d.tile, kind: kindOf(d.tile), ...FLAT, ...place(i % cols, Math.floor(i / cols)), arc: 1.6, dur: 0.34 }));
}

/** 一组副露：杠的第四张叠在中间那张上 */
function meldTiles(meld, at) {
  return meld.tiles.map((t, i) => {
    const hidden = meld.type === 'angang' && i !== 3;
    const slot = i === 3 ? 1 : i;
    return { id: t, kind: hidden ? null : kindOf(t), ...at(slot, i === 3), ...(hidden ? { rx: DOWN.rx } : {}), arc: 0.8, dur: 0.36 };
  });
}

/**
 * @param {import('../engine/round.js').Round} round
 * @param {{portrait:boolean, reveal:boolean}} o
 * @returns {{tiles:object[], bounds:object, table:object, compass:number}}
 */
export function arrangeMatch(round, { portrait, reveal }) {
  const duel = round.count === 2;
  const build = duel ? duelTable : portrait ? tallTable : wideTable;
  return build(round, { portrait, reveal });
}

const orderOf = (s, open) => {
  const rest = s.hand.filter((t) => t !== s.drawn);
  rest.sort((a, b) => (open ? a - b : disguise(a) - disguise(b)));
  return s.drawn !== null && s.hand.includes(s.drawn) ? [...rest, s.drawn] : rest;
};

/** 对手的手牌：站着只见牌背；亮牌时躺平；血战里已胡的扣在桌上，胡的那张亮出 */
function handTiles(s, reveal, at) {
  const list = orderOf(s, reveal);
  return list.map((t, i) => {
    const gap = t === s.drawn && !s.won ? 0.3 : 0;
    const shown = reveal || (s.won && t === s.won.tile);
    const pose = shown ? 'open' : s.won ? 'down' : 'stand';
    return { id: t, kind: shown ? kindOf(t) : null, ...at(i, gap, pose), dur: 0.3 };
  });
}

/** 横屏四人：左右两家在桌子两侧，牌河分布在罗盘四周 */
function wideTable(round, { reveal }) {
  const size = 3.7;
  const edge = size / 2 + 0.28;
  const midCols = 8;
  const sideCols = Math.max(6, ...[1, 3].map((s) => Math.ceil(lying(round.seats[s].discards).length / 3)));
  const tiles = [];
  const [me, right, top, left] = round.seats;
  tiles.push(...pond(me.discards, midCols, (c, r) => ({ x: (c - (midCols - 1) / 2) * W, z: edge + H / 2 + r * H })));
  tiles.push(...pond(top.discards, midCols, (c, r) => ({ x: (c - (midCols - 1) / 2) * W, z: -edge - H / 2 - r * H })));
  tiles.push(...pond(left.discards, sideCols, (c, r) => ({ x: -edge - (sideCols - 0.5 - c) * W, z: (r - 1) * H })));
  tiles.push(...pond(right.discards, sideCols, (c, r) => ({ x: edge + (c + 0.5) * W, z: (r - 1) * H })));

  const farZ = -edge - 3 * H - 0.75;
  const sideX = edge + 6 * W + 1.15;
  // 对家：牌从右往左排，副露在左边，牌面朝你
  const topLen = top.hand.length;
  const total = topLen * 1.02 + top.melds.length * 3.3;
  const x0 = total / 2;
  tiles.push(...handTiles(top, reveal, (i, gap, pose) => ({
    x: x0 - 0.51 - i * 1.02 - gap,
    z: farZ + (pose === 'stand' ? 0 : 0.2),
    ...(pose === 'stand' ? { y: 0.68, ry: Math.PI } : pose === 'open' ? FLAT : DOWN),
  })));
  top.melds.forEach((m, n) => tiles.push(...meldTiles(m, (slot, over) => ({
    ...FLAT, y: over ? 1.08 : 0.36, x: x0 - topLen * 1.02 - 0.75 - n * 3.3 - (2 - slot) * W - 0.3, z: farZ + 0.2,
  }))));
  // 左右两家：手牌沿桌边，副露接在后面
  for (const [s, side, ry] of [[left, -1, Math.PI / 2], [right, 1, -Math.PI / 2]]) {
    const len = s.hand.length * 1.02 + s.melds.length * 3.3;
    const start = -len / 2 - 0.3; // 桌面中心略偏远端
    tiles.push(...handTiles(s, reveal, (i, gap, pose) => ({
      x: side * (sideX + (pose === 'stand' ? 0.2 : 0)),
      z: start + 0.51 + i * 1.02 + gap,
      ...(pose === 'stand' ? { y: 0.68, ry: -ry } : { ...(pose === 'open' ? FLAT : DOWN), ry: -ry }),
    })));
    s.melds.forEach((m, n) => tiles.push(...meldTiles(m, (slot, over) => ({
      ...FLAT, ry: -ry, y: over ? 1.08 : 0.36, x: side * sideX, z: start + s.hand.length * 1.02 + 0.85 + n * 3.3 + slot * W + 0.3,
    }))));
  }
  const nearZ = edge + 3 * H + 0.2;
  return {
    tiles, compass: size,
    bounds: { x: [-sideX - 1, sideX + 1], y: [0, 1.2], z: [farZ - 0.5, nearZ] },
    table: { w: 2 * sideX + 3.4, d: nearZ - farZ + 2.6, cz: (nearZ + farZ) / 2 },
  };
}

/** 竖屏四人：三家的手牌和副露并排放在桌子远端，牌河尽量宽 */
function tallTable(round, { reveal }) {
  const size = 3.1;
  const edge = size / 2 + 0.2;
  const tiles = [];
  const [me, right, top, left] = round.seats;
  const rows = (s, cols) => Math.ceil(lying(s.discards).length / cols);
  const side = 3; // 两侧牌河的列数
  const nearRows = Math.max(3, rows(me, 6));
  const farRows = Math.max(3, rows(top, 6));
  const sideRows = Math.max(5, rows(left, side), rows(right, side));
  tiles.push(...pond(me.discards, 6, (c, r) => ({ x: (c - 2.5) * W, z: edge + H / 2 + r * H })));
  tiles.push(...pond(top.discards, 6, (c, r) => ({ x: (c - 2.5) * W, z: -edge - (farRows - r - 0.5) * H })));
  // 两侧牌河的上沿和对家牌河对齐，免得和远端的副露打架
  const sideTop = Math.max(-edge - farRows * H, -(sideRows * H) / 2);
  const sideX = 3 * W + 0.2;
  tiles.push(...pond(left.discards, side, (c, r) => ({ x: -sideX - (side - 0.5 - c) * W, z: sideTop + (r + 0.5) * H })));
  tiles.push(...pond(right.discards, side, (c, r) => ({ x: sideX + (c + 0.5) * W, z: sideTop + (r + 0.5) * H })));

  const farZ = -edge - farRows * H - 0.1;
  const span = sideX + side * W; // 半宽
  const colW = (2 * span) / 3;
  const meldRows = Math.max(...[left, top, right].map((s) => Math.ceil(s.melds.length / 2)));
  const k = 0.62;
  const handZ = farZ - meldRows * H * k - 0.15;
  [left, top, right].forEach((s, col) => {
    const cx = (col - 1) * colW;
    s.melds.forEach((m, n) => tiles.push(...meldTiles(m, (slot, over) => ({
      ...FLAT, s: k, y: (over ? 1.08 : 0.36) * k, x: cx + ((n % 2) - 0.5) * 3.2 * k + (slot - 1) * W * k, z: farZ - (Math.floor(n / 2) + 0.5) * H * k,
    }))));
    const mini = reveal ? 0.55 : 0.3;
    const perRow = reveal ? 7 : 14;
    const count = Math.min(perRow, s.hand.length);
    tiles.push(...handTiles(s, reveal, (i, gap, pose) => {
      const x = cx + ((i % perRow) - (count - 1) / 2) * 1.02 * mini + gap * mini;
      const z = handZ - (reveal ? (1 - Math.floor(i / perRow) + 0.5) * H * mini : 0.4);
      return pose === 'stand' ? { s: mini, x, z, y: 0.68 * mini, ry: Math.PI } : { ...(pose === 'open' ? FLAT : DOWN), s: mini, y: 0.36 * mini, x, z };
    }));
  });
  const z0 = handZ - (reveal ? 2 * H * 0.55 : 0.6) - 0.1;
  const z1 = Math.max(edge + nearRows * H, sideTop + sideRows * H) + 0.1;
  return {
    tiles, compass: size,
    bounds: { x: [-span, span], y: [0, 0.8], z: [z0, z1] },
    table: { w: 2 * span + 1.2, d: z1 - z0 + 1.4, cz: (z0 + z1) / 2 },
  };
}

/** 二人：对手坐对面，两条宽牌河 */
function duelTable(round, { portrait, reveal }) {
  const size = portrait ? 3 : 3.2;
  const edge = size / 2 + 0.25;
  const cols = portrait ? 11 : 12;
  const [me, foe] = round.seats;
  const tiles = [
    ...pond(me.discards, cols, (c, r) => ({ x: (c - (cols - 1) / 2) * W, z: edge + H / 2 + r * H })),
    ...pond(foe.discards, cols, (c, r) => ({ x: (c - (cols - 1) / 2) * W, z: -edge - H / 2 - r * H })),
  ];
  const rows = Math.max(2, ...round.seats.map((s) => Math.ceil(lying(s.discards).length / cols)));
  const farZ = -edge - rows * H - 0.7;
  const k = portrait ? 0.82 : 1;
  const total = (foe.hand.length * 1.02 + foe.melds.length * 3.3) * k;
  const x0 = total / 2;
  tiles.push(...handTiles(foe, reveal, (i, gap, pose) => ({
    s: k, x: x0 - (0.51 + i * 1.02 + gap) * k, z: farZ + (pose === 'stand' ? 0 : 0.1),
    ...(pose === 'stand' ? { y: 0.68 * k, ry: Math.PI } : { ...(pose === 'open' ? FLAT : DOWN), y: 0.36 * k }),
  })));
  foe.melds.forEach((m, n) => tiles.push(...meldTiles(m, (slot, over) => ({
    ...FLAT, s: k, y: (over ? 1.08 : 0.36) * k, x: x0 - (foe.hand.length * 1.02 + 1.05 + n * 3.3 + (2 - slot) * W) * k, z: farZ + 0.1,
  }))));
  const half = Math.max((cols * W) / 2, 7.2 * k) + 0.3;
  const z1 = edge + rows * H + 0.1;
  return {
    tiles, compass: size,
    bounds: { x: [-half, half], y: [0, 1.1], z: [farZ - 0.5, z1] },
    table: { w: 2 * half + (portrait ? 1.2 : 5), d: z1 - farZ + 2.4, cz: (z1 + farZ) / 2 },
  };
}

// ---------- 单人玩法 ----------


/** 牌山以整副牌的范围为准居中，消掉牌后镜头不动。cells 为初始 [x, y, z] 列表。 */
export function boardFrame(cells) {
  const xs = cells.map((c) => c[0]);
  const ys = cells.map((c) => c[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: (x1 - x0 + 1) * W, d: (y1 - y0 + 1) * H, top: (Math.max(...cells.map((c) => c[2] ?? 0)) + 1) * 0.72 };
}

export const boardSpot = (frame, { x, y, z = 0 }) => ({ x: (x - frame.cx) * W, y: 0.36 + z * 0.72, z: (y - frame.cy) * H, rx: FLAT.rx });

export function boardView(frame, { front = 0, margin = 0.7 } = {}) {
  const hx = frame.w / 2;
  const hz = frame.d / 2;
  return {
    bounds: { x: [-hx - 0.1, hx + 0.1], y: [0, frame.top], z: [-hz - 0.1, hz + front + 0.1] },
    table: { w: frame.w + margin * 2 + 0.6, d: frame.d + front + margin * 2 + 0.4, cz: front / 2 },
  };
}

export { FLAT, H, W };
