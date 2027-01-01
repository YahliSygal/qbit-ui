// Settings. Everything typed is a draft until "Save changes".
import * as api from './api.js';
import { prefs } from './state.js';
import { el, attr, setText } from './dom.js';
import { ask, askText, para, say } from './dialogs.js';
import { run, reannounce } from './commands.js';
import { parse, payload, risks, advancedFields, notTaken, labelOf, categoryForm, orderFromNames, namesFromOrder, DAYS } from './settings.js';
import { COLUMN } from './columns.js';
import { COLUMNS } from './prefs.js';
import { DEFAULT_RULES } from './rules.js';
import { limitText, redact } from './facts.js';
import { hostOf } from './tracker.js';
import { date } from './format.js';

const CHECKED_WITH = 'v5.1.0';
const SECTIONS = [['trackers', 'Tracker rules'], ['look', 'Table and layout'], ['speed', 'Speed'], ['downloads', 'Downloads'], ['queue', 'Queue'], ['connection', 'Connection'], ['access', 'Web access'], ['advanced', 'Advanced']];
const HERE = 'These are kept in this browser only.';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const card = (title, ...body) => el('section', { className: 'card' }, el('h2', { textContent: title }), ...body);
const button = (textContent, onclick, cls = '') => el('button', { type: 'button', className: `btn ${cls}`, textContent, onclick });
const row = (label, control, small = '') => el('div', { className: 'row' }, el('span', {}, label, small ? el('small', { textContent: small }) : ''), control);

export class SettingsPage {
  #qb = null; #section = 'trackers'; #draft = { qb: {}, ui: {} }; #typed = {}; #errors = {}; #locked = 'locked'; #find = ''; #version = '';

