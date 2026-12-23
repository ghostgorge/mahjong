// 六个场景：桌布、木边、牌背、光线、飘落物和背景画。每种玩法有默认场景，也可以固定用一个。
import { makeRng } from '../engine/tiles.js';

const ridge = (seed, base, amp, fill, step = 80, opacity = 1) => {
  const rng = makeRng(seed);
  let d = `M-40 1000V${base}`;
  let y = base;
  for (let x = -40; x < 1640; x += step) {
    const ny = base - amp * rng();
    d += `C${x + step * 0.4} ${y} ${x + step * 0.55} ${ny} ${x + step} ${ny}`;
    y = ny;
  }
  return `<path d="${d}V1000Z" fill="${fill}" opacity="${opacity}"/>`;
};

const stalk = (x, w, fill, seed, leafFill) => {
  const rng = makeRng(seed);
  let out = `<path d="M${x} -20V1020" stroke="${fill}" stroke-width="${w}"/>`;
  for (let y = 40 + rng() * 80; y < 1000; y += 100 + rng() * 50) {
    out += `<path d="M${x - w * 0.62} ${y}h${w * 1.24}" stroke="${fill}" stroke-width="${w * 0.32}" stroke-linecap="round"/><path d="M${x - w * 0.5} ${y + w * 0.2}h${w}" stroke="#fff" stroke-opacity=".25" stroke-width="2"/>`;
    if (rng() > 0.45) {
      const dir = rng() > 0.5 ? 1 : -1;
      for (let i = 0; i < 4; i++) out += `<path d="M0 0C20 -9 52 -9 ${64 + rng() * 30} 4C48 9 20 8 0 0Z" fill="${leafFill}" transform="translate(${x} ${y}) scale(${dir} 1) rotate(${-34 + i * 24 + rng() * 8})"/>`;
    }
  }
  return out;
};

const lantern = (x, y, s, body = '#d5372f', trim = '#f2c25b') => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 ${-y / s - 10}V-46" stroke="${trim}" stroke-width="3"/><circle r="92" fill="${body}" opacity=".16"/><ellipse rx="54" ry="44" fill="${body}"/><ellipse rx="34" ry="44" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="2.5"/><ellipse rx="13" ry="44" fill="#fff" opacity=".22"/><rect x="-24" y="-53" width="48" height="12" rx="3" fill="${trim}"/><rect x="-24" y="41" width="48" height="12" rx="3" fill="${trim}"/><path d="M-9 53V92M0 53V102M9 53V92" stroke="${body}" stroke-width="4" stroke-linecap="round"/></g>`;

const flower = (x, y, r, fill, core) => `<g transform="translate(${x} ${y})">${[0, 72, 144, 216, 288].map((a) => `<ellipse cy="${-r * 0.62}" rx="${r * 0.46}" ry="${r * 0.56}" fill="${fill}" transform="rotate(${a})"/>`).join('')}<circle r="${r * 0.26}" fill="${core}"/></g>`;

const branch = (flip, bark, fill, fill2, core, seed) => {
  const rng = makeRng(seed);
  const points = [[60, 96], [130, 128], [205, 118], [262, 168], [332, 150], [390, 196], [176, 196], [236, 236], [96, 178], [440, 176], [318, 226]];
  const blooms = points.map(([x, y]) => flower(x + rng() * 16, y + rng() * 14 - 10, 17 + rng() * 15, rng() > 0.4 ? fill : fill2, core)).join('');
  return `<g transform="${flip ? 'translate(1600 0) scale(-1 1)' : ''}"><path d="M-20 40C70 96 150 96 214 128S330 168 402 186M150 112C176 156 196 190 246 232M256 150C300 150 380 140 446 170M60 88C82 120 90 148 100 182" stroke="${bark}" stroke-width="13" fill="none" stroke-linecap="round"/><path d="M-20 40C70 96 150 96 214 128" stroke="${bark}" stroke-width="24" fill="none" stroke-linecap="round"/>${blooms}</g>`;
};

const lattice = (x, y, w, h, c) => {
  const cell = 46;
  let d = '';
  for (let i = cell; i < w; i += cell) d += `M${x + i} ${y}v${h}`;
  for (let j = cell; j < h; j += cell) d += `M${x} ${y + j}h${w}`;
  return `<path d="${d}" stroke="${c}" stroke-width="6"/><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${c}" stroke-width="20"/>`;
};

const pine = (x, y, s, fill, snow) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-8 0h16v40h-16z" fill="#3b2f35"/>${[0, 1, 2].map((i) => `<path d="M${-74 + i * 18} ${-i * 52}L0 ${-86 - i * 50}L${74 - i * 18} ${-i * 52}Z" fill="${fill}"/><path d="M${-34 + i * 9} ${-46 - i * 51}L0 ${-86 - i * 50}L${34 - i * 9} ${-46 - i * 51}L14 ${-54 - i * 51}L0 ${-42 - i * 51}L-15 ${-55 - i * 51}Z" fill="${snow}"/>`).join('')}</g>`;

