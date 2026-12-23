// 42 种牌面（34 种麻将牌加 8 张花牌），全部用 SVG 画，不依赖系统是否带麻将字体。
import { ALL_FACES, KINDS, nameOf } from '../engine/tiles.js';

const INK = '#1b2440';
const RED = '#c21f30';
const GREEN = '#0f7358';
const BLUE = '#1d4f9c';
const PAPER = '#fbf4e4';

export const IVORY = PAPER;
const text = (t, y, size, fill) => ({ t, y, size, fill });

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

const petals = (n, draw) => Array.from({ length: n }, (_, i) => `<g transform="rotate(${(i * 360) / n} 30 30)">${draw}</g>`).join('');
const leaf = (x, y, turn, c, l = 13) => `<path d="M0 0C${l * 0.3} ${-l * 0.3} ${l * 0.8} ${-l * 0.25} ${l} 0C${l * 0.8} ${l * 0.12} ${l * 0.3} ${l * 0.15} 0 0Z" fill="${c}" transform="translate(${x} ${y}) rotate(${turn})"/>`;
/** 花牌：上半是画，下半是字 */
const FLOWER_ART = [
  // 春：桃花枝
  `<path d="M10 46C22 40 30 36 48 14" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>${[[22, 34, 7], [40, 24, 8], [14, 22, 5]].map(([x, y, r]) => `<g transform="translate(${x - 30} ${y - 30})">${petals(5, `<circle cx="30" cy="${30 - r * 0.62}" r="${r * 0.48}" fill="${RED}"/>`)}<circle cx="30" cy="30" r="${r * 0.3}" fill="${PAPER}"/></g>`).join('')}${leaf(34, 32, 30, GREEN)}${leaf(46, 16, -50, GREEN, 9)}`,
  // 夏：荷花
  `<path d="M30 34V48" stroke="${GREEN}" stroke-width="3"/><path d="M8 47C16 41 44 41 52 47C44 53 16 53 8 47Z" fill="${GREEN}"/>${[-58, 58, -30, 30, 0].map((t) => `<path d="M30 38C22 28 24 16 30 9C36 16 38 28 30 38Z" fill="${RED}" stroke="${PAPER}" stroke-width="1.4" transform="rotate(${t} 30 38)"/>`).join('')}`,
  // 秋：枫叶
  `<path d="M30 6L34 16L42 12L41 22L52 22L45 30L49 38L37 36L31 44L30 52L29 44L23 36L11 38L15 30L8 22L19 22L18 12L26 16Z" fill="${RED}"/><path d="M30 14V50M30 34L44 25M30 34L16 25" stroke="${PAPER}" stroke-width="1.5" fill="none"/>`,
  // 冬：雪花
  petals(6, `<path d="M30 30V8M30 15L24 10M30 15L36 10M30 21L25 17M30 21L35 17" stroke="${BLUE}" stroke-width="2.8" stroke-linecap="round" fill="none"/>`),
  // 梅
  `${petals(5, `<circle cx="30" cy="17.5" r="8.6" fill="${RED}"/>`)}${petals(5, `<path d="M30 30V19" stroke="${PAPER}" stroke-width="1.6"/><circle cx="30" cy="18" r="1.8" fill="${PAPER}"/>`)}<circle cx="30" cy="30" r="3.6" fill="${PAPER}"/>`,
  // 兰
  `<path d="M30 50C26 34 16 20 6 18M30 50C30 32 22 16 18 6M30 50C32 34 42 20 54 20M30 50C32 38 46 34 53 36" stroke="${GREEN}" stroke-width="3.2" fill="none" stroke-linecap="round"/>${[-70, -25, 25, 70, 180].map((t) => `<path d="M38 20C35 15 36 10 38 6C40 10 41 15 38 20Z" fill="${BLUE}" transform="rotate(${t} 38 20)"/>`).join('')}<circle cx="38" cy="20" r="2.4" fill="${RED}"/>`,
  // 竹
  `<path d="M22 50V8M36 50V14" stroke="${GREEN}" stroke-width="5.5"/><path d="M18 22H26M18 36H26M32 27H40M32 40H40" stroke="${PAPER}" stroke-width="2"/>${leaf(24, 14, -28, GREEN, 18)}${leaf(20, 18, 200, GREEN, 15)}${leaf(38, 22, 8, GREEN, 17)}${leaf(38, 20, -40, GREEN, 13)}${leaf(20, 30, 165, GREEN, 13)}`,
  // 菊
  `${petals(16, `<path d="M30 30C27.5 20 28 11 30 7C32 11 32.5 20 30 30Z" fill="#c98a12"/>`)}${petals(10, `<path d="M30 30C28.5 24 29 19 30 17C31 19 31.5 24 30 30Z" fill="${PAPER}"/>`)}<circle cx="30" cy="30" r="4.6" fill="${GREEN}"/>`,
];

/** 牌面由图形和文字两部分组成；分开给出，方便 3D 贴图用画布写字（图片里的 SVG 读不到网页字体） */
export function faceParts(kind) {
  const n = (kind % 9) + 1;
  if (kind < 9) return { art: '', texts: [text('一二三四五六七八九'[kind], 35, 31, INK), text('萬', 71, 32, RED)] };
  if (kind < 18) return { art: n === 1 ? bigDot() : DOTS[n].map((d) => dot(...d)).join(''), texts: [] };
  if (kind < 27) return { art: n === 1 ? BIRD : STICKS[n].map((s) => stick(...s)).join(''), texts: [] };
  if (kind === 33) return { art: `<rect x="11" y="13" width="38" height="54" rx="3" fill="none" stroke="${BLUE}" stroke-width="4"/><rect x="17" y="19" width="26" height="42" rx="1.5" fill="none" stroke="${BLUE}" stroke-width="1.6"/>`, texts: [] };
  if (kind < KINDS) return { art: '', texts: [text('東南西北中發'[kind - 27], 58, 50, kind === 31 ? RED : kind === 32 ? GREEN : INK)] };
  return { art: FLOWER_ART[kind - KINDS], texts: [text('春夏秋冬梅蘭竹菊'[kind - KINDS], 75, 21, kind < KINDS + 4 ? BLUE : INK)] };
}

const face = (kind) => {
  const { art, texts } = faceParts(kind);
  return art + texts.map(({ t, y, size, fill }) => `<text x="30" y="${y}" font-size="${size}" fill="${fill}" text-anchor="middle">${t}</text>`).join('');
};

/** 把所有牌面定义插入页面，之后用 <use> 引用 */
export function installFaces() {
  const symbols = Array.from({ length: ALL_FACES }, (_, k) => `<symbol id="f${k}" viewBox="0 0 60 80">${face(k)}</symbol>`).join('');
  document.body.insertAdjacentHTML('afterbegin', `<svg class="faces" width="0" height="0" aria-hidden="true">${symbols}</svg>`);
}

/** 一张牌。kind 为 null 时是牌背。 */
export function tileHtml(kind, { tag = 'span', cls = '', attrs = '' } = {}) {
  if (kind === null) return `<span class="tile back ${cls}" ${attrs}></span>`;
  const label = tag === 'button' ? `type="button" aria-label="${nameOf(kind)}"` : `role="img" aria-label="${nameOf(kind)}"`;
  return `<${tag} class="tile ${cls}" data-k="${kind}" ${label} ${attrs}><svg viewBox="0 0 60 80" aria-hidden="true"><use href="#f${kind}"/></svg></${tag}>`;
}
