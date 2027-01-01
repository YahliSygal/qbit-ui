// What the details panel says, as plain text.
import { isSeeder, hostOf } from './tracker.js';
import { isPack, toGoal, ruleHours } from './rules.js';
import { size, speed, duration, date } from './format.js';

// The sites count this themselves and qBittorrent can't see it, so it's counted from the day it was added.
const DEADLINE = { hebits: 7, speedapp: 30 }, PACK_DEADLINE = 20;

function deadline(r, now) {
  const days = DEADLINE[r.tracker.id];
  if (!days) return null;
  const at = (d) => date(r.t.added_on + d * 86400, new Date(now * 1000));
  if (r.tracker.id !== 'hebits' || (isSeeder(r.t) && !r.pack)) return `about ${at(days)}`;
  // Outside the seeder "pack" is only assumed, so the nearer date has to be there too.
  return r.t.tags.includes('hebits-pack') ? `about ${at(PACK_DEADLINE)}` : `about ${at(days)}, or ${at(PACK_DEADLINE)} for a pack`;
}

const pieceSize = (b) => (b >= 1048576 ? `${Math.round(b / 1048576)} MB` : `${Math.round(b / 1024)} KB`);

export function overview(r, p, rules, now = Date.now() / 1000) {
  const { t, seeding } = r, rule = r.tracker.rule && rules[r.tracker.rule], clock = new Date(now * 1000), out = [];
  if (rule && r.complete && seeding.done === false && seeding.tone === 'owes') {
    const more = toGoal(t, rule);
    out.push([`To reach ${rule.ratio === 1 ? '1:1' : rule.ratio + 'x'}`, size(more, true) + (t.upspeed > 0 ? `, about ${duration(more / t.upspeed)}` : '')]);
    const total = ruleHours(rule, isPack(t, r.tracker));
    out.push(['Or keep seeding', `${duration(seeding.left)} of ${total >= 72 && total % 24 === 0 ? `${total / 24} days` : `${total} hours`}`]);
  } else out.push([r.complete ? 'Seeding' : 'Downloading', seeding.text]);
  const due = seeding.done === true ? null : deadline(r, now);
  if (due) out.push(['Hit and run deadline', due]);
  out.push(
    ['Uploaded', size(t.uploaded, true) + (p.up_speed_avg > 0 ? `, avg ${speed(p.up_speed_avg)}` : '')],
    ['Downloaded', `${size(t.completed, true)}, ${size(p.total_wasted, true)} wasted`],
    ['Next announce', p.reannounce > 0 && !r.stopped ? `in ${duration(p.reannounce)}` : 'None'],
    ['Added', date(t.added_on, clock)],
    ['Finished', date(p.completion_date, clock) || 'Not yet'],
    ['Last active', now - t.last_activity < 60 ? 'Now' : date(t.last_activity, clock) || 'Never'],
    ['Availability', t.availability >= 0 ? `${t.availability.toFixed(1)} copies` : 'Unknown'],
    ['Connections', p.nb_connections_limit > 0 ? `${p.nb_connections} of ${p.nb_connections_limit}` : String(p.nb_connections)],
    ['Pieces', p.pieces_num > 0 ? `${p.pieces_num.toLocaleString('en-US')} of ${pieceSize(p.piece_size)}` : 'Unknown'],
  );
  return out;
}

// Trackers write these messages, and some put the announce address in them.
export const redact = (s) => (s || '').replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, '(address hidden)').replace(/[a-z0-9_-]{20,}/gi, '(hidden)');

const STATUS = ['Off', 'Not contacted yet', 'Working', 'Updating', 'Not working'];
const known = (n) => (n >= 0 ? String(n) : '');

// `key` is the raw address, to tell rows apart. It's never shown.
export function trackerRows(list, isPrivate) {
  return list.filter((x) => x.tier >= 0 || !isPrivate).map((x) => ({
    key: x.url,
    name: x.tier < 0 && !hostOf(x.url) ? x.url.replace(/[^a-z]/gi, '') : hostOf(x.url) + (isPrivate ? ' (passkey hidden)' : ''),
    status: STATUS[x.status] || 'Unknown', tone: x.status === 2 ? 'done' : x.status === 4 ? 'red' : '',
    seeds: known(x.num_seeds), peers: known(x.num_leeches), downloaded: known(x.num_downloaded), message: redact(x.msg) || 'None',
  }));
}

// What a limit typed in KiB/s comes to.
export function limitText(typed) {
  if (!/^\d+$/.test(typed.trim())) return 'Type a whole number';
  return Number(typed) ? speed(Number(typed) * 1024) : 'No limit';
}
