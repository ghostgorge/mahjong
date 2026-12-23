// 本机存储：偏好、战绩、未打完的牌局。无痕模式等存不了的情况下照常能玩。
import { STYLES } from '../ai/styles.js';
import { upgradeStats } from './progress.js';

const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 存不了就算了 */ } };

const old = read('mahjong.prefs.v1');
export const prefs = {
  circles: 1, styles: ['balanced', 'speed', 'builder', 'guard'], brain: 'local',
  hint: true, open: false, speed: 'mid', music: 0.5, sfx: 0.8, voice: 'calls', scene: 'auto', quality: 'auto',
  // 早期版本只有一个声音开关
  ...(old?.sound === false ? { music: 0, sfx: 0 } : {}), ...old,
};
if (!prefs.styles.every((s) => STYLES[s])) prefs.styles = ['balanced', 'speed', 'builder', 'guard'];
export const savePrefs = () => write('mahjong.prefs.v1', prefs);

export const stats = upgradeStats(read('mahjong.stats.v1'));
export const saveStats = () => write('mahjong.stats.v1', stats);

/** 未打完的局：玩法 -> 存档内容 */
export const saves = read('mahjong.saves.v2') ?? {};
if (!saves.classic) {
  const v1 = read('mahjong.save.v1');
  if (v1?.match) saves.classic = v1;
}
export function setSave(mode, value) {
  if (value) { saves[mode] = { ...value, at: Date.now() }; saves.last = mode; }
  else { delete saves[mode]; if (saves.last === mode) delete saves.last; }
  write('mahjong.saves.v2', saves);
}

export const snapshot = () => JSON.parse(JSON.stringify({ prefs, stats, saves }));
/** 页面热更新时把内存里的内容接过来 */
export function adopt(data) {
  if (!data?.saves) return;
  Object.assign(prefs, data.prefs);
  Object.assign(stats, upgradeStats(data.stats));
  Object.assign(saves, data.saves);
}
