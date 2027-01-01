// Writes torrents.json: the mockup's nine, one of every odd case, and filler up to 500. All invented.
// Times are seconds before "now", so the file never goes stale.   node tests/fake/make-torrents.js
import { writeFileSync } from 'node:fs';

const GB = 1e9, H = 3600, D = 86400;
const KEY = 'PASSKEYPASSKEYPASSKEYPASSKEY0000';
const URLS = { hebits: `https://tracker.hebits.net/${KEY}/announce`, speedapp: `https://ann.speedapp.io/${KEY}/announce`, public: 'udp://open.example.org:1337/announce', other: `https://tracker.elsewhere.example/${KEY}/announce`, none: '' };
const list = [];

// sg is the size in GB, ug the uploaded GB, ago and seeded are seconds.
function add(name, tracker, o = {}) {
  const { sg = 2, ug = 0, ago = 2 * D, seeded = 0, progress = 1, category = '', tags = '', state = 'stalledUP', files, failing, ...rest } = o;
  const size = Math.round(sg * GB), completed = Math.round(size * progress), uploaded = Math.round(ug * GB);
  list.push({
    hash: (list.length + 1).toString(16).padStart(40, '0'), files: files || [{ name: `${name}.mkv`, size }], ago, active_ago: 30, failing: !!failing,
    trackers: tracker === 'none' ? [] : [URLS[tracker]],
    fields: {
      name, category, tags, state, progress, size, total_size: size, completed, downloaded: completed, uploaded, amount_left: size - completed,
      ratio: completed ? uploaded / completed : 0, seeding_time: seeded, eta: 8640000, dlspeed: 0, upspeed: 0, num_seeds: 0, num_complete: 9, num_leechs: 0, num_incomplete: 3,
      completion_on: 0, availability: 9.4, save_path: '/data/downloads', force_start: /^forced/.test(state), seq_dl: false, super_seeding: false, dl_limit: 0, up_limit: 0, ratio_limit: -2, seeding_time_limit: -2, inactive_seeding_time_limit: -2,
      private: tracker !== 'public', has_metadata: true, tracker: URLS[tracker], magnet_uri: `magnet:?xt=urn:btih:0&tr=${encodeURIComponent(URLS[tracker])}`, comment: '', ...rest,
    },
  });
}

// The mockup
add('The Lantern Keepers S02 1080p BluRay x265', 'hebits', { sg: 24.6, ug: 20.7, ago: 2.2 * D, seeded: 52 * H, category: 'hebits-seed', tags: 'hebits, hebits-ratio, hebits-pack', state: 'forcedUP', upspeed: 3.1e6, num_complete: 14, num_leechs: 6, num_incomplete: 22 });
add('Harbor Nine 2026 2160p WEB-DL', 'hebits', { sg: 18.2, ug: 5.6, ago: 1.3 * D, seeded: 30 * H, category: 'Radarr', state: 'uploading', upspeed: 1.4e6, num_complete: 31, num_leechs: 9, num_incomplete: 17 });
add('Salt Road S01E04 1080p WEB-DL', 'hebits', { sg: 2.1, ug: 2.6, ago: 14 * H, seeded: 13 * H, category: 'Sonarr', state: 'uploading', upspeed: 640e3, num_complete: 48, num_leechs: 3, num_incomplete: 5 });
add('Quiet Meridian 2024 1080p BluRay Remux', 'hebits', { sg: 38.4, ug: 4.6, ago: 10 * D, seeded: 9.5 * D, category: 'hebits-seed', tags: 'hebits, hebits-points, hebits-done', state: 'forcedUP', num_complete: 2, num_incomplete: 0 });
add('Northbound S03E07 1080p WEB-DL', 'hebits', { sg: 1.92, ug: 0.024, ago: 300, progress: 0.625, category: 'Sonarr', state: 'downloading', dlspeed: 11.4e6, upspeed: 210e3, eta: 55, num_seeds: 12, num_complete: 40, num_leechs: 4, num_incomplete: 6 });
add('Glass Orchard 2025 1080p BluRay x265', 'speedapp', { sg: 9.7, ug: 4.3, ago: 47 * H, seeded: 46 * H, category: 'Radarr', state: 'uploading', upspeed: 420e3, num_leechs: 2 });
add('Second Harvest S01 1080p WEB-DL', 'speedapp', { sg: 14.8, ug: 15.7, ago: 5 * D, seeded: 5 * D - 900, category: 'Sonarr', num_complete: 22, num_incomplete: 1 });
add('Paper Tigers S04E02 720p WEB', 'public', { sg: 0.9, ug: 0.144, ago: 5 * H, seeded: 4 * H, category: 'Sonarr', state: 'uploading', upspeed: 88e3, num_complete: 57, num_leechs: 5, num_incomplete: 31 });
add('debian-13-amd64-DVD-1.iso', 'public', { sg: 3.9, ug: 8.2, ago: 4 * D, seeded: 4 * D, state: 'uploading', upspeed: 1.2e6, num_complete: 412, num_leechs: 7, num_incomplete: 36 });

