// 牌桌界面与对局流程。规则全在 engine，思路全在 ai，这里只负责显示和收集操作。
import { WIND_NAMES, kindOf, nameOf } from '../engine/tiles.js';
import { describeAction } from '../engine/round.js';
import { Match } from '../engine/match.js';
import { STYLES } from '../ai/styles.js';
import { decide, rankDiscards, riskText, shantenText } from '../ai/local.js';
import { buildContext } from '../ai/context.js';
import { riskTable } from '../ai/danger.js';
import { evaluateHand } from '../ai/evaluate.js';
import { decideWithLlm, llmStatus } from '../ai/llm.js';
import { installFaces, tileHtml } from './tileface.js';
import { esc, renderMarkdown } from './markdown.js';
import { playSound, setSound, unlockSound } from './sound.js';

const $ = (id) => document.getElementById(id);
const ME = 0;
const NAMES = ['你', '下家', '对家', '上家'];
const DELAY = { slow: 1200, mid: 650, fast: 160 };
const CALLS = { chi: '吃', peng: '碰', minggang: '杠', angang: '杠', bugang: '杠', hu: '胡' };
const SAVE = 'mahjong.save.v1';
const PREFS = 'mahjong.prefs.v1';

const store = {
  get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 无痕模式等情况下不存档 */ } },
};

const prefs = {
  circles: 1, styles: ['balanced', 'speed', 'builder', 'guard'], brain: 'local',
  hint: true, open: false, sound: true, speed: 'mid', ...store.get(PREFS),
};
if (!prefs.styles.every((s) => STYLES[s])) prefs.styles = ['balanced', 'speed', 'builder', 'guard'];

let match = null;
let log = []; // 本局记录：{ seat, text, why, source }
let auto = false;
let selected = null; // 选中的牌 id
let advice = null; // 当前给你的建议
let waiting = null; // 等你操作时的 { resolve }
let runId = 0; // 开新局时让旧流程退出
let llm = { available: false };
let llmFailures = 0;

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const styleOf = (seat) => STYLES[prefs.styles[seat]];
const snapshot = () => ({ match, log });
const save = () => store.set(SAVE, snapshot());
const savePrefs = () => store.set(PREFS, prefs);
/** 引擎里的 deltas 在结算前要叠加到总分上 */
const liveScore = (seat) => match.scores[seat] + (match.round.settled ? 0 : match.round.deltas[seat]);
const view = (seat) => match.round.viewFor(seat, match.scores);

// ---------- 对局流程 ----------

async function run() {
  const id = ++runId;
  const alive = () => id === runId;
  while (alive()) {
    const { round } = match;
    save();
    if (round.phase === 'over') { await finishRound(alive); return; }
    if (round.phase === 'act') await playTurn(round, alive);
    else await playClaims(round, alive);
  }
}

async function playTurn(round, alive) {
  const seat = round.turn;
  const started = Date.now();
  let decision;
  if (seat === ME && !auto) {
    prepareAdvice();
    render();
    decision = await askHuman();
  } else {
    advice = null;
    render();
    await sleep(16); // 先把界面画出来再算
    decision = await think(seat);
    await sleep(Math.max(0, DELAY[prefs.speed] - (Date.now() - started)));
  }
  if (alive()) perform(round, seat, decision);
}

async function playClaims(round, alive) {
  const claims = round.claims;
  const open = () => alive() && round.claims === claims;
  const seats = round.pendingSeats();
  if (seats.includes(ME) && !auto) prepareAdvice(); else advice = null;
  render();
  await Promise.all(seats.map(async (seat) => {
    const decision = seat === ME && !auto ? await askHuman() : await think(seat);
    if (!open()) return;
    if (seat !== ME && decision.action.type !== 'pass') await sleep(DELAY[prefs.speed] / 2);
    if (!open()) return;
    perform(round, seat, decision);
    // 别家的胡已经定了结果，不用再等你
    if (!open()) waiting?.resolve(null);
  }));
}

function askHuman() {
  return new Promise((resolve) => {
    waiting = { resolve: (d) => { waiting = null; resolve(d); } };
    render();
  });
}

