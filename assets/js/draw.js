// Small helpers shared by the drawings and demos.

const NS = 'http://www.w3.org/2000/svg';

export const still = window.matchMedia('(prefers-reduced-motion: reduce)');

export function svg(tag, attributes = {}, parent) {
  const node = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  parent?.append(node);
  return node;
}

export function text(parent, x, y, content, { anchor = 'start', strong = false } = {}) {
  const node = svg('text', { x, y, 'text-anchor': anchor, class: `t-label${strong ? ' t-label--strong' : ''}` }, parent);
  node.textContent = content;
  return node;
}

export function el(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

/** Runs once, the first time the element is properly in view. */
export function onFirstView(target, run, threshold = 0.45) {
  const watcher = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    watcher.disconnect();
    run();
  }, { threshold });
  watcher.observe(target);
}

/** Where the page's text column starts and ends, measured from an element's left edge. */
export function column(target) {
  const wrap = target.closest('.wrap');
  const box = wrap.getBoundingClientRect();
  const padding = parseFloat(getComputedStyle(wrap).paddingLeft);
  const from = target.getBoundingClientRect().left;
  return { left: box.left + padding - from, right: box.right - padding - from };
}

export const wait = (ms) => new Promise((done) => setTimeout(done, still.matches ? 0 : ms));
