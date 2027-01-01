// From torrents to what the page shows: tabs, filter, groups and order. No DOM in here.
import { trackerOf, fromLabel } from './tracker.js';
import { isPack } from './pack.js';
import { seedingStatus, isComplete, isStopped, isBroken } from './rules.js';

// A row: the torrent plus everything worked out from it.
export function derive(t, { rules, hosts, files, failing = false }) {
  const tracker = trackerOf(t, hosts);
  const pack = tracker.id === 'hebits' && isPack(t, files);
  const stopped = isStopped(t);
  const trackerDown = failing && t.private === true && !stopped;
  const problem = t.state === 'missingFiles' ? 'Files missing' : t.state === 'error' ? 'Error' : trackerDown ? 'Tracker not working' : '';
  return { t, tracker, pack, problem, stopped, complete: isComplete(t), from: fromLabel(t), seeding: seedingStatus(t, { tracker, pack, rules }) };
}

export const TABS = [['all', 'All'], ['downloading', 'Downloading'], ['seeding', 'Seeding'], ['owes', 'Owes time'], ['done', 'Done'], ['paused', 'Paused'], ['errors', 'Errors']];

export function tabsOf(row) {
  const tabs = new Set(['all']);
  if (row.problem) tabs.add('errors');
  if (row.stopped) tabs.add('paused');
  else if (!isBroken(row.t)) tabs.add(row.complete ? 'seeding' : 'downloading');
  if (row.seeding.done === true) tabs.add('done');
  if (row.seeding.done === false) tabs.add('owes');
  return tabs;
}

// Status codes from torrents/trackers: 0 is disabled, 4 is not working.
export function allTrackersFail(trackers) {
  const used = trackers.filter((tr) => tr.status !== 0);
  return used.length > 0 && used.every((tr) => tr.status === 4);
}

const plain = (s) => s.toLowerCase().replace(/[\s._]+/g, ' ').trim();
export function matches(row, query) {
  const q = plain(query);
  return !q || [row.t.name, row.t.category, ...row.t.tags].some((s) => plain(s).includes(q));
}

const names = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
// Seeding time left, shortest first: done, then owed time, then downloads, then no rule.
const leftRank = (r) => (r.seeding.done === true ? -1 : r.seeding.done === false ? r.seeding.left : r.complete ? 2e12 : 1e12 - r.t.progress);
const VALUE = {
  name: (r) => r.t.name, from: (r) => r.from, tags: (r) => r.t.tags.join(', '),
  size: (r) => r.t.size, downloaded: (r) => r.t.completed, uploaded: (r) => r.t.uploaded, ratio: (r) => (r.t.ratio < 0 ? Infinity : r.t.ratio), left: leftRank,
  seeds: (r) => r.t.num_complete, peers: (r) => r.t.num_incomplete, added: (r) => r.t.added_on, down: (r) => r.t.dlspeed, up: (r) => r.t.upspeed,
  seeded: (r) => r.t.seeding_time, active: (r) => r.t.last_activity,
};

export function compare({ key, dir }) {
  const value = VALUE[key];
  return (a, b) => {
    const x = value(a), y = value(b);
    const c = typeof x === 'string' ? names.compare(x, y) : (x ?? 0) === (y ?? 0) ? 0 : (x ?? 0) < (y ?? 0) ? -1 : 1;
    return c * dir || (a.t.hash < b.t.hash ? -1 : 1);
  };
}

export function groupsOf(rows, by) {
  const groups = new Map();
  for (const row of rows) {
    const c = row.t.category;
    const g = by === 'tracker' ? row.tracker : by === 'category' ? { id: 'category:' + c, name: c || 'No category', rule: null } : { id: 'none', name: '', rule: null };
    if (!groups.has(g.id)) groups.set(g.id, { ...g, rows: [] });
    groups.get(g.id).rows.push(row);
  }
  return [...groups.values()];
}

// The remembered order, with groups it doesn't know yet at the end.
export const orderGroups = (order, present) => [...order, ...present.filter((id) => !order.includes(id))];

// Move a group past its neighbour on the page. Groups that aren't on the page right now don't count as neighbours.
export function moveGroup(order, visible, id, by) {
  const other = visible[visible.indexOf(id) + by];
  if (!visible.includes(id) || !other) return order;
  const out = order.filter((x) => x !== id);
  out.splice(out.indexOf(other) + (by > 0 ? 1 : 0), 0, id);
  return out;
}
