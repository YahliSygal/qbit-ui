// The UI's own settings. They live in this browser only.

import { DEFAULT_RULES } from './rules.js';

const KEY = 'qbit-ui';
export const GROUPINGS = ['tracker', 'category', 'none'];

// Name is always shown, so it isn't in `columns`.
export const COLUMNS = ['from', 'size', 'downloaded', 'uploaded', 'ratio', 'left', 'seeds', 'peers', 'added', 'down', 'up', 'tags', 'seeded', 'active'];
const OPTIONAL = ['tags', 'seeded', 'active'];

export const DEFAULT_PREFS = {
  v: 1,
  groupBy: 'tracker',
  order: { tracker: ['hebits', 'speedapp', 'public'], category: [] },
  columns: COLUMNS.filter((c) => !OPTIONAL.includes(c)),
  sort: { key: 'added', dir: -1 },
  refresh: 2,
  panel: 300, // height of the details
  theme: 'dark', // js/theme.js reads this one by itself
  rows: 'compact',
  rules: DEFAULT_RULES,
  packTag: 'hebits-pack',
  seederSize: 800, // GB. qBittorrent can't see the script's own number
};

const strings = (v) => Array.isArray(v) && v.every((s) => typeof s === 'string');

const goodRule = (r) => r && ['hours', 'packHours', 'margin'].every((k) => Number.isFinite(r[k]) && r[k] >= 0) && Number.isFinite(r.ratio) && r.ratio > 0;
const numbers = ({ hours, packHours, ratio, margin }) => ({ hours, packHours, ratio, margin });

// Anything that doesn't make sense goes back to its default, one setting at a time.
export function loadPrefs(storage = localStorage) {
  const p = structuredClone(DEFAULT_PREFS);
  let s;
  try { s = JSON.parse(storage.getItem(KEY)); } catch { return p; }
  if (!s || s.v !== 1) return p;
  if (GROUPINGS.includes(s.groupBy)) p.groupBy = s.groupBy;
  for (const g of ['tracker', 'category']) if (strings(s.order?.[g])) p.order[g] = s.order[g];
  if (strings(s.columns)) p.columns = COLUMNS.filter((c) => s.columns.includes(c));
  if (['name', ...COLUMNS].includes(s.sort?.key) && [1, -1].includes(s.sort.dir)) p.sort = { key: s.sort.key, dir: s.sort.dir };
  if (s.refresh >= 1 && s.refresh <= 60) p.refresh = s.refresh;
  if (['light', 'system'].includes(s.theme)) p.theme = s.theme;
  if (s.rows === 'roomy') p.rows = 'roomy';
  if (typeof s.packTag === 'string' && s.packTag.trim()) p.packTag = s.packTag.trim();
  for (const [id, r] of Object.entries(s.rules || {})) {
    if (!goodRule(r)) continue;
    if (Object.hasOwn(DEFAULT_RULES, id)) p.rules[id] = numbers(r);
    else if (typeof r.name === 'string' && typeof r.host === 'string' && r.host && id === `custom:${r.host}`) p.rules[id] = { name: r.name, host: r.host, ...numbers(r) };
  }
  if (s.seederSize >= 1 && s.seederSize <= 1e6) p.seederSize = s.seederSize;
  if (s.panel >= 170 && s.panel <= 3000) p.panel = s.panel;
  return p;
}

export function savePrefs(prefs, storage = localStorage) {
  try { storage.setItem(KEY, JSON.stringify(prefs)); } catch { /* private window or full: it works, it just won't be remembered */ }
}
