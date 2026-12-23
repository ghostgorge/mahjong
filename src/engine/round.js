// 一局麻将的状态机，四种规则共用。所有字段都是可序列化的普通数据，方便存档和复盘。
//
// phase：
//   exchange  血战：各家选三张同花色的牌交换
//   lack      血战：各家定缺
//   act       轮到 turn 打牌（刚摸牌时还可以胡、暗杠、补杠）
//   claim     有人对刚打出的牌（或补杠的牌）可以吃碰杠胡，等待 claims 里各家表态
//   over      结束，见 result
import { kindOf, nameOf, shuffledWall, suitOf, toCounts } from './tiles.js';
import { waitsOf } from './shanten.js';
import { unitOf } from './score.js';
import { RULES, isBird, settleWin } from './rules.js';

const PRIORITY = { hu: 3, minggang: 2, peng: 2, chi: 1, pass: 0 };
const range = (n) => Array.from({ length: n }, (_, i) => i);
const byId = (a, b) => a - b;

export class Round {
  constructor({ rules = 'classic', dealer = 0, roundWind = 0, rng = Math.random, wall = null }) {
    this.rules = rules;
    const { players, inPlay } = this.rule;
    this.dealer = dealer;
    this.roundWind = roundWind;
    this.wall = wall ? wall.slice() : shuffledWall(rng, inPlay);
    this.head = 0;
    this.tail = this.wall.length;
    this.seats = range(players).map(() => ({ hand: [], melds: [], discards: [], drawn: null, won: null, lack: -1 }));
    this.deltas = new Array(players).fill(0);
    this.turn = dealer;
    this.phase = 'act';
    this.canDeclare = false; // 摸牌后才能胡/暗杠/补杠，吃碰后不能
    this.afterKong = false;
    this.anyCall = false;
    this.last = null; // 最近打出的牌 { seat, tile, rob, afterKong }
    this.claims = null; // { [seat]: { options, reply } }
    this.choices = null; // 换三张、定缺时各家的选择
    this.swap = null; // 换三张的结果 { dir, got: 每家收到的牌 }
    this.kongs = []; // 杠分流水 { seat, from, amount }，血战退税用
    this.wins = [];
    this.result = null;
    this.events = [];
    for (let i = 0; i < 13; i++) for (let s = 0; s < players; s++) this.seats[(dealer + s) % players].hand.push(this.wall[this.head++]);
    for (const s of this.seats) s.hand.sort(byId);
    if (this.rule.exchange) {
      this.phase = 'exchange';
      this.choices = new Array(players).fill(null);
      this.swap = { dir: 1 + Math.floor(rng() * 3), got: null };
    } else this.draw(dealer);
  }

  static restore(data) {
    const r = Object.assign(Object.create(Round.prototype), data);
    // 早期存档只有大众麻将，没有这些字段
    r.rules ??= 'classic';
    r.kongs ??= [];
    r.wins ??= [];
    for (const s of r.seats) { s.won ??= null; s.lack ??= -1; }
    return r;
  }

  get rule() { return RULES[this.rules]; }
  get count() { return this.seats.length; }
  get remaining() { return this.tail - this.head; }
  seatWind(seat) { return (seat - this.dealer + this.count) % this.count; }
  /** 还没胡的座位（除血战外就是所有人） */
  alive() { return range(this.count).filter((s) => !this.seats[s].won); }
  nextAlive(seat) {
    for (let i = 1; i <= this.count; i++) {
      const s = (seat + i) % this.count;
      if (!this.seats[s].won) return s;
    }
    return seat;
  }

  log(type, seat, extra = {}) { this.events.push({ type, seat, ...extra }); }

  draw(seat, fromTail = false) {
    if (this.remaining === 0) { this.finishDraw(); return; }
    const tile = fromTail ? this.wall[--this.tail] : this.wall[this.head++];
    const s = this.seats[seat];
    s.hand.push(tile);
    s.drawn = tile;
    this.turn = seat;
    this.phase = 'act';
    this.canDeclare = true;
    this.afterKong = fromTail;
    this.claims = null;
    this.log('draw', seat, { tail: fromTail });
  }

