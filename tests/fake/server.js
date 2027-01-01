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

const unix = () => Math.floor(Date.now() / 1000);
let torrents, server, rid, sent, log = [], needLogin = false, loggedIn = false, broken = false;

function reset() {
  const now = unix();
  torrents = new Map(saved.slice(0, COUNT).map((t) => [t.hash, { ...t, fields: { ...t.fields, added_on: now - t.ago, last_activity: now - t.active_ago } }]));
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
  if (full) Object.assign(out, { full_update: true, torrents: Object.fromEntries(now), categories: {}, tags: [], server_state: server, trackers: { [saved[0].trackers[0]]: [saved[0].hash] } });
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
const trackers = (t) => t.trackers.map((url) => ({ url, tier: 0, status: t.failing ? 4 : 2, msg: t.failing ? 'unregistered torrent' : '' }));

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), body = await new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)).on('end', () => ok(s)); });
  const json = (v, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
  const text = (v, code = 200) => { res.writeHead(code, { 'content-type': 'text/plain' }); res.end(v); };
  const session = !needLogin || loggedIn;

  if (url.pathname === '/_test') {
    if (req.method === 'GET') return json({ log });
    const o = JSON.parse(body);
    if (o.restart) reset();
    if ('freeze' in o) broken = o.freeze;
    if ('login' in o) { needLogin = o.login; loggedIn = false; }
    for (const [h, f] of Object.entries(o.set || {})) Object.assign(torrents.get(h).fields, f);
    for (const h of o.remove || []) torrents.delete(h);
    server = { ...server, ...o.server };
    log = [];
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
  if (api === 'torrents/files') return t ? json(t.files) : text('', 404);
  if (api === 'torrents/trackers') return t ? json([{ url: '** [DHT] **', tier: -1, status: 0, msg: '' }, ...trackers(t)]) : text('', 404);
  if (api === 'torrents/info') return json([...torrents.values()].filter((x) => x.fields.private && !/^stopped/.test(x.fields.state)).map((x) => ({ hash: x.hash, ...x.fields, trackers: trackers(x) })));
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
