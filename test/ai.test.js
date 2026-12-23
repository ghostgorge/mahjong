import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { kindOf, makeRng, parseKinds, toCounts } from '../src/engine/tiles.js';
import { Round, sameAction } from '../src/engine/round.js';
import { shanten } from '../src/engine/shanten.js';
import { decide, rankDiscards } from '../src/ai/local.js';
import { buildContext } from '../src/ai/context.js';
import { hitChances } from '../src/ai/danger.js';
import { STYLES } from '../src/ai/styles.js';
import { RULES } from '../src/engine/rules.js';
import { analysedActions, modeSection, parseChoice, statePrompt, systemPrompt } from '../src/ai/prompt.js';

const playbook = readFileSync(new URL('../docs/playbook.md', import.meta.url), 'utf8');
const modes = readFileSync(new URL('../docs/modes.md', import.meta.url), 'utf8');

/** 造一个轮到自己出牌的视角 */
function viewOf(hand, { discards = [[], [], [], []], melds = [[], [], [], []], remaining = 60, dealer = 1 } = {}) {
  const next = new Array(34).fill(0);
  const ids = (text) => parseKinds(text).map((k) => k * 4 + next[k]++);
  const own = ids(hand);
  let order = 0;
  return {
    seat: 0, dealer, roundWind: 0, phase: 'act', turn: 0, remaining, scores: [1000, 1000, 1000, 1000], last: null,
    hand: own, drawn: own.at(-1),
    players: [0, 1, 2, 3].map((s) => ({
      handCount: 13,
      melds: melds[s].map(([type, text]) => ({ type, kind: parseKinds(text)[0], tiles: ids(text) })),
      discards: discards[s].flatMap((t) => ids(t)).map((tile) => ({ tile, fromDraw: false, claimed: false, order: order++ })),
    })),
    actions: own.map((tile) => ({ type: 'discard', tile })),
  };
}
const kindsIn = (text) => new Set(parseKinds(text));

for (const rules of Object.keys(RULES)) test(`四种牌风自对弈${RULES[rules].name}：动作始终合法，视角之外的信息不参与`, () => {
  const rng = makeRng(21);
  const styles = Object.values(STYLES);
  let wins = 0;
  for (let g = 0; g < 14; g++) {
    const r = new Round({ rules, dealer: g % RULES[rules].players, rng });
    while (r.phase !== 'over') {
      const seat = r.pendingSeats()[0];
      const view = JSON.parse(JSON.stringify(r.viewFor(seat)));
      const d = decide(view, styles[(seat + g) % 4]);
      assert.ok(view.actions.some((a) => sameAction(a, d.action)));
      assert.ok(d.reason);
      r.act(seat, d.action);
    }
    wins += r.wins.length;
  }
  assert.ok(wins >= 7, `14 局应有过半胡牌，实际 ${wins}`);
});

test('牌效率：开局先丢孤张客风，听牌时选张数多的', () => {
  const early = decide(viewOf('23m567m34p678p55s9m4z'), STYLES.balanced);
  assert.ok(kindsIn('4z9m').has(kindOf(early.action.tile)));
  // 打 1p 留两面 34m，打 4m 或 3m 会变成更差的听牌
  const ready = decide(viewOf('34m567m456p678s55s1p'), STYLES.balanced);
  assert.equal(kindOf(ready.action.tile), parseKinds('1p')[0]);
  assert.match(ready.reason, /听牌/);
});

test('防守：中盘面对三副露，远离听牌时弃胡打熟张', () => {
  const view = viewOf('147m258p369s12355z', {
    remaining: 18,
    discards: [['9m9p8s8m7p4s1s7s1p2p6p9s'], ['3s5m2s1m8s6s7m1s2s9m4s'], ['1z1z4z'], ['3s']],
    melds: [[], [['peng', '333p'], ['peng', '666z'], ['peng', '777z']], [], []],
  });
  const { list, threats } = rankDiscards(view, STYLES.guard);
  assert.ok(threats.find((t) => t.seat === 1).tenpai > 0.5);
  assert.ok(list[0].risk <= Math.min(...list.map((d) => d.risk)) + 1, '选了接近最安全的牌');
  assert.notEqual(kindOf(decide(view, STYLES.guard).action.tile), parseKinds('5z')[0], '第三种箭牌不能打');
});

