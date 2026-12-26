// A run of stolen cards against the card-testing guard. The limit of five
// failures an hour for one customer is the guard's real default.

import { column, text, svg, wait } from './draw.js';
import { Stage, TINT } from './stage.js';

const LIMIT = 5;
const CARDS = ['4821', '0937', '7710', '2264', '5108', '9342', '6673', '1185'];

export function startGuard(root) {
  const say = root.querySelector('[data-say]');
  const button = root.querySelector('[data-run]');
  const reset = root.querySelector('[data-reset]');
  const spots = {};
  let failures = 0;
  let running = false;

  const show = () => {
    const shut = failures >= LIMIT;
    spots.count.forEach((lamp, i) => lamp.set(i < failures ? 'stop' : ''));
    spots.guardLamp.set(shut ? 'stop' : 'clear');
    stage.bar.want = shut ? 1 : 0;
    stage.wake();
    reset.hidden = !shut;
  };

  const stage = new Stage(root.querySelector('[data-stage]'), {
    height: 300,
    layout(scene, width) {
      const { left, right } = column(scene.root);
      const from = Math.max(0, left);
      scene.fade = [left > 0 ? 0.5 : 90, 0.5];
      const line = 206;
      const gate = from + (right - from) * 0.5;
      const gap = Math.min(36, (right - from) * 0.085);
      scene.tracks = [{ sides: [line, line, line], turns: [-2, -1, -2, -1], span: [-60, width + 60], drawn: true }];
      scene.bar = { x: gate, y: line, shut: failures >= LIMIT ? 1 : 0, want: failures >= LIMIT ? 1 : 0, flash: 0 };
      Object.assign(spots, { from, line, gate, provider: right - 8, start: -30, slim: right - from < 620 });

      const labels = scene.overlay;
      svg('path', { d: `M ${gate} 96 V ${line - 46}`, class: 't-link' }, labels);
      text(labels, gate, 34, 'Failures this hour', { anchor: 'middle' });
      spots.count = Array.from({ length: LIMIT }, (_, i) => scene.addLamp(gate + (i - 2) * gap, 70, { size: 11, reach: 19 }));
      spots.guardLamp = scene.addLamp(gate, line - 36, { size: 8, reach: 38 });
      spots.providerLamp = scene.addLamp(spots.provider, line - 36, { reach: 44 });
      spots.card = text(labels, from, line - 30, 'One customer');
      text(labels, gate, line + 50, 'Guard', { anchor: 'middle', strong: true });
      text(labels, spots.provider + 8, line - 62, 'Provider', { anchor: 'end', strong: true });
      show();
    },
  });

  const attempt = async (digits) => {
    const speed = spots.slim ? 520 : 900;
    const card = stage.addLight({ track: 0, x: spots.start, tail: spots.slim ? 60 : 110 });
    spots.card.textContent = `Card ending ${digits}`;
    await card.run(spots.gate - 9, speed);
    if (failures >= LIMIT) {
      card.turn(TINT.stop);
      card.tail = 24;
      stage.bar.flash = 1;
      say.textContent = 'Blocked due to suspicious activity. The provider isn’t called.';
      await wait(380);
      card.fade();
      return;
    }
    await card.run(spots.provider, speed);
    card.turn(TINT.stop);
    card.tail = 24;
    spots.providerLamp.set('stop');
    failures++;
    say.textContent = failures < LIMIT
      ? `Card ending ${digits} is declined. That’s ${failures}.`
      : 'That’s five. The guard closes the track.';
    show();
    await wait(200);
    card.fade();
    spots.providerLamp.set('');
  };

  button.addEventListener('click', async () => {
    if (running || !stage.ready) return;
    running = true;
    button.disabled = true;
    say.setAttribute('aria-live', 'polite');
    for (const digits of CARDS) {
      await attempt(digits);
      await wait(120);
    }
    spots.card.textContent = 'One customer';
    button.disabled = false;
    running = false;
  });

  reset.addEventListener('click', () => {
    if (running) return;
    failures = 0;
    show();
    say.textContent = 'An hour later, the count is back to zero.';
    button.focus();
  });
}