const human = (action) => { waiting?.resolve({ action, reason: '', source: 'human' }); };

async function think(seat) {
  const v = view(seat);
  const style = styleOf(seat);
  if (prefs.brain !== 'llm' || !llm.available) return decide(v, style);
  const d = await decideWithLlm(v, style);
  if (d.source === 'fallback') {
    llmFailures++;
    if (llmFailures >= 3) {
      llm = { ...llm, available: false };
      note(`大模型连续没有响应（${d.error}），改由本地 AI 继续`);
    }
  } else if (d.source === 'llm') llmFailures = 0;
  return d;
}

function perform(round, seat, decision) {
  if (!decision) return;
  const { action, reason, source } = decision;
  const { last } = round;
  const before = round.phase;
  round.act(seat, action);
  selected = null;
  if (action.type !== 'pass') log.unshift({ seat, text: describeAction(action, before === 'claim' ? last : null), why: reason, source });
  const word = action.type === 'hu' ? (before === 'act' ? '自摸' : '胡') : CALLS[action.type];
  if (action.type === 'discard') playSound('discard');
  // 抢到牌的人才喊；同时表态但被截的不喊
  else if (word && round.events.some((e) => e.seat === seat && e.type === action.type && !e.shown)) {
    banner(seat, word);
    playSound(action.type === 'hu' ? 'win' : 'call');
  }
  for (const e of round.events) e.shown = true;
}

const note = (text) => { log.unshift({ seat: null, text, why: '' }); };

function banner(seat, word) {
  const el = document.createElement('span');
  el.className = `b${seat}`;
  el.textContent = word;
  $('banner').append(el);
  setTimeout(() => el.remove(), 950);
}

async function finishRound(alive) {
  const { round } = match;
  advice = null;
  if (!round.settled) {
    match.settle();
    round.settled = true;
    save();
    render();
    await sleep(round.result.type === 'hu' ? 1000 : 500);
    if (!alive()) return;
  }
  render();
  showResult();
}

function nextRound() {
  $('result').close();
  if (match.over) { openSetup(); return; }
  match.startRound();
  log = [];
  run();
}

function newMatch() {
  match = new Match({ circles: prefs.circles });
  match.startRound();
  log = [];
  llmFailures = 0;
  if (prefs.brain === 'llm' && !llm.available) note('没有连上大模型服务，对手由本地 AI 控制');
  waiting = null;
  run();
}

/** 给人看的建议：始终用均衡流，只看你能看到的牌 */
function prepareAdvice() {
  const v = view(ME);
  const pick = decide(v, STYLES.balanced);
  advice = { ...pick, phase: v.phase, ...(v.phase === 'act' ? rankDiscards(v, STYLES.balanced) : {}) };
}

// ---------- 画面 ----------

const meldHtml = (m) => `<span class="meld" title="${CALLS[m.type]}">${m.tiles.map((t, i) => tileHtml(m.type === 'angang' && (i === 0 || i === 3) ? null : kindOf(t))).join('')}</span>`;
const meldsHtml = (seat) => match.round.seats[seat].melds.map(meldHtml).join('');
const windOf = (seat) => WIND_NAMES[match.round.seatWind(seat)];

