import test from 'node:test';
import assert from 'node:assert/strict';
import { COLUMN } from '../../src/js/columns.js';

const text = (key, state, o = {}) => COLUMN[key].cell({ t: { state, dlspeed: 0, upspeed: 0, ...o }, stopped: state.startsWith('stopped') }).text;
test('a stalled torrent says so where its speed would be', () => {
  assert.equal(text('up', 'stalledUP'), 'Stalled'); assert.equal(text('down', 'stalledUP'), '0');
  assert.equal(text('down', 'stalledDL'), 'Stalled'); assert.equal(text('up', 'stalledDL'), '0');
  assert.equal(text('up', 'stalledDL', { upspeed: 5e3 }), '5 KB/s');
});
test('others do not', () => {
  assert.equal(text('up', 'forcedUP'), '0'); assert.equal(text('up', 'stoppedUP'), 'Paused'); assert.equal(text('up', 'uploading', { upspeed: 5e3 }), '5 KB/s');
});
