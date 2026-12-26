// The audit trail and the assistant. Both read the events of the live model at
// the top of the page, so what a visitor did up there shows up down here.

import { PROVIDERS } from './sim.js';
import { el, wait } from './draw.js';

const rows = () => (window.innerWidth <= 768 ? 5 : 8);
const detoured = ({ route }) => route.length > 1;
const letter = (lane) => PROVIDERS[lane].slice(-1);
const names = (lanes) => {
  const list = [...new Set(lanes)].map((lane) => PROVIDERS[lane]);
  return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0];
};
const seconds = (ms) => (ms / 1000).toFixed(1);
const clock = (at) => {
  const time = new Date(at);
  const pad = (value, size = 2) => String(value).padStart(size, '0');
  return `${pad(time.getHours())}:${pad(time.getMinutes())}:${pad(time.getSeconds())}.${pad(time.getMilliseconds(), 3)}`;
};

const STEP = {
  created: () => ['Payout requested', 'API call'],
  sent: ({ lane }) => [`Sent to ${PROVIDERS[lane]}`, 'Provider call'],
  refused: ({ lane }) => [`${PROVIDERS[lane]} is offline`, 'Provider call'],
  rerouted: ({ lane }) => [`Retried on ${PROVIDERS[lane]}`, 'Provider call'],
  delivered: ({ lane }) => [`Paid by ${PROVIDERS[lane]}`, 'Webhook'],
};

export function startDesk(root, sim) {
  const list = root.querySelector('[data-rows]');
  const pane = root.querySelector('[data-trace]');
  const finished = [];
  const detours = [];
  const direct = [];
  let shown = [];
  let picked = null;
  let chosen = false; // a visitor has picked a payout or asked about one
  let reading = false;
  let visible = false;

  const summarise = (id) => {
    const steps = sim.traces.get(id) ?? [];
    const route = steps
      .filter(({ type }) => type === 'refused' || type === 'delivered')
      .map(({ lane, type }) => ({ lane, refused: type === 'refused' }));
    const took = steps.at(-1).at - steps[0].at;
    return { id, name: `payout_${String(id).padStart(4, '0')}`, steps: [...steps], route, took };
  };

  sim.on((event) => {
    if (event.type !== 'delivered') return;
    const payout = summarise(event.id);
    if (detoured(payout)) {
      detours.push(payout);
      if (detours.length > 3) detours.shift();
    } else {
      direct.push(payout.took);
      if (direct.length > 30) direct.shift();
    }
    finished.push(payout);
    if (finished.length > 24) finished.shift();
  });

  const describe = ({ route }) => {
    const tried = route.filter(({ refused }) => refused).map(({ lane }) => PROVIDERS[lane]);
    return `${tried.length ? `refused by ${tried.join(', ')}, then ` : ''}paid by ${PROVIDERS[route.at(-1).lane]}`;
  };

  const renderList = () => {
    const focused = document.activeElement?.closest?.('.desk-row')?.dataset.id;
    list.replaceChildren(...shown.map((payout) => {
      const item = el('li');
      const row = el('button', 'desk-row');
      row.type = 'button';
      row.dataset.id = payout.id;
      row.setAttribute('aria-pressed', String(picked?.id === payout.id));
      const route = el('span', 'desk-route');
      route.setAttribute('aria-hidden', 'true');
      for (const { lane, refused } of payout.route) route.append(el('span', `desk-stop${refused ? ' is-refused' : ''}`, letter(lane)));
      row.append(el('span', '', payout.name), route, el('span', '', `${seconds(payout.took)} s`), el('span', 'sr', describe(payout)));
      row.addEventListener('click', () => {
        chosen = true;
        pane.setAttribute('aria-live', 'polite');
        pick(payout);
      });
      item.append(row);
      return item;
    }));
    if (focused) list.querySelector(`[data-id="${focused}"]`)?.focus();
  };

  const pick = (payout) => {
    picked = payout;
    for (const row of list.querySelectorAll('.desk-row')) {
      row.setAttribute('aria-pressed', String(Number(row.dataset.id) === payout.id));
    }
    const trace = el('ol', 'trace');
    for (const event of payout.steps) {
      const [what, from] = STEP[event.type](event);
      const item = el('li');
      item.append(el('time', '', clock(event.at)), el('span', `is-${event.type}`, what), el('span', 'from', from));
      trace.append(item);
    }
    const ask = el('div', 'ask');
    const button = el('button', 'key key--quiet', `Ask why it took ${seconds(payout.took)} seconds`);
    button.type = 'button';
    button.addEventListener('click', () => answer(payout, ask, button));
    ask.append(button);
    pane.replaceChildren(trace, ask);
  };

  const answer = async (payout, ask, button) => {
    button.disabled = true;
    chosen = true;
    pane.setAttribute('aria-live', 'polite');
    const refused = payout.route.filter((stop) => stop.refused).map((stop) => stop.lane);
    const by = PROVIDERS[payout.route.at(-1).lane];
    const steps = el('ol', 'ask-steps');
    ask.append(steps);
    const lookups = [
      `Reading its ${payout.steps.length} events in ClickHouse`,
      refused.length ? `Checking ${names(refused)} in Prometheus` : `Checking ${by} in Prometheus`,
      ...(refused.length ? ['Finding the retry rules in the code'] : []),
    ];
    for (const lookup of lookups) {
      const item = el('li', '', lookup);
      steps.append(item);
      await wait(620);
      item.className = 'is-done';
    }
    const usual = direct.length ? direct.reduce((sum, ms) => sum + ms, 0) / direct.length : payout.took;
    const extra = Math.max(0.1, (payout.took - usual) / 1000).toFixed(1);
    const reply = refused.length
      ? `${names(refused)} ${new Set(refused).size > 1 ? 'were' : 'was'} offline, so the payout was sent on to ${by}, which paid it. The detour added about ${extra} seconds.`
      : `Nothing went wrong. ${by} accepted it on the first try, and that’s how long a payout usually takes here.`;
    ask.append(
      el('p', 'ask-answer', reply),
      el('p', 'ask-small', 'This demo follows a script. The real agent uses an LLM to decide what to look up.'),
    );
    button.remove();
  };

  // The newest first. A payout that took a detour has the better story, so the
  // list always keeps one, along with whichever is being read.
  const trim = (payouts) => {
    const list = payouts.sort((a, b) => b.id - a.id);
    while (list.length > rows()) {
      const lone = list.filter(detoured).length === 1;
      const spare = list.findLastIndex((payout) => payout.id !== picked?.id && !(lone && detoured(payout)));
      list.splice(spare, 1);
    }
    return list;
  };

  const fill = () => {
    const others = finished.filter((payout) => !detoured(payout));
    shown = trim([...detours, ...others.slice(detours.length - rows())]);
    pick(shown.find(detoured) ?? shown[0]);
    renderList();
  };

  const refresh = () => {
    if (!visible || reading || !shown.length) return;
    const fresh = finished.filter(({ id }) => id > shown[0].id);
    if (!fresh.length) return;
    shown = trim([...shown, fresh.findLast(detoured) ?? fresh.at(-1)]);
    renderList();
  };

  for (const type of ['pointerenter', 'focusin']) list.addEventListener(type, () => { reading = true; });
  for (const type of ['pointerleave', 'focusout']) list.addEventListener(type, () => { reading = false; });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (!chosen && finished.length) fill();
  }).observe(root);
  setInterval(refresh, 2600);
}