function render() {
  if (!match) return;
  const { round } = match;
  const over = round.phase === 'over';
  $('info').textContent = `${WIND_NAMES[match.round.roundWind]}风圈 · 第 ${match.index} 局${match.streak ? ` · 连庄 ${match.streak}` : ''} · 共 ${match.circles} 圈`;

  const acting = round.phase === 'claim' ? round.last.seat : round.turn;
  for (const seat of [1, 2, 3]) {
    const s = round.seats[seat];
    const show = over || prefs.open;
    const el = $(`seat-${seat}`);
    el.classList.toggle('on', !over && acting === seat);
    el.innerHTML = `<div class="who">${seat === round.dealer ? '<span class="dealer">庄</span>' : ''}<b>${NAMES[seat]}</b><span class="score">${liveScore(seat)}</span><small>${windOf(seat)}家 · ${styleOf(seat).name}</small></div>`
      + (show ? `<div class="shown">${s.hand.map((t) => tileHtml(kindOf(t))).join('')}</div>` : `<div class="backs">${tileHtml(null).repeat(s.hand.length)}</div>`)
      + `<div class="melds">${meldsHtml(seat)}</div>`;
  }

  $('ponds').innerHTML = [3, 2, 1, 0].map((seat) => {
    const { discards } = round.seats[seat];
    return `<div class="pond p${seat}" role="group" aria-label="${NAMES[seat]}的弃牌">${discards.map((d, i) => {
      const fresh = !over && round.last && !round.last.rob && round.last.seat === seat && i === discards.length - 1 && !d.claimed;
      return tileHtml(kindOf(d.tile), { cls: `${d.claimed ? 'gone' : ''} ${fresh ? 'fresh' : ''}` });
    }).join('')}</div>`;
  }).join('') + `<div id="compass">${[[2, 'n'], [3, 'w'], [1, 'e'], [0, 's']].map(([seat, area]) => `<i style="grid-area:${area}" class="${!over && acting === seat ? 'on' : ''}">${windOf(seat)}</i>`).join('')}<strong>${round.remaining}<small>剩余</small></strong></div>`;

  renderMe(over, acting);
  renderMind();
}

function renderMe(over, acting) {
  const { round } = match;
  const mine = round.seats[ME];
  const myTurn = !!waiting && round.phase === 'act';
  const actions = waiting ? round.legalActions(ME) : [];

  const who = `<div class="who">${round.dealer === ME ? '<span class="dealer">庄</span>' : ''}<b>你</b><span class="score">${liveScore(ME)}</span><small>${windOf(ME)}家${auto ? ' · 托管中' : ''}</small></div>`;
  const buttons = actions.filter((a) => a.type !== 'discard').map((a, i) => actionButton(a, i));
  let status = '';
  if (over) status = '<button type="button" class="main" data-do="result">查看结果</button>';
  else if (!buttons.length) status = `<span class="wait">${myTurn ? (selected === null ? '轮到你出牌' : '再点一次打出') : acting === ME ? '等别家表态' : `${NAMES[acting]}出牌中`}</span>`;
  $('bar').innerHTML = who + buttons.join('') + status;

  const focused = document.activeElement?.dataset?.tile;
  const suggest = prefs.hint && myTurn && advice?.action.type === 'discard' ? kindOf(advice.action.tile) : null;
  const rest = mine.hand.filter((t) => t !== mine.drawn);
  const order = mine.drawn === null || !mine.hand.includes(mine.drawn) ? mine.hand : [...rest, mine.drawn];
  let marked = false;
  $('hand').innerHTML = order.map((t) => {
    const kind = kindOf(t);
    const tip = suggest === kind && !marked && (marked = true);
    const cls = [t === mine.drawn ? 'drawn' : '', t === selected ? 'up' : '', tip ? 'tip' : ''].join(' ');
    return tileHtml(kind, { tag: 'button', cls, attrs: `data-tile="${t}" ${myTurn ? '' : 'aria-disabled="true"'}` });
  }).join('') + (mine.melds.length ? `<div class="melds">${meldsHtml(ME)}</div>` : '');
  if (focused) $('hand').querySelector(`[data-tile="${focused}"]`)?.focus();
  if (selected !== null) {
    for (const el of document.querySelectorAll(`#table .tile[data-k="${kindOf(selected)}"]`)) if (!el.dataset.tile) el.classList.add('same');
  }
  $('tip').innerHTML = tipHtml(myTurn);
}

function actionButton(a, i) {
  const cls = a.type === 'hu' ? 'win' : a.type === 'pass' ? '' : 'main';
  let label = a.type === 'pass' ? '过' : CALLS[a.type];
  if (a.type === 'hu' && match.round.phase === 'act') label = '自摸';
  if (a.type === 'chi') {
    const called = kindOf(match.round.last.tile);
    label += [0, 1, 2].map((d) => a.kind + d).filter((k) => k !== called).map((k) => tileHtml(k)).join('');
  } else if (a.type !== 'hu' && a.type !== 'pass') label += tileHtml(a.kind);
  return `<button type="button" class="${cls}" data-act="${i}">${label}</button>`;
}

