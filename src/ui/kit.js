// 界面小零件：图标、弹窗、提示条、星星。
import { esc } from './markdown.js';
import { play } from './audio.js';

const ICONS = {
  back: 'M15 5L8 12L15 19', close: 'M6 6L18 18M18 6L6 18', next: 'M9 5L16 12L9 19',
  music: 'M9 18V6L19 4V16M9 18A2.8 2.4 0 1 1 6.2 15.6A2.8 2.4 0 0 1 9 18M19 16A2.8 2.4 0 1 1 16.2 13.6A2.8 2.4 0 0 1 19 16',
  mute: 'M9 18V11M9 8V6L19 4V13M9 18A2.8 2.4 0 1 1 6.2 15.6M4 4L20 20',
  gear: 'M12 8.5A3.5 3.5 0 1 1 12 15.5A3.5 3.5 0 0 1 12 8.5M12 2.8V5.4M12 18.6V21.2M2.8 12H5.4M18.6 12H21.2M5.5 5.5L7.3 7.3M16.7 16.7L18.5 18.5M18.5 5.5L16.7 7.3M7.3 16.7L5.5 18.5',
  book: 'M12 6.5C9.5 4.6 6.5 4.3 3.5 4.8V18.4C6.5 17.9 9.5 18.2 12 20C14.5 18.2 17.5 17.9 20.5 18.4V4.8C17.5 4.3 14.5 4.6 12 6.5V20',
  cup: 'M7 4H17V10A5 5 0 0 1 7 10ZM7 6H3.8C3.8 9.4 5 11 7.4 11.2M17 6H20.2C20.2 9.4 19 11 16.6 11.2M12 15V18.5M8 20H16',
  bulb: 'M9 17.5C9 14.6 6 13.4 6 9.6A6 6 0 0 1 18 9.6C18 13.4 15 14.6 15 17.5ZM9.6 20.6H14.4',
  undo: 'M8 5L4 9L8 13M4 9H14A5.5 5.5 0 0 1 14 20H9', shuffle: 'M3 7H7L16 17H21M3 17H7L10 13.6M13 10.4L16 7H21M18.5 4.5L21 7L18.5 9.5M18.5 14.5L21 17L18.5 19.5',
  out: 'M12 15V4M8 8L12 4L16 8M4 14V20H20V14', chart: 'M4 20H20M7 20V12M12 20V5M17 20V9', bot: 'M5 9H19V19H5ZM12 9V5M9 13V15M15 13V15M12 5A1 1 0 1 1 12 4.9M2.5 12V16M21.5 12V16',
  eye: 'M2.5 12C5 7.5 8.3 5.5 12 5.5S19 7.5 21.5 12C19 16.5 15.7 18.5 12 18.5S5 16.5 2.5 12ZM12 9A3 3 0 1 1 12 15A3 3 0 0 1 12 9', grid: 'M4 4H10V10H4ZM14 4H20V10H14ZM4 14H10V20H4ZM14 14H20V20H14Z',
  lock: 'M6 11H18V20H6ZM8.5 11V8A3.5 3.5 0 0 1 15.5 8V11', sun: 'M12 3L14.6 8.6L20.6 9.3L16.1 13.4L17.4 19.4L12 16.3L6.6 19.4L7.9 13.4L3.4 9.3L9.4 8.6Z',
};
export const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const STAR = 'M12 2.5L14.9 8.7L21.6 9.5L16.6 14.1L18 20.8L12 17.4L6 20.8L7.4 14.1L2.4 9.5L9.1 8.7Z';
export const starRow = (n, max = 3) => `<span class="stars" role="img" aria-label="${n} 颗星">${Array.from({ length: max }, (_, i) => `<svg viewBox="0 0 24 24" class="${i < n ? 'lit' : ''}" style="--i:${i}"><path d="${STAR}"/></svg>`).join('')}</span>`;

export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/**
 * 弹窗。body 里带 data-do 的按钮会触发 on[名字](按钮, 弹窗)；默认带关闭按钮。
 * @returns {HTMLDialogElement}
 */
export function sheet({ title, body, cls = '', on = {}, closable = true, onClose }) {
  const el = document.createElement('dialog');
  el.className = `sheet ${cls}`;
  el.setAttribute('aria-label', title);
  el.innerHTML = `<div class="sheet-head"><h2>${esc(title)}</h2>${closable ? `<button type="button" class="round" data-do="close" aria-label="关闭">${icon('close')}</button>` : ''}</div><div class="sheet-body">${body}</div>`;
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-do]');
    if (b && !b.disabled) {
      play('tap');
      if (b.dataset.do === 'close') el.close(); else on[b.dataset.do]?.(b, el);
    } else if (e.target === el && closable) {
      const r = el.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) el.close();
    }
  });
  el.addEventListener('cancel', (e) => { if (!closable) e.preventDefault(); });
  el.addEventListener('close', () => { el.remove(); onClose?.(); });
  document.body.append(el);
  el.showModal();
  (el.querySelector('[autofocus]') ?? el.querySelector('.main'))?.focus({ preventScroll: true });
  el.scrollTop = 0;
  return el;
}

export const closeSheets = () => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); };

let toastTimer;
export function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}