  // on: { categories(), groups(), running(), applied() }
  constructor(root, on) {
    this.on = on;
    this.save = button('Save changes', () => this.#save(), 'main');
    this.nav = Object.fromEntries(SECTIONS.map(([id, textContent]) => [id, el('button', { type: 'button', className: 'side', textContent, onclick: () => this.#show(id) })]));
    this.body = el('div', { className: 'cards' });
    this.about = el('p', { className: 'sub' });
    root.append(
      el('div', { className: 'title' }, el('h1', { textContent: 'Settings' }), el('div', { className: 'acts' }, button('Switch to the normal UI', () => this.#normalUi()), this.save)),
      el('div', { className: 'settings' }, attr(el('nav', {}, ...Object.values(this.nav), this.about), { 'aria-label': 'Settings sections' }), this.body));
  }

  get dirty() { return Object.keys(this.#draft.qb).length + Object.keys(this.#draft.ui).length + Object.keys(this.#errors).length > 0; }

  #forget() { this.#draft = { qb: {}, ui: {} }; this.#typed = {}; this.#errors = {}; this.#locked = 'locked'; }

  async leave() {
    const yes = await ask({ title: 'Leave without saving?', body: [para("What you changed here isn't saved yet.")], ok: 'Leave', cancel: 'Stay here', danger: true, focus: 'cancel' });
    if (yes) this.#forget();
    return yes;
  }

  async open() {
    this.#forget();
    this.#qb = null;
    this.#show(this.#section);
    await this.#load();
    this.#show(this.#section);
  }
  async #load() {
    try {
      this.#qb = await api.preferences();
      this.#version = (await api.version()).trim();
    } catch { say("Can't read qBittorrent's settings right now.", true); }
    setText(this.about, this.#version ? `qBittorrent ${this.#version}` + (this.#version === CHECKED_WITH ? '' : `. This page was checked with ${CHECKED_WITH}, so look twice.`) : '');
    this.about.classList.toggle('amber', !!this.#version && this.#version !== CHECKED_WITH);
  }

  #show(id) {
    this.#section = id;
    for (const [k, b] of Object.entries(this.nav)) b.setAttribute('aria-pressed', k === id);
    const needsQb = !['trackers', 'look'].includes(id);
    this.body.replaceChildren(...(needsQb && !this.#qb ? [el('p', { className: 'sub', textContent: 'Loading' }), button('Try again', () => this.open())] : this[`_${id}`]()));
    this.#check();
  }

  // --- the draft

  #base(src, key) { return src === 'qb' ? this.#qb[key] : prefs[key]; }
  #value(src, key) { return key in this.#draft[src] ? this.#draft[src][key] : this.#base(src, key); }
  #set(src, key, value) {
    if (same(value, this.#base(src, key))) delete this.#draft[src][key];
    else this.#draft[src][key] = value;
    this.#check();
  }
  #check() { this.save.disabled = !this.dirty || Object.keys(this.#errors).length > 0; }

  // --- one setting

  // live(text) gives the line under the name while typing. was: also show the old value.
  #field(src, key, label, { type = 'text', hint = '', live, options, wide, was, read } = {}) {
    const id = `${src}.${key}`, v = this.#value(src, key), note = el('small');
    let input;
    const say = () => {
      const error = this.#errors[id], changed = key in this.#draft[src];
      const old = was && changed ? `Was: ${type === 'password' ? 'hidden' : options ? options.find(([o]) => o === this.#base(src, key))?.[1] : type === 'bool' ? (this.#base(src, key) ? 'on' : 'off') : this.#base(src, key) === '' ? 'empty' : this.#base(src, key)}` : '';
      setText(note, error || [old, live ? live(input.value) : hint].filter(Boolean).join('. '));
      note.className = error ? 'red' : old ? 'amber' : '';
    };
    const typed = () => {
      const r = read ? read(input.value) : parse(type, input.value);
      if (r.error) { this.#errors[id] = r.error; this.#typed[id] = input.value; delete this.#draft[src][key]; } else { delete this.#errors[id]; delete this.#typed[id]; this.#set(src, key, r.value); }
      this.#check();
      say();
    };
    if (type === 'bool') {
      input = el('input', { type: 'checkbox', checked: !!v });
      input.addEventListener('change', () => { this.#set(src, key, input.checked); say(); });
    } else if (type === 'select') {
      input = el('select', { className: 'in' }, ...options.map(([o, textContent]) => el('option', { textContent, selected: o === v })));
      input.addEventListener('change', () => { this.#set(src, key, options[input.selectedIndex][0]); say(); });
    } else {
      const text = this.#typed[id] ?? (type === 'fixed' ? (v && typeof v === 'object' ? JSON.stringify(v) : String(v ?? '')) : type === 'rate' ? String(Math.round(Math.max(0, v) / 1024)) : String(v ?? ''));
      input = type === 'lines' ? el('textarea', { className: 'in wide', rows: 3, value: text, spellcheck: false })
        : el('input', { className: `in${wide || type === 'text' || type === 'fixed' || type === 'password' ? ' wide' : ''}`, type: type === 'password' ? 'password' : 'text', value: text, spellcheck: false, autocomplete: type === 'password' ? 'new-password' : 'off', inputMode: ['number', 'rate', 'port'].includes(type) ? 'numeric' : 'text', disabled: type === 'fixed' });
      input.addEventListener('input', typed);
    }
    say();
    const node = el('label', { className: 'row' }, el('span', {}, label, note), input);
    return node;
  }
  #qbField(key, label, options) { return this.#field('qb', key, label, options); }

  // --- the sections

  _trackers() {
    const rules = this.#value('ui', 'rules'), editing = this.#locked === 'editing', top = [];
    if (this.#locked === 'locked') top.push(row(el('span', { className: 'quiet', textContent: 'Locked, because trackers rarely change their rules.' }), button('Change rules', () => this.#lock('asking'))));
    if (this.#locked === 'asking') {
      const keep = button('Keep them as they are', () => this.#lock('locked'), 'main');
      top.push(attr(el('div', { className: 'sure' }, el('b', { id: 'sure', textContent: 'Are you sure you want to change these?' }), el('p', { textContent: "If a number here is lower than the tracker's real rule, a torrent can show as done while it still owes time." }),
        el('div', { className: 'acts' }, keep, button('Yes, let me edit', () => this.#lock('editing')))), { role: 'alertdialog', 'aria-labelledby': 'sure' }));
      queueMicrotask(() => keep.focus());
    }
    if (editing) top.push(row(el('span', { className: 'amber', textContent: "You're editing the rules." }), button('Lock again', () => this.#lock('locked'))));

    const NAMES = { hebits: 'HeBits', speedapp: 'SpeedApp', public: 'Public' };
    const cell = (id, name, k, label) => {
      const where = `ui.rules.${id}.${k}`, input = attr(el('input', { className: 'in', inputMode: 'decimal', disabled: !editing, value: this.#typed[where] ?? String(rules[id][k]) }), { 'aria-label': `${name} ${label}` });
      const mark = () => attr(input, { 'aria-invalid': where in this.#errors });
      input.addEventListener('input', () => {
        const r = parse('decimal', input.value), bad = r.error || r.value < 0 || (k === 'ratio' && r.value === 0);
        if (bad) { this.#errors[where] = 'bad'; this.#typed[where] = input.value; } else {
          delete this.#errors[where]; delete this.#typed[where];
          const now = this.#value('ui', 'rules'), next = { ...now[id], [k]: r.value };
          if (k === 'hours' && id !== 'hebits') next.packHours = r.value;
          this.#set('ui', 'rules', { ...now, [id]: next });
        }
        mark();
        this.#check();
      });
      mark();
      return el('td', {}, input);
    };
    const line = (id) => {
      const name = NAMES[id] || rules[id].name, custom = !NAMES[id];
      const head = el('th', { scope: 'row' }, name);
      if (custom) head.append(el('small', { textContent: rules[id].host }));
      if (custom && editing) head.append(el('button', { type: 'button', className: 'link', textContent: 'Remove', onclick: () => { const { [id]: _, ...rest } = this.#value('ui', 'rules'); this.#clean(id); this.#set('ui', 'rules', rest); this.#show('trackers'); } }));
      return el('tr', {}, head, cell(id, name, 'hours', 'hours'), id === 'hebits' ? cell(id, name, 'packHours', 'pack hours') : el('td', { className: 'quiet', textContent: 'The same' }), cell(id, name, 'ratio', 'ratio'), cell(id, name, 'margin', 'margin'));
    };
    const heads = [['Tracker', 22], ['Hours', 19], ['Hours for packs', 19], ['Or ratio', 19], ['Extra margin, hours', 21]].map(([textContent, w]) => { const th = el('th', { scope: 'col', textContent }); th.style.width = `${w}%`; return th; });
    const table = el('div', { className: 'scroll' }, el('table', { className: 'rules' }, el('thead', {}, el('tr', {}, ...heads)), el('tbody', {}, ...Object.keys(rules).map(line))));
    const more = editing ? [el('div', { className: 'acts pad' }, button('Add a tracker', () => this.#addTracker()), button('Back to defaults', () => {
      const own = Object.entries(this.#value('ui', 'rules')).filter(([id]) => !NAMES[id]);
      for (const id of Object.keys(NAMES)) this.#clean(id);
      this.#set('ui', 'rules', { ...DEFAULT_RULES, ...Object.fromEntries(own) });
      this.#show('trackers');
    }))] : [];
    return [
      card('When a torrent is done seeding', para('Whichever comes first, the time or the ratio. This only changes what you see here. Sonarr, Radarr and the seeder keep their own rules.', 'note'), ...top, table, ...more),
      card('HeBits', this.#field('ui', 'packTag', 'Tag that marks a pack', { hint: "On the seeder's torrents. Everything else from HeBits counts as a pack.", read: (s) => (s.trim() && !s.includes(',') ? { value: s.trim() } : { error: 'Type one tag' }) }),
        this.#field('ui', 'seederSize', 'Seeder size, GB', { type: 'number', hint: "Used for the bars on the seeder page. Match it to the script's own size.", read: (s) => (/^\d+$/.test(s.trim()) && Number(s) > 0 && Number(s) <= 1e6 ? { value: Number(s) } : { error: 'Type a whole number' }) })),
      para(HERE, 'note'),
    ];
  }
  #clean(id) { for (const m of [this.#errors, this.#typed]) for (const k of Object.keys(m)) if (k.startsWith(`ui.rules.${id}.`)) delete m[k]; }
  #lock(to) { this.#locked = to; this.#show('trackers'); }
  async #addTracker() {
    const name = el('input', { spellcheck: false }), host = el('input', { spellcheck: false, placeholder: 'tracker.example.org' }), problem = attr(para('', 'problem'), { role: 'alert' });
    const clean = () => hostOf(host.value.includes('://') ? host.value.trim() : `x://${host.value.trim()}`);
    const rules = this.#value('ui', 'rules');
    const yes = await ask({ title: 'Add a tracker', ok: 'Add', focus: name, body: [el('label', { className: 'field' }, 'Name', name), el('label', { className: 'field' }, "Its address, from a torrent's Trackers tab", host), problem], check: () => {
      const h = clean(), bad = !name.value.trim() ? 'Type a name.' : !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h) ? 'Type an address like tracker.example.org.' : `custom:${h}` in rules ? 'That one is there already.' : '';
      problem.textContent = bad;
      return !bad;
    } });
    if (!yes) return;
    this.#set('ui', 'rules', { ...rules, [`custom:${clean()}`]: { name: name.value.trim(), host: clean(), hours: 72, packHours: 72, ratio: 1, margin: 0 } });
    this.#show('trackers');
  }

  _look() {
    const ids = this.on.groups(), rules = prefs.rules, columns = this.#value('ui', 'columns');
    const order = this.#value('ui', 'order'), id = 'ui.order';
    const names = el('input', { className: 'in wide', spellcheck: false, value: this.#typed[id] ?? namesFromOrder(order.tracker.filter((x) => ids.includes(x)), rules) }), note = el('small');
    const tell = () => { setText(note, this.#errors[id] || ''); note.className = 'red'; };
    names.addEventListener('input', () => {
      const r = orderFromNames(names.value, ids, rules);
      if (r.error) { this.#errors[id] = r.error; this.#typed[id] = names.value; } else { delete this.#errors[id]; delete this.#typed[id]; this.#set('ui', 'order', { ...prefs.order, tracker: same(r.value, ids) ? prefs.order.tracker : r.value }); }
      tell();
      this.#check();
    });
    tell();
    const box = (key) => {
      const input = el('input', { type: 'checkbox', checked: columns.includes(key) });
      input.addEventListener('change', () => this.#set('ui', 'columns', COLUMNS.filter((c) => (c === key ? input.checked : this.#value('ui', 'columns').includes(c)))));
      return el('label', { className: 'row' }, COLUMN[key].label, input);
    };
    return [
      card('Table and layout', this.#field('ui', 'groupBy', 'Group torrents by', { type: 'select', options: [['tracker', 'Tracker'], ['category', 'Category'], ['none', 'None']] }),
        el('label', { className: 'row' }, el('span', {}, 'Order of the groups', note), names),
        this.#field('ui', 'rows', 'Row height', { type: 'select', options: [['compact', 'Compact'], ['roomy', 'Roomy']] }),
        this.#field('ui', 'theme', 'Theme', { type: 'select', options: [['dark', 'Dark'], ['light', 'Light'], ['system', 'Follow Windows']] }),
        this.#field('ui', 'refresh', 'Refresh every, seconds', { type: 'number', read: (s) => (/^\d+$/.test(s.trim()) && s >= 1 && s <= 60 ? { value: Number(s) } : { error: 'Type a number from 1 to 60' }) })),
      card('Columns', el('div', { className: 'checks' }, ...COLUMNS.map(box))),
      para(HERE, 'note'),
    ];
  }

  _speed() {
    const rate = (key, label) => this.#qbField(key, `${label}, KiB/s`, { type: 'rate', live: limitText });
    const slow = (key, label) => { const kib = String(Math.round(Math.max(0, this.#qb[key]) / 1024)); return row(`${label}, KiB/s`, el('input', { className: 'in', value: kib, disabled: true }), limitText(kib)); };
    const two = (n) => String(n).padStart(2, '0');
    const time = (which, label) => {
      const h = `schedule_${which}_hour`, m = `schedule_${which}_min`, input = attr(el('input', { type: 'time', className: 'in', value: `${two(this.#value('qb', h))}:${two(this.#value('qb', m))}` }), { 'aria-label': label });
      input.addEventListener('input', () => {
        if (!input.value) { this.#errors[h] = 'bad'; this.#check(); return; }
        delete this.#errors[h];
        const [hh, mm] = input.value.split(':').map(Number);
        this.#set('qb', h, hh);
        this.#set('qb', m, mm);
      });
      return input;
    };
    const day = this.#value('qb', 'scheduler_days'), days = attr(el('select', { className: 'in' }, ...DAYS.map(([v, textContent]) => el('option', { textContent, selected: v === day }))), { 'aria-label': 'Days' });
    days.addEventListener('change', () => this.#set('qb', 'scheduler_days', days.selectedIndex));
    return [
      card('Normal limits', rate('dl_limit', 'Download'), rate('up_limit', 'Upload')),
      card('Slow limits', para('Your Jellyfin script overwrites these two. Change them in scheduler.py instead.', 'note amber'), slow('alt_dl_limit', 'Download'), slow('alt_up_limit', 'Upload'),
        this.#qbField('scheduler_enabled', 'Use them on a schedule', { type: 'bool' }), row('When', el('span', { className: 'when' }, days, time('from', 'From'), 'to', time('to', 'To')))),
    ];
  }

  _downloads() {
    return [
      card('Downloads', this.#qbField('save_path', 'Default folder', { read: (s) => (s.trim() ? { value: s.trim() } : { error: 'Type a folder' }) }), this.#qbField('preallocate_all', 'Reserve disk space before downloading', { type: 'bool' }),
        this.#qbField('incomplete_files_ext', 'Mark unfinished files with .!qB', { type: 'bool' }), this.#qbField('delete_torrent_content_files', 'Tick "delete the files too" by default', { type: 'bool' })),
      card('Categories', ...this.on.categories().map((c) => row(c.name, button('Edit', () => this.#editCategory(c)), c.savePath || 'In the default folder'))),
    ];
  }
  async #editCategory(c) {
    const note = { 'hebits-seed': 'The seeder uses this folder. ', Sonarr: 'Sonarr uses this folder. ', Radarr: 'Radarr uses this folder. ' }[c.name] || '';
    const to = await askText({ title: `Folder of ${c.name}`, label: 'Folder, empty for the default one', value: c.savePath || '', must: false, note: `${note}If qBittorrent chooses folders automatically, it moves the files of this category there.` });
    if (to === null || to === (c.savePath || '')) return;
    if (await run(() => api.editCategory(categoryForm(c, to)), `Saved the folder of ${c.name}.`, "Couldn't save the folder.")) { c.savePath = to; if (this.#section === 'downloads') this.#show('downloads'); }
  }

  _queue() {
    const n = (key, label) => this.#qbField(key, label, { type: 'number', live: (s) => (s.trim() === '-1' ? 'No limit' : '') });
    return [card('Queue', this.#qbField('queueing_enabled', 'Limit how many run at once', { type: 'bool' }), n('max_active_downloads', 'Active downloads'), n('max_active_uploads', 'Active uploads'), n('max_active_torrents', 'Active torrents in total'),
      this.#qbField('dont_count_slow_torrents', "Don't count slow torrents", { type: 'bool' }))];
  }

  _connection() {
    const n = (key, label) => this.#qbField(key, label, { type: 'number', live: (s) => (s.trim() === '-1' ? 'No limit' : '') });
    return [card('Connection', this.#qbField('listen_port', 'Incoming port', { type: 'port', hint: 'Forwarded on your router' }), n('max_connec', 'Connections in total'), n('max_connec_per_torrent', 'Connections per torrent'), n('max_uploads', 'Upload slots in total'),
      n('max_uploads_per_torrent', 'Upload slots per torrent'), this.#qbField('dht', 'DHT', { type: 'bool' }))];
  }

  _access() {
    return [card('Web access', this.#qbField('web_ui_port', 'Port', { type: 'port' }), this.#qbField('bypass_local_auth', 'Skip the login on this server', { type: 'bool' }), this.#qbField('bypass_auth_subnet_whitelist_enabled', 'Skip the login for allowed addresses', { type: 'bool' }),
      row('Login', button('Change', () => this.#login()), 'Change the username or password'))];
  }
  async #login() {
    const user = el('input', { value: this.#qb.web_ui_username, autocomplete: 'off', spellcheck: false }), pass = el('input', { type: 'password', autocomplete: 'new-password' }), again = el('input', { type: 'password', autocomplete: 'new-password' });
    const problem = attr(para('', 'problem'), { role: 'alert' });
    const yes = await ask({ title: 'Change the login', ok: 'Change it', cancel: 'Keep it', danger: true, focus: user, body: [el('label', { className: 'field' }, 'Username', user), el('label', { className: 'field' }, 'New password, empty to keep the old one', pass), el('label', { className: 'field' }, 'New password again', again),
      para('Sonarr, Radarr, your scripts and the phone app may be using this login. Those stop working until you change it there too.', 'note'), problem], check: () => {
      const bad = user.value.trim().length < 3 ? 'The username needs at least 3 characters.' : pass.value && pass.value.length < 6 ? 'The password needs at least 6 characters.' : pass.value !== again.value ? "The two passwords aren't the same." : '';
      problem.textContent = bad;
      return !bad;
    } });
    if (!yes) return;
    const change = {};
    if (user.value.trim() !== this.#qb.web_ui_username) change.web_ui_username = user.value.trim();
    if (pass.value) change.web_ui_password = pass.value;
    if (Object.keys(change).length && await run(() => api.setPreferences(change), 'Changed the login.', "Couldn't change the login.")) if (change.web_ui_username) this.#qb.web_ui_username = change.web_ui_username;
  }

  _advanced() {
    const fields = advancedFields(this.#qb).map((f) => {
      const node = this.#qbField(f.key, f.label, { type: f.type, options: f.options, was: true });
      node.querySelector('span').append(el('small', { className: 'key', textContent: f.key }));
      return { node, text: ` ${f.label} ${f.key} ${f.key.replaceAll('_', ' ')}`.toLowerCase() };
    });
    const none = el('p', { className: 'sub', textContent: 'No setting like that.' });
    const find = attr(el('input', { type: 'search', className: 'in find', placeholder: 'Find a setting', value: this.#find }), { 'aria-label': 'Find a setting' });
    const filter = () => {
      this.#find = find.value;
      const words = find.value.toLowerCase().split(/\s+/).filter(Boolean);
      let n = 0;
      for (const f of fields) { f.node.hidden = !words.every((w) => f.text.includes(` ${w}`) || (w.includes('_') && f.text.includes(w))); n += !f.node.hidden; }
      none.hidden = n > 0;
    };
    find.addEventListener('input', filter);
    filter();
    const log = el('div');
    return [
      card('Advanced', para('Every other qBittorrent setting, for troubleshooting. Anything you change shows its old value until you save.', 'note'), el('div', { className: 'pad' }, find), ...fields.map((f) => f.node), none),
      card('Troubleshooting', row('qBittorrent log', button('Open log', () => this.#log(log))), log, row('Reannounce every torrent', button('Reannounce all', () => this.#reannounceAll()))),
    ];
  }
  async #log(place) {
    const LEVEL = { 1: ['Normal', ''], 2: ['Info', 'quiet'], 4: ['Warning', 'amber'], 8: ['Problem', 'red'] };
    let all = [];
    const pick = attr(el('select', { className: 'in' }, ...['Everything', 'Warnings and problems', 'Problems only'].map((textContent) => el('option', { textContent }))), { 'aria-label': 'Level' });
    const list = attr(el('div', { className: 'log', tabIndex: 0 }), { role: 'log', 'aria-label': 'qBittorrent log', 'aria-live': 'off' });
    const draw = () => {
      const least = [1, 4, 8][pick.selectedIndex], lines = all.filter((m) => m.type >= least).slice(-1000).reverse();
      list.replaceChildren(...lines.map((m) => el('div', { className: LEVEL[m.type]?.[1] || '' }, el('time', { textContent: date(m.timestamp) }), el('span', { textContent: redact(m.message), dir: 'auto' }))));
      if (!lines.length) list.append(el('div', { className: 'quiet', textContent: 'Nothing here.' }));
    };
    const load = async () => { try { all = await api.log({ normal: true, info: true, warning: true, critical: true, last_known_id: -1 }); draw(); } catch { say("Couldn't read the log.", true); } };
    pick.addEventListener('change', draw);
    place.replaceChildren(el('div', { className: 'acts pad' }, pick, button('Refresh', load), button('Close log', () => place.replaceChildren())), list);
    await load();
  }
  async #reannounceAll() {
    const rows = this.on.running();
    if (!rows.length) return say('Nothing is running.');
    if (await ask({ title: 'Reannounce every torrent?', body: [para(`This contacts the trackers of ${rows.length} running torrents at once. Trackers don't like that too often.`)], ok: 'Reannounce all' })) await reannounce(rows);
  }

  // --- the two buttons at the top

  async #save() {
    const changes = payload(this.#draft.qb, this.#qb || {}), ui = this.#draft.ui, warn = risks(this.#draft.qb);
    if (warn.length && !(await ask({ title: 'This can lock you out', body: [el('ul', {}, ...warn.map((textContent) => el('li', { textContent }))), para('If it goes wrong, you have to fix it on the server.')], ok: 'Save anyway', cancel: "Don't save", danger: true, focus: 'cancel' }))) return;
    this.save.disabled = true;
    let kept = [];
    if (Object.keys(changes).length) {
      const moved = ['web_ui_port', 'web_ui_address', 'use_https'].some((k) => k in changes);
      const ok = await run(async () => {
        await api.setPreferences(changes);
        if (moved) Object.assign(this.#qb, changes); // it may not answer here any more
        else { this.#qb = await api.preferences(); kept = notTaken(changes, this.#qb); }
      }, '', "Couldn't save.");
      if (!ok) return this.#check();
      if (moved) say(`Saved. If this page stops answering, open it at the new address${changes.web_ui_port ? `, port ${changes.web_ui_port}` : ''}.`);
    }
    if (Object.keys(ui).length) { Object.assign(prefs, structuredClone(ui)); this.on.applied(); }
    this.#forget();
    this.#show(this.#section);
    if (kept.length) say(`Saved, but qBittorrent kept its own value for: ${kept.map(labelOf).join(', ')}.`, true);
    else if (!('web_ui_port' in changes || 'web_ui_address' in changes || 'use_https' in changes)) say('Saved.');
  }

  async #normalUi() {
    const yes = await ask({ title: 'Switch to the normal UI?', body: [para("You'll get qBittorrent's own page, for everyone who opens it."), para('To come back: Options, Web UI, tick "Use alternative WebUI", save, and refresh.')], ok: 'Switch' });
    if (!yes) return;
    if (await run(() => api.setPreferences({ alternative_webui_enabled: false }), '', "Couldn't switch.")) { this.#forget(); location.replace(location.pathname); }
  }
}
