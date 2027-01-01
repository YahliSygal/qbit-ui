// Everything the buttons and the menu do. Each says what happened only after qBittorrent answered.
import * as api from './api.js';
import { ask, askText, para, say } from './dialogs.js';
import { el } from './dom.js';
import { pausePlan, startPlan, split, skippedText, tagBlocked, limitGroups } from './actions.js';
import { deleteText } from './deleting.js';
import { count } from './format.js';
import { DEFAULT_RULES as rules } from './rules.js';

const hashes = (rows) => rows.map((r) => r.t.hash).join('|');
const these = (rows) => (rows.length === 1 ? rows[0].t.name : count(rows.length, 'torrent'));

let refresh = () => {}, sessionEnded = () => {};
export function connect(hooks) { ({ refresh, sessionEnded } = hooks); }

function reason(e) {
  if (!(e instanceof api.Refused)) return "qBittorrent didn't answer, so check the list to see whether it went through.";
  if (e.status === 404) return "It isn't in qBittorrent any more.";
  if (e.body && e.body.length < 300 && !e.body.includes('<')) return e.body;
  return `qBittorrent refused (error ${e.status}).`;
}

// Runs the calls, then tells. True when it worked.
async function run(calls, done, failed) {
  let worked = false;
  try {
    await calls();
    worked = true;
    if (done) say(done);
  } catch (e) {
    if (e instanceof api.SessionEnded) { sessionEnded(); return false; }
    say(`${failed} ${reason(e)}`, true);
  }
  refresh();
  return worked;
}

// For actions that are off for some torrents.
const allowed = (action, rows) => { const s = split(action, rows); return [s.ok, skippedText(s.skipped.length)]; };

export async function pauseOthers(rows) {
  const p = pausePlan(rows, Date.now() / 1000), left = [];
  if (p.unknown.length) left.push(`${count(p.unknown.length, 'torrent')} with no rule for the tracker`);
  if (p.fresh.length) left.push(`${count(p.fresh.length, 'SpeedApp torrent')} that finished under 30 minutes ago`);
  const rest = left.length ? ` Left running: ${left.join(' and ')}.` : '';
  if (!p.stop.length) return say(`Nothing to pause.${rest}`);
  await run(() => api.stop(hashes(p.stop)), `Paused ${count(p.stop.length, 'torrent')}.${rest}`, "Couldn't pause them.");
}

export async function start(rows) {
  const { normal, forced } = startPlan(rows);
  if (!normal.length && !forced.length) return;
  await run(async () => {
    if (normal.length) await api.start(hashes(normal));
    if (forced.length) await api.setForceStart(hashes(forced), true);
  }, `Started ${these([...normal, ...forced])}.`, "Couldn't start it.");
}

export async function pause(rows) {
  const [ok, skipped] = allowed('pause', rows), stop = ok.filter((r) => !r.stopped);
  if (stop.length) await run(() => api.stop(hashes(stop)), `Paused ${these(stop)}.${skipped}`, "Couldn't pause it.");
}

export async function force(rows, on) {
  // Turning it off also starts a stopped torrent, so those are left out.
  const [ok, skipped] = on ? [rows, ''] : allowed('unforce', rows.filter((r) => !r.stopped));
  if (ok.length) await run(() => api.setForceStart(hashes(ok), on), `Force start is ${on ? 'on' : 'off'} for ${these(ok)}.${skipped}`, "Couldn't change force start.");
}

export const reannounce = (rows) => run(() => api.reannounce(hashes(rows)), `Asked for a reannounce of ${these(rows)}.`, "Couldn't reannounce.");

export async function recheck(rows) {
  const body = [para(these(rows)), para('qBittorrent reads all of it from the disk again. It pauses uploading and downloading until it\'s done.')];
  if (await ask({ title: rows.length === 1 ? 'Recheck this torrent?' : `Recheck ${rows.length} torrents?`, body, ok: 'Recheck' }))
    await run(() => api.recheck(hashes(rows)), `Rechecking ${these(rows)}.`, "Couldn't start the recheck.");
}

