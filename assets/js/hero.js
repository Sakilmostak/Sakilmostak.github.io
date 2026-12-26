// The live yard at the top of the page: the picture, the four signals a
// visitor can switch, and the running tally.

import { PROVIDERS, TRACK } from './sim.js';
import { Yard } from './yard.js';
import { el, still } from './draw.js';

const HINT = 'Take a provider offline and watch its payouts turn back and find another track.';

export class Hero {
  constructor(root, sim) {
    this.root = root;
    this.sim = sim;
    this.yardBox = root.querySelector('[data-yard]');
    this.tally = root.querySelector('[data-tally]');
    this.visible = true;
    this.frames = [];
    this.quietUntil = 0;

    try {
      this.yard = new Yard(root.querySelector('[data-yard-canvas]'));
    } catch {
      // No WebGL: the still picture stays, and the rest of the page works.
      root.querySelector('[data-signals]').remove();
      this.tally.textContent = '';
      return;
    }

    this.addSignals(root.querySelector('[data-signals]'));
    this.watch();
    this.fit();
    this.yardBox.classList.add('is-live');
    this.schedule = { next: 2.4, lane: 1 };
  }

  addSignals(holder) {
    this.signals = PROVIDERS.map((name, lane) => {
      // The two left-hand tracks lean right, so their signals stand on the left.
      const button = el('button', `signal${lane < 2 ? ' signal--left' : ''}`);
      button.type = 'button';
      const post = el('span', 'signal-post');
      const head = el('span', 'signal-head');
      head.append(el('span', 'signal-lamp signal-lamp--stop'), el('span', 'signal-lamp signal-lamp--clear'));
      post.append(head);
      const words = el('span', 'signal-text');
      const state = el('span', 'signal-state');
      const action = el('span', 'signal-action');
      action.setAttribute('aria-hidden', 'true');
      const spoken = el('span', 'sr');
      words.append(el('span', 'signal-name', name), state, action, spoken);
      button.append(post, words);
      button.addEventListener('click', () => this.toggle(lane));
      holder.append(button);
      return { button, state, action, spoken };
    });
    this.sim.on((event) => {
      if (event.type === 'online' || event.type === 'offline') this.label();
    });
    this.label();
  }

  label() {
    this.sim.gates.forEach((gate, lane) => {
      const { button, state, action, spoken } = this.signals[lane];
      button.dataset.offline = String(!gate.online);
      state.textContent = gate.online ? 'Online' : 'Offline';
      action.textContent = gate.online ? 'Take offline' : 'Bring back';
      spoken.textContent = gate.online ? 'Take it offline' : 'Bring it back';
    });
  }

  toggle(lane) {
    this.quietUntil = this.sim.time + 25;
    this.schedule.lane = null;
    const allowed = this.sim.setOnline(lane, !this.sim.gates[lane].online);
    if (!allowed) this.say('Keep one provider online, so there’s somewhere left to retry.');
    if (still.matches) {
      for (let i = 0; i < 360; i++) this.sim.step(1 / 60);
      this.draw();
      this.count(true);
    }
  }

  say(message) {
    this.message = message;
    this.messageUntil = this.sim.time + 4.5;
    this.tally.textContent = message;
  }

  count(force = false) {
    if (this.message && this.sim.time < this.messageUntil) return;
    if (!force && this.sim.time < (this.nextCount ?? 0)) return;
    this.message = null;
    this.nextCount = this.sim.time + 0.3;
    const { delivered, rerouted } = this.sim.totals;
    if (delivered < 3) {
      this.tally.textContent = HINT;
      return;
    }
    if (!this.numbers) {
      this.numbers = [el('strong'), el('strong')];
    }
    this.numbers[0].textContent = `${delivered} payouts`;
    this.numbers[1].textContent = `${rerouted} sent another way`;
    if (this.numbers[0].parentNode !== this.tally) {
      this.tally.replaceChildren('Live model: ', this.numbers[0], ' delivered, ', this.numbers[1], ', none lost. Try taking a provider offline.');
    }
  }

  /** Providers go down by themselves now and then, unless a visitor has the controls. */
  autopilot() {
    const { sim, schedule } = this;
    if (sim.time < schedule.next || sim.time < this.quietUntil) return;
    if (schedule.down !== undefined && schedule.down !== null) {
      sim.setOnline(schedule.down, true, 'model');
      schedule.down = null;
      schedule.next = sim.time + 7 + sim.random() * 5;
      return;
    }
    if (sim.onlineCount() < sim.lanes) {
      schedule.next = sim.time + 5;
      return;
    }
    const lane = schedule.lane ?? Math.floor(sim.random() * sim.lanes);
    schedule.lane = null;
    if (sim.setOnline(lane, false, 'model')) schedule.down = lane;
    schedule.next = sim.time + 9;
  }

  fit() {
    this.yard.resize();
    const outer = this.yard.project(0, TRACK.gate);
    this.close = outer.x - outer.unit * 0.17 < 130;
    this.root.classList.toggle('is-close', this.close);
    this.draw();
  }

  watch() {
    new ResizeObserver(() => this.fit()).observe(this.yardBox);

    new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
    }).observe(this.yardBox);

    if (window.matchMedia('(hover: hover)').matches && !still.matches) {
      this.root.addEventListener('pointermove', (event) => {
        this.yard.pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
        this.yard.pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
      }, { passive: true });
    }
  }

  /** Runs every animation frame. `gap` is how long the last one took, in seconds. */
  frame(gap) {
    if (!this.yard) return;
    this.autopilot();
    if (!this.visible) return;
    this.draw();
    this.count();
    this.pace(gap);
  }

  draw() {
    this.yard.draw(this.sim);
    this.signals.forEach(({ button }, lane) => {
      const spot = this.yard.project(lane, TRACK.gate);
      // Over the track where space is short, otherwise to one side of it.
      const [beside, back] = this.close ? [0, 50] : lane < 2 ? [-spot.unit * 0.17, 100] : [spot.unit * 0.2, 0];
      button.style.transform = `translate(calc(${(spot.x + beside).toFixed(1)}px - ${back}%), ${spot.y.toFixed(1)}px)`;
    });
  }

  /**
   * Draws fewer pixels if the device can't keep up. If two steps down make no
   * difference, something else sets the pace, such as a phone saving battery,
   * so the picture goes back to full sharpness.
   */
  pace(gap) {
    if (this.settled || gap > 0.5) return;
    this.frames.push(gap);
    if (this.frames.length < 45) return;
    const middle = this.frames.sort((a, b) => a - b)[22];
    this.frames = [];
    if (middle <= 1 / 42) return;

    const { yard } = this;
    this.start ??= { middle, scale: yard.scale, steps: 0 };
    if (this.start.steps === 2 && middle > this.start.middle * 0.85) {
      yard.setScale(this.start.scale);
      this.settled = true;
    } else if (yard.scale > 0.55) {
      yard.setScale(Math.max(0.55, yard.scale * 0.78));
      this.start.steps++;
    } else {
      this.settled = true;
    }
    this.draw();
  }
}
