// Which tracker a torrent belongs to, and who added it.

const KNOWN = [
  { id: 'hebits', name: 'HeBits', hosts: ['hebits.net'] },
  { id: 'speedapp', name: 'SpeedApp', hosts: ['speedapp.io', 'speedapp.to', 'speedappio.org'] },
];
const known = (id) => ({ id, name: KNOWN.find((k) => k.id === id).name, rule: id });

export const isSeeder = (t) => t.category === 'hebits-seed';

// The host only. Tracker URLs carry a passkey, so nothing else may leave this function.
export function hostOf(url) {
  const m = /^[a-z][a-z0-9+.-]*:\/\/(?:[^/?#@]*@)?(\[[^\]]+\]|[^/:?#]+)/i.exec(url || '');
  return m ? m[1].toLowerCase() : '';
}

const byHost = (host) => KNOWN.find((k) => k.hosts.some((h) => host === h || host.endsWith('.' + h)));

// Private trackers have names. A bare address is a public one, whatever the torrent file claims about itself.
const isAddress = (host) => host.startsWith('[') || /^\d{1,3}(\.\d{1,3}){3}$/.test(host);

// `lookedUp`: the hosts torrents/trackers gave, once it was asked.
// `rules` can hold trackers Yahli added in Settings, as 'custom:<host>'.
export function trackerOf(t, lookedUp, rules = {}) {
  if (isSeeder(t) || t.tags.includes('hebits')) return known('hebits');
  const hosts = t.host ? [t.host] : lookedUp || [];
  for (const k of KNOWN) if (hosts.some((h) => byHost(h) === k)) return known(k.id);
  for (const [id, r] of Object.entries(rules)) if (r.host && hosts.some((h) => h === r.host || h.endsWith('.' + r.host))) return { id, name: r.name, rule: id };
  const named = hosts.filter((h) => !isAddress(h));
  if (t.private === false || (hosts.length && !named.length)) return { id: 'public', name: 'Public', rule: 'public' };
  if (named.length) return { id: 'host:' + named[0], name: named[0], rule: null };
  if (t.has_metadata === false) return { id: 'unknown', name: 'Not known yet', rule: null };
  return { id: 'other', name: 'Other private', rule: null };
}

export const needsTrackerLookup = (t, lookedUp) =>
  !lookedUp && !t.host && t.private !== false && t.has_metadata !== false && !isSeeder(t) && !t.tags.includes('hebits');

export function fromLabel(t) {
  if (isSeeder(t)) {
    if (t.tags.includes('hebits-ratio')) return 'Seeder, ratio';
    if (t.tags.includes('hebits-points')) return 'Seeder, points';
    return 'Seeder';
  }
  return t.category || 'By hand';
}
