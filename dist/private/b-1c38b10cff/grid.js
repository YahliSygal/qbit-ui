import { el, setText, arrange } from './dom.js';

// A small table that keeps its rows. columns: [title, width %, right?]. make(item) gives the cells' elements or nothing for text.
export class Grid {
  constructor(columns, { key, cells, make }) {
    this.rows = new Map();
    Object.assign(this, { key, cells, make });
    this.body = el('tbody');
    const heads = columns.map(([textContent, width, right]) => { const th = el('th', { scope: 'col', textContent, className: right ? 'r' : '' }); th.style.width = `${width}%`; return th; });
    this.right = columns.map((c) => c[2]);
    this.node = el('table', { className: 'mini' }, el('thead', {}, el('tr', {}, ...heads)), this.body);
  }
  show(items) {
    const live = new Set();
    arrange(this.body, items.map((item) => {
      const key = this.key(item);
      live.add(key);
      let tr = this.rows.get(key);
      if (!tr) {
        tr = el('tr', {}, ...this.right.map((right, i) => el(i ? 'td' : 'th', { className: right ? 'r' : '', dir: i ? '' : 'auto' })));
        tr.extra = this.make?.(tr, () => tr.item) || {};
        this.rows.set(key, tr);
      }
      tr.item = item;
      this.cells(item).forEach((c, i) => {
        if (c === undefined) return;
        const [text, cls] = Array.isArray(c) ? c : [c];
        setText(tr.children[i], text);
        if (i === 0 || text.length > 20) tr.children[i].title = text;
        if (cls !== undefined) tr.children[i].className = `${this.right[i] ? 'r ' : ''}${cls}`.trim();
      });
      tr.extra.update?.(item);
      return tr;
    }));
    for (const k of this.rows.keys()) if (!live.has(k)) this.rows.delete(k);
  }
}
