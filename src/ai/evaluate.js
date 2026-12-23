// 进攻估值：给一副「等待摸牌」的手牌，列出可走的路线，估计胡牌概率 × 分数。
// 对应 docs/playbook.md 第四节第 1 至 4 条和第五节第 3、4 步。
import { KINDS, isHonor, isMenqing, isYaochu, meldKinds, suitOf, EAST } from '../engine/tiles.js';
import { shantenOrphans, shantenPairs, shantenPungs, shantenStandard, isWin } from '../engine/shanten.js';
import { MAX_FAN, scoreHand, unitOf } from '../engine/score.js';

// 各路线在第 n 向听时的典型进张数，用来估计后面几步要走多久；
// call 是吃碰带来的提速：每巡除自己摸牌外，相当于多看几张。
const PACE = {
  普通胡: { typical: [5, 13, 21, 29, 37, 45, 52], call: 0.35 },
  七对: { typical: [2.5, 7, 13, 19, 25, 31, 37], call: 0 },
  碰碰胡: { typical: [3.5, 6, 10, 15, 20, 26, 32], call: 1 },
  混一色: { typical: [5, 11, 17, 23, 28, 32, 36], call: 0.45 },
  清一色: { typical: [5, 11, 16, 20, 24, 27, 30], call: 0.45 },
  一条龙: { typical: [4, 7, 12, 18, 25, 32, 38], call: 0.3 },
  三色同顺: { typical: [4, 7, 12, 18, 25, 32, 38], call: 0.3 },
  十三幺: { typical: [3, 9, 16, 24, 31, 36, 40], call: 0 },
};
/** 听牌后，点炮相当于让每巡多看几张 */
const RON_REACH = 1.2;
/** 第 turn 巡有别人先胡、这局就此结束的概率 */
const rivalWins = (turn) => Math.min(0.09, Math.max(0, 0.011 * (turn - 4)));

/** 每巡以 rates[i] 的概率从 i 向听前进一步，turns 巡内（且没人抢先）胡牌的概率 */
function winChance(rates, ctx) {
  const n = rates.length;
  const turns = ctx.turnsLeft;
  let state = new Array(n + 1).fill(0);
  state[n] = 1;
  const whole = Math.floor(turns);
  for (let t = 0; t <= whole; t++) {
    const part = t === whole ? turns - whole : 1;
    if (part <= 0) break;
    const alive = 1 - part * rivalWins(ctx.turn + t);
    const next = state.slice();
    for (let i = 1; i <= n; i++) {
      const go = state[i] * rates[i - 1] * part;
      next[i] = (next[i] - go) * alive;
      next[i - 1] += go * (i > 1 ? alive : 1);
    }
    state = next;
  }
  return state[0];
}

function progressRates(route, s, tiles, ctx, nextWait) {
  const { typical, call } = PACE[route];
  const unseen = Math.max(ctx.unseen, 1);
  const rates = [];
  for (let i = 0; i <= s; i++) {
    let u = i === s ? tiles : typical[Math.min(i, typical.length - 1)];
    if (i === 0 && s === 1 && nextWait !== undefined) u = nextWait;
    const looks = 1 + (i === 0 ? RON_REACH : call);
    rates.push(1 - (1 - Math.min(1, u / unseen)) ** looks);
  }
  return rates;
}

const payoff = (fan, ctx) => 3 * unitOf(Math.min(fan, MAX_FAN)) * (ctx.isDealer ? 2 : 1.33);
const shape = (points, greed) => 12 * (points / 12) ** greed;

/** 手里（含副露）箭牌、圈风、门风已经或可能带来的番 */
function honorBonus(counts, melds, ctx) {
  let fan = 0;
  for (const m of melds) if (m.type !== 'chi') fan += ctx.honorFan(m.kind);
  for (let k = EAST; k < KINDS; k++) {
    const each = ctx.honorFan(k);
    if (!each) continue;
    if (counts[k] >= 3) fan += each;
    else if (counts[k] === 2) fan += each * (ctx.left[k] === 2 ? 0.55 : ctx.left[k] === 1 ? 0.3 : 0);
    else if (counts[k] === 1) fan += each * (ctx.left[k] === 3 ? 0.05 : 0);
  }
  return fan;
}

