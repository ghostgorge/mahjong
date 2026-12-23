// 各种弹窗：开局、选关、设置、战绩、玩法文档。
import { RULES } from '../engine/rules.js';
import { STYLES } from '../ai/styles.js';
import { llmStatus } from '../ai/llm.js';
import { LAYOUTS } from '../solo/layouts.js';
import { esc, renderMarkdown } from './markdown.js';
import { avatar, CAST } from './avatars.js';
import { icon, sheet, starRow, clock } from './kit.js';
import { MODES } from './lobby.js';
import { LEVELS, levelName } from './solo.js';
import { THEMES } from './themes.js';
import { achievements, unlocked } from './progress.js';
import { prefs, savePrefs, saves, stats } from './store.js';

const option = (value, text, now) => `<option value="${value}" ${String(value) === String(now) ? 'selected' : ''}>${text}</option>`;

// ---------- 开局 ----------

const HOW = {
  classic: ['凑成四组面子加一对将就胡，能吃、碰、杠', '番越大分越高，六番封顶', '点炮的人独付三份，庄家输赢翻倍'],
  sichuan: ['先选三张同花色的牌互换，再定一门不要的花色', '缺门没打完不能胡，也不能吃牌', '一家胡了接着打，牌墙摸完没听牌要赔钱'],
  hongzhong: ['四张红中是百搭，可以顶任何牌', '只能自摸，不能吃，碰杠都行', '胡牌后翻四张抓鸟，一、五、九和红中算中'],
  duel: ['只用万子和字牌，共 64 张', '可以吃碰杠，自摸点炮都算', '牌少出手快，几分钟一局'],
};

export function openSetup(app, mode) {
  const rule = RULES[mode];
  const seats = rule.players === 2 ? [1] : [1, 2, 3];
  const where = rule.players === 2 ? ['', '对手'] : ['', '下家', '对家', '上家'];
  const lengths = rule.match === 'count' ? [[1, '4 局'], [2, '8 局'], [4, '16 局']] : [[1, '一圈'], [2, '两圈'], [4, '四圈']];
  let status = { available: false };
  const foe = (s) => `<label class="foe"><span data-face="${s}">${avatar(prefs.styles[s])}</span><span>${where[s]}</span><select data-style="${s}">${Object.values(STYLES).map((x) => option(x.id, `${CAST[x.id].name} · ${x.name}`, prefs.styles[s])).join('')}</select><small data-idea="${s}">${STYLES[prefs.styles[s]].idea}</small></label>`;
  const el = sheet({
    title: rule.name,
    cls: 'setup',
    body: `<ul class="how">${HOW[mode].map((t) => `<li>${t}</li>`).join('')}</ul>
      <div class="foes">${seats.map(foe).join('')}</div>
      <div class="fields">
        <label>打多久<select data-length>${lengths.map(([v, t]) => option(v, t, prefs.circles)).join('')}</select></label>
        <label>对手由谁控制<select data-brain>${option('local', '本地 AI', prefs.brain)}${option('llm', '大模型', prefs.brain)}</select></label>
      </div>
      <p class="note" data-note></p>
      <div class="row"><button type="button" data-do="rules">${icon('book')}完整规则</button>${saves[mode] ? '<button type="button" data-do="resume">继续上次</button>' : ''}<button type="button" class="main" data-do="go">开局</button></div>`,
    on: {
      rules: () => openBook(app, mode),
      resume: () => app.go('table', { mode, resume: true }),
      go: () => app.go('table', { mode }),
    },
  });
  const note = () => {
    el.querySelector('[data-note]').textContent = prefs.brain !== 'llm' ? ''
      : status.available ? `以玩法文档作为提示词，由 ${status.model} 出牌，每手约一两秒；没响应时本地 AI 代打。`
        : status.reachable ? '本地服务还没有配置密钥，设置方法见项目 README。未配置时由本地 AI 控制。'
          : '大模型需要在自己电脑上用 npm start 启动并配置密钥，当前页面连不到，将由本地 AI 控制。';
  };
  el.addEventListener('change', (e) => {
    const { style, length, brain } = e.target.dataset;
    if (style !== undefined) {
      prefs.styles[style] = e.target.value;
      el.querySelector(`[data-face="${style}"]`).innerHTML = avatar(e.target.value, 'happy');
      el.querySelector(`[data-idea="${style}"]`).textContent = STYLES[e.target.value].idea;
    }
    if (length !== undefined) prefs.circles = Number(e.target.value);
    if (brain !== undefined) prefs.brain = e.target.value;
    savePrefs();
    note();
  });
  llmStatus().then((s) => { status = s; note(); });
}

