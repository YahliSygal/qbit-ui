// The panel at the bottom: everything about one torrent.
import * as api from './api.js';
import * as cmd from './commands.js';
import { el, setText, attr, arrange } from './dom.js';
import { overview, trackerRows, limitText } from './facts.js';
import { isSeeder } from './tracker.js';
import { DEFAULT_RULES as rules } from './rules.js';
import { size, speed } from './format.js';

const TABS = [['overview', 'Overview'], ['files', 'Files'], ['trackers', 'Trackers'], ['peers', 'Peers'], ['limits', 'Limits']];
const PRIORITY = [[0, 'Skip'], [1, 'Normal'], [6, 'High'], [7, 'Maximum']];
const LOAD = { overview: api.properties, files: api.files, trackers: api.trackers, peers: api.peers };
const MIN = 170;

// A small table that keeps its rows. columns: [title, width %, right?]. make(item) gives the cells' elements or nothing for text.
class Grid {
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

const GRID = {
  files: (hash) => new Grid([['File', 62], ['Size', 10, true], ['Done', 8, true], ['Priority', 12], ['', 8]], {
    key: (f) => f.index,
    cells: (f) => [f.name, size(f.size), `${Math.floor(f.progress * 100)}%`],
    make: (tr, item) => {
      const select = attr(el('select', {}, ...PRIORITY.map(([value, textContent]) => el('option', { value, textContent }))), { 'aria-label': 'Priority' });
      select.addEventListener('change', () => cmd.filePriority(hash(), item().index, select.value));
      tr.children[3].append(select);
      tr.children[4].append(el('button', { type: 'button', className: 'link', textContent: 'Rename', onclick: () => cmd.renameFile(hash(), item().name) }));
      return { update: (f) => { if (document.activeElement !== select) select.value = PRIORITY.some(([v]) => v === f.priority) ? f.priority : 1; } };
    },
  }),
  trackers: () => new Grid([['Tracker', 34], ['Status', 14], ['Seeds', 9, true], ['Peers', 9, true], ['Downloaded', 11, true], ['Message', 23]], {
    key: (x) => x.key,
    cells: (x) => [x.name, [x.status, x.tone], x.seeds, x.peers, x.downloaded, [x.message, x.message === 'None' ? 'quiet' : '']],
  }),
  peers: () => new Grid([['Address', 26], ['Client', 24], ['Has', 9, true], ['Down', 11, true], ['Up', 11, true], ['Uploaded', 11, true], ['', 8]], {
    key: (p) => p.key,
    cells: (p) => [p.ip, p.client || 'Unknown', `${Math.floor(p.progress * 100)}%`, [speed(p.dl_speed), p.dl_speed ? '' : 'quiet'], [speed(p.up_speed), p.up_speed ? '' : 'quiet'], size(p.uploaded)],
    make: (tr, item) => { tr.children[6].append(el('button', { type: 'button', className: 'link', textContent: 'Ban', onclick: () => cmd.ban(item().key) })); },
  }),
};

export class Details {
  #hash = ''; #tab = 'overview'; #row = null; #targets = () => []; #root; #content; #view = null; #height; #loadedFor = '';

