import test from 'node:test';
import assert from 'node:assert/strict';
import { ZHONG, countsOf, kindOf, makeRng, nameOf, parseKinds, suitOf, toCounts } from '../src/engine/tiles.js';
import { shanten, shantenPairs, shantenStandard, waitsOf } from '../src/engine/shanten.js';
import { scoreHand, scoreHongzhong, scoreSichuan, unitOf } from '../src/engine/score.js';
import { RULES, isBird, settleWin } from '../src/engine/rules.js';
import { Round } from '../src/engine/round.js';
import { Match, START_SCORE } from '../src/engine/match.js';

const c = (t) => countsOf(parseKinds(t));
const meld = (type, text) => ({ type, kind: parseKinds(text)[0], tiles: [] });

test('向听数：已知牌例', () => {
  for (const [hand, melds, want] of [
    ['123m456p789s11122z', 0, -1],
    ['123m456p789s1112z', 0, 0],
    ['123m456p78s11z22z3z', 0, 1],
    ['147m258p369s1234z', 0, 6],
    ['1122m3344p5566s7z', 0, 0],
    ['19m19p19s1234567z', 0, 0],
    ['19m19p19s12345677z', 0, -1],
    ['1112345678999m', 0, 0],
    ['11m', 4, -1],
    ['1m', 4, 0],
    ['12m55p', 3, 0],
  ]) assert.equal(shanten(c(hand), melds), want, hand);
  assert.equal(shantenPairs(c('1111m2233p4455s66z')), -1);
});

/** 独立的暴力解：枚举换牌，看最少几步能胡 */
function bruteWin(counts, melds) {
  const need = 4 - melds;
  const walk = (cc, sets, pair) => {
    const i = cc.findIndex((n) => n > 0);
    if (i < 0) return sets === need && pair;
    if (cc[i] >= 3) { const d = cc.slice(); d[i] -= 3; if (walk(d, sets + 1, pair)) return true; }
    if (!pair && cc[i] >= 2) { const d = cc.slice(); d[i] -= 2; if (walk(d, sets, true)) return true; }
    if (i < 27 && i % 9 < 7 && cc[i + 1] && cc[i + 2]) {
      const d = cc.slice(); d[i]--; d[i + 1]--; d[i + 2]--;
      if (walk(d, sets + 1, pair)) return true;
    }
    return false;
  };
  return walk(counts, 0, false);
}

test('向听数：与暴力解逐一对照（随机小手牌）', () => {
  const rng = makeRng(7);
  for (let n = 0; n < 400; n++) {
    // 两组面子加一对将（2 副露），只用一门花色，牌少，暴力可行
    const pool = Array.from({ length: 36 }, (_, i) => i);
    const hand = [];
    for (let i = 0; i < 7; i++) hand.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    const counts = toCounts(hand);
    const ready = [];
    for (let k = 0; k < 34; k++) {
      if (counts[k] === 4) continue;
      const d = counts.slice(); d[k]++;
      if (bruteWin(d, 2)) ready.push(k);
    }
    const s = shantenStandard(counts, 2);
    if (ready.length) assert.equal(s, 0, hand.map((t) => nameOf(kindOf(t))).join(' '));
    assert.deepEqual(waitsOf(counts, [{}, {}]), ready);
  }
});

function score(hand, win, extra = {}) {
  const winKind = parseKinds(win)[0];
  return scoreHand({ counts: c(hand), melds: [], winKind, selfDraw: false, seatWind: 1, roundWind: 0, ...extra });
}
const names = (r) => r.fans.map((f) => f.name).sort();

