// 风险估计，对应 docs/playbook.md 第四节第 5、8、10 条。
import { KINDS, isHonor, kindOf, suitOf } from '../engine/tiles.js';
import { unitOf } from '../engine/score.js';
import { readMelds } from './context.js';

/** 某家此刻已经听牌的概率：看巡目、副露数，以及最近是不是一直摸切 */
export function tenpaiChance(ctx, seat) {
  const { melds, discards } = ctx.view.players[seat];
  const open = melds.filter((m) => m.type !== 'angang').length;
  if (open === 4) return 1;
  // 系数按 scripts/simulate.mjs 的自对弈统计校准
  const t = discards.length;
  let p = 0.38 * ctx.rule.tempo * Math.min(1.2, t / 17) ** 1.4;
  p = open === 3 ? p + 0.35 : p * [1, 1.35, 1.7][open];
  const recent = discards.slice(-3);
  if (t >= 6 && recent.length === 3 && recent.every((d) => d.fromDraw)) p *= 1.25;
  return Math.min(p, 0.92);
}

/**
 * 假设某家已听牌，每种牌正好是他要的牌的概率。
 * 枚举所有等待形状，用剩余张数加权，于是壁、绝张、生张都自然体现出来。
 */
export function hitChances(ctx, seat) {
  const { left } = ctx;
  const { discards } = ctx.view.players[seat];
  const read = readMelds(ctx, seat);
  const w = new Array(KINDS).fill(0);
  for (let k = 0; k < KINDS; k++) {
    // 我打出的这张在 left 里已不计，left 就是别人手里或牌墙里的张数
    let x = 0.9 * (left[k] * (left[k] - 1)) / 2 + 0.55 * left[k]; // 双碰、单骑
    if (!isHonor(k)) {
      const r = k % 9;
      const pair = (a, b) => left[k + a] * left[k + b];
      if (r >= 3) x += pair(-1, -2); // 两面的上端，如 45 等 6
      if (r <= 5) x += pair(1, 2); // 两面的下端，如 45 等 3
      if (r === 2) x += pair(-1, -2) * 0.45; // 12 等 3，边张
      if (r === 6) x += pair(1, 2) * 0.45; // 89 等 7
      if (r >= 1 && r <= 7) x += pair(-1, 1) * 0.4; // 嵌张
    }
    if (read.flush >= 0) x *= suitOf(k) === read.flush ? 2.5 : isHonor(k) ? 1.2 : 0.2;
    w[k] = x;
  }
  // 对手自己打过的、以及筋牌：没有振听，所以只降低、不清零
  const own = new Set(discards.map((d) => kindOf(d.tile)));
  for (const k of own) w[k] *= 0.3;
  for (let k = 0; k < 27; k++) {
    if (own.has(k)) continue;
    const r = k % 9;
    const low = r >= 3 && own.has(k - 3);
    const high = r <= 5 && own.has(k + 3);
    if ((low && high) || (low && r > 5) || (high && r < 3)) w[k] *= 0.6;
  }
  // 归一：平均一手听牌约有 1.8 种等待
  // 血战：对手定缺的那门，他绝对胡不了
  const { lack } = ctx.view.players[seat];
  if (lack >= 0) for (let k = 0; k < 27; k++) if (suitOf(k) === lack) w[k] = 0;
  const total = w.reduce((a, b) => a + b, 0) || 1;
  const hit = w.map((x) => Math.min(0.5, (1.8 * x) / total));
  // 熟张：他上次出牌之后别人打过而他没胡的牌，几乎安全
  const mark = discards.at(-1)?.order ?? -1;
  for (const p of ctx.view.players) {
    for (const d of p.discards) if (d.order >= mark && d.order >= 0) hit[kindOf(d.tile)] *= 0.08;
  }
  return hit;
}

/** 点炮给某家大概要赔多少分 */
export function expectedLoss(ctx, seat) {
  const { fan } = readMelds(ctx, seat);
  const open = ctx.view.players[seat].melds.filter((m) => m.type !== 'angang').length;
  const { rule } = ctx;
  const guess = fan + (open ? 0.9 : rule.blood ? 1.2 : 2);
  const dealer = rule.dealerDouble && (seat === ctx.dealer || ctx.isDealer) ? 2 : 1;
  return rule.ronShares * unitOf(guess, rule.maxFan) * dealer;
}

/** 打出每种牌的预期损失（分） */
export function riskTable(ctx) {
  const risk = new Array(KINDS).fill(0);
  const threats = [];
  for (const s of ctx.rivals) {
    const p = tenpaiChance(ctx, s);
    const loss = expectedLoss(ctx, s);
    const hit = hitChances(ctx, s);
    // 只能自摸的玩法不会点炮
    if (ctx.rule.ron) for (let k = 0; k < KINDS; k++) risk[k] += p * hit[k] * loss;
    threats.push({ seat: s, tenpai: p, loss, hit });
  }
  return { risk, threats };
}
