// The yard again at the foot of the page, with payouts heading away.

import { TRACK } from './sim.js';
import { Yard } from './yard.js';
import { still } from './draw.js';

class Departures {
  constructor() {
    this.time = 0;
    this.payouts = [];
    this.next = 0;
    this.lane = 0;
    this.gates = Array.from({ length: 4 }, () => ({ shut: 0, flash: 0, heat: 0 }));
  }

  step(dt) {
    this.time += dt;
    this.next -= dt;
    if (this.next <= 0) {
      this.lane = (this.lane + 1 + Math.floor(Math.random() * 2)) % 4;
      this.payouts.push({ lane: this.lane, z: 0.5, dir: -1, state: 'inbound', fade: 0, turnAt: TRACK.far });
      this.gates[this.lane].flash = 1;
      this.next = 1.1 + Math.random() * 0.9;
    }
    for (const gate of this.gates) {
      gate.flash = Math.max(0, gate.flash - dt * 1.4);
      gate.heat *= Math.exp(-dt * 0.55);
    }
    for (const payout of this.payouts) {
      payout.z += (0.5 + 0.8 * payout.z) * dt;
      payout.fade = Math.min(1, payout.fade + dt * 1.6, (TRACK.far + 8 - payout.z) / 8);
      if (payout.z < 7) this.gates[payout.lane].heat = Math.min(1, this.gates[payout.lane].heat + dt);
    }
    this.payouts = this.payouts.filter((payout) => payout.z < TRACK.far + 8);
  }
}

export function startDepartures(box) {
  let yard;
  let visible = false;
  const model = new Departures();

  const start = () => {
    try {
      yard = new Yard(box.querySelector('canvas'));
    } catch {
      box.classList.add('is-still');
      return;
    }
    yard.setScale(Math.min(yard.scale, 1.25));
    for (let i = 0; i < 420; i++) model.step(1 / 60);
    yard.draw(model);
    box.classList.add('is-live');
    new ResizeObserver(() => {
      yard.resize();
      yard.draw(model);
    }).observe(box);
  };

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && !yard) start();
  }, { rootMargin: '200px' }).observe(box);

  return (dt) => {
    if (!visible || !yard || still.matches) return;
    model.step(dt);
    yard.draw(model);
  };
}