test('番种', () => {
  const cases = [
    ['123m456p789s234p99s', '4p', {}, 2, ['平和', '门前清']],
    ['234m456p678s345p88s', '5p', { selfDraw: true }, 4, ['平和', '断幺', '自摸', '门前清']],
    ['123456789m11p234s', '4s', {}, 4, ['一条龙', '平和', '门前清']],
    ['234m234p234s567m99p', '7m', {}, 4, ['三色同顺', '平和', '门前清']],
    ['1122m3344p5566s77z', '7z', {}, 2, ['七对']],
    ['1111m3344p5566s77z', '7z', {}, 4, ['龙七对']],
    ['123456m789m11122z', '1z', {}, 6, ['一条龙', '混一色', '圈风刻', '门前清']],
    ['1113456m22m777m88m', '8m', {}, null],
    ['11122233344455m', '5m', {}, 6, null],
    ['19m19p19s12345677z', '7z', {}, 6, ['十三幺']],
    ['11123456789995m', '5m', {}, 6, ['九莲宝灯']],
    ['111m222p333s444p55z', '5z', {}, 6, ['四暗刻']],
    ['111m222p333s444p55z', '4p', {}, 5, ['三暗刻', '碰碰胡', '门前清'].sort()],
    ['555z666z777z123m99p', '9p', {}, 6, ['大三元']],
    ['23423466888s666z', '6z', {}, 6, ['绿一色']],
  ];
  for (const [hand, win, extra, fan, want] of cases) {
    const r = score(hand, win, extra);
    if (fan === null) { assert.equal(r, null, hand); continue; }
    assert.ok(r, hand);
    assert.equal(r.fan, fan, `${hand} ${JSON.stringify(r.fans)}`);
    if (want) assert.deepEqual(names(r), want.slice().sort(), hand);
  }
  // 有副露
  const open = score('55z', '5z', { melds: [meld('chi', '1m'), meld('peng', '2p'), meld('chi', '7s'), meld('peng', '6z')] });
  assert.deepEqual(names(open), ['全求人', '箭刻·发']);
  // 小三元：箭刻另计
  const small = score('77z456m', '6m', { melds: [meld('peng', '5z'), meld('peng', '6z'), meld('chi', '7s')] });
  assert.equal(small.fan, 4);
});

test('算分：点炮独付三份、自摸各付一份、庄家翻倍', () => {
  assert.deepEqual([0, 1, 2, 6, 9].map((f) => unitOf(f)), [2, 4, 8, 128, 128]);
  const { classic, sichuan, hongzhong, duel } = RULES;
  const all = [0, 1, 2, 3];
  assert.deepEqual(settleWin(classic, { winner: 1, loser: 2, dealer: 0, fan: 1, payers: all }), [0, 12, -12, 0]);
  assert.deepEqual(settleWin(classic, { winner: 1, loser: 0, dealer: 0, fan: 1, payers: all }), [-24, 24, 0, 0]);
  assert.deepEqual(settleWin(classic, { winner: 1, dealer: 0, fan: 1, payers: [0, 2, 3] }), [-8, 16, -4, -4]);
  assert.deepEqual(settleWin(classic, { winner: 0, dealer: 0, fan: 1, payers: [1, 2, 3] }), [24, -8, -8, -8]);
  assert.deepEqual(settleWin(sichuan, { winner: 1, loser: 2, dealer: 1, fan: 2, payers: all }), [0, 8, -8, 0]);
  assert.deepEqual(settleWin(sichuan, { winner: 1, dealer: 1, fan: 9, payers: [3] }), [0, 64, 0, -64]);
  assert.deepEqual(settleWin(hongzhong, { winner: 1, dealer: 1, fan: 0, payers: [0, 2, 3], birds: 2 }), [-6, 18, -6, -6]);
  assert.deepEqual(settleWin(duel, { winner: 0, loser: 1, dealer: 1, fan: 0, payers: [1] }), [2, -2]);
  assert.deepEqual(parseKinds('159m5p9s5z').map(isBird), [true, true, true, true, true, true]);
  assert.equal(isBird(parseKinds('2m')[0]), false);
});

