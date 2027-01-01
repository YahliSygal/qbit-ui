// What's in the right-click menu for the selected torrents.
import * as api from './api.js';
import * as cmd from './commands.js';
import { split, tagBlocked } from './actions.js';
import { copy } from './dom.js';
import { say } from './dialogs.js';

const SEEDER = 'hebits-seed';
const all = (rows, f) => rows.every(f);

// `rows` is a function, so an action uses what's true when it's clicked, not when the menu opened.
export function torrentMenu(rows, { categories, tags, queueing, openLimits }) {
  const now = rows(), single = now.length === 1 ? '' : 'Only for one torrent at a time';
  const off = (action) => split(action, now).why;
  const allStopped = all(now, (r) => r.stopped), allForced = all(now, (r) => r.t.force_start && !r.stopped), ordered = all(now, (r) => r.t.seq_dl);
  const copied = (text, what) => (copy(text) ? say(`Copied the ${what}.`) : say("The browser didn't allow copying.", true));
  const lines = (f) => rows().map(f).join('\n');

  const copyMenu = () => {
    const items = [
      { label: 'Name', run: () => copied(lines((r) => r.t.name), 'name') },
      { label: 'Hash', run: () => copied(lines((r) => r.t.hash), 'hash') },
    ];
    // Magnet links aren't kept in memory, because a private one holds the passkey.
    if (all(now, (r) => r.t.private === false) && now.length <= 50) {
      let magnets = null;
      api.info(now.map((r) => r.t.hash).join('|')).then((list) => { magnets = list.map((t) => t.magnet_uri).join('\n'); }).catch(() => {});
      items.push({ label: 'Magnet link', run: () => (magnets ? copied(magnets, 'magnet link') : say("qBittorrent hasn't sent the link yet. Try again.", true)) });
    }
    return items;
  };

  return [
    allStopped ? { label: 'Start', run: () => cmd.start(rows()) } : { label: 'Pause', off: off('pause'), show: true, run: () => cmd.pause(rows()) },
    { label: 'Force start', checked: allForced, off: allForced ? off('unforce') : '', run: () => cmd.force(rows(), !allForced) },
    { label: 'Reannounce', run: () => cmd.reannounce(rows()) },
    { label: 'Recheck', run: () => cmd.recheck(rows()) },
    null,
    { label: 'Category', off: off('category'), sub: () => [
      { label: 'None', checked: all(now, (r) => !r.t.category), run: () => cmd.setCategory(rows(), '') },
      ...categories.filter((c) => c !== SEEDER).map((c) => ({ label: c, checked: all(now, (r) => r.t.category === c), run: () => cmd.setCategory(rows(), c) }))] },
    { label: 'Tags', sub: () => [
      ...tags.map((t) => { const on = all(now, (r) => r.t.tags.includes(t)); return { label: t, checked: on, off: tagBlocked(t, now), run: () => cmd.tag(rows(), t, !on) }; }),
      ...(tags.length ? [null] : []), { label: 'New tag', run: () => cmd.newTag(rows()) }] },
    { label: 'Limits', run: openLimits },
    ...(queueing ? [{ label: 'Queue position', sub: () => [['top', 'To the top'], ['up', 'Up'], ['down', 'Down'], ['bottom', 'To the bottom']].map(([where, label]) => ({ label, run: () => cmd.queue(rows(), where) })) }] : []),
    { label: 'Download in order', checked: ordered, off: all(now, (r) => r.complete) ? "It's already downloaded" : '', run: () => cmd.inOrder(rows(), !ordered) },
    null,
    { label: 'Rename', off: single, run: () => cmd.rename(rows()[0]) },
    { label: 'Move files', off: off('move'), run: () => cmd.move(rows()) },
    { label: 'Copy', sub: copyMenu },
    { label: 'Save .torrent file', run: () => cmd.saveFile(rows()) },
    null,
    { label: 'Delete', danger: true, run: () => cmd.remove(rows()) },
  ];
}
