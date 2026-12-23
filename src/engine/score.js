// 番种判定与算分。番种表见 docs/playbook.md 第二节和 docs/modes.md。
import {
  isDragon, isHonor, isKong, isMenqing, isYaochu, meldKinds, rankOf, suitOf,
  EAST, FA, NORTH, ZHONG,
} from './tiles.js';
import { isWin, shantenOrphans, shantenPairs, shantenPungs, shantenStandard } from './shanten.js';

export const MAX_FAN = 6;
export const BASE = 2;
export const unitOf = (fan, maxFan = MAX_FAN) => BASE * 2 ** Math.min(fan, maxFan);

/** 把暗牌拆成「若干面子 + 一对将」的所有方式 */
export function decompose(counts) {
  const out = [];
  const c = counts.slice();
  const sets = [];
  const walk = (i, pair) => {
    while (i < 34 && c[i] === 0) i++;
    if (i === 34) { if (pair >= 0) out.push({ pair, sets: sets.slice() }); return; }
    if (c[i] >= 3) {
      c[i] -= 3; sets.push({ chow: false, kind: i });
      walk(i, pair);
      sets.pop(); c[i] += 3;
    }
    if (i < 27 && i % 9 < 7 && c[i + 1] && c[i + 2]) {
      c[i]--; c[i + 1]--; c[i + 2]--; sets.push({ chow: true, kind: i });
      walk(i, pair);
      sets.pop(); c[i]++; c[i + 1]++; c[i + 2]++;
    }
    if (pair < 0 && c[i] >= 2) { c[i] -= 2; walk(i, i); c[i] += 2; }
  };
  walk(0, -1);
  return out;
}

const GREEN = new Set([19, 20, 21, 23, 25, FA]);

function isNineGates(counts, melds) {
  if (melds.length) return false;
  const suit = suitOf(counts.findIndex((n) => n > 0));
  if (suit === 3) return false;
  let total = 0;
  for (let r = 0; r < 9; r++) {
    const n = counts[suit * 9 + r];
    if (n < (r === 0 || r === 8 ? 3 : 1)) return false;
    total += n;
  }
  return total === 14;
}

/**
 * 判定一手牌的番。
 * @param {object} h
 * @param {number[]} h.counts  暗牌计数，已含胡的那张
 * @param {object[]} h.melds
 * @param {number} h.winKind   胡的那张
 * @param {boolean} h.selfDraw
 * @param {number} h.seatWind  0..3
 * @param {number} h.roundWind 0..3
 * @param {object} [h.flags]   afterKong / robKong / lastTile / heaven / earth
 * @returns {null | {fan:number, fans:{name:string, fan:number}[]}} 没胡返回 null
 */
