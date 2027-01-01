// When a torrent is done seeding: the time or the ratio, whichever comes first.
import { isSeeder } from './tracker.js';
import { duration } from './format.js';

export const DEFAULT_RULES = {
  hebits: { hours: 72, packHours: 168, ratio: 1, margin: 0 },
  speedapp: { hours: 48, packHours: 48, ratio: 1, margin: 3 },
  public: { hours: 6, packHours: 6, ratio: 10, margin: 0 },
};

const NO_ETA = 8640000; // qBittorrent's "never"

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const inDays = (h) => h >= 72 && h % 24 === 0;
const ruleTime = (h) => (inDays(h) ? plural(h / 24, 'day') : plural(h, 'hour'));

export function ruleText(rule) {
  const time = ruleTime(rule.hours);
  const ratio = rule.ratio === 1 ? '1:1' : `${rule.ratio}x uploaded`;
  if (rule.packHours === rule.hours) return `${time} or ${ratio}`;
  const pack = inDays(rule.hours) && inDays(rule.packHours) ? rule.packHours / 24 : ruleTime(rule.packHours);
  return `${time}, ${pack} for packs, or ${ratio}`;
}

export const isComplete = (t) => /UP$|^uploading$/.test(t.state) || (t.has_metadata !== false && t.size > 0 && t.progress >= 1);
export const isStopped = (t) => t.state === 'stoppedUP' || t.state === 'stoppedDL';
export const isBroken = (t) => t.state === 'error' || t.state === 'missingFiles';

// On HeBits a pack seeds longer. The seeder's script tags its own; everything else there counts as a pack (Yahli's choice).
export const isPack = (t, tracker, packTag = 'hebits-pack') => tracker.id === 'hebits' && (!isSeeder(t) || t.tags.includes(packTag));

export const ruleHours = (rule, pack) => (pack ? rule.packHours : rule.hours);
const goal = (t, rule) => rule.ratio * Math.max(t.downloaded || 0, t.size || 0);
export const toGoal = (t, rule) => Math.max(0, goal(t, rule) - t.uploaded); // bytes still to upload

const suffix = (t) => (isStopped(t) || isBroken(t) ? ', on hold' : t.state.startsWith('queued') ? ', queued' : t.state === 'stalledDL' ? ', stalled' : '');

function downloading(t) {
  const out = { done: null, tone: 'loading', bar: t.progress, left: null };
  if (t.has_metadata === false) return { ...out, text: 'Getting details' + suffix(t), bar: 0 };
  if (t.state.startsWith('checking')) return { ...out, text: 'Checking' };
  const pct = `${Math.floor(t.progress * 100)}%`;
  const eta = t.eta > 0 && t.eta < NO_ETA ? `, ${duration(t.eta)} left` : '';
  return { ...out, text: pct + (suffix(t) || eta) };
}

// done: true, false (still owes time), or null (still downloading, or there is no rule to go by).
export function seedingStatus(t, { tracker, pack, rules }) {
  if (!isComplete(t)) return downloading(t);
  const plain = { bar: null, left: null };
  const rule = tracker.rule && rules[tracker.rule];
  if (!rule) return { ...plain, done: null, tone: 'none', text: 'No rule set' };
  if (isSeeder(t) && t.tags.includes('hebits-done')) return { ...plain, done: true, tone: 'done', text: 'Done, HeBits agrees' };

  const hours = ruleHours(rule, pack);
  const needed = (hours + rule.margin) * 3600;
  const byRatio = goal(t, rule) > 0 && toGoal(t, rule) === 0;
  const byTime = t.seeding_time >= needed;
  if (byRatio || byTime) {
    if (isSeeder(t)) return { ...plain, done: false, tone: 'waiting', left: 0, text: 'Waiting for HeBits' };
    const why = byRatio ? `reached ${rule.ratio === 1 ? '1:1' : rule.ratio + 'x'}` : `${ruleTime(hours)} passed`;
    return { ...plain, done: true, tone: 'done', text: `Done, ${why}` };
  }
  const left = needed - t.seeding_time;
  return { done: false, tone: 'owes', bar: t.seeding_time / needed, left, text: duration(left) + suffix(t) };
}
