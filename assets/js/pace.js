/**
 * Draws fewer pixels if the device can't keep up. If two steps down make no
 * difference, something else sets the pace, such as a phone saving battery,
 * so the picture goes back to full sharpness.
 *
 * Call the result every frame with how long the last frame took, in seconds.
 */
export function keepPace(sharpness, sharpen) {
  let frames = [];
  let start = null;
  let settled = false;
  return (gap) => {
    if (settled || gap > 0.5) return;
    frames.push(gap);
    if (frames.length < 45) return;
    const middle = frames.sort((a, b) => a - b)[22];
    frames = [];
    if (middle <= 1 / 42) return;

    const now = sharpness();
    start ??= { middle, sharpness: now, steps: 0 };
    if (start.steps === 2 && middle > start.middle * 0.85) {
      sharpen(start.sharpness);
      settled = true;
    } else if (now > 0.55) {
      sharpen(Math.max(0.55, now * 0.78));
      start.steps++;
    } else {
      settled = true;
    }
  };
}
