// The end of the page: a town across the water at night. Its windows come on
// as a visitor arrives, and near the pointer.

import { SHARED, Surface } from './surface.js';
import { still } from './draw.js';
import { keepPace } from './pace.js';

const QUAY = 16; // height of the quay above the water, in CSS pixels
const AWAKE = 0.3; // share of windows that are lit once the town has settled

const FRAGMENT = `
uniform float uSharp;             // device pixels per CSS pixel
uniform float uTime;
uniform float uShore;             // height of the waterline above the bottom edge
uniform float uSky;               // height of everything above the waterline
uniform float uLean;              // follows the pointer, for depth
uniform float uWarmth;            // light the town throws on the haze above it
uniform vec2 uCell;               // one window and the wall around it
uniform vec2 uPane;               // half the size of a window
uniform ivec2 uGrid;
uniform sampler2D uTown;          // a texel for each cell: how lit, kind and shade, warmth
uniform sampler2D uBack;          // heights of the two rows of buildings behind

const float QUAY = ${QUAY}.0;
const vec3 AMBER = vec3(1.0, 0.56, 0.20);

${SHARED}

vec4 cellAt(ivec2 c) {
  if (c.x < 0 || c.y < 0 || c.x >= uGrid.x || c.y >= uGrid.y) return vec4(0.0);
  return texelFetch(uTown, c, 0);
}

float outside(vec2 off, vec2 size) { return length(max(abs(off) - size, 0.0)); }

float scatter(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// Everything above the water. q.y is the height above the shore, and reach is
// how many cells away a window's glow is still looked for.
vec3 scene(vec2 q, int reach) {
  float up = q.y / uSky;
  vec3 c = mix(vec3(0.0044, 0.0092, 0.0280), vec3(0.0015, 0.0021, 0.0042), ramp(0.0, 0.92, up));
  c += AMBER * uWarmth * exp(-up * 4.6) * 0.0125;

  // A few faint stars, one at most in each patch of sky.
  vec2 patch_ = floor(q / 46.0);
  float seed = scatter(patch_);
  if (seed > 0.62) {
    vec2 place = (patch_ + 0.15 + 0.7 * vec2(scatter(patch_ + 3.1), scatter(patch_ + 7.7))) * 46.0;
    float twinkle = 0.75 + 0.25 * sin(uTime * (0.5 + seed) + seed * 90.0);
    c += vec3(0.60, 0.72, 1.0) * exp(-square(length(q - place) / 0.85)) * (seed - 0.60) * 0.55 * twinkle * ramp(0.30, 0.75, up);
  }

  // Two rows of buildings behind, paler with distance.
  float mist = exp(-q.y / (uSky * 0.16));
  float far = texelFetch(uBack, ivec2(int((q.x + 60.0 + uLean * 4.0) / 6.0), 0), 0).r * uSky;
  float middle = texelFetch(uBack, ivec2(int((q.x + 60.0 + uLean * 9.0) / 6.0), 0), 0).g * uSky;
  if (q.y < far) c = vec3(0.0029, 0.0058, 0.0165) + vec3(0.0030, 0.0045, 0.0095) * mist;
  if (q.y < middle) c = vec3(0.0019, 0.0036, 0.0098) + vec3(0.0024, 0.0034, 0.0066) * mist;

  // The front row, one cell to a window.
  vec2 g = vec2(q.x + 30.0 + uLean * 16.0, q.y - QUAY) / uCell;
  ivec2 here = ivec2(floor(g));
  if (here.y >= -3 && here.y < uGrid.y + 3) {
    vec2 at = (fract(g) - 0.5) * uCell;
    float soft = 0.7 / uSharp;
    vec4 own = cellAt(here);
    float kind = own.g * 255.0;
    if (kind > 90.0) {
      bool window = kind > 190.0;
      float shade = (kind - (window ? 200.0 : 100.0)) / 40.0;
      c = mix(vec3(0.0008, 0.0012, 0.0027), vec3(0.0020, 0.0033, 0.0080), shade);
      if (window) {
        float pane = ramp(soft, -soft, max(abs(at.x) - uPane.x, abs(at.y) - uPane.y));
        c += vec3(0.0016, 0.0027, 0.0068) * pane;
        c += mix(AMBER, vec3(1.0, 0.72, 0.42), own.b) * own.r * pane * 1.05;
      }
    } else if (kind > 30.0) {
      c = mix(c, vec3(0.0016, 0.0026, 0.0062), ramp(1.2, 0.5, abs(at.x)));
    }
    float limit = float(reach) * uCell.x;
    for (int y = -reach; y <= reach; y++) {
      for (int x = -reach; x <= reach; x++) {
        vec4 near = cellAt(here + ivec2(x, y));
        if (near.r == 0.0 || near.g < 0.75) continue;
        float d = outside(at - vec2(x, y) * uCell, uPane);
        c += AMBER * near.r * (exp(-d / 3.6) * 0.085 + exp(-d / 12.0) * 0.022) * square(max(0.0, 1.0 - d / limit));
      }
    }
  }

  // The quay, its railing and its lamps.
  if (q.y < QUAY) c = vec3(0.0010, 0.0016, 0.0036);
  c += vec3(0.020, 0.030, 0.056) * exp(-square((q.y - QUAY + 1.0) / 0.9));
  float post = (fract((q.x + 40.0) / 168.0) - 0.5) * 168.0;
  float lamp = length(vec2(post, q.y - QUAY - 11.0));
  c += vec3(0.42, 0.60, 1.0) * (exp(-lamp / 1.5) * 0.9 + exp(-lamp / 9.0) * 0.055);
  return c;
}

void main() {
  vec2 p = gl_FragCoord.xy / uSharp;
  float above = p.y - uShore;
  vec3 light;
  if (above >= 0.0) {
    light = scene(vec2(p.x, above), 2);
  } else {
    // The water gives the town back, drawn out and broken into ripples.
    float deep = -above;
    float swell = noise(vec2(p.x * 0.010 + uTime * 0.04, deep * 0.085 - uTime * 0.42)) - 0.5;
    float ripple = noise(vec2(p.x * 0.030 - uTime * 0.10, deep * 0.34 - uTime * 0.95)) - 0.5;
    float sway = swell * (1.6 + deep * 0.085) + ripple * (1.2 + deep * 0.05);
    light = vec3(0.0);
    for (int i = 0; i < 6 && deep < uSky; i++) {
      float part = float(i) - 2.5;
      light += scene(vec2(p.x + sway + part * ripple * 1.4, max(0.0, deep * 0.80 + part * (1.4 + deep * 0.055))), 1);
    }
    float glitter = 0.45 + 1.1 * ramp(0.25, 0.75, ripple + 0.5);
    light *= 0.62 / 6.0 * glitter * exp(-deep / (uSky * 0.17));
    light += vec3(0.0015, 0.0021, 0.0040) * ramp(0.0, uSky * 0.5, deep);
    light += vec3(0.0100, 0.0160, 0.0340) * exp(-deep / 1.4);
  }
  light = toScreen(1.0 - exp(-light * 1.3));
  pixel = vec4(light + (hash(gl_FragCoord.xy + fract(uTime) * 61.7) - 0.5) / 170.0, 1.0);
}`;

