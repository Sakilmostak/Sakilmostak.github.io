// Two requests for one payout. The lock lets one through at a time.

import { column, onFirstView, still, svg, text, wait } from './draw.js';
import { Stage, TINT } from './stage.js';

export function startLock(root) {
  const say = root.querySelector('[data-say]');
  const button = root.querySelector('[data-run]');
  const spots = {};
  let running = false;

  const stage = new Stage(root.querySelector('[data-stage]'), {
    height: 320,
    layout(scene, width) {
      const { left, right } = column(scene.root);
      const span = right - left;
      const slim = span < 620;
      const middle = 160;
      const sides = [96, 224];
      const enter = [left + span * (slim ? 0.31 : 0.25), left + span * (slim ? 0.5 : 0.38)];
      const leave = [left + span * (slim ? 0.65 : 0.6), left + span * (slim ? 0.84 : 0.72)];
      const siding = left + span * (slim ? 0.98 : 0.85);
      const away = width + 60;

      const route = (from, to, end, drawn) => ({ sides: [from, middle, to], turns: [...enter, ...leave], span: [-60, end], drawn });
      scene.tracks = [
        route(sides[0], middle, away, true),
        route(sides[1], sides[1], siding, true),
        route(sides[1], middle, away, false),
        route(sides[0], sides[1], siding, false),
      ];

      Object.assign(spots, {
        slim,
        hold: enter[0] - (slim ? 8 : 14),
        lock: left + span * (slim ? 0.57 : 0.47),
        provider: right - 8,
        siding: siding - 10,
        away,
      });

      const labels = scene.overlay;
      spots.waiting = [
        scene.addLamp(spots.hold, sides[0] - 32, { size: 8, reach: 34 }),
        scene.addLamp(spots.hold, sides[1] + 32, { size: 8, reach: 34 }),
      ];
      spots.lockLamp = scene.addLamp(spots.lock, middle - 36, { size: 12, reach: 44 });
      spots.providerLamp = scene.addLamp(spots.provider, middle - 36, { reach: 46 });
      svg('path', { d: `M ${siding} ${sides[1] - 17} v 34`, class: 't-buffer' }, labels);
      text(labels, left, sides[0] - 26, 'Request 1');
      text(labels, left, sides[1] + 38, 'Request 2');
      text(labels, spots.lock, middle - 62, 'Lock', { anchor: 'middle', strong: true });
      text(labels, spots.provider + 8, middle - 62, 'Provider', { anchor: 'end', strong: true });
      text(labels, siding, sides[1] + 38, 'Already paid', { anchor: 'end' });
    },
  });

  const run = async () => {
    if (running || !stage.ready) return;
    running = true;
    button.disabled = true;
    const speed = spots.slim ? 250 : 520;
    const lamps = [...spots.waiting, spots.lockLamp, spots.providerLamp];
    lamps.forEach((lamp) => lamp.set(''));

    const first = Math.random() < 0.5 ? 0 : 1;
    const second = 1 - first;
    const tail = spots.slim ? 80 : 170;
    const winner = stage.addLight({ track: first === 0 ? 0 : 2, x: -30, tail });
    const loser = stage.addLight({ track: second === 0 ? 3 : 1, x: -44, tail });

    say.textContent = 'Both requests arrive together.';
    await Promise.all([winner.run(spots.hold, speed), loser.run(spots.hold - 6, speed)]);

    spots.lockLamp.set('wait');
    spots.waiting[second].set('stop');
    loser.turn(TINT.stop);
    loser.tail = 26;
    say.textContent = `Request ${first + 1} takes the lock. Request ${second + 1} has to wait.`;
    await winner.run(spots.provider, speed);

    spots.providerLamp.set('clear');
    winner.turn(TINT.clear);
    say.textContent = `Request ${first + 1} pays the provider and lets go of the lock.`;
    winner.run(spots.away, speed).then(() => winner.fade());
    spots.lockLamp.set('');
    await wait(950);

    spots.waiting[second].set('');
    spots.lockLamp.set('wait');
    loser.turn(TINT.amber);
    loser.tail = tail;
    say.textContent = `Request ${second + 1} takes the lock, and finds the payout already paid.`;
    await loser.run(spots.siding, speed);
    spots.lockLamp.set('');
    loser.tail = 26;
    await wait(700);
    loser.fade();
    say.textContent = 'Two requests in, one payout out.';
    button.disabled = false;
    running = false;
  };

  button.addEventListener('click', () => {
    say.setAttribute('aria-live', 'polite');
    run();
  });
  if (!still.matches) onFirstView(stage.root, () => stage.prepared.then(run), 0.85);
}