const tileList = (tiles) => tiles.map((t) => `${nameOf(t.kind)}×${t.left}`).join(' ');

function tipHtml(myTurn) {
  if (!waiting || !advice) return '';
  if (myTurn && selected !== null) {
    const d = advice.list.find((x) => x.kind === kindOf(selected));
    if (d) {
      const what = d.shanten === 0 ? '听' : '进张';
      return `打${nameOf(d.kind)}：<em>${shantenText(d.shanten)}</em>，${what} ${d.tiles.length > 9 ? `${d.tiles.length} 种` : tileList(d.tiles) || '无'}，共 ${d.count} 张，点炮${riskText(d.risk)}`;
    }
  }
  if (!prefs.hint) return '';
  const verb = advice.action.type === 'discard' ? '' : `<em>${describeAction(advice.action)}</em>　`;
  return `建议：${verb}${esc(advice.reason)}`;
}

function renderMind() {
  const { round } = match;
  const parts = [];
  if (prefs.hint && round.phase !== 'over') {
    const ctx = buildContext(view(ME));
    parts.push(`<section><h2>对手听牌的可能</h2>${riskTable(ctx).threats.map((t) => `<div class="meter"><span>${NAMES[t.seat]}</span><i style="--p:${Math.round(t.tenpai * 100)}%"></i><span>${Math.round(t.tenpai * 100)}%</span></div>`).join('')}<small>只根据巡目、副露和弃牌推算</small></section>`);
    if (waiting && advice?.list) parts.push(`<section><h2>打哪张</h2>${advice.list.slice(0, 5).map((d) => `<div class="plan">${tileHtml(d.kind)}<span>${shantenText(d.shanten)}，进张 ${d.count}<br><small>${d.route === '听牌' ? `约 ${d.fan.toFixed(1)} 番` : `路线：${d.route}`}</small></span><span>胡率 ${Math.round(d.win * 100)}%<br><small>${riskText(d.risk)}</small></span></div>`).join('')}</section>`);
    else if (view(ME).hand.length % 3 === 1) {
      const e = evaluateHand(ctx.hand, ctx.melds, ctx, STYLES.balanced);
      parts.push(`<section><h2>你的手牌</h2><p>${shantenText(e.shanten)}，${e.shanten === 0 ? '听' : '进张'} ${e.count} 张${e.tiles.length && e.tiles.length < 13 ? `：${tileList(e.tiles)}` : ''}</p><small>${e.route === '听牌' ? `约 ${e.fan.toFixed(1)} 番` : `路线：${e.route}`}，胡率 ${Math.round(e.win * 100)}%</small></section>`);
    }
  }
  const reveal = prefs.open || round.phase === 'over';
  const items = log.slice(0, 60).map((l) => {
    if (l.seat === null) return `<li>${esc(l.text)}</li>`;
    const why = (reveal || l.seat === ME) && l.why ? `<small>${esc(l.why)}${l.source === 'llm' ? '（大模型）' : l.source === 'fallback' ? '（大模型超时，本地代打）' : ''}</small>` : '';
    return `<li><b>${NAMES[l.seat]}</b> ${esc(l.text)}${why}</li>`;
  }).join('');
  parts.push(`<section><h2>牌局记录</h2>${items ? `<ol id="log">${items}</ol>` : '<small>还没有人出牌</small>'}${reveal ? '' : '<small>打开“明牌”可看对手手牌和思路，每局结束后也会公开</small>'}</section>`);
  $('mind').innerHTML = parts.join('');
}

const signed = (n) => `<span class="d ${n > 0 ? 'plus' : n < 0 ? 'minus' : ''}">${n > 0 ? '+' : ''}${n}</span>`;

