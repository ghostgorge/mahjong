// 一局麻将的状态机。所有字段都是可序列化的普通数据，方便存档和复盘。
//
// phase：
//   act    轮到 turn 打牌（刚摸牌时还可以胡、暗杠、补杠）
//   claim  有人对刚打出的牌（或补杠的牌）可以吃碰杠胡，等待 claims 里各家表态
//   over   结束，见 result
import { kindOf, nameOf, shuffledWall, toCounts } from './tiles.js';
import { isWin, waitsOf } from './shanten.js';
import { KONG_PAY, scoreHand, settleWin, unitOf } from './score.js';

const PRIORITY = { hu: 3, minggang: 2, peng: 2, chi: 1, pass: 0 };

export class Round {
  constructor({ dealer = 0, roundWind = 0, rng = Math.random, wall = null }) {
    this.dealer = dealer;
    this.roundWind = roundWind;
    this.wall = wall ? wall.slice() : shuffledWall(rng);
    this.head = 0;
    this.tail = this.wall.length;
    this.seats = Array.from({ length: 4 }, () => ({ hand: [], melds: [], discards: [], drawn: null }));
    this.deltas = [0, 0, 0, 0];
    this.turn = dealer;
    this.phase = 'act';
    this.canDeclare = false; // 摸牌后才能胡/暗杠/补杠，吃碰后不能
    this.afterKong = false;
    this.anyCall = false;
    this.last = null; // 最近打出的牌 { seat, tile, rob }
    this.claims = null; // { [seat]: { options, reply } }
    this.result = null;
    this.events = [];
    for (let i = 0; i < 13; i++) for (let s = 0; s < 4; s++) this.seats[(dealer + s) % 4].hand.push(this.wall[this.head++]);
    for (const s of this.seats) s.hand.sort((a, b) => a - b);
    this.draw(dealer);
  }

  static restore(data) {
    return Object.assign(Object.create(Round.prototype), data);
  }

