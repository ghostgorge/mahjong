// 本地 AI：按 docs/playbook.md 第五节的决策顺序打牌，并说明理由。
import { KINDS, isHonor, isYaochu, kindOf, nameOf, suitOf } from '../engine/tiles.js';
import { canExchange } from '../engine/round.js';
import { buildContext } from './context.js';
import { riskTable } from './danger.js';
import { evaluateHand } from './evaluate.js';
import { STYLES } from './styles.js';

const without = (counts, ...kinds) => {
  const c = counts.slice();
  for (const k of kinds) c[k]--;
  return c;
};

export const shantenText = (s) => (s < 0 ? '已胡' : s === 0 ? '听牌' : `${'零一二三四五六七八'[s]}向听`);
/** 打出后的预期损失（分）换成文字 */
export const riskText = (r) => `风险${r < 1 ? '很低' : r < 3 ? '低' : r < 7 ? '中' : '高'}`;

/** 评估当前所有可打的牌，按综合得分从高到低 */
export function rankDiscards(view, style, ctx = buildContext(view), melds = ctx.melds, hand = ctx.hand) {
  const { risk, threats } = riskTable(ctx);
  const memo = new Map();
  const list = [];
  const isLack = (k) => suitOf(k) === ctx.lack;
  const must = hand.some((n, k) => n && isLack(k)); // 血战：先打缺门
  for (let k = 0; k < KINDS; k++) {
    if (!hand[k] || (must && !isLack(k))) continue;
    const e = evaluateHand(without(hand, k), melds, ctx, style, memo);
    list.push({ kind: k, ...e, risk: risk[k], score: e.ev - style.caution * risk[k] + tieBreak(k, ctx) });
  }
  list.sort((a, b) => b.score - a.score);
  return { list, threats };
}

/** 收益相同时的打牌先后：客风、孤张幺九先走，能成番的字牌多留一会儿 */
function tieBreak(kind, ctx) {
  if (isHonor(kind)) return ctx.honorFan(kind) ? 0.01 : 0.04;
  const edge = Math.min(kind % 9, 8 - (kind % 9));
  return 0.03 - edge * 0.007;
}

function explainDiscard(pick, list, ctx, threats) {
  const attack = list.reduce((a, b) => (b.ev > a.ev ? b : a));
  const threat = threats.reduce((a, b) => (b.tenpai * b.loss > a.tenpai * a.loss ? b : a));
  const tile = nameOf(pick.kind);
  if (suitOf(pick.kind) === ctx.lack) return `先打光缺门，${tile}早走早好`;
  if (attack.kind !== pick.kind && attack.risk - pick.risk > 0.8 && pick.ev < attack.ev * 0.9) {
    const fold = pick.shanten > attack.shanten;
    return fold
      ? `弃胡避险：有人听牌的可能约 ${pct(threat.tenpai)}，拆牌打较安全的${tile}`
      : `避开危险的${nameOf(attack.kind)}，改打${tile}`;
  }
  if (pick.shanten === 0) {
    const waits = pick.waits.map((w) => nameOf(w.kind)).join('、') || '（已无剩余）';
    return `打${tile}听牌，等 ${waits}，剩 ${pick.count} 张`;
  }
  const goal = pick.route === '普通胡' || pick.route === '听牌' ? '走普通胡，先求听牌' : `往${pick.route}靠`;
  const why = isHonor(pick.kind) && ctx.hand[pick.kind] === 1 ? '孤张字牌先走'
    : isYaochu(pick.kind) && ctx.hand[pick.kind] === 1 ? '边上的牌先走'
      : '留下的形状进张最多';
  return `${goal}；${why}，${shantenText(pick.shanten)}，进张 ${pick.count} 张`;
}

const pct = (x) => `${Math.round(x * 100)}%`;

const result = (action, reason, info = {}) => ({ action, reason, source: 'local', ...info });

/** 轮到自己打牌时的决定 */
export function decideTurn(view, style = STYLES.balanced) {
  const { actions } = view;
  const hu = actions.find((a) => a.type === 'hu');
  if (hu) return result(hu, '能胡就胡，落袋为安');

  const ctx = buildContext(view);
  const { kongPay } = ctx.rule;
  const { list, threats } = rankDiscards(view, style, ctx);
  const pick = list[0];

  for (const a of actions) {
    if (a.type !== 'angang' && a.type !== 'bugang') continue;
    const own = a.type === 'angang';
    const counts = without(ctx.hand, ...new Array(own ? 4 : 1).fill(a.kind));
    const melds = own
      ? [...ctx.melds, { type: 'angang', kind: a.kind }]
      : ctx.melds.map((m) => (m.type === 'peng' && m.kind === a.kind ? { ...m, type: 'bugang' } : m));
    const e = evaluateHand(counts, melds, ctx, style);
    const gain = ctx.rivals.length * kongPay[a.type];
    // 抢杠在哪种玩法里都算，只能自摸的玩法也不例外
    const robbed = own ? 0 : style.caution * threats.reduce((s, t) => s + t.tenpai * t.hit[a.kind] * t.loss, 0);
    const danger = threats.reduce((s, t) => Math.max(s, t.tenpai), 0);
    const folding = pick.shanten >= 2 && danger > 0.55;
    if (!folding && e.shanten <= Math.min(...list.map((d) => d.shanten)) && e.ev + gain - robbed > pick.score) {
      return result(a, `${own ? '暗杠' : '补杠'}${nameOf(a.kind)}：不倒退向听，先收 ${gain} 分再补一张`, { shanten: e.shanten, route: e.route });
    }
  }

  // 刚摸的那张和手里同牌时，优先打刚摸的
  const same = view.hand.filter((id) => kindOf(id) === pick.kind);
  const tile = same.includes(view.drawn) ? view.drawn : same[0];
  return result({ type: 'discard', tile }, explainDiscard(pick, list, ctx, threats), {
    shanten: pick.shanten, route: pick.route, win: pick.win, risk: pick.risk, list,
  });
}

