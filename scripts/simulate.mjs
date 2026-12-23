// 让本地 AI 自己打很多局，看牌风差异和整体数据是否合理。
// 用法：node scripts/simulate.mjs [局数=200] [四家牌风，逗号分隔] [规则=classic]
import { makeRng, toCounts } from '../src/engine/tiles.js';
import { shanten } from '../src/engine/shanten.js';
import { Round } from '../src/engine/round.js';
import { decide } from '../src/ai/local.js';
import { STYLES } from '../src/ai/styles.js';
import { RULES } from '../src/engine/rules.js';

const rounds = Number(process.argv[2] ?? 200);
const lineup = (process.argv[3] ?? 'balanced,speed,builder,guard').split(',');
const rules = process.argv[4] ?? 'classic';
const { players, wild } = RULES[rules];
const rng = makeRng(Number(process.env.SEED ?? 2024));
const stat = lineup.map(() => ({ win: 0, tsumo: 0, dealIn: 0, points: 0, fan: 0, calls: 0 }));
const tenpaiAt = {};
const fanNames = {};
let draws = 0;
let turns = 0;
let hands = 0;
let slowest = 0;
let decisions = 0;
const t0 = performance.now();

for (let g = 0; g < rounds; g++) {
  // 座位轮换，避免坐庄优势偏向某种牌风
  const seatStyle = Array.from({ length: players }, (_, s) => (s + g) % lineup.length);
  const round = new Round({ rules, dealer: Math.floor(g / 4) % players, roundWind: 0, rng });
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
      if (shanten(toCounts(rest), s.melds.length, wild) === 0) row[1]++;
    }
    round.act(seat, action);
  }
  const { deltas, seats } = round;
  deltas.forEach((d, s) => { stat[seatStyle[s]].points += d; });
  seats.forEach((s, i) => { if (s.melds.some((m) => m.type !== 'angang')) stat[seatStyle[i]].calls++; });
  if (!round.wins.length) { draws++; continue; }
  hands += round.wins.length;
  for (const w of round.wins) {
    turns += seats[w.winner].discards.length;
    const mine = stat[seatStyle[w.winner]];
    mine.win++;
    mine.fan += w.fan;
    if (w.loser === null) mine.tsumo++;
    else stat[seatStyle[w.loser]].dealIn++;
    for (const f of w.fans) fanNames[f.name] = (fanNames[f.name] ?? 0) + 1;
  }
}

// 每种牌风实际参加的局数
const played = (rounds * players) / lineup.length;
const p = (x) => `${((100 * x) / played).toFixed(1)}%`;
console.table(stat.map((s, i) => ({
  牌风: STYLES[lineup[i]].name, 胡牌率: p(s.win), 自摸: p(s.tsumo), 放炮率: p(s.dealIn),
  平均番: (s.fan / Math.max(1, s.win)).toFixed(2), 副露率: p(s.calls), 局均得分: (s.points / played).toFixed(2),
})));
console.log(`${RULES[rules].name}：流局 ${((100 * draws) / rounds).toFixed(1)}%，胡牌平均第 ${(turns / Math.max(1, hands)).toFixed(1)} 巡，决策 ${decisions} 次，最慢 ${slowest.toFixed(0)} ms，每局 ${((performance.now() - t0) / rounds).toFixed(0)} ms`);
console.log('打出第 n 张后听牌的比例：', Object.entries(tenpaiAt).filter(([n]) => [6, 8, 10, 12, 14, 16].includes(+n)).map(([n, [a, b]]) => `${n}巡 ${Math.round((100 * b) / a)}%`).join('  '));
console.log('番种：', Object.entries(fanNames).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} ${c}`).join('  '));