  // on: { resized(height), closed(), refresh() }. targets(): the torrents the Limits tab works on.
  constructor(root, height, targets, on) {
    this.#root = root; this.#targets = targets; this.on = on;
    this.title = attr(el('h2'), { dir: 'auto' });
    this.tabs = Object.fromEntries(TABS.map(([id, textContent]) => [id, el('button', { type: 'button', textContent, onclick: () => this.open(this.#hash, id) })]));
    const one = (f) => () => this.#row && f([this.#row]);
    const button = (textContent, run, cls = '') => el('button', { type: 'button', className: `btn ${cls}`, textContent, onclick: run });
    const grip = attr(el('div', { className: 'grip', tabIndex: 0 }), { role: 'separator', 'aria-orientation': 'horizontal', 'aria-label': 'Resize the details' });
    grip.addEventListener('pointerdown', (e) => { grip.setPointerCapture(e.pointerId); e.preventDefault(); });
    grip.addEventListener('pointermove', (e) => { if (grip.hasPointerCapture(e.pointerId)) this.#resize(innerHeight - e.clientY); });
    grip.addEventListener('pointerup', () => this.on.resized(this.#height));
    grip.addEventListener('keydown', (e) => {
      const by = { ArrowUp: 30, ArrowDown: -30 }[e.key];
      if (by) { e.preventDefault(); this.#resize(this.#height + by); this.on.resized(this.#height); }
    });
    this.#content = el('div', { className: 'content', tabIndex: -1 });
    root.append(grip, el('div', { className: 'bar-top' }, this.title, attr(el('div', { className: 'tabs' }, ...Object.values(this.tabs)), { role: 'group', 'aria-label': 'Details' }),
      el('div', { className: 'acts' }, button('Reannounce', one(cmd.reannounce)), button('Recheck', one(cmd.recheck)), button('Delete', one(cmd.remove), 'red'),
        attr(button('×', () => this.close(), 'x'), { 'aria-label': 'Close the details' }))), this.#content);
    this.#height = height;
    addEventListener('resize', () => !root.hidden && this.#resize(this.#height));
  }

  get hash() { return this.#hash; }

  #resize(h) {
    this.#height = Math.round(Math.max(MIN, Math.min(h, innerHeight * 0.8)));
    document.documentElement.style.setProperty('--panel', this.#root.hidden ? '0px' : `${this.#height}px`);
  }

  open(hash, tab = this.#tab) {
    if (hash === this.#hash && tab === this.#tab && !this.#root.hidden) return;
    this.#hash = hash; this.#tab = tab; this.#view = null; this.#loadedFor = '';
    this.#root.hidden = false;
    this.#resize(this.#height);
    this.#content.replaceChildren(el('p', { className: 'sub', textContent: 'Loading' }));
    this.on.refresh();
  }
  close() {
    this.#hash = ''; this.#row = null; this.#root.hidden = true;
    this.#resize(this.#height);
    this.on.closed();
  }

  // The list changed: new speeds, a new name, or the torrent is gone.
  update(row) {
    if (!this.#hash) return;
    if (!row) return this.close();
    this.#row = row;
    setText(this.title, row.t.name);
    this.title.title = row.t.name;
    for (const [id, b] of Object.entries(this.tabs)) b.setAttribute('aria-pressed', id === this.#tab);
    if (this.#tab === 'limits') this.#limits();
  }

  // Asks for the open tab's data, and only that.
  async load() {
    const hash = this.#hash, tab = this.#tab;
    if (!hash || !LOAD[tab]) return;
    let data;
    try { data = await LOAD[tab](hash); } catch (e) { if (e instanceof api.Refused && e.status === 404) return; throw e; }
    if (hash !== this.#hash || tab !== this.#tab || !this.#row) return; // something else was opened meanwhile
    if (tab === 'overview') return this.#overview(data);
    const t = this.#row.t;
    const items = tab === 'files' ? data : tab === 'trackers' ? trackerRows(data, t.private === true)
      : Object.entries(data.peers || {}).map(([key, p]) => ({ key, ...p })).sort((a, b) => b.up_speed - a.up_speed || b.dl_speed - a.dl_speed || (a.key < b.key ? -1 : 1));
    if (!this.#view) { this.#view = GRID[tab](() => this.#hash); this.#empty = el('p', { className: 'sub' }); this.#content.replaceChildren(this.#view.node, this.#empty); }
    this.#view.show(items);
    this.#view.node.hidden = !items.length;
    setText(this.#empty, items.length ? '' : { files: "The file list isn't here yet.", trackers: 'No trackers.', peers: 'Not connected to anyone.' }[tab]);
  }
  #empty = null;

  #overview(p) {
    const { t } = this.#row, facts = overview(this.#row, p, rules);
    const foot = [['Saved in', t.save_path], ['Category', t.category || 'None'], ['Tags', t.tags.join(', ') || 'None']], names = facts.map(([k]) => k).join();
    if (this.#loadedFor !== names) {
      this.#loadedFor = names;
      const pair = (k) => el('div', {}, el('div', { className: 'k', textContent: k }), el('div', { className: 'v' }));
      this.#content.replaceChildren(el('div', { className: 'facts' }, ...facts.map(([k]) => pair(k))), el('div', { className: 'foot' }, ...foot.map(([k]) => el('span', {}, el('span', { className: 'k', textContent: `${k} ` }), el('span')))));
    }
    facts.forEach(([, v], i) => setText(this.#content.firstChild.children[i].lastChild, v));
    foot.forEach(([, v], i) => setText(this.#content.lastChild.children[i].lastChild, v));
  }

  // Redrawn when something changed in qBittorrent, but never under his hands.
  #limits() {
    const rows = this.#targets(), { t } = this.#row;
    const key = JSON.stringify([rows.map((r) => r.t.hash), t.dl_limit, t.up_limit, t.ratio_limit, t.seeding_time_limit, t.force_start, t.seq_dl, t.super_seeding, this.#row.stopped, this.#row.complete]);
    if (this.#loadedFor === key) return;
    if (this.#view?.dirty?.() && this.#view.for === this.#hash) return;
    this.#loadedFor = key;

    const save = el('button', { type: 'submit', className: 'btn main', textContent: 'Save limits', disabled: true });
    const field = (label, ...inputs) => { const note = el('small'); return { note, node: el('label', {}, el('span', { className: 'k', textContent: label }), el('span', { className: 'ins' }, ...inputs), note) }; };
    const rate = (label, now) => {
      const was = String(now > 0 ? Math.round(now / 1024) : 0), input = el('input', { value: was, inputMode: 'numeric' }), f = field(label, input);
      const ok = () => /^\d+$/.test(input.value.trim());
      const note = () => setText(f.note, limitText(input.value));
      input.addEventListener('input', note);
      note();
      return { node: f.node, ok, value: () => (input.value.trim() === was ? undefined : Number(input.value) * 1024) };
    };
    const limit = (label, now, unit, per) => {
      const mode = el('select', {}, ...[['-2', 'As in Settings'], ['-1', 'Never'], ['at', unit]].map(([value, textContent]) => el('option', { value, textContent })));
      const input = attr(el('input', { inputMode: 'decimal', value: now >= 0 ? String(now / per) : '' }), { 'aria-label': `${label}, ${unit}` });
      mode.value = now >= 0 ? 'at' : String(now);
      const show = () => (input.hidden = mode.value !== 'at');
      mode.addEventListener('change', () => { show(); if (!input.hidden) input.focus(); });
      show();
      const read = () => (mode.value === 'at' ? Number(input.value) * per : Number(mode.value));
      return { node: field(label, mode, input).node, ok: () => mode.value !== 'at' || (/^\d+(\.\d+)?$/.test(input.value.trim()) && (per === 1 || Number.isInteger(Math.round(read())))), value: () => (read() === now ? undefined : per === 1 ? read() : Math.round(read())) };
    };
    const down = rate('Download limit, KiB/s', t.dl_limit), up = rate('Upload limit, KiB/s', t.up_limit);
    const ratio = limit('Stop at ratio', t.ratio_limit, 'At ratio', 1), time = limit('Stop after seeding', t.seeding_time_limit, 'After hours', 60), all = [down, up, ratio, time];
    const changed = () => all.some((f) => !f.ok() || f.value() !== undefined);

    const toggle = (label, checked, run, note, off) => {
      const input = el('input', { type: 'checkbox', checked, disabled: !!off });
      input.addEventListener('change', async () => { input.disabled = true; this.#loadedFor = ''; await run(this.#targets(), input.checked); this.#loadedFor = ''; });
      return el('label', { className: 'tick' }, input, el('span', {}, label, el('small', { textContent: off || note || '' })));
    };
    const forced = t.force_start;
    const form = el('form', { className: 'limits' }, el('div', { className: 'facts' }, ...all.map((f) => f.node)),
      el('div', { className: 'toggles' },
        toggle('Force start', forced, cmd.force, this.#row.stopped ? 'Also starts it' : '', forced && isSeeder(t) ? 'On, set by the seeder' : forced && this.#row.stopped ? 'Start it first' : ''),
        toggle('Download in order', t.seq_dl, cmd.inOrder, '', this.#row.complete ? "It's already downloaded" : ''),
        toggle('Super seeding', t.super_seeding, cmd.superSeeding, "Only helps when you're the first one seeding it.")),
      el('div', { className: 'answers' }, el('span', { className: 'k', textContent: rows.length > 1 ? `Changes here go to all ${rows.length} selected torrents.` : '' }), save));
    const check = () => (save.disabled = !(all.every((f) => f.ok()) && all.some((f) => f.value() !== undefined)));
    form.addEventListener('input', check);
    form.addEventListener('change', check);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const share = {};
      if (ratio.value() !== undefined) share.ratioLimit = ratio.value();
      if (time.value() !== undefined) share.seedingTimeLimit = time.value();
      save.disabled = true;
      if (await cmd.limits(this.#targets(), { down: down.value(), up: up.value(), share: Object.keys(share).length ? share : undefined })) { this.#view = null; this.#loadedFor = ''; } else check();
    });
    this.#view = { dirty: changed, for: this.#hash };
    this.#content.replaceChildren(form);
  }
}