export function scoreHand({ counts, melds, winKind, selfDraw, seatWind, roundWind, flags = {}, oneSuit = false }) {
  const noMelds = melds.length === 0;
  const pairsHand = noMelds && shantenPairs(counts) === -1;
  const orphans = noMelds && shantenOrphans(counts) === -1;
  const shapes = decompose(counts);
  if (!shapes.length && !pairsHand && !orphans) return null;

  const all = counts.slice();
  for (const m of melds) for (const k of meldKinds(m)) all[k]++;
  const used = [];
  for (let k = 0; k < 34; k++) if (all[k]) used.push(k);
  const suits = new Set(used.filter((k) => !isHonor(k)).map(suitOf));
  const honors = used.some(isHonor);
  const yaochu = used.every(isYaochu);

  // 与拆法无关的封顶牌型
  const limits = [];
  if (flags.heaven) limits.push('天胡');
  if (flags.earth) limits.push('地胡');
  if (orphans) limits.push('十三幺');
  if (isNineGates(counts, melds)) limits.push('九莲宝灯');
  if (!suits.size) limits.push('字一色');
  if (yaochu && !honors) limits.push('清幺九');
  if (used.every((k) => GREEN.has(k))) limits.push('绿一色');
  if (melds.filter(isKong).length === 4) limits.push('四杠');

  // 与拆法无关的普通番
  const common = [];
  if (selfDraw) common.push(['自摸', 1]);
  if (used.every((k) => !isYaochu(k))) common.push(['断幺', 1]);
  if (flags.afterKong) common.push(['杠上开花', 1]);
  if (flags.robKong) common.push(['抢杠胡', 1]);
  if (flags.lastTile) common.push(selfDraw ? ['海底捞月', 1] : ['河底捞鱼', 1]);
  // 二人麻将全场只有一门花色：混一色不计，清一色降为 2 番
  if (suits.size === 1 && !honors) common.push(['清一色', oneSuit ? 2 : 4]);
  if (suits.size === 1 && honors && !oneSuit) common.push(['混一色', 2]);
  if (yaochu && honors && suits.size) common.push(['混幺九', 2]);

  const candidates = [];
  if (pairsHand) {
    const quad = counts.some((n) => n === 4);
    candidates.push({ limits, fans: [...common, quad ? ['龙七对', 4] : ['七对', 2]] });
  }
  for (const shape of shapes) {
    candidates.push(scoreShape(shape, { counts, melds, winKind, selfDraw, seatWind, roundWind, limits, common, yaochu }));
  }
  if (!candidates.length) candidates.push({ limits, fans: common });

  let best = null;
  for (const { limits: lim, fans } of candidates) {
    const list = lim.length
      ? lim.map((name) => ({ name, fan: MAX_FAN }))
      : fans.map(([name, fan]) => ({ name, fan }));
    const raw = list.reduce((s, f) => s + f.fan, 0);
    if (!best || raw > best.raw) best = { raw, fan: Math.min(raw, MAX_FAN), fans: list };
  }
  return { fan: best.fan, fans: best.fans };
}

function scoreShape(shape, h) {
  const { melds, winKind, selfDraw, seatWind, roundWind } = h;
  const fans = h.common.slice();
  const limits = h.limits.slice();
  const sets = [
    ...shape.sets.map((s) => ({ ...s, open: false })),
    ...melds.map((m) => ({ chow: m.type === 'chi', kind: m.kind, open: m.type !== 'angang' })),
  ];
  const pungs = sets.filter((s) => !s.chow);
  const chows = sets.filter((s) => s.chow);

  if (isMenqing(melds)) fans.push(['门前清', 1]);
  if (chows.length === 4 && !isHonor(shape.pair)) fans.push(['平和', 1]);
  if (melds.length === 4 && melds.every((m) => m.type !== 'angang') && !selfDraw) fans.push(['全求人', 1]);

  // 刻子类
  let concealed = pungs.filter((s) => !s.open).length;
  if (!selfDraw) {
    // 点炮凑成的刻子不算暗刻，除非胡的那张也能归入将或顺子
    const elsewhere = shape.pair === winKind
      || shape.sets.some((s) => s.chow && winKind >= s.kind && winKind <= s.kind + 2);
    if (!elsewhere && shape.sets.some((s) => !s.chow && s.kind === winKind)) concealed--;
  }
  if (concealed === 4) limits.push('四暗刻');
  else if (concealed === 3) fans.push(['三暗刻', 2]);
  if (pungs.length === 4) fans.push(['碰碰胡', 2]);

  const dragons = pungs.filter((s) => isDragon(s.kind)).length;
  if (dragons === 3) limits.push('大三元');
  if (dragons === 2 && isDragon(shape.pair)) fans.push(['小三元', 2]);
  for (const s of pungs) {
    if (s.kind === ZHONG) fans.push(['箭刻·中', 1]);
    else if (s.kind === FA) fans.push(['箭刻·发', 1]);
    else if (isDragon(s.kind)) fans.push(['箭刻·白', 1]);
    if (s.kind === EAST + roundWind) fans.push(['圈风刻', 1]);
    if (s.kind === EAST + seatWind) fans.push(['门风刻', 1]);
  }
  const isWind = (k) => k >= EAST && k <= NORTH;
  const winds = pungs.filter((s) => isWind(s.kind)).length;
  if (winds === 4) limits.push('大四喜');
  if (winds === 3 && isWind(shape.pair)) limits.push('小四喜');

  // 顺子类
  const has = (k) => chows.some((s) => s.kind === k);
  if ([0, 9, 18].some((b) => has(b) && has(b + 3) && has(b + 6))) fans.push(['一条龙', 2]);
  if ([0, 1, 2, 3, 4, 5, 6].some((r) => has(r) && has(r + 9) && has(r + 18))) fans.push(['三色同顺', 2]);
  if (chows.length && isYaochu(shape.pair)
    && pungs.every((s) => isYaochu(s.kind))
    && chows.every((s) => rankOf(s.kind) === 1 || rankOf(s.kind) === 7)) fans.push(['全带幺', 2]);

  return { limits, fans };
}

