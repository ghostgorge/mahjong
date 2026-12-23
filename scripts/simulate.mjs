// 让本地 AI 自己打很多局，看牌风差异和整体数据是否合理。
// 用法：node scripts/simulate.mjs [局数=200] [四家牌风，逗号分隔]
import { makeRng, toCounts } from '../src/engine/tiles.js';
import { shanten } from '../src/engine/shanten.js';
import { Round } from '../src/engine/round.js';
import { decide } from '../src/ai/local.js';
import { STYLES } from '../src/ai/styles.js';

const rounds = Number(process.argv[2] ?? 200);
const lineup = (process.argv[3] ?? 'balanced,speed,builder,guard').split(',');
const rng = makeRng(Number(process.env.SEED ?? 2024));
const stat = lineup.map(() => ({ win: 0, tsumo: 0, dealIn: 0, points: 0, fan: 0, calls: 0 }));
const tenpaiAt = {};
const fanNames = {};
let draws = 0;
let turns = 0;
let slowest = 0;
let decisions = 0;
const t0 = performance.now();

for (let g = 0; g < rounds; g++) {
  // 座位轮换，避免坐庄优势偏向某种牌风
  const seatStyle = [0, 1, 2, 3].map((s) => (s + g) % 4);
  const round = new Round({ dealer: Math.floor(g / 4) % 4, roundWind: 0, rng });
  while (round.phase !== 'over') {
    const seat = round.pendingSeats()[0];
    const at = performance.now();
    const { action } = decide(round.viewFor(seat), STYLES[lineup[seatStyle[seat]]]);
    slowest = Math.max(slowest, performance.now() - at);
    decisions++;
    if (action.type === 'discard') {
      const s = round.seats[seat];
      const n = s.discards.length + 1;
      const rest = s.hand.filter((t) => t !== action.tile);
      const row = (tenpaiAt[n] ??= [0, 0]);
      row[0]++;
      if (shanten(toCounts(rest), s.melds.length) === 0) row[1]++;
    }
    round.act(seat, action);
  }
  const { result, deltas, seats } = round;
  deltas.forEach((d, s) => { stat[seatStyle[s]].points += d; });
  seats.forEach((s, i) => { if (s.melds.some((m) => m.type !== 'angang')) stat[seatStyle[i]].calls++; });
  if (result.type === 'draw') { draws++; continue; }
  turns += seats[result.winner].discards.length;
  const w = stat[seatStyle[result.winner]];
  w.win++;
  w.fan += result.fan;
  if (result.loser === null) w.tsumo++;
  else stat[seatStyle[result.loser]].dealIn++;
  for (const f of result.fans) fanNames[f.name] = (fanNames[f.name] ?? 0) + 1;
}

const p = (x) => `${((100 * x) / rounds).toFixed(1)}%`;
console.table(stat.map((s, i) => ({
  牌风: STYLES[lineup[i]].name, 胡牌率: p(s.win), 自摸: p(s.tsumo), 放炮率: p(s.dealIn),
  平均番: (s.fan / Math.max(1, s.win)).toFixed(2), 副露率: p(s.calls), 局均得分: (s.points / rounds).toFixed(2),
})));
console.log(`流局 ${p(draws)}，胡牌平均第 ${(turns / Math.max(1, rounds - draws)).toFixed(1)} 巡，决策 ${decisions} 次，最慢 ${slowest.toFixed(0)} ms，每局 ${((performance.now() - t0) / rounds).toFixed(0)} ms`);
console.log('打出第 n 张后听牌的比例：', Object.entries(tenpaiAt).filter(([n]) => [6, 8, 10, 12, 14, 16].includes(+n)).map(([n, [a, b]]) => `${n}巡 ${Math.round((100 * b) / a)}%`).join('  '));
console.log('番种：', Object.entries(fanNames).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} ${c}`).join('  '));