export async function setCategory(rows, category) {
  const [ok, skipped] = allowed('category', rows), change = ok.filter((r) => r.t.category !== category);
  if (!change.length) return;
  const managed = [...new Set(change.map((r) => r.t.category).filter((c) => c === 'Sonarr' || c === 'Radarr'))];
  if (managed.length && !(await ask({ title: 'Change the category?', body: [para(these(change)), para(`${managed.join(' and ')} finds its downloads by category, so it will lose track of ${change.length === 1 ? 'this one' : 'these'}.`)],
    ok: 'Change it', cancel: 'Keep it', danger: true, focus: 'cancel' }))) return;
  await run(() => api.setCategory(hashes(change), category), `${category ? `Category is now ${category}` : 'No category now'}: ${these(change)}.${skipped}`, "Couldn't change the category.");
}

export async function tag(rows, name, on) {
  if (tagBlocked(name, rows)) return;
  await run(() => (on ? api.addTags : api.removeTags)(hashes(rows), name), `${on ? 'Added' : 'Removed'} the tag ${name}.`, "Couldn't change the tags.");
}
export async function newTag(rows) {
  const typed = await askText({ title: 'New tag', label: 'Name', ok: 'Add' });
  const names = (typed || '').split(',').map((s) => s.trim()).filter(Boolean), fine = names.filter((n) => !tagBlocked(n, rows));
  if (fine.length < names.length) say('The seeder and another script use that tag, so this page leaves it alone.', true);
  else if (fine.length) await tag(rows, fine.join(','), true);
}

export async function rename(row) {
  const name = await askText({ title: 'Rename', label: 'Name in the list', value: row.t.name, note: "The files keep their names." });
  if (name && name !== row.t.name) await run(() => api.rename(row.t.hash, name), 'Renamed.', "Couldn't rename it.");
}

export async function move(rows) {
  const [ok, skipped] = allowed('move', rows);
  const folder = await askText({ title: ok.length === 1 ? 'Move files' : `Move the files of ${ok.length} torrents`, label: 'Folder, as qBittorrent sees it', value: ok[0].t.save_path, ok: 'Move',
    note: ok.some((r) => ['Sonarr', 'Radarr'].includes(r.t.category)) ? "Sonarr and Radarr won't know about the new place." : undefined });
  if (folder && ok.some((r) => r.t.save_path !== folder)) await run(() => api.setLocation(hashes(ok), folder), `Moving ${these(ok)}.${skipped}`, "Couldn't move it.");
}

export const queue = (rows, where) => run(() => api.queue(hashes(rows), where), '', "Couldn't change the queue.");

// The API only flips it, so send just the ones that aren't there yet.
export async function inOrder(rows, on) {
  const flip = rows.filter((r) => !!r.t.seq_dl !== on);
  if (flip.length) await run(() => api.toggleInOrder(hashes(flip)), `Download in order is ${on ? 'on' : 'off'} for ${these(flip)}.`, "Couldn't change that.");
}
export const superSeeding = (rows, on) => run(() => api.setSuperSeeding(hashes(rows), on), `Super seeding is ${on ? 'on' : 'off'} for ${these(rows)}.`, "Couldn't change super seeding.");

// change: { down, up } in bytes per second and { share } with the share limits that changed.
export const limits = (rows, { down, up, share }) => run(async () => {
  if (down !== undefined) await api.setDownloadLimit(hashes(rows), down);
  if (up !== undefined) await api.setUploadLimit(hashes(rows), up);
  if (share) for (const group of limitGroups(rows, share)) await api.setShareLimits(group);
}, `Saved the limits of ${these(rows)}.`, "Couldn't save all the limits.");

