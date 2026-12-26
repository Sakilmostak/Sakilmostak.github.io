// The stack drawn as a transit map. The words live in the page itself, as four
// lists; this adds the map beside them and links the two.

import { svg } from './draw.js';

const LINES = {
  payments: 'M 62 96 H 496 L 644 244',
  agents: 'M 62 500 H 506 L 630 376 V 249.8 L 564.1 183.9',
  data: 'M 644 250 V 500',
  web: 'M 400 196 H 150 Q 66 196 66 270 Q 66 344 150 344 H 530',
};

// name, x, y, lines it is on, where the label goes, second line of the label
const STOPS = [
  ['Rust', 62, 96, ['payments'], 'below'],
  ['REST APIs', 196, 96, ['payments'], 'above'],
  ['gRPC and', 336, 96, ['payments'], 'above', 'Protobuf'],
  ['PostgreSQL', 480, 96, ['payments'], 'above'],
  ['Redis', 569, 179, ['payments', 'agents'], 'right'],
  ['ClickHouse', 637, 250, ['payments', 'agents', 'data'], 'right'],
  ['Loki', 637, 308, ['agents', 'data'], 'right'],
  ['Prometheus', 637, 364, ['agents', 'data'], 'right'],
  ['Grafana', 644, 500, ['data'], 'right'],
  ['Python', 62, 500, ['agents'], 'below'],
  ['Tool calling', 204, 500, ['agents'], 'below'],
  ['MCP', 344, 500, ['agents'], 'below'],
  ['pgvector', 470, 500, ['agents'], 'below'],
  ['Cypress', 240, 196, ['web'], 'below'],
  ['Terraform', 400, 196, ['web'], 'below'],
  ['JavaScript', 150, 344, ['web'], 'below'],
  ['TypeScript', 266, 344, ['web'], 'below'],
  ['Svelte', 368, 344, ['web'], 'below'],
  ['React', 450, 344, ['web'], 'below'],
  ['Node.js', 530, 344, ['web'], 'below'],
];
// Interchanges span the lines that meet there.
const WIDE = { Redis: [38, -45], ClickHouse: [42, 0], Loki: [38, 0], Prometheus: [38, 0] };

export function startStackMap(root) {
  const chart = root.querySelector('[data-map-chart]');
  const lists = [...root.querySelectorAll('[data-line]')];
  const colour = (line) => `var(--line-${line})`;

  const picture = svg('svg', { viewBox: '0 0 760 548', 'aria-hidden': 'true' }, chart);
  const tracks = Object.entries(LINES).map(([line, d]) => {
    const track = svg('path', { d, class: 'm-line', 'data-on': line }, picture);
    track.style.stroke = colour(line);
    return track;
  });

  // C++ is for contests, not work, so it's a short walk from Rust.
  svg('path', { d: 'M 62 82 V 38', class: 'm-walk', 'data-on': 'payments' }, picture);
  svg('circle', { cx: 62, cy: 24, r: 7.5, class: 'm-stop', 'data-on': 'payments' }, picture);
  const walk = svg('text', { x: 80, y: 30, class: 'm-name', 'data-on': 'payments' }, picture);
  walk.textContent = 'C++, for contests';

  for (const [name, x, y, on, side, more] of STOPS) {
    const group = svg('g', { 'data-on': on.join(' ') }, picture);
    if (WIDE[name]) {
      const [width, turn] = WIDE[name];
      svg('rect', { x: x - width / 2, y: y - 11, width, height: 22, rx: 11, class: 'm-stop', transform: `rotate(${turn} ${x} ${y})` }, group);
    } else {
      svg('circle', { cx: x, cy: y, r: 7.5, class: 'm-stop' }, group);
    }
    const place = {
      above: { x, y: y - (more ? 40 : 22), 'text-anchor': 'middle' },
      below: { x, y: y + 33, 'text-anchor': 'middle' },
      right: { x: x + (WIDE[name] ? 32 : 20), y: y + 6, 'text-anchor': 'start' },
    }[side];
    const label = svg('text', { ...place, class: 'm-name' }, group);
    label.textContent = name;
    if (more) {
      const second = svg('text', { ...place, y: place.y + 19, class: 'm-name' }, group);
      second.textContent = more;
    }
  }

  for (const [line, d] of Object.entries(LINES)) {
    const hit = svg('path', { d, class: 'm-hit' }, picture);
    hit.addEventListener('click', () => open(line));
  }

  // Turn each list's heading into the control that opens it.
  for (const list of lists) {
    const heading = list.querySelector('.line-name');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'line-pick';
    button.textContent = heading.textContent;
    button.addEventListener('click', () => open(list.dataset.line));
    heading.replaceChildren(button);
  }

  const wide = window.matchMedia('(min-width: 62.01rem)');
  let current = 'payments';

  const open = (line) => {
    current = line;
    show();
  };

  const show = () => {
    root.classList.toggle('has-pick', wide.matches);
    for (const list of lists) {
      const on = list.dataset.line === current;
      list.querySelector('dl').hidden = wide.matches && !on;
      const button = list.querySelector('.line-pick');
      button.disabled = !wide.matches;
      if (wide.matches) button.setAttribute('aria-expanded', String(on));
      else button.removeAttribute('aria-expanded');
    }
    for (const node of picture.querySelectorAll('[data-on]')) {
      node.classList.toggle('is-picked', node.dataset.on.split(' ').includes(current));
    }
    // The chosen line is drawn over the others.
    const top = tracks.find((track) => track.dataset.on === current);
    tracks.at(-1) !== top && picture.insertBefore(top, picture.querySelector('.m-walk'));
  };

  wide.addEventListener('change', show);
  show();
}
