// 牌桌：对局流程、操作、角色反应。规则全在 engine，思路全在 ai。
import { WIND_NAMES, kindOf, nameOf, suitOf } from '../engine/tiles.js';
import { canExchange, describeAction } from '../engine/round.js';
import { Match } from '../engine/match.js';
import { RULES } from '../engine/rules.js';
import { STYLES } from '../ai/styles.js';
import { decide, rankDiscards, riskText, shantenText } from '../ai/local.js';
import { buildContext } from '../ai/context.js';
import { riskTable } from '../ai/danger.js';
import { evaluateHand } from '../ai/evaluate.js';
import { decideWithLlm, llmStatus } from '../ai/llm.js';
import { arrangeMatch } from '../stage/arrange.js';
import { tileHtml } from './tileface.js';
import { esc } from './markdown.js';
import { CAST, avatar, lineOf } from './avatars.js';
import { icon, toast } from './kit.js';
import { play, setTension, speak } from './audio.js';
import { prefs, savePrefs, saveStats, saves, setSave, stats } from './store.js';
import { recordMatch, recordRound } from './progress.js';
import { showRoundResult } from './result.js';

const ME = 0;
const DELAY = { slow: 1300, mid: 720, fast: 180 };
const CALLS = { chi: '吃', peng: '碰', minggang: '杠', angang: '杠', bugang: '杠', hu: '胡', pass: '过' };
const LACK = '万筒条';
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

