import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { makeRng } from '../src/engine/tiles.js';
import { Round } from '../src/engine/round.js';
import { RULES } from '../src/engine/rules.js';
import { decide } from '../src/ai/local.js';
import { STYLES } from '../src/ai/styles.js';
import { arrangeMatch } from '../src/stage/arrange.js';
import { TRACKS, parseBass, parseMelody } from '../src/ui/scores.js';
import { MODE_THEME, THEMES } from '../src/ui/themes.js';
import { CAST } from '../src/ui/avatars.js';
import { achievements, emptyStats, recordMatch, recordQuiz, recordRound, recordSolo, unlocked, upgradeStats } from '../src/ui/progress.js';

const root = new URL('../', import.meta.url);

test('乐谱：每段都是整小节，低音和小节数对得上，音高在乐器音域内', () => {
  for (const [id, t] of Object.entries(TRACKS)) {
    for (const p of t.parts) {
      for (const bar of p.melody.split('|')) assert.equal(parseMelody(bar).beats, 4, `${id}：${bar}`);
      const { notes, beats } = parseMelody(p.melody);
      assert.equal(parseBass(p.bass).length, beats / 4, id);
      assert.ok(notes.every((n) => t.key + n.semitone >= 50 && t.key + n.semitone <= 90 && n.len > 0), id);
    }
  }
  assert.throws(() => parseMelody('3 9 5'));
  for (const t of Object.values(THEMES)) assert.ok(TRACKS[t.music], t.id);
  for (const t of Object.values(MODE_THEME)) assert.ok(THEMES[t]);
  for (const s of Object.keys(STYLES)) assert.ok(CAST[s]);
});

for (const rules of Object.keys(RULES)) for (const portrait of [true, false]) test(`摆牌：${RULES[rules].name}${portrait ? '竖屏' : '横屏'}，不重叠、不出界、不漏别家的牌`, () => {
  const rng = makeRng(77);
  for (let g = 0; g < 4; g++) {
    const r = new Round({ rules, dealer: 0, rng });
    for (let step = 0; r.phase !== 'over'; step++) {
      const seat = r.pendingSeats()[0];
      r.act(seat, decide(r.viewFor(seat), STYLES.speed).action);
      if (step % 9) continue;
      const { tiles, bounds, table } = arrangeMatch(r, { portrait, reveal: false });
      assert.equal(new Set(tiles.map((t) => t.id)).size, tiles.length, '同一张牌只摆一次');
      const hidden = new Set(r.seats.slice(1).flatMap((s) => (s.won ? s.hand.filter((t) => t !== s.won.tile) : s.hand)));
      for (const t of tiles) {
        if (hidden.has(t.id)) assert.equal(t.kind, null, '别家手牌不能露出牌面');
        assert.ok(t.x > bounds.x[0] - 0.6 && t.x < bounds.x[1] + 0.6 && t.z > bounds.z[0] - 1 && t.z < bounds.z[1] + 0.6, `出界 ${JSON.stringify(t)}`);
        assert.ok(Math.abs(t.x) < table.w / 2 + 0.2);
      }
      const flat = tiles.filter((t) => t.kind !== null && t.y < 0.5);
      for (const a of flat) for (const b of flat) {
        if (a.id >= b.id) continue;
        const near = 0.9 * (((a.s ?? 1) + (b.s ?? 1)) / 2);
        assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > near, `重叠 ${JSON.stringify([a, b])}`);
      }
    }
  }
});

test('战绩：对局、单人、每日连续、旧存档补齐', () => {
  const s = emptyStats();
  recordRound(s, 'sichuan', [{ winner: 0, loser: null, fan: 3, fans: [{ name: '清一色', fan: 2 }, { name: '根×2', fan: 2 }] }, { winner: 2, loser: 0, fan: 1, fans: [] }], 0);
  assert.deepEqual([s.modes.sichuan.hu, s.modes.sichuan.dealIn, s.modes.sichuan.best, s.bloodFirst, s.fans.清一色, s.fans.根], [1, 1, 3, 1, 1, 1]);
  recordMatch(s, 'sichuan', [1200, 900, 1000, 900], 0);
  recordMatch(s, 'sichuan', [1000, 1000, 1000, 1000], 0);
  assert.deepEqual([s.modes.sichuan.games, s.modes.sichuan.first], [2, 1], '并列不算第一');
  assert.equal(recordSolo(s, { mode: 'shanghai', level: 2, stars: 2, seconds: 90 }), true);
  assert.equal(recordSolo(s, { mode: 'shanghai', level: 2, stars: 1, seconds: 70 }), false);
  assert.deepEqual([s.stars.shanghai[2], s.bestTime[2]], [2, 70]);
  for (const d of ['2026-12-30', '2026-12-31', '2026-12-31', '2027-01-01', '2027-01-05']) recordSolo(s, { mode: 'shanghai', level: 4, stars: 3, daily: d });
  assert.deepEqual([s.daily.streak, s.daily.best, s.daily.count], [1, 3, 4]);
  assert.equal(s.stars.shanghai[4], undefined, '每日一局不占关卡成绩');
  recordQuiz(s, 'waits', 10, 10);
  assert.ok(unlocked(s, 'triple', 2) && !unlocked(s, 'triple', 3) && unlocked(s, 'shanghai', 11));
  const done = achievements(s).filter((a) => a.done).map((a) => a.name);
  assert.deepEqual(done, ['开张大吉', '独占鳌头', '满堂红', '对答如流']);
  assert.equal(upgradeStats({ linkScore: 5, stars: { link: { 0: 3 } } }).stars.link[0], 3);
  assert.deepEqual(upgradeStats(null), emptyStats());
});

test('页面引用的文件都存在，不依赖外部网络', () => {
  const html = readFileSync(new URL('index.html', root), 'utf8');
  const css = readFileSync(new URL('src/ui/styles.css', root), 'utf8');
  for (const [, path] of html.matchAll(/(?:href|src)="([^"]+)"/g)) assert.ok(existsSync(new URL(path, root)), path);
  for (const [, path] of css.matchAll(/url\(([^)]+)\)/g)) assert.ok(existsSync(new URL(`src/ui/${path}`, root)), path);
  const files = ['index.html', ...['ui', 'stage', 'solo', 'engine', 'ai'].flatMap((d) => readdirSync(new URL(`src/${d}/`, root)).filter((f) => /\.(js|css)$/.test(f)).map((f) => `src/${d}/${f}`))];
  for (const f of files) {
    const urls = readFileSync(new URL(f, root), 'utf8').match(/https?:\/\/[^\s'"`)]+/g) ?? [];
    assert.deepEqual(urls.filter((u) => !/w3\.org|localhost/.test(u)), [], f);
  }
});
