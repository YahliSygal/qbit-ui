// The only file that talks to qBittorrent. This version only reads: GET requests, nothing else.

export class SessionEnded extends Error {}

// A frozen qBittorrent accepts the connection and never answers, so waiting has to end somewhere.
const TIMEOUT = 30000;

let last = Promise.resolve();

// One request at a time: each waits for the one before it.
function get(path, params = {}) {
  const run = async () => {
    const r = await fetch(`api/v2/${path}?${new URLSearchParams(params)}`, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT) });
    if (r.status === 403) throw new SessionEnded();
    if (!r.ok) throw new Error(`${path} answered ${r.status}`);
    return r.json();
  };
  const result = last.then(run);
  last = result.catch(() => {});
  return result;
}

export const maindata = (rid) => get('sync/maindata', { rid });
export const files = (hash) => get('torrents/files', { hash });
export const trackers = (hash) => get('torrents/trackers', { hash });
export const runningPrivate = () => get('torrents/info', { filter: 'running', private: true, includeTrackers: true });