/** 按指定手牌拼出牌墙：hands 从庄家开始，draws 为之后依次摸的牌 */
function stackedWall(hands, draws, tail = '') {
  const pool = new Map();
  for (let id = 0; id < 136; id++) pool.set(kindOf(id), [...(pool.get(kindOf(id)) ?? []), id]);
  const take = (k) => { const id = pool.get(k).shift(); assert.ok(id !== undefined, `牌不够 ${nameOf(k)}`); return id; };
  const dealt = hands.map((h) => { const ks = parseKinds(h); assert.equal(ks.length, 13, h); return ks.map(take); });
  const next = parseKinds(draws).map(take);
  const end = parseKinds(tail).map(take);
  const rest = [...pool.values()].flat();
  const wall = [];
  for (let i = 0; i < 13; i++) for (let s = 0; s < 4; s++) wall.push(dealt[s][i]);
  return [...wall, ...next, ...rest, ...end.reverse()];
}
const tileIn = (round, seat, text) => round.seats[seat].hand.find((id) => kindOf(id) === parseKinds(text)[0]);

test('优先级：胡 > 碰 > 吃，多家胡时离放炮者近者先', () => {
  const wall = stackedWall([
    '1479m258p369s123z', // 庄
    '23m456p789s11144z', // 听一四万，也能吃一万
    '11m258p147s22555z', // 能碰一万
    '23m123p789p66677z', // 听一四万
  ], '9s');
  const r = new Round({ dealer: 0, wall });
  r.act(0, { type: 'discard', tile: tileIn(r, 0, '1m') });
  assert.equal(r.phase, 'claim');
  assert.deepEqual(r.pendingSeats(), [1, 2, 3]);
  r.act(2, { type: 'peng', kind: 0 });
  assert.equal(r.phase, 'claim', '还有人可能胡，碰要等');
  r.act(3, { type: 'hu' });
  assert.equal(r.phase, 'claim', '座位 1 更近，仍要等它表态');
  r.act(1, { type: 'pass' });
  assert.equal(r.result.winner, 3);
  assert.equal(r.result.loser, 0);
  assert.equal(r.deltas.reduce((a, b) => a + b), 0);
});

test('碰后补杠可以被抢杠胡；杠没成就没有杠分', () => {
  const wall = stackedWall([
    '1479m258p369s123z',
    '11m258p147s22555z',
    '23m456p789s11444z', // 听一四万
    '369m147p258s3367z',
  ], '9s1m');
  const r = new Round({ dealer: 0, wall });
  r.act(0, { type: 'discard', tile: tileIn(r, 0, '1m') });
  r.act(2, { type: 'pass' });
  r.act(1, { type: 'peng', kind: 0 });
  assert.ok(!r.legalActions(1).some((a) => a.type !== 'discard'), '碰后只能打牌');
  // 把剩下的一万塞给座位 1 再轮回来：直接构造局面
  r.act(1, { type: 'discard', tile: tileIn(r, 1, '8p') });
  while (r.turn !== 1 || r.phase !== 'act') {
    const seat = r.pendingSeats()[0];
    const pass = r.legalActions(seat).find((a) => a.type === 'pass');
    if (pass) { r.act(seat, pass); continue; }
    const s = r.seats[seat];
    const own = s.hand.find((id) => kindOf(id) === 0);
    if (own !== undefined) { // 与牌墙顶交换，让座位 1 摸到
      const at = r.head + ((1 - seat + 4) % 4) - 1;
      [r.wall[at], s.hand[s.hand.indexOf(own)]] = [own, r.wall[at]];
      s.drawn = s.hand.at(-1);
    }
    r.act(seat, { type: 'discard', tile: s.hand.at(-1) });
  }
  const gang = r.legalActions(1).find((a) => a.type === 'bugang');
  assert.ok(gang);
  r.act(1, gang);
  assert.equal(r.phase, 'claim');
  r.act(2, { type: 'hu' });
  assert.ok(r.result.fans.some((f) => f.name === '抢杠胡'));
  assert.deepEqual(r.result.kong, [0, 0, 0, 0]);
});

