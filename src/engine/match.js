// 一场比赛：管理坐庄、圈风和总分。
import { makeRng } from './tiles.js';
import { Round } from './round.js';

export const START_SCORE = 1000;

export class Match {
  /** @param {{circles?:number, seed?:number}} o circles 打几圈（1..4） */
  constructor({ circles = 1, seed = Math.floor(Math.random() * 2 ** 32) } = {}) {
    this.circles = circles;
    this.seed = seed;
    this.index = 0; // 已开的局数，同时决定每局洗牌的种子
    this.scores = [START_SCORE, START_SCORE, START_SCORE, START_SCORE];
    this.firstDealer = Math.floor(makeRng(seed)() * 4);
    this.dealer = this.firstDealer;
    this.roundWind = 0;
    this.streak = 0; // 连庄次数
    this.history = [];
    this.over = false;
    this.round = null;
  }

  static restore(data) {
    const m = Object.assign(Object.create(Match.prototype), data);
    if (m.round) m.round = Round.restore(m.round);
    return m;
  }

  startRound() {
    this.index++;
    this.round = new Round({
      dealer: this.dealer,
      roundWind: this.roundWind,
      rng: makeRng(this.seed + this.index * 7919),
    });
    return this.round;
  }

  /** 一局结束后结算，并决定下一局的庄家；打完则 over 为 true */
  settle() {
    const { result, deltas } = this.round;
    this.scores = this.scores.map((s, i) => s + deltas[i]);
    this.history.push({
      type: result.type, winner: result.winner ?? null, loser: result.loser ?? null,
      fan: result.fan ?? 0, deltas: deltas.slice(), dealer: this.dealer,
    });
    if (result.type === 'hu' && result.winner === this.dealer) { this.streak++; return; }
    this.streak = 0;
    this.dealer = (this.dealer + 1) % 4;
    if (this.dealer === this.firstDealer) {
      this.roundWind++;
      if (this.roundWind >= this.circles) { this.over = true; this.roundWind = this.circles - 1; }
    }
  }
}
