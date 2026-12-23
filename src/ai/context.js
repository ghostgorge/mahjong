// 从一家的视角整理出估值需要的公共信息，只用 view 里的可见内容。
import { RULES } from '../engine/rules.js';
import { isDragon, isKong, kindOf, meldKinds, suitOf, toCounts, EAST } from '../engine/tiles.js';

export function buildContext(view) {
  const rule = RULES[view.rules ?? 'classic'];
  const lack = view.players[view.seat].lack ?? -1;
  const n = view.players.length;
  const hand = toCounts(view.hand);
  const seen = hand.slice(); // 自己看得到的每种牌张数
  for (const p of view.players) {
    for (const m of p.melds) for (const k of meldKinds(m)) seen[k]++;
    // 被吃碰杠走的牌已经算在副露里
    for (const d of p.discards) if (!d.claimed) seen[kindOf(d.tile)]++;
  }
  const left = seen.map((c, k) => (rule.inPlay(k) ? Math.max(0, 4 - c) : 0));
  const wind = (seat) => (seat - view.dealer + n) % n;
  const rivals = view.players.map((_, s) => s).filter((s) => s !== view.seat && !view.players[s].won);
  return {
    view,
    rule,
    wild: rule.wild,
    lack,
    rivals, // 还在场的对手
    seat: view.seat,
    hand,
    melds: view.players[view.seat].melds,
    left,
    unseen: left.reduce((a, b) => a + b, 0),
    turnsLeft: view.remaining / (rivals.length + 1),
    /** 第几巡 */
    turn: 1 + Math.max(...view.players.map((p) => p.discards.length)),
    seatWind: wind(view.seat),
    roundWind: view.roundWind,
    dealer: view.dealer,
    isDealer: view.seat === view.dealer,
    /** 这种牌成刻时给 seat 带来的番 */
    honorFan(kind, seat = view.seat) {
      if (kind < EAST || rule.blood || rule.wild >= 0) return 0;
      if (isDragon(kind)) return 1;
      return (kind === EAST + view.roundWind ? 1 : 0) + (kind === EAST + wind(seat) ? 1 : 0);
    },
  };
}

/** 一家副露透露的信息：大概率的花色、已经亮明的番 */
export function readMelds(ctx, seat) {
  const { melds, discards } = ctx.view.players[seat];
  let fan = 0;
  const suits = new Set();
  for (const m of melds) {
    if (m.type !== 'chi') fan += ctx.honorFan(m.kind, seat);
    if (m.kind < 27) suits.add(suitOf(m.kind));
  }
  let flush = -1;
  const open = melds.length;
  if (open >= 2 && suits.size === 1) {
    const [suit] = suits;
    const thrown = discards.filter((d) => suitOf(kindOf(d.tile)) === suit).length;
    if (thrown <= Math.max(1, discards.length * 0.15)) { flush = suit; fan += 2; }
  }
  if (open >= 2 && melds.every((m) => m.type !== 'chi')) fan += 1;
  return { fan, flush, kongs: melds.filter(isKong).length };
}

