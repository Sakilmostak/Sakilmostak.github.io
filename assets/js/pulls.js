// Every merged pull request as one mark, in order.

import { el } from './draw.js';

const AREAS = {
  payouts: 'Payouts',
  connectors: 'Connectors',
  methods: 'Payment methods',
  core: 'Core',
  security: 'Security',
  tooling: 'Tests and tools',
};
const START = 15608;

export async function startPulls(root) {
  const { repos, areas, pulls } = await fetch(new URL('../data/pulls.json', import.meta.url)).then((reply) => reply.json());
  const plot = root.querySelector('[data-plot]');
  const filter = root.querySelector('[data-filter]');
  const readout = root.querySelector('[data-readout]');
  const biggest = Math.log(Math.max(...pulls.map((pull) => pull[6])) + 1);

  const years = [...new Set(pulls.map((pull) => pull[4]))].sort();
  const widest = Math.max(...years.map((year) => pulls.filter((pull) => pull[4] === year).length));
  plot.style.setProperty('--widest', widest);

  const marks = [];
  for (const year of years) {
    const mine = pulls.filter((pull) => pull[4] === year);
    const row = el('div', 'chart-year');
    const name = el('p', 'chart-year-name', String(year));
    name.append(el('span', '', `${mine.length} merged`));
    const strip = el('div', 'marks');
    for (const [number, repo, title, area, , repeat, lines] of mine) {
      const mark = el('a', `mark${repeat ? ' is-repeat' : ''}`);
      mark.href = `https://github.com/juspay/${repos[repo]}/pull/${number}`;
      mark.tabIndex = -1;
      mark.setAttribute('aria-label', `${title}, #${number}, ${lines} lines, ${year}`);
      mark.style.setProperty('--tall', `${(9 + 91 * (Math.log(lines + 1) / biggest) ** 1.7).toFixed(1)}%`);
      marks.push({ mark, number, title, lines, year, area: areas[area], repo: repos[repo], repeat });
      strip.append(mark);
    }
    row.append(name, strip);
    plot.append(row);
  }

  let current = null;
  const read = (entry, focus = false) => {
    if (!entry || entry === current) return;
    current?.mark.classList.remove('is-read');
    if (current) current.mark.tabIndex = -1;
    current = entry;
    entry.mark.classList.add('is-read');
    entry.mark.tabIndex = 0;
    const link = el('a', '', entry.title);
    link.href = entry.mark.href;
    const where = entry.repo === 'hyperswitch' ? '' : ` in ${entry.repo}`;
    readout.replaceChildren(
      el('span', 'readout-number', `#${entry.number}${where}`),
      link,
      el('span', 'readout-size', `${entry.lines.toLocaleString('en')} lines, ${entry.year}`),
    );
    if (focus) entry.mark.focus({ preventScroll: true });
  };

  const byMark = new Map(marks.map((entry) => [entry.mark, entry]));

  // Marks are thin, so read whichever is nearest along the row being pointed at.
  const nearest = (event) => {
    const strip = event.target.closest('.marks');
    if (!strip) return null;
    const box = strip.getBoundingClientRect();
    const index = Math.floor(((event.clientX - box.left) / box.width) * widest);
    return byMark.get(strip.children[Math.max(0, Math.min(strip.children.length - 1, index))]);
  };
  plot.addEventListener('pointermove', (event) => read(nearest(event)));
  plot.addEventListener('pointerdown', (event) => read(nearest(event)));
  plot.addEventListener('focusin', (event) => read(byMark.get(event.target)));

  // On a touch screen the first tap reads a mark; the title below opens it.
  let touch = false;
  plot.addEventListener('pointerdown', (event) => { touch = event.pointerType === 'touch'; }, true);
  plot.addEventListener('click', (event) => { if (touch) event.preventDefault(); });

  plot.addEventListener('keydown', (event) => {
    const at = marks.indexOf(current);
    const move = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 25, ArrowUp: -25 }[event.key];
    const target = event.key === 'Home' ? 0 : event.key === 'End' ? marks.length - 1 : move && at + move;
    if (target === undefined) return;
    event.preventDefault();
    read(marks[Math.max(0, Math.min(marks.length - 1, target))], true);
  });

  const light = (area) => {
    for (const entry of marks) entry.mark.classList.toggle('is-lit', area === 'all' || entry.area === area);
    for (const chip of filter.children) chip.setAttribute('aria-pressed', String(chip.dataset.area === area));
  };
  for (const [area, label] of [...Object.entries(AREAS), ['all', 'All of them']]) {
    const chip = el('button', 'chip', label);
    chip.type = 'button';
    chip.dataset.area = area;
    chip.append(el('span', '', String(area === 'all' ? marks.length : marks.filter((entry) => entry.area === area).length)));
    chip.addEventListener('click', () => light(area));
    filter.append(chip);
  }

  light('payouts');
  read(marks.find((entry) => entry.number === START) ?? marks.at(-1));
}
