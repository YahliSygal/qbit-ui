import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../src/app.css', import.meta.url), 'utf8');
const vars = Object.fromEntries([...css.matchAll(/--([\w-]+): light-dark\((#\w+), (#\w+)\)/g)].map((m) => [m[1], [m[2], m[3]]]));
const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('every text colour is readable on every background, in both themes', () => {
  for (const theme of [0, 1]) for (const text of ['text', 'soft', 'quiet', 'dim', 'link', 'amber', 'green', 'red']) for (const back of ['page', 'card', 'hover', 'raised', 'selected']) {
    const c = contrast(vars[text][theme], vars[back][theme]);
    assert.ok(c >= 4.5, `${['light', 'dark'][theme]}: ${text} on ${back} is ${c.toFixed(2)}`);
  }
});
test('white on the main button, and the text in the warning box', () => {
  for (const theme of [0, 1]) { assert.ok(contrast('#ffffff', vars.main[theme]) >= 4.5); assert.ok(contrast(vars['warn-text'][theme], vars['warn-back'][theme]) >= 4.5); }
});
test('no colour outside the list at the top, so both themes stay complete', () => {
  const rest = css.slice(css.indexOf('}', css.indexOf('--')) + 1);
  assert.deepEqual(rest.match(/#[0-9a-f]{3,8}\b(?![^{}]*\{)/gi)?.filter((c) => c.toLowerCase() !== '#ffffff') || [], []);
});