function showResult() {
  const { round } = match;
  const r = round.result;
  let head;
  if (r.type === 'hu') {
    const s = round.seats[r.winner];
    const title = r.winner === ME ? '你胡了' : `${NAMES[r.winner]}胡了`;
    const rest = s.hand.slice();
    rest.splice(rest.indexOf(r.tile), 1);
    const kong = r.kong.some(Boolean) ? '，另有杠分' : '';
    head = `<h2>${title}</h2><p class="sub">${r.loser === null ? '自摸，三家各付一份' : `${NAMES[r.loser]}点炮，独付三份`}。共 ${r.fan} 番，一份 ${r.unit} 分${round.dealer === r.winner || r.loser === null || r.loser === round.dealer ? '，庄家参与的翻倍' : ''}${kong}。</p>
      <div class="cards">${rest.map((t) => tileHtml(kindOf(t))).join('')}${tileHtml(kindOf(r.tile), { cls: 'last' })}<div class="melds">${s.melds.map(meldHtml).join('')}</div></div>
      <ul class="fans">${r.fans.length ? r.fans.map((f) => `<li>${f.name} <b>${f.fan} 番</b></li>`).join('') : '<li>没有番种，按 0 番算</li>'}</ul>`;
  } else {
    head = `<h2>流局</h2><p class="sub">牌墙摸完，无人胡牌${r.kong.some(Boolean) ? '，只结算杠分' : ''}。</p>`;
  }
  const order = match.over ? [0, 1, 2, 3].sort((a, b) => match.scores[b] - match.scores[a]) : [0, 1, 2, 3];
  const rows = order.map((seat, i) => {
    const s = round.seats[seat];
    const waits = r.waits?.[seat];
    const last = log.find((l) => l.seat === seat && l.why && l.text !== '胡');
    const cards = r.winner === seat ? '' : `<div class="small">${s.hand.map((t) => tileHtml(kindOf(t))).join('')}<div class="melds">${s.melds.map(meldHtml).join('')}</div></div>`;
    return `<div><div class="line">${match.over ? `<b>第 ${i + 1} 名</b>` : ''}<b>${NAMES[seat]}</b><small>${seat === ME ? '' : styleOf(seat).name}${waits?.length ? ` · 听 ${waits.map(nameOf).join('、')}` : ''}</small>${signed(round.deltas[seat])}<span>${match.scores[seat]} 分</span></div>${cards}${seat !== ME && last ? `<small>最后的思路：${esc(last.why)}</small>` : ''}</div>`;
  }).join('');
  $('result').innerHTML = `${head}${match.over ? '<p class="sub"><b>全部打完，最终排名：</b></p>' : ''}<div class="others">${rows}</div>
    <div class="row"><button type="button" data-do="look">看牌桌</button><button type="button" class="main" data-do="next">${match.over ? '再来一场' : '下一局'}</button></div>`;
  if (!$('result').open) $('result').showModal();
  $('result').querySelector('.main').focus({ preventScroll: true });
  $('result').scrollTop = 0;
}

// ---------- 弹窗与操作 ----------

function openSetup() {
  $('set-circles').value = prefs.circles;
  for (const s of [1, 2, 3]) $(`set-style-${s}`).value = prefs.styles[s];
  $('set-brain').value = prefs.brain;
  updateBrainNote();
  $('setup').showModal();
  llmStatus().then((s) => { llm = s; updateBrainNote(); });
}

function updateBrainNote() {
  $('brain-note').textContent = $('set-brain').value !== 'llm'
    ? '本地 AI 按《玩法与思路》里的公式计算，不联网。'
    : llm.available
      ? `以《玩法与思路》全文作为提示词，由 ${llm.model} 出牌，每手约一两秒；没响应时本地 AI 代打。`
      : llm.reachable
        ? '本地服务还没有配置密钥，设置方法见项目 README。未配置时仍由本地 AI 控制。'
        : '大模型需要在自己电脑上用 npm start 启动并配置密钥，当前页面连不到，将由本地 AI 控制。';
}

