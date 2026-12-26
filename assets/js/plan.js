// The yard seen from straight above, for the demos. Tracks run left to right
// and may shift sideways twice, which is enough for a junction and a siding.

import { SHARED, Surface } from './surface.js';

const TRACKS = 4;
const LIGHTS = 8;
const LAMPS = 8;

const FRAGMENT = `
uniform vec2 uSize;              // CSS pixels
uniform float uSharp;            // device pixels per CSS pixel
uniform vec3 uSides[${TRACKS}];  // height at the left, in the middle, at the right
uniform vec4 uTurns[${TRACKS}];  // where each of the two shifts starts and ends
uniform vec3 uSpan[${TRACKS}];   // first x, last x, whether to draw the rails
uniform int uTracks;
uniform vec4 uLight[${LIGHTS}];  // x, track, direction, length of the trail
uniform vec4 uTint[${LIGHTS}];   // colour, strength
uniform vec2 uSpot[${LIGHTS}];
uniform int uLights;
uniform vec4 uLamp[${LAMPS}];    // x, y, reach, strength
uniform vec3 uLampTint[${LAMPS}];
uniform int uLamps;
uniform vec4 uBar;               // x, y, how far shut, flash
uniform vec2 uFade;              // how gently the scene starts at the left and ends at the right
uniform vec3 uFloor;

${SHARED}

float curve(float t) { return t * t * (3.0 - 2.0 * t); }

void main() {
  vec2 p = vec2(gl_FragCoord.x, uSize.y * uSharp - gl_FragCoord.y) / uSharp;
  float soft = 0.75 / uSharp + 0.35;

  float grit = noise(p * 0.52) * 0.5 + noise(p * 1.13) * 0.5;
  float gravel = 0.12 + grit * grit * 1.95;

  float rails = 0.0;
  float beds = 0.0;
  float dist[${TRACKS}];
  float foot[${TRACKS}];

  for (int i = 0; i < ${TRACKS}; i++) {
    dist[i] = 1e4;
    foot[i] = p.x;
    if (i >= uTracks) continue;
    vec4 turn = uTurns[i];
    float a = clamp((p.x - turn.x) / (turn.y - turn.x), 0.0, 1.0);
    float b = clamp((p.x - turn.z) / (turn.w - turn.z), 0.0, 1.0);
    float y = mix(mix(uSides[i].x, uSides[i].y, curve(a)), uSides[i].z, curve(b));
    float slope = (uSides[i].y - uSides[i].x) * 6.0 * a * (1.0 - a) / (turn.y - turn.x)
                + (uSides[i].z - uSides[i].y) * 6.0 * b * (1.0 - b) / (turn.w - turn.z);
    float square = 1.0 + slope * slope;
    float d = (p.y - y) / sqrt(square);
    float along = p.x + (p.y - y) * slope / square;
    dist[i] = d;
    foot[i] = along;
    if (uSpan[i].z < 0.5) continue;
    float inside = step(uSpan[i].x, along) * step(along, uSpan[i].y);
    float side = abs(d);
    rails = max(rails, inside * smoothstep(1.0 + soft, 1.0 - soft, abs(side - 7.5)));
    float tie = abs(fract(along / 8.5) - 0.5) * 8.5;
    beds = max(beds, inside * smoothstep(1.7 + soft, 1.7 - soft, tie) * smoothstep(13.0 + soft, 13.0 - soft, side));
  }

  vec3 light = vec3(0.0085, 0.0340, 0.0375) * beds * (0.35 + gravel * 0.5);
  light += vec3(0.030, 0.092, 0.097) * rails;

  for (int k = 0; k < uLights; k++) {
    int on = int(uLight[k].y + 0.5);
    float d = dist[on];
    float along = (uLight[k].x - foot[on]) * uLight[k].z;
    float tail = uLight[k].w;
    vec3 tint = uTint[k].rgb;
    float power = uTint[k].a;
    float trail = along > 0.0
      ? exp(-along / tail) * 0.70 + exp(-along / (tail * 0.22)) * 0.9
      : exp(along / 2.4);
    float bloom = 1.0 / (1.0 + d * d / 42.0);
    bloom *= bloom;
    vec3 hot = mix(tint, vec3(1.0, 0.90, 0.74), 0.55);
    light += hot * exp(-d * d / 4.4) * trail * power * 3.4;
    light += tint * bloom * trail * power * 0.36;

    float reach = length(p - uSpot[k]);
    light += tint * power * 26.0 / (reach * reach + 34.0) * exp(-reach / 70.0) * 0.85;
    light += vec3(1.0, 0.94, 0.84) * power * exp(-reach * reach / 11.0) * 2.4;
    float pool = exp(-reach / 34.0) + 0.55 * exp(-abs(d) / 17.0) * (along > 0.0 ? exp(-along / (tail * 0.9)) : exp(along / 22.0));
    light += tint * pool * power * gravel * 0.30;
    float glint = exp(-abs(along) / (along > 0.0 ? tail * 0.75 : 58.0)) * exp(-d * d / 420.0);
    light += mix(tint, vec3(1.0, 0.95, 0.88), 0.3) * rails * glint * power * 1.15;
    light += tint * beds * glint * power * 0.12;
  }

  for (int k = 0; k < uLamps; k++) {
    float reach = length(p - uLamp[k].xy);
    float fall = exp(-reach / uLamp[k].z);
    light += uLampTint[k] * uLamp[k].w * fall * (gravel * 0.34 + 0.05);
    light += uLampTint[k] * uLamp[k].w * rails * fall * 0.7;
  }

  vec2 bar = p - uBar.xy;
  vec3 red = vec3(1.0, 0.085, 0.04);
  light += red * uBar.z * smoothstep(1.9 + soft, 1.9 - soft, abs(bar.x)) * smoothstep(19.0 + soft, 19.0 - soft, abs(bar.y)) * (1.4 + uBar.w * 3.0);
  light += red * uBar.z * exp(-abs(bar.x) / 26.0) * exp(-bar.y * bar.y / 900.0) * gravel * (0.30 + uBar.w * 0.8);

  light *= smoothstep(0.0, 58.0, min(p.y, uSize.y - p.y));
  light *= smoothstep(0.0, uFade.x, p.x + 0.5) * smoothstep(0.0, uFade.y, uSize.x - p.x + 0.5);
  light = 1.0 - exp(-light * 1.25);
  vec3 shown = toScreen(uFloor + light);
  shown += (hash(gl_FragCoord.xy) - 0.5) / 255.0 * step(0.0004, dot(light, vec3(1.0)));
  pixel = vec4(shown, 1.0);
}`;