// Odd cases
add('<img src=x onerror=alert(1)>', 'public', { category: '<b>x</b>', tags: '<i>t</i>' });
add('Waiting Room 2023 1080p', 'hebits', { sg: 12, ug: 13, seeded: 9 * D, ago: 9 * D, category: 'hebits-seed', tags: 'hebits, hebits-ratio', state: 'forcedUP' });
add('Empty Tracker 2021 1080p', 'hebits', { seeded: 10 * H, state: 'stoppedUP', tracker: '', category: 'Radarr' });
add('Somewhere Else 2020', 'other', { seeded: 10 * H });
add('No Tracker At All', 'none', { state: 'stoppedUP' });
add('Files Gone 2019', 'speedapp', { seeded: 10 * H, state: 'missingFiles' });
add('Disk Error 2019', 'public', { progress: 0.4, state: 'error' });
add('Tracker Refuses 2018', 'speedapp', { seeded: 10 * H, failing: true });
add('Paused Owes 2018', 'speedapp', { sg: 9, seeded: 46 * H, state: 'stoppedUP' });
add('Paused Download 2017', 'public', { progress: 0.3, state: 'stoppedDL' });
add('Magnet Without Details', 'none', { sg: 0, progress: 0, state: 'metaDL', private: null, has_metadata: false });
add('סדרה ישראלית עונה 1', 'hebits', { sg: 8, seeded: 20 * H, category: 'Sonarr' });
for (const state of ['queuedUP', 'checkingUP', 'moving', 'checkingResumeData']) add(`State ${state}`, 'speedapp', { state, seeded: 5 * H });
for (const state of ['queuedDL', 'stalledDL', 'checkingDL', 'forcedDL', 'forcedMetaDL']) add(`State ${state}`, 'public', { state, progress: 0.2 });

add('Just Finished SpeedApp', 'speedapp', { seeded: 600 });
add('Seeder But Stopped', 'hebits', { seeded: 10 * H, category: 'hebits-seed', tags: 'hebits, hebits-ratio', state: 'stoppedUP' });

// Filler. A fixed sequence of "random" numbers, so the file is the same every time.
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const A = ['Copper', 'Silent', 'Winter', 'Paper', 'Hollow', 'Golden', 'Northern', 'Broken', 'Distant', 'Velvet'], B = ['Hours', 'Harbor', 'Orchard', 'Signal', 'Lanterns', 'Ferry', 'Meridian', 'Sunroom', 'Clocks', 'Tide'];
while (list.length < 500) {
  const tracker = pick(['hebits', 'hebits', 'hebits', 'speedapp', 'speedapp', 'public']), movie = rnd() < 0.4, n = list.length;
  const name = `${pick(A)} ${pick(B)} ${movie ? 1990 + (n % 37) : `S0${1 + (n % 5)}${rnd() < 0.7 ? `E${String(1 + (n % 12)).padStart(2, '0')}` : ''}`} ${pick(['1080p', '2160p', '720p'])} ${pick(['WEB-DL', 'BluRay x265', 'Remux'])}`;
  const seeder = tracker === 'hebits' && rnd() < 0.3, sg = 1 + Math.floor(rnd() * 400) / 10, busy = rnd() < 0.4, age = Math.floor(rnd() * 12 * D) + H, stopped = !seeder && rnd() < 0.1;
  add(name, tracker, {
    sg, ug: sg * rnd() * 1.4, ago: age + 1800, seeded: age, category: seeder ? 'hebits-seed' : movie ? 'Radarr' : 'Sonarr',
    tags: seeder ? ['hebits', pick(['hebits-ratio', 'hebits-points']), ...(rnd() < 0.4 ? ['hebits-done'] : [])].join(', ') : '',
    state: stopped ? 'stoppedUP' : seeder ? 'forcedUP' : busy ? 'uploading' : 'stalledUP', upspeed: busy && !stopped ? Math.floor(rnd() * 3e6) : 0,
    num_complete: Math.floor(rnd() * 60), num_incomplete: Math.floor(rnd() * 20), num_leechs: busy ? Math.floor(rnd() * 8) : 0,
  });
}
writeFileSync(new URL('torrents.json', import.meta.url), `[\n${list.map((t) => JSON.stringify(t)).join(',\n')}\n]\n`);
