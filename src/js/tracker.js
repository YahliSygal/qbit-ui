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

// `lookedUp`: the hosts torrents/trackers gave, once it was asked.
export function trackerOf(t, lookedUp) {
  if (isSeeder(t) || t.tags.includes('hebits')) return known('hebits');
  const hosts = t.host ? [t.host] : lookedUp || [];
  for (const k of KNOWN) if (hosts.some((h) => byHost(h) === k)) return known(k.id);
  if (t.private === false) return { id: 'public', name: 'Public', rule: 'public' };
  if (hosts.length) return { id: 'host:' + hosts[0], name: hosts[0], rule: null };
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
