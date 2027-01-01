// A pretend qBittorrent: serves dist/ the way the real one does, and answers the API from torrents.json.
//   node tests/fake/server.js [port] [how many torrents]
// Tests steer it with POST /_test: { freeze, restart, login, set: { hash: fields }, remove: [hashes], server: {...} }, and read GET /_test for the request log.
import { createServer } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const PORT = Number(process.argv[2] || 18270), COUNT = Number(process.argv[3] || 500);
const DIST = new URL('../../dist/', import.meta.url).pathname;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const saved = JSON.parse(readFileSync(new URL('torrents.json', import.meta.url)));

const savedPreferences = JSON.parse(readFileSync(new URL('preferences.json', import.meta.url)));

const unix = () => Math.floor(Date.now() / 1000);
let preferences, categories, torrents, server, rid, sent, refuse = '', posts = [], log = [], needLogin = false, loggedIn = false, broken = false;

function reset() {
  preferences = { ...savedPreferences };
  categories = { Sonarr: { name: 'Sonarr', savePath: '/data/sonarr' }, Radarr: { name: 'Radarr', savePath: '/data/radarr' }, 'hebits-seed': { name: 'hebits-seed', savePath: '/data/seeds' }, books: { name: 'books', savePath: '', download_path: '/data/unfinished' } };
  const now = unix();
  torrents = new Map(saved.slice(0, COUNT).map((t) => [t.hash, { ...t, files: structuredClone(t.files), fields: { ...t.fields, added_on: now - t.ago, completion_on: t.fields.progress < 1 ? -1 : now - Math.floor(t.fields.seeding_time), last_activity: now - t.active_ago } }]));
  server = { connection_status: 'connected', dl_info_speed: 11.4e6, up_info_speed: 7.1e6, dl_info_data: 41e9, up_info_data: 96e9, total_peer_connections: 48, free_space_on_disk: 1.2e12, use_alt_speed_limits: false, queueing: true };
  rid = 0;
  sent = null;
}
reset();

let ticked = Date.now();
function tick() {
  const s = (Date.now() - ticked) / 1000;
  ticked = Date.now();
  for (const { fields: f } of torrents.values()) {
    if (/^(uploading|stalledUP|forcedUP)$/.test(f.state)) f.seeding_time += s;
    if (f.upspeed) f.uploaded += f.upspeed * s;
  }
}