  /** 计算某家此刻胡 winTile 的番；不能胡返回 null。winTile 为 null 表示自摸。 */
  evaluateWin(seat, winTile = null) {
    const s = this.seats[seat];
    const selfDraw = winTile === null;
    const robKong = !selfDraw && !!this.last?.rob;
    const firstTurn = !this.anyCall && s.discards.length === 0 && selfDraw;
    return this.rule.score({
      counts: toCounts(selfDraw ? s.hand : [...s.hand, winTile]),
      melds: s.melds,
      winKind: kindOf(selfDraw ? s.drawn : winTile),
      selfDraw,
      seatWind: this.seatWind(seat),
      roundWind: this.roundWind,
      lack: s.lack,
      flags: {
        afterKong: selfDraw && this.afterKong,
        robKong,
        kongDiscard: !selfDraw && !robKong && !!this.last?.afterKong,
        lastTile: this.remaining === 0 && !robKong,
        heaven: firstTurn && seat === this.dealer,
        earth: firstTurn && seat !== this.dealer,
      },
    });
  }

  /** 这种牌能不能碰杠：癞子和自己缺的那门不行 */
  usable(seat, kind) {
    return kind !== this.rule.wild && suitOf(kind) !== this.seats[seat].lack;
  }

  /** 某家当前的全部合法动作；没有轮到则为空数组 */
  legalActions(seat) {
    if (this.phase === 'exchange') return this.choices[seat] ? [] : [{ type: 'exchange' }];
    if (this.phase === 'lack') return this.choices[seat] === null ? [0, 1, 2].map((suit) => ({ type: 'lack', suit })) : [];
    if (this.phase === 'claim') {
      const c = this.claims[seat];
      return c && !c.reply ? c.options : [];
    }
    if (this.phase !== 'act' || seat !== this.turn) return [];
    const s = this.seats[seat];
    const out = [];
    if (this.canDeclare) {
      if (this.evaluateWin(seat)) out.push({ type: 'hu' });
      if (this.remaining > 0) {
        toCounts(s.hand).forEach((n, kind) => {
          if (!n || !this.usable(seat, kind)) return;
          if (n === 4) out.push({ type: 'angang', kind });
          if (s.melds.some((m) => m.type === 'peng' && m.kind === kind)) out.push({ type: 'bugang', kind });
        });
      }
    }
    // 血战：缺门的牌没打完，就只能打缺门
    const must = s.hand.filter((t) => suitOf(kindOf(t)) === s.lack);
    for (const tile of must.length ? must : s.hand) out.push({ type: 'discard', tile });
    return out;
  }

  /** 现在需要谁做决定 */
  pendingSeats() {
    if (this.phase === 'exchange' || this.phase === 'lack') return range(this.count).filter((s) => this.choices[s] === null);
    if (this.phase === 'act') return [this.turn];
    if (this.phase === 'claim') return Object.keys(this.claims).map(Number).filter((s) => !this.claims[s].reply);
    return [];
  }

  /** 执行动作。不合法会抛错，状态不变。 */
  act(seat, action) {
    const legal = this.legalActions(seat).find((a) => sameAction(a, action));
    const bad = () => new Error(`非法动作：座位 ${seat} ${JSON.stringify(action)}（${this.phase}）`);
    if (!legal) throw bad();
    if (legal.type === 'exchange') {
      if (!canExchange(this.seats[seat].hand, action.tiles)) throw bad();
      this.choices[seat] = action.tiles.slice();
      if (this.choices.every(Boolean)) this.finishExchange();
      return;
    }
    if (legal.type === 'lack') {
      this.choices[seat] = legal.suit;
      if (this.choices.every((c) => c !== null)) this.finishLack();
      return;
    }
    if (this.phase === 'claim') { this.reply(seat, legal); return; }
    if (legal.type === 'discard') this.discard(seat, legal.tile);
    else if (legal.type === 'angang') this.angang(seat, legal.kind);
    else if (legal.type === 'bugang') this.bugang(seat, legal.kind);
    else if (legal.type === 'hu') this.win([seat], null);
  }

  finishExchange() {
    const { dir } = this.swap;
    const n = this.count;
    this.swap.got = range(n).map((s) => this.choices[(s - dir + n) % n]);
    this.seats.forEach((s, i) => {
      s.hand = [...s.hand.filter((t) => !this.choices[i].includes(t)), ...this.swap.got[i]].sort(byId);
    });
    this.log('exchange', null, { dir });
    this.phase = 'lack';
    this.choices = new Array(n).fill(null);
  }

  finishLack() {
    this.seats.forEach((s, i) => { s.lack = this.choices[i]; });
    this.choices = null;
    this.log('lack', null);
    this.draw(this.dealer);
  }

