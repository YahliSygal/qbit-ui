// Questions and messages.
import { el, setText } from './dom.js';

// Shows a dialog and resolves to true (confirmed) or false. `body` are elements; `focus` is 'cancel', 'ok' or an element.
export function ask({ title, body = [], ok, cancel = 'Cancel', danger = false, focus = 'ok', check = () => true }) {
  return new Promise((resolve) => {
    const heading = el('h2', { id: 'dialog-title', textContent: title });
    const yes = el('button', { type: 'submit', className: `btn ${danger ? 'danger' : 'main'}`, textContent: ok });
    const no = el('button', { type: 'button', className: `btn ${danger ? 'main' : ''}`, textContent: cancel, onclick: () => d.close() });
    let result = false;
    const form = el('form', { method: 'dialog', onsubmit: (e) => { if (check()) result = true; else e.preventDefault(); } }, heading, ...body, el('div', { className: 'answers' }, ...(danger ? [yes, no] : [no, yes])));
    const d = el('dialog', { onclose: () => { d.remove(); resolve(result); } }, form);
    d.setAttribute('aria-labelledby', 'dialog-title');
    document.body.append(d);
    d.showModal();
    (focus === 'cancel' ? no : focus === 'ok' ? yes : focus).focus();
  });
}

export const para = (textContent, className = '') => el('p', { textContent, className });

// One question with one text field. Resolves to the trimmed text, or null.
export async function askText({ title, label, value = '', ok = 'Save', note, must = true }) {
  const input = el('input', { value, spellcheck: false, autocomplete: 'off' });
  const body = [el('label', { className: 'field' }, label, input)];
  if (note) body.push(para(note, 'note'));
  const done = ask({ title, body, ok, focus: input, check: () => !must || input.value.trim() !== '' });
  input.select();
  return (await done) ? input.value.trim() : null;
}

const box = document.getElementById('message');
let timer = 0;
// A short message at the bottom. Bad news stays until it's closed.
export function say(text, bad = false) {
  clearTimeout(timer);
  box.hidden = false;
  box.className = bad ? 'bad' : '';
  setText(box.querySelector('span'), text);
  if (!bad) timer = setTimeout(() => (box.hidden = true), 7000);
}
box.querySelector('button').addEventListener('click', () => (box.hidden = true));