test('暗杠收钱并从牌尾补牌', () => {
  const wall = stackedWall(['1111m258p369s123z', '247m258p369s1234z', '347m258p369s4567z', '258m147p147s4567z'], '9s', '9p');
  const r = new Round({ dealer: 0, wall });
  r.act(0, { type: 'angang', kind: 0 });
  assert.deepEqual(r.deltas, [12, -4, -4, -4]);
  assert.equal(kindOf(r.seats[0].drawn), parseKinds('9p')[0]);
});

test('非法动作被拒绝', () => {
  const r = new Round({ rng: makeRng(1) });
  assert.throws(() => r.act(1, { type: 'discard', tile: r.seats[1].hand[0] }));
  assert.throws(() => r.act(0, { type: 'discard', tile: r.seats[1].hand[0] }));
});

test('视角不泄露别人的手牌与牌墙', () => {
  const r = new Round({ rng: makeRng(3) });
  const view = r.viewFor(2);
  const text = JSON.stringify(view);
  assert.ok(!('wall' in view));
  for (const p of view.players) assert.ok(!('hand' in p));
  assert.deepEqual(view.hand, r.seats[2].hand);
  assert.ok(!text.includes('"drawn":' + r.seats[0].drawn));
});

/** 换三张：随便挑一门够三张的 */
function anyThree(hand) {
  for (const suit of [0, 1, 2]) {
    const own = hand.filter((t) => suitOf(kindOf(t)) === suit);
    if (own.length >= 3) return own.slice(0, 3);
  }
  throw new Error('不可能');
}

for (const rules of Object.keys(RULES)) test(`随机打 200 局${RULES[rules].name}：牌数守恒、分数守恒、能正常结束，存档可续`, () => {
  const rng = makeRng(11);
  let wins = 0;
  for (let g = 0; g < 200; g++) {
    let r = new Round({ rules, dealer: g % RULES[rules].players, roundWind: 0, rng });
    const size = r.wall.length;
    assert.equal(size, { classic: 136, sichuan: 108, hongzhong: 112, duel: 64 }[rules]);
    for (let steps = 0; r.phase !== 'over'; steps++) {
      assert.ok(steps < 1000);
      const seats = r.pendingSeats();
      assert.ok(seats.length);
      const seat = seats[Math.floor(rng() * seats.length)];
      const acts = r.legalActions(seat);
      const pick = acts.find((a) => a.type === 'hu') ?? acts[Math.floor(rng() * acts.length)];
      r.act(seat, pick.type === 'exchange' ? { ...pick, tiles: anyThree(r.seats[seat].hand) } : pick);
      if (steps % 40 === 0) r = Round.restore(JSON.parse(JSON.stringify(r)));
      assert.equal(r.deltas.reduce((a, b) => a + b), 0);
      const seen = new Set([...r.wall.slice(r.head, r.tail), ...(r.wins[0]?.birds ?? [])]);
      for (const s of r.seats) {
        for (const t of s.hand) seen.add(t);
        for (const m of s.melds) for (const t of m.tiles) seen.add(t);
        for (const d of s.discards) if (!d.claimed) seen.add(d.tile);
      }
      assert.equal(seen.size, size);
    }
    wins += r.wins.length;
  }
  assert.ok(wins > 0);
});

test('坐庄：庄家胡连庄，其余轮庄，打满圈数结束', () => {
  const m = new Match({ circles: 2, seed: 5 });
  const first = m.dealer;
  const fake = (result) => { m.startRound(); m.round.result = result; m.settle(); };
  fake({ type: 'hu', winner: first });
  assert.equal(m.dealer, first);
  assert.equal(m.streak, 1);
  for (let i = 0; i < 4; i++) fake({ type: 'draw' });
  assert.equal(m.roundWind, 1);
  assert.equal(m.dealer, first);
  for (let i = 0; i < 4; i++) fake({ type: 'draw' });
  assert.ok(m.over);
  assert.deepEqual(m.scores, [START_SCORE, START_SCORE, START_SCORE, START_SCORE]);
});

