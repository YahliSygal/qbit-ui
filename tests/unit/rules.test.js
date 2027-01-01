import test from 'node:test';
import assert from 'node:assert/strict';
import { hostOf, trackerOf, fromLabel, needsTrackerLookup } from '../../src/js/tracker.js';
import { isPack, needsFiles } from '../../src/js/pack.js';
import { seedingStatus, DEFAULT_RULES, ruleText } from '../../src/js/rules.js';

const GB = 1e9, H = 3600, D = 86400;
const PK = 'a'.repeat(32);
// What the store keeps of a torrent, with defaults for a finished, running one.
const tor = (o = {}) => ({
  name: 'Some.Movie.2024.1080p', category: '', tags: [], host: '', private: true, has_metadata: true,
  state: 'stalledUP', progress: 1, size: 2 * GB, total_size: 2 * GB, downloaded: 2 * GB, uploaded: 0,
  seeding_time: 0, eta: 8640000, ...o,
});
const video = (gb, name = 'movie.mkv') => ({ name, size: gb * GB });
const status = (t, files) => {
  const tracker = trackerOf(t);
  return seedingStatus(t, { tracker, pack: tracker.id === 'hebits' && isPack(t, files), rules: DEFAULT_RULES });
};

// --- tracker detection
test('host comes out of a tracker URL without the passkey', () => {
  assert.equal(hostOf(`https://tracker.hebits.net/${PK}/announce`), 'tracker.hebits.net');
  assert.equal(hostOf('udp://Open.Example.org:1337/announce'), 'open.example.org');
  assert.equal(hostOf(`https://user:${PK}@example.org/announce`), 'example.org');
  assert.equal(hostOf('** [DHT] **'), '');
  assert.equal(hostOf(''), '');
});
test('seeder category or hebits tag is HeBits, whatever the host says', () => {
  assert.equal(trackerOf(tor({ category: 'hebits-seed', host: 'x.org' })).id, 'hebits');
  assert.equal(trackerOf(tor({ tags: ['hebits'], private: false })).id, 'hebits');
});
test('hosts and subdomains decide the tracker', () => {
  assert.equal(trackerOf(tor({ host: 'tracker.hebits.net' })).id, 'hebits');
  for (const h of ['speedapp.io', 'speedapp.to', 'speedappio.org', 'ann.speedapp.io']) assert.equal(trackerOf(tor({ host: h })).id, 'speedapp');
  assert.notEqual(trackerOf(tor({ host: 'nothebits.net' })).id, 'hebits');
  assert.notEqual(trackerOf(tor({ host: 'hebits.net.evil.org' })).id, 'hebits');
});
test('a torrent that is not private is Public', () => assert.equal(trackerOf(tor({ private: false, host: 'x.org' })).id, 'public'));
test('tracker empty and stopped is found through torrents/trackers', () => {
  const t = tor({ state: 'stoppedUP' });
  assert.equal(needsTrackerLookup(t), true);
  assert.equal(trackerOf(t, ['other.org', 'hebits.net']).id, 'hebits');
  assert.equal(needsTrackerLookup(t, ['hebits.net']), false);
});
test('a private torrent from elsewhere gets its own group without a rule', () => {
  const a = trackerOf(tor({ host: 'else.org' }));
  assert.equal(a.name, 'else.org'); assert.equal(a.rule, null);
  assert.equal(trackerOf(tor(), []).name, 'Other private');
  assert.equal(status(tor({ host: 'else.org' })).text, 'No rule set');
  assert.equal(status(tor({ host: 'else.org' })).done, null);
});
test('a magnet without its details yet is not called private', () =>
  assert.equal(trackerOf(tor({ private: null, has_metadata: false })).name, 'Not known yet'));
test('From column', () => {
  const f = (category, ...tags) => fromLabel(tor({ category, tags }));
  assert.equal(f('hebits-seed', 'hebits-ratio'), 'Seeder, ratio');
  assert.equal(f('hebits-seed', 'hebits-points'), 'Seeder, points');
  assert.equal(f('hebits-seed', 'hebits'), 'Seeder');
  assert.equal(f('Sonarr'), 'Sonarr'); assert.equal(f('books'), 'books'); assert.equal(f(''), 'By hand');
});