let bookReady = false;
async function openBook() {
  $('book').showModal();
  if (bookReady) return;
  $('book-body').innerHTML = '<p>正在打开…</p>';
  try {
    const res = await fetch('docs/playbook.md');
    if (!res.ok) throw new Error(res.status);
    const { html, headings } = renderMarkdown(await res.text());
    $('book-body').innerHTML = html;
    $('book-nav').innerHTML = headings.filter((h) => h.level === 2).map((h) => `<button type="button" data-go="${h.id}">${esc(h.text.replace(/^.+?、/, ''))}</button>`).join('');
    bookReady = true;
  } catch {
    $('book-body').innerHTML = '<p>没能读到文档。它在项目的 docs/playbook.md。</p>';
  }
}

function onHandClick(e) {
  const el = e.target.closest('[data-tile]');
  if (!el || !waiting || match.round.phase !== 'act') return;
  const tile = Number(el.dataset.tile);
  if (selected === tile) human({ type: 'discard', tile });
  else { selected = tile; render(); }
}

function onBarClick(e) {
  const el = e.target.closest('button');
  if (!el) return;
  if (el.dataset.do === 'result') { showResult(); return; }
  const action = match.round.legalActions(ME).filter((a) => a.type !== 'discard')[Number(el.dataset.act)];
  if (action) human(action);
}

function setAuto(on) {
  auto = on;
  if (on && waiting) {
    // 正等你操作时打开托管：立刻替你决定
    const { resolve } = waiting;
    resolve(decide(view(ME), STYLES.balanced));
  } else render();
}

function bind() {
  document.addEventListener('pointerdown', unlockSound);
  $('hand').addEventListener('click', onHandClick);
  $('bar').addEventListener('click', onBarClick);
  $('result').addEventListener('click', (e) => {
    const what = e.target.closest('[data-do]')?.dataset.do;
    if (what === 'next') nextRound();
    if (what === 'look') $('result').close();
  });

  for (const key of ['hint', 'open', 'sound']) {
    $(`sw-${key}`).checked = prefs[key];
    $(`sw-${key}`).addEventListener('change', (e) => {
      prefs[key] = e.target.checked;
      if (key === 'sound') setSound(prefs.sound);
      savePrefs();
      render();
    });
  }
  setSound(prefs.sound);
  $('sw-auto').checked = false;
  $('sw-auto').addEventListener('change', (e) => setAuto(e.target.checked));
  $('speed').value = prefs.speed;
  $('speed').addEventListener('change', (e) => { prefs.speed = e.target.value; savePrefs(); });

  const options = Object.values(STYLES).map((s) => `<option value="${s.id}">${s.name}：${s.idea}</option>`).join('');
  for (const s of [1, 2, 3]) $(`set-style-${s}`).innerHTML = options;
  $('open-setup').addEventListener('click', openSetup);
  $('setup-cancel').addEventListener('click', () => $('setup').close());
  $('set-brain').addEventListener('change', updateBrainNote);
  $('setup').querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    prefs.circles = Number($('set-circles').value);
    for (const s of [1, 2, 3]) prefs.styles[s] = $(`set-style-${s}`).value;
    prefs.brain = $('set-brain').value;
    savePrefs();
    $('setup').close();
    newMatch();
  });

  $('open-book').addEventListener('click', openBook);
  $('book-close').addEventListener('click', () => $('book').close());
  $('book-nav').addEventListener('click', (e) => {
    const id = e.target.closest('[data-go]')?.dataset.go;
    if (id) $(id).scrollIntoView({ block: 'start' });
  });
}

async function start(carried) {
  installFaces();
  bind();
  if (prefs.brain === 'llm') llm = await llmStatus();
  const saved = carried?.match ? carried : store.get(SAVE);
  try {
    if (!saved?.match?.round) throw new Error('没有存档');
    match = Match.restore(JSON.parse(JSON.stringify(saved.match)));
    log = saved.log ?? [];
    if (match.over && match.round.settled) throw new Error('上一场已结束');
    run();
  } catch {
    newMatch();
  }
}

const hot = window.claude?.hot;
hot?.snapshot?.(() => JSON.parse(JSON.stringify(snapshot())));
if (hot?.ready) hot.ready(start); else start(hot?.data);

