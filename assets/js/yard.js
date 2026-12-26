// Draws the rail yard with WebGL. Everything on the ground is worked out per
// pixel from one flat plane seen in perspective, so there are no models or
// textures to download.

import { TRACK } from './sim.js';
import { SHARED, Surface } from './surface.js';

const MAX_LIGHTS = 12;
const LANES = 4;

const FRAGMENT = `
uniform vec2 uSize;
uniform float uTime;
uniform vec2 uVanish;       // where the tracks meet the horizon
uniform float uCamera;      // camera height
uniform vec4 uTurns;        // first points (start, end), second points (start, end)
uniform vec2 uLane[${LANES}];
uniform vec2 uGate[${LANES}];   // how far shut, flash
uniform float uHeat[${LANES}];  // light left behind on each track
uniform float uGateZ;
uniform vec4 uHead[${MAX_LIGHTS}];   // lane offsets, distance, direction
uniform vec4 uTint[${MAX_LIGHTS}];   // colour, strength
uniform vec2 uSpot[${MAX_LIGHTS}];   // the light's place on screen
uniform int uLights;
uniform vec3 uFloor;        // page colour the scene fades into

const float LIFT = 0.045;   // lights ride just above the rails, as a share of camera height
const float GAUGE = 0.085;
const vec3 LAMP = vec3(1.0, 0.56, 0.20);

${SHARED}
vec2 turnsAt(float z) {
  return vec2(1.0 - smoothstep(uTurns.y, uTurns.x, z),
              1.0 - smoothstep(uTurns.w, uTurns.z, z));
}

void main() {
  vec2 p = (gl_FragCoord.xy * 2.0 - uSize) / uSize.y;
  float px = 2.0 / uSize.y;
  vec2 v = p - uVanish;
  float below = -v.y;

  // Night air: petrol overhead, mist on the horizon, and a warm glow far away
  // where the payouts come from.
  float mist = noise(vec2(v.x * 1.7 + uTime * 0.018, v.y * 9.0)) * 0.6
             + noise(vec2(v.x * 4.1 - uTime * 0.026, v.y * 21.0 + 7.0)) * 0.4;
  float haze = exp(-abs(v.y) * 8.5);
  vec3 air = mix(vec3(0.0011, 0.0060, 0.0076), vec3(0.0024, 0.0165, 0.0200), exp(-max(v.y, 0.0) * 2.1));
  air += vec3(0.0035, 0.0330, 0.0375) * haze * (0.55 + 0.9 * mist) * exp(-abs(v.x) * 0.42);
  float glow = length(v * vec2(0.62, 2.9));
  air += LAMP * exp(-glow * 4.6) * (0.10 + 0.20 * mist);
  air += vec3(1.0, 0.70, 0.36) * exp(-glow * 19.0) * 0.85;
  air += vec3(1.0, 0.66, 0.34) * exp(-abs(v.y) * 210.0) * exp(-abs(v.x) * 4.4) * 0.40;

  vec3 light = air;

  if (below > 0.0004) {
    float z = uCamera / below;
    float x = v.x * z;
    float pxX = px * z;
    float pxZ = px * z * z / uCamera;
    vec2 turns = turnsAt(z);

    // Gravel, which only shows where light falls on it.
    float near = 1.0 - smoothstep(0.012, 0.055, pxX);
    float grit = noise(vec2(x, z) * 46.0) * 0.55 + noise(vec2(x, z) * 101.0) * 0.45;
    float gravel = mix(0.52, 0.10 + grit * grit * 2.0, near);

    float far = 1.0 - exp(-z * 0.085);
    vec3 ground = vec3(0.0007, 0.0042, 0.0053) * (0.5 + gravel);

    float rails = 0.0;
    float beds = 0.0;
    vec3 fire = vec3(0.0);

    for (int i = 0; i < ${LANES}; i++) {
      float off = x - dot(uLane[i], turns);
      float soft = max(fwidth(off), pxX * 0.5);
      float side = abs(off);

      float edge = abs(side - GAUGE);
      float width = 0.0062;
      float seen = max(width, soft * 0.7);
      float rail = smoothstep(seen + soft * 0.65, seen - soft * 0.65, edge) * min(1.0, 1.6 * width / seen);
      rails = max(rails, rail);

      float tie = abs(fract(z / 0.105) - 0.5) * 2.0;
      float ties = smoothstep(0.50, 0.62 + min(0.35, pxZ * 9.0), tie) * (1.0 - smoothstep(0.022, 0.060, pxZ));
      beds = max(beds, ties * smoothstep(0.158, 0.146, side));

      // Long-exposure light left on the track by whatever just passed.
      fire += LAMP * rail * uHeat[i] * 0.30;
      fire += LAMP * exp(-off * off / 0.030) * uHeat[i] * 0.016 * gravel;

      // Each provider's signal lights its own patch of ground.
      float reach = z - uGateZ;
      float across = exp(-pow(side / 0.30, 2.0));
      float shut = uGate[i].x;
      float flash = uGate[i].y;
      vec3 red = vec3(1.0, 0.075, 0.035);
      vec3 clear = vec3(0.07, 0.92, 0.46);
      fire += red * shut * across * exp(-abs(reach) / 0.34) * (0.16 + flash * 0.75) * gravel;
      fire += clear * (1.0 - shut) * across * exp(-abs(reach) / 0.28) * (0.010 + flash * 0.34) * gravel;
      float bar = smoothstep(0.011 + pxZ, 0.0, abs(reach)) * smoothstep(0.215, 0.200, side);
      fire += red * bar * shut * (1.5 + flash * 5.0);
    }

    ground += vec3(0.0045, 0.0230, 0.0260) * beds * (0.25 + gravel * 0.75);
    ground += vec3(0.0260, 0.0820, 0.0860) * rails * (0.55 + far * 0.6);
    ground = mix(ground, air, far) + fire;

    // The lights themselves ride a little above the rails.
    float zl = uCamera * (1.0 - LIFT) / below;
    float xl = v.x * zl;
    vec2 turnsL = turnsAt(zl);

    for (int k = 0; k < uLights; k++) {
      vec4 head = uHead[k];
      vec3 tint = uTint[k].rgb;
      float power = uTint[k].a;

      float along = (zl - head.z) * head.w;
      float off = xl - dot(head.xy, turnsL);
      float soft = max(fwidth(off), px * zl * 0.5);
      float tail = 1.05 + 0.42 * head.z;
      float trail = along > 0.0
        ? exp(-along / tail) * 0.72 + exp(-along / (tail * 0.22)) * 0.9
        : exp(along / (0.030 + px * zl * zl / uCamera));
      float wide = max(0.0125, soft * 0.85);
      float core = exp(-off * off / (wide * wide)) * min(1.0, 0.030 / wide);
      float bloom = 1.0 / (1.0 + pow(off / 0.040, 2.0));
      bloom *= bloom;
      vec3 hot = mix(tint, vec3(1.0, 0.90, 0.74), 0.55);
      light += hot * core * trail * power * 5.2;
      light += tint * bloom * trail * power * 0.52;

      float ahead = (z - head.z) * head.w;
      float beside = x - dot(head.xy, turns);
      float pool = exp(-abs(ahead) / (0.30 + 0.12 * head.z)) * exp(-beside * beside / 0.085);
      if (ahead < 0.0) {
        float cone = 0.085 - ahead * 0.15;
        pool += exp(ahead / 1.25) * exp(-beside * beside / (cone * cone)) * 0.8;
      }
      ground += tint * pool * power * 0.34 * gravel * (1.0 - far * 0.6);
      float glint = exp(-abs(ahead) / 1.9) * exp(-beside * beside / 0.05);
      ground += mix(tint, vec3(1.0, 0.95, 0.88), 0.3) * rails * glint * power * 1.9;
      ground += tint * beds * glint * power * 0.10;
    }

    light += ground - air;
  }

  // Bloom in the air around each light.
  for (int k = 0; k < uLights; k++) {
    float reach = length((p - uSpot[k]) * vec2(0.82, 1.0));
    float size = 1.0 / uHead[k].z;
    float power = uTint[k].a;
    vec3 tint = uTint[k].rgb;
    light += tint * power * size * 0.0052 / (reach * reach + 0.0011 * size + 0.00003) * exp(-reach * 3.4) * 0.30;
    light += vec3(1.0, 0.92, 0.80) * power * exp(-pow(reach / (0.0026 + 0.015 * size), 2.0)) * 2.6;
  }

  // Film-like shoulder, then a little grain so the dark areas never band.
  light = 1.0 - exp(-light * 1.25);
  light = toScreen(light);
  float settle = smoothstep(0.0, 0.17, gl_FragCoord.y / uSize.y);
  light = mix(uFloor, light, settle);
  light += (hash(gl_FragCoord.xy + fract(uTime) * 61.7) - 0.5) / 160.0;
  pixel = vec4(light, 1.0);
}`;

