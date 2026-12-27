// 入口：管理页面切换、场景、声音和各种弹窗。
import { RULES } from '../engine/rules.js';
import { installFaces } from './tileface.js';
import { THEMES, MODE_THEME, applyTheme } from './themes.js';
import { playMusic, setAudio, unlockAudio } from './audio.js';
import { adopt, prefs, savePrefs, snapshot } from './store.js';
import { closeSheets, icon, toast } from './kit.js';
import { createLobby } from './lobby.js';
import { createTable } from './table.js';
import { createSolo } from './solo.js';
import { createSchool } from './school.js';
import { openBook, openLevels, openRecords, openSettings, openSetup } from './sheets.js';

const root = document.getElementById('app');
const backdrop = document.getElementById('backdrop');
const screens = {};
let current = null;

const app = {
  canvas: document.getElementById('stage'),
  stage: null,
  mode: 'lobby',

  /** 切换页面 */
  go(name, params = {}) {
    if (name === 'solo' && !app.stage) { toast('这台设备打不开 3D 画面，请开启硬件加速或换个浏览器'); return; }
    closeSheets();
    if (current) { current.close(); current.el.remove(); }
    current = screens[name];
    app.mode = params.mode ?? name;
    app.applyScene();
    root.append(current.el);
    document.body.dataset.screen = name;
    app.canvas.style.pointerEvents = name === 'solo' ? 'auto' : 'none';
    if (app.stage) app.stage.onPick = null;
    current.open(params);
  },

  /** 从大厅选了某个玩法 */
  start(mode) {
    if (RULES[mode]) openSetup(app, mode);
    else if (mode === 'school') app.go('school');
    else openLevels(app, mode);
  },

  open(what) {
    if (what === 'settings') openSettings(app);
    if (what === 'records') openRecords(app);
    if (what === 'book') openBook(app, app.mode);
  },

  applyScene() {
    const id = prefs.scene === 'auto' ? MODE_THEME[app.mode] : prefs.scene;
    const theme = THEMES[id] ?? THEMES.tea;
    applyTheme(theme, backdrop);
    document.documentElement.style.setProperty('--back', theme.back);
    app.stage?.setTheme(theme);
    playMusic(theme.music);
  },

  applyAudio() {
    setAudio(prefs);
    for (const b of document.querySelectorAll('[data-toggle-music]')) b.innerHTML = icon(prefs.music > 0 ? 'music' : 'mute');
  },

  toggleMusic() {
    prefs.music = prefs.music > 0 ? 0 : 0.5;
    savePrefs();
    app.applyAudio();
  },

  refresh() { current?.refresh?.(); },
};

async function boot(carried) {
  adopt(carried);
  installFaces();
  applyTheme(THEMES[prefs.scene === 'auto' ? 'peach' : prefs.scene] ?? THEMES.peach, backdrop);
  try {
    const { Stage } = await import('../stage/stage.js');
    app.stage = await Stage.create(app.canvas);
    app.stage.setQuality(prefs.quality);
    if (location.hostname === 'localhost') window.__stage = app.stage; // 端到端测试要用它换算点击位置
  } catch (e) {
    console.warn('3D 画面不可用', e);
    document.body.classList.add('flat');
  }
  Object.assign(screens, { lobby: createLobby(app), table: createTable(app), solo: createSolo(app), school: createSchool(app) });
  document.addEventListener('pointerdown', unlockAudio);
  document.addEventListener('keydown', unlockAudio);
  app.applyAudio();
  let wait;
  addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(() => current?.resize?.(), 120); });
  document.getElementById('boot').remove();
  app.go('lobby');
  document.body.classList.add('ready');
}

const hot = window.claude?.hot;
hot?.snapshot?.(snapshot);
if (hot?.ready) hot.ready(boot); else boot(hot?.data);

// 装到桌面后可离线打开；托管在 Claude 页面或 Toy 里（没有 manifest）时不需要
if ('serviceWorker' in navigator && !window.claude && isSecureContext && document.querySelector('link[rel="manifest"]')) navigator.serviceWorker.register('sw.js').catch(() => {});