/** 评估别人打出牌后的每个吃碰杠；stay 是不动的状态 */
export function rankCalls(view, style, ctx = buildContext(view)) {
  const called = kindOf(view.last.tile);
  const stay = evaluateHand(ctx.hand, ctx.melds, ctx, style);
  const list = [];
  for (const a of view.actions) {
    if (a.type === 'pass' || a.type === 'hu') continue;
    if (a.type === 'minggang') {
      const melds = [...ctx.melds, { type: 'minggang', kind: called }];
      const e = evaluateHand(without(ctx.hand, called, called, called), melds, ctx, style);
      // 杠了会倒退向听就不划算
      list.push({ action: a, ...e, score: e.shanten > stay.shanten ? -Infinity : e.ev + ctx.rule.kongPay.minggang });
    } else {
      const used = a.type === 'peng' ? [called, called] : [a.kind, a.kind + 1, a.kind + 2].filter((k) => k !== called);
      const melds = [...ctx.melds, { type: a.type, kind: a.kind }];
      const [then] = rankDiscards(view, style, ctx, melds, without(ctx.hand, ...used)).list;
      list.push({ action: a, ...then, discard: then.kind });
    }
  }
  list.sort((x, y) => y.score - x.score);
  return { stay, list };
}

/** 别人打出牌后，是否吃碰杠胡 */
export function decideClaim(view, style = STYLES.balanced) {
  const { actions } = view;
  const hu = actions.find((a) => a.type === 'hu');
  if (hu) return result(hu, '能胡就胡，落袋为安');

  const ctx = buildContext(view);
  const called = kindOf(view.last.tile);
  const { stay, list } = rankCalls(view, style, ctx);
  const best = list[0];
  const verb = { chi: '吃', peng: '碰', minggang: '直杠' };
  if (best && best.score > stay.ev * style.callEdge + 0.15) {
    const fan = best.action.type !== 'chi' && ctx.honorFan(called) ? '直接得番，' : '';
    const step = best.shanten < stay.shanten ? `进到${shantenText(best.shanten)}` : `保持${shantenText(best.shanten)}`;
    const route = best.route === '普通胡' || best.route === '听牌' ? '' : `，往${best.route}靠`;
    return result(best.action, `${verb[best.action.type]}${nameOf(called)}：${fan}${step}${route}`, { shanten: best.shanten, route: best.route });
  }
  const why = best && best.shanten < stay.shanten ? '吃碰虽能快一步，但番数或安全不划算' : '吃碰不能让手牌更快';
  return result(actions.find((a) => a.type === 'pass'), why, { shanten: stay.shanten, route: stay.route });
}

/** 换三张：比较每门里最弱的三张，看交出去后剩下的牌有多好 */
export function decideExchange(view, style = STYLES.balanced) {
  const counts = new Array(KINDS).fill(0);
  for (const t of view.hand) counts[kindOf(t)]++;
  // 每张牌的用处：同张和相邻的牌越多越有用
  const worth = (k) => {
    const near = (d) => (Math.floor((k + d) / 9) === suitOf(k) && k + d >= 0 ? counts[k + d] : 0);
    return (counts[k] - 1) * 3 + (counts[k] >= 3 ? 6 : 0) + (near(-1) + near(1)) * 2 + near(-2) + near(2) - (isYaochu(k) ? 0.5 : 0);
  };
  let best = null;
  for (const suit of [0, 1, 2]) {
    const own = view.hand.filter((t) => suitOf(kindOf(t)) === suit).sort((a, b) => worth(kindOf(a)) - worth(kindOf(b)));
    if (own.length < 3) continue;
    const tiles = own.slice(0, 3);
    // 张数越少越该走，方便定缺
    const cost = tiles.reduce((s, t) => s + worth(kindOf(t)), 0) + own.length * 2.5;
    if (!best || cost < best.cost) best = { suit, tiles, cost, count: own.length };
  }
  if (!canExchange(view.hand, best.tiles)) throw new Error('换三张选择有误');
  return result({ type: 'exchange', tiles: best.tiles }, `${'万筒条'[best.suit]}子只有 ${best.count} 张，送走最没用的三张`, { style: style.id });
}

/** 定缺：缺哪门后剩下的牌最好，就缺哪门 */
export function decideLack(view, style = STYLES.balanced) {
  const ctx = buildContext(view);
  const options = [0, 1, 2].map((suit) => {
    const count = view.hand.filter((t) => suitOf(kindOf(t)) === suit).length;
    const e = evaluateHand(ctx.hand, ctx.melds, { ...ctx, lack: suit }, style);
    return { suit, count, score: e.shanten * 10 - e.ev * 0.1 + count * 2 };
  }).sort((a, b) => a.score - b.score);
  const { suit, count } = options[0];
  return result({ type: 'lack', suit }, count ? `${'万筒条'[suit]}子只有 ${count} 张，最弱，定它` : `手里没有${'万筒条'[suit]}子，天然缺门`);
}

const DECIDERS = { exchange: decideExchange, lack: decideLack, claim: decideClaim, act: decideTurn };
export const decide = (view, style) => DECIDERS[view.phase](view, style);

