// The page: asks qBittorrent for news, and shows it.
import * as api from './api.js';
import { Store } from './store.js';
import { Groups } from './table.js';
import { el, setText } from './dom.js';
import { Details } from './details.js';
import { openMenu } from './menu.js';
import { torrentMenu } from './torrentmenu.js';
import * as cmd from './commands.js';
import { SeederPage } from './seederpage.js';
import { pausePlan, startPlan } from './actions.js';
import { COLUMN } from './columns.js';
import { prefs } from './state.js';
import { SettingsPage } from './settingspage.js';
import { needsTrackerLookup, hostOf } from './tracker.js';
import { derive, tabsOf, matches, compare, groupsOf, orderGroups, moveGroup, allTrackersFail, TABS } from './view.js';
import { savePrefs, COLUMNS } from './prefs.js';
import { size, speed, count } from './format.js';
import { say } from './dialogs.js';

const $ = (id) => document.getElementById(id);
const store = new Store();
const rows = new Map(); // hash: the torrent with everything worked out

const hosts = new Map(); // hash: tracker hosts, for torrents whose own `tracker` is empty
let failing = new Set(); // hashes of private torrents whose trackers all fail

let tab = 'all', query = '', loaded = false;

// --- asking qBittorrent

const LOOKUPS_PER_ROUND = 5;
const TRACKER_CHECK = 5 * 60e3;
const RETRY = [5, 10, 20, 30];
let timer = 0, busy = false, again = false, failures = 0, trackersCheckedAt = -Infinity;

async function round() {
  if (busy) { again = true; return; } // something changed meanwhile: go once more right after
  busy = true;
  again = false;
  clearTimeout(timer);
  try {
    const { changed, removed } = store.apply(await api.maindata(store.rid));
    failures = 0;
    for (const hash of removed) for (const m of [rows, hosts, failing]) m.delete(hash);
    for (const hash of changed) work(hash);
    loaded = true;
    show();
    await details.load();
    if (!again && await lookups()) show();
  } catch (e) {
    if (e instanceof api.SessionEnded) return sessionEnded();
    failures++;
    store.reset();
    showConnection();
    console.warn(e.message);
  } finally {
    busy = false;
  }
  if (!document.hidden) timer = setTimeout(round, 1000 * (again && !failures ? 0 : failures ? RETRY[Math.min(failures, RETRY.length) - 1] : prefs.refresh));
}

const work = (hash) => {
  const t = store.torrents.get(hash);
  if (t) rows.set(hash, derive(t, { rules: prefs.rules, packTag: prefs.packTag, hosts: hosts.get(hash), failing: failing.has(hash) }));
};

// The few things the list itself doesn't say. A handful per round, so the list keeps moving.
async function lookups() {
  let left = LOOKUPS_PER_ROUND, news = false;
  const ask = async (hash, known, call) => {
    left--;
    try {
      const answer = await call();
      if (answer) { known.set(hash, answer); work(hash); news = true; }
    } catch (e) {
      if (e.status !== 404) throw e; // 404: it was deleted a moment ago
    }
  };
  for (const { t } of [...rows.values()]) {
    if (!left) break;
    if (needsTrackerLookup(t, hosts.get(t.hash))) await ask(t.hash, hosts, async () => (await api.trackers(t.hash)).map((x) => hostOf(x.url)).filter(Boolean));
  }
  if (performance.now() - trackersCheckedAt > TRACKER_CHECK) {
    const before = failing;
    failing = new Set((await api.runningPrivate()).filter((t) => allTrackersFail(t.trackers)).map((t) => t.hash));
    trackersCheckedAt = performance.now();
    for (const hash of before.symmetricDifference(failing)) { work(hash); news = true; }
  }
  return news;
}

// Without a session qBittorrent serves the login page at this same address. Once in a while only, so it can't loop.
function sessionEnded() {
  const now = Date.now();
  if (now - Number(sessionStorage.getItem('reloaded')) < 15000) {
    failures = RETRY.length;
    store.reset();
    showConnection();
    timer = setTimeout(round, 1000 * RETRY.at(-1));
    return;
  }
  sessionStorage.setItem('reloaded', now);
  location.reload();
}

document.addEventListener('visibilitychange', () => (document.hidden ? clearTimeout(timer) : round()));

// --- showing it

