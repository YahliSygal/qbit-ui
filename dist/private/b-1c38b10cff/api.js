// The only file that talks to qBittorrent. Everything that can change something is a post() in the second half.

export class SessionEnded extends Error {}
// qBittorrent answered, and the answer was no.
export class Refused extends Error {
  constructor(path, status, body) { super(`${path} answered ${status}`); this.status = status; this.body = body; }
}

// A frozen qBittorrent accepts the connection and never answers, so waiting has to end somewhere.
const TIMEOUT = 30000;

let last = Promise.resolve();

// One request at a time: each waits for the one before it.
function send(path, query, options) {
  const run = async () => {
    const r = await fetch(`api/v2/${path}${query}`, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT), ...options });
    if (r.status === 403) throw new SessionEnded();
    if (!r.ok) throw new Refused(path, r.status, await r.text());
    return r;
  };
  const result = last.then(run);
  last = result.catch(() => {});
  return result;
}
const get = async (path, params = {}) => (await send(path, `?${new URLSearchParams(params)}`)).json();
const post = async (path, form) => (await send(path, '', { method: 'POST', body: form instanceof FormData ? form : new URLSearchParams(form) })).text();

// --- reading
export const maindata = (rid) => get('sync/maindata', { rid });
export const properties = (hash) => get('torrents/properties', { hash });
export const files = (hash) => get('torrents/files', { hash });
export const trackers = (hash) => get('torrents/trackers', { hash });
export const peers = (hash) => get('sync/torrentPeers', { hash, rid: 0 });
export const info = (hashes) => get('torrents/info', { hashes });
export const runningPrivate = () => get('torrents/info', { filter: 'running', private: true, includeTrackers: true });
export const preferences = () => get('app/preferences');
export const version = async () => (await send('app/version', '')).text();
export const log = (levels) => get('log/main', levels);
export const torrentFile = async (hash) => (await send('torrents/export', `?${new URLSearchParams({ hash })}`)).blob();

// --- changing. `hashes` is always a list joined with |, never the word for every torrent.
export const stop = (hashes) => post('torrents/stop', { hashes });
export const start = (hashes) => post('torrents/start', { hashes });
export const setForceStart = (hashes, value) => post('torrents/setForceStart', { hashes, value });
export const reannounce = (hashes) => post('torrents/reannounce', { hashes });
export const recheck = (hashes) => post('torrents/recheck', { hashes });
export const remove = (hashes, deleteFiles) => post('torrents/delete', { hashes, deleteFiles });
export const setCategory = (hashes, category) => post('torrents/setCategory', { hashes, category });
export const addTags = (hashes, tags) => post('torrents/addTags', { hashes, tags });
export const removeTags = (hashes, tags) => post('torrents/removeTags', { hashes, tags });
export const rename = (hash, name) => post('torrents/rename', { hash, name });
export const setLocation = (hashes, location) => post('torrents/setLocation', { hashes, location });
export const toggleInOrder = (hashes) => post('torrents/toggleSequentialDownload', { hashes });
export const setSuperSeeding = (hashes, value) => post('torrents/setSuperSeeding', { hashes, value });
export const setDownloadLimit = (hashes, limit) => post('torrents/setDownloadLimit', { hashes, limit });
export const setUploadLimit = (hashes, limit) => post('torrents/setUploadLimit', { hashes, limit });
export const setShareLimits = (limits) => post('torrents/setShareLimits', limits);
export const queue = (hashes, where) => ({
  top: () => post('torrents/topPrio', { hashes }), up: () => post('torrents/increasePrio', { hashes }),
  down: () => post('torrents/decreasePrio', { hashes }), bottom: () => post('torrents/bottomPrio', { hashes }),
})[where]();
export const setFilePriority = (hash, id, priority) => post('torrents/filePrio', { hash, id, priority });
export const renameFile = (hash, oldPath, newPath) => post('torrents/renameFile', { hash, oldPath, newPath });
export const banPeer = (peers) => post('transfer/banPeers', { peers });
export const setPreferences = (changes) => post('app/setPreferences', { json: JSON.stringify(changes) });
export const editCategory = (form) => post('torrents/editCategory', form);
export const add = (form) => post('torrents/add', form);