export async function saveFile(rows) {
  await run(async () => {
    for (const { t } of rows) {
      const url = URL.createObjectURL(await api.torrentFile(t.hash));
      el('a', { href: url, download: `${t.name.replace(/[\\/:*?"<>|]/g, '_')}.torrent` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  }, '', "Couldn't save the .torrent file.");
}

export async function remove(rows) {
  let files = false;
  try { files = !!(await api.preferences()).delete_torrent_content_files; } catch { /* then it starts unticked */ }
  const d = deleteText(rows, rules);
  const box = el('input', { type: 'checkbox', checked: files });
  const body = [];
  if (rows.length === 1) body.push(para(rows[0].t.name, 'soft'));
  if (d.text) body.push(para(d.text));
  if (d.list.length) body.push(el('ul', {}, ...d.list.map((textContent) => el('li', { textContent, dir: 'auto' }))));
  if (d.discord) body.push(para('The seeder will alert you on Discord every day until HeBits marks it finished.'));
  body.push(el('label', { className: 'tick' }, box, 'Delete the files too'));
  const yes = await ask({ title: d.title, body, ok: d.warn ? 'Delete anyway' : 'Delete', cancel: !d.warn ? 'Cancel' : rows.every((r) => r.complete) ? 'Keep seeding' : 'Keep it', danger: true, focus: 'cancel' });
  if (yes) await run(() => api.remove(hashes(rows), box.checked), `Deleted ${these(rows)}${box.checked ? ' and the files' : ''}.`, "Couldn't delete it.");
}

// --- details panel
export const filePriority = (hash, index, priority) => run(() => api.setFilePriority(hash, index, priority), '', "Couldn't change the priority.");
export async function renameFile(hash, path) {
  const to = await askText({ title: 'Rename file', label: 'Name', value: path, note: 'This changes the file on the disk. Sonarr, Radarr or Jellyfin may be using the old name.' });
  if (to && to !== path) await run(() => api.renameFile(hash, path, to), 'Renamed.', "Couldn't rename the file.");
}
export async function ban(address) {
  if (await ask({ title: 'Ban this peer?', body: [para(address, 'soft'), para("qBittorrent won't connect to this address again, for any torrent.")], ok: 'Ban', danger: true, focus: 'cancel' }))
    await run(() => api.banPeer(address), `Banned ${address}.`, "Couldn't ban it.");
}

// --- add
let adding = false;
export async function add(categories, dropped = []) {
  if (adding) return;
  adding = true;
  try {
    const links = el('textarea', { rows: 3, spellcheck: false, placeholder: 'Magnet links or addresses, one per line' });
    const picker = el('input', { type: 'file', multiple: true, accept: '.torrent,application/x-bittorrent' });
    const category = el('select', {}, el('option', { value: '', textContent: 'None' }), ...categories.map((c) => el('option', { value: c, textContent: c })));
    const folder = el('input', { placeholder: 'The default one', spellcheck: false }), tags = el('input', { placeholder: 'Separated by commas', spellcheck: false });
    const tick = (label, checked) => { const input = el('input', { type: 'checkbox', checked }); return [input, el('label', { className: 'tick' }, input, label)]; };
    const [now, nowRow] = tick('Start now', true), [order, orderRow] = tick('Download in order', false), [skip, skipRow] = tick('Skip the check, the files are already there', false);
    const problem = para('', 'problem');
    problem.setAttribute('role', 'alert');
    const field = (label, input) => el('label', { className: 'field' }, label, input);
    const files = () => [...dropped, ...picker.files];
    const body = [field('Links', links)];
    if (dropped.length) body.push(para(dropped.map((f) => f.name).join(', '), 'soft'));
    else body.push(field('Or .torrent files', picker));
    body.push(el('div', { className: 'pair' }, field('Category', category), field('Tags', tags)), field('Save folder', folder), nowRow, orderRow, skipRow, problem);
    const yes = await ask({ title: 'Add torrent', body, ok: 'Add', focus: links, check: () => {
      const bad = !links.value.trim() && !files().length ? 'Add a link or a .torrent file first.' : tags.value.split(',').some((s) => tagBlocked(s.trim(), [])) ? 'The tag hebits belongs to another script.' : '';
      problem.textContent = bad;
      return !bad;
    } });
    if (!yes) return;
    const form = new FormData();
    const put = { urls: links.value.trim(), category: category.value, tags: tags.value.trim(), savepath: folder.value.trim(), stopped: !now.checked, sequentialDownload: order.checked, skip_checking: skip.checked };
    for (const [k, v] of Object.entries(put)) if (v !== '') form.append(k, v);
    files().forEach((f, i) => form.append('torrents', f, `${i + 1} ${f.name}`)); // numbered: two files with one name would overwrite each other
    await run(async () => {
      if ((await api.add(form)).trim() !== 'Ok.') throw new api.Refused('torrents/add', 409, "Maybe it's in the list already.");
    }, 'Added. Links can take a moment to show up.', "qBittorrent didn't take it.");
  } finally { adding = false; }
}
