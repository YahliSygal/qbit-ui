import test from 'node:test';
import assert from 'node:assert/strict';
import { derive, tabsOf, allTrackersFail, matches, compare, groupsOf, orderGroups, moveGroup } from '../../src/js/view.js';
import { DEFAULT_RULES } from '../../src/js/rules.js';
import { loadPrefs, savePrefs, DEFAULT_PREFS } from '../../src/js/prefs.js';

const t = (o = {}) => ({ hash: 'h', name: 'Show.S01E02', category: '', tags: [], host: 'speedapp.io', private: true, has_metadata: true, state: 'uploading', progress: 1,
  size: 2e9, total_size: 2e9, downloaded: 2e9, uploaded: 0, seeding_time: 0, upspeed: 0, added_on: 1, ...o });
const d = (o, extra) => derive(t(o), { rules: DEFAULT_RULES, ...extra });
const tabs = (o, extra) => [...tabsOf(d(o, extra))].sort().join();

test('tabs', () => {
  assert.equal(tabs({}), 'all,owes,seeding');
  assert.equal(tabs({ uploaded: 2e9 }), 'all,done,seeding');
  assert.equal(tabs({ state: 'stoppedUP' }), 'all,owes,paused');
  assert.equal(tabs({ state: 'downloading', progress: 0.5 }), 'all,downloading');
  assert.equal(tabs({ state: 'stoppedDL', progress: 0.5 }), 'all,paused');
  assert.equal(tabs({ state: 'missingFiles' }), 'all,errors,owes');
  assert.equal(tabs({ state: 'error', progress: 0.5 }), 'all,errors');
  assert.equal(tabs({ host: 'else.org' }), 'all,seeding');
});
test('a failing tracker is an error only for a running private torrent', () => {
  assert.equal(tabs({}, { failing: true }), 'all,errors,owes,seeding');
  assert.equal(tabs({ private: false }, { failing: true }), 'all,owes,seeding');
  assert.equal(tabs({ state: 'stoppedUP' }, { failing: true }), 'all,owes,paused');
});
test('all trackers fail', () => {
  const s = (...a) => a.map((status) => ({ status }));
  assert.equal(allTrackersFail(s(4, 4)), true); assert.equal(allTrackersFail(s(4, 2)), false); assert.equal(allTrackersFail(s(4, 1)), false);
  assert.equal(allTrackersFail(s(0, 4)), true); assert.equal(allTrackersFail(s(0)), false); assert.equal(allTrackersFail([]), false);
});
test('the filter searches names, tags and categories', () => {
  const r = d({ name: 'The.Lantern.Keepers', tags: ['hebits-pack'], category: 'Radarr' });
  for (const q of ['lantern', ' RADARR ', 'pack', 'lantern keepers', '']) assert.equal(matches(r, q), true, q);
  assert.equal(matches(r, 'sonarr'), false);
});
test('sorting: numbers, names, and owed time', () => {
  const sort = (rows, key, dir) => rows.sort(compare({ key, dir })).map((r) => r.t.hash).join('');
  const a = d({ hash: 'a', name: 'b2', size: 1, seeding_time: 1000 }), b = d({ hash: 'b', name: 'B10', size: 3 }), c = d({ hash: 'c', name: 'a', size: 2, uploaded: 9e9 });
  assert.equal(sort([a, b, c], 'size', -1), 'bca'); assert.equal(sort([a, b, c], 'name', 1), 'cab');
  assert.equal(sort([a, b, c], 'left', 1), 'cab');
});
test('equal rows keep one order', () => {
  const rows = ['c', 'a', 'b'].map((hash) => d({ hash }));
  for (const dir of [1, -1]) assert.equal(rows.sort(compare({ key: 'size', dir })).map((r) => r.t.hash).join(''), 'abc');
});
test('grouping', () => {
  const rows = [d({}), d({ private: false, host: 'x' }), d({ category: 'books' })];
  assert.deepEqual(groupsOf(rows, 'tracker').map((g) => [g.name, g.rows.length]), [['SpeedApp', 2], ['Public', 1]]);
  assert.deepEqual(groupsOf(rows, 'category').map((g) => g.name), ['No category', 'books']);
  assert.equal(groupsOf(rows, 'none').length, 1);
  assert.equal(groupsOf([], 'none').length, 0);
});
test('new groups go last and hidden ones keep their place', () => {
  assert.deepEqual(orderGroups(['hebits', 'speedapp', 'public'], ['zed', 'public', 'hebits']), ['hebits', 'speedapp', 'public', 'zed']);
});
test('moving skips groups that are not on the page', () => {
  assert.deepEqual(moveGroup(['a', 'hidden', 'b'], ['a', 'b'], 'b', -1), ['b', 'a', 'hidden']);
  assert.deepEqual(moveGroup(['a', 'hidden', 'b'], ['a', 'b'], 'a', 1), ['hidden', 'b', 'a']);
  assert.deepEqual(moveGroup(['a', 'b'], ['a', 'b'], 'a', -1), ['a', 'b']);
});

// --- what this browser remembers
const mem = (v) => ({ v, getItem() { return this.v ?? null; }, setItem(_, x) { this.v = x; } });
test('preferences survive a round trip', () => {
  const m = mem(), p = loadPrefs(m); p.groupBy = 'category'; savePrefs(p, m);
  assert.equal(loadPrefs(m).groupBy, 'category');
});
test('missing, damaged or foreign preferences fall back to the defaults', () => {
  assert.equal(DEFAULT_PREFS.seederSize, 800);
  for (const v of [undefined, '{', 'null', '[]', '{"v":99}', '{"v":1,"groupBy":"evil","columns":5,"sort":{"key":"zz","dir":3},"order":{"tracker":"x"},"refresh":"no"}'])
    assert.deepEqual(loadPrefs(mem(v)), DEFAULT_PREFS, v);
  assert.deepEqual(loadPrefs({ getItem() { throw new Error('blocked'); } }), DEFAULT_PREFS);
});
