import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, payload, risks, advancedFields, notTaken, categoryForm, orderFromNames, namesFromOrder, SHOWN } from '../../src/js/settings.js';
import { trackerOf } from '../../src/js/tracker.js';
import { derive } from '../../src/js/view.js';
import { DEFAULT_RULES, ruleText } from '../../src/js/rules.js';
import { loadPrefs, DEFAULT_PREFS } from '../../src/js/prefs.js';

test('typed values', () => {
  assert.deepEqual(parse('number', ' 45 '), { value: 45 }); assert.deepEqual(parse('number', '-1'), { value: -1 }); assert.deepEqual(parse('decimal', '1.5'), { value: 1.5 });
  for (const s of ['', '1.5', 'x', '1e3', '--1']) assert.ok(parse('number', s).error, s);
  assert.deepEqual(parse('rate', '600000'), { value: 614400000 }); assert.deepEqual(parse('rate', '0'), { value: 0 }); assert.ok(parse('rate', '-1').error);
  assert.deepEqual(parse('text', ' a '), { value: ' a ' }); assert.ok(parse('port', '0').error); assert.ok(parse('port', '65536').error); assert.deepEqual(parse('port', '48147'), { value: 48147 });
});
test('only what changed is sent', () => assert.deepEqual(payload({ dht: true }, { dht: false, pex: false, max_ratio: -1, max_ratio_enabled: false }), { dht: true }));
test('settings that only save as a pair go out as a pair', () => {
  const now = { schedule_from_hour: 7, schedule_from_min: 0, schedule_to_hour: 17, schedule_to_min: 0, max_ratio_enabled: false, max_ratio: -1, max_seeding_time: 60, max_seeding_time_enabled: true };
  assert.deepEqual(payload({ schedule_from_hour: 8 }, now), { schedule_from_hour: 8, schedule_from_min: 0 });
  assert.deepEqual(payload({ schedule_to_min: 30 }, now), { schedule_to_min: 30, schedule_to_hour: 17 });
  assert.deepEqual(payload({ max_ratio_enabled: true }, now), { max_ratio_enabled: true, max_ratio: -1 });
  assert.deepEqual(payload({ max_seeding_time: 90 }, now), { max_seeding_time: 90, max_seeding_time_enabled: true });
});
test('what can lock him out', () => {
  assert.deepEqual(risks({ dht: true }), []);
  for (const k of ['web_ui_port', 'web_ui_address', 'web_ui_username', 'web_ui_password', 'bypass_local_auth', 'bypass_auth_subnet_whitelist_enabled', 'bypass_auth_subnet_whitelist', 'use_https', 'web_ui_domain_list', 'web_ui_host_header_validation_enabled', 'alternative_webui_path', 'web_ui_reverse_proxy_enabled'])
    assert.equal(risks({ [k]: 1 }).length, 1, k);
  assert.ok(!risks({ web_ui_password: 'secret99' }).join().includes('secret99'));
});
test('advanced: everything else, without RSS, and unknown keys by their own name', () => {
  const prefs = { dht: true, save_path: '/x', rss_refresh_interval: 30, async_io_threads: 10, disk_io_read_mode: 1, proxy_password: 'p', mail_notification_password: 'p', dyndns_password: 'p', brand_new: 'x', a_number: 1.5, scan_dirs: {}, add_trackers_url_list: 'x', alternative_webui_enabled: true, web_ui_username: 'u', banned_IPs: '1\n2' };
  const f = Object.fromEntries(advancedFields(prefs).map((x) => [x.key, x]));
  for (const k of ['dht', 'save_path', 'rss_refresh_interval', 'alternative_webui_enabled', 'web_ui_username']) assert.ok(!(k in f), k);
  assert.equal(f.async_io_threads.label, 'Disk threads'); assert.equal(f.async_io_threads.type, 'number'); assert.equal(f.a_number.type, 'decimal');
  assert.equal(f.disk_io_read_mode.type, 'select'); assert.equal(f.brand_new.label, 'brand_new'); assert.equal(f.banned_IPs.type, 'lines');
  for (const k of ['proxy_password', 'mail_notification_password', 'dyndns_password']) assert.equal(f[k].type, 'password');
  for (const k of ['scan_dirs', 'add_trackers_url_list']) assert.equal(f[k].type, 'fixed', k);
});
test('every dropdown keeps a value it does not know', () => {
  const [f] = advancedFields({ disk_io_type: 9 });
  assert.ok(f.options.some(([v]) => v === 9));
});
test('a value qBittorrent did not take is noticed', () => {
  assert.deepEqual(notTaken({ a: 1, b: 2, web_ui_password: 'x' }, { a: 1, b: 3 }), ['b']);
});
test('a category keeps its own download folder when its save folder changes', () => {
  assert.deepEqual(categoryForm({ name: 'a', savePath: '/x' }, '/y'), { category: 'a', savePath: '/y' });
  assert.deepEqual(categoryForm({ name: 'a', savePath: '/x', download_path: null }, '/y'), { category: 'a', savePath: '/y' });
  assert.deepEqual(categoryForm({ name: 'a', savePath: '/x', download_path: '/d' }, '/y'), { category: 'a', savePath: '/y', downloadPathEnabled: true, downloadPath: '/d' });
  assert.deepEqual(categoryForm({ name: 'a', savePath: '/x', download_path: false }, '/y'), { category: 'a', savePath: '/y', downloadPathEnabled: false, downloadPath: '' });
});
test('order of the groups by name', () => {
  const ids = ['hebits', 'speedapp', 'public', 'host:else.org'];
  assert.equal(namesFromOrder(ids, DEFAULT_RULES), 'HeBits, SpeedApp, Public, else.org');
  assert.deepEqual(orderFromNames('public, HEBITS', ids, DEFAULT_RULES), { value: ['public', 'hebits', 'speedapp', 'host:else.org'] });
  assert.match(orderFromNames('Public, Nope', ids, DEFAULT_RULES).error, /Nope/);
});
test('no key is both on a page and in Advanced', () => assert.equal(advancedFields(Object.fromEntries([...SHOWN].map((k) => [k, 1]))).length, 0));