// ---------- 选关 ----------

/** 牌山的俯视小图：越高越亮 */
function thumb(cells) {
  const xs = cells.map((c) => c[0]);
  const ys = cells.map((c) => c[1]);
  const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs) + 1, Math.max(...ys) + 1];
  return `<svg viewBox="${x0 - 0.2} ${y0 * 1.36 - 0.8} ${x1 - x0 + 0.4} ${(y1 - y0) * 1.36 + 1}" class="thumb" aria-hidden="true">${[...cells].sort((a, b) => a[2] - b[2] || a[1] - b[1]).map(([x, y, z]) => `<rect x="${x + 0.03}" y="${y * 1.36 - z * 0.15 + 0.03}" width=".94" height="1.3" rx=".14" fill="hsl(42 ${40 + z * 8}% ${70 + z * 5}%)" stroke="#5a4632" stroke-width=".07"/>`).join('')}</svg>`;
}

export function openLevels(app, mode) {
  const best = stats.stars[mode];
  const next = Math.min(LEVELS[mode] - 1, Object.keys(best).length ? Math.max(...Object.keys(best).map(Number)) + 1 : 0);
  const cell = (i) => {
    const open = unlocked(stats, mode, i);
    const name = levelName(mode, i);
    return `<button type="button" class="level ${i === next ? 'next' : ''}" data-do="play" data-level="${i}" ${open ? '' : 'disabled'} aria-label="第 ${i + 1} 关${open ? '' : '，过了上一关解锁'}">
      ${mode === 'shanghai' ? thumb(LAYOUTS[i].cells) : `<b>${i + 1}</b>`}${name ? `<span>${name}</span>` : ''}${open ? starRow(best[i] ?? 0) : icon('lock')}
      ${mode === 'shanghai' && stats.bestTime[i] ? `<small>${clock(stats.bestTime[i])}</small>` : ''}</button>`;
  };
  sheet({
    title: MODES[mode].name,
    cls: 'levels',
    body: `${saves[mode] ? '<div class="row"><button type="button" class="main" data-do="resume">继续没打完的那局</button></div>' : ''}
      <div class="grid ${mode}">${Array.from({ length: LEVELS[mode] }, (_, i) => cell(i)).join('')}</div>
      <div class="row"><button type="button" data-do="rules">${icon('book')}怎么玩</button></div>`,
    on: {
      play: (b) => app.go('solo', { mode, level: Number(b.dataset.level) }),
      resume: () => app.go('solo', { mode, resume: true }),
      rules: () => openBook(app, mode),
    },
  });
}

// ---------- 设置 ----------

export function openSettings(app) {
  const slide = (key, name) => `<label>${name}<input type="range" min="0" max="1" step="0.05" value="${prefs[key]}" data-pref="${key}"></label>`;
  const pick = (key, name, list) => `<label>${name}<select data-pref="${key}">${list.map(([v, t]) => option(v, t, prefs[key])).join('')}</select></label>`;
  const el = sheet({
    title: '设置',
    cls: 'settings',
    body: `<div class="fields">
        ${slide('music', '音乐')}${slide('sfx', '音效')}
        ${pick('voice', '报牌语音', [['off', '关'], ['calls', '只喊吃碰杠胡'], ['all', '每张都报']])}
        ${pick('speed', '出牌速度', [['slow', '慢'], ['mid', '中'], ['fast', '快']])}
        ${pick('quality', '画质', [['auto', '自动'], ['high', '高'], ['low', '省电']])}
      </div>
      <h3>场景</h3>
      <div class="scenes" role="radiogroup" aria-label="场景">
        <button type="button" role="radio" data-do="scene" data-scene="auto" class="auto">跟随玩法</button>
        ${Object.values(THEMES).map((t) => `<button type="button" role="radio" data-do="scene" data-scene="${t.id}" style="--c:${t.cloth};--b:${t.back};--w:${t.wood}">${t.name}</button>`).join('')}
      </div>`,
    on: {
      scene: (b) => { prefs.scene = b.dataset.scene; savePrefs(); mark(); app.applyScene(); app.refresh(); },
    },
  });
  const mark = () => { for (const b of el.querySelectorAll('[data-scene]')) b.setAttribute('aria-checked', b.dataset.scene === prefs.scene); };
  mark();
  el.addEventListener('input', (e) => {
    const { pref } = e.target.dataset;
    if (!pref) return;
    prefs[pref] = e.target.type === 'range' ? Number(e.target.value) : e.target.value;
    savePrefs();
    if (pref === 'quality') app.stage?.setQuality(prefs.quality);
    app.applyAudio();
  });
}

