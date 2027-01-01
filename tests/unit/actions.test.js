import test from 'node:test';
import assert from 'node:assert/strict';
import { derive } from '../../src/js/view.js';
import { DEFAULT_RULES } from '../../src/js/rules.js';
import { pausePlan, startPlan, split, tagBlocked, limitGroups, skippedText } from '../../src/js/actions.js';
import { deleteText } from '../../src/js/deleting.js';
import { overview, redact, trackerRows, limitText } from '../../src/js/facts.js';

const GB = 1e9, H = 3600, NOW = 1798800000;
let n = 0;
const row = (o = {}) => derive({ hash: `h${n++}`, name: 'Name', category: '', tags: [], host: 'hebits.net', private: true, has_metadata: true, state: 'stalledUP', progress: 1,
  size: 10 * GB, total_size: 10 * GB, downloaded: 10 * GB, completed: 10 * GB, uploaded: 4 * GB, seeding_time: 52 * H, upspeed: 0, added_on: NOW - 60 * H, completion_on: NOW - 52 * H,
  force_start: false, ratio_limit: -2, seeding_time_limit: -2, inactive_seeding_time_limit: -2, ...o }, { rules: DEFAULT_RULES });
const seeder = (o = {}) => row({ category: 'hebits-seed', tags: ['hebits', 'hebits-pack'], ...o });
const speedapp = (o = {}) => row({ host: 'speedapp.io', ...o });
const pub = (o = {}) => row({ host: 'x.org', private: false, ...o });
const loading = { state: 'downloading', progress: 0.5, completed: 5 * GB, completion_on: -1 };
const names = (rows) => rows.map((r) => r.t.name).join();

test('pause everything except HeBits', () => {
  const p = pausePlan([row({ category: 'Sonarr', name: 'hebits' }), seeder({ name: 'seeder' }), pub({ name: 'public' }), speedapp({ name: 'old' }), speedapp({ name: 'loading', ...loading }),
    speedapp({ name: 'fresh', completion_on: NOW - 29 * 60 }), row({ host: 'else.org', name: 'unknown' }), pub({ name: 'stopped', state: 'stoppedUP' }), pub({ name: 'broken', state: 'error' })], NOW);
  assert.equal(names(p.stop), 'public,old,loading'); assert.equal(names(p.unknown), 'unknown'); assert.equal(names(p.fresh), 'fresh');
});
test('SpeedApp can be paused from 30 minutes after it finished', () =>
  assert.equal(pausePlan([speedapp({ completion_on: NOW - 30 * 60 })], NOW).stop.length, 1));
test('start all: only stopped ones, and the seeder ones start forced', () => {
  const p = startPlan([pub({ name: 'running' }), pub({ name: 'a', state: 'stoppedUP' }), pub({ name: 'b', state: 'stoppedDL' }), seeder({ name: 'forced', state: 'stoppedUP' }), seeder({ name: 'f2', state: 'forcedUP', force_start: true })]);
  assert.equal(names(p.normal), 'a,b'); assert.equal(names(p.forced), 'forced');
});
test('what is off for seeder torrents', () => {
  const s = seeder(), o = pub();
  for (const a of ['category', 'move', 'pause', 'unforce']) { assert.deepEqual([split(a, [s, o]).ok, split(a, [s, o]).skipped.length], [[o], 1], a); assert.ok(split(a, [s]).why, a); }
  for (const a of ['force', 'reannounce', 'recheck', 'tags', 'rename', 'delete', 'start']) assert.equal(split(a, [s, o]).ok.length, 2, a);
  assert.equal(split('pause', [s]).why, 'seeder restarts it');
  assert.equal(split('pause', [seeder(loading)]).ok.length, 1);
});
test('tags the page leaves alone', () => {
  assert.ok(tagBlocked('hebits', [pub()])); assert.ok(tagBlocked('hebits-done', [seeder()])); assert.ok(tagBlocked('hebits-x', [pub(), seeder()]));
  assert.equal(tagBlocked('movies', [seeder()]), ''); assert.equal(tagBlocked('hebits-pack', [pub()]), '');
});
test('skipped torrents are counted', () => { assert.equal(skippedText(0), ''); assert.equal(skippedText(1), ' Skipped 1 from the seeder.'); });
test('share limits always go out in threes, keeping what did not change', () => {
  const a = pub({ hash: 'a', seeding_time_limit: 60 }), b = pub({ hash: 'b' }), c = pub({ hash: 'c' });
  assert.deepEqual(limitGroups([a, b, c], { ratioLimit: 2 }), [
    { hashes: 'a', ratioLimit: 2, seedingTimeLimit: 60, inactiveSeedingTimeLimit: -2 }, { hashes: 'b|c', ratioLimit: 2, seedingTimeLimit: -2, inactiveSeedingTimeLimit: -2 }]);
});