  discard(seat, tile) {
    const s = this.seats[seat];
    s.hand.splice(s.hand.indexOf(tile), 1);
    s.hand.sort(byId);
    s.discards.push({ tile, fromDraw: tile === s.drawn, claimed: false, order: this.seats.reduce((n, x) => n + x.discards.length, 0) });
    s.drawn = null;
    this.last = { seat, tile, rob: false, afterKong: this.afterKong };
    this.canDeclare = false;
    this.afterKong = false;
    this.log('discard', seat, { tile });
    this.openClaims((other) => this.claimOptions(other, seat, tile));
    if (!this.claims) this.draw(this.nextAlive(seat));
  }

  claimOptions(seat, from, tile) {
    const kind = kindOf(tile);
    const s = this.seats[seat];
    const c = toCounts(s.hand);
    const out = [];
    if (this.rule.ron && this.evaluateWin(seat, tile)) out.push({ type: 'hu' });
    if (this.remaining > 0 && this.usable(seat, kind)) {
      if (c[kind] >= 3) out.push({ type: 'minggang', kind });
      if (c[kind] >= 2) out.push({ type: 'peng', kind });
      if (this.rule.chi && kind < 27 && seat === (from + 1) % this.count) {
        const r = kind % 9;
        for (let low = Math.max(0, r - 2); low <= Math.min(6, r); low++) {
          const base = kind - r + low;
          if ([base, base + 1, base + 2].every((k) => k === kind || c[k])) out.push({ type: 'chi', kind: base });
        }
      }
    }
    return out;
  }

  openClaims(optionsFor) {
    const claims = {};
    for (let i = 1; i < this.count; i++) {
      const seat = (this.last.seat + i) % this.count;
      if (this.seats[seat].won) continue;
      const options = optionsFor(seat);
      if (options.length) claims[seat] = { options: [...options, { type: 'pass' }], reply: null };
    }
    this.claims = Object.keys(claims).length ? claims : null;
    if (this.claims) this.phase = 'claim';
  }

  /** 排序值：动作优先级高者先，同级时离出牌者近者先 */
  rank(seat, type) {
    return PRIORITY[type] * 10 - ((seat - this.last.seat + this.count) % this.count);
  }

  reply(seat, action) {
    this.claims[seat].reply = action;
    let best = null;
    let open = -Infinity;
    let huOpen = false;
    const hus = [];
    for (const [key, c] of Object.entries(this.claims)) {
      const s = Number(key);
      if (c.reply) {
        if (c.reply.type === 'hu') hus.push(s);
        if (c.reply.type !== 'pass' && (!best || this.rank(s, c.reply.type) > this.rank(best.seat, best.action.type))) {
          best = { seat: s, action: c.reply };
        }
      } else {
        for (const o of c.options) if (o.type !== 'pass') open = Math.max(open, this.rank(s, o.type));
        if (c.options.some((o) => o.type === 'hu')) huOpen = true;
      }
    }
    // 血战允许一炮多响：能胡的都表态后一起结算
    if (this.rule.blood && hus.length) {
      if (huOpen) return;
      this.claims = null;
      this.win(hus.sort((a, b) => this.rank(b, 'hu') - this.rank(a, 'hu')), this.last.seat);
      return;
    }
    if (best && this.rank(best.seat, best.action.type) > open) this.resolveClaim(best.seat, best.action);
    else if (!best && open === -Infinity) this.resolveClaim(null, null);
  }

  resolveClaim(seat, action) {
    const { seat: from, tile, rob } = this.last;
    this.claims = null;
    if (action?.type === 'hu') { this.win([seat], from); return; }
    if (rob) { this.completeBugang(from, tile); return; }
    if (!action) { this.draw(this.nextAlive(from)); return; }

    const s = this.seats[seat];
    const kind = kindOf(tile);
    const take = (k) => s.hand.splice(s.hand.findIndex((id) => kindOf(id) === k), 1)[0];
    const need = action.type === 'chi'
      ? [action.kind, action.kind + 1, action.kind + 2].filter((k) => k !== kind)
      : new Array(action.type === 'peng' ? 2 : 3).fill(kind);
    const tiles = [...need.map(take), tile].sort(byId);
    s.melds.push({ type: action.type, kind: action.kind, tiles, from, called: tile });
    this.seats[from].discards.at(-1).claimed = true;
    this.anyCall = true;
    this.log(action.type, seat, { tile, from, kind: action.kind });
    if (action.type === 'minggang') {
      this.payKong(seat, [from], 'minggang');
      this.draw(seat, true);
      return;
    }
    this.turn = seat;
    this.phase = 'act';
    this.canDeclare = false;
    this.afterKong = false;
  }