function plainBonus(counts, melds) {
  let yaochu = 0;
  let pungs = 0;
  for (let k = 0; k < KINDS; k++) {
    if (isYaochu(k)) yaochu += counts[k];
    if (counts[k] >= 3) pungs++;
  }
  for (const m of melds) {
    if (meldKinds(m).some(isYaochu)) yaochu += 3;
    if (m.type !== 'chi') pungs++;
  }
  return (yaochu === 0 ? 0.8 : yaochu === 1 ? 0.3 : 0) + (pungs === 0 ? 0.35 : 0);
}

/** 能让某路线向听数下降的牌：[{kind, left}] */
function usefulTiles(counts, left, s, shantenOf, only = null) {
  const out = [];
  const c = counts.slice();
  for (let k = 0; k < KINDS; k++) {
    if (!left[k] || c[k] >= 4 || (only && !only(k))) continue;
    c[k]++;
    if (shantenOf(c) < s) out.push({ kind: k, left: left[k] });
    c[k]--;
  }
  return out;
}

const sumLeft = (tiles) => tiles.reduce((n, t) => n + t.left, 0);

/** 列出值得考虑的路线及其向听数 */
function routesFor(counts, melds, ctx) {
  const M = melds.length;
  const menqing = isMenqing(melds);
  const honors = honorBonus(counts, melds, ctx);
  const closed = menqing ? 0.75 : 0;
  const routes = [];
  const add = (name, s, fan, shantenOf, only) => routes.push({ name, s, fan, shantenOf, only });

  const std = shantenStandard(counts, M);
  add('普通胡', std, closed + 0.35 + honors + plainBonus(counts, melds), (c) => shantenStandard(c, M));
  const limit = Math.min(std + 2, 5);

  if (M === 0) {
    const s = shantenPairs(counts);
    if (s <= limit) add('七对', s, 2.4, shantenPairs);
    const o = shantenOrphans(counts);
    if (o <= Math.min(limit, 4)) add('十三幺', o, MAX_FAN, shantenOrphans);
  }

  if (melds.every((m) => m.type !== 'chi')) {
    const s = shantenPungs(counts, M);
    if (s <= limit) add('碰碰胡', s, 2.4 + honors + closed * 0.3, (c) => shantenPungs(c, M));
  }

  // 一色：先找牌最多的花色，副露必须同色
  const bySuit = [0, 0, 0];
  let honorTiles = 0;
  const addTile = (k, n) => { if (isHonor(k)) honorTiles += n; else bySuit[suitOf(k)] += n; };
  for (let k = 0; k < KINDS; k++) if (counts[k]) addTile(k, counts[k]);
  for (const m of melds) addTile(m.kind, 3);
  const suit = bySuit.indexOf(Math.max(...bySuit));
  if (melds.every((m) => isHonor(m.kind) || suitOf(m.kind) === suit)) {
    const strip = (keepHonors) => (c) => {
      const d = new Array(KINDS).fill(0);
      for (let r = 0; r < 9; r++) d[suit * 9 + r] = c[suit * 9 + r];
      if (keepHonors) for (let k = EAST; k < KINDS; k++) d[k] = c[k];
      return shantenStandard(d, M);
    };
    if (honorTiles && bySuit[suit] + honorTiles >= 8) {
      const f = strip(true);
      const s = f(counts);
      if (s <= limit) add('混一色', s, 2.35 + honors + closed, f, (k) => isHonor(k) || suitOf(k) === suit);
    }
    if (bySuit[suit] >= 8 && melds.every((m) => !isHonor(m.kind))) {
      const f = strip(false);
      const s = f(counts);
      if (s <= limit) add('清一色', s, 4.35 + closed, f, (k) => suitOf(k) === suit);
    }
  }

  // 一条龙、三色同顺：固定三组目标顺子，剩下一组面子加将
  const target = (name, starts) => {
    const chis = melds.filter((m) => m.type === 'chi').map((m) => m.kind);
    const want = starts.filter((k) => !chis.includes(k));
    const others = M - (starts.length - want.length);
    if (others > 1) return;
    let missing = 0;
    for (const k of want) for (let i = 0; i < 3; i++) if (!counts[k + i]) missing++;
    if (missing > 3) return;
    const f = (c) => {
      const d = c.slice();
      let miss = 0;
      for (const k of want) for (let i = 0; i < 3; i++) { if (d[k + i]) d[k + i]--; else miss++; }
      return miss + shantenStandard(d, 3 + others);
    };
    const s = f(counts);
    if (s <= limit) add(name, s, 2.35 + closed + (others ? 0 : 0.2), f);
  };
  for (const b of [0, 9, 18]) target('一条龙', [b, b + 3, b + 6]);
  for (let r = 0; r < 7; r++) target('三色同顺', [r, r + 9, r + 18]);
  return routes;
}

