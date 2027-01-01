// Puts the groups on the page and keeps them current, touching only what changed.
import { COLUMN, NAME } from './columns.js';
import { ruleText } from './rules.js';
import { size, speed, count } from './format.js';

export function el(tag, props = {}, ...children) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}
export const setText = (e, text) => { if (e.textContent !== text) e.textContent = text; };

const SVG = 'http://www.w3.org/2000/svg';
function arrow(d) {
  const svg = document.createElementNS(SVG, 'svg'), path = document.createElementNS(SVG, 'path');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

// Put `nodes` in `parent` in this order, moving only the ones that are out of place. moveBefore keeps focus and scrolling.
function arrange(parent, nodes) {
  let at = parent.firstChild;
  for (const node of nodes) {
    if (node === at) { at = at.nextSibling; continue; }
    if (parent.moveBefore && node.isConnected) parent.moveBefore(node, at);
    else parent.insertBefore(node, at);
  }
  while (at) { const next = at.nextSibling; at.remove(); at = next; }
}

function fillCell(cell, c, right) {
  const bar = c.bar == null ? null : Math.round(Math.min(1, Math.max(0, c.bar)) * 100);
  const key = [c.text, c.cls, c.sub, c.title, bar, c.tone].join('\n');
  if (cell.shown === key) return;
  cell.shown = key;
  cell.className = `${right ? 'r ' : ''}${c.sub || bar != null ? '' : c.cls || ''}`.trim();
  if (c.title) cell.title = c.title;
  if (!c.sub && bar == null) { cell.textContent = c.text; return; }
  const parts = [el('div', { className: c.cls || '', textContent: c.text })];
  if (c.sub) parts.push(el('div', { className: `small ${c.subCls}`, textContent: c.sub }));
  if (bar != null) {
    const fill = el('div');
    fill.style.width = `${bar}%`;
    parts.push(el('div', { className: `bar ${c.tone}` }, fill));
  }
  cell.replaceChildren(...parts);
}

export class Groups {
  #root; #on; #groups = new Map(); #rows = new Map(); #columns = [];

  // on: { sort(column), move(id, by) }
  constructor(root, on) { this.#root = root; this.#on = on; }

  setColumns(keys) {
    this.#columns = [NAME, ...keys.map((k) => COLUMN[k])];
    this.#groups.clear();
    this.#rows.clear();
    this.#root.replaceChildren();
  }

  // groups: in page order, each with its rows in order.
  show(groups, { sort, rules, headers }) {
    const live = new Set();
    const sections = groups.map((g, i) => {
      const view = this.#groups.get(g.id) || this.#newGroup(g);
      this.#updateHead(view, g, { rules, headers, first: i === 0, last: i === groups.length - 1 });
      for (const th of view.ths) {
        const dir = th.key !== sort.key ? null : sort.dir > 0 ? 'ascending' : 'descending';
        if (th.cell.getAttribute('aria-sort') !== dir) dir ? th.cell.setAttribute('aria-sort', dir) : th.cell.removeAttribute('aria-sort');
      }
      return view.section;
    });
    arrange(this.#root, sections);
    groups.forEach((g) => arrange(this.#groups.get(g.id).body, g.rows.map((row) => { live.add(row.t.hash); return this.#row(row); })));
    for (const hash of this.#rows.keys()) if (!live.has(hash)) this.#rows.delete(hash);
    for (const [id, v] of this.#groups) if (!v.section.isConnected) this.#groups.delete(id);
  }

  #row(row) {
    let tr = this.#rows.get(row.t.hash);
    if (!tr) {
      tr = el('tr');
      for (const c of this.#columns) tr.append(c === NAME ? el('th', { scope: 'row', dir: 'auto' }) : el('td'));
      tr.firstChild.style.textAlign = 'left';
      this.#rows.set(row.t.hash, tr);
    }
    this.#columns.forEach((c, i) => fillCell(tr.children[i], c.cell(row), c.right));
    return tr;
  }

  #newGroup(g) {
    const total = this.#columns.reduce((sum, c) => sum + c.width, 0);
    const ths = this.#columns.map((c) => {
      const button = el('button', { type: 'button', textContent: c.label, onclick: () => this.#on.sort(c) });
      button.setAttribute('aria-description', 'Sortable');
      const cell = el('th', { scope: 'col', className: c.right ? 'r' : '' }, button);
      if (c.hint) cell.title = c.hint;
      cell.style.width = `${(c.width / total) * 100}%`;
      return { key: c.key, cell };
    });
    const v = { ths, body: el('tbody'), name: el('h2'), rule: el('span', { className: 'rule' }), total: el('span', { className: 'total' }) };
    v.up = el('button', { type: 'button', onclick: () => this.#move(g.id, -1) }, arrow('M2 8l4-4 4 4'));
    v.down = el('button', { type: 'button', onclick: () => this.#move(g.id, 1) }, arrow('M2 4l4 4 4-4'));
    v.head = el('div', { className: 'head' }, v.name, v.rule, v.total, el('span', { className: 'moves' }, v.up, v.down));
    const scroll = el('div', { className: 'scroll', tabIndex: 0 }, el('table', {}, el('thead', {}, el('tr', {}, ...ths.map((t) => t.cell))), v.body));
    scroll.setAttribute('role', 'region');
    scroll.setAttribute('aria-label', g.name || 'Torrents');
    v.section = el('section', { className: 'group' }, v.head, scroll);
    this.#groups.set(g.id, v);
    return v;
  }

  #move(id, by) {
    this.#on.move(id, by);
    const v = this.#groups.get(id), used = by < 0 ? v.up : v.down;
    (used.disabled ? (by < 0 ? v.down : v.up) : used).focus();
  }

  #updateHead(v, g, { rules, headers, first, last }) {
    v.head.hidden = !headers;
    if (!headers) return;
    setText(v.name, g.name);
    setText(v.rule, g.rule ? ruleText(rules[g.rule]) : '');
    const sum = (k) => g.rows.reduce((n, r) => n + (r.t[k] || 0), 0);
    const up = g.rows.every((r) => r.stopped) ? 'paused' : `up ${speed(sum('upspeed'))}`;
    setText(v.total, `${count(g.rows.length, 'torrent')}, ${size(sum('size'), true)}, ${size(sum('uploaded'), true)} uploaded, ${up}`);
    v.up.disabled = first;
    v.down.disabled = last;
    v.up.setAttribute('aria-label', `Move ${g.name} up`);
    v.down.setAttribute('aria-label', `Move ${g.name} down`);
  }
}
