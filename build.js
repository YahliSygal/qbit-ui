// Copies src/ to dist/ in the layout qBittorrent wants:
//   private/index.html            the page           public/index.html            the login page
//   private/b-<hash>/app.js ...   its files          public/b-<hash>/login.js ... its files
// JS and CSS are cached for 12 hours, so their folder is named after their content.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
// qBittorrent replaces these in every text file it serves.
const FORBIDDEN = ['QBT_TR', '${LANG}', '${CACHEID}'];

export function build(out = join(ROOT, 'dist')) {
  const src = join(ROOT, 'src');
  const js = readdirSync(join(src, 'js')).sort();
  const files = new Map([...['index.html', 'login.html', 'app.css'].map((f) => [f, join(src, f)]), ...js.map((f) => [f, join(src, 'js', f)])].map(([f, p]) => [f, readFileSync(p, 'utf8')]));
  const hash = createHash('sha256');
  for (const [name, text] of files) {
    for (const word of FORBIDDEN) if (text.includes(word)) throw new Error(`${name} contains ${word}, which qBittorrent would rewrite`);
    hash.update(`${name}\0${text}\0`);
  }
  const folder = `b-${hash.digest('hex').slice(0, 10)}`;
  rmSync(out, { recursive: true, force: true });
  const write = (side, name) => writeFileSync(join(out, side, folder, name), files.get(name));
  for (const [side, page] of [['private', 'index.html'], ['public', 'login.html']]) {
    mkdirSync(join(out, side, folder), { recursive: true });
    writeFileSync(join(out, side, 'index.html'), files.get(page).replaceAll('__BUILD__', folder));
    write(side, 'app.css');
  }
  for (const name of js) {
    if (name !== 'login.js') write('private', name);
    if (name === 'login.js' || name === 'theme.js') write('public', name);
  }
  return folder;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) console.log(build());