const AMBER = [1.0, 0.56, 0.2];
const RED = [1.0, 0.12, 0.055];
const GREEN = [0.13, 0.95, 0.52];

const blend = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);
const ease = (from, to, z) => {
  const t = Math.min(1, Math.max(0, (z - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

export class Yard extends Surface {
  constructor(canvas) {
    super(canvas, FRAGMENT, { sharpest: 1.75 });
    this.pointer = { x: 0, y: 0 };
    this.sway = { x: 0, y: 0 };
    this.heads = new Float32Array(MAX_LIGHTS * 4);
    this.tints = new Float32Array(MAX_LIGHTS * 4);
    this.spots = new Float32Array(MAX_LIGHTS * 2);
    this.gates = new Float32Array(LANES * 2);
    this.heats = new Float32Array(LANES);
    this.resize();
  }

  resize() {
    this.measure();
    const aspect = this.width / this.height;
    const tall = aspect < 0.9;
    this.camera = tall ? 0.86 : 1.02;
    this.vanish = tall ? { x: 0.06, y: -0.13 } : { x: aspect * 0.3, y: -0.07 };
    const across = tall ? [0.13, 0.375, 0.625, 0.87] : [0.13, 0.375, 0.62, 0.865];
    const at = across.map((f) => ((f * 2 - 1) * aspect - this.vanish.x) * TRACK.gate);
    const left = (at[0] + at[1]) / 2;
    const right = (at[2] + at[3]) / 2;
    this.lanes = [
      [left, at[0] - left],
      [left, at[1] - left],
      [right, at[2] - right],
      [right, at[3] - right],
    ];
  }

  setScale(scale) {
    if (Math.abs(scale - this.scale) < 0.05) return;
    this.scale = scale;
    this.resize();
  }

  offset(lane, z) {
    const [a, b] = this.lanes[lane];
    const first = 1 - ease(TRACK.first[1], TRACK.first[0], z);
    const second = 1 - ease(TRACK.second[1], TRACK.second[0], z);
    return a * first + b * second;
  }

  view() {
    return {
      x: this.vanish.x - this.sway.x * 0.045,
      y: this.vanish.y + this.sway.y * 0.018,
    };
  }

  /** Where a point on the track sits in the canvas, in CSS pixels. */
  project(lane, z, lift = 0) {
    const eye = this.view();
    const aspect = this.width / this.height;
    const x = eye.x + this.offset(lane, z) / z;
    const y = eye.y - (this.camera * (1 - lift)) / z;
    return {
      x: ((x / aspect + 1) / 2) * this.width,
      y: ((1 - y) / 2) * this.height,
      unit: this.height / 2 / z,
    };
  }

  draw(sim, floor = [6, 25, 28]) {
    const { gl, at } = this;
    this.sway.x += (this.pointer.x - this.sway.x) * 0.045;
    this.sway.y += (this.pointer.y - this.sway.y) * 0.045;
    const eye = this.view();

    const lights = sim.payouts.slice(0, MAX_LIGHTS);
    lights.forEach((payout, i) => {
      const [a, b] = this.lanes[payout.lane];
      let tint = AMBER;
      let power = 1;
      if (payout.state === 'delivered') {
        const t = ease(TRACK.gate, TRACK.gate - 0.45, payout.z);
        tint = blend(AMBER, GREEN, t);
        power = ease(TRACK.exit, TRACK.exit + 0.35, payout.z);
      } else if (payout.state === 'refused') {
        tint = RED;
        power = 1.25;
      } else if (payout.state === 'returning') {
        const t = Math.min(1, (payout.z - TRACK.gate) / (payout.turnAt - TRACK.gate));
        tint = blend(RED, AMBER, t * t);
        power = 0.95;
      }
      power *= payout.fade;
      this.heads.set([a, b, payout.z, payout.dir], i * 4);
      this.tints.set([...tint, power], i * 4);
      const x = eye.x + this.offset(payout.lane, payout.z) / payout.z;
      const y = eye.y - (this.camera * 0.955) / payout.z;
      this.spots.set([x, y], i * 2);
    });

    sim.gates.forEach((gate, i) => {
      this.gates.set([gate.shut, gate.flash], i * 2);
      this.heats[i] = gate.heat;
    });

    gl.uniform2f(at.uSize, this.canvas.width, this.canvas.height);
    gl.uniform1f(at.uTime, sim.time);
    gl.uniform2f(at.uVanish, eye.x, eye.y);
    gl.uniform1f(at.uCamera, this.camera);
    gl.uniform4f(at.uTurns, ...TRACK.first, ...TRACK.second);
    gl.uniform2fv(at.uLane, this.lanes.flat());
    gl.uniform2fv(at.uGate, this.gates);
    gl.uniform1fv(at.uHeat, this.heats);
    gl.uniform1f(at.uGateZ, TRACK.gate);
    gl.uniform4fv(at.uHead, this.heads);
    gl.uniform4fv(at.uTint, this.tints);
    gl.uniform2fv(at.uSpot, this.spots);
    gl.uniform1i(at.uLights, lights.length);
    gl.uniform3f(at.uFloor, floor[0] / 255, floor[1] / 255, floor[2] / 255);
    this.fill();
  }
}
