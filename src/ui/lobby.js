// 大厅：3D 名牌展示、按场景分组的玩法、每日一局、继续上次。
import { parseKinds } from '../engine/tiles.js';
import { RULES } from '../engine/rules.js';
import { today } from '../solo/shanghai.js';
import { tileHtml } from './tileface.js';
import { THEMES, MODE_THEME } from './themes.js';
import { icon } from './kit.js';
import { saves, stats } from './store.js';
import { play } from './audio.js';

const t = (text) => parseKinds(text).map((k) => tileHtml(k)).join('');
const flower = (...kinds) => kinds.map((k) => tileHtml(k)).join('');

export const MODES = {
  classic: { name: '大众麻将', time: '15–30 分钟', line: '吃碰杠胡，做大牌', art: t('567z') },
  sichuan: { name: '血战到底', time: '15–25 分钟', line: '换三张，一家胡了接着打', art: t('1p9s5m') },
  hongzhong: { name: '红中癞子', time: '10–15 分钟', line: '红中当百搭，胡了还抓鸟', art: t('555z') },
  duel: { name: '二人麻将', time: '5–8 分钟', line: '一对一，牌少出手快', art: t('1z3z') },
  triple: { name: '三张收', time: '2–5 分钟', line: '收进牌槽，三张就消', art: t('888s') },
  link: { name: '连连看', time: '2–4 分钟', line: '两拐连线，牌会往下落', art: `${t('7z')}<svg class="wire" viewBox="0 0 40 30"><path d="M2 24H20V6H38" fill="none" stroke="#7ff5e2" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>${t('7z')}` },
  shanghai: { name: '叠叠消', time: '3–10 分钟', line: '从上往下拆牌山', art: flower(38, 41, 35) },
  school: { name: '牌理学堂', time: '随时', line: '练听牌、练打牌、认番种', art: t('234p') },
};
const GROUPS = [
  ['坐下来好好打', ['classic', 'sichuan']],
  ['几分钟来一局', ['hongzhong', 'duel', 'triple', 'link']],
  ['一个人静一静', ['shanghai', 'school']],
];

/** 大厅桌上轮流摆出的名牌 */
const FAMOUS = [
  ['九莲宝灯', '11123455678999m'], ['大三元', '555666777z234m99p'], ['十三幺', '119m19p19s1234567z'],
  ['绿一色', '22334466888s666z'], ['大四喜', '111222333444z55p'],
];

