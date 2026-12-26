// A small model of payout routing. It has no knowledge of the page: the yard
// draws it, the audit trail lists its events, and the assistant answers from them.
//
// Distances are "z": how far down the track something is. Payouts start far
// away and travel towards the viewer, through two sets of points, to one of
// four providers.

export const TRACK = {
  far: 36,
  gate: 2.05,
  exit: 0.42,
  // Where each set of points starts and finishes turning.
  first: [15, 7.2],
  second: [6.4, 3.3],
};

export const PROVIDERS = ['Provider A', 'Provider B', 'Provider C', 'Provider D'];

const speedAt = (z) => 0.6 + 0.86 * z;

export class PayoutSim {
  constructor({ lanes = 4, random = Math.random, now = () => Date.now() } = {}) {
    this.lanes = lanes;
    this.random = random;
    this.now = now;
    this.time = 0;
    this.nextId = 1;
    this.payouts = [];
    this.gates = Array.from({ length: lanes }, () => ({ online: true, shut: 0, flash: 0, heat: 0 }));
    this.totals = { delivered: 0, rerouted: 0 };
    this.traces = new Map();
    this.listeners = new Set();
    this.untilNext = 0.2;
    this.lastLane = -1;
  }

  on(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(type, detail = {}) {
    const event = { type, at: this.now(), ...detail };
    if (detail.id) {
      const trace = this.traces.get(detail.id) ?? [];
      trace.push(event);
      this.traces.set(detail.id, trace);
      if (this.traces.size > 160) this.traces.delete(this.traces.keys().next().value);
    }
    for (const listener of this.listeners) listener(event);
  }

  onlineCount() {
    return this.gates.filter((gate) => gate.online).length;
  }

  /** Returns false when the change isn't allowed: a retry needs somewhere to go. */
  setOnline(lane, online, by = 'visitor') {
    const gate = this.gates[lane];
    if (gate.online === online) return true;
    if (!online && this.onlineCount() <= 1) return false;
    gate.online = online;
    gate.changedAt = this.now();
    this.emit(online ? 'online' : 'offline', { lane, by });
    return true;
  }

  launch(lane = this.pickLane()) {
    const id = this.nextId++;
    this.payouts.push({
      id,
      lane,
      tried: [lane],
      z: TRACK.far,
      dir: 1,
      state: 'inbound',
      hold: 0,
      age: 0,
      warmth: 0,
      fade: 0,
    });
    this.emit('created', { id });
    this.emit('sent', { id, lane });
  }

  pickLane() {
    let lane;
    do lane = Math.floor(this.random() * this.lanes);
    while (lane === this.lastLane && this.lanes > 1);
    this.lastLane = lane;
    return lane;
  }

  nextRoute(payout) {
    const open = [];
    for (let i = 0; i < this.lanes; i++) if (!payout.tried.includes(i)) open.push(i);
    if (!open.length) {
      // Everything has been tried once: go to a provider that is up now.
      this.gates.forEach((gate, i) => gate.online && open.push(i));
      payout.tried = [];
    }
    // The nearest track first, as a shunter would.
    open.sort((a, b) => Math.abs(a - payout.lane) - Math.abs(b - payout.lane));
    return open[0];
  }

  step(dt) {
    this.time += dt;
    this.untilNext -= dt;
    if (this.untilNext <= 0) {
      this.launch();
      this.untilNext = 0.62 + this.random() * 0.5;
    }

    for (const gate of this.gates) {
      const target = gate.online ? 0 : 1;
      gate.shut += (target - gate.shut) * Math.min(1, dt * 7);
      gate.flash = Math.max(0, gate.flash - dt * 2.2);
      gate.heat *= Math.exp(-dt * 0.55);
    }

    for (const payout of this.payouts) this.move(payout, dt);
    this.payouts = this.payouts.filter((payout) => payout.state !== 'gone');
  }

  move(payout, dt) {
    payout.age += dt;
    payout.fade = Math.min(1, payout.fade + dt * 2.2);

    if (payout.state === 'refused') {
      payout.hold -= dt;
      if (payout.hold > 0) return;
      const from = payout.lane;
      payout.nextLane = this.nextRoute(payout);
      const samePair = payout.nextLane >> 1 === from >> 1;
      payout.turnAt = (samePair ? TRACK.second[0] : TRACK.first[0]) + 0.5;
      payout.state = 'returning';
      payout.dir = -1;
      return;
    }

    if (payout.state === 'returning') {
      payout.z += speedAt(payout.z) * 1.15 * dt;
      if (payout.z >= payout.turnAt) {
        payout.lane = payout.nextLane;
        payout.tried.push(payout.lane);
        payout.dir = 1;
        payout.state = 'inbound';
        this.totals.rerouted++;
        this.emit('rerouted', { id: payout.id, lane: payout.lane });
      }
      return;
    }

    const before = payout.z;
    if (payout.z < TRACK.first[1]) {
      const gate = this.gates[payout.lane];
      gate.heat = Math.min(1, gate.heat + dt * 1.5);
    }
    payout.z -= speedAt(payout.z) * dt;

    if (payout.state === 'inbound' && before > TRACK.gate && payout.z <= TRACK.gate) {
      const gate = this.gates[payout.lane];
      if (gate.online) {
        payout.state = 'delivered';
        this.totals.delivered++;
        gate.flash = 1;
        this.emit('delivered', { id: payout.id, lane: payout.lane });
      } else {
        payout.z = TRACK.gate + 0.04;
        payout.state = 'refused';
        payout.hold = 0.34;
        gate.flash = 1;
        this.emit('refused', { id: payout.id, lane: payout.lane });
      }
    }

    if (payout.z <= TRACK.exit) payout.state = 'gone';
  }
}
