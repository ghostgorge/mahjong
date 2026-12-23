// 牌友：每种牌风对应一只动物。头像用 SVG 画，表情随牌局变化。

export const CAST = {
  balanced: {
    name: '小衡', bg: '#e2a13c',
    calls: ['这张我收下', '正合适'], win: ['算得刚刚好', '承让承让'], pain: ['算漏了一张', '下次注意'], think: '让我算算',
  },
  speed: {
    name: '阿飞', bg: '#5aa7c9',
    calls: ['碰！别停', '快点快点'], win: ['先走一步！', '小胡也是胡'], pain: ['哎呀打快了', '手滑手滑'], think: '来了来了',
  },
  builder: {
    name: '慢慢', bg: '#7fb06a',
    calls: ['嗯，要这张', '离大牌近了'], win: ['等的就是它', '好饭不怕晚'], pain: ['我的大牌……', '差一点点'], think: '不急不急',
  },
  guard: {
    name: '石头', bg: '#c97b63',
    calls: ['稳稳拿下', '这张安全'], win: ['守到了', '没想到吧'], pain: ['居然漏了', '壳都裂了'], think: '哪张安全呢',
  },
  me: { name: '你', bg: '#b9476a' },
};

const K = '#2b2226';
const line = (d, w = 3.2, c = K) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** 眼睛和嘴：四只动物共用，按表情换 */
function eyes(mood, y, gap, r = 4.6) {
  const [a, b] = [50 - gap, 50 + gap];
  if (mood === 'happy') return [a, b].map((x) => line(`M${x - 6} ${y + 2}Q${x} ${y - 7} ${x + 6} ${y + 2}`, 3.6)).join('');
  if (mood === 'sad') return line(`M${a - 5} ${y - 4}L${a + 5} ${y}L${a - 5} ${y + 4}M${b + 5} ${y - 4}L${b - 5} ${y}L${b + 5} ${y + 4}`, 3.4);
  const dx = mood === 'think' ? 1.8 : 0;
  const dy = mood === 'think' ? -1.8 : 0;
  return [a, b].map((x) => `<circle cx="${x + dx}" cy="${y + dy}" r="${r}" fill="${K}"/><circle cx="${x + dx + 1.5}" cy="${y + dy - 1.6}" r="1.5" fill="#fff"/>`).join('');
}
const mouth = (mood, y) => (mood === 'happy' ? `<path d="M42 ${y}Q50 ${y + 14} 58 ${y}Z" fill="#c2374a" stroke="${K}" stroke-width="2.4" stroke-linejoin="round"/>`
  : mood === 'sad' ? line(`M43 ${y + 5}Q50 ${y - 2} 57 ${y + 5}`) : line(`M43 ${y}Q46.5 ${y + 5} 50 ${y}Q53.5 ${y + 5} 57 ${y}`, 2.8));
const blush = (y, gap, c = '#ff9a8d') => `<ellipse cx="${50 - gap}" cy="${y}" rx="5.5" ry="3.5" fill="${c}" opacity=".75"/><ellipse cx="${50 + gap}" cy="${y}" rx="5.5" ry="3.5" fill="${c}" opacity=".75"/>`;