const lotus = (x, y, s, fill) => `<g transform="translate(${x} ${y}) scale(${s})">${[-72, 72, -40, 40, 0].map((a) => `<path d="M0 0C-26 -30 -20 -70 0 -92C20 -70 26 -30 0 0Z" fill="${fill}" stroke="#fff" stroke-opacity=".4" stroke-width="2" transform="rotate(${a})"/>`).join('')}</g>`;
const pad = (x, y, rx, fill) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${rx * 0.3}" fill="${fill}"/><path d="M${x} ${y}L${x + rx * 0.9} ${y - rx * 0.12}M${x} ${y}L${x - rx * 0.8} ${y + rx * 0.14}M${x} ${y}L${x + rx * 0.1} ${y + rx * 0.28}" stroke="#fff" stroke-opacity=".18" stroke-width="3"/>`;

const sky = (...stops) => `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">${stops.map((c, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;

export const THEMES = {
  tea: {
    id: 'tea', name: '茶馆', music: 'table',
    cloth: '#661b2c', wood: '#5a3020', back: '#14776a', sun: '#fff0d8', sky: '#fff1e2', sunPower: 2.3,
    drift: null,
    ui: { panel: '#35131b', panel2: '#4a1c27', edge: '#8a4a4c', page: '#2b0d14' },
    art: () => `<defs>${sky('#5b2229', '#3d151d', '#2a0e14')}<radialGradient id="moon"><stop offset="0" stop-color="#fff3d2"/><stop offset=".5" stop-color="#e9c9a0"/><stop offset="1" stop-color="#b98a76"/></radialGradient></defs><rect width="1600" height="1000" fill="url(#sky)"/><rect x="560" y="0" width="480" height="330" fill="url(#moon)"/><path d="M560 330V250C640 200 700 236 760 214S900 150 1040 232V330Z" fill="#8c5d5a" opacity=".7"/>${lattice(560, -20, 480, 350, '#3a1a14')}${lattice(60, -20, 300, 350, '#4a2219')}${lattice(1240, -20, 300, 350, '#4a2219')}${lantern(455, 170, 1)}${lantern(1145, 170, 1)}<path d="M0 360H1600" stroke="#6e3a2b" stroke-width="16"/>`,
  },
  bamboo: {
    id: 'bamboo', name: '竹林', music: 'table',
    cloth: '#1f6b4c', wood: '#6b4a2a', back: '#c99a34', sun: '#fffbe6', sky: '#eefbe8', sunPower: 2.5,
    drift: { shape: 'leaf', colors: ['#7fb35a', '#a6c96a', '#5a9a5c'], count: 26, size: 0.42, fall: 1.1, sway: 1.1 },
    ui: { panel: '#123527', panel2: '#1c4a37', edge: '#4d8a66', page: '#0f2c20' },
    art: () => `<defs>${sky('#e8f3dc', '#bcd9bd', '#5c8f74')}</defs><rect width="1600" height="1000" fill="url(#sky)"/>${ridge(4, 330, 120, '#a5caab', 130)}${ridge(9, 420, 100, '#86b494', 110)}${[90, 230, 1330, 1480, 420, 1180, 700, 930].map((x, i) => stalk(x, 15, '#9cc496', i + 3, '#8fbd86')).join('')}${[30, 160, 330, 1260, 1420, 1560].map((x, i) => stalk(x, 27, '#4f8f5a', i + 20, '#3f7f4c')).join('')}`,
  },
  festival: {
    id: 'festival', name: '新春', music: 'festive',
    cloth: '#7d1822', wood: '#7a3a16', back: '#d9a437', sun: '#ffeccb', sky: '#ffe9d6', sunPower: 2.4,
    drift: { shape: 'paper', colors: ['#f7c948', '#ff6b57', '#ffe3a3'], count: 30, size: 0.2, fall: 1.3, sway: 0.6 },
    ui: { panel: '#4d0f17', panel2: '#671722', edge: '#c0703f', page: '#3c0a11' },
    art: () => `<defs>${sky('#c33a2f', '#97202a', '#5a0f1a')}</defs><rect width="1600" height="1000" fill="url(#sky)"/><g fill="none" stroke="#f0a94f" stroke-opacity=".22" stroke-width="5">${Array.from({ length: 5 }, (_, r) => Array.from({ length: 13 }, (_, i) => { const x = i * 130 + (r % 2) * 65; const y = r * 72 + 20; return `<circle cx="${x}" cy="${y}" r="62"/><circle cx="${x}" cy="${y}" r="40"/><circle cx="${x}" cy="${y}" r="18"/>`; }).join('')).join('')}</g>${[130, 420, 1180, 1470].map((x, i) => lantern(x, i % 3 ? 210 : 150, 1.15)).join('')}${lantern(690, 100, 0.7)}${lantern(910, 100, 0.7)}`,
  },
  snow: {
    id: 'snow', name: '雪夜', music: 'quiet',
    cloth: '#3f5570', wood: '#6a4a3c', back: '#a83a44', sun: '#eef4ff', sky: '#dfeaff', sunPower: 2.4,
    drift: { shape: 'snow', colors: ['#ffffff', '#e6efff'], count: 60, size: 0.13, fall: 1.0, sway: 0.7 },
    ui: { panel: '#26313f', panel2: '#344456', edge: '#6f88a3', page: '#1f2833' },
    art: () => `<defs>${sky('#4c5f7a', '#8b9bb0', '#d3dbe4')}</defs><rect width="1600" height="1000" fill="url(#sky)"/><circle cx="1180" cy="120" r="66" fill="#f6f1e3"/><circle cx="1180" cy="120" r="110" fill="#f6f1e3" opacity=".14"/>${ridge(12, 320, 170, '#9fb0c4', 150)}${ridge(5, 390, 120, '#c3cfdc', 120)}${ridge(8, 470, 60, '#eef2f6', 160)}${pine(150, 440, 1.5, '#3f5a5e', '#f4f8fb')}${pine(320, 460, 1, '#4d6a6c', '#f4f8fb')}${pine(1440, 450, 1.6, '#3f5a5e', '#f4f8fb')}${pine(1270, 465, 0.9, '#4d6a6c', '#f4f8fb')}${pine(520, 455, 0.7, '#5f7b80', '#f4f8fb')}`,
  },
  peach: {
    id: 'peach', name: '桃园', music: 'jasmine',
    cloth: '#2a6d64', wood: '#74452b', back: '#d4607c', sun: '#fff6ea', sky: '#fff0f2', sunPower: 2.5,
    drift: { shape: 'petal', colors: ['#ffb7c8', '#ff9db4', '#ffe0e8'], count: 34, size: 0.3, fall: 0.8, sway: 1.2 },
    ui: { panel: '#17443f', panel2: '#215952', edge: '#74aa9d', page: '#123a36' },
    art: () => `<defs>${sky('#ffe1df', '#f9c9cc', '#a9cbbd')}</defs><rect width="1600" height="1000" fill="url(#sky)"/><circle cx="800" cy="170" r="84" fill="#fff6ec" opacity=".9"/>${ridge(21, 330, 150, '#d3b7c8', 150)}${ridge(33, 400, 110, '#a9b9b6', 130)}${ridge(6, 480, 80, '#7fae9f', 150)}${branch(false, '#6b3f3a', '#ff8fab', '#ffc4d2', '#fff2c9', 3)}${branch(true, '#6b3f3a', '#ff8fab', '#ffc4d2', '#fff2c9', 8)}`,
  },
  lotus: {
    id: 'lotus', name: '荷塘', music: 'quiet',
    cloth: '#1d6a76', wood: '#5d4632', back: '#4c8f3f', sun: '#fff2de', sky: '#e2fbff', sunPower: 2.2,
    drift: { shape: 'glow', colors: ['#eaff9a', '#c8ff8a'], count: 26, size: 0.62, fall: -0.02, sway: 1.6 },
    ui: { panel: '#0f3a44', panel2: '#184e5a', edge: '#5a98a0', page: '#0c3039' },
    art: () => `<defs>${sky('#f3b99a', '#c08a97', '#2f6470', '#164652')}</defs><rect width="1600" height="1000" fill="url(#sky)"/><circle cx="420" cy="230" r="70" fill="#ffe4b8"/>${ridge(17, 330, 90, '#8c7388', 160)}<rect y="320" width="1600" height="700" fill="#2b6470"/><path d="M340 340h160M310 372h220M370 404h110" stroke="#ffdcb0" stroke-opacity=".5" stroke-width="7" stroke-linecap="round"/>${pad(120, 420, 170, '#3f8f63')}${pad(330, 520, 130, '#2f7a55')}${pad(1450, 430, 190, '#3f8f63')}${pad(1240, 540, 140, '#2f7a55')}${pad(700, 370, 70, '#4a9a74')}${pad(1000, 380, 84, '#4a9a74')}${lotus(190, 400, 1.35, '#ff9db4')}${lotus(1400, 410, 1.5, '#ffb3c4')}${lotus(1010, 368, 0.6, '#ffc4d2')}${lotus(330, 505, 0.8, '#ffd0db')}`,
  },
};

export const MODE_THEME = { classic: 'tea', sichuan: 'bamboo', hongzhong: 'festival', duel: 'snow', shanghai: 'peach', triple: 'lotus', link: 'festival', school: 'tea', lobby: 'peach' };

/** 换上某个场景的界面配色和背景画 */
export function applyTheme(theme, backdrop) {
  const { style } = document.documentElement;
  for (const [k, v] of Object.entries(theme.ui)) style.setProperty(`--${k}`, v);
  if (backdrop.dataset.theme === theme.id) return;
  backdrop.dataset.theme = theme.id;
  backdrop.innerHTML = `<svg viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMin slice" aria-hidden="true">${theme.art()}</svg>`;
}