test('癞子向听：与枚举替换逐一对照', () => {
  const rng = makeRng(5);
  for (let n = 0; n < 60; n++) {
    // 两副露，7 张：5 张万子加 2 张癞子，枚举癞子能顶的全部组合
    const pool = Array.from({ length: 36 }, (_, i) => i);
    const base = countsOf([]);
    for (let i = 0; i < 5; i++) base[kindOf(pool.splice(Math.floor(rng() * pool.length), 1)[0])]++;
    const hand = base.slice();
    hand[ZHONG] = 2;
    let best = 9;
    for (let a = 0; a < 27; a++) for (let b = a; b < 27; b++) {
      const d = base.slice(); d[a]++; d[b]++;
      best = Math.min(best, shantenStandard(d, 2));
    }
    assert.equal(shantenStandard(hand, 2, ZHONG), best, JSON.stringify(base.slice(0, 9)));
  }
  assert.equal(shantenPairs(c('1122m3344p556s555z'), ZHONG), -1);
  assert.equal(shantenPairs(c('112233m44p5s5555z'), ZHONG), 0, '单张不够时癞子要两张凑一对');
});

test('血战番种', () => {
  const s = (hand, extra = {}) => scoreSichuan({ counts: c(hand), melds: [], selfDraw: false, ...extra });
  const fans = (r) => r.fans.map((f) => f.name).sort();
  assert.deepEqual(s('123m456m789m123p55p'), { fan: 0, fans: [] });
  assert.equal(s('123m456m789m123p55p', { lack: 1 }), null, '手里有缺门不能胡');
  assert.deepEqual(fans(s('111m333m555p777p99p')), ['对对胡']);
  assert.deepEqual(s('1111m2233m4455m66m').fan, 5, '清一色七对带根');
  assert.deepEqual(fans(s('1111m3344p5566p77p', { selfDraw: true })), ['七对', '根', '自摸'].sort());
  assert.deepEqual(fans(s('123m789m111p999p99m')), ['带幺九']);
  const hook = s('55p', { melds: [meld('peng', '1m'), meld('minggang', '3m'), meld('peng', '7p'), meld('peng', '9p')] });
  assert.deepEqual(fans(hook), ['对对胡', '根', '金钩钓'].sort());
});

test('红中番种', () => {
  const s = (hand, extra = {}) => scoreHongzhong({ counts: c(hand), melds: [], selfDraw: true, ...extra });
  const fans = (r) => r.fans.map((f) => f.name).sort();
  assert.deepEqual(fans(s('123m456m789p123s55s')), ['素胡']);
  assert.deepEqual(fans(s('123m456m789p12s5s55z')), []);
  assert.deepEqual(fans(s('147m258p369s15s5555z'.replace('15s', '1m'))), ['四红中']);
  assert.deepEqual(fans(s('1122m3344p5566s75z'.replace('75z', '7s5z'))), ['七对']);
  assert.equal(s('147m258p369s12s555z'), null);
});

