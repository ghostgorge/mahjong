// 牌理学堂：听什么、打哪张、番种图鉴。
import { KINDS, countsOf, makeRng, parseKinds, shuffle } from '../engine/tiles.js';
import { shanten, waitsOf } from '../engine/shanten.js';

export const QUIZ_LENGTH = 10;

/** 一门花色、已听牌的手牌。张数随题号从 7 增加到 13。 */
export function waitsQuestion(index, seed) {
  const rng = makeRng(seed + index * 7919);
  const size = [7, 7, 7, 10, 10, 10, 10, 13, 13, 13][index] ?? 13;
  const melds = new Array((13 - size) / 3).fill({ type: 'peng', kind: 27 });
  const suit = Math.floor(rng() * 3);
  for (;;) {
    const hand = shuffle(Array.from({ length: 36 }, (_, i) => suit * 9 + (i >> 2)), rng).slice(0, size).sort((a, b) => a - b);
    const waits = waitsOf(countsOf(hand), melds);
    // 题目越往后，越偏向多面听
    if (waits.length >= (index < 3 ? 1 : 2) && (index >= 3 || waits.length <= 3)) return { type: 'waits', hand, suit, waits };
  }
}

/** 十四张，选打出后最快的一张。answers 列出每种打法。 */
export function discardQuestion(index, seed) {
  const rng = makeRng(seed + index * 104729);
  for (;;) {
    const hand = shuffle(Array.from({ length: 136 }, (_, i) => i), rng).slice(0, 14).map((id) => id >> 2);
    const counts = countsOf(hand);
    const s = shanten(counts);
    if (s < 1 || s > (index < 4 ? 1 : 2)) continue;
    const answers = rateDiscards(counts);
    // 只留下答案明确的题：最好的至少比第二好多两张
    if (answers.length > 1 && answers[0].shanten === answers[1].shanten && answers[0].count - answers[1].count < 2) continue;
    return { type: 'discard', hand: hand.sort((a, b) => a - b), answers };
  }
}

/** 每种打法的向听数和进张，从好到坏 */
export function rateDiscards(counts) {
  const c = counts.slice();
  const out = [];
  for (let k = 0; k < KINDS; k++) {
    if (!c[k]) continue;
    c[k]--;
    const s = shanten(c);
    const tiles = [];
    for (let t = 0; t < KINDS; t++) {
      const left = 4 - counts[t]; // 打出去的那张也看得见，所以按原来的十四张数
      if (left <= 0) continue;
      c[t]++;
      if (shanten(c) < s) tiles.push({ kind: t, left });
      c[t]--;
    }
    out.push({ kind: k, shanten: s, tiles, count: tiles.reduce((n, t) => n + t.left, 0) });
    c[k]++;
  }
  return out.sort((a, b) => a.shanten - b.shanten || b.count - a.count);
}