// --- delete
const del = (...rows) => deleteText(rows, DEFAULT_RULES);
test('owes HeBits: the warning from the mockup', () => {
  const d = del(seeder({ upspeed: 5e6 }));
  assert.equal(d.title, 'This one still owes HeBits 4d 20h'); assert.equal(d.warn, true);
  assert.equal(d.text, "Deleting it now can turn into a hit and run. It's also safe once it uploads 6 GB more, about 20 min at this speed.");
  assert.equal(d.discord, true);
});
test('no speed, no time', () => assert.match(del(seeder()).text, /uploads 6 GB more\.$/));
test('waiting for HeBits is not done', () => {
  const d = del(seeder({ seeding_time: 900 * H }));
  assert.equal(d.title, "HeBits hasn't confirmed this one yet"); assert.equal(d.warn, true); assert.equal(d.discord, true);
});
test('done: no warning', () => {
  assert.deepEqual([del(pub()).warn, del(seeder({ tags: ['hebits-done'] })).discord], [false, false]);
});
test('downloads: HeBits is safe up to 10%, SpeedApp always', () => {
  const at = (p, o = {}) => row({ ...loading, progress: p, ...o });
  assert.equal(del(at(0.1)).warn, false); assert.equal(del(at(0.11)).warn, true);
  assert.equal(del(at(0.9, { host: 'speedapp.io' })).warn, false); assert.equal(del(at(0.9, { private: false, host: 'x' })).warn, false);
  assert.equal(del(at(0.05, { category: 'hebits-seed' })).discord, true);
});
test('a public torrent that owes time has no hit and run', () => {
  const d = del(pub({ seeding_time: H, uploaded: 0 }));
  assert.equal(d.warn, true); assert.doesNotMatch(d.text, /hit and run/);
});
test('no rule: it says so', () => assert.match(del(row({ host: 'else.org' })).text, /can't tell/));
test('several: lists the ones that owe', () => {
  const d = del(pub({ name: 'fine' }), seeder({ name: 'A' }), speedapp({ name: 'B', seeding_time: H }), row({ host: 'else.org', name: 'C' }));
  assert.equal(d.title, 'Delete 4 torrents?'); assert.equal(d.warn, true);
  assert.deepEqual(d.list, ['A: 4d 20h to HeBits', 'B: 2d 2h to SpeedApp', "C: can't tell, it has no rule"]);
  assert.equal(del(pub(), pub()).warn, false);
});

// --- details
const props = { up_speed_avg: 111e3, total_wasted: 0, reannounce: 1290, nb_connections: 6, nb_connections_limit: 100, pieces_num: 3077, piece_size: 8 * 1048576, completion_date: NOW - 52 * H };
const facts = (r, p = props) => Object.fromEntries(overview(r, p, DEFAULT_RULES, NOW));
test('overview of a torrent that owes time', () => {
  const f = facts(seeder({ upspeed: 5e6, availability: 14.6, last_activity: NOW }));
  assert.equal(f['To reach 1:1'], '6 GB, about 20 min'); assert.equal(f['Or keep seeding'], '4d 20h of 7 days');
  assert.match(f['Hit and run deadline'], /^about \d+ \w+ \d\d:\d\d$/); assert.equal(f.Uploaded, '4 GB, avg 111 KB/s'); assert.equal(f.Downloaded, '10 GB, 0 wasted');
  assert.equal(f['Next announce'], 'in 22 min'); assert.equal(f.Connections, '6 of 100'); assert.equal(f.Pieces, '3,077 of 8 MB'); assert.equal(f['Last active'], 'Now'); assert.equal(f.Availability, '14.6 copies');
});
test('the deadline shows both dates when the page only assumes a pack', () =>
  assert.match(facts(row({ category: 'Sonarr' }))['Hit and run deadline'], /^about .+, or .+ for a pack$/));
test('done, public and unlimited', () => {
  const f = facts(pub(), { ...props, nb_connections_limit: -1, reannounce: 0 });
  assert.equal(f['Seeding'], 'Done, 6 hours passed'); assert.equal('Hit and run deadline' in f, false); assert.equal(f.Connections, '6'); assert.equal(f['Next announce'], 'None');
  assert.equal(facts(pub({ uploaded: 0, seeding_time: 0 }))['To reach 10x'], '100 GB');
});
test('tracker messages lose addresses and keys', () => {
  const k = 'deadbeef'.repeat(4);
  for (const s of [`see https://hebits.net/${k}/x`, `bad key ${k}`, `udp://t.org/${k}`]) assert.ok(!redact(s).includes(k), s);
  assert.equal(redact('unregistered torrent'), 'unregistered torrent');
});
test('tracker list: host only', () => {
  const k = 'deadbeef'.repeat(4);
  const rows = trackerRows([{ url: '** [DHT] **', tier: -1, status: 0 }, { url: `https://t.hebits.net/${k}/announce`, tier: 0, status: 2, num_seeds: 14, num_leeches: 22, num_downloaded: -1, msg: '' }], true);
  assert.equal(rows.length, 1); assert.equal(rows[0].name, 't.hebits.net (passkey hidden)'); assert.equal(rows[0].status, 'Working'); assert.equal(rows[0].downloaded, '');
  assert.ok(!JSON.stringify(rows.map(({ key, ...r }) => r)).includes(k));
  assert.equal(trackerRows([{ url: '** [DHT] **', tier: -1, status: 2 }], false)[0].name, 'DHT');
});
test('typed limits', () => {
  assert.equal(limitText('0'), 'No limit'); assert.equal(limitText('600000'), '614.4 MB/s'); assert.equal(limitText('x'), 'Type a whole number'); assert.equal(limitText('1'), '1 KB/s');
});
