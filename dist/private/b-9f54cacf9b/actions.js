// What an action may touch. Decides only; commands.js does the asking.
import { isSeeder } from './tracker.js';
import { isBroken } from './rules.js';

const HALF_HOUR = 30 * 60;

// "Pause everything except HeBits". Unknown trackers keep running, and so does anything SpeedApp finished under 30 minutes ago (their rule).
export function pausePlan(rows, now) {
  const plan = { stop: [], unknown: [], fresh: [] };
  for (const r of rows) {
    if (r.stopped || isBroken(r.t) || r.tracker.id === 'hebits') continue;
    if (!r.tracker.rule) plan.unknown.push(r);
    else if (r.tracker.id === 'speedapp' && r.complete && now - r.t.completion_on < HALF_HOUR) plan.fresh.push(r);
    else plan.stop.push(r);
  }
  return plan;
}

// Only stopped ones: starting takes force start off a running one. A stopped torrent has already forgotten it was forced,
// and the seeder relies on it, so the seeder's start forced.
export function startPlan(rows) {
  const stopped = rows.filter((r) => r.stopped);
  return { normal: stopped.filter((r) => !isSeeder(r.t)), forced: stopped.filter((r) => isSeeder(r.t)) };
}

const LOSES_TRACK = 'the seeder would lose track of it';
const SEEDER_OFF = {
  pause: (r) => (r.complete ? 'seeder restarts it' : ''),
  unforce: () => 'set by the seeder',
  category: () => LOSES_TRACK,
  move: () => LOSES_TRACK,
};
const whyNot = (action, r) => (isSeeder(r.t) && SEEDER_OFF[action]?.(r)) || '';

// ok: the ones it may be done to. why: the reason, when that's none of them.
export function split(action, rows) {
  const ok = rows.filter((r) => !whyNot(action, r)), skipped = rows.filter((r) => whyNot(action, r));
  return { ok, skipped, why: !ok.length && skipped.length ? whyNot(action, skipped[0]) : '' };
}
export const skippedText = (n) => (n ? ` Skipped ${n} from the seeder.` : '');

// The plain `hebits` tag belongs to another script everywhere; on seeder torrents every hebits tag does.
export function tagBlocked(tag, rows) {
  if (tag === 'hebits') return 'another script uses it';
  return tag.startsWith('hebits') && rows.some((r) => isSeeder(r.t)) ? 'set by the seeder' : '';
}

// setShareLimits wants all three limits every time. Torrents that end up with the same three go out together.
export function limitGroups(rows, change) {
  const groups = new Map();
  for (const { t } of rows) {
    const limits = { ratioLimit: t.ratio_limit, seedingTimeLimit: t.seeding_time_limit, inactiveSeedingTimeLimit: t.inactive_seeding_time_limit, ...change };
    const key = JSON.stringify(limits);
    if (!groups.has(key)) groups.set(key, { hashes: [], ...limits });
    groups.get(key).hashes.push(t.hash);
  }
  return [...groups.values()].map((g) => ({ ...g, hashes: g.hashes.join('|') }));
}