  angang(seat, kind) {
    const s = this.seats[seat];
    const tiles = s.hand.filter((id) => kindOf(id) === kind);
    s.hand = s.hand.filter((id) => kindOf(id) !== kind).sort(byId);
    s.melds.push({ type: 'angang', kind, tiles, from: seat, called: null });
    this.anyCall = true;
    this.payKong(seat, this.alive().filter((o) => o !== seat), 'angang');
    this.log('angang', seat, { kind });
    this.draw(seat, true);
  }

  bugang(seat, kind) {
    const s = this.seats[seat];
    const tile = s.hand.find((id) => kindOf(id) === kind);
    this.last = { seat, tile, rob: true, afterKong: false };
    this.log('bugang', seat, { tile, kind });
    this.openClaims((other) => (this.evaluateWin(other, tile) ? [{ type: 'hu' }] : []));
    if (!this.claims) this.completeBugang(seat, tile);
  }

  completeBugang(seat, tile) {
    const s = this.seats[seat];
    const meld = s.melds.find((m) => m.type === 'peng' && m.kind === kindOf(tile));
    s.hand.splice(s.hand.indexOf(tile), 1);
    s.hand.sort(byId);
    meld.type = 'bugang';
    meld.tiles.push(tile);
    this.anyCall = true;
    this.payKong(seat, this.alive().filter((o) => o !== seat), 'bugang');
    this.draw(seat, true);
  }

  payKong(seat, from, type) {
    const amount = this.rule.kongPay[type];
    this.kongs.push({ seat, from, amount });
    for (const f of from) { this.deltas[f] -= amount; this.deltas[seat] += amount; }
  }

  /** seats 同时胡（血战可多家），from 为 null 表示自摸 */
  win(seats, from) {
    const { rule } = this;
    const tile = from === null ? this.seats[seats[0]].drawn : this.last.tile;
    const rob = from !== null && this.last.rob;
    const scores = seats.map((s) => this.evaluateWin(s, from === null ? null : tile));
    if (rob) {
      const robbed = this.seats[from].hand;
      robbed.splice(robbed.indexOf(tile), 1);
      this.seats[from].drawn = null;
    } else if (from !== null) this.seats[from].discards.at(-1).claimed = true;

    const birds = rule.birds ? range(Math.min(rule.birds, this.remaining)).map(() => this.wall[this.head++]) : [];
    const hits = birds.filter((t) => isBird(kindOf(t))).length;
    const payers = this.alive();
    seats.forEach((seat, i) => {
      const { fan, fans } = scores[i];
      const deltas = settleWin(rule, { winner: seat, loser: from, dealer: this.dealer, fan, birds: hits, payers: payers.filter((p) => p !== seat) });
      const s = this.seats[seat];
      // 抢到的牌只有一张；一炮多响时归第一家，其余只记录
      if (from !== null && i === 0) s.hand.push(tile);
      this.deltas = this.deltas.map((d, j) => d + deltas[j]);
      this.wins.push({ winner: seat, loser: from, tile, fan, fans, unit: unitOf(fan, rule.maxFan), deltas, birds, hits });
      this.log('hu', seat, { tile, from });
    });
    seats.forEach((seat, i) => { this.seats[seat].won = { order: this.wins.length - seats.length + i + 1, tile, selfDraw: from === null }; });

    const kong = this.kongTotals();
    if (!rule.blood) {
      const w = this.wins[0];
      this.end({ type: 'hu', winner: w.winner, loser: from, tile, fan: w.fan, fans: w.fans, unit: w.unit, win: w.deltas, kong, birds, hits });
      return;
    }
    if (this.alive().length <= 1) { this.end({ type: 'blood', kong, settle: [] }); return; }
    this.anyCall = true;
    this.draw(this.nextAlive(seats.at(-1)));
  }

  kongTotals() {
    const out = new Array(this.count).fill(0);
    for (const { seat, from, amount } of this.kongs) for (const f of from) { out[f] -= amount; out[seat] += amount; }
    return out;
  }

  end(result) {
    this.phase = 'over';
    this.claims = null;
    this.result = result;
  }

