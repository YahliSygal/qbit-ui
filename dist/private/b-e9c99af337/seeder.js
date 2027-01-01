// What the HeBits seeder page says. No DOM in here.
import { isSeeder } from './tracker.js';
import { size } from './format.js';

const sum = (rows, k) => rows.reduce((n, r) => n + (r.t[k] || 0), 0);
const isFinished = (r) => r.seeding.done === true; // for seeder torrents that means HeBits said so
const poolOf = (r) => (r.t.tags.includes('hebits-ratio') ? 'ratio' : r.t.tags.includes('hebits-points') ? 'points' : 'unsorted');

const ORDER = {
  ratio: (a, b) => b.t.uploaded - a.t.uploaded,
  points: (a, b) => a.t.num_complete - b.t.num_complete,
  unsorted: () => 0,
};
const SHARE = { ratio: 2 / 3, points: 1 / 3, unsorted: 0 };

// `total` is "Seeder size" in GB. Going over it, or over a share, is normal.
export function seederStats(all, total) {
  const rows = all.filter((r) => isSeeder(r.t)), held = sum(rows, 'size'), finished = rows.filter(isFinished).length;
  const pool = (name) => {
    const mine = rows.filter((r) => poolOf(r) === name).sort((a, b) => ORDER[name](a, b) || (a.t.hash < b.t.hash ? -1 : 1));
    return { rows: mine, size: sum(mine, 'size'), share: total * 1e9 * SHARE[name], finished: mine.filter(isFinished).length, uploaded: sum(mine, 'uploaded') };
  };
  return { count: rows.length, held, total: total * 1e9, unused: Math.max(0, total * 1e9 - held), finished, owing: rows.length - finished, upspeed: sum(rows, 'upspeed'),
    ratio: pool('ratio'), points: pool('points'), unsorted: pool('unsorted') };
}

// [text, class]
export function seederStatus(r) {
  const { done, tone, text } = r.seeding;
  if (done) return ['Finished', 'done'];
  if (tone === 'owes') return [text.includes(',') ? text : `${text} left`, ''];
  return [text, 'amber'];
}

// "286 of 533 GB"
export function ofText(part, whole) {
  const a = size(part, true), b = size(whole, true), unit = b.split(' ')[1];
  return `${a.endsWith(` ${unit}`) ? a.split(' ')[0] : a} of ${b}`;
}
