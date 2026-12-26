// Drag a payout along the track and see what each system gets to see.

import { column, el, onFirstView, still } from './draw.js';
import { straight } from './plan.js';
import { Stage, TINT } from './stage.js';

const TOKEN = '7QK2 F9TD X3NE 8ZRB';
const CARD = '4111 1111 1111 1111';
const LINE = 84; // how far down the picture the track runs

export function startVault(root) {
  const holder = root.querySelector('[data-stage]');

  const number = el('p', 'vault-number');
  number.setAttribute('aria-hidden', 'true');
  const digits = [...TOKEN].map((character) => {
    const digit = el('span', character === ' ' ? 'is-gap' : '', character);
    number.append(digit);
    return digit;
  });
  holder.before(number);

  const range = el('input', 'vault-range');
  Object.assign(range, { type: 'range', min: 0, max: 100, step: 0.5, value: 0 });
  range.setAttribute('aria-label', 'Move the payout along the track');

  const zones = el('div', 'vault-zones');
  for (const [name, sees] of [
    ['Hyperswitch', 'Only ever has a token'],
    ['Vault', 'Swaps it'],
    ['Provider', 'Gets the card number'],
  ]) {
    const zone = el('div');
    zone.append(el('strong', '', name), el('span', '', sees));
    zones.append(zone);
  }
  holder.after(zones);

  let light = null;
  let edges = null;
  let vault = [58, 74]; // where the vault starts and ends, as a share of the track
  const place = () => edges.left + ((edges.right - edges.left) * Number(range.value)) / 100;

  const stage = new Stage(holder, {
    height: 160,
    layout(scene, width) {
      edges = column(scene.root);
      vault = edges.right - edges.left < 620 ? [44, 69] : [58, 74];
      zones.style.gridTemplateColumns = `${vault[0]}% ${vault[1] - vault[0]}% ${100 - vault[1]}%`;
      scene.tracks = [straight(LINE, -60, width + 60)];
      const [a, b] = vault.map((share) => edges.left + ((edges.right - edges.left) * share) / 100);
      scene.addLamp(a, 40, { size: 6, reach: 30 }).set('wait');
      scene.addLamp(b, 40, { size: 6, reach: 30 }).set('wait');
      if (light) light.x = place();
      else light = scene.addLight({ track: 0, x: place(), tail: 40, tint: TINT.lamp });
      range.style.top = `calc(${LINE}px - 1.375rem)`;
      range.style.left = `${edges.left - 22}px`;
      range.style.width = `${edges.right - edges.left + 44}px`;
    },
  });
  holder.append(range);

  const show = () => {
    const at = Number(range.value);
    digits.forEach((digit, i) => {
      const swapped = at > vault[0] + ((vault[1] - vault[0]) * (i + 0.5)) / TOKEN.length;
      digit.textContent = swapped ? CARD[i] : TOKEN[i];
      digit.classList.toggle('is-card', swapped);
    });
    const zone = at < vault[0] ? 0 : at < vault[1] ? 1 : 2;
    [...zones.children].forEach((node, i) => node.classList.toggle('is-here', i === zone));
    range.setAttribute('aria-valuetext', [
      'In Hyperswitch, as a token',
      'In the merchant’s vault, being swapped for the card number',
      'At the provider, as the card number',
    ][zone]);
    if (light) {
      const next = place();
      const moved = next - light.x;
      if (moved) light.dir = moved > 0 ? 1 : -1;
      light.tail = 26 + Math.min(190, Math.abs(moved) * 16);
      light.x = next;
      light.turn(zone ? TINT.amber : TINT.lamp);
      clearTimeout(settle);
      settle = setTimeout(() => {
        light.tail = 26;
        stage.wake();
      }, 120);
    }
  };
  let settle;

  let touched = false;
  range.addEventListener('input', () => {
    touched = true;
    show();
  });
  range.addEventListener('pointerdown', () => { touched = true; });
  show();

  if (still.matches) {
    range.value = 30;
    show();
    return;
  }

  onFirstView(holder, () => {
    const started = performance.now();
    const stops = [[0, 0], [2.8, 100], [3.9, 100], [5.8, 30]];
    const step = (now) => {
      if (touched) return;
      const t = Math.max(0, (now - started) / 1000);
      const next = stops.findIndex(([when]) => when > t);
      const [t0, a] = stops[(next < 0 ? stops.length : next) - 1];
      const [t1, b] = stops[next] ?? [t0 + 1, a];
      const k = Math.min(1, (t - t0) / (t1 - t0));
      range.value = a + (b - a) * k * k * (3 - 2 * k);
      show();
      if (next >= 0) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, 0.9);
}