  finishDraw() {
    const kong = this.kongTotals();
    const waits = this.seats.map((s) => (s.won ? [] : this.waits(s)));
    if (this.rule.blood) this.end({ type: 'blood', kong, waits, settle: this.settleBlood(waits) });
    else this.end({ type: 'draw', kong, waits });
    this.log('exhausted', null);
  }

  waits(s) {
    if (s.lack >= 0 && s.hand.some((t) => suitOf(kindOf(t)) === s.lack)) return [];
    return waitsOf(toCounts(s.hand), s.melds, this.rule.wild).filter((k) => suitOf(k) !== s.lack && this.rule.inPlay(k));
  }

  /** 血战流局：查花猪、查大叫、退税。返回明细，并计入 deltas。 */
  settleBlood(waits) {
    const { rule } = this;
    const out = [];
    const pay = (from, to, amount, why) => {
      this.deltas[from] -= amount;
      this.deltas[to] += amount;
      out.push({ from, to, amount, why });
    };
    const left = this.alive();
    const pigs = left.filter((s) => this.seats[s].hand.some((t) => suitOf(kindOf(t)) === this.seats[s].lack));
    const ready = left.filter((s) => waits[s].length);
    for (const p of pigs) for (const o of left) if (!pigs.includes(o)) pay(p, o, unitOf(rule.maxFan, rule.maxFan), '花猪');
    for (const r of ready) {
      const s = this.seats[r];
      const best = Math.max(...waits[r].map((k) => {
        const counts = toCounts(s.hand);
        counts[k]++;
        return rule.score({ counts, melds: s.melds, winKind: k, selfDraw: false, lack: s.lack }).fan;
      }));
      for (const o of left) if (!ready.includes(o) && !pigs.includes(o)) pay(o, r, unitOf(best, rule.maxFan), '大叫');
    }
    for (const { seat, from, amount } of this.kongs) {
      if (left.includes(seat) && !ready.includes(seat)) for (const f of from) pay(seat, f, amount, '退税');
    }
    return out;
  }

  /** 某家能合法看到的全部信息。AI 只拿这个，不碰别人的手牌和牌墙。 */
  viewFor(seat, scores = new Array(this.count).fill(0)) {
    const me = this.seats[seat];
    return {
      rules: this.rules,
      seat,
      dealer: this.dealer,
      roundWind: this.roundWind,
      phase: this.phase,
      turn: this.turn,
      remaining: this.remaining,
      scores: scores.map((v, i) => v + this.deltas[i]),
      last: this.last && { ...this.last },
      hand: me.hand.slice(),
      drawn: me.drawn,
      players: this.seats.map((s) => ({
        handCount: s.hand.length,
        lack: s.lack,
        won: !!s.won,
        melds: s.melds.map((m) => ({ ...m, tiles: m.tiles.slice() })),
        discards: s.discards.map((d) => ({ ...d })),
      })),
      actions: this.legalActions(seat),
    };
  }
}

/** 换三张要求：三张不同的、同花色的、自己手里的牌 */
export function canExchange(hand, tiles) {
  return Array.isArray(tiles) && tiles.length === 3 && new Set(tiles).size === 3
    && tiles.every((t) => hand.includes(t))
    && new Set(tiles.map((t) => suitOf(kindOf(t)))).size === 1;
}

export function sameAction(a, b) {
  return a.type === b.type
    && (a.type !== 'discard' || a.tile === b.tile)
    && (a.type !== 'lack' || a.suit === b.suit)
    && (a.kind === undefined || a.kind === b.kind);
}

export function describeAction(a, last) {
  switch (a.type) {
    case 'discard': return `打 ${nameOf(kindOf(a.tile))}`;
    case 'hu': return '胡';
    case 'peng': return `碰 ${nameOf(a.kind)}`;
    case 'minggang': return `直杠 ${nameOf(a.kind)}`;
    case 'angang': return `暗杠 ${nameOf(a.kind)}`;
    case 'bugang': return `补杠 ${nameOf(a.kind)}`;
    case 'chi': return `吃 ${[0, 1, 2].map((i) => nameOf(a.kind + i)).join('')}${last ? `（吃进${nameOf(kindOf(last.tile))}）` : ''}`;
    case 'exchange': return '换三张';
    case 'lack': return `定缺${'万筒条'[a.suit]}`;
    default: return '过';
  }
}
