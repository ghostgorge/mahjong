// 战绩与成就。都是纯数据计算，界面只负责显示。
import { LAYOUTS } from '../solo/layouts.js';
import { TRIPLE_LEVELS } from '../solo/triple.js';
import { LINK_LEVELS } from '../solo/link.js';
import { GALLERY } from '../solo/quiz.js';

export const emptyStats = () => ({
  modes: {}, // 对局玩法 -> { games, first, rounds, hu, selfDraw, dealIn, best }
  fans: {}, // 自己胡出过的番种 -> 次数
  stars: { shanghai: {}, triple: {}, link: {} }, // 关卡 -> 最高星数
  bestTime: {}, // 叠叠消关卡 -> 最快秒数
  linkScore: 0,
  combo: 0,
  daily: { last: null, streak: 0, best: 0, count: 0 },
  quiz: { waits: 0, discard: 0, answered: 0, right: 0 }, // 单轮最高分，累计答题
  bloodFirst: 0,
  birds: 0,
});

/** 旧存档可能缺字段，补齐 */
export const upgradeStats = (saved) => {
  const base = emptyStats();
  return { ...base, ...saved, stars: { ...base.stars, ...saved?.stars }, daily: { ...base.daily, ...saved?.daily }, quiz: { ...base.quiz, ...saved?.quiz } };
};

const modeOf = (stats, rules) => (stats.modes[rules] ??= { games: 0, first: 0, rounds: 0, hu: 0, selfDraw: 0, dealIn: 0, best: 0 });
/** 「根×2」「箭刻·中」这类带后缀的名字归到同一个番种 */
export const fanKey = (name) => name.replace(/×\d+$/, '');

export function recordRound(stats, rules, wins, me) {
  const m = modeOf(stats, rules);
  m.rounds++;
  for (const w of wins) {
    if (w.loser === me) m.dealIn++;
    if (w.winner !== me) continue;
    m.hu++;
    if (w.loser === null) m.selfDraw++;
    m.best = Math.max(m.best, w.fan);
    stats.birds = Math.max(stats.birds, w.hits ?? 0);
    for (const f of w.fans) stats.fans[fanKey(f.name)] = (stats.fans[fanKey(f.name)] ?? 0) + 1;
  }
  if (rules === 'sichuan' && wins[0]?.winner === me) stats.bloodFirst++;
}

export function recordMatch(stats, rules, scores, me) {
  const m = modeOf(stats, rules);
  m.games++;
  if (scores.every((s, i) => i === me || s < scores[me])) m.first++;
}

/** 记录单人过关，返回是否刷新了星数 */
export function recordSolo(stats, { mode, level, stars, seconds = 0, score = 0, daily = null }) {
  if (mode === 'link') stats.linkScore = Math.max(stats.linkScore, score);
  if (daily) {
    const d = stats.daily;
    if (d.last === daily) return false;
    const gap = d.last ? Math.round((Date.parse(daily) - Date.parse(d.last)) / 864e5) : 0;
    d.streak = gap === 1 ? d.streak + 1 : 1;
    d.best = Math.max(d.best, d.streak);
    d.last = daily;
    d.count++;
    return true;
  }
  const best = stats.stars[mode][level] ?? 0;
  if (mode === 'shanghai') stats.bestTime[level] = Math.min(stats.bestTime[level] ?? Infinity, seconds);
  stats.stars[mode][level] = Math.max(best, stars);
  return stars > best;
}

export function recordQuiz(stats, type, right, total) {
  stats.quiz[type] = Math.max(stats.quiz[type], right);
  stats.quiz.answered += total;
  stats.quiz.right += right;
}

const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const total = (stats, key) => sum(Object.fromEntries(Object.entries(stats.modes).map(([k, m]) => [k, m[key]])));
export const collected = (stats) => GALLERY.filter((g) => stats.fans[g.name]).length;
/** 第几关已解锁：前三关直接开放，之后要过了上一关 */
export const unlocked = (stats, mode, level) => mode === 'shanghai' || level < 3 || !!stats.stars[mode][level - 1];

/** 成就：[名称, 说明, 当前进度, 目标] */
export function achievements(stats) {
  const { stars, fans, daily, quiz } = stats;
  return [
    ['开张大吉', '任意对局胡一次', total(stats, 'hu'), 1],
    ['独占鳌头', '任意一场得第一', total(stats, 'first'), 1],
    ['百战牌手', '打满 100 局', total(stats, 'rounds'), 100],
    ['四方通吃', '四种对局各得一次第一', Object.values(stats.modes).filter((m) => m.first).length, 4],
    ['满堂红', '胡一次清一色', fans.清一色 ?? 0, 1],
    ['大满贯', '大众麻将胡一次封顶 6 番', stats.modes.classic?.best ?? 0, 6],
    ['拔得头筹', '血战到底里第一个胡，累计 5 次', stats.bloodFirst, 5],
    ['百鸟朝凤', '一次抓鸟全中 4 只', stats.birds, 4],
    ['番种收藏家', '胡出图鉴里 15 种番种', collected(stats), 15],
    ['拆山行家', `叠叠消拿满 ${LAYOUTS.length * 3} 颗星`, sum(stars.shanghai), LAYOUTS.length * 3],
    ['收牌高手', `三张收通过全部 ${TRIPLE_LEVELS} 关`, Object.keys(stars.triple).length, TRIPLE_LEVELS],
    ['火眼金睛', '连连看打出 10 连击', stats.combo, 10],
    ['连线大师', `连连看通过全部 ${LINK_LEVELS.length} 关`, Object.keys(stars.link).length, LINK_LEVELS.length],
    ['日日有牌', '每日一局连续 7 天', daily.best, 7],
    ['对答如流', '学堂任意一轮全对', Math.max(quiz.waits, quiz.discard), 10],
  ].map(([name, desc, now, goal]) => ({ name, desc, now: Math.min(now, goal), goal, done: now >= goal }));
}