  get remaining() { return this.tail - this.head; }
  seatWind(seat) { return (seat - this.dealer + 4) % 4; }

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
    this.log('draw', seat);
  }

  /** 计算某家此刻胡 winTile 的番；不能胡返回 null。winTile 为 null 表示自摸。 */
  evaluateWin(seat, winTile = null) {
    const s = this.seats[seat];
    const selfDraw = winTile === null;
    const counts = toCounts(selfDraw ? s.hand : [...s.hand, winTile]);
    if (!isWin(counts, s.melds.length)) return null;
    const firstTurn = !this.anyCall && s.discards.length === 0 && selfDraw;
    return scoreHand({
      counts,
      melds: s.melds,
      winKind: kindOf(selfDraw ? s.drawn : winTile),
      selfDraw,
      seatWind: this.seatWind(seat),
      roundWind: this.roundWind,
      flags: {
        afterKong: selfDraw && this.afterKong,
        robKong: !selfDraw && !!this.last?.rob,
        lastTile: this.remaining === 0 && !this.last?.rob,
        heaven: firstTurn && seat === this.dealer,
        earth: firstTurn && seat !== this.dealer,
      },
    });
  }

  /** 某家当前的全部合法动作；没有轮到则为空数组 */
  legalActions(seat) {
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
          if (n === 4) out.push({ type: 'angang', kind });
          if (n && s.melds.some((m) => m.type === 'peng' && m.kind === kind)) out.push({ type: 'bugang', kind });
        });
      }
    }
    for (const tile of s.hand) out.push({ type: 'discard', tile });
    return out;
  }

  /** 现在需要谁做决定 */
  pendingSeats() {
    if (this.phase === 'act') return [this.turn];
    if (this.phase === 'claim') return Object.keys(this.claims).map(Number).filter((s) => !this.claims[s].reply);
    return [];
  }

  /** 执行动作。不合法会抛错，状态不变。 */
  act(seat, action) {
    const legal = this.legalActions(seat).find((a) => sameAction(a, action));
    if (!legal) throw new Error(`非法动作：座位 ${seat} ${JSON.stringify(action)}（${this.phase}）`);
    if (this.phase === 'claim') { this.reply(seat, legal); return; }
    if (legal.type === 'discard') this.discard(seat, legal.tile);
    else if (legal.type === 'angang') this.angang(seat, legal.kind);
    else if (legal.type === 'bugang') this.bugang(seat, legal.kind);
    else if (legal.type === 'hu') this.finishWin(seat, null);
  }

  discard(seat, tile) {
    const s = this.seats[seat];
    s.hand.splice(s.hand.indexOf(tile), 1);
    s.hand.sort((a, b) => a - b);
    s.discards.push({ tile, fromDraw: tile === s.drawn, claimed: false, order: this.seats.reduce((n, x) => n + x.discards.length, 0) });
    s.drawn = null;
    this.canDeclare = false;
    this.afterKong = false;
    this.last = { seat, tile, rob: false };
    this.log('discard', seat, { tile });
    this.openClaims((other) => this.claimOptions(other, seat, tile));
    if (!this.claims) this.draw((seat + 1) % 4);
  }

  claimOptions(seat, from, tile) {
    const kind = kindOf(tile);
    const s = this.seats[seat];
    const c = toCounts(s.hand);
    const out = [];
    if (this.evaluateWin(seat, tile)) out.push({ type: 'hu' });
    if (this.remaining > 0) {
      if (c[kind] >= 3) out.push({ type: 'minggang', kind });
      if (c[kind] >= 2) out.push({ type: 'peng', kind });
      if (kind < 27 && seat === (from + 1) % 4) {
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
    for (let i = 1; i < 4; i++) {
      const seat = (this.last.seat + i) % 4;
      const options = optionsFor(seat);
      if (options.length) claims[seat] = { options: [...options, { type: 'pass' }], reply: null };
    }
    this.claims = Object.keys(claims).length ? claims : null;
    if (this.claims) this.phase = 'claim';
  }

  /** 排序值：动作优先级高者先，同级时离出牌者近者先 */
  rank(seat, type) {
    return PRIORITY[type] * 10 - ((seat - this.last.seat + 4) % 4);
  }

  reply(seat, action) {
    this.claims[seat].reply = action;
    let best = null;
    let open = -Infinity;
    for (const [key, c] of Object.entries(this.claims)) {
      const s = Number(key);
      if (c.reply) {
        if (c.reply.type !== 'pass' && (!best || this.rank(s, c.reply.type) > this.rank(best.seat, best.action.type))) {
          best = { seat: s, action: c.reply };
        }
      } else {
        for (const o of c.options) if (o.type !== 'pass') open = Math.max(open, this.rank(s, o.type));
      }
    }
    if (best && this.rank(best.seat, best.action.type) > open) this.resolveClaim(best.seat, best.action);
    else if (!best && open === -Infinity) this.resolveClaim(null, null);
  }

  resolveClaim(seat, action) {
    const { seat: from, tile, rob } = this.last;
    this.claims = null;
    if (action?.type === 'hu') { this.finishWin(seat, from); return; }
    if (rob) { this.completeBugang(from, tile); return; }
    if (!action) { this.draw((from + 1) % 4); return; }

    const s = this.seats[seat];
    const kind = kindOf(tile);
    const take = (k) => s.hand.splice(s.hand.findIndex((id) => kindOf(id) === k), 1)[0];
    const need = action.type === 'chi'
      ? [action.kind, action.kind + 1, action.kind + 2].filter((k) => k !== kind)
      : new Array(action.type === 'peng' ? 2 : 3).fill(kind);
    const tiles = [...need.map(take), tile].sort((a, b) => a - b);
    s.melds.push({ type: action.type, kind: action.kind, tiles, from, called: tile });
    this.seats[from].discards.at(-1).claimed = true;
    this.anyCall = true;
    this.log(action.type, seat, { tile, from, kind: action.kind });
    if (action.type === 'minggang') {
      this.pay(from, seat, KONG_PAY.minggang);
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
    s.hand = s.hand.filter((id) => kindOf(id) !== kind).sort((a, b) => a - b);
    s.melds.push({ type: 'angang', kind, tiles, from: seat, called: null });
    this.anyCall = true;
    for (let o = 0; o < 4; o++) if (o !== seat) this.pay(o, seat, KONG_PAY.angang);
    this.log('angang', seat, { kind });
    this.draw(seat, true);
  }

  bugang(seat, kind) {
    const s = this.seats[seat];
    const tile = s.hand.find((id) => kindOf(id) === kind);
    this.last = { seat, tile, rob: true };
    this.log('bugang', seat, { tile, kind });
    this.openClaims((other) => (this.evaluateWin(other, tile) ? [{ type: 'hu' }] : []));
    if (!this.claims) this.completeBugang(seat, tile);
  }

  completeBugang(seat, tile) {
    const s = this.seats[seat];
    const meld = s.melds.find((m) => m.type === 'peng' && m.kind === kindOf(tile));
    s.hand.splice(s.hand.indexOf(tile), 1);
    s.hand.sort((a, b) => a - b);
    meld.type = 'bugang';
    meld.tiles.push(tile);
    this.anyCall = true;
    for (let o = 0; o < 4; o++) if (o !== seat) this.pay(o, seat, KONG_PAY.bugang);
    this.draw(seat, true);
  }

  pay(from, to, amount) {
    this.deltas[from] -= amount;
    this.deltas[to] += amount;
  }

  finishWin(seat, from) {
    const s = this.seats[seat];
    const tile = from === null ? s.drawn : this.last.tile;
    const score = this.evaluateWin(seat, from === null ? null : tile);
    if (from !== null) {
      s.hand.push(tile);
      if (this.last.rob) {
        const robbed = this.seats[from].hand;
        robbed.splice(robbed.indexOf(tile), 1);
      } else {
        this.seats[from].discards.at(-1).claimed = true;
      }
    }
    const win = settleWin({ winner: seat, loser: from, dealer: this.dealer, fan: score.fan });
    const kong = this.deltas.slice();
    this.deltas = kong.map((d, i) => d + win[i]);
    this.phase = 'over';
    this.claims = null;
    this.result = { type: 'hu', winner: seat, loser: from, tile, fan: score.fan, fans: score.fans, unit: unitOf(score.fan), win, kong };
    this.log('hu', seat, { tile, from });
  }

  finishDraw() {
    this.phase = 'over';
    this.claims = null;
    this.result = {
      type: 'draw',
      kong: this.deltas.slice(),
      waits: this.seats.map((s) => waitsOf(toCounts(s.hand), s.melds)),
    };
    this.log('exhausted', null);
  }

  /** 某家能合法看到的全部信息。AI 只拿这个，不碰别人的手牌和牌墙。 */
  viewFor(seat, scores = [0, 0, 0, 0]) {
    return {
      seat,
      dealer: this.dealer,
      roundWind: this.roundWind,
      phase: this.phase,
      turn: this.turn,
      remaining: this.remaining,
      scores: scores.map((v, i) => v + this.deltas[i]),
      last: this.last && { ...this.last },
      hand: this.seats[seat].hand.slice(),
      drawn: this.seats[seat].drawn,
      players: this.seats.map((s) => ({
        handCount: s.hand.length,
        melds: s.melds.map((m) => ({ ...m, tiles: m.tiles.slice() })),
        discards: s.discards.map((d) => ({ ...d })),
      })),
      actions: this.legalActions(seat),
    };
  }
}

export function sameAction(a, b) {
  return a.type === b.type
    && (a.type !== 'discard' || a.tile === b.tile)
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
    default: return '过';
  }
}

