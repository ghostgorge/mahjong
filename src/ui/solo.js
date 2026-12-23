// 三种单人玩法共用一个页面：叠叠消、三张收、连连看。规则在 solo/，这里管显示和操作。
import { Shanghai, isFree } from '../solo/shanghai.js';
import { SLOTS, TRIPLE_COLS, TRIPLE_LEVELS, Triple, isOpen, tripleSpec } from '../solo/triple.js';
import { FLOWS, LINK_LEVELS, Link } from '../solo/link.js';
import { LAYOUTS } from '../solo/layouts.js';
import { boardFrame, boardSpot, boardView } from '../stage/arrange.js';
import { matchKey, nameOf } from '../engine/tiles.js';
import { clock, icon, sheet, starRow, toast } from './kit.js';
import { play } from './audio.js';
import { recordSolo } from './progress.js';
import { saveStats, saves, setSave, stats } from './store.js';
import { MODES } from './lobby.js';

const PICKED = ['#3fd6bf', 0.5];
const HINTED = ['#ffc93c', 0.55];
const CURSOR = ['#ff8f6b', 0.45];
const BLOCKED = ['#4a3c34', 0.46];

export const LEVELS = { shanghai: LAYOUTS.length, triple: TRIPLE_LEVELS, link: LINK_LEVELS.length };
export const levelName = (mode, i) => (mode === 'shanghai' ? LAYOUTS[i].name : mode === 'link' ? FLOWS[LINK_LEVELS[i].flow] : '');