const whole = (f) => ({ ...f, seeding_time: Math.floor(f.seeding_time), uploaded: Math.floor(f.uploaded) });
function maindata(asked) {
  tick();
  const now = new Map([...torrents].map(([h, t]) => [h, whole(t.fields)]));
  const full = !sent || asked !== rid;
  const out = { rid: ++rid };
  if (full) Object.assign(out, { full_update: true, torrents: Object.fromEntries(now), categories, tags: ['hebits', 'hebits-done', 'hebits-pack', 'hebits-points', 'hebits-ratio', 'movies'], server_state: server, trackers: { [saved[0].trackers[0]]: [saved[0].hash] } });
  else {
    const diff = {};
    for (const [h, f] of now) {
      const old = sent.get(h), d = old ? Object.fromEntries(Object.entries(f).filter(([k, v]) => v !== old[k])) : f;
      if (Object.keys(d).length) diff[h] = d;
    }
    const gone = [...sent.keys()].filter((h) => !now.has(h));
    if (Object.keys(diff).length) out.torrents = diff;
    if (gone.length) out.torrents_removed = gone;
    out.server_state = server;
  }
  sent = now;
  return out;
}
const LIMITS = { ratioLimit: 'ratio_limit', seedingTimeLimit: 'seeding_time_limit', inactiveSeedingTimeLimit: 'inactive_seeding_time_limit' };
function act(api, form) {
  const some = (form.hashes || form.hash || '').split('|').map((h) => torrents.get(h)).filter(Boolean), on = form.value === 'true';
  const end = (f) => (f.progress < 1 ? 'DL' : 'UP'), run = (f, forced) => Object.assign(f, { force_start: forced, state: f.progress < 1 ? (forced ? 'forcedDL' : 'downloading') : forced ? 'forcedUP' : 'stalledUP' });
  const tags = (f, change) => (f.tags = [...change(new Set(f.tags.split(', ').filter(Boolean)))].join(', '));
  const DO = {
    'torrents/stop': (f) => Object.assign(f, { state: 'stopped' + end(f), force_start: false, upspeed: 0, dlspeed: 0 }), 'torrents/start': (f) => run(f, false), 'torrents/setForceStart': (f) => run(f, on),
    'torrents/setCategory': (f) => (f.category = form.category), 'torrents/rename': (f) => (f.name = form.name), 'torrents/setLocation': (f) => (f.save_path = form.location),
    'torrents/addTags': (f) => tags(f, (s) => new Set([...s, ...form.tags.split(',')])), 'torrents/removeTags': (f) => tags(f, (s) => new Set([...s].filter((x) => !form.tags.split(',').includes(x)))),
    'torrents/toggleSequentialDownload': (f) => (f.seq_dl = !f.seq_dl), 'torrents/setSuperSeeding': (f) => (f.super_seeding = on),
    'torrents/setDownloadLimit': (f) => (f.dl_limit = Number(form.limit)), 'torrents/setUploadLimit': (f) => (f.up_limit = Number(form.limit)),
    'torrents/setShareLimits': (f) => { for (const [k, v] of Object.entries(LIMITS)) f[v] = Number(form[k]); },
  }[api];
  if (DO) for (const t of some) DO(t.fields);
  if (api === 'torrents/delete') for (const t of some) torrents.delete(t.hash);
  if (api === 'torrents/filePrio') some[0].files[form.id].priority = Number(form.priority);
  if (api === 'torrents/renameFile') some[0].files.find((f) => f.name === form.oldPath).name = form.newPath;
  if (api === 'app/setPreferences') for (const [k, v] of Object.entries(JSON.parse(form.json))) if (k in preferences && k !== 'async_io_threads') preferences[k] = v; // that one it "refuses"
  return api === 'torrents/add' ? 'Ok.' : '';
}
const trackers = (t) => t.trackers.map((url) => ({ url, tier: 0, status: t.failing ? 4 : 2, msg: t.failing ? 'unregistered torrent' : '' }));

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), body = await new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)).on('end', () => ok(s)); });
  const json = (v, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
  const text = (v, code = 200) => { res.writeHead(code, { 'content-type': 'text/plain' }); res.end(v); };
  const session = !needLogin || loggedIn;

  if (url.pathname === '/_test') {
    if (req.method === 'GET') return json({ log, posts });
    const o = JSON.parse(body);
    if (o.restart) reset();
    if ('freeze' in o) broken = o.freeze;
    if ('login' in o) { needLogin = o.login; loggedIn = false; }
    for (const [h, f] of Object.entries(o.set || {})) Object.assign(torrents.get(h).fields, f);
    for (const h of o.remove || []) torrents.delete(h);
    server = { ...server, ...o.server };
    refuse = o.refuse || '';
    log = [];
    posts = [];
    return json({});
  }
  log.push(`${req.method} ${url.pathname}`);
  if (broken) return req.socket.destroy();

  const api = /^\/api\/v2\/(.+)$/.exec(url.pathname)?.[1];
  const t = torrents.get(url.searchParams.get('hash'));
  if (api === 'auth/login') {
    const ok = new URLSearchParams(body).get('password') === 'right';
    loggedIn ||= ok;
    return text(ok ? 'Ok.' : 'Fails.');
  }
  if (api && !session) return text('Forbidden', 403);
  if (api === 'sync/maindata') return json(maindata(Number(url.searchParams.get('rid'))));
  if (api === 'torrents/files') return t ? json(t.files.map((f, index) => ({ index, progress: 1, priority: 1, ...f }))) : text('', 404);
  if (api === 'torrents/trackers') return t ? json([{ url: '** [DHT] **', tier: -1, status: 0, msg: '' }, ...trackers(t)]) : text('', 404);
  if (api === 'torrents/info' && url.searchParams.has('hashes')) return json(url.searchParams.get('hashes').split('|').map((h) => ({ hash: h, ...torrents.get(h)?.fields })));
  if (api === 'torrents/info') return json([...torrents.values()].filter((x) => x.fields.private && !/^stopped/.test(x.fields.state)).map((x) => ({ hash: x.hash, ...x.fields, trackers: trackers(x) })));
  if (api === 'torrents/properties') return t ? json({ up_speed_avg: 111e3, total_wasted: 0, reannounce: 1290, nb_connections: 6, nb_connections_limit: 100, pieces_num: 3077, piece_size: 8388608, completion_date: t.fields.completion_on }) : text('', 404);
  if (api === 'sync/torrentPeers') return json({ rid: 1, full_update: true, peers: { '203.0.113.24:6881': { ip: '203.0.113.24', port: 6881, client: '<b>qBittorrent</b> 5.1', progress: 0.71, dl_speed: 0, up_speed: 1.9e6, uploaded: 2.2e9 }, '[2001:db8::1]:51413': { ip: '2001:db8::1', port: 51413, client: 'Deluge 2.1', progress: 0.12, dl_speed: 0, up_speed: 0, uploaded: 0 } } });
  if (api === 'app/preferences') return json(preferences);
  if (api === 'app/version') return text('v5.1.0');
  if (api === 'log/main') return json([{ id: 0, timestamp: unix(), type: 1, message: 'Started <b>fine</b>' }, { id: 1, timestamp: unix(), type: 4, message: `Tracker error: https://hebits.net/${'PASSKEY'.repeat(5)}/announce` }, { id: 2, timestamp: unix(), type: 8, message: 'Disk is full' }]);
  if (api === 'torrents/export') return text('d4:infode');
  if (api && req.method === 'POST') {
    const form = Object.fromEntries(new URLSearchParams(body));
    posts.push({ api, ...(api === 'torrents/add' ? { body } : form) });
    if (refuse) return text(refuse, 409);
    return text(act(api, form));
  }
  if (api) return text('', 404);

  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  for (const side of session ? ['private', 'public'] : ['public']) {
    const file = join(DIST, side, path);
    if (!statSync(file, { throwIfNoEntry: false })?.isFile()) continue;
    res.writeHead(200, { 'content-type': MIME[extname(file)], 'cache-control': path.endsWith('.html') ? 'no-store' : 'private, max-age=43200', 'x-content-type-options': 'nosniff' });
    return res.end(readFileSync(file));
  }
  text('Unacceptable file type, only regular file is allowed.', 500);
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}`));
