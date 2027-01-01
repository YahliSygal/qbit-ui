import test from 'node:test';
import assert from 'node:assert/strict';
import { size, speed, duration, ratio, date, count } from '../../src/js/format.js';

test('sizes are decimal', () => {
  const c = { 0: '0', 500: '1 KB', 24e6: '24 MB', 720e6: '720 MB', 999.7e6: '1.0 GB', 24.6e9: '24.6 GB', 3e9: '3.0 GB', 412.3e9: '412 GB', 1.2e12: '1.2 TB' };
  for (const [b, s] of Object.entries(c)) assert.equal(size(Number(b)), s);
});
test('sizes in a sentence drop a bare .0', () => { assert.equal(size(20e9, true), '20 GB'); assert.equal(size(61.8e9, true), '61.8 GB'); });
test('odd sizes do not print NaN', () => { for (const v of [undefined, null, NaN, -1]) assert.equal(size(v), '0'); });
test('speeds', () => {
  assert.equal(speed(0), '0'); assert.equal(speed(300), '1 KB/s'); assert.equal(speed(640e3), '640 KB/s');
  assert.equal(speed(999.9e3), '1.0 MB/s'); assert.equal(speed(11.4e6), '11.4 MB/s'); assert.equal(speed(1.25e9), '1.25 GB/s');
});
test('durations round up, so they never promise too little', () => {
  const c = [[1, '1 min'], [60, '1 min'], [61, '2 min'], [3600, '1h'], [3601, '2h'], [18000, '5h'], [86400, '1d'], [151200, '1d 18h'], [417600, '4d 20h'], [3599, '1h'], [86399, '1d']];
  for (const [s, t] of c) assert.equal(duration(s), t);
});
test('ratio', () => { assert.equal(ratio(0.84), '0.84'); assert.equal(ratio(-1), '∞'); assert.equal(ratio(2.1), '2.10'); });
test('dates', () => {
  const now = new Date(2027, 0, 1, 12), at = (...a) => new Date(...a) / 1000;
  assert.equal(date(at(2026, 11, 29, 19, 48), now), '29 Dec 19:48');
  assert.equal(date(at(2025, 2, 3, 9, 5), now), '3 Mar 2025');
  assert.equal(date(0, now), ''); assert.equal(date(-1, now), '');
});
test('counts', () => { assert.equal(count(1, 'torrent'), '1 torrent'); assert.equal(count(1200, 'torrent'), '1,200 torrents'); });
