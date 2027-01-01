// Small helpers for building the page. Text only ever goes in as text.

export function el(tag, props = {}, ...children) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}
export const setText = (e, text) => { if (e.textContent !== text) e.textContent = text; };
export const attr = (e, attrs) => { for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };

// Put `nodes` in `parent` in this order, moving only the ones that are out of place. moveBefore keeps focus and scrolling.
export function arrange(parent, nodes) {
  const focus = parent.moveBefore ? null : document.activeElement;
  let at = parent.firstChild;
  for (const node of nodes) {
    if (node === at) { at = at.nextSibling; continue; }
    if (parent.moveBefore && node.isConnected) parent.moveBefore(node, at);
    else parent.insertBefore(node, at);
  }
  while (at) { const next = at.nextSibling; at.remove(); at = next; }
  if (focus && focus !== document.activeElement && parent.contains(focus)) focus.focus({ preventScroll: true });
}

// Has to run right inside a click: this page is plain http, where the modern clipboard isn't available.
export function copy(text) {
  if (navigator.clipboard && isSecureContext) { navigator.clipboard.writeText(text); return true; }
  const box = el('textarea', { value: text, className: 'unseen' });
  document.body.append(box);
  box.select();
  const ok = document.execCommand('copy');
  box.remove();
  return ok;
}
