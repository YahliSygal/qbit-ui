// The HeBits seeder page: how full it is, and the two pools.
import { el, setText } from './dom.js';
import { Grid } from './grid.js';
import { seederStats, seederStatus, ofText } from './seeder.js';
import { size, speed, ratio, count } from './format.js';

const FEW = 4; // rows before "Show all"

function pool(name, title, last, redraw) {
  const fill = el('div'), of = el('span'), line = el('p', { className: 'pool-line' });
  const grid = new Grid([[title, 45], ['Size', 15, true], [last.label, 15, true], ['HeBits', 25]], {
    key: (r) => r.t.hash,
    cells: (r) => [r.t.name, size(r.t.size), last.text(r), seederStatus(r)],
  });
  const more = el('button', { type: 'button', className: 'more', onclick: () => { p.open = !p.open; redraw(); } });
  const node = el('section', { className: `group pool ${name}` }, el('div', { className: 'pool-head' }, el('div', { className: 'pool-top' }, el('h2', { textContent: name === 'ratio' ? 'Ratio' : 'Points' }), of), el('div', { className: 'bar' }, fill), line),
    el('div', { className: 'scroll' }, grid.node), more);
  const p = { node, open: false, show(d, selected) {
    setText(of, ofText(d.size, d.share));
    fill.style.width = `${d.share ? Math.min(100, (d.size / d.share) * 100) : 0}%`;
    setText(line, `${count(d.rows.length, 'torrent')}, ${d.finished} finished. Uploaded ${size(d.uploaded, true)} so far.`);
    const rows = p.open ? d.rows : d.rows.slice(0, FEW);
    grid.show(rows);
    for (const tr of grid.body.rows) { if (!tr.hasAttribute('tabindex')) tr.tabIndex = -1; tr.hash = tr.item.t.hash; tr.classList.toggle('sel', selected.has(tr.hash)); }
    grid.node.hidden = !rows.length;
    more.hidden = d.rows.length <= FEW;
    setText(more, p.open ? 'Show fewer' : `Show all ${d.rows.length}`);
    return rows.map((r) => r.t.hash);
  } };
  return p;
}

export class SeederPage {
  hashes = []; // the torrents on the page, in order

  constructor(root, redraw) {
    const stat = (label) => { const value = el('div', { className: 'big' }), note = el('div', { className: 'note', textContent: label }); return { value, note, node: el('div', {}, value, note) }; };
    this.stats = { held: stat('held'), count: stat('torrents'), finished: stat('finished on HeBits'), owing: stat('still owe seeding time'), up: stat('uploading now') };
    this.parts = Object.fromEntries([['ratio', 'Ratio'], ['points', 'Points'], ['unsorted', 'Not sorted yet'], ['unused', 'Unused']].map(([id, label]) => {
      const amount = el('span', { className: 'quiet' });
      return [id, { label, amount, bar: el('div', { className: id }), legend: el('span', {}, el('i', { className: id }), `${label} `, amount) }];
    }));
    this.space = el('div', { className: 'space-bar' }, ...Object.values(this.parts).map((p) => p.bar));
    this.space.setAttribute('role', 'img');
    this.unsorted = el('p', { className: 'sub' });
    this.ratio = pool('ratio', 'Most uploaded', { label: 'Ratio', text: (r) => ratio(r.t.ratio) }, redraw);
    this.points = pool('points', 'Fewest seeders', { label: 'Seeders', text: (r) => String(Math.max(0, r.t.num_complete || 0)) }, redraw);
    const space = el('section', { className: 'group space' }, el('div', { className: 'stats-row' }, ...Object.values(this.stats).map((s) => s.node)), this.space, el('div', { className: 'legend' }, ...Object.values(this.parts).map((p) => p.legend)), this.unsorted);
    space.setAttribute('aria-label', 'Space');
    root.append(el('h1', { textContent: 'HeBits seeder' }), el('p', { className: 'sub', textContent: 'The script adds and removes these by itself. If you pause a finished one, it starts it again within 5 minutes.' }), space, el('div', { className: 'pools' }, this.ratio.node, this.points.node));
  }

  rowOf(hash) { return [this.ratio, this.points].flatMap((p) => [...p.node.querySelectorAll('tbody tr')]).find((tr) => tr.hash === hash); }

  // Returns the hashes on the page.
  show(all, total, selected) {
    const s = seederStats(all, total), set = (k, text) => setText(this.stats[k].value, text);
    set('held', size(s.held, true)); setText(this.stats.held.note, `held, out of ${size(s.total, true)}`);
    set('count', String(s.count)); set('finished', String(s.finished)); set('owing', String(s.owing)); set('up', speed(s.upspeed));
    const amounts = { ratio: s.ratio.size, points: s.points.size, unsorted: s.unsorted.size, unused: s.unused };
    for (const [id, p] of Object.entries(this.parts)) {
      p.bar.style.flex = `${amounts[id] / 1e9} 1 0`;
      p.bar.hidden = !amounts[id];
      p.legend.hidden = id === 'unsorted' && !s.unsorted.rows.length;
      setText(p.amount, size(amounts[id], true));
    }
    const label = Object.entries(this.parts).filter(([id]) => amounts[id]).map(([id, p]) => `${p.label} ${size(amounts[id], true)}`).join(', ');
    if (this.space.ariaLabel !== label) this.space.ariaLabel = label;
    this.unsorted.hidden = !s.unsorted.rows.length;
    setText(this.unsorted, `${s.unsorted.rows.length} not sorted yet`);
    return (this.hashes = [...this.ratio.show(s.ratio, selected), ...this.points.show(s.points, selected)]);
  }
}
