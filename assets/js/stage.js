// A demo's piece of yard: the picture underneath, labels on top, and lights
// that can be sent along the tracks. It only draws while something is moving.

import { FlatPlan, Plan } from './plan.js';
import { still, svg } from './draw.js';

export const TINT = {
  amber: [1, 0.56, 0.2],
  stop: [1, 0.12, 0.055],
  clear: [0.13, 0.95, 0.52],
  lamp: [1, 0.88, 0.7],
};
const FLOOR = [0.0018, 0.0097, 0.0116];

class Light {
  constructor(stage, { track, x, tint = TINT.amber, tail = 120, dir = 1 }) {
    Object.assign(this, { stage, track, x, tail, dir, tint: [...tint], power: 0, goal: null, wantTint: tint, wantPower: 1 });
  }

  turn(tint) {
    this.wantTint = tint;
    this.stage.wake();
    return this;
  }

  /** Travels to a point along its track, then resolves. */
  run(to, speed) {
    this.dir = to >= this.x ? 1 : -1;
    if (still.matches) {
      this.x = to;
      this.stage.wake();
      return Promise.resolve();
    }
    return new Promise((done) => {
      this.goal = { to, speed, done };
      this.stage.wake();
    });
  }

  fade() {
    this.wantPower = 0;
    this.stage.wake();
    return this;
  }

  step(dt) {
    let busy = false;
    if (this.goal) {
      const { to, speed, done } = this.goal;
      const next = this.x + this.dir * speed * dt;
      if ((to - next) * this.dir <= 0) {
        this.x = to;
        this.goal = null;
        done();
      } else this.x = next;
      busy = true;
    }
    const ease = Math.min(1, dt * 9);
    this.power += (this.wantPower - this.power) * ease;
    this.tint = this.tint.map((value, i) => value + (this.wantTint[i] - value) * ease);
    if (Math.abs(this.wantPower - this.power) > 0.004) busy = true;
    return busy;
  }
}

export class Stage {
  constructor(root, { height, layout }) {
    this.root = root;
    this.layout = layout;
    this.lights = [];
    this.lamps = [];
    this.bar = null;
    this.tracks = [];
    this.prepared = new Promise((done) => { this.announce = done; });
    this.floor = FLOOR;
    this.fade = [0.5, 0.5]; // how gently the picture starts at the left and ends at the right
    root.classList.add('stage');
    root.style.height = `${height}px`;
    this.height = height;

    let canvas = root.appendChild(document.createElement('canvas'));
    canvas.setAttribute('aria-hidden', 'true');
    this.overlay = svg('svg', { class: 'stage-labels', 'aria-hidden': 'true' }, root);

    new IntersectionObserver(([entry], watcher) => {
      if (!entry.isIntersecting) return;
      watcher.disconnect();
      try {
        this.plan = new Plan(canvas);
        this.plan.redraw = () => this.wake();
      } catch {
        const spare = canvas.cloneNode();
        canvas.replaceWith(spare);
        canvas = spare;
        this.plan = new FlatPlan(canvas);
      }
      new ResizeObserver(() => this.fit()).observe(root);
      this.fit();
    }, { rootMargin: '300px' }).observe(root);
  }

  fit() {
    const width = Math.round(this.root.clientWidth);
    if (!width || (width === this.width && this.ready)) return;
    this.width = width;
    this.plan.measure();
    this.overlay.setAttribute('viewBox', `0 0 ${width} ${this.height}`);
    this.overlay.replaceChildren();
    this.lamps = [];
    this.layout(this, width);
    this.ready = true;
    this.announce();
    this.wake();
  }

  addLight(options) {
    const light = new Light(this, options);
    this.lights.push(light);
    this.wake();
    return light;
  }

  /** A lamp has a drawn face and casts its colour on the ground around it. */
  addLamp(x, y, { size = 10, reach = 46 } = {}) {
    const face = svg('circle', { cx: x, cy: y, r: size, class: 't-lamp' }, this.overlay);
    const lamp = { x, y, reach, tint: TINT.clear, power: 0, want: 0 };
    lamp.set = (state) => {
      face.setAttribute('class', `t-lamp${state ? ` is-${state}` : ''}`);
      if (state) lamp.tint = { wait: TINT.amber, stop: TINT.stop, clear: TINT.clear }[state];
      lamp.want = state ? 1 : 0;
      this.wake();
    };
    this.lamps.push(lamp);
    return lamp;
  }

  wake() {
    if (this.running || !this.plan) return;
    this.running = true;
    let last = performance.now();
    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let busy = false;
      for (const light of this.lights) busy = light.step(still.matches ? 1 : dt) || busy;
      for (const lamp of this.lamps) {
        lamp.power += (lamp.want - lamp.power) * (still.matches ? 1 : Math.min(1, dt * 8));
        if (Math.abs(lamp.want - lamp.power) > 0.004) busy = true;
      }
      if (this.bar) {
        this.bar.shut += (this.bar.want - this.bar.shut) * (still.matches ? 1 : Math.min(1, dt * 10));
        this.bar.flash = Math.max(0, this.bar.flash - dt * 2.4);
        if (Math.abs(this.bar.want - this.bar.shut) > 0.004 || this.bar.flash > 0) busy = true;
      }
      this.lights = this.lights.filter((light) => light.wantPower > 0 || light.power > 0.004);
      this.plan.draw(this);
      this.running = busy;
      if (busy) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
}
