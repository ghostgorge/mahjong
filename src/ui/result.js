// 每局结算和终局排名。
import { kindOf, nameOf } from '../engine/tiles.js';
import { isBird } from '../engine/rules.js';
import { STYLES } from '../ai/styles.js';
import { tileHtml } from './tileface.js';
import { esc } from './markdown.js';
import { avatar } from './avatars.js';
import { sheet } from './kit.js';

const signed = (n) => `<span class="d ${n > 0 ? 'plus' : n < 0 ? 'minus' : ''}">${n > 0 ? '+' : ''}${n}</span>`;
const meldHtml = (m) => `<span class="meld">${m.tiles.map((t, i) => tileHtml(m.type === 'angang' && (i === 0 || i === 3) ? null : kindOf(t))).join('')}</span>`;
const fansHtml = (fans) => (fans.length ? fans.map((f) => `<li>${f.name}<b>${f.fan} 番</b></li>`).join('') : '<li>没有番种，按 0 番算</li>');

/** 一手牌；胡的那张单独放在后面 */
function cards(seat, tile) {
  const rest = seat.hand.slice();
  if (tile !== undefined && rest.includes(tile)) rest.splice(rest.indexOf(tile), 1);
  return `<div class="cards">${rest.map((t) => tileHtml(kindOf(t))).join('')}${tile === undefined ? '' : tileHtml(kindOf(tile), { cls: 'last' })}${seat.melds.length ? `<div class="melds">${seat.melds.map(meldHtml).join('')}</div>` : ''}</div>`;
}

/** 这一胡的钱是怎么算的 */
function payText(match, w, names) {
  const { rule, dealer } = match.round;
  const paid = w.deltas.filter((d) => d < 0).length;
  const share = rule.birds && w.hits ? `，抓鸟中 ${w.hits} 只，每家付 ${w.hits + 1} 份` : '';
  const how = w.loser === null ? (paid > 1 ? `自摸，${['', '', '两', '三'][paid]}家各付一份` : `自摸，${rule.players === 2 ? '对手' : '一家'}付一份`)
    : rule.ronShares > 1 ? `${names[w.loser]}${rule.ron ? '点炮，独付三份' : '补杠被抢，付三家的钱'}` : `${names[w.loser]}点炮，付一份`;
  const twice = rule.dealerDouble && (w.winner === dealer || w.loser === null || w.loser === dealer) ? '，庄家参与的翻倍' : '';
  return `${how}。共 ${w.fan} 番，一份 ${w.unit} 分${twice}${share}。`;
}

export function showRoundResult({ match, names, cast, log, me, onNext, onHome }) {
  const { round } = match;
  const { wins, result: r } = round;
  const label = (s) => (s === me ? '你' : names[s]);
  let title = '流局';
  let head = '';
  if (r.type === 'hu') {
    const [w] = wins;
    title = `${label(w.winner)}胡了`;
    head = `<div class="champion">${avatar(cast[w.winner], 'happy')}<p>${payText(match, w, names)}</p></div>${cards(round.seats[w.winner], w.tile)}
      <ul class="fans">${fansHtml(w.fans)}</ul>
      ${w.birds.length ? `<p class="birds">抓鸟${w.birds.map((t) => tileHtml(kindOf(t), { cls: isBird(kindOf(t)) ? 'hit' : 'miss' })).join('')}</p>` : ''}`;
  } else if (r.type === 'blood') {
    title = wins.length ? `${wins.length} 家胡牌` : '流局';
    head = wins.map((w) => `<div class="win-row">${avatar(cast[w.winner], 'happy')}<div><b>${label(w.winner)}</b> ${payText(match, w, names)}<ul class="fans">${fansHtml(w.fans)}</ul></div></div>`).join('');
    const settle = r.settle ?? [];
    if (settle.length) {
      const lines = settle.map((x) => `<li>${x.why === '退税' ? `${label(x.from)}没听牌，退杠分给${label(x.to)}` : `${label(x.from)}${x.why === '花猪' ? '是花猪' : '没听牌'}，赔${label(x.to)}`} <b>${x.amount} 分</b></li>`);
      head += `<ul class="settle">${lines.join('')}</ul>`;
    }
    if (!head) head = '<p class="sub">牌墙摸完，没有人胡。</p>';
  } else head = `<p class="sub">牌墙摸完，无人胡牌。</p>`;

  const seats = match.scores.map((_, s) => s);
  if (r.kong.some(Boolean)) head += `<p class="note">杠分：${seats.filter((s) => r.kong[s]).map((s) => `${label(s)} ${r.kong[s] > 0 ? '+' : ''}${r.kong[s]}`).join('，')}</p>`;
  const order = match.over ? seats.slice().sort((a, b) => match.scores[b] - match.scores[a]) : seats;
  const rows = order.map((s, i) => {
    const seat = round.seats[s];
    const waits = r.waits?.[s];
    const last = log.find((l) => l.seat === s && l.why && l.text !== '胡');
    const own = r.type === 'hu' && r.winner === s;
    return `<div class="rank"><div class="line">${match.over ? `<i class="place p${i + 1}">${i + 1}</i>` : ''}${avatar(cast[s], round.deltas[s] < 0 ? 'sad' : 'idle')}<b>${label(s)}</b><small>${s === me ? '' : STYLES[cast[s]].name}${waits?.length ? ` · 听 ${waits.map(nameOf).join('、')}` : ''}</small>${signed(round.deltas[s])}<span class="total">${match.scores[s]}</span></div>${own ? '' : cards(seat, seat.won ? seat.won.tile : undefined)}${s !== me && last ? `<small class="why">${esc(last.why)}</small>` : ''}</div>`;
  }).join('');

  return sheet({
    title: match.over ? (order[0] === me ? '你得了第一' : `${label(order[0])}得了第一`) : title,
    cls: 'result',
    body: `${match.over ? `<h3>最后一局：${title}</h3>` : ''}${head}<div class="ranks">${rows}</div>
      <div class="row"><button type="button" data-do="close">看牌桌</button><button type="button" data-do="home">回大厅</button><button type="button" class="main" data-do="next">${match.over ? '再来一场' : '下一局'}</button></div>`,
    on: {
      next: (_, el) => { el.close(); onNext(); },
      home: (_, el) => { el.close(); onHome(); },
    },
  });
}
