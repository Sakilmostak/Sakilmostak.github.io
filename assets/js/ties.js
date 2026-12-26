// Failed payments as the ties of a railway track. A light runs along it once,
// and one in five of them comes back.

import { onFirstView, still } from './draw.js';
import { SHARED, Surface } from './surface.js';

const MOST = 100;
// Any run of 25 from the start holds five, so half as many still tells the truth.
const RECOVERED = new Set([3, 9, 14, 17, 24, 28, 33, 38, 42, 49, 53, 57, 62, 68, 71, 77, 82, 86, 91, 97]);

const FRAGMENT = `
uniform vec2 uSize;
uniform float uSharp;
uniform float uCount;            // ties across the strip
uniform float uBack[${MOST}];   // how far each payment has come back
uniform float uFront;            // the light's place, in CSS pixels
uniform vec3 uFloor;

${SHARED}

void main() {
  vec2 p = gl_FragCoord.xy / uSharp;
  float middle = uSize.y * 0.5;
  float y = p.y - middle;
  float pitch = uSize.x / uCount;
  float spill = clamp(pitch * 0.9, 5.0, 13.0);
  float half_ = middle - 44.0;
  float soft = 0.75 / uSharp + 0.3;
  float grit = noise(p * 0.52) * 0.5 + noise(p * 1.13) * 0.5;
  float gravel = 0.12 + grit * grit * 1.95;

  vec3 red = vec3(1.0, 0.105, 0.055);
  vec3 green = vec3(0.10, 0.95, 0.50);
  vec3 light = vec3(0.0);

  int here = int(floor(p.x / pitch));
  for (int j = -7; j <= 7; j++) {
    int i = here + j;
    if (i < 0 || i >= int(uCount)) continue;
    float across = p.x - (float(i) + 0.5) * pitch;
    float past = max(abs(y) - half_, 0.0);
    float body = smoothstep(max(pitch * 0.21, 0.7) + soft, max(pitch * 0.21, 0.7) - soft, abs(across))
               * smoothstep(half_ + soft, half_ - soft, abs(y));
    float back = uBack[i];
    light += red * body * (1.0 - back) * (0.026 + 0.052 * gravel);
    light += mix(green, vec3(1.0), 0.28) * body * back * (0.85 + 0.35 * gravel);
    float reach = length(vec2(across, past));
    light += green * back * exp(-reach / spill) * (gravel * 0.20 + 0.03);
  }

  float rail = smoothstep(1.7 + soft, 1.7 - soft, abs(abs(y) - half_ * 0.5));
  light += vec3(0.034, 0.105, 0.110) * rail;

  float along = uFront - p.x;
  vec3 lamp = vec3(1.0, 0.56, 0.20);
  float trail = along > 0.0 ? 0.65 * exp(-along / 260.0) + 0.9 * exp(-along / 58.0) : exp(along / 3.0);
  float bloom = 1.0 / (1.0 + y * y / 90.0);
  light += vec3(1.0, 0.86, 0.66) * exp(-y * y / 7.0) * trail * 3.2;
  light += lamp * bloom * bloom * trail * 0.40;
  light += lamp * exp(-length(vec2(along, y)) / 62.0) * gravel * 0.42;
  light += mix(lamp, vec3(1.0), 0.35) * rail * (along > 0.0 ? exp(-along / 210.0) : exp(along / 70.0)) * 1.1;

  light *= smoothstep(0.0, 46.0, min(p.y, uSize.y - p.y));
  light = 1.0 - exp(-light * 1.25);
  pixel = vec4(toScreen(uFloor + light) + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;

const countFor = (width) => (width < 620 ? MOST / 2 : MOST);

/** Without WebGL: the finished picture, drawn plainly. */
function drawFlat(root) {
  const canvas = document.createElement('canvas');
  root.replaceChildren(canvas);
  const pen = canvas.getContext('2d');
  new ResizeObserver(() => {
    const { width, height } = root.getBoundingClientRect();
    const sharp = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * sharp;
    canvas.height = height * sharp;
    pen.scale(sharp, sharp);
    const pitch = width / countFor(width);
    for (let i = 0; i < countFor(width); i++) {
      pen.fillStyle = RECOVERED.has(i) ? '#4be3a0' : '#4d2620';
      pen.fillRect((i + 0.29) * pitch, 44, pitch * 0.42, height - 88);
    }
    pen.fillStyle = '#2c5a60';
    const reach = (height / 2 - 44) / 2;
    for (const side of [-reach, reach]) pen.fillRect(0, height / 2 + side - 1.7, width, 3.4);
  }).observe(root);
}

export function startTies(root) {
  const canvas = root.appendChild(document.createElement('canvas'));
  let surface;
  try {
    surface = new Surface(canvas, FRAGMENT);
  } catch {
    drawFlat(root);
    return;
  }
  const { gl, at } = surface;
  const back = new Float32Array(MOST);
  let count = MOST;
  let front = still.matches ? 1.4 : -0.06;

  const paint = () => {
    for (let i = 0; i < count; i++) {
      const passed = Math.min(1, Math.max(0, (front - (i + 0.5) / count) / 0.045));
      back[i] = RECOVERED.has(i) ? passed * passed * (3 - 2 * passed) : 0;
    }
    gl.uniform2f(at.uSize, surface.width, surface.height);
    gl.uniform1f(at.uSharp, surface.scale);
    gl.uniform1f(at.uCount, count);
    gl.uniform1fv(at.uBack, back);
    gl.uniform1f(at.uFront, front * surface.width);
    gl.uniform3f(at.uFloor, 0.0018, 0.0097, 0.0116);
    surface.fill();
  };

  new ResizeObserver(() => {
    surface.measure();
    count = countFor(surface.width);
    paint();
  }).observe(root);
  surface.redraw = paint;

  if (still.matches) return;
  onFirstView(root, () => {
    let last = performance.now();
    const step = (now) => {
      front += Math.min(0.05, (now - last) / 1000) * 0.46;
      last = now;
      paint();
      if (front < 2.2) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, 0.6);
}