/** A repeatable random source, so the town has the same streets on every visit. */
const seeded = (seed) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

/** How tall the town is along its width: two clusters, with a dip between them. */
const profile = (x) => {
  const hill = (middle, width, height) => height * Math.exp(-(((x - middle) / width) ** 2));
  return 0.3 + hill(0.68, 0.16, 0.7) + hill(0.22, 0.13, 0.42) + hill(0.93, 0.08, 0.26);
};

export class Town extends Surface {
  constructor(canvas) {
    super(canvas, FRAGMENT, { sharpest: 1.5 });
    this.time = 0;
    this.pointer = 0;
    this.lean = 0;
    this.untilNext = 0;
  }

  build() {
    super.build();
    const { gl } = this;
    for (const unit of [0, 1]) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const name of ['TEXTURE_MIN_FILTER', 'TEXTURE_MAG_FILTER']) gl.texParameteri(gl.TEXTURE_2D, gl[name], gl.NEAREST);
      for (const name of ['TEXTURE_WRAP_S', 'TEXTURE_WRAP_T']) gl.texParameteri(gl.TEXTURE_2D, gl[name], gl.CLAMP_TO_EDGE);
    }
    this.uploaded = false;
  }

  /** Builds the town for the canvas's size, with a share of its windows already lit. */
  fit(shoreFromTop, awake) {
    this.measure();
    this.uploaded = false;
    this.sky = shoreFromTop;
    const small = this.width < 620;
    this.cell = small ? [9, 12.5] : [11.5, 16];
    this.pane = small ? [2.2, 3] : [2.9, 3.9];
    const tallest = Math.floor((this.sky * 0.8 - QUAY) / this.cell[1]);
    this.columns = Math.ceil((this.width + 90) / this.cell[0]);
    this.rows = Math.max(6, tallest + 3);
    this.plan(seeded(small ? 11 : 4), tallest);
    this.target = Math.round(this.windows.size * AWAKE);
    this.lit = new Set();
    for (const window of this.dark.splice(0, Math.round(this.windows.size * awake))) {
      window.lit = 1;
      this.lit.add(window);
      this.paint(window);
    }
  }

  plan(random, tallest) {
    const { columns, rows } = this;
    this.cells = new Uint8Array(columns * rows * 4);
    const put = (x, y, kind) => {
      if (x < 0 || x >= columns || y < 0 || y >= rows) return;
      this.cells[(y * columns + x) * 4 + 1] = kind;
    };
    const between = (from, to) => from + Math.floor(random() * (to - from + 1));

    for (let x = -2; x < columns;) {
      const width = between(6, 13);
      const height = Math.max(4, Math.round(tallest * profile((x + width / 2) / columns) * (0.62 + random() * 0.42)));
      const shade = between(0, 39);
      const inset = width > 8 && random() < 0.45 ? between(2, 3) : 0;
      const crown = inset ? between(2, Math.max(2, Math.floor(height * 0.28))) : 0;
      const everyThird = random() < 0.35;
      const tallFloors = random() < 0.25;
      for (let i = 0; i < width; i++) {
        const inner = i >= inset && i < width - inset;
        const top = Math.min(rows, inner ? height + crown : height);
        for (let y = 0; y < top; y++) {
          const edge = i === 0 || i === width - 1 || (y >= height && (i === inset || i === width - inset - 1));
          const blank = edge || y === 0 || y === top - 1 || (everyThird && i % 3 === 0) || (tallFloors && y % 2 === 0);
          put(x + i, y, (blank ? 100 : 200) + shade);
        }
      }
      // Something on the roof: a stairhead or a mast.
      const roof = height + crown;
      const middle = x + Math.floor(width / 2);
      if (random() < 0.4) {
        put(middle, roof, 100 + shade);
        put(middle + 1, roof, 100 + shade);
      } else if (random() < 0.4) {
        put(middle, roof, 60);
        put(middle, roof + 1, 60);
      }
      x += width + (random() < 0.3 ? 1 : 0);
    }

    this.windows = new Map();
    for (let i = 0; i < columns * rows; i++) {
      if (this.cells[i * 4 + 1] < 200) continue;
      this.cells[i * 4 + 2] = Math.floor(random() * 255);
      this.windows.set(i, { i, level: 0.5 + random() * 0.5, lit: 0, until: 0 });
    }
    this.dark = [...this.windows.values()].map((window) => [random(), window]).sort((a, b) => a[0] - b[0]).map(([, window]) => window);

    this.steps = Math.ceil((this.width + 140) / 6);
    this.back = new Uint8Array(this.steps * 4);
    for (const [channel, least, most, lift, scale] of [[0, 5, 13, 0.1, 0.62], [1, 6, 15, 0.05, 0.56]]) {
      for (let x = 0; x < this.steps;) {
        const width = between(least, most);
        const height = lift + scale * profile(Math.min(1, x / this.steps + (channel ? 0.05 : -0.09))) * (0.55 + random() * 0.45);
        for (let i = 0; i < width && x < this.steps; i++, x++) this.back[x * 4 + channel] = Math.min(255, height * 255);
      }
    }
  }

  paint({ i, level, lit }) {
    this.cells[i * 4] = Math.round(255 * level * lit);
    this.changed = true;
  }

  /** Someone near the pointer turns a light on, and leaves it on for a while. */
  touch(x, y) {
    const [wide, high] = this.cell;
    const column = Math.floor((x + 30 + this.lean * 16) / wide);
    const row = Math.floor((this.sky - y - QUAY) / high);
    for (let b = -3; b <= 3; b++) {
      for (let a = -4; a <= 4; a++) {
        if (Math.hypot(a * wide, b * high) > 44 || column + a < 0 || column + a >= this.columns) continue;
        const window = this.windows.get((row + b) * this.columns + column + a);
        if (!window) continue;
        window.until = this.time + 3 + Math.random() * 5;
        this.lit.add(window);
      }
    }
  }

  step(dt) {
    this.time += dt;
    this.lean += (this.pointer - this.lean) * Math.min(1, dt * 3);

    // The town wakes quickly at first. After that, lights go on and off now and then.
    this.untilNext -= dt;
    if (this.untilNext <= 0) {
      const waking = this.lit.size < this.target;
      for (let n = waking ? Math.ceil(this.target / 90) : 1; n > 0; n--) {
        const window = this.dark.shift();
        if (!window) break;
        window.until = this.time + 25 + Math.random() * 60;
        this.lit.add(window);
        this.dark.push(window);
      }
      this.untilNext = waking ? 0.03 : 0.5 + Math.random();
    }

    for (const window of this.lit) {
      const wanted = this.time < window.until ? 1 : 0;
      if (window.lit === wanted) {
        if (!wanted) this.lit.delete(window);
        continue;
      }
      window.lit = wanted ? Math.min(1, window.lit + dt * 5) : Math.max(0, window.lit - dt * 1.6);
      this.paint(window);
    }
  }

  draw() {
    const { gl, at } = this;
    const send = (unit, width, height, data) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    };
    if (!this.uploaded) send(1, this.steps, 1, this.back);
    if (!this.uploaded || this.changed) send(0, this.columns, this.rows, this.cells);
    this.uploaded = true;
    this.changed = false;

    gl.uniform1i(at.uTown, 0);
    gl.uniform1i(at.uBack, 1);
    gl.uniform1f(at.uSharp, this.scale);
    gl.uniform1f(at.uTime, this.time);
    gl.uniform1f(at.uShore, this.height - this.sky);
    gl.uniform1f(at.uSky, this.sky);
    gl.uniform1f(at.uLean, this.lean);
    gl.uniform1f(at.uWarmth, 0.3 + (1.1 * this.lit.size) / this.target);
    gl.uniform2f(at.uCell, ...this.cell);
    gl.uniform2f(at.uPane, ...this.pane);
    gl.uniform2i(at.uGrid, this.columns, this.rows);
    this.fill();
  }
}

