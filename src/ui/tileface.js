// 34 种牌面，全部用 SVG 画，不依赖系统是否带麻将字体。
import { KINDS, nameOf } from '../engine/tiles.js';

const INK = '#1b2440';
const RED = '#c21f30';
const GREEN = '#0f7358';
const BLUE = '#1d4f9c';
const PAPER = '#fbf4e4';

const text = (t, y, size, fill) => `<text x="30" y="${y}" font-size="${size}" fill="${fill}" text-anchor="middle">${t}</text>`;

const dot = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/><circle cx="${x}" cy="${y}" r="${r * 0.66}" fill="none" stroke="${PAPER}" stroke-width="${r * 0.18}"/><circle cx="${x}" cy="${y}" r="${r * 0.26}" fill="${PAPER}"/>`;

function bigDot() {
  const petals = Array.from({ length: 8 }, (_, i) => `<ellipse cx="30" cy="29.5" rx="3.6" ry="6.4" fill="${RED}" transform="rotate(${i * 45} 30 40)"/>`).join('');
  return `<circle cx="30" cy="40" r="24" fill="${GREEN}"/><circle cx="30" cy="40" r="19.5" fill="${PAPER}"/>${petals}<circle cx="30" cy="40" r="4.5" fill="${BLUE}"/><circle cx="30" cy="40" r="21.8" fill="none" stroke="${PAPER}" stroke-width="1.4" stroke-dasharray="2 3"/>`;
}

const DOTS = {
  2: [[30, 22, 13, GREEN], [30, 58, 13, BLUE]],
  3: [[15, 16, 10.5, BLUE], [30, 40, 10.5, RED], [45, 64, 10.5, GREEN]],
  4: [[17, 21, 11, BLUE], [43, 21, 11, GREEN], [17, 59, 11, GREEN], [43, 59, 11, BLUE]],
  5: [[15, 17, 9.6, BLUE], [45, 17, 9.6, GREEN], [30, 40, 9.6, RED], [15, 63, 9.6, GREEN], [45, 63, 9.6, BLUE]],
  6: [[18, 15, 9.4, GREEN], [42, 15, 9.4, GREEN], [18, 42, 9.4, RED], [42, 42, 9.4, RED], [18, 65, 9.4, RED], [42, 65, 9.4, RED]],
  7: [[13, 12, 7.8, GREEN], [30, 19, 7.8, GREEN], [47, 26, 7.8, GREEN], [18, 46, 8.8, RED], [42, 46, 8.8, RED], [18, 67, 8.8, RED], [42, 67, 8.8, RED]],
  8: [13, 31, 49, 67].flatMap((y) => [[18, y, 8.4, BLUE], [42, y, 8.4, BLUE]]),
  9: [[15, GREEN], [40, RED], [65, BLUE]].flatMap(([y, c]) => [12, 30, 48].map((x) => [x, y, 8.2, c])),
};

const stick = (x, y, h, c, turn = 0) => `<g transform="translate(${x} ${y}) rotate(${turn})"><rect x="-3.6" y="${-h / 2}" width="7.2" height="${h}" rx="3.4" fill="${c}"/><path d="M-4.6 0h9.2" stroke="${c}" stroke-width="3" stroke-linecap="round"/><path d="M0 ${-h / 2 + 4}V-3.4M0 3.4V${h / 2 - 4}" stroke="${PAPER}" stroke-width="1.5" stroke-linecap="round"/></g>`;

const STICKS = {
  2: [[30, 22, 28, GREEN], [30, 58, 28, BLUE]],
  3: [[30, 22, 28, RED], [17, 58, 28, GREEN], [43, 58, 28, BLUE]],
  4: [[17, 22, 28, GREEN], [43, 22, 28, BLUE], [17, 58, 28, BLUE], [43, 58, 28, GREEN]],
  5: [[13, 21, 27, GREEN], [47, 21, 27, BLUE], [30, 40, 27, RED], [13, 59, 27, BLUE], [47, 59, 27, GREEN]],
  6: [13, 30, 47].flatMap((x) => [[x, 22, 28, GREEN], [x, 58, 28, BLUE]]),
  7: [[30, 14, 20, RED], ...[13, 30, 47].flatMap((x) => [[x, 40, 21, GREEN], [x, 65, 21, BLUE]])],
  8: [[9, 22, 27, GREEN], [51, 22, 27, GREEN], [23, 22, 27, GREEN, 28], [37, 22, 27, GREEN, -28],
    [9, 58, 27, BLUE], [51, 58, 27, BLUE], [23, 58, 27, BLUE, -28], [37, 58, 27, BLUE, 28]],
  9: [[13, GREEN], [30, RED], [47, BLUE]].flatMap(([x, c]) => [15, 40, 65].map((y) => [x, y, 21, c])),
};

const BIRD = `<g stroke-linecap="round">
<path d="M29 50C17 56 12 65 10 74M31 51C25 60 23 67 22 75M34 51C34 60 34 67 34 75" stroke="${GREEN}" stroke-width="4.2" fill="none"/>
<circle cx="10" cy="73" r="3.4" fill="${RED}"/><circle cx="22" cy="74" r="3.4" fill="${BLUE}"/><circle cx="34" cy="74" r="3.4" fill="${RED}"/>
<path d="M24 24C16 34 18 48 31 52C44 54 50 44 47 34C41 38 36 34 35 25Z" fill="${GREEN}"/>
<path d="M27 38C33 47 41 46 46 39" stroke="${PAPER}" stroke-width="2" fill="none"/><path d="M25 32C30 40 37 42 42 38" stroke="${PAPER}" stroke-width="1.6" fill="none"/>
<circle cx="29" cy="20" r="9" fill="${BLUE}"/><circle cx="26.5" cy="18" r="2.3" fill="${PAPER}"/><circle cx="26.2" cy="18" r="1.1" fill="${INK}"/>
<path d="M20 19L10 23L20 25Z" fill="${RED}"/><path d="M32 11C33 6 37 4 40 5M35 13C38 9 42 9 45 11" stroke="${RED}" stroke-width="2.4" fill="none"/></g>`;

function face(kind) {
  const n = (kind % 9) + 1;
  if (kind < 9) return text('一二三四五六七八九'[kind], 35, 31, INK) + text('萬', 71, 32, RED);
  if (kind < 18) return n === 1 ? bigDot() : DOTS[n].map((d) => dot(...d)).join('');
  if (kind < 27) return n === 1 ? BIRD : STICKS[n].map((s) => stick(...s)).join('');
  if (kind === 33) return `<rect x="11" y="13" width="38" height="54" rx="3" fill="none" stroke="${BLUE}" stroke-width="4"/><rect x="17" y="19" width="26" height="42" rx="1.5" fill="none" stroke="${BLUE}" stroke-width="1.6"/>`;
  return text('東南西北中發'[kind - 27], 58, 50, kind === 31 ? RED : kind === 32 ? GREEN : INK);
}

/** 把所有牌面定义插入页面，之后用 <use> 引用 */
export function installFaces() {
  const symbols = Array.from({ length: KINDS }, (_, k) => `<symbol id="f${k}" viewBox="0 0 60 80">${face(k)}</symbol>`).join('');
  document.body.insertAdjacentHTML('afterbegin', `<svg class="faces" width="0" height="0" aria-hidden="true">${symbols}</svg>`);
}

/** 一张牌。kind 为 null 时是牌背。 */
export function tileHtml(kind, { tag = 'span', cls = '', attrs = '' } = {}) {
  if (kind === null) return `<span class="tile back ${cls}" ${attrs}></span>`;
  const label = tag === 'button' ? `type="button" aria-label="${nameOf(kind)}"` : `role="img" aria-label="${nameOf(kind)}"`;
  return `<${tag} class="tile ${cls}" data-k="${kind}" ${label} ${attrs}><svg viewBox="0 0 60 80" aria-hidden="true"><use href="#f${kind}"/></svg></${tag}>`;
}
