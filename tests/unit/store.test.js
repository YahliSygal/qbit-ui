import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../../src/js/store.js';

const PK = 'deadbeef'.repeat(4);
const full = (torrents, o = {}) => ({ rid: 1, full_update: true, torrents, server_state: { dl_info_speed: 5, up_info_speed: 1 }, categories: { a: { name: 'a' } }, tags: ['x', 'y'], ...o });

test('a full update replaces everything', () => {
  const s = new Store();
  s.apply(full({ h1: { name: 'one' }, h2: { name: 'two' } }));
  const r = s.apply(full({ h2: { name: 'two' } }));
  assert.deepEqual([...s.torrents.keys()], ['h2']); assert.deepEqual([...r.removed], ['h1']);
});
test('a partial update merges only the fields it brings', () => {
  const s = new Store();
  s.apply(full({ h1: { name: 'one', upspeed: 1, tags: 'hebits, hebits-pack' }, h2: { name: 'two' } }));
  const r = s.apply({ rid: 2, torrents: { h1: { upspeed: 9 } }, server_state: { dl_info_speed: 7 } });
  const t = s.torrents.get('h1');
  assert.equal(t.upspeed, 9); assert.equal(t.name, 'one'); assert.deepEqual(t.tags, ['hebits', 'hebits-pack']);
  assert.deepEqual([...r.changed], ['h1']); assert.equal(s.rid, 2);
  assert.equal(s.server.dl_info_speed, 7); assert.equal(s.server.up_info_speed, 1);
});
test('a category update merges too: it can bring only the field that changed', () => {
  const s = new Store();
  s.apply(full({}, { categories: { a: { name: 'a', savePath: '/x', download_path: '/d' } } }));
  s.apply({ rid: 2, categories: { a: { savePath: '/y' } } });
  assert.deepEqual(s.categories.get('a'), { name: 'a', savePath: '/y', download_path: '/d' });
});
test('removals', () => {
  const s = new Store();
  s.apply(full({ h1: {}, h2: {} }));
  const r = s.apply({ rid: 2, torrents_removed: ['h1'], categories_removed: ['a'], tags_removed: ['x'], tags: ['z'] });
  assert.deepEqual([...s.torrents.keys()], ['h2']); assert.deepEqual([...r.removed], ['h1']);
  assert.equal(s.categories.size, 0); assert.deepEqual([...s.tags], ['y', 'z']);
});
test('passkeys never get into the store', () => {
  const s = new Store();
  s.apply(full({ h1: { name: 'n', tracker: `https://hebits.net/${PK}/announce`, magnet_uri: `magnet:?tr=${PK}`, comment: PK } }, { trackers: { [`https://hebits.net/${PK}/announce`]: ['h1'] } }));
  assert.equal(s.torrents.get('h1').host, 'hebits.net');
  assert.ok(!JSON.stringify([...s.torrents, s.server]).includes(PK));
});
test('the last known host stays when the tracker goes empty', () => {
  const s = new Store();
  s.apply(full({ h1: { tracker: 'https://speedapp.io/x' } }));
  s.apply({ rid: 2, torrents: { h1: { tracker: '' } } });
  assert.equal(s.torrents.get('h1').host, 'speedapp.io');
});
test('reset asks for everything again but keeps the data on screen', () => {
  const s = new Store(); s.apply(full({ h1: {} })); s.reset();
  assert.equal(s.rid, 0); assert.equal(s.torrents.size, 1);
});
test('a torrent named __proto__ is harmless', () => {
  const s = new Store();
  s.apply(JSON.parse('{"rid":1,"full_update":true,"torrents":{"h1":{"__proto__":{"x":1},"name":"__proto__"}}}'));
  assert.equal(s.torrents.get('h1').name, '__proto__'); assert.equal({}.x, undefined);
});