// ---------- 战绩 ----------

export function openRecords() {
  const rate = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '–');
  const rows = Object.values(RULES).map((r) => {
    const m = stats.modes[r.id];
    return m ? `<tr><th>${r.name}</th><td>${m.rounds}</td><td>${rate(m.hu, m.rounds)}</td><td>${r.ron ? rate(m.dealIn, m.rounds) : '–'}</td><td>${m.best} 番</td><td>${m.first} / ${m.games}</td></tr>` : '';
  }).join('');
  const solo = ['shanghai', 'triple', 'link'].map((m) => `<li><b>${MODES[m].name}</b><span>${Object.keys(stats.stars[m]).length} / ${LEVELS[m]} 关</span><span>${Object.values(stats.stars[m]).reduce((a, b) => a + b, 0)} 颗星</span></li>`).join('');
  const list = achievements(stats);
  sheet({
    title: '战绩',
    cls: 'records',
    body: `${rows ? `<div class="scroll"><table><thead><tr><th>玩法</th><th>局数</th><th>胡牌</th><th>放炮</th><th>最大</th><th>第一 / 场</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p>还没有打过牌。打完一局，战绩会记在这里。</p>'}
      <ul class="solo-list">${solo}<li><b>每日一局</b><span>共 ${stats.daily.count} 天</span><span>最长连续 ${stats.daily.best} 天</span></li></ul>
      <h3>成就 ${list.filter((a) => a.done).length} / ${list.length}</h3>
      <ul class="badges">${list.map((a) => `<li class="${a.done ? 'done' : ''}"><i style="--p:${(100 * a.now) / a.goal}%">${icon(a.done ? 'cup' : 'lock')}</i><div><b>${a.name}</b><small>${a.desc}${a.done || a.goal === 1 ? '' : `（${a.now}/${a.goal}）`}</small></div></li>`).join('')}</ul>
      <p class="note">战绩只存在这台设备的浏览器里。</p>`,
  });
}

// ---------- 玩法文档 ----------

const docs = {};
async function load(name) {
  if (!docs[name]) {
    const res = await fetch(`docs/${name}.md`);
    if (!res.ok) throw new Error(res.status);
    docs[name] = await res.text();
  }
  return docs[name];
}

export async function openBook(app, mode) {
  const el = sheet({ title: '玩法与思路', cls: 'book', body: '<nav class="scroll"></nav><article><p>正在打开…</p></article>' });
  const nav = el.querySelector('nav');
  const page = el.querySelector('article');
  try {
    const parts = [renderMarkdown(await load('playbook'), 'a'), renderMarkdown(await load('modes'), 'b')];
    page.innerHTML = parts.map((p) => p.html).join('<hr>');
    const heads = parts.flatMap((p) => p.headings).filter((h) => h.level === 2 && h.text !== '关于商用');
    nav.innerHTML = heads.map((h) => `<button type="button" data-go="${h.id}">${esc(h.text.replace(/^.、/, ''))}</button>`).join('');
    const go = (id) => el.querySelector(`#${id}`)?.scrollIntoView({ block: 'start' });
    nav.addEventListener('click', (e) => { const id = e.target.closest('[data-go]')?.dataset.go; if (id) go(id); });
    // 从某个玩法点进来，直接翻到那一节
    const target = heads.find((h) => h.text === MODES[mode]?.name);
    if (target) go(target.id);
  } catch {
    page.innerHTML = '<p>没能读到文档。它们在项目的 docs 目录里。</p>';
  }
}