export function createSolo(app) {
  const el = document.createElement('section');
  el.id = 'solo';
  el.className = 'screen';
  el.innerHTML = `
    <header class="bar">
      <button type="button" class="round" data-do="home" aria-label="回大厅">${icon('back')}</button>
      <p class="info"></p>
      <button type="button" class="round" data-do="levels" aria-label="选关" title="选关">${icon('grid')}</button>
      <button type="button" class="round" data-do="book" aria-label="玩法说明" title="玩法说明">${icon('book')}</button>
      <button type="button" class="round" data-do="music" data-toggle-music aria-label="音乐开关" title="音乐"></button>
      <button type="button" class="round" data-do="settings" aria-label="设置" title="设置">${icon('gear')}</button>
    </header>
    <div class="gauge" role="status"></div>
    <div id="pop" aria-hidden="true"></div>
    <div class="tools"></div>`;
  const $ = (q) => el.querySelector(q);

  let game = null;
  let frame = null;
  let view = null;
  let picked = null; // 选中的一张
  let hinted = [];
  let cursor = null; // 键盘光标
  let ghosts = []; // 三张收：已凑齐、正在消失的牌
  let timer = null;
  let over = false;
  let lastMatch = 0;
  let endTimer = 0;

  const RESTORE = { shanghai: Shanghai, triple: Triple, link: Link };
  const save = () => { if (game && !(game.mode === 'shanghai' && game.daily)) setSave(game.mode, over ? null : { game }); };

  // ---------- 三种玩法各自的摆放和操作 ----------

  const KINDS = {
    shanghai: {
      setup() {
        frame = boardFrame(LAYOUTS[game.level].cells);
        view = boardView(frame);
        return 78;
      },
      tiles: () => game.tiles.map((t) => {
        const spot = boardSpot(frame, t);
        const on = picked === t.id;
        return { id: t.id, kind: t.kind, ...spot, y: spot.y + (on ? 0.22 : 0), tint: tintOf(t.id) ?? (isFree(t, game.tiles) ? null : BLOCKED), dur: 0.2 };
      }),
      targets: () => game.tiles.filter((t) => isFree(t, game.tiles)),
      pick(id) {
        const tile = game.tiles.find((t) => t.id === id);
        if (!tile) return;
        if (!game.isFree(id)) { play('deny'); toast('这张被压住或夹住了'); return; }
        if (picked === id) { picked = null; draw(); return; }
        const mate = game.tiles.find((t) => t.id === picked);
        if (mate && matchKey(mate.kind) === matchKey(tile.kind)) {
          const spots = [mate, tile].map((t) => boardSpot(frame, t));
          game.match(picked, id);
          picked = null;
          hinted = [];
          matched(spots);
          if (!game.won && !game.moves().length) stuck();
        } else { picked = id; play('pick'); draw(); }
      },
      gauge: () => `<span>剩 <b>${game.tiles.length}</b> 张</span><span>可消 <b>${game.moves().length}</b> 对</span><span><b data-clock>${clock(game.seconds)}</b></span>${starRow(game.stars)}`,
      tools: () => [['undo', '撤回', game.gone.length > 0], ['bulb', '提示', true], ['shuffle', '洗牌', true]],
      undo: () => game.undo(),
      bulb() { const h = game.hint(); if (h) hinted = h; else stuck(); return !!h; },
      shuffle() { game.shuffle(); frame = boardFrame(game.tiles.length ? LAYOUTS[game.level].cells : [[0, 0, 0]]); return true; },
    },
    triple: {
      setup() {
        const { rows, layers } = tripleSpec(game.level);
        frame = boardFrame([[0, 0, 0], [TRIPLE_COLS - 1, rows - 1, layers - 1]]);
        view = boardView(frame, { front: 3.5, margin: 0.5 });
        const z = frame.d / 2 + 2.6;
        app.stage.addTray(SLOTS, 0, z);
        return 70;
      },
      tiles() {
        const z = frame.d / 2 + 2.6;
        const inSlot = (t, i, extra) => ({ id: t.id, kind: t.kind, x: (i - (SLOTS - 1) / 2) * 1.08, y: 0.64, z, rx: -Math.PI / 2, dur: 0.22, arc: 1.2, ...extra });
        return [
          ...game.tiles.map((t) => ({ id: t.id, kind: t.kind, ...boardSpot(frame, t), tint: tintOf(t.id) ?? (isOpen(t, game.tiles) ? null : BLOCKED), dur: 0.2 })),
          ...game.aside.map((t, i) => ({ id: t.id, kind: t.kind, x: (i - (game.aside.length - 1) / 2) * 1.08, y: 0.36, z: frame.d / 2 + 0.95, rx: -Math.PI / 2, tint: tintOf(t.id), dur: 0.24, arc: 0.8 })),
          ...(ghosts.length ? ghosts : game.slot).map((t, i) => inSlot(t, i)),
        ];
      },
      targets: () => [...game.tiles.filter((t) => isOpen(t, game.tiles)), ...game.aside],
      pick(id) {
        if (ghosts.length) { ghosts = []; draw(); }
        const before = game.slot.slice();
        const got = game.pick(id);
        if (!got) { if (game.tiles.some((t) => t.id === id)) { play('deny'); toast('上面还压着牌'); } return; }
        play('pick');
        if (got.cleared) {
          // 先让第三张落进槽里，再一起消掉
          const at = before.findLastIndex((t) => t.kind === got.tile.kind);
          before.splice(at + 1, 0, got.tile);
          ghosts = before;
          draw();
          const level = game;
          setTimeout(() => {
            if (game !== level) return;
            ghosts = [];
            matched([{ x: (at - (SLOTS - 1) / 2) * 1.08, y: 0.6, z: frame.d / 2 + 2.6 }]);
          }, 240);
          return;
        }
        draw();
        if (game.lost) finish(false);
      },
      gauge: () => `<span>剩 <b>${game.tiles.length + game.aside.length + game.slot.length}</b> 张</span><span>牌槽 <b class="${game.slot.length >= SLOTS - 2 ? 'warn' : ''}">${game.slot.length}/${SLOTS}</b></span><span><b data-clock>${clock(game.seconds)}</b></span>`,
      tools: () => [['undo', '撤回', game.tools.undo > 0 && game.picked.length > 0, game.tools.undo], ['out', '移出三张', game.tools.out > 0 && game.slot.length > 0, game.tools.out], ['shuffle', '洗牌', game.tools.shuffle > 0, game.tools.shuffle]],
      undo: () => game.undo(),
      out: () => game.moveOut(),
      shuffle: () => game.shuffle(),
    },
    link: {
      setup() {
        const cells = Array.from({ length: game.cols * game.rows }, (_, i) => [i % game.cols, Math.floor(i / game.cols), 0]);
        frame = boardFrame(cells);
        view = boardView(frame, { margin: 1.1 });
        // 四周留出一圈走线的位置
        view.bounds.x = [view.bounds.x[0] - 0.5, view.bounds.x[1] + 0.5];
        return 76;
      },
      tiles: () => game.cells.flatMap((c, i) => {
        if (!c) return [];
        const spot = boardSpot(frame, { x: i % game.cols, y: Math.floor(i / game.cols) });
        return [{ id: c.id, kind: c.kind, ...spot, y: spot.y + (picked === c.id ? 0.2 : 0), tint: tintOf(c.id), dur: 0.26 }];
      }),
      targets: () => game.cells.filter(Boolean),
      pick(id) {
        const here = game.find(id);
        if (!here) return;
        if (picked === id) { picked = null; draw(); return; }
        const there = picked === null ? null : game.find(picked);
        if (!there || game.at(there.x, there.y).kind !== game.at(here.x, here.y).kind) { picked = id; play('pick'); draw(); return; }
        const now = performance.now();
        const line = game.match(picked, id, now - lastMatch < 4000);
        if (!line) { play('deny'); picked = id; draw(); return; }
        lastMatch = now;
        picked = null;
        hinted = [];
        // 绕到外圈的线不要画出桌面太远
        const at = (p) => boardSpot(frame, { x: Math.max(-0.75, Math.min(game.cols - 0.25, p.x)), y: Math.max(-0.75, Math.min(game.rows - 0.25, p.y)) });
        app.stage.flashLine(line.map((p) => ({ ...at(p), y: 0.95 })));
        stats.combo = Math.max(stats.combo, game.combo);
        if (game.combo > 1) pop(`${game.combo} 连击`);
        matched([at(there), at(here)]);
        if (game.reshuffled) toast('没有能连的了，已重排');
      },
      gauge: () => `<span>剩 <b>${game.left}</b> 张</span><span>得分 <b>${game.score}</b></span><span class="time"><i style="--p:${(100 * game.time) / game.limit}%" class="${game.time < 20 ? 'warn' : ''}"></i><b data-clock>${clock(Math.ceil(game.time))}</b></span>`,
      tools: () => [['bulb', '提示', game.tools.hint > 0, game.tools.hint], ['shuffle', '重排', game.tools.shuffle > 0, game.tools.shuffle]],
      bulb() { hinted = game.hint() ?? []; return hinted.length > 0; },
      shuffle: () => game.shuffle(),
    },
  };
  const kind = () => KINDS[game.mode];
  const tintOf = (id) => (picked === id ? PICKED : hinted.includes(id) ? HINTED : cursor === id ? CURSOR : null);

  // ---------- 流程 ----------

  function begin(next) {
    game = next;
    app.mode = game.mode;
    over = false;
    picked = null;
    hinted = [];
    cursor = null;
    ghosts = [];
    lastMatch = 0;
    clearTimeout(endTimer);
    save();
    const tag = game.daily ? `今天的牌山 · ${game.name}` : `第 ${game.level + 1} 关${levelName(game.mode, game.level) ? ` · ${levelName(game.mode, game.level)}` : ''}`;
    $('.info').innerHTML = `<b>${MODES[game.mode].name}</b><span>${tag}</span>`;
    app.canvas.setAttribute('aria-label', `${MODES[game.mode].name}牌面。方向键移动，回车选择。`);
    const { stage } = app;
    if (!stage) { toast('这台设备打不开 3D 画面，请换个浏览器或开启硬件加速'); return; }
    stage.clearProps();
    stage.setTiles([], { instant: true });
    const tilt = kind().setup();
    stage.setTable(view.table);
    hud();
    layout();
    stage.setView({ bounds: view.bounds, tilt, fov: 26 }, { instant: true });
    play('deal');
    const tiles = kind().tiles();
    stage.setTiles(tiles.map((t, i) => ({ ...t, from: { ...t, y: t.y + 5, z: t.z - 2 }, delay: (t.y * 0.12) + (i % 12) * 0.022, dur: 0.4 })));
    clearInterval(timer);
    let before = performance.now();
    timer = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(1, (now - before) / 1000);
      before = now;
      if (over || document.hidden || document.querySelector('dialog[open]')) return;
      if (game.mode === 'link') {
        game.time = Math.max(0, game.time - dt);
        gauge();
        if (game.lost) finish(false);
      } else {
        game.seconds += dt;
        const c = $('[data-clock]');
        if (c) c.textContent = clock(game.seconds);
      }
    }, 250);
  }

  function draw({ leave = false } = {}) {
    app.stage?.setTiles(kind().tiles(), { leave });
    hud();
  }

  const gauge = () => { $('.gauge').innerHTML = kind().gauge(); };
  function hud() {
    gauge();
    $('.tools').innerHTML = kind().tools().map(([id, label, on, left]) => `<button type="button" class="tool" data-tool="${id}" ${on ? '' : 'disabled'}>${icon(id)}<span>${label}</span>${left === undefined ? '' : `<i>${left}</i>`}</button>`).join('');
  }

  /** 消掉之后：声音、碎片、存档、看是否过关 */
  function matched(spots) {
    play('match', game.combo ?? Math.min(10, Math.floor((game.gone?.length ?? 0) % 8)));
    for (const s of spots) app.stage?.sparkle(s, { count: 12 });
    draw({ leave: true });
    save();
    if (game.won) finish(true);
  }

  function stuck() {
    sheet({
      title: '没有能消的了',
      body: '<p>剩下的牌里没有露在外面的对子。可以撤回几步换一种拆法，也可以洗牌。洗牌后一定有解。</p><div class="row"><button type="button" data-do="undo">撤回一步</button><button type="button" class="main" data-do="shuffle">洗牌</button></div>',
      on: { undo: (_, d) => { d.close(); useTool('undo'); }, shuffle: (_, d) => { d.close(); useTool('shuffle'); } },
    });
  }

  function useTool(id) {
    if (over) return;
    if (!kind()[id]()) { play('deny'); return; }
    if (id !== 'bulb') { picked = null; hinted = []; }
    play(id === 'shuffle' ? 'deal' : 'tap');
    draw();
    save();
  }

  function pop(text) {
    const s = document.createElement('span');
    s.textContent = text;
    $('#pop').append(s);
    setTimeout(() => s.remove(), 900);
  }

  function finish(won) {
    if (over) return;
    over = true;
    const { mode, level, daily } = game;
    let better = false;
    if (won) {
      better = recordSolo(stats, { mode, level, stars: game.stars, seconds: Math.round(game.seconds ?? 0), score: game.score, daily });
      saveStats();
      for (let i = 0; i < 5; i++) setTimeout(() => app.stage?.sparkle({ x: (i - 2) * 1.8, y: 1, z: 0 }, { colors: ['#ffd45e', '#ff8fab', '#7ff5e2', '#fff'], count: 34, speed: 6, up: 11, size: 0.3, life: 1.5 }), i * 120);
    }
    save();
    play(won ? 'win' : 'lose');
    endTimer = setTimeout(() => showEnd(won, better), won ? 1100 : 700);
  }

  function showEnd(won, better) {
    const { mode, level, daily } = game;
    const more = won && !daily && level + 1 < LEVELS[mode];
    const facts = mode === 'link' ? `得分 ${game.score}，剩余 ${clock(Math.ceil(game.time))}` : `用时 ${clock(game.seconds)}`;
    const why = won ? facts : mode === 'link' ? '时间到了。先消外圈，下落关从上面消。' : '牌槽满了。先补齐槽里已有的，再开新的。';
    sheet({
      title: won ? (daily ? '今天的牌山拆完了' : '过关') : '差一点',
      cls: 'end',
      body: `${won ? starRow(game.stars) : ''}<p>${why}${daily && won ? `，已连续 ${stats.daily.streak} 天` : ''}</p>${better && !daily ? '<p class="new">新的最好成绩</p>' : ''}
        <div class="row"><button type="button" data-do="home">回大厅</button><button type="button" ${more ? '' : 'class="main"'} data-do="again">再来一次</button>${more ? '<button type="button" class="main" data-do="next">下一关</button>' : ''}</div>`,
      on: {
        home: () => app.go('lobby'),
        again: (_, d) => { d.close(); begin(fresh(mode, level, daily)); },
        next: (_, d) => { d.close(); begin(fresh(mode, level + 1)); },
      },
    });
  }

  const wide = () => innerWidth > innerHeight;
  const fresh = (mode, level, daily = null) => new RESTORE[mode]({ level, daily, wide: wide() });

  function layout() {
    const top = $('.gauge').getBoundingClientRect().bottom + 8;
    const tools = $('.tools').getBoundingClientRect();
    // 横屏时工具在右侧，竖屏在下方
    const side = tools.height > tools.width;
    app.stage.setSafe({ left: 8, right: side ? tools.left - 8 : innerWidth - 8, top, bottom: side ? innerHeight - 16 : tools.top - 10 });
  }

  /** 方向键：移到该方向上最近的可选牌 */
  function move(dx, dy) {
    const { stage } = app;
    const all = new Map(kind().tiles().map((t) => [t.id, stage.toScreen(t)]));
    const list = kind().targets().map((t) => ({ id: t.id, ...all.get(t.id) }));
    const here = all.get(cursor);
    if (!here) { cursor = list[0]?.id ?? null; draw(); return; }
    let best = null;
    for (const t of list) {
      const x = t.x - here.x;
      const y = t.y - here.y;
      const along = x * dx + y * dy;
      if (t.id === cursor || along < 6) continue;
      const cost = along + Math.abs(x * dy - y * dx) * 2.2;
      if (!best || cost < best.cost) best = { id: t.id, cost };
    }
    if (best) { cursor = best.id; draw(); }
  }

  function onKey(e) {
    if (document.querySelector('dialog[open]') || over || !app.stage || e.target.closest?.('button')) return;
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (dir) { e.preventDefault(); move(...dir); } else if ((e.key === 'Enter' || e.key === ' ') && cursor !== null) {
      e.preventDefault();
      const t = kind().tiles().find((x) => x.id === cursor);
      if (t) toast(nameOf(t.kind));
      kind().pick(cursor);
    }
  }

  const DO = {
    home: () => app.go('lobby'),
    settings: () => app.open('settings'),
    book: () => app.open('book'),
    music: () => app.toggleMusic(),
    levels: () => app.start(game.mode),
  };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.tool) useTool(b.dataset.tool);
    else { play('tap'); DO[b.dataset.do]?.(); }
  });

  return {
    el,
    open({ mode, level = 0, daily = null, resume = false }) {
      app.applyAudio();
      app.stage?.mark(null);
      if (app.stage) app.stage.onPick = (id) => { if (!over && !document.querySelector('dialog[open]')) { cursor = null; kind().pick(id); } };
      app.canvas.tabIndex = 0;
      app.canvas.setAttribute('role', 'application');
      document.addEventListener('keydown', onKey);
      let next = null;
      if (resume && saves[mode]?.game) try { next = RESTORE[mode].restore(JSON.parse(JSON.stringify(saves[mode].game))); } catch { next = null; }
      begin(next ?? fresh(mode, level, daily));
    },
    resize() { if (app.stage) layout(); },
    refresh() { if (game) hud(); },
    close() {
      clearInterval(timer);
      clearTimeout(endTimer);
      document.removeEventListener('keydown', onKey);
      app.canvas.tabIndex = -1;
      app.canvas.removeAttribute('role');
      app.canvas.removeAttribute('aria-label');
      save();
      game = null;
    },
  };
}