const groups = new Groups($('groups'), {
  sort(column) {
    const { key, dir } = prefs.sort;
    prefs.sort = { key: column.key, dir: key === column.key ? -dir : column.first };
    changed();
    $('sorted').textContent = `Sorted by ${column.label}, ${prefs.sort.dir > 0 ? 'ascending' : 'descending'}`;
  },
  move(id, by) {
    const ids = shown.map((g) => g.id);
    prefs.order[prefs.groupBy] = moveGroup(orderGroups(prefs.order[prefs.groupBy], ids), ids, id, by);
    changed();
  },
});
let shown = [];

function changed() {
  savePrefs(prefs);
  show();
}

function show() {
  showConnection();
  if (!loaded) return;
  const all = [...rows.values()];
  showSummary(all);
  if (page === 'settings') return;
  if (page === 'seeder') {
    keepSelected(seederPage.show(all, prefs.seederSize, selected));
    details.update(rows.get(details.hash));
    rove();
    return;
  }

  const found = all.filter((r) => matches(r, query));
  const counts = Object.fromEntries(TABS.map(([id]) => [id, 0]));
  const listed = found.filter((r) => {
    const tabs = tabsOf(r);
    for (const id of tabs) counts[id]++;
    return tabs.has(tab);
  }).sort(compare(prefs.sort));
  for (const [id, label] of TABS) {
    setText(tabButtons[id], `${label} ${counts[id].toLocaleString('en-US')}`);
    tabButtons[id].setAttribute('aria-pressed', id === tab);
  }
  for (const [id, b] of Object.entries(groupButtons)) b.setAttribute('aria-pressed', id === prefs.groupBy);

  const byId = new Map(groupsOf(listed, prefs.groupBy).map((g) => [g.id, g]));
  const order = orderGroups(prefs.order[prefs.groupBy] || [], [...byId.keys()]);
  if (prefs.groupBy !== 'none' && order.length > prefs.order[prefs.groupBy].length) {
    prefs.order[prefs.groupBy] = order; // a new group keeps the place it got
    savePrefs(prefs);
  }
  shown = order.filter((id) => byId.has(id)).map((id) => byId.get(id));
  // Only what's on the page can be selected, so an action never touches something hidden.
  keepSelected(listed.map((r) => r.t.hash));
  groups.show(shown, { sort: prefs.sort, rules: prefs.rules, headers: prefs.groupBy !== 'none', selected });
  details.update(rows.get(details.hash));
  rove();
  const plan = pausePlan(all, Date.now() / 1000), stopped = startPlan(all);
  $('pause-others').disabled = !plan.stop.length;
  $('start-all').disabled = !stopped.normal.length && !stopped.forced.length;

  $('empty').hidden = listed.length > 0;
  setText($('empty'), all.length ? 'No torrents here.' : 'No torrents yet.');
}

function showConnection() {
  const lost = failures > 0, s = store.server;
  document.body.classList.toggle('lost', lost);
  const gone = lost ? 'Lost connection, trying again' : s.connection_status === 'disconnected' ? 'Not connected' : '';
  $('flag-lost').hidden = !gone;
  setText($('flag-lost'), gone);
  const closed = !lost && s.connection_status === 'firewalled';
  $('flag-port').hidden = !closed;
  setText($('flag-port'), closed ? 'Port closed' : '');
  $('flag-slow').hidden = !s.use_alt_speed_limits;
}

function showSummary(all) {
  const s = store.server, sum = (k) => all.reduce((n, r) => n + (r.t[k] || 0), 0);
  setText($('s-down'), speed(s.dl_info_speed));
  setText($('s-up'), speed(s.up_info_speed));
  setText($('s-session'), `${size(s.dl_info_data, true)} down, ${size(s.up_info_data, true)} up`);
  setText($('s-peers'), (s.total_peer_connections || 0).toLocaleString('en-US'));
  setText($('s-free'), size(s.free_space_on_disk, true));
  const owing = all.filter((r) => r.seeding.done === false).length;
  setText($('summary'), `${size(sum('size'), true)} in ${count(all.length, 'torrent')}, ${size(sum('uploaded'), true)} uploaded. ` +
    (owing ? `${owing.toLocaleString('en-US')} still ${owing === 1 ? 'owes' : 'owe'} seeding time.` : 'None owe seeding time.'));
}

// --- selecting, the details and the menu

const selected = new Set();
let anchor = '';
function keepSelected(hashes) {
  const visible = new Set(hashes);
  for (const hash of selected) if (!visible.has(hash)) selected.delete(hash);
}
const inOrder = () => (page === 'seeder' ? seederPage.hashes : shown.flatMap((g) => g.rows.map((r) => r.t.hash)));
const selectedRows = () => [...selected].map((h) => rows.get(h)).filter(Boolean);