/** 听牌时逐张精确算番，得到平均收益 */
function exactTenpai(counts, melds, ctx, style) {
  const c = counts.slice();
  const waits = [];
  let total = 0;
  let value = 0;
  let fanSum = 0;
  for (let k = 0; k < KINDS; k++) {
    if (c[k] >= 4) continue;
    c[k]++;
    if (isWin(c, melds.length)) {
      const base = { counts: c, melds, winKind: k, seatWind: ctx.seatWind, roundWind: ctx.roundWind };
      const ron = scoreHand({ ...base, selfDraw: false });
      const tsumo = scoreHand({ ...base, selfDraw: true });
      waits.push({ kind: k, left: ctx.left[k], fan: ron.fan });
      total += ctx.left[k];
      fanSum += ctx.left[k] * ron.fan;
      value += ctx.left[k] * (0.6 * shape(payoff(ron.fan, ctx), style.greed) + 0.4 * shape(payoff(tsumo.fan, ctx), style.greed));
    }
    c[k]--;
  }
  return { waits, total, value: total ? value / total : 0, fan: total ? fanSum / total : 0 };
}

/** 一向听时向前看一步：摸到进张后最好的听牌有几张 */
function averageNextWait(counts, melds, tiles, ctx, style, memo) {
  let weight = 0;
  let wait = 0;
  let worth = 0;
  for (const { kind, left } of tiles) {
    const c = counts.slice();
    c[kind]++;
    const key = c.join('');
    let best = memo.get(key);
    if (!best) {
      best = { total: 0, value: 0 };
      for (let d = 0; d < KINDS; d++) {
        if (!c[d]) continue;
        c[d]--;
        if (shantenAny(c, melds.length) === 0) {
          const t = exactTenpai(c, melds, ctx, style);
          if (t.total * t.value > best.total * best.value) best = t;
        }
        c[d]++;
      }
      memo.set(key, best);
    }
    weight += left;
    wait += left * best.total;
    worth += left * best.total * best.value;
  }
  return weight && wait ? { wait: wait / weight, value: worth / wait } : null;
}

function shantenAny(counts, M) {
  const s = shantenStandard(counts, M);
  return M ? s : Math.min(s, shantenPairs(counts), shantenOrphans(counts));
}

/**
 * 评估一副 13 张状态的手牌（副露每组抵三张）。
 * @returns {{ev, win, points, route, shanten, tiles, count, waits}}
 */
export function evaluateHand(counts, melds, ctx, style, memo = new Map()) {
  const actual = shantenAny(counts, melds.length);
  const plans = [];
  if (actual === 0) {
    const t = exactTenpai(counts, melds, ctx, style);
    const win = winChance(progressRates('普通胡', 0, t.total, ctx), ctx);
    plans.push({ route: '听牌', s: 0, win, ev: win * t.value, tiles: t.waits, fan: t.fan });
  }
  for (const r of routesFor(counts, melds, ctx)) {
    if (r.s <= 0) continue; // 听牌已精确计算
    const tiles = usefulTiles(counts, ctx.left, r.s, r.shantenOf, r.only);
    const count = sumLeft(tiles);
    if (!count) continue;
    let nextWait;
    let value = shape(payoff(r.fan, ctx), style.greed);
    if (r.s === 1 && (r.name === '普通胡' || r.name === '七对') && actual === 1) {
      const next = averageNextWait(counts, melds, tiles, ctx, style, memo);
      if (next) { nextWait = next.wait; value = 0.5 * value + 0.5 * next.value; }
    }
    const win = winChance(progressRates(r.name, r.s, count, ctx, nextWait), ctx);
    plans.push({ route: r.name, s: r.s, win, ev: win * value, tiles, fan: r.fan });
  }
  plans.sort((a, b) => b.ev - a.ev);
  const best = plans[0] ?? { route: '普通胡', s: actual, win: 0, ev: 0, tiles: [], fan: 0 };
  // 有第二条路可走是额外的灵活性
  const ev = best.ev + 0.15 * (plans[1]?.ev ?? 0);
  // 面板上展示的进张始终按真实向听数算
  const std = usefulTiles(counts, ctx.left, actual, (c) => shantenAny(c, melds.length));
  return {
    ev,
    win: best.win,
    fan: best.fan,
    route: best.route,
    routeShanten: best.s,
    shanten: actual,
    tiles: std,
    count: sumLeft(std),
    waits: actual === 0 ? std : [],
  };
}