// --- packs
const hb = (name, o = {}) => tor({ name, host: 'hebits.net', category: 'Sonarr', ...o });
test('one episode is a single', () => {
  for (const n of ['Show.S01E02.1080p', 'Show S01E02 1080p WEB-DL', 'show.s01e02-GROUP', 'Show.S01E102.720p']) assert.equal(isPack(hb(n)), false, n);
});
test('seasons, ranges and unreadable names are packs', () => {
  for (const n of ['Show.S01.1080p', 'Show.S01E01-E08', 'Show.S01E01-08.1080p', 'Show.S01E01E02.720p', 'Show S01E01 - E08', 'Show.S01E01-S01E08',
    'Show.S01E01.S01E02', 'Show S01E01–E08', 'Show.S01E01.E02', 'Show S01E01+E02', 'Show S01E01 & E02', 'Show S01E01 to E08', 'Show.S01-S03.S01E01', 'משהו בעברית', '']) assert.equal(isPack(hb(n)), true, n);
});
const radarr = (o = {}) => hb('Film.2024.1080p', { category: 'Radarr', size: 20 * GB, total_size: 20 * GB, ...o });
test('a Radarr movie with one video is a single', () => {
  assert.equal(isPack(radarr(), [video(20), { name: 'sample.mkv', size: 5e7 }, { name: 'film.srt', size: 1e5 }]), false);
});
test('a Radarr movie is a pack with two videos, a collection name, or no file list yet', () => {
  assert.equal(isPack(radarr(), [video(10), video(10, 'b.mp4')]), true);
  assert.equal(isPack(radarr()), true);
  assert.equal(isPack(radarr(), []), true);
  for (const w of ['Complete', 'collection', 'Anthology', 'DUOLOGY', 'Trilogy']) assert.equal(isPack(radarr({ name: `Film.${w}.1080p` }), [video(20)]), true, w);
});
test('the one-video rule is only for Radarr', () => assert.equal(isPack(radarr({ category: '' }), [video(20)]), true));
test('over 100 GB is a pack, also when part of it is skipped', () => {
  assert.equal(isPack(hb('Show.S01E02', { size: 101 * GB, total_size: 101 * GB })), true);
  assert.equal(isPack(hb('Show.S01E02', { size: 2 * GB, total_size: 101 * GB })), true);
  assert.equal(isPack(hb('Show.S01E02', { size: 100 * GB, total_size: 100 * GB })), false);
});
test('tags win, and if both are there it stays a pack', () => {
  assert.equal(isPack(hb('Show.S01', { tags: ['hebits-single'] })), false);
  assert.equal(isPack(hb('Show.S01E02', { tags: ['hebits-pack'] })), true);
  assert.equal(isPack(hb('Show.S01E02', { tags: ['hebits-pack', 'hebits-single'] })), true);
});
test('for seeder torrents only the tag counts', () => {
  assert.equal(isPack(hb('Show.S01', { category: 'hebits-seed' })), false);
  assert.equal(isPack(hb('Show.S01E02', { category: 'hebits-seed', tags: ['hebits-pack'] })), true);
});
test('the file list is only asked for when it can change the answer', () => {
  assert.equal(needsFiles(radarr()), true);
  for (const o of [{ category: 'Sonarr' }, { tags: ['hebits-pack'] }, { tags: ['hebits-single'] }, { name: 'X Trilogy' }, { total_size: 200 * GB }, { name: 'A.S01E01' }, { has_metadata: false }])
    assert.equal(needsFiles(radarr(o)), false, JSON.stringify(o));
});

// --- done or not
test('seeder torrent, 9 days, no hebits-done: waiting, not done', () => {
  const s = status(tor({ category: 'hebits-seed', tags: ['hebits'], seeding_time: 9 * D }));
  assert.equal(s.text, 'Waiting for HeBits'); assert.equal(s.done, false);
});
test('seeder torrent that reached 1:1 still waits for HeBits', () =>
  assert.equal(status(tor({ category: 'hebits-seed', uploaded: 3 * GB })).done, false));