const curve = (t) => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

export const heightAt = ({ sides, turns }, x) => {
  const [a0, a1, b0, b1] = turns;
  const middle = sides[0] + (sides[1] - sides[0]) * curve((x - a0) / (a1 - a0));
  return middle + (sides[2] - middle) * curve((x - b0) / (b1 - b0));
};

/** A track that never shifts. */
export const straight = (y, from, to) => ({ sides: [y, y, y], turns: [-2, -1, -2, -1], span: [from, to], drawn: true });

export class Plan extends Surface {
  constructor(canvas) {
    super(canvas, FRAGMENT);
  }

  draw({ tracks, lights, lamps, bar, floor, fade }) {
    const { gl, at } = this;
    const shown = lights.filter((light) => light.power > 0.004).slice(0, LIGHTS);
    const lit = lamps.filter((lamp) => lamp.power > 0.004).slice(0, LAMPS);
    const flat = (list, pick, size, room) => {
      const out = new Float32Array(size * room);
      list.forEach((item, i) => out.set(pick(item), i * size));
      return out;
    };
    gl.uniform2f(at.uSize, this.width, this.height);
    gl.uniform1f(at.uSharp, this.scale);
    gl.uniform3fv(at.uSides, flat(tracks, (track) => track.sides, 3, TRACKS));
    gl.uniform4fv(at.uTurns, flat(tracks, (track) => track.turns, 4, TRACKS));
    gl.uniform3fv(at.uSpan, flat(tracks, (track) => [...track.span, track.drawn ? 1 : 0], 3, TRACKS));
    gl.uniform1i(at.uTracks, tracks.length);
    gl.uniform4fv(at.uLight, flat(shown, (light) => [light.x, light.track, light.dir, light.tail], 4, LIGHTS));
    gl.uniform4fv(at.uTint, flat(shown, (light) => [...light.tint, light.power], 4, LIGHTS));
    gl.uniform2fv(at.uSpot, flat(shown, (light) => [light.x, heightAt(tracks[light.track], light.x)], 2, LIGHTS));
    gl.uniform1i(at.uLights, shown.length);
    gl.uniform4fv(at.uLamp, flat(lit, (lamp) => [lamp.x, lamp.y, lamp.reach, lamp.power], 4, LAMPS));
    gl.uniform3fv(at.uLampTint, flat(lit, (lamp) => lamp.tint, 3, LAMPS));
    gl.uniform1i(at.uLamps, lit.length);
    gl.uniform4f(at.uBar, bar?.x ?? 0, bar?.y ?? 0, bar?.shut ?? 0, bar?.flash ?? 0);
    gl.uniform2f(at.uFade, ...fade);
    gl.uniform3f(at.uFloor, ...floor);
    this.fill();
  }
}

