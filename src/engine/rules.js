// 四种对局的规则表。引擎、AI、界面都从这里取差异，避免到处判断玩法名称。
// tempo 是相对大众麻将的听牌快慢，按 scripts/simulate.mjs 的统计取值。
import { ZHONG, isHonor, suitOf } from './tiles.js';
import { BASE, scoreHand, scoreHongzhong, scoreSichuan, unitOf } from './score.js';

export const RULES = {
  classic: {
    id: 'classic', tempo: 1, name: '大众麻将', players: 4,
    inPlay: () => true, wild: -1,
    chi: true, ron: true, maxFan: 6,
    kongPay: { minggang: 3 * BASE, bugang: BASE, angang: 2 * BASE },
    ronShares: 3, dealerDouble: true,
    match: 'circle',
    score: scoreHand,
  },
  sichuan: {
    id: 'sichuan', tempo: 2, name: '血战到底', players: 4,
    inPlay: (k) => k < 27, wild: -1,
    chi: false, ron: true, maxFan: 5,
    kongPay: { minggang: 2 * BASE, bugang: BASE, angang: 2 * BASE },
    ronShares: 1, dealerDouble: false,
    exchange: true, lack: true, blood: true,
    match: 'count',
    score: scoreSichuan,
  },
  hongzhong: {
    id: 'hongzhong', tempo: 3.5, name: '红中癞子', players: 4,
    inPlay: (k) => k < 27 || k === ZHONG, wild: ZHONG,
    chi: false, ron: false, maxFan: 4,
    kongPay: { minggang: 3 * BASE, bugang: BASE, angang: 2 * BASE },
    ronShares: 3, dealerDouble: false,
    birds: 4,
    match: 'count',
    score: scoreHongzhong,
  },
  duel: {
    id: 'duel', tempo: 2.2, name: '二人麻将', players: 2,
    inPlay: (k) => isHonor(k) || suitOf(k) === 0, wild: -1,
    chi: true, ron: true, maxFan: 6,
    kongPay: { minggang: 3 * BASE, bugang: BASE, angang: 2 * BASE },
    ronShares: 1, dealerDouble: false,
    match: 'circle',
    score: (h) => scoreHand({ ...h, oneSuit: true }),
  },
};

/** 抓鸟时算中的牌：一、五、九和红中 */
export const isBird = (kind) => kind === ZHONG || (kind < 27 && kind % 9 % 4 === 0);

/**
 * 一次胡牌的分数变动，总和为 0。
 * @param {object} rule
 * @param {{winner:number, loser?:number|null, dealer:number, fan:number, payers:number[], birds?:number}} w
 *   payers 是自摸时要付钱的座位
 */
export function settleWin(rule, { winner, loser = null, dealer, fan, payers, birds = 0 }) {
  const deltas = new Array(rule.players).fill(0);
  const unit = unitOf(fan, rule.maxFan) * (1 + birds);
  const pay = (seat, amount) => {
    const due = amount * (rule.dealerDouble && (seat === dealer || winner === dealer) ? 2 : 1);
    deltas[seat] -= due;
    deltas[winner] += due;
  };
  if (loser === null) for (const s of payers) pay(s, unit);
  else pay(loser, unit * rule.ronShares);
  return deltas;
}