const DRAW = {
  // 猫
  balanced: (m) => `<path d="M20 48L22 16L42 30ZM80 48L78 16L58 30Z" fill="#fff8ec"/><path d="M25 38L26 24L36 31Z" fill="#f4a9a0"/><path d="M75 38L74 24L64 31Z" fill="#f4a9a0"/><ellipse cx="50" cy="57" rx="35" ry="31" fill="#fff8ec"/><path d="M58 27C72 26 84 38 85 54C74 52 62 42 58 27Z" fill="#e58a3a"/><path d="M36 28C28 30 20 38 17 48C26 48 35 40 36 28Z" fill="#4a3d3c"/>${eyes(m, 55, 14)}<path d="M47 63H53L50 66.5Z" fill="#e2707a"/>${mouth(m, 68)}${blush(65, 25)}${line('M13 58L26 60M13 67L26 65M87 58L74 60M87 67L74 65', 1.8, '#b9a48f')}<path d="M27 84Q50 95 73 84" stroke="#c22f3a" stroke-width="7" fill="none" stroke-linecap="round"/><circle cx="50" cy="91" r="6" fill="#f3c34c" stroke="#a8761a" stroke-width="1.6"/>`,
  // 兔
  speed: (m) => `<path d="M34 42C22 24 22 4 31 3C41 3 44 24 43 40Z" fill="#f6f2f4"/><path d="M33 35C27 22 27 10 31 9C36 10 39 24 38 36Z" fill="#f2a6b1"/><path d="M58 40C60 22 72 4 80 10C88 16 78 32 67 43Z" fill="#f6f2f4"/><path d="M63 36C66 24 73 14 77 16C80 20 73 31 66 39Z" fill="#f2a6b1"/><ellipse cx="50" cy="62" rx="32" ry="29" fill="#f6f2f4"/>${eyes(m, 58, 13.5, 5)}<ellipse cx="50" cy="66" rx="3.6" ry="2.6" fill="#e2707a"/>${mouth(m, 70)}${m === 'happy' ? '' : '<path d="M46.5 74h7v6.5h-7z" fill="#fff" stroke="#c9bcc2" stroke-width="1.4"/>'}${blush(68, 24)}<path d="M19 50Q50 34 81 50L80 43Q50 26 20 43Z" fill="#2f7f9f"/><circle cx="50" cy="38" r="5" fill="#ffd45e"/>`,
  // 熊猫
  builder: (m) => `<circle cx="23" cy="29" r="13" fill="${K}"/><circle cx="77" cy="29" r="13" fill="${K}"/><ellipse cx="50" cy="57" rx="37" ry="33" fill="#fffaf2"/><ellipse cx="34" cy="55" rx="11" ry="12.5" fill="${K}" transform="rotate(28 34 55)"/><ellipse cx="66" cy="55" rx="11" ry="12.5" fill="${K}" transform="rotate(-28 66 55)"/>${m === 'happy' || m === 'sad' ? `<g style="filter:invert(1)">${eyes(m, 54, 15)}</g>` : `<circle cx="${m === 'think' ? 37 : 36}" cy="${m === 'think' ? 51.5 : 54}" r="5" fill="#fff"/><circle cx="${m === 'think' ? 66 : 64}" cy="${m === 'think' ? 51.5 : 54}" r="5" fill="#fff"/><circle cx="${m === 'think' ? 38.4 : 36.6}" cy="${m === 'think' ? 50 : 54}" r="2.7" fill="${K}"/><circle cx="${m === 'think' ? 67.4 : 63.4}" cy="${m === 'think' ? 50 : 54}" r="2.7" fill="${K}"/>`}<ellipse cx="50" cy="66" rx="5" ry="3.4" fill="${K}"/>${mouth(m, 72)}${blush(72, 26)}<path d="M66 82L92 60" stroke="#5a9a4a" stroke-width="5" stroke-linecap="round"/><path d="M86 65C92 55 98 54 99 55C98 62 93 66 86 65ZM82 68C80 58 84 52 86 51C89 58 87 64 82 68Z" fill="#7cc05f"/>`,
  // 龟
  guard: (m) => `<path d="M8 74C8 44 26 24 50 24S92 44 92 74C92 88 8 88 8 74Z" fill="#6d5a3c"/><path d="M50 26L64 40L58 58H42L36 40ZM36 40L18 48M64 40L82 48M42 58L30 74M58 58L70 74" fill="none" stroke="#a48a55" stroke-width="3.5" stroke-linejoin="round"/><ellipse cx="50" cy="66" rx="28" ry="26" fill="#9cc26b"/><path d="M36 45Q50 36 64 45" stroke="#7da550" stroke-width="4" fill="none" stroke-linecap="round"/>${eyes(m, 62, 13)}<circle cx="47" cy="70" r="1.3" fill="${K}"/><circle cx="53" cy="70" r="1.3" fill="${K}"/>${mouth(m, 76)}${blush(73, 20, '#f08c6c')}`,
  // 虎
  me: (m) => `<circle cx="22" cy="30" r="12" fill="#f0a13a"/><circle cx="78" cy="30" r="12" fill="#f0a13a"/><circle cx="22" cy="30" r="6" fill="#fff0d8"/><circle cx="78" cy="30" r="6" fill="#fff0d8"/><ellipse cx="50" cy="57" rx="37" ry="33" fill="#f0a13a"/><path d="M22 68C22 58 36 62 50 62S78 58 78 68C78 82 64 89 50 89S22 82 22 68Z" fill="#fff6e4"/>${line('M50 27V37M41 29L43 37M59 29L57 37', 4.4)}${line('M43 41H57', 4)}${line('M15 52L25 55M14 62L23 63M85 52L75 55M86 62L77 63', 4)}${eyes(m, 55, 15)}<path d="M45 64H55L50 69Z" fill="${K}"/>${mouth(m, 71)}${blush(68, 27)}`,
};

/** mood: idle | think | happy | sad */
export const avatar = (who, mood = 'idle') => `<svg class="avatar" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="50" fill="${CAST[who].bg}"/><path d="M4 70A50 50 0 0 0 96 70Q50 96 4 70Z" fill="#fff" opacity=".18"/>${DRAW[who](mood)}</svg>`;

export const lineOf = (who, kind) => { const l = CAST[who][kind]; return Array.isArray(l) ? l[Math.floor(Math.random() * l.length)] : l; };