export function createTable(app) {
  const el = document.createElement('section');
  el.id = 'table';
  el.className = 'screen';
  el.innerHTML = `
    <header class="bar">
      <button type="button" class="round" data-do="home" aria-label="回大厅">${icon('back')}</button>
      <p class="info"></p>
      <button type="button" class="round" data-do="mind" aria-label="牌理分析" title="牌理分析">${icon('chart')}</button>
      <button type="button" class="round" data-do="book" aria-label="玩法说明" title="玩法说明">${icon('book')}</button>
      <button type="button" class="round" data-do="music" data-toggle-music aria-label="音乐开关" title="音乐"></button>
      <button type="button" class="round" data-do="settings" aria-label="设置" title="设置">${icon('gear')}</button>
    </header>
    <div class="seats"></div>
    ${app.stage ? '' : '<div class="flat"></div>'}
    <div id="banner" aria-hidden="true"></div>
    <div id="me">
      <div class="acts" role="group" aria-label="可选操作"></div>
      <div class="plate mine"></div>
      <div id="hand" role="group" aria-label="你的手牌"></div>
      <div class="foot">
        <p id="tip" aria-live="polite"></p>
        <div class="switches">
          <button type="button" data-do="hint" aria-pressed="false">${icon('bulb')}提示</button>
          <button type="button" data-do="auto" aria-pressed="false">${icon('bot')}托管</button>
          <button type="button" data-do="open" aria-pressed="false">${icon('eye')}明牌</button>
        </div>
      </div>
    </div>
    <aside id="mind" hidden></aside>`;
  const $ = (q) => el.querySelector(q);

  let match = null;
  let log = []; // 本局记录：{ seat, text, why, source }
  let auto = false;
  let selected = []; // 选中的牌 id；换三张时可以有三张
  let advice = null;
  let waiting = null; // 等你操作时的 { resolve }
  let runId = 0; // 换局或离开时让旧流程退出
  let llm = { available: false };
  let llmFailures = 0;
  let moods = [];
  let moodTimer = 0;
  let dealt = null; // 已播放过发牌动画的局
  let flyFrom = null; // 你打出的牌在屏幕上的起点
  let result = null;

  const styleOf = (seat) => STYLES[prefs.styles[seat]];
  const castOf = (seat) => (seat === ME ? 'me' : styleOf(seat).id);
  const nameOfSeat = (seat) => CAST[castOf(seat)].name;
  const names = () => match.scores.map((_, s) => nameOfSeat(s));
  const view = (seat) => match.round.viewFor(seat, match.scores);
  const liveScore = (seat) => match.scores[seat] + (match.round.settled ? 0 : match.round.deltas[seat]);
  const save = () => setSave(match.rules, match.over && match.round.settled ? null : { match, log, styles: prefs.styles.slice() });
  const windOf = (seat) => WIND_NAMES[match.round.seatWind(seat)];

  // ---------- 对局流程 ----------

  async function run() {
    const id = ++runId;
    const alive = () => id === runId;
    waiting = null;
    while (alive()) {
      const { round } = match;
      save();
      if (round.phase === 'over') { await finishRound(alive); return; }
      if (round.phase === 'act') await playTurn(round, alive);
      else await playTogether(round, alive);
    }
  }

  async function playTurn(round, alive) {
    const seat = round.turn;
    const started = Date.now();
    let decision;
    if (seat === ME && !auto) {
      prepareAdvice();
      decision = await askHuman();
    } else {
      advice = null;
      if (seat !== ME) moods[seat] = 'think';
      render();
      await sleep(30); // 先把界面画出来再算
      decision = await think(seat);
      await sleep(Math.max(0, DELAY[prefs.speed] - (Date.now() - started)));
      if (moods[seat] === 'think') moods[seat] = 'idle';
    }
    if (alive()) perform(round, seat, decision);
  }

  /** 吃碰杠胡、换三张、定缺：几家同时做决定 */
  async function playTogether(round, alive) {
    const { phase, claims } = round;
    const open = (seat) => alive() && round.phase === phase && round.claims === claims && round.pendingSeats().includes(seat);
    const seats = round.pendingSeats();
    if (seats.includes(ME) && !auto) prepareAdvice(); else advice = null;
    render();
    await Promise.all(seats.map(async (seat) => {
      const decision = seat === ME && !auto ? await askHuman() : await think(seat);
      if (!open(seat)) return;
      if (seat !== ME && decision.action.type !== 'pass') await sleep(DELAY[prefs.speed] / 2);
      if (!open(seat)) return;
      perform(round, seat, decision);
      // 别家的胡已经定了结果，不用再等你
      if (alive() && round.claims !== claims) waiting?.resolve(null);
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
    const claiming = round.phase === 'claim';
    const seen = round.events.length;
    round.act(seat, action);
    selected = [];
    if (action.type !== 'pass') log.unshift({ seat, text: describeAction(action, claiming ? last : null), why: reason, source });
    for (const e of round.events.slice(seen)) react(round, e);
  }

  const note = (text) => { log.unshift({ seat: null, text, why: '' }); };

  /** 牌局事件 → 声音、喊话、表情、特效 */
  function react(round, e) {
    if (e.type === 'discard') {
      play('discard');
      speak(nameOf(kindOf(e.tile)), 'tile');
    } else if (e.type === 'exchange') {
      play('deal');
      toast(`三张牌传给${['', '下家', '对家', '上家'][e.dir]}`);
    } else if (e.type === 'lack') {
      play('call');
    } else if (e.type === 'hu') {
      const zimo = e.from === null;
      banner(e.seat, zimo ? '自摸' : '胡', true);
      speak(zimo ? '自摸' : '胡了');
      play('win');
      mood(e.seat, 'happy', 'win');
      if (!zimo) mood(e.from, 'sad', 'pain');
      celebrate(e.seat);
    } else if (CALLS[e.type]) {
      banner(e.seat, CALLS[e.type]);
      speak(CALLS[e.type]);
      play('call');
      if (Math.random() < 0.5) bubble(e.seat, 'calls');
    }
  }

  function mood(seat, value, kind) {
    moods[seat] = value;
    bubble(seat, kind);
    clearTimeout(moodTimer);
    moodTimer = setTimeout(() => { moods = []; if (match?.round.phase !== 'over') renderSeats(); }, 2600);
  }

  function bubble(seat, kind) {
    const box = seat === ME ? null : $(`.seat.s${seat}`);
    if (!box) return;
    const text = lineOf(castOf(seat), kind);
    setTimeout(() => {
      const old = $(`.seat.s${seat} .bubble`);
      old?.remove();
      $(`.seat.s${seat}`)?.insertAdjacentHTML('beforeend', `<span class="bubble">${text}</span>`);
      setTimeout(() => $(`.seat.s${seat} .bubble`)?.remove(), 2200);
    }, 60);
  }

  function banner(seat, word, big = false) {
    const b = document.createElement('span');
    b.className = `at${place(seat)} ${big ? 'big' : ''}`;
    b.textContent = word;
    $('#banner').append(b);
    setTimeout(() => b.remove(), big ? 1600 : 950);
  }
  /** 座位在画面上的方位：0 下 1 右 2 上 3 左 */
  const place = (seat) => (match.scores.length === 2 ? seat * 2 : seat);

  function celebrate(seat) {
    const at = [{ x: 0, z: 5 }, { x: 8, z: 0 }, { x: 0, z: -5 }, { x: -8, z: 0 }][place(seat)];
    const colors = ['#ffd45e', '#ff6b57', '#7ff5e2', '#fff3cf'];
    for (let i = 0; i < 4; i++) setTimeout(() => app.stage?.sparkle({ x: at.x + (Math.random() - 0.5) * 6, y: 1, z: at.z + (Math.random() - 0.5) * 2 }, { colors, count: 34, speed: 7, up: 11, size: 0.3, life: 1.5 }), i * 170);
  }

  async function finishRound(alive) {
    const { round } = match;
    advice = null;
    if (!round.settled) {
      match.settle();
      round.settled = true;
      recordRound(stats, match.rules, round.wins, ME);
      if (match.over) recordMatch(stats, match.rules, match.scores, ME);
      saveStats();
      save();
      round.wins.forEach((w) => { moods[w.winner] = 'happy'; });
      render();
      if (!round.wins.some((w) => w.winner === ME)) play('lose');
      await sleep(round.wins.length ? 1700 : 700);
      if (!alive()) return;
    }
    render();
    showResult();
  }

  function showResult() {
    if (result?.open) return; // 等动画时已经点开过
    result = showRoundResult({
      match, names: names(), cast: match.scores.map((_, s) => castOf(s)), log, me: ME,
      onNext() {
        if (match.over) { newMatch(match.rules); return; }
        match.startRound();
        log = [];
        run();
      },
      onHome() { app.go('lobby'); },
    });
  }

  function newMatch(rules) {
    match = new Match({ rules, circles: prefs.circles });
    match.startRound();
    log = [];
    auto = false;
    llmFailures = 0;
    if (prefs.brain === 'llm' && !llm.available) note('没有连上大模型服务，对手由本地 AI 控制');
    run();
  }

  /** 给人看的建议：始终用均衡流，只看你能看到的牌 */
  function prepareAdvice() {
    const v = view(ME);
    advice = { ...decide(v, STYLES.balanced), phase: v.phase, ...(v.phase === 'act' ? rankDiscards(v, STYLES.balanced) : {}) };
  }

  // ---------- 画面 ----------

  const portrait = () => innerHeight > innerWidth;
  const meldHtml = (m) => `<span class="meld" title="${CALLS[m.type]}">${m.tiles.map((t, i) => tileHtml(m.type === 'angang' && (i === 0 || i === 3) ? null : kindOf(t))).join('')}</span>`;

  function render() {
    if (!match) return;
    const { round } = match;
    const { rule } = round;
    const count = match.total === null ? `${WIND_NAMES[round.roundWind]}风圈 · 第 ${match.index} 局` : `第 ${match.index} / ${match.total} 局`;
    $('.info').innerHTML = `<b>${rule.name}</b><span>${count}${match.streak ? ` · 连庄 ${match.streak}` : ''}</span>`;
    renderSeats();
    renderMe();
    renderMind();
    renderStage();
  }

  const acting = () => { const { round } = match; return round.phase === 'claim' ? round.last.seat : round.phase === 'act' ? round.turn : null; };

  function plate(seat) {
    const { round } = match;
    const s = round.seats[seat];
    const tags = [
      seat === round.dealer ? '<i class="tag dealer">庄</i>' : '',
      s.lack >= 0 ? `<i class="tag lack">缺${LACK[s.lack]}</i>` : '',
      s.won ? `<i class="tag won">${round.rule.blood ? `第 ${s.won.order} 胡` : '胡'}</i>` : '',
    ].join('');
    return `${avatar(castOf(seat), moods[seat] ?? 'idle')}<div class="who"><b>${nameOfSeat(seat)}</b><span class="score">${liveScore(seat)}</span><span class="tags"><i class="tag">${windOf(seat)}</i>${tags}</span></div>`;
  }

  function renderSeats() {
    const box = $('.seats');
    const seats = match.scores.map((_, s) => s).filter((s) => s !== ME);
    if (box.children.length !== seats.length) box.innerHTML = [...seats].reverse().map((s) => `<div class="seat plate s${s} at${place(s)}"></div>`).join('');
    for (const seat of seats) {
      const node = $(`.seat.s${seat}`);
      const talk = node.querySelector('.bubble');
      node.classList.toggle('on', acting() === seat);
      node.classList.toggle('left', !!match.round.seats[seat].won);
      node.innerHTML = plate(seat);
      if (talk) node.append(talk);
    }
    const mine = $('.plate.mine');
    mine.classList.toggle('on', acting() === ME);
    mine.innerHTML = plate(ME);
  }

  function statusText() {
    const { round } = match;
    if (round.phase === 'over') return '';
    if (auto) return '托管中，由均衡流替你打';
    if (round.seats[ME].won) return '你已经胡了，看他们打完';
    if (round.phase === 'exchange') return waiting ? `选三张同花色的牌，传给${['', '下家', '对家', '上家'][round.swap.dir]}` : '等别家选牌';
    if (round.phase === 'lack') return waiting ? '选一门不要的花色' : '等别家定缺';
    if (waiting && round.phase === 'act') return selected.length ? '再点一次打出' : '轮到你出牌';
    return '';
  }

  function renderMe() {
    const { round } = match;
    const mine = round.seats[ME];
    const phase = waiting ? round.phase : null;
    const actions = waiting ? round.legalActions(ME).filter((a) => a.type !== 'discard') : [];

    let buttons;
    if (phase === 'exchange') {
      buttons = `<button type="button" class="act wide" data-do="swap" ${canExchange(mine.hand, selected) ? '' : 'disabled'}>换出</button>`;
    } else buttons = actions.map((a, i) => actionButton(a, i)).join('');
    if (round.phase === 'over') buttons = '<button type="button" class="act wide" data-do="result">查看结果</button>';
    $('.acts').innerHTML = buttons;

    const must = phase === 'act' && mine.hand.some((t) => suitOf(kindOf(t)) === mine.lack);
    const suggest = prefs.hint && waiting && advice
      ? advice.action.type === 'discard' ? [mine.hand.find((t) => kindOf(t) === kindOf(advice.action.tile))] : advice.action.type === 'exchange' ? advice.action.tiles : []
      : [];
    const rest = mine.hand.filter((t) => t !== mine.drawn);
    const order = mine.drawn === null || !mine.hand.includes(mine.drawn) ? mine.hand : [...rest, mine.drawn];
    const focused = document.activeElement?.dataset?.tile;
    $('#hand').innerHTML = order.map((t) => {
      const kind = kindOf(t);
      const cls = [
        t === mine.drawn ? 'drawn' : '', selected.includes(t) ? 'up' : '', suggest.includes(t) ? 'tip' : '',
        must && suitOf(kind) !== mine.lack ? 'dim' : '', kind === round.rule.wild ? 'wild' : '',
      ].join(' ');
      return tileHtml(kind, { tag: 'button', cls, attrs: `data-tile="${t}" ${phase === 'act' || phase === 'exchange' ? '' : 'aria-disabled="true"'}` });
    }).join('') + (mine.melds.length ? `<div class="melds">${mine.melds.map(meldHtml).join('')}</div>` : '');
    if (focused) $('#hand').querySelector(`[data-tile="${focused}"]`)?.focus({ preventScroll: true });

    const hint = tipHtml(phase === 'act');
    $('#tip').innerHTML = [statusText() && `<b>${statusText()}</b>`, hint].filter(Boolean).join('　');
    for (const key of ['hint', 'open']) $(`[data-do="${key}"]`).setAttribute('aria-pressed', prefs[key]);
    $('[data-do="auto"]').setAttribute('aria-pressed', auto);
  }

  function actionButton(a, i) {
    if (a.type === 'lack') return `<button type="button" class="act wide ${advice?.action.suit === a.suit && prefs.hint ? 'best' : ''}" data-act="${i}">缺${LACK[a.suit]}</button>`;
    let label = a.type === 'hu' && match.round.phase === 'act' ? '自摸' : CALLS[a.type];
    if (a.type === 'chi') {
      const called = kindOf(match.round.last.tile);
      label += `<span class="mini">${[0, 1, 2].map((d) => a.kind + d).filter((k) => k !== called).map((k) => tileHtml(k)).join('')}</span>`;
    } else if (a.kind !== undefined) label += `<span class="mini">${tileHtml(a.kind)}</span>`;
    return `<button type="button" class="act ${a.type}" data-act="${i}" aria-label="${describeAction(a)}">${label}</button>`;
  }

  const tileList = (tiles) => tiles.map((t) => `${nameOf(t.kind)}×${t.left}`).join(' ');

  function tipHtml(myTurn) {
    if (!waiting || !advice) return '';
    if (myTurn && selected.length) {
      const d = advice.list.find((x) => x.kind === kindOf(selected[0]));
      if (d) return `<em>${shantenText(d.shanten)}</em>，${d.shanten === 0 ? '听' : '进张'} ${d.tiles.length > 7 ? `${d.tiles.length} 种` : tileList(d.tiles) || '无'}，共 ${d.count} 张${match.round.rule.ron ? `，点炮${riskText(d.risk)}` : ''}`;
    }
    if (!prefs.hint) return '';
    const plain = ['discard', 'exchange', 'lack'].includes(advice.action.type);
    return `建议：${plain ? '' : `<em>${describeAction(advice.action)}</em> `}${esc(advice.reason)}`;
  }

  function renderMind() {
    const box = $('#mind');
    if (box.hidden) return;
    const { round } = match;
    const { rule } = round;
    const parts = [];
    if (round.phase === 'act' || round.phase === 'claim') {
      const ctx = buildContext(view(ME));
      const { threats } = riskTable(ctx);
      if (threats.length) parts.push(`<section><h3>对手听牌的可能</h3>${threats.map((t) => `<div class="meter"><span>${nameOfSeat(t.seat)}</span><i style="--p:${Math.round(t.tenpai * 100)}%"></i><span>${Math.round(t.tenpai * 100)}%</span></div>`).join('')}<small>只根据巡目、副露和弃牌推算</small></section>`);
      if (waiting && advice?.list) parts.push(`<section><h3>打哪张</h3>${advice.list.slice(0, 5).map((d) => `<div class="plan">${tileHtml(d.kind)}<span>${shantenText(d.shanten)}，进张 ${d.count}<br><small>${d.route === '听牌' ? `约 ${d.fan.toFixed(1)} 番` : `路线：${d.route}`}</small></span><span>胡率 ${Math.round(d.win * 100)}%<br><small>${rule.ron ? riskText(d.risk) : ''}</small></span></div>`).join('')}</section>`);
      else if (!round.seats[ME].won && round.seats[ME].hand.length % 3 === 1) {
        const e = evaluateHand(ctx.hand, ctx.melds, ctx, STYLES.balanced);
        parts.push(`<section><h3>你的手牌</h3><p>${shantenText(e.shanten)}，${e.shanten === 0 ? '听' : '进张'} ${e.count} 张${e.tiles.length && e.tiles.length < 13 ? `：${tileList(e.tiles)}` : ''}</p><small>${e.route === '听牌' ? `约 ${e.fan.toFixed(1)} 番` : `路线：${e.route}`}，胡率 ${Math.round(e.win * 100)}%</small></section>`);
      }
    }
    const reveal = prefs.open || round.phase === 'over';
    const items = log.slice(0, 60).map((l) => {
      if (l.seat === null) return `<li>${esc(l.text)}</li>`;
      const why = (reveal || l.seat === ME) && l.why ? `<small>${esc(l.why)}${l.source === 'llm' ? '（大模型）' : l.source === 'fallback' ? '（大模型超时，本地代打）' : ''}</small>` : '';
      return `<li><b>${nameOfSeat(l.seat)}</b> ${esc(l.text)}${why}</li>`;
    }).join('');
    parts.push(`<section><h3>牌局记录</h3>${items ? `<ol class="log">${items}</ol>` : '<small>还没有人出牌</small>'}${reveal ? '' : '<small>打开“明牌”可看对手手牌和思路，每局结束后也会公开</small>'}</section>`);
    box.innerHTML = `<div class="mind-head"><h2>牌理</h2><button type="button" class="round" data-do="mind" aria-label="收起">${icon('close')}</button></div>${parts.join('')}`;
  }

  function renderStage() {
    const { stage } = app;
    const { round } = match;
    const over = round.phase === 'over';
    if (!stage) { renderFlat(over); return; }
    const a = arrangeMatch(round, { portrait: portrait(), reveal: over || prefs.open });
    layout();
    stage.setTable(a.table);
    if (stage.compass?.size !== a.compass) { stage.clearProps(); stage.addCompass(a.compass); stage.compass.size = a.compass; }
    stage.drawCompass({ winds: round.seats.map((_, s) => windOf(s)), active: over ? null : acting(), dealer: round.dealer, remaining: round.remaining, label: '剩余' });
    const key = JSON.stringify(a.bounds);
    const fresh = dealt !== round;
    if (key !== stage.boundsKey || fresh) { stage.boundsKey = key; stage.setView({ bounds: a.bounds, tilt: portrait() ? 66 : 56 }, { instant: fresh }); }

    const same = selected.length === 1 ? kindOf(selected[0]) : null;
    if (fresh) {
      dealt = round;
      stage.setTiles([], { instant: true });
      if (!round.events.some((e) => e.type === 'discard')) {
        play('deal');
        a.tiles.forEach((t, i) => { t.from = { x: 0, y: 2, z: 0, rx: Math.PI / 2 }; t.delay = i * 0.018; t.arc = 1.5; });
      }
    }
    for (const t of a.tiles) {
      if (same !== null && t.kind === same) t.tint = ['#3fd6bf', 0.45];
      if (flyFrom && t.id === flyFrom.tile) t.from = flyFrom.pose;
    }
    flyFrom = null;
    stage.setTiles(a.tiles);
    const { last } = round;
    const pile = last && round.seats[last.seat].discards.at(-1);
    stage.mark(!over && last && !last.rob && pile?.tile === last.tile && !pile.claimed ? a.tiles.find((t) => t.id === last.tile) : null);
    setTension(!over && round.phase !== 'exchange' && round.remaining <= 14);
  }

  /** 设备不支持 3D 时的平面牌桌：各家的副露和弃牌 */
  function renderFlat(over) {
    const { round } = match;
    const show = over || prefs.open;
    $('.flat').innerHTML = `<p>剩余 ${round.remaining} 张</p>${round.seats.map((s, i) => `<div><b>${nameOfSeat(i)}</b><div class="cards">${i !== ME && show ? s.hand.map((t) => tileHtml(kindOf(t))).join('') : ''}<div class="melds">${i === ME ? '' : s.melds.map(meldHtml).join('')}</div></div><div class="cards">${s.discards.filter((d) => !d.claimed).map((d) => tileHtml(kindOf(d.tile), { cls: d.tile === round.last?.tile ? 'last' : '' })).join('')}</div></div>`).reverse().join('')}`;
  }

  /** 告诉舞台哪一块没被界面挡住 */
  function layout() {
    const tall = portrait();
    const head = $('.bar').getBoundingClientRect();
    const seats = $('.seats').getBoundingClientRect();
    const me = $('#me').getBoundingClientRect();
    const mind = $('#mind');
    const right = mind.hidden || innerWidth < 1100 ? innerWidth : mind.getBoundingClientRect().left;
    app.stage.setSafe({ left: tall ? 6 : 12, right: right - (tall ? 6 : 12), top: (tall ? seats.bottom : head.bottom) + 10, bottom: me.top - (tall ? 6 : 22) });
  }

  // ---------- 操作 ----------

  function onTile(b) {
    if (!waiting) return;
    const { round } = match;
    const tile = Number(b.dataset.tile);
    if (round.phase === 'exchange') {
      if (selected.includes(tile)) selected = selected.filter((t) => t !== tile);
      else {
        // 换了花色就从头选
        if (selected.length && suitOf(kindOf(selected[0])) !== suitOf(kindOf(tile))) selected = [];
        if (selected.length < 3) selected = [...selected, tile];
      }
      play('pick');
      renderMe();
      return;
    }
    if (round.phase !== 'act') return;
    if (!round.legalActions(ME).some((a) => a.type === 'discard' && a.tile === tile)) {
      play('deny');
      toast(`先把${LACK[round.seats[ME].lack]}子打完`);
      return;
    }
    if (selected[0] !== tile) { selected = [tile]; play('pick'); render(); return; }
    const r = b.getBoundingClientRect();
    if (app.stage) flyFrom = { tile, pose: { ...app.stage.fromScreen(r.left + r.width / 2, r.top + r.height / 2, 1.2), rx: -0.7, s: 1.15 } };
    human({ type: 'discard', tile });
  }

  function setAuto(on) {
    auto = on;
    selected = [];
    if (on && waiting) waiting.resolve(decide(view(ME), STYLES.balanced)); // 正等你操作时打开托管：立刻替你决定
    else render();
  }

  const DO = {
    home: () => app.go('lobby'),
    settings: () => app.open('settings'),
    book: () => app.open('book'),
    music: () => app.toggleMusic(),
    mind: () => { $('#mind').hidden = !$('#mind').hidden; el.classList.toggle('minding', !$('#mind').hidden); render(); },
    hint: () => { prefs.hint = !prefs.hint; savePrefs(); render(); },
    open: () => { prefs.open = !prefs.open; savePrefs(); render(); },
    auto: () => setAuto(!auto),
    swap: () => human({ type: 'exchange', tiles: selected }),
    result: () => showResult(),
  };

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.tile) { onTile(b); return; }
    play('tap');
    if (b.dataset.do) DO[b.dataset.do]();
    else if (b.dataset.act && waiting) {
      const action = match.round.legalActions(ME).filter((a) => a.type !== 'discard')[Number(b.dataset.act)];
      if (action) human(action);
    }
  });

  return {
    el,
    async open({ mode, resume = false }) {
      moods = [];
      dealt = null;
      app.applyAudio();
      const id = ++runId;
      if (prefs.brain === 'llm') { llm = await llmStatus(); if (id !== runId) return; }
      const saved = resume ? saves[mode] : null;
      if (saved) {
        try {
          match = Match.restore(JSON.parse(JSON.stringify(saved.match)));
          log = saved.log ?? [];
          if (saved.styles) prefs.styles = saved.styles;
          auto = false;
          run();
          return;
        } catch (e) { console.warn('存档读不出来，重新开局', e); }
      }
      newMatch(RULES[mode] ? mode : 'classic');
    },
    resize: () => render(),
    refresh: () => render(),
    close() {
      runId++;
      waiting = null;
      result?.close();
      setTension(false);
      app.stage?.mark(null);
      if (match) save();
    },
  };
}
