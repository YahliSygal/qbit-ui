import test from 'node:test';
import assert from 'node:assert/strict';
import { derive } from '../../src/js/view.js';
import { DEFAULT_RULES } from '../../src/js/rules.js';
import { seederStats, seederStatus, ofText } from '../../src/js/seeder.js';

const GB = 1e9, H = 3600;
const row = (name, gb, tags, o = {}) => derive({ hash: name, name, category: 'hebits-seed', tags: ['hebits', ...tags], host: 'hebits.net', private: true, has_metadata: true, state: 'forcedUP', progress: 1,
  size: gb * GB, total_size: gb * GB, downloaded: gb * GB, uploaded: 0, seeding_time: 0, upspeed: 0, num_complete: 5, ...o }, { rules: DEFAULT_RULES });
const R = 'hebits-ratio', P = 'hebits-points', D = 'hebits-done';

test('only seeder torrents count', () => {
  const s = seederStats([row('a', 10, [R]), row('b', 99, [], { category: 'Sonarr' })], 800);
  assert.equal(s.count, 1); assert.equal(s.held, 10 * GB);
});
test('space, pools and who is finished', () => {
  const s = seederStats([row('a', 200, [R, D], { uploaded: 5 * GB, upspeed: 2e6 }), row('b', 86, [R], { upspeed: 1e6 }), row('c', 126, [P]), row('d', 8, [])], 800);
  assert.equal(s.held, 420 * GB); assert.equal(s.unused, 380 * GB); assert.equal(s.upspeed, 3e6); assert.equal(s.finished, 1); assert.equal(s.owing, 3);
  assert.deepEqual([s.ratio.size, s.ratio.rows.length, s.ratio.finished, s.ratio.uploaded], [286 * GB, 2, 1, 5 * GB]);
  assert.deepEqual([Math.round(s.ratio.share / GB), Math.round(s.points.share / GB)], [533, 267]);
  assert.deepEqual([s.unsorted.size, s.unsorted.rows.length], [8 * GB, 1]);
});
test('a reached goal without the tag still owes', () => assert.equal(seederStats([row('a', 1, [R], { uploaded: 9 * GB, seeding_time: 900 * H })], 800).owing, 1));
test('over the size there is nothing unused, and no negative space', () => assert.equal(seederStats([row('a', 900, [R])], 800).unused, 0));
test('most uploaded first, fewest seeders first', () => {
  const s = seederStats([row('a', 1, [R], { uploaded: 1 }), row('b', 1, [R], { uploaded: 9 }), row('c', 1, [P], { num_complete: 7 }), row('d', 1, [P], { num_complete: 2 })], 800);
  assert.equal(s.ratio.rows.map((r) => r.t.name).join(''), 'ba'); assert.equal(s.points.rows.map((r) => r.t.name).join(''), 'dc');
});
test('the HeBits column', () => {
  assert.deepEqual(seederStatus(row('a', 1, [R, D])), ['Finished', 'done']);
  assert.deepEqual(seederStatus(row('a', 1, [R, 'hebits-pack'], { seeding_time: 52 * H })), ['4d 20h left', '']);
  assert.deepEqual(seederStatus(row('a', 1, [R], { seeding_time: 80 * H })), ['Waiting for HeBits', 'amber']);
  assert.deepEqual(seederStatus(row('a', 1, [R], { state: 'downloading', progress: 0.5, eta: 60 })), ['50%, 1 min left', 'amber']);
  assert.deepEqual(seederStatus(row('a', 1, [R], { state: 'stoppedUP', seeding_time: 70 * H })), ['2h, on hold', '']);
});
test('amount of a share', () => {
  assert.equal(ofText(286 * GB, 533.3 * GB), '286 of 533 GB'); assert.equal(ofText(0, 533 * GB), '0 of 533 GB'); assert.equal(ofText(900e6, 267 * GB), '900 MB of 267 GB');
});