const details = new Details($('details'), prefs.panel, () => (selected.has(details.hash) ? selectedRows() : [rows.get(details.hash)].filter(Boolean)), {
  resized(height) { prefs.panel = height; savePrefs(prefs); },
  closed() { selected.clear(); show(); },
  refresh: round,
});
cmd.connect({ refresh: round, sessionEnded });

function select(hash, { ctrl, shift }) {
  if (shift && anchor) {
    const list = inOrder(), [a, b] = [list.indexOf(anchor), list.indexOf(hash)].sort((x, y) => x - y);
    if (!ctrl) selected.clear();
    for (const h of a < 0 ? [hash] : list.slice(a, b + 1)) selected.add(h);
  } else if (ctrl) {
    if (!selected.delete(hash)) selected.add(hash);
    anchor = hash;
  } else {
    selected.clear();
    selected.add(hash);
    anchor = hash;
  }
}
const rowAt = (e) => e.target.closest('tbody tr')?.hash;
const main = document.querySelector('main');
main.addEventListener('mousedown', (e) => { if (e.shiftKey && rowAt(e)) e.preventDefault(); }); // no text selection
main.addEventListener('click', (e) => {
  const hash = rowAt(e);
  if (!hash) return;
  select(hash, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey });
  if (selected.has(hash)) details.open(hash);
  show();
  goTo(hash);
});

// One row can be reached with Tab; from there it's the arrow keys.
let cursor = '', cursorRow = null;
const rowOf = (hash) => (page === 'seeder' ? seederPage : groups).rowOf(hash);
function rove() {
  const list = inOrder();
  if (!list.includes(cursor)) cursor = list[0] || '';
  const tr = rowOf(cursor);
  if (tr === cursorRow && tr?.tabIndex === 0) return;
  if (cursorRow) cursorRow.tabIndex = -1;
  if (tr) tr.tabIndex = 0;
  cursorRow = tr;
}
function goTo(hash) {
  cursor = hash;
  rove();
  cursorRow?.focus({ preventScroll: true });
  cursorRow?.scrollIntoView({ block: 'nearest' });
}
main.addEventListener('focusin', (e) => { const hash = e.target.matches('tbody tr') && e.target.hash; if (hash && hash !== cursor) { cursor = hash; rove(); } });
main.addEventListener('keydown', (e) => {
  const hash = e.target.matches('tbody tr') && e.target.hash, ctrl = e.ctrlKey || e.metaKey;
  if (!hash || e.altKey) return;
  const list = inOrder(), i = list.indexOf(hash), to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: list.length - 1 }[e.key];
  const chosen = () => (selected.has(hash) ? selectedRows() : [rows.get(hash)]);
  if (to !== undefined) {
    const next = list[Math.max(0, Math.min(to, list.length - 1))];
    if (!anchor || !list.includes(anchor)) anchor = hash;
    if (!ctrl || e.shiftKey) {
      select(next, { shift: e.shiftKey });
      if (details.hash) details.open(next);
      show();
    }
    goTo(next);
  } else if (e.key === ' ') { select(hash, { ctrl: true }); show(); }
  else if (e.key === 'Enter') { select(hash, {}); details.open(hash); show(); }
  else if (e.key === 'Delete') cmd.remove(chosen());
  else if (e.key === 'F2') cmd.rename(rows.get(hash));
  else return;
  e.preventDefault();
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog, :popover-open') || e.target.matches('input, select, textarea')) return;
  if (details.hash) details.close();
  else if (selected.size) { selected.clear(); show(); }
});
main.addEventListener('contextmenu', (e) => {
  const hash = rowAt(e);
  if (!hash) return;
  e.preventDefault();
  if (!selected.has(hash)) { select(hash, {}); show(); }
  const chosen = [...selected], current = () => chosen.map((h) => rows.get(h)).filter(Boolean);
  // The menu key has no place of its own: open it under the row.
  const at = e.button === 2 ? { x: e.clientX, y: e.clientY } : (({ left, bottom }) => ({ x: left + 24, y: bottom }))(rowOf(hash).getBoundingClientRect());
  goTo(hash);
  openMenu(at.x, at.y, torrentMenu(current, {
    categories: [...store.categories.keys()].sort(), tags: [...store.tags].sort(), queueing: store.server.queueing,
    openLimits: () => { details.open(hash, 'limits'); show(); },
  }));
});
document.addEventListener('keydown', (e) => {
  if (page === 'settings' || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'a' || e.target.closest('input, textarea, select, dialog')) return;
  e.preventDefault();
  for (const h of inOrder()) selected.add(h);
  show();
});