/** 血战到底。lack 是定缺的花色，手里还有这门牌就不能胡。 */
export function scoreSichuan({ counts, melds, selfDraw, flags = {}, lack = -1 }) {
  for (let k = 0; k < 27; k++) if (counts[k] && suitOf(k) === lack) return null;
  const pairsHand = melds.length === 0 && shantenPairs(counts) === -1;
  const shapes = decompose(counts);
  if (!shapes.length && !pairsHand) return null;
  if (flags.heaven || flags.earth) return { fan: 5, fans: [{ name: flags.heaven ? '天胡' : '地胡', fan: 5 }] };

  const all = counts.slice();
  for (const m of melds) for (const k of meldKinds(m)) all[k]++;
  const suits = new Set(all.flatMap((n, k) => (n ? [suitOf(k)] : [])));
  const roots = all.filter((n) => n === 4).length;
  const common = [];
  if (suits.size === 1) common.push(['清一色', 2]);
  if (roots) common.push([roots > 1 ? `根×${roots}` : '根', roots]);
  if (selfDraw) common.push(['自摸', 1]);
  if (flags.afterKong) common.push(['杠上开花', 1]);
  if (flags.kongDiscard) common.push(['杠上炮', 1]);
  if (flags.robKong) common.push(['抢杠胡', 1]);
  if (flags.lastTile) common.push(['海底', 1]);

  const candidates = [];
  if (pairsHand) candidates.push([['七对', 2], ...common]);
  for (const { pair, sets } of shapes) {
    const list = [...sets, ...melds.map((m) => ({ chow: false, kind: m.kind }))];
    const fans = common.slice();
    if (list.every((x) => !x.chow)) {
      fans.unshift(['对对胡', 1]);
      if (melds.length === 4) fans.unshift(['金钩钓', 1]);
    }
    if (isYaochu(pair) && list.every((x) => (x.chow ? rankOf(x.kind) === 1 || rankOf(x.kind) === 7 : isYaochu(x.kind)))) fans.unshift(['带幺九', 2]);
    candidates.push(fans);
  }
  return pickBest(candidates, 5);
}

/** 红中癞子。counts 含红中。 */
export function scoreHongzhong({ counts, melds, flags = {} }) {
  const wilds = counts[ZHONG];
  if (wilds < 4 && !isWin(counts, melds.length, ZHONG)) return null;
  if (flags.heaven) return { fan: 4, fans: [{ name: '天胡', fan: 4 }] };
  const suits = new Set([...counts.flatMap((n, k) => (n && k !== ZHONG ? [suitOf(k)] : [])), ...melds.map((m) => suitOf(m.kind))]);
  const common = [];
  if (!wilds) common.push(['素胡', 1]);
  if (suits.size === 1) common.push(['清一色', 2]);
  if (flags.afterKong) common.push(['杠上开花', 1]);
  if (flags.robKong) common.push(['抢杠胡', 1]);
  if (flags.lastTile) common.push(['海底捞月', 1]);
  const candidates = [];
  if (wilds === 4) candidates.push([['四红中', 2], ...common]);
  if (!melds.length && shantenPairs(counts, ZHONG) === -1) candidates.push([['七对', 1], ...common]);
  if (shantenPungs(counts, melds.length, ZHONG) === -1) candidates.push([['碰碰胡', 1], ...common]);
  if (shantenStandard(counts, melds.length, ZHONG) === -1) candidates.push(common);
  return pickBest(candidates, 4);
}

function pickBest(candidates, cap) {
  let best = null;
  for (const fans of candidates) {
    const raw = fans.reduce((n, [, f]) => n + f, 0);
    if (!best || raw > best.raw) best = { raw, fans };
  }
  return { fan: Math.min(best.raw, cap), fans: best.fans.map(([name, fan]) => ({ name, fan })) };
}