test('读牌：对手一色时，那门花色更危险；壁外更安全', () => {
  const ctx = buildContext(viewOf('147m258p369s1234z5z', {
    discards: [[], ['19p28s37p46s'], [], []],
    melds: [[], [['chi', '234m'], ['peng', '888m']], [], []],
  }));
  const hit = hitChances(ctx, 1);
  assert.ok(hit[parseKinds('5m')[0]] > 5 * hit[parseKinds('5s')[0]]);
  const wall = buildContext(viewOf('147m258p369s1234z5z', { discards: [['8s8s8s8s'], [], [], []] }));
  const h = hitChances(wall, 1);
  assert.ok(h[parseKinds('9s')[0]] < h[parseKinds('9m')[0]]);
});

test('提示词：含文档全文和牌风，不含别人的手牌；动作去重', () => {
  const r = new Round({ rng: makeRng(4) });
  const view = r.viewFor(r.turn, [1000, 1000, 1000, 1000]);
  const options = analysedActions(view, STYLES.builder);
  assert.equal(options.length, toCounts(view.hand).filter(Boolean).length);
  assert.ok(systemPrompt(playbook).includes(playbook));
  const text = statePrompt(view, STYLES.builder, options);
  assert.match(text, /做牌流/);
  assert.match(text, /0\. 打 /);
  assert.ok(!/undefined|NaN/.test(text), text);
});

test('模型回复：只认合法编号', () => {
  const options = [{ action: { type: 'pass' } }, { action: { type: 'peng', kind: 3 } }];
  assert.deepEqual(parseChoice('{"id":1,"reason":"碰"}', options), { action: options[1].action, reason: '碰' });
  assert.deepEqual(parseChoice('好的 ```json\n{"id": 0}\n```', options).action, { type: 'pass' });
  for (const bad of ['', null, '碰', '{"id":2}', '{"id":"1"}', '{"id":-1}', '{id:1}']) assert.equal(parseChoice(bad, options), null);
});

test('文档与代码一致：四种牌风的数值', () => {
  for (const s of Object.values(STYLES)) {
    const row = playbook.split('\n').find((l) => l.startsWith(`| ${s.name} |`));
    assert.ok(row, s.name);
    const [, , idea, greed, caution] = row.split('|').map((x) => x.trim());
    assert.equal(idea, s.idea);
    assert.equal(Number(greed), s.greed);
    assert.equal(Number(caution), s.caution);
  }
});

test('能胡就胡，防守流也不例外', () => {
  const view = viewOf('123m456p789s22z345m');
  assert.equal(shanten(toCounts(view.hand)), -1);
  view.actions.unshift({ type: 'hu' });
  assert.equal(decide(view, STYLES.guard).action.type, 'hu');
});

test('血战：定最弱的一门，换走最没用的牌，不拆刻子', () => {
  const view = { ...viewOf('111m234m567m78p2s9s'), rules: 'sichuan', phase: 'lack', actions: [] };
  view.players.forEach((p) => { p.lack = -1; });
  assert.equal(decide(view, STYLES.balanced).action.suit, 2);
  const swap = { ...viewOf('111m234m56m258p69s'), rules: 'sichuan', phase: 'exchange' };
  swap.players.forEach((p) => { p.lack = -1; });
  assert.deepEqual(new Set(decide(swap, STYLES.balanced).action.tiles.map(kindOf)), kindsIn('258p'));
});

test('血战读牌：对手定缺的那门绝对安全', () => {
  const view = { ...viewOf('147m258p369s12p4m6m'), rules: 'sichuan' };
  view.players.forEach((p, i) => { p.lack = i === 1 ? 0 : 2; });
  const hit = hitChances(buildContext(view), 1);
  assert.equal(hit[parseKinds('4m')[0]], 0);
  assert.ok(hit[parseKinds('5p')[0]] > 0);
});

test('癞子：不打红中', () => {
  const view = { ...viewOf('123m456p78s19s2p6m55z'), rules: 'hongzhong' };
  assert.notEqual(kindOf(decide(view, STYLES.balanced).action.tile), parseKinds('5z')[0]);
});

test('每种玩法都有专门的规则一节，并进入提示词', () => {
  assert.equal(modeSection(modes, 'classic'), '');
  for (const id of ['sichuan', 'hongzhong', 'duel']) {
    const section = modeSection(modes, id);
    assert.ok(section.startsWith(`## ${RULES[id].name}`));
    assert.ok(section.includes('### 规则') && section.includes('### 思路'));
    assert.equal(section.split('\n## ').length, 1, '只取一节');
    assert.ok(systemPrompt(playbook, section).includes(section));
  }
});
