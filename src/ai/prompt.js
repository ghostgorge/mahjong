// 把 docs/playbook.md 和当前局面拼成大模型的提示词。服务端调用，前后端共用。
import { RULES } from '../engine/rules.js';
import { WIND_NAMES, kindOf, nameOf } from '../engine/tiles.js';
import { describeAction } from '../engine/round.js';
import { buildContext } from './context.js';
import { riskTable, tenpaiChance } from './danger.js';
import { rankCalls, rankDiscards, riskText, shantenText } from './local.js';

const relation = (d, n) => (n === 2 ? ['自己', '对手'] : ['自己', '下家', '对家', '上家'])[d];
const list = (kinds) => (kinds.length ? kinds.map(nameOf).join(' ') : '无');
const pct = (x) => `${Math.round(x * 100)}%`;

/** 从 docs/modes.md 取出某个玩法的一节 */
export function modeSection(modes, rules) {
  const title = `## ${RULES[rules].name}`;
  const from = modes.indexOf(`${title}\n`);
  if (from < 0) return '';
  const to = modes.indexOf('\n## ', from + title.length);
  return modes.slice(from, to < 0 ? undefined : to).trim();
}

/** section 是本局玩法的专门规则；大众麻将没有 */
export function systemPrompt(playbook, section = '') {
  return `你是一名麻将选手。规则和打法以下面这份《麻将玩法与思路》为准。

${playbook}
${section ? `\n---\n\n本局打的是下面这种玩法。与上文冲突时，以这一节为准。\n\n${section}\n` : ''}
---

## 你的任务

每次给你一个局面和一组编号的合法动作，你选一个。要求：

- 按第五节的决策顺序思考，并贯彻给你的牌风。
- 每个动作后附有程序算好的向听、进张和风险，这些数字是准确的；你负责判断路线、读牌和取舍。
- 只能选列出的编号。
- 只输出一个 JSON 对象：{"id": 编号, "reason": "不超过 40 字的理由"}。理由说清走什么路线或防谁，不要复述数字。`;
}

/** 合法动作去重（同种牌只留一张）并附上程序分析 */
export function analysedActions(view, style) {
  const ctx = buildContext(view);
  const out = [];
  const seen = new Set();
  const discards = view.actions.some((a) => a.type === 'discard') ? rankDiscards(view, style, ctx).list : [];
  const { risk } = riskTable(ctx);
  const calls = view.phase === 'claim' ? rankCalls(view, style, ctx) : null;
  for (const a of view.actions) {
    let note = '';
    if (a.type === 'discard') {
      const kind = kindOf(a.tile);
      if (seen.has(kind)) continue;
      seen.add(kind);
      const d = discards.find((x) => x.kind === kind);
      note = `${shantenText(d.shanten)}，进张 ${d.count}，路线 ${d.route}，点炮${riskText(risk[kind])}`;
      const own = view.hand.filter((id) => kindOf(id) === kind);
      out.push({ action: { type: 'discard', tile: own.includes(view.drawn) ? view.drawn : own[0] }, note, score: d.score });
      continue;
    }
    if (a.type === 'pass') {
      note = `保持${shantenText(calls.stay.shanten)}，进张 ${calls.stay.count}`;
    } else if (calls && a.type !== 'hu') {
      const c = calls.list.find((x) => x.action === a);
      note = `之后${shantenText(c.shanten)}，进张 ${c.count}${c.discard === undefined ? '' : `，建议接着打 ${nameOf(c.discard)}`}`;
    }
    out.push({ action: a, note });
  }
  // 弃牌按程序评分排好，模型更容易看清主次
  return out.sort((a, b) => (b.score ?? Infinity) - (a.score ?? Infinity));
}

export function statePrompt(view, style, options) {
  const ctx = buildContext(view);
  const { seat } = view;
  const n = view.players.length;
  const wind = (s) => WIND_NAMES[(s - view.dealer + n) % n];
  const lack = (s) => (view.players[s].lack >= 0 ? `，缺${'万筒条'[view.players[s].lack]}` : '');
  const lines = [
    `你的牌风：${style.name}（${style.idea}）。`,
    `${ctx.rule.name}，${WIND_NAMES[view.roundWind]}风圈，你是${wind(seat)}家${seat === view.dealer ? '（庄家）' : ''}${lack(seat)}，第 ${ctx.turn} 巡，牌墙剩 ${view.remaining} 张。`,
    `你的手牌：${list(view.hand.map(kindOf))}${view.drawn !== null ? `（刚摸到 ${nameOf(kindOf(view.drawn))}）` : ''}`,
  ];
  for (let i = 0; i < n; i++) {
    const s = (seat + i) % n;
    const p = view.players[s];
    const melds = p.melds.map((m) => describeAction(m)).join('；') || '无';
    const pond = p.discards.map((d) => nameOf(kindOf(d.tile)) + (d.fromDraw ? '' : '*')).join(' ') || '无';
    const threat = p.won ? '，已胡离场' : i ? `，估计听牌 ${pct(tenpaiChance(ctx, s))}` : '';
    lines.push(`${relation(i, n)}（${wind(s)}${s === view.dealer ? '，庄' : ''}${lack(s)}，${view.scores[s]} 分${threat}）副露：${melds}。弃牌：${pond}`);
  }
  lines.push('（弃牌带 * 是从手里换出的，不带是摸什么打什么。）');
  if (view.phase === 'claim') {
    const from = relation((view.last.seat - seat + n) % n, n);
    lines.push(`${from}${view.last.rob ? '补杠' : '打出'} ${nameOf(kindOf(view.last.tile))}，轮到你表态。`);
  } else {
    lines.push('轮到你出牌。');
  }
  lines.push('可选动作：', ...options.map((o, i) => `${i}. ${describeAction(o.action, view.last)}${o.note ? `（${o.note}）` : ''}`));
  return lines.join('\n');
}

/** 从模型回复里取出选择；不合格返回 null */
export function parseChoice(text, options) {
  const match = /\{[^{}]*\}/.exec(text ?? '');
  if (!match) return null;
  let data;
  try { data = JSON.parse(match[0]); } catch { return null; }
  const option = Number.isInteger(data.id) ? options[data.id] : undefined;
  if (!option) return null;
  const reason = typeof data.reason === 'string' ? data.reason.trim().slice(0, 120) : '';
  return { action: option.action, reason: reason || '（未说明理由）' };
}
