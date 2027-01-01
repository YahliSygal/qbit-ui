// The page: asks qBittorrent for news, and shows it.
import * as api from './api.js';
import { Store } from './store.js';
import { Groups, el, setText } from './table.js';
import { COLUMN } from './columns.js';
import { DEFAULT_RULES } from './rules.js';
import { needsTrackerLookup, hostOf } from './tracker.js';
import { needsFiles } from './pack.js';
import { derive, tabsOf, matches, compare, groupsOf, orderGroups, moveGroup, allTrackersFail, TABS } from './view.js';
import { loadPrefs, savePrefs, COLUMNS } from './prefs.js';
import { size, speed, count } from './format.js';

const $ = (id) => document.getElementById(id);
const prefs = loadPrefs();
const rules = DEFAULT_RULES;
const store = new Store();
const rows = new Map(); // hash: the torrent with everything worked out

const hosts = new Map(); // hash: tracker hosts, for torrents whose own `tracker` is empty
const files = new Map(); // hash: file list, for the ones where it decides pack or not
let failing = new Set(); // hashes of private torrents whose trackers all fail

let tab = 'all', query = '', loaded = false;

// --- asking qBittorrent

const LOOKUPS_PER_ROUND = 5;
const TRACKER_CHECK = 5 * 60e3;
const RETRY = [5, 10, 20, 30];
let timer = 0, busy = false, failures = 0, trackersCheckedAt = -Infinity;

async function round() {
  if (busy) return;
  busy = true;
  clearTimeout(timer);
  try {
    const { changed, removed } = store.apply(await api.maindata(store.rid));
    failures = 0;
    for (const hash of removed) for (const m of [rows, hosts, files, failing]) m.delete(hash);
    for (const hash of changed) work(hash);
    loaded = true;
    show();
    if (await lookups()) show();
  } catch (e) {
    if (e instanceof api.SessionEnded) return sessionEnded();
    failures++;
    store.reset();
    showConnection();
  } finally {
    busy = false;
  }
  if (!document.hidden) timer = setTimeout(round, 1000 * (failures ? RETRY[Math.min(failures, RETRY.length) - 1] : prefs.refresh));
}

const work = (hash) => {
  const t = store.torrents.get(hash);
  if (t) rows.set(hash, derive(t, { rules, hosts: hosts.get(hash), files: files.get(hash), failing: failing.has(hash) }));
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
      if (!/answered 404/.test(e.message)) throw e; // 404: it was deleted a moment ago
    }
  };
  for (const { t, tracker } of [...rows.values()]) {
    if (!left) break;
    if (needsTrackerLookup(t, hosts.get(t.hash))) await ask(t.hash, hosts, async () => (await api.trackers(t.hash)).map((x) => hostOf(x.url)).filter(Boolean));
    else if (tracker.id === 'hebits' && !files.has(t.hash) && needsFiles(t)) await ask(t.hash, files, async () => (await api.files(t.hash)).map(({ name, size }) => ({ name, size })));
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
  groups.show(shown, { sort: prefs.sort, rules, headers: prefs.groupBy !== 'none' });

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

// --- the buttons

const buttons = (root, list, onclick) => Object.fromEntries(list.map(([id, label]) => {
  const b = el('button', { type: 'button', textContent: label, onclick: () => onclick(id) });
  root.append(b);
  return [id, b];
}));
const tabButtons = buttons($('tabs'), TABS, (id) => { tab = id; show(); });
const groupButtons = buttons($('grouping'), [['tracker', 'Tracker'], ['category', 'Category'], ['none', 'None']], (id) => { prefs.groupBy = id; changed(); });

$('filter').addEventListener('input', (e) => { query = e.target.value; show(); });

for (const key of COLUMNS) {
  const box = el('input', { type: 'checkbox', checked: prefs.columns.includes(key) });
  box.addEventListener('change', () => {
    prefs.columns = COLUMNS.filter((c) => (c === key ? box.checked : prefs.columns.includes(c)));
    groups.setColumns(prefs.columns);
    changed();
  });
  $('columns').append(el('label', {}, box, COLUMN[key].label));
}
// Firefox can't tie a popover to its button in CSS yet.
$('columns').addEventListener('toggle', (e) => {
  if (e.newState !== 'open') return;
  const b = $('columns-button').getBoundingClientRect(), p = $('columns');
  p.style.left = `${Math.max(8, Math.min(b.left, innerWidth - p.offsetWidth - 8))}px`;
  p.style.top = `${Math.max(8, Math.min(b.bottom + 6, innerHeight - p.offsetHeight - 8))}px`;
});

groups.setColumns(prefs.columns);
round();
