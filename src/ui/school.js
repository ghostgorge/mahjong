// 牌理学堂：听什么、打哪张、番种图鉴。
import { nameOf, parseKinds } from '../engine/tiles.js';
import { GALLERY, QUIZ_LENGTH, discardQuestion, waitsQuestion } from '../solo/quiz.js';
import { shantenText } from '../ai/local.js';
import { tileHtml } from './tileface.js';
import { icon } from './kit.js';
import { play } from './audio.js';
import { collected, recordQuiz } from './progress.js';
import { saveStats, stats } from './store.js';

const TABS = [['waits', '听什么'], ['discard', '打哪张'], ['gallery', '番种图鉴']];
const ASK = {
  waits: '这手牌已经听了，选出所有能胡的牌',
  discard: '打出哪一张，进张最多',
};
const tilesOf = (list) => list.map((k) => tileHtml(k)).join('');

export function createSchool(app) {
  const el = document.createElement('section');
  el.id = 'school';
  el.className = 'screen';
  let tab = 'waits';
  let quiz = null; // { type, seed, index, right, question, chosen, answered }

  function start(type) {
    quiz = { type, seed: Math.floor(Math.random() * 2 ** 31), index: 0, right: 0 };
    load();
  }

  function load() {
    quiz.question = (quiz.type === 'waits' ? waitsQuestion : discardQuestion)(quiz.index, quiz.seed);
    quiz.chosen = [];
    quiz.answered = false;
    render();
  }

  const correct = () => {
    const { question: q, chosen } = quiz;
    if (q.type === 'waits') return chosen.length === q.waits.length && q.waits.every((k) => chosen.includes(k));
    const [best] = q.answers;
    return q.answers.some((a) => a.kind === chosen[0] && a.shanten === best.shanten && a.count === best.count);
  };

  function answer() {
    quiz.answered = true;
    quiz.ok = correct();
    if (quiz.ok) quiz.right++;
    play(quiz.ok ? 'match' : 'lose', quiz.right);
    render();
  }

  function quizHtml() {
    const { type, question: q, index, right, chosen, answered } = quiz;
    if (index >= QUIZ_LENGTH) {
      return `<div class="paper end"><h3>${right} / ${QUIZ_LENGTH}</h3><p>${right === QUIZ_LENGTH ? '全对。' : right >= 7 ? '不错，再练几轮就熟了。' : '先看看玩法文档里的“牌效率”，再来一轮。'}最好成绩 ${stats.quiz[type]}</p><div class="row"><button type="button" class="main" data-do="again">再来一轮</button></div></div>`;
    }
    let body;
    if (type === 'waits') {
      const options = Array.from({ length: 9 }, (_, i) => q.suit * 9 + i);
      body = `<div class="cards big">${tilesOf(q.hand)}</div>
        <div class="options">${options.map((k) => {
          const cls = answered ? (q.waits.includes(k) ? 'yes' : chosen.includes(k) ? 'no' : 'fade') : chosen.includes(k) ? 'on' : '';
          return tileHtml(k, { tag: 'button', cls, attrs: `data-kind="${k}" aria-pressed="${chosen.includes(k)}" ${answered ? 'disabled' : ''}` });
        }).join('')}</div>`;
      if (answered) body += `<p class="${quiz.ok ? 'good' : 'bad'}">${quiz.ok ? '答对了，' : ''}听 ${q.waits.map(nameOf).join('、')}</p>`;
    } else {
      body = `<div class="cards big pickable">${q.hand.map((k) => {
        const cls = answered ? (q.answers[0].kind === k ? 'yes' : chosen[0] === k ? 'no' : 'fade') : chosen[0] === k ? 'on' : '';
        return tileHtml(k, { tag: 'button', cls, attrs: `data-kind="${k}" ${answered ? 'disabled' : ''}` });
      }).join('')}</div>`;
      if (answered) {
        body += `<p class="${quiz.ok ? 'good' : 'bad'}">${quiz.ok ? '答对了' : `打${nameOf(q.answers[0].kind)}更好`}</p>
          <div class="scroll"><table class="rates"><thead><tr><th>打</th><th>状态</th><th>张数</th><th>进张</th></tr></thead><tbody>${q.answers.slice(0, 5).map((a) => `<tr class="${a.kind === chosen[0] ? 'mine' : ''}"><td>${tileHtml(a.kind)}</td><td>${shantenText(a.shanten)}</td><td>${a.count}</td><td><span class="waits">${a.tiles.slice(0, 14).map((x) => tileHtml(x.kind)).join('')}${a.tiles.length > 14 ? '…' : ''}</span></td></tr>`).join('')}</tbody></table></div>`;
      }
    }
    return `<div class="paper"><div class="quiz-head"><h3>${ASK[type]}</h3><span>第 ${index + 1} 题，答对 ${right}</span></div>${body}
      <div class="row">${answered ? `<button type="button" class="main" data-do="next">${index + 1 < QUIZ_LENGTH ? '下一题' : '看成绩'}</button>` : `<button type="button" class="main" data-do="answer" ${chosen.length ? '' : 'disabled'}>选好了</button>`}</div></div>`;
  }

  function galleryHtml() {
    const byFan = [...new Set(GALLERY.map((g) => g.fan))];
    const one = (g) => {
      const times = stats.fans[g.name] ?? 0;
      const hand = parseKinds(g.hand);
      const win = parseKinds(g.win)[0];
      hand.splice(hand.lastIndexOf(win), 1);
      const melds = (g.melds ?? []).map(([, text]) => `<span class="meld">${tilesOf(parseKinds(text))}</span>`).join('');
      return `<article class="fan ${times ? 'got' : ''}"><h4>${g.name}<small>${times ? `胡过 ${times} 次` : ''}</small></h4><p>${g.note}</p><div class="cards">${tilesOf(hand)}${tileHtml(win, { cls: 'last' })}${melds ? `<div class="melds">${melds}</div>` : ''}</div></article>`;
    };
    return `<p class="lead">大众麻将的番种，胡出过的会点亮。已收集 ${collected(stats)} / ${GALLERY.length}。</p>${byFan.map((f) => `<h3>${f} 番</h3><div class="gallery">${GALLERY.filter((g) => g.fan === f).map(one).join('')}</div>`).join('')}`;
  }

  function render() {
    el.innerHTML = `
      <header class="bar">
        <button type="button" class="round" data-do="home" aria-label="回大厅">${icon('back')}</button>
        <p class="info"><b>牌理学堂</b></p>
        <button type="button" class="round" data-do="book" aria-label="玩法说明" title="玩法说明">${icon('book')}</button>
        <button type="button" class="round" data-do="music" data-toggle-music aria-label="音乐开关" title="音乐"></button>
      </header>
      <div class="tabs" role="tablist">${TABS.map(([id, name]) => `<button type="button" role="tab" aria-selected="${tab === id}" data-tab="${id}">${name}</button>`).join('')}</div>
      <div class="study">${tab === 'gallery' ? galleryHtml() : quizHtml()}</div>`;
    app.applyAudio();
  }

  const DO = {
    home: () => app.go('lobby'),
    book: () => app.open('book'),
    music: () => app.toggleMusic(),
    answer,
    again: () => start(quiz.type),
    next() {
      quiz.index++;
      if (quiz.index < QUIZ_LENGTH) { load(); return; }
      recordQuiz(stats, quiz.type, quiz.right, QUIZ_LENGTH);
      saveStats();
      render();
    },
  };

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.kind) {
      const k = Number(b.dataset.kind);
      play('pick');
      if (quiz.type === 'discard') quiz.chosen = [k];
      else quiz.chosen = quiz.chosen.includes(k) ? quiz.chosen.filter((x) => x !== k) : [...quiz.chosen, k];
      render();
      el.querySelector(`[data-kind="${k}"]`)?.focus({ preventScroll: true });
      return;
    }
    play('tap');
    if (b.dataset.tab) { tab = b.dataset.tab; if (tab !== 'gallery') start(tab); else render(); el.scrollTop = 0; } else DO[b.dataset.do]?.();
  });

  return {
    el,
    open() {
      app.stage?.clearProps();
      app.stage?.mark(null);
      app.stage?.setTable(null);
      app.stage?.setTiles([], { instant: true });
      if (tab === 'gallery') render(); else start(tab);
    },
    close() {},
  };
}
