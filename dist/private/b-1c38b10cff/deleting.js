// What the delete dialog says.
import { isSeeder } from './tracker.js';
import { toGoal } from './rules.js';
import { size, duration, count } from './format.js';

// What deleting this one costs: '' for nothing.
function cost(r) {
  const { done, tone, left } = r.seeding;
  if (!r.complete) return r.tracker.id === 'hebits' && r.t.progress > 0.1 ? 'download' : r.tracker.rule || r.tracker.id === 'unknown' ? '' : 'unknown';
  if (!r.tracker.rule) return 'unknown';
  if (done) return '';
  return tone === 'waiting' ? 'waiting' : left > 0 ? 'owes' : '';
}

const discord = (rows) => rows.some((r) => isSeeder(r.t) && r.seeding.done !== true);

function one(r, rules) {
  const site = r.tracker.name, why = cost(r), plain = { title: 'Delete this torrent?', warn: false, text: '', list: [] };
  if (why === 'unknown') return { ...plain, text: "There's no rule for its tracker, so this page can't tell whether that's safe." };
  if (why === 'download') return { ...plain, warn: true, title: `This one is ${Math.floor(r.t.progress * 100)}% downloaded`, text: 'HeBits counts a download once it\'s past 10%. Deleting it now can turn into a hit and run.' };
  if (why === 'waiting') return { ...plain, warn: true, title: "HeBits hasn't confirmed this one yet", text: 'It seeded long enough by this page\'s count, but HeBits has the last word. Deleting it now can turn into a hit and run.' };
  if (why === 'owes') {
    if (r.tracker.id === 'public') return { ...plain, warn: true, title: `This one has ${duration(r.seeding.left)} of seeding left`, text: 'Its tracker is public, so deleting it now has no penalty.' };
    const more = toGoal(r.t, rules[r.tracker.rule]), time = r.t.upspeed > 0 ? `, about ${duration(more / r.t.upspeed)} at this speed` : '';
    return { ...plain, warn: true, title: `This one still owes ${site} ${duration(r.seeding.left)}`, text: `Deleting it now can turn into a hit and run. It's also safe once it uploads ${size(more, true)} more${time}.` };
  }
  return plain;
}

const LINE = {
  owes: (r) => `${duration(r.seeding.left)} to ${r.tracker.name}`,
  waiting: () => "HeBits hasn't confirmed it yet",
  download: (r) => `${Math.floor(r.t.progress * 100)}% downloaded, counts on HeBits`,
  unknown: () => "can't tell, it has no rule",
};

export function deleteText(rows, rules) {
  if (rows.length === 1) return { ...one(rows[0], rules), discord: discord(rows) };
  const list = rows.filter(cost).map((r) => `${r.t.name}: ${LINE[cost(r)](r)}`);
  return { title: `Delete ${count(rows.length, 'torrent')}?`, warn: list.length > 0, text: list.length ? 'These may still owe seeding time:' : '', list, discord: discord(rows) };
}