test('血战：换三张方向正确、定缺必须先打、胡后继续、一炮多响', () => {
  const r = new Round({ rules: 'sichuan', rng: makeRng(31) });
  assert.equal(r.phase, 'exchange');
  const given = r.seats.map((s) => anyThree(s.hand));
  assert.throws(() => r.act(0, { type: 'exchange', tiles: r.seats[1].hand.slice(0, 3) }));
  assert.throws(() => r.act(0, { type: 'exchange', tiles: [given[0][0], given[0][0], given[0][1]] }));
  given.forEach((tiles, s) => r.act(s, { type: 'exchange', tiles }));
  for (let s = 0; s < 4; s++) for (const t of given[s]) assert.ok(r.seats[(s + r.swap.dir) % 4].hand.includes(t));
  assert.equal(r.phase, 'lack');
  for (let s = 0; s < 4; s++) r.act(s, { type: 'lack', suit: suitOf(kindOf(r.seats[s].hand[0])) });
  assert.equal(r.phase, 'act');
  assert.ok(r.legalActions(r.turn).filter((a) => a.type === 'discard').every((a) => suitOf(kindOf(a.tile)) === r.seats[r.turn].lack));

  // 一炮双响：座位 1、3 都听一四万
  const wall = stackedWall(['147m258p147p2589p', '23m456m789m11199p', '258s369s147s2369s', '23m456m789m33388p'], '3p').filter((t) => kindOf(t) < 27);
  const b = Round.restore({ ...new Round({ rules: 'sichuan', wall, rng: makeRng(1) }), phase: 'act' });
  b.seats.forEach((s) => { s.lack = 2; });
  b.choices = null;
  b.draw(0);
  b.act(0, { type: 'discard', tile: tileIn(b, 0, '1m') });
  b.act(1, { type: 'hu' });
  assert.equal(b.phase, 'claim', '还要等座位 3');
  b.act(3, { type: 'hu' });
  assert.deepEqual(b.wins.map((w) => w.winner), [1, 3]);
  assert.equal(b.phase, 'act');
  assert.equal(b.turn, 0, '从最后一个胡的人往下轮');
  assert.deepEqual(b.alive(), [0, 2]);
});

test('血战流局：花猪、大叫、退税', () => {
  const r = new Round({ rules: 'sichuan', rng: makeRng(2) });
  const ids = (text) => { const used = new Map(); return parseKinds(text).map((k) => { const n = used.get(k) ?? 0; used.set(k, n + 1); return k * 4 + n; }); };
  r.seats[0].hand = ids('123456789m1119p'); // 听九筒
  r.seats[1].hand = ids('147m258m369m1479p'); // 没听
  r.seats[2].hand = ids('123456789m12p1s2s'); // 花猪
  r.seats[3].won = { order: 1 };
  r.seats.forEach((s) => { s.lack = 2; });
  r.phase = 'act';
  r.payKong(1, [0, 2], 'angang');
  r.head = r.tail;
  r.draw(0);
  assert.equal(r.result.type, 'blood');
  assert.deepEqual(r.result.settle, [
    { from: 2, to: 0, amount: 64, why: '花猪' },
    { from: 2, to: 1, amount: 64, why: '花猪' },
    { from: 1, to: 0, amount: 2, why: '大叫' },
    { from: 1, to: 0, amount: 4, why: '退税' },
    { from: 1, to: 2, amount: 4, why: '退税' },
  ]);
  assert.deepEqual(r.deltas, [66, 62, -128, 0]);
});

test('红中：不能点炮、不能碰红中、胡牌抓鸟', () => {
  const rng = makeRng(3);
  let checked = 0;
  for (let g = 0; g < 60; g++) {
    const r = new Round({ rules: 'hongzhong', rng });
    while (r.phase !== 'over') {
      const seat = r.pendingSeats()[0];
      const acts = r.legalActions(seat);
      if (r.phase === 'claim' && !r.last.rob) {
        assert.ok(acts.every((a) => a.type !== 'hu' && a.type !== 'chi'));
        if (kindOf(r.last.tile) === ZHONG) assert.fail('红中不能碰杠');
      }
      r.act(seat, acts.find((a) => a.type === 'hu') ?? acts.at(-1));
    }
    if (r.result.type === 'hu') { checked++; assert.ok(r.result.birds.length <= 4); }
  }
  assert.ok(checked > 0);
});

test('按局数的玩法：打满局数结束，最先胡的人坐庄', () => {
  const m = new Match({ rules: 'sichuan', circles: 1, seed: 1 });
  assert.equal(m.total, 4);
  for (let i = 0; i < 4; i++) {
    m.startRound();
    m.round.result = { type: 'blood' };
    m.round.wins = [{ winner: 2, loser: 1, tile: 5 }, { winner: 3, loser: 2, tile: 6 }];
    m.settle();
    assert.equal(m.dealer, 2);
    assert.equal(m.over, i === 3);
  }
  assert.equal(new Match({ rules: 'duel' }).scores.length, 2);
});