/** The same scene in plain canvas drawing, for browsers without WebGL. */
export class FlatPlan {
  constructor(canvas) {
    this.canvas = canvas;
    this.pen = canvas.getContext('2d');
  }

  measure() {
    const box = this.canvas.getBoundingClientRect();
    this.width = box.width;
    this.height = box.height;
    this.scale = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = this.width * this.scale;
    this.canvas.height = this.height * this.scale;
  }

  draw({ tracks, lights, lamps, bar }) {
    const { pen, scale } = this;
    const css = ([r, g, b], a = 1) => `rgb(${[r, g, b].map((v) => Math.round(255 * v ** 0.45)).join(' ')} / ${a})`;
    pen.setTransform(scale, 0, 0, scale, 0, 0);
    pen.clearRect(0, 0, this.width, this.height);
    pen.lineCap = 'round';
    for (const track of tracks.filter(({ drawn }) => drawn)) {
      for (const side of [-7.5, 7.5]) {
        pen.beginPath();
        for (let x = Math.max(0, track.span[0]); x <= Math.min(this.width, track.span[1]); x += 6) pen.lineTo(x, heightAt(track, x) + side);
        pen.strokeStyle = '#2c5a60';
        pen.lineWidth = 2;
        pen.stroke();
      }
    }
    const glow = (x, y, radius, tint, power) => {
      const fill = pen.createRadialGradient(x, y, 0, x, y, radius);
      fill.addColorStop(0, css(tint, Math.min(1, power)));
      fill.addColorStop(1, css(tint, 0));
      pen.fillStyle = fill;
      pen.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    };
    for (const lamp of lamps) glow(lamp.x, lamp.y, lamp.reach * 1.6, lamp.tint, lamp.power * 0.45);
    for (const light of lights) {
      if (light.power < 0.01) continue;
      const track = tracks[light.track];
      for (let back = light.tail; back >= 0; back -= 6) {
        const x = light.x - back * light.dir;
        glow(x, heightAt(track, x), 9, light.tint, light.power * (1 - back / light.tail) * 0.5);
      }
      glow(light.x, heightAt(track, light.x), 16, [1, 0.9, 0.75], light.power);
    }
    if (bar?.shut > 0.01) {
      pen.strokeStyle = css([1, 0.13, 0.08], bar.shut);
      pen.lineWidth = 5;
      pen.beginPath();
      pen.moveTo(bar.x, bar.y - 19);
      pen.lineTo(bar.x, bar.y + 19);
      pen.stroke();
    }
  }
}