export function startTown(root) {
  const box = root.querySelector('[data-town]');
  const copy = root.querySelector('[data-town-copy]');
  let town;
  let pace;
  let visible = false;

  const fit = (awake) => {
    // The shore sits a little above the words.
    const above = copy.getBoundingClientRect().top - box.getBoundingClientRect().top;
    town.fit(Math.round(above - Math.min(84, box.clientHeight * 0.085)), awake);
    town.draw();
  };

  const start = () => {
    try {
      town = new Town(box.querySelector('canvas'));
    } catch {
      box.classList.add('is-still');
      return;
    }
    fit(still.matches ? AWAKE : 0.05);
    town.redraw = () => town.draw();
    box.classList.add('is-live');
    pace = keepPace(() => town.scale, (scale) => {
      town.scale = scale;
      town.measure();
      town.draw();
    });
    const shape = () => `${box.clientWidth} ${box.clientHeight} ${copy.offsetTop}`;
    let known = shape();
    const watcher = new ResizeObserver(() => {
      if (shape() === known) return;
      known = shape();
      fit(AWAKE);
    });
    watcher.observe(box);
    watcher.observe(copy);
    if (still.matches) return;
    for (const type of ['pointermove', 'pointerdown']) {
      root.addEventListener(type, (event) => {
        const edges = box.getBoundingClientRect();
        if (event.pointerType === 'mouse') town.pointer = ((event.clientX - edges.left) / edges.width) * 2 - 1;
        town.touch(event.clientX - edges.left, event.clientY - edges.top);
      }, { passive: true });
    }
  };

  // Get ready before it's in view, and wake the town once it is.
  new IntersectionObserver(([entry], watcher) => {
    if (!entry.isIntersecting) return;
    watcher.disconnect();
    start();
  }, { rootMargin: '700px' }).observe(box);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }, { rootMargin: '-80px' }).observe(box);

  return (gap) => {
    if (!visible || !town || still.matches) return;
    town.step(Math.min(0.05, gap));
    town.draw();
    pace(gap);
  };
}
