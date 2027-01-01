// Everything qBittorrent told us, kept up to date from sync/maindata.
import { hostOf } from './tracker.js';

// Only these are kept. `tracker` and `magnet_uri` hold passkeys, so they never get past this file.
const FIELDS = ['name', 'category', 'private', 'has_metadata', 'state', 'progress', 'size', 'total_size', 'downloaded', 'uploaded', 'completed', 'amount_left',
  'ratio', 'eta', 'seeding_time', 'num_seeds', 'num_complete', 'num_leechs', 'num_incomplete', 'added_on', 'last_activity', 'dlspeed', 'upspeed',
  'completion_on', 'availability', 'save_path', 'force_start', 'seq_dl', 'super_seeding', 'dl_limit', 'up_limit', 'ratio_limit', 'seeding_time_limit', 'inactive_seeding_time_limit'];
const BLANK = { name: '', category: '', tags: [], host: '', private: null, state: 'unknown', progress: 0, size: 0, downloaded: 0, uploaded: 0, seeding_time: 0 };

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

export class Store {
  rid = 0;
  torrents = new Map();
  categories = new Map();
  tags = new Set();
  server = {};

  // The next answer will be a full one. What's on screen stays until then.
  reset() { this.rid = 0; }

  apply(data) {
    const changed = new Set(), removed = new Set();
    const torrents = data.torrents || {};
    if (data.full_update) {
      for (const hash of this.torrents.keys()) if (!own(torrents, hash)) removed.add(hash);
      this.categories.clear();
      this.tags.clear();
      this.server = {};
    }
    for (const hash of data.torrents_removed || []) removed.add(hash);
    for (const hash of removed) this.torrents.delete(hash);

    for (const [hash, fields] of Object.entries(torrents)) {
      const t = this.torrents.get(hash) || { hash, ...BLANK };
      for (const k of FIELDS) if (own(fields, k)) t[k] = fields[k];
      if (own(fields, 'tags')) t.tags = fields.tags.split(',').map((s) => s.trim()).filter(Boolean);
      if (own(fields, 'tracker')) t.host = hostOf(fields.tracker) || t.host;
      this.torrents.set(hash, t);
      changed.add(hash);
    }
    for (const [name, c] of Object.entries(data.categories || {})) this.categories.set(name, { ...this.categories.get(name), ...c });
    for (const name of data.categories_removed || []) this.categories.delete(name);
    for (const name of data.tags || []) this.tags.add(name);
    for (const name of data.tags_removed || []) this.tags.delete(name);
    Object.assign(this.server, data.server_state);
    this.rid = data.rid;
    return { changed, removed };
  }
}
