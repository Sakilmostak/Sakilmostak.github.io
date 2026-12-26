// A Google Pay token that really is locked. It's made and opened right here in
// the browser, so changing any character breaks it for real.

import { el, onFirstView, wait } from './draw.js';
import { fieldsOf, makeKeys, openToken, sealToken } from './token.js';

const CHECKS = [
  {
    name: 'The key is Google’s',
    how: 'ECDSA, against Google’s root key',
    fail: 'That key isn’t Google’s',
    reads: ['keyValue', 'keyExpiration', 'signatures'],
  },
  {
    name: 'Google signed this message',
    how: 'ECDSA, over every character',
    fail: 'The signature doesn’t match',
    reads: ['signature', 'encryptedMessage', 'ephemeralPublicKey', 'tag'],
  },
  {
    name: 'The merchant’s key fits',
    how: 'ECDH, then HKDF',
    fail: 'The merchant’s key doesn’t fit',
    reads: ['ephemeralPublicKey'],
  },
  {
    name: 'The seal is unbroken',
    how: 'HMAC',
    fail: 'The seal is broken',
    reads: ['tag', 'encryptedMessage'],
  },
  {
    name: 'The card unlocks',
    how: 'AES-256, then the expiry time',
    fail: 'The card won’t unlock',
    reads: ['encryptedMessage'],
  },
];
// Card numbers that payment companies publish for testing.
const TEST_CARDS = ['4242424242424242', '5555555555554444'];
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

const pick = (list) => list[Math.floor(Math.random() * list.length)];

const nextCard = () => ({
  pan: pick(TEST_CARDS),
  expirationMonth: 12,
  expirationYear: new Date().getFullYear() + 3,
  authMethod: 'CRYPTOGRAM_3DS',
  cryptogram: btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(20)))),
  eciIndicator: '05',
});

export function startGooglePay(root) {
  const say = root.querySelector('[data-say]');
  const holder = root.querySelector('[data-sealed]');

  const checks = el('ol', 'checks');
  const rows = CHECKS.map(({ name, how }) => {
    const row = el('li', 'check');
    const title = el('strong', '', name);
    row.append(title, how);
    checks.append(row);
    return { row, title };
  });

  const wall = el('div', 'wall');
  wall.setAttribute('aria-hidden', 'true');
  const card = el('div', 'wall-card');
  const number = el('p', 'wall-number');
  const rest = el('p', 'wall-rest');
  card.append(number, rest);
  holder.append(checks, wall);

  let keys;
  let token;
  let cells = [];
  let fields = new Map();
  let turn = 0;

  // ---------- The wall of characters ----------

  const write = () => {
    cells = [...token].map((character) => el('b', '', character));
    const parts = [...cells];
    fields = new Map();
    // Work backwards so the earlier positions stay right.
    for (const { name, start, end } of fieldsOf(token).reverse()) {
      const field = el('span', 'wall-field');
      field.dataset.field = name;
      field.append(...parts.splice(start, end - start, field));
      fields.set(name, field);
    }
    wall.replaceChildren(...parts, card);
    measure();
  };

  /** How far each character is from the middle: 0 there, 1 at the edge. */
  const measure = () => {
    if (!cells.length) return;
    const across = getComputedStyle(wall).gridTemplateColumns.split(' ').length;
    const down = Math.ceil(cells.length / across);
    cells.forEach((cell, i) => {
      const x = Math.abs((((i % across) + 0.5) / across) * 2 - 1);
      const y = Math.abs(((Math.floor(i / across) + 0.5) / down) * 2 - 1);
      cell.style.setProperty('--from-middle', ((x ** 5 + y ** 5) ** 0.2).toFixed(3));
    });
  };

  const light = (names, state) => {
    for (const [name, field] of fields) {
      if (names.includes(name)) field.dataset.state = state;
      else delete field.dataset.state;
    }
  };

  // ---------- Opening it ----------

  const open = async () => {
    const mine = ++turn;
    holder.classList.remove('is-open');
    for (const [i, { row, title }] of rows.entries()) {
      delete row.dataset.state;
      title.textContent = CHECKS[i].name;
    }

    const changed = cells.filter((cell) => cell.classList.contains('is-changed')).length;
    const opening = openToken(token, keys);
    let work = 0;
    let details;
    for (const [i, { reads, fail }] of CHECKS.entries()) {
      const { row, title } = rows[i];
      row.dataset.state = 'on';
      light(reads, 'on');
      const from = performance.now();
      let passed = true;
      try {
        details = (await opening.next()).value;
      } catch {
        passed = false;
      }
      work += performance.now() - from;
      await wait(560);
      if (mine !== turn) return;

      if (!passed) {
        row.dataset.state = 'failed';
        title.textContent = fail;
        light(reads, 'failed');
        say.textContent = `${changed === 1 ? 'One character has' : `${changed} characters have`} changed, so the card stays locked.`;
        return;
      }
      row.dataset.state = 'passed';
    }

    light([]);
    number.textContent = details.pan.replace(/(.{4})(?=.)/g, '$1 ');
    rest.textContent = `Good until ${details.expirationMonth}/${details.expirationYear}`;
    holder.classList.add('is-open');
    say.textContent = `Unlocked, with ${work.toFixed(1)} ms of real work. Now change a character and see if it still opens.`;
  };

  const send = async () => {
    turn++;
    token = await sealToken(keys, nextCard());
    write();
    await open();
  };

  const change = (cell) => {
    const i = cells.indexOf(cell);
    const letters = cell.parentNode.dataset.field === 'keyExpiration' ? '0123456789' : LETTERS;
    let next;
    do next = pick(letters);
    while (next === token[i]);
    token = token.slice(0, i) + next + token.slice(i + 1);
    cell.textContent = next;
    cell.classList.add('is-changed');
    open();
  };

  // ---------- Controls ----------

  const speak = () => say.setAttribute('aria-live', 'polite');
  root.querySelector('[data-run]').addEventListener('click', () => {
    speak();
    if (keys) send();
  });
  root.querySelector('[data-change]').addEventListener('click', () => {
    speak();
    if (!token) return;
    const field = fields.get('encryptedMessage');
    change(pick([...field.children].filter((cell) => !cell.classList.contains('is-changed'))));
  });
  wall.addEventListener('click', (event) => {
    if (event.target.parentNode.classList.contains('wall-field')) change(event.target);
  });

  // The first token is ready before the demo comes into view.
  const ready = makeKeys().then(async (made) => {
    keys = made;
    token = await sealToken(keys, nextCard());
    write();
    let width = wall.clientWidth;
    new ResizeObserver(() => {
      if (wall.clientWidth === width) return;
      width = wall.clientWidth;
      measure();
    }).observe(wall);
  });
  ready.catch(() => { root.hidden = true; }); // no cryptography on an insecure page
  onFirstView(wall, () => ready.then(() => turn || open()), 0.55);
}