// --- a tracker he adds himself
const rules = { ...DEFAULT_RULES, 'custom:else.org': { name: 'Else', host: 'else.org', hours: 24, packHours: 24, ratio: 2, margin: 0 } };
const t = { hash: 'h', name: 'n', category: '', tags: [], host: 'tracker.else.org', private: true, has_metadata: true, state: 'uploading', progress: 1, size: 1e9, total_size: 1e9, downloaded: 1e9, uploaded: 0, seeding_time: 3600 };
test('an added tracker gets its name and its rule', () => {
  assert.deepEqual(trackerOf(t, undefined, rules), { id: 'custom:else.org', name: 'Else', rule: 'custom:else.org' });
  assert.equal(derive(t, { rules }).seeding.text, '23h'); assert.equal(ruleText(rules['custom:else.org']), '24 hours or 2x uploaded');
  assert.equal(trackerOf({ ...t, tags: ['hebits'] }, undefined, rules).id, 'hebits');
});
test('the pack tag can be another one', () => {
  const s = { ...t, category: 'hebits-seed', tags: ['hebits', 'big'] };
  assert.equal(derive(s, { rules, packTag: 'big' }).pack, true); assert.equal(derive(s, { rules }).pack, false);
});
test('saved rules are checked one by one', () => {
  const load = (o) => loadPrefs({ getItem: () => JSON.stringify({ v: 1, ...o }) });
  assert.deepEqual(load({ rules: { hebits: { hours: 99, packHours: 200, ratio: 1, margin: 0 }, speedapp: { hours: -1 }, 'custom:a.org': { name: 'A', host: 'a.org', hours: 1, packHours: 1, ratio: 1, margin: 0 }, evil: { hours: 1 } } }).rules,
    { ...DEFAULT_RULES, hebits: { hours: 99, packHours: 200, ratio: 1, margin: 0 }, 'custom:a.org': { name: 'A', host: 'a.org', hours: 1, packHours: 1, ratio: 1, margin: 0 } });
  assert.equal(load({ packTag: '' }).packTag, 'hebits-pack'); assert.equal(load({ rows: 'roomy' }).rows, 'roomy'); assert.equal(load({ rows: 'x' }).rows, DEFAULT_PREFS.rows);
});