/** 番种图鉴。win 是最后胡的那张；melds 写成 [类型, 牌]。 */
export const GALLERY = [
  { name: '自摸', fan: 1, hand: '123m456p345s678s99p', win: '9p', selfDraw: true, note: '自己摸到最后一张' },
  { name: '门前清', fan: 1, hand: '123m456p345s666s99p', win: '9p', note: '没有吃碰，暗杠不算' },
  { name: '平和', fan: 1, hand: '234m678p11p', win: '8p', melds: [['chi', '345s'], ['chi', '789m']], note: '四组顺子加数牌将' },
  { name: '断幺', fan: 1, hand: '234m678p555s33p', win: '8p', melds: [['peng', '666m']], note: '没有一、九和字牌' },
  { name: '箭刻·中', fan: 1, hand: '123m456p78s9s55p', win: '9s', melds: [['peng', '555z']], note: '中、发、白都算' },
  { name: '圈风刻', fan: 1, hand: '123m456p789s55p', win: '9s', melds: [['peng', '111z']], roundWind: 0, seatWind: 2, note: '当前圈风的刻子' },
  { name: '门风刻', fan: 1, hand: '123m456p789s55p', win: '9s', melds: [['peng', '333z']], roundWind: 0, seatWind: 2, note: '自己座位风的刻子' },
  { name: '全求人', fan: 1, hand: '55p', win: '5p', melds: [['chi', '123m'], ['peng', '777s'], ['chi', '456p'], ['peng', '222m']], note: '全靠吃碰，单骑点炮胡' },
  { name: '七对', fan: 2, hand: '1133m5577p2288s44z', win: '4z', note: '七个对子' },
  { name: '碰碰胡', fan: 2, hand: '222m555p88s', win: '8s', melds: [['peng', '777s'], ['peng', '333m']], note: '四组刻子' },
  { name: '三暗刻', fan: 2, hand: '222m555p777s45m88s6m', win: '6m', note: '三组自己摸成的刻子' },
  { name: '一条龙', fan: 2, hand: '123456789m22p', win: '2p', melds: [['chi', '456s']], note: '同一花色一到九' },
  { name: '三色同顺', fan: 2, hand: '345m345p345s99m', win: '9m', melds: [['peng', '666s']], note: '三种花色同样的顺子' },
  { name: '全带幺', fan: 2, hand: '123m789p99s', win: '9s', melds: [['peng', '111p'], ['chi', '789s']], note: '每组都有一、九或字' },
  { name: '混一色', fan: 2, hand: '123p567p33z', win: '3z', melds: [['peng', '888p'], ['peng', '444z']], roundWind: 1, seatWind: 1, note: '一种花色加字牌' },
  { name: '混幺九', fan: 2, hand: '111m999p44z', win: '4z', melds: [['peng', '111s'], ['peng', '333z']], roundWind: 0, seatWind: 1, note: '全是一、九和字' },
  { name: '小三元', fan: 2, hand: '666z77z234m', win: '4m', melds: [['peng', '555z'], ['chi', '678p']], note: '箭牌两刻一将' },
  { name: '龙七对', fan: 4, hand: '1111m5577p2288s44z', win: '4z', note: '七对里有四张相同' },
  { name: '清一色', fan: 4, hand: '123s345s666s99s', win: '9s', melds: [['chi', '678s']], note: '只有一种花色' },
  { name: '大三元', fan: 6, hand: '666z777z234m55p', win: '5p', melds: [['peng', '555z']], note: '中发白三组刻子' },
  { name: '小四喜', fan: 6, hand: '222z333z44z567s', win: '7s', melds: [['peng', '111z']], note: '风牌三刻一将' },
  { name: '大四喜', fan: 6, hand: '222z333z444z55p', win: '5p', melds: [['peng', '111z']], note: '风牌四组刻子' },
  { name: '字一色', fan: 6, hand: '111z555z66z', win: '6z', melds: [['peng', '333z'], ['peng', '777z']], note: '全部是字牌' },
  { name: '清幺九', fan: 6, hand: '111m999m99p', win: '9p', melds: [['peng', '111s'], ['peng', '999s']], note: '全部是一和九' },
  { name: '绿一色', fan: 6, hand: '234s666s888s66z', win: '6z', melds: [['chi', '234s']], note: '只用二三四六八条和发' },
  { name: '四暗刻', fan: 6, hand: '222m555p777s999s33z', win: '3z', note: '四组自己摸成的刻子' },
  { name: '九莲宝灯', fan: 6, hand: '11123456789995p', win: '5p', note: '一一一二三四五六七八九九九，听全部九种' },
  { name: '十三幺', fan: 6, hand: '19m19p19s12345677z', win: '7z', note: '十三种幺九各一张，再加一张' },
];

/** 图鉴条目转成引擎的手牌格式 */
export function galleryHand(g) {
  return {
    counts: countsOf(parseKinds(g.hand)),
    melds: (g.melds ?? []).map(([type, text]) => ({ type, kind: parseKinds(text)[0] })),
    winKind: parseKinds(g.win)[0],
    selfDraw: !!g.selfDraw,
    seatWind: g.seatWind ?? 1,
    roundWind: g.roundWind ?? 0,
  };
}