export function createLobby(app) {
  const el = document.createElement('section');
  el.id = 'lobby';
  el.className = 'screen';
  let timer = null;
  let shown = 0;

  const card = (id) => {
    const m = MODES[id];
    const { cloth } = THEMES[MODE_THEME[id]];
    return `<button type="button" class="card" data-mode="${id}" style="--c:${cloth}"><span class="art" aria-hidden="true">${m.art}</span><strong>${m.name}</strong><span class="line">${m.line}</span><small>${saves[id] ? '有未完的局' : m.time}</small></button>`;
  };

  function render() {
    const last = saves.last && MODES[saves.last] ? saves.last : null;
    const done = stats.daily.last === today();
    el.innerHTML = `
      <div class="hero">
        <h1>雀思麻将</h1>
        <p class="famous" aria-live="off"></p>
        <div class="hero-go">
          ${last ? `<button type="button" class="big main" data-go="resume"><b>继续${MODES[last].name}</b><small>${RULES[last] ? `第 ${saves[last].match.index} 局` : `第 ${saves[last].game.level + 1} 关`}</small></button>` : '<button type="button" class="big main" data-mode="classic"><b>来一局</b><small>大众麻将</small></button>'}
          <button type="button" class="big" data-go="daily"><b>每日一局</b><small>${done ? '今天已完成' : '今天的叠叠消'}${stats.daily.streak > 1 ? ` · 连续 ${stats.daily.streak} 天` : ''}</small></button>
        </div>
        <nav class="hero-nav">
          <button type="button" data-go="records">${icon('cup')}战绩</button>
          <button type="button" data-go="book">${icon('book')}玩法</button>
          <button type="button" data-go="settings">${icon('gear')}设置</button>
        </nav>
      </div>
      <div class="modes">${GROUPS.map(([title, ids]) => `<section><h2>${title}</h2><div class="cards">${ids.map(card).join('')}</div></section>`).join('')}</div>`;
    caption();
  }

  const caption = () => { const p = el.querySelector('.famous'); if (p) p.textContent = FAMOUS[shown % FAMOUS.length][0]; };

  /** 把一手名牌摆成弧形；窄屏分两层 */
  function showHand(fresh) {
    const { stage } = app;
    if (!stage) return;
    const tall = innerWidth < 900;
    const kinds = parseKinds(FAMOUS[shown % FAMOUS.length][1]);
    const list = [];
    const row = (from, count, z, lift, R) => {
      for (let i = 0; i < count; i++) {
        const a = ((i - (count - 1) / 2) * 1.05) / R;
        list.push({
          id: `h${shown}-${from + i}`, kind: kinds[from + i], x: R * Math.sin(a), z: z + R * (1 - Math.cos(a)), y: 0.68 + lift, ry: -a, rx: -0.1,
          from: { x: R * Math.sin(a), y: 5 + lift, z: z - 1, rx: -2.2, ry: -a }, delay: 0.04 * (from + i), dur: 0.55, arc: 0,
        });
      }
    };
    const backs = (count, z, layers) => {
      for (let l = 0; l < layers; l++) for (let i = 0; i < count; i++) list.push({ id: `w${l}-${i}`, kind: null, x: (i - (count - 1) / 2) * 1.02, y: 0.36 + l * 0.72, z, rx: Math.PI / 2 });
    };
    if (tall) { backs(8, -1.3, 2); row(0, 7, -1.3, 1.44, 20); row(7, 7, 0.4, 0, 14); } else { backs(17, -2.2, 2); row(0, 14, -0.6, 0, 13); }
    stage.setTable(tall ? { w: 10.5, d: 6, cz: -0.4 } : { w: 18.4, d: 8, cz: -0.6 });
    stage.setView({ bounds: { x: tall ? [-4.6, 4.6] : [-9, 9], y: [0, tall ? 3 : 1.8], z: tall ? [-2.4, 2] : [-3.6, 2.6] }, tilt: 24, fov: 26, orbit: 0.11 }, { instant: fresh });
    stage.setTiles(list, { leave: !fresh });
  }

  function layout() {
    const hero = el.querySelector('.hero').getBoundingClientRect();
    const head = el.querySelector('h1').getBoundingClientRect();
    const go = el.querySelector('.famous').getBoundingClientRect();
    app.stage?.setSafe({ left: Math.max(8, hero.left - 8), right: hero.right + 8, top: head.bottom + 4, bottom: go.top - 2 });
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    play('tap');
    if (b.dataset.mode) app.start(b.dataset.mode);
    else if (b.dataset.go === 'resume') app.go(RULES[saves.last] ? 'table' : 'solo', { mode: saves.last, resume: true });
    else if (b.dataset.go === 'daily') app.go('solo', { mode: 'shanghai', daily: today() });
    else app.open(b.dataset.go);
  });
  // 竖屏滚动时，桌子跟着一起走
  el.addEventListener('scroll', () => { app.canvas.style.transform = `translateY(${-el.scrollTop}px)`; }, { passive: true });

  return {
    el,
    theme: 'lobby',
    open() {
      render();
      el.scrollTop = 0;
      app.stage?.clearProps();
      app.stage?.mark(null);
      app.stage?.setTiles([], { instant: true });
      layout();
      showHand(true);
      timer = setInterval(() => { if (document.hidden || document.querySelector('dialog[open]')) return; shown++; caption(); showHand(false); }, 9000);
    },
    resize() { layout(); showHand(true); },
    refresh: render,
    close() { clearInterval(timer); app.canvas.style.transform = ''; },
  };
}