test('seeder torrent with hebits-done is done, even before the timer', () => {
  const s = status(tor({ category: 'hebits-seed', tags: ['hebits-done'], seeding_time: H }));
  assert.equal(s.text, 'Done, HeBits agrees'); assert.equal(s.done, true);
});
test('hebits-done means nothing outside the seeder', () =>
  assert.equal(status(hb('Show.S01E02', { tags: ['hebits-done'] })).done, false));
test('SpeedApp, 49 hours, ratio 0.4: 2 hours left', () => {
  const s = status(tor({ host: 'speedapp.io', seeding_time: 49 * H, uploaded: 0.8 * GB }));
  assert.equal(s.text, '2h'); assert.equal(s.done, false); assert.equal(s.left, 2 * H);
  assert.ok(Math.abs(s.bar - 49 / 51) < 1e-9); assert.equal(s.tone, 'owes');
});
test('SpeedApp done by time names its real rule', () =>
  assert.equal(status(tor({ host: 'speedapp.io', seeding_time: 51 * H })).text, 'Done, 48 hours passed'));
test('public, 2 hours, uploaded 10x: done', () => {
  const s = status(tor({ private: false, seeding_time: 2 * H, uploaded: 20 * GB }));
  assert.equal(s.text, 'Done, reached 10x'); assert.equal(s.done, true); assert.equal(s.bar, null);
});
test('HeBits single and pack use 3 and 7 days', () => {
  assert.equal(status(hb('Show.S01E02', { seeding_time: 72 * H })).text, 'Done, 3 days passed');
  assert.equal(status(hb('Show.S01', { seeding_time: 72 * H })).text, '4d');
  assert.equal(status(hb('Show.S01', { seeding_time: 168 * H })).text, 'Done, 7 days passed');
  assert.equal(status(hb('Show.S01', { seeding_time: 52 * H })).text, '4d 20h');
});
test('ratio counts against the bigger of downloaded and size', () => {
  assert.equal(status(hb('S.S01E02', { downloaded: 0, uploaded: 1.9 * GB })).done, false);
  assert.equal(status(hb('S.S01E02', { downloaded: 3 * GB, uploaded: 2.5 * GB })).done, false);
  assert.equal(status(hb('S.S01E02', { downloaded: 0, uploaded: 2 * GB })).text, 'Done, reached 1:1');
});
test('a torrent with zero size is never done by ratio', () =>
  assert.equal(status(hb('S.S01E02', { size: 0, total_size: 0, downloaded: 0 })).done, false));
test('paused and queued torrents that owe say so', () => {
  const o = { host: 'speedapp.io', seeding_time: 46 * H };
  assert.equal(status(tor({ ...o, state: 'stoppedUP' })).text, '5h, on hold');
  assert.equal(status(tor({ ...o, state: 'queuedUP' })).text, '5h, queued');
});
test('a download shows progress, and is never done', () => {
  const dl = (o) => status(hb('S.S01E02', { state: 'downloading', progress: 0.628, eta: 45, uploaded: 9 * GB, ...o }));
  assert.equal(dl().text, '62%, 1 min left'); assert.equal(dl().tone, 'loading'); assert.equal(dl().bar, 0.628); assert.equal(dl().done, null);
  assert.equal(dl({ eta: 8640000 }).text, '62%');
  assert.equal(dl({ state: 'stoppedDL' }).text, '62%, on hold');
  assert.equal(dl({ state: 'queuedDL' }).text, '62%, queued');
  assert.equal(dl({ state: 'metaDL', has_metadata: false, progress: 0 }).text, 'Getting details');
  assert.equal(dl({ state: 'checkingDL' }).text, 'Checking');
  assert.equal(dl({ progress: 0.9999 }).text, '99%, 1 min left');
});
test('rule texts in the group headers', () => {
  assert.equal(ruleText(DEFAULT_RULES.hebits), '3 days, 7 for packs, or 1:1');
  assert.equal(ruleText(DEFAULT_RULES.speedapp), '48 hours or 1:1');
  assert.equal(ruleText(DEFAULT_RULES.public), '6 hours or 10x uploaded');
});
