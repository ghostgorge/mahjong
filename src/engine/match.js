// 一场比赛：管理坐庄、圈风和总分。
import { makeRng } from './tiles.js';
import { RULES } from './rules.js';
import { Round } from './round.js';

export const START_SCORE = 1000;

export class Match {
  /** @param {{rules?:string, circles?:number, seed?:number}} o circles 打几圈；按局数算的玩法，一圈为四局 */
  constructor({ rules = 'classic', circles = 1, seed = Math.floor(Math.random() * 2 ** 32) } = {}) {
    const n = RULES[rules].players;
    this.rules = rules;
    this.circles = circles;
    this.seed = seed;
    this.index = 0; // 已开的局数，同时决定每局洗牌的种子
    this.scores = new Array(n).fill(START_SCORE);
    this.firstDealer = Math.floor(makeRng(seed)() * n);
    this.dealer = this.firstDealer;
    this.roundWind = 0;
    this.streak = 0; // 连庄次数
    this.history = [];
    this.over = false;
    this.round = null;
  }

  static restore(data) {
    const m = Object.assign(Object.create(Match.prototype), data);
    m.rules ??= 'classic';
    if (m.round) m.round = Round.restore(m.round);
    return m;
  }

  /** 按局数算的玩法一共打几局；按圈算的为 null */
  get total() { return RULES[this.rules].match === 'count' ? this.circles * 4 : null; }

  startRound() {
    this.index++;
    this.round = new Round({
      rules: this.rules,
      dealer: this.dealer,
      roundWind: this.roundWind,
      rng: makeRng(this.seed + this.index * 7919),
    });
    return this.round;
  }

  /** 一局结束后结算，并决定下一局的庄家；打完则 over 为 true */
  settle() {
    const { result, deltas, wins = [] } = this.round;
    this.scores = this.scores.map((s, i) => s + deltas[i]);
    this.history.push({
      type: result.type,
      wins: wins.map(({ winner, loser, fan }) => ({ winner, loser, fan })),
      deltas: deltas.slice(),
      dealer: this.dealer,
    });
    // 一炮多响时放炮者坐庄，否则最先胡的人坐庄
    const first = wins[0];
    const together = wins.filter((w) => first && w.tile === first.tile);
    const heir = !first ? null : together.length > 1 ? first.loser : (result.winner ?? first.winner);
    if (this.total !== null) {
      if (heir !== null) {
        this.streak = heir === this.dealer ? this.streak + 1 : 0;
        this.dealer = heir;
      }
      if (this.index >= this.total) this.over = true;
      return;
    }
    if (result.type === 'hu' && result.winner === this.dealer) { this.streak++; return; }
    this.streak = 0;
    this.dealer = (this.dealer + 1) % this.scores.length;
    if (this.dealer === this.firstDealer) {
      this.roundWind++;
      if (this.roundWind >= this.circles) { this.over = true; this.roundWind = this.circles - 1; }
    }
  }
}
