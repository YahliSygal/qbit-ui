// The right-click menu. An item is { label, run, sub, off, danger, checked } or null for a line. `off` is the reason it's off.
import { el, attr } from './dom.js';

let open = []; // the menu and its submenus, outermost first
let before = null; // what had the focus

export function closeMenu() {
  for (const m of open) m.remove();
  open = [];
}
const back = () => { closeMenu(); before?.focus({ preventScroll: true }); };
const closeFrom = (level) => { for (const m of open.splice(level)) m.remove(); };
const usable = (m) => [...m.querySelectorAll('button')];

function place(m, x, y, flipX) {
  const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = `${Math.max(8, x + w > innerWidth - 8 ? flipX - w : x)}px`;
  m.style.top = `${Math.max(8, Math.min(y, innerHeight - h - 8))}px`;
}

function build(items, level, label) {
  const m = attr(el('div', { className: 'menu' }), { role: 'menu', 'aria-label': label });
  for (const item of items) {
    if (!item) { m.append(attr(el('div', { className: 'line' }), { role: 'separator' })); continue; }
    const b = attr(el('button', { type: 'button', tabIndex: -1, className: item.danger ? 'red' : '' }, el('span', { textContent: item.label, dir: 'auto' })), { role: item.checked === undefined ? 'menuitem' : 'menuitemcheckbox' });
    if (item.checked !== undefined) b.setAttribute('aria-checked', item.checked);
    // Not `disabled`: then there'd be no hover text, and the arrow keys would skip the reason.
    if (item.off) { b.setAttribute('aria-disabled', 'true'); b.title = item.off; if (item.show) b.append(el('small', { textContent: item.off })); }
    else if (item.sub) { attr(b, { 'aria-haspopup': 'menu', 'aria-expanded': 'false' }); b.append(attr(el('span', { textContent: '›' }), { 'aria-hidden': 'true' })); }
    b.openSub = () => {
      closeFrom(level + 1);
      for (const other of usable(m)) if (other.hasAttribute('aria-expanded')) other.setAttribute('aria-expanded', other === b && !item.off);
      if (item.off || !item.sub) return null;
      const r = b.getBoundingClientRect(), s = build(item.sub(), level + 1, item.label);
      place(s, r.right + 4, r.top - 6, r.left - 4);
      return s;
    };
    b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { b.focus({ preventScroll: true }); b.openSub(); } });
    b.addEventListener('click', () => {
      if (item.off) return;
      if (item.sub) { usable(b.openSub())[0]?.focus(); return; }
      back();
      item.run();
    });
    m.append(b);
  }
  m.addEventListener('keydown', (e) => {
    const list = usable(m), i = list.indexOf(document.activeElement), to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: -1 }[e.key];
    if (to !== undefined) list.at(to % list.length)?.focus();
    else if (e.key === 'ArrowRight') { const s = list[i]?.openSub(); if (s) usable(s)[0]?.focus(); }
    else if (e.key === 'ArrowLeft' && level > 0) { usable(open[level - 1]).find((b) => b.getAttribute('aria-expanded') === 'true')?.focus(); closeFrom(level); }
    else if (['Escape', 'Tab', 'PageUp', 'PageDown'].includes(e.key)) back();
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  m.addEventListener('contextmenu', (e) => e.preventDefault());
  document.body.append(m);
  open.push(m);
  return m;
}

export function openMenu(x, y, items) {
  closeMenu();
  before = document.activeElement;
  const m = build(items, 0, 'Torrent actions');
  place(m, x, y, x);
  m.tabIndex = -1;
  m.focus({ preventScroll: true });
}

const outside = (e) => { if (open.length && !open.some((m) => m.contains(e.target))) closeMenu(); };
document.addEventListener('pointerdown', outside, true);
// The wheel, not `scroll`: that one also fires late, and when the list shifts by itself during an update.
document.addEventListener('wheel', outside, { capture: true, passive: true });
addEventListener('blur', closeMenu);
addEventListener('resize', closeMenu);
