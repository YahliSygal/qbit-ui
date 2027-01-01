import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { build } from '../../build.js';

const root = new URL('../../', import.meta.url).pathname;
const tree = (dir) => Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => [join(f.parentPath, f.name).slice(dir.length), readFileSync(join(f.parentPath, f.name), 'utf8')]));
const source = Object.entries(tree(join(root, 'src')));

test('dist is the current build, so what gets pulled is what was tested', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'qbit-ui-'));
  try { build(tmp); assert.deepEqual(tree(join(root, 'dist')), tree(tmp)); } finally { rmSync(tmp, { recursive: true }); }
});
test('pages point at the build folder, with the content policy in place', () => {
  const dist = tree(join(root, 'dist')), folder = readdirSync(join(root, 'dist/private')).find((f) => f.startsWith('b-'));
  for (const page of ['/private/index.html', '/public/index.html']) {
    assert.ok(dist[page].includes(`src="${folder}/`)); assert.ok(!dist[page].includes('__BUILD__'));
    assert.ok(dist[page].includes(`content="default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'"`));
  }
});
test('no HTML from text, no inline scripts, no outside addresses', () => {
  for (const [name, text] of source) {
    assert.doesNotMatch(text, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(/, name);
    assert.doesNotMatch(text, /<script(?![^>]*\ssrc=)|\son\w+="/, name);
    assert.doesNotMatch(text.replace('http://www.w3.org/2000/svg', ''), /https?:\/\/\w/, name);
  }
});
test('only api.js and the login page talk to qBittorrent, and api.js changes things only through its list', () => {
  assert.deepEqual(source.filter(([, text]) => /fetch\(/.test(text)).map(([n]) => n).sort(), ['/js/api.js', '/js/login.js']);
  for (const [name, text] of source) assert.doesNotMatch(text, /hashes[:=] ?['"]?all/, name); // start with "all" takes force start off the seeder's torrents
  const api = source.find(([n]) => n === '/js/api.js')[1];
  const posts = [...api.matchAll(/post\('([^']+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(posts, ['app/setPreferences', 'torrents/add', 'torrents/addTags', 'torrents/bottomPrio', 'torrents/decreasePrio', 'torrents/delete', 'torrents/editCategory', 'torrents/filePrio', 'torrents/increasePrio', 'torrents/reannounce', 'torrents/recheck', 'torrents/removeTags', 'torrents/rename', 'torrents/renameFile',
    'torrents/setCategory', 'torrents/setDownloadLimit', 'torrents/setForceStart', 'torrents/setLocation', 'torrents/setShareLimits', 'torrents/setSuperSeeding', 'torrents/setUploadLimit', 'torrents/start', 'torrents/stop',
    'torrents/toggleSequentialDownload', 'torrents/topPrio', 'transfer/banPeers']);
});