// --- the buttons

const addable = () => [...store.categories.keys()].filter((c) => c !== 'hebits-seed').sort();
$('pause-others').addEventListener('click', () => cmd.pauseOthers([...rows.values()]));
$('start-all').addEventListener('click', () => cmd.start([...rows.values()]));
$('add').addEventListener('click', () => cmd.add(addable()));

const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
addEventListener('drop', (e) => {
  if (!hasFiles(e) || e.target.closest('dialog')) return;
  e.preventDefault();
  const files = [...e.dataTransfer.files].filter((f) => /\.torrent$/i.test(f.name));
  if (files.length) cmd.add(addable(), files);
  else say('Only .torrent files can be dropped here.', true);
});

const buttons = (root, list, onclick) => Object.fromEntries(list.map(([id, label]) => {
  const b = el('button', { type: 'button', textContent: label, onclick: () => onclick(id) });
  root.append(b);
  return [id, b];
}));
const tabButtons = buttons($('tabs'), TABS, (id) => { tab = id; show(); });
const groupButtons = buttons($('grouping'), [['tracker', 'Tracker'], ['category', 'Category'], ['none', 'None']], (id) => { prefs.groupBy = id; changed(); });

$('filter').addEventListener('input', (e) => { query = e.target.value; show(); });

const columnBoxes = {};
for (const key of COLUMNS) {
  const box = el('input', { type: 'checkbox', checked: prefs.columns.includes(key) });
  box.addEventListener('change', () => {
    prefs.columns = COLUMNS.filter((c) => (c === key ? box.checked : prefs.columns.includes(c)));
    groups.setColumns(prefs.columns);
    changed();
  });
  columnBoxes[key] = box;
  $('columns').append(el('label', {}, box, COLUMN[key].label));
}
// Firefox can't tie a popover to its button in CSS yet. Placed before it opens, so it never jumps.
$('columns').addEventListener('beforetoggle', (e) => {
  if (e.newState !== 'open') return;
  const b = $('columns-button').getBoundingClientRect(), style = $('columns').style;
  style.left = `${Math.max(8, Math.min(b.left, innerWidth - 208))}px`;
  style.top = `${b.bottom + 6}px`;
  style.maxHeight = `${Math.max(160, innerHeight - b.bottom - 14)}px`;
});

// --- the pages

const PAGES = ['all', 'seeder', 'settings'];
const seederPage = new SeederPage($('page-seeder'), () => show());
const settingsPage = new SettingsPage($('page-settings'), {
  categories: () => [...store.categories.values()].sort((a, b) => a.name.localeCompare(b.name)),
  groups: () => orderGroups(prefs.order.tracker, groupsOf([...rows.values()], 'tracker').map((g) => g.id)),
  running: () => [...rows.values()].filter((r) => !r.stopped),
  // The UI's own settings were saved.
  applied() {
    savePrefs(prefs);
    applyPrefs();
    for (const hash of rows.keys()) work(hash);
    show();
  },
});
function applyPrefs() {
  document.querySelector('meta[name="color-scheme"]').content = { light: 'light', system: 'light dark' }[prefs.theme] || 'dark';
  document.body.classList.toggle('roomy', prefs.rows === 'roomy');
  for (const [key, box] of Object.entries(columnBoxes)) box.checked = prefs.columns.includes(key);
  groups.setColumns(prefs.columns);
}
let page = '';
function openPage() {
  const to = PAGES.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'all';
  if (to === page) return;
  if (page === 'settings' && settingsPage.dirty) {
    history.replaceState(null, '', '#settings'); // stay until he answers
    settingsPage.leave().then((yes) => { if (yes) location.hash = to; });
    return;
  }
  const first = !page;
  page = to;
  for (const p of PAGES) $(`page-${p}`).hidden = p !== page;
  for (const a of document.querySelectorAll('.nav')) a.hash === `#${page}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  document.body.dataset.page = page;
  if (page === 'settings') settingsPage.open();
  if (first) return;
  details.close(); // also clears the selection and shows the page
  scrollTo(0, 0);
}
addEventListener('hashchange', openPage);
addEventListener('beforeunload', (e) => { if (settingsPage.dirty) e.preventDefault(); });

applyPrefs();
openPage();
round();
