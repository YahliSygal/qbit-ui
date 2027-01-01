// The table's columns: title, hover text, width and what a cell shows.
import { size, speed, duration, ratio, date } from './format.js';

// A cell is { text, cls, sub, subCls, bar, tone, title }. Only text is needed.
const muted = (text, on) => ({ text, cls: on ? 'quiet' : '' });
const rate = (bytes, stalled) => muted(stalled && !bytes ? 'Stalled' : speed(bytes), !bytes);
const swarm = (connected, total) => `${connected || 0} (${Math.max(0, total || 0)})`;
const TONE = { done: 'done', loading: 'amber', waiting: 'amber', none: 'quiet', owes: '' };

const full = (text) => ({ text, title: text });

export const NAME = {
  key: 'name', label: 'Name', width: 21, first: 1,
  cell: ({ t, problem }) => ({ ...full(t.name), sub: problem, subCls: 'red' }),
};

// `first` is the direction of the first click: 1 is A to Z or shortest first, -1 is biggest or newest first.
export const COLUMN = {
  from: { label: 'From', hint: 'Who added it', width: 9, first: 1, cell: (r) => full(r.from) },
  size: { label: 'Size', width: 6.5, right: true, cell: ({ t }) => ({ text: size(t.size) }) },
  downloaded: {
    label: 'Downloaded', hint: "So far, with what's left below", width: 8, right: true,
    cell: ({ t, complete }) => ({ text: size(t.completed), sub: !complete && t.amount_left > 0 ? `${size(t.amount_left)} left` : '', subCls: 'amber' }),
  },
  uploaded: { label: 'Uploaded', width: 7, right: true, cell: ({ t }) => ({ text: size(t.uploaded) }) },
  ratio: { label: 'Ratio', hint: 'Uploaded / downloaded', width: 5, right: true, cell: ({ t }) => ({ text: ratio(t.ratio) }) },
  left: {
    label: 'Seeding time left', hint: 'Time or ratio, whichever is first', width: 13, first: 1,
    cell: ({ seeding: s }) => ({ ...full(s.text), cls: TONE[s.tone], bar: s.bar, tone: s.tone }),
  },
  seeds: { label: 'Seeds', hint: 'Connected (total)', width: 6, right: true, cell: ({ t }) => ({ text: swarm(t.num_seeds, t.num_complete) }) },
  peers: { label: 'Peers', hint: 'Connected (total)', width: 6, right: true, cell: ({ t }) => ({ text: swarm(t.num_leechs, t.num_incomplete) }) },
  added: { label: 'Added', width: 9.5, right: true, cell: ({ t }) => ({ text: date(t.added_on) }) },
  down: { label: 'Down', width: 7, right: true, cell: ({ t }) => rate(t.dlspeed, t.state === 'stalledDL') },
  up: { label: 'Up', width: 7, right: true, cell: ({ t, stopped }) => (stopped ? muted('Paused', true) : rate(t.upspeed, t.state === 'stalledUP')) },
  tags: { label: 'Tags', width: 11, first: 1, cell: ({ t }) => full(t.tags.join(', ')) },
  seeded: { label: 'Time seeded', width: 7, right: true, cell: ({ t }) => (t.seeding_time > 0 ? { text: duration(t.seeding_time) } : muted('0', true)) },
  active: { label: 'Last active', width: 8, right: true, cell: ({ t }) => ({ text: Date.now() / 1000 - t.last_activity < 60 ? 'Now' : date(t.last_activity) }) },
};
for (const [key, c] of Object.entries(COLUMN)) { c.key = key; c.first ??= -1; }
