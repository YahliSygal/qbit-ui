// Numbers and dates as text. Sizes are decimal: 1 GB is a billion bytes.

const ok = (n) => (Number.isFinite(n) && n > 0 ? n : 0);

function scaled(bytes, decimals) {
  let unit = 0, n = bytes / 1e3;
  while (unit < 4 && Number(n.toFixed(decimals[unit])) >= 1000) { n /= 1e3; unit++; }
  return [n, unit];
}

// `trim` is for sentences: "20 GB" rather than "20.0 GB".
export function size(bytes, trim = false) {
  const b = ok(bytes);
  if (!b) return '0';
  const [n, unit] = scaled(b, [0, 0, 0, 1, 1]);
  const digits = unit < 2 || n >= 99.95 ? 0 : 1;
  const text = n.toFixed(digits);
  return `${unit === 0 ? Math.max(1, Math.round(n)) : trim ? text.replace(/\.0$/, '') : text} ${['KB', 'MB', 'GB', 'TB', 'PB'][unit]}`;
}

export function speed(bytes) {
  const b = ok(bytes);
  if (!b) return '0';
  const [n, unit] = scaled(b, [0, 1, 2, 2, 2]);
  return unit === 0 ? `${Math.max(1, Math.round(n))} KB/s` : `${n.toFixed(unit === 1 ? 1 : 2)} ${['', 'MB', 'GB', 'TB', 'PB'][unit]}/s`;
}

// Rounds up, so "2h" is never less than what is really left.
export function duration(seconds) {
  const min = Math.max(1, Math.ceil(ok(seconds) / 60));
  if (min < 60) return `${min} min`;
  const h = Math.ceil(min / 60);
  if (h < 24) return `${h}h`;
  return h % 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : `${h / 24}d`;
}

export const ratio = (r) => (r < 0 ? '∞' : ok(r).toFixed(2));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n) => String(n).padStart(2, '0');

export function date(unix, now = new Date()) {
  if (!ok(unix)) return '';
  const d = new Date(unix * 1000), day = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return now - d > 300 * 864e5 ? `${day} ${d.getFullYear()}` : `${day} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

export const count = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
