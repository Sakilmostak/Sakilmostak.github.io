import { PayoutSim } from './sim.js';
import { Hero } from './hero.js';
import { still } from './draw.js';
import { startGooglePay } from './googlepay.js';
import { startLock } from './lock.js';
import { startGuard } from './guard.js';
import { startVault } from './vault.js';
import { startDesk } from './desk.js';
import { startPulls } from './pulls.js';
import { startStackMap } from './stackmap.js';
import { startTown } from './town.js';

const $ = (selector, root = document) => root.querySelector(selector);

// One part failing should never take the rest of the page with it.
const attempt = (name, start) => {
  try {
    return start();
  } catch (error) {
    console.error(`${name} didn’t start`, error);
    return undefined;
  }
};

// ---------- The live model ----------

const RUN_UP = 20; // seconds already played before the page opens
// Providers that went down in that time: which one, and from when to when.
const OUTAGES = [[2, 1, 11], [0, 7, 15]];

let epoch = Date.now() - RUN_UP * 1000;
const sim = new PayoutSim({ now: () => epoch + sim.time * 1000 });

attempt('Audit trail', () => startDesk($('[data-demo="desk"]'), sim));

for (let i = 0; i < RUN_UP * 60; i++) {
  for (const [lane, from, to] of OUTAGES) {
    if (i === from * 60) sim.setOnline(lane, false, 'model');
    if (i === to * 60) sim.setOnline(lane, true, 'model');
  }
  sim.step(1 / 60);
}

const hero = attempt('Hero', () => new Hero($('.hero'), sim));
if (hero?.schedule) hero.schedule.next += sim.time;
const town = attempt('Town', () => startTown($('.end')));

let last = performance.now();
const frame = (now) => {
  const gap = (now - last) / 1000;
  const dt = Math.min(0.05, gap); // after a pause, carry on rather than jump
  last = now;
  if (!still.matches) {
    sim.step(dt);
    hero?.frame(gap);
    town?.(gap);
  }
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  last = performance.now();
  epoch = Date.now() - sim.time * 1000;
});

// ---------- The rest of the page ----------

attempt('Google Pay', () => startGooglePay($('[data-demo="gpay"]')));
attempt('Lock', () => startLock($('[data-demo="lock"]')));
attempt('Guard', () => startGuard($('[data-demo="guard"]')));
attempt('Vault', () => startVault($('[data-demo="vault"]')));
attempt('Stack map', () => startStackMap($('[data-map]')));

startPulls($('[data-chart]')).catch((error) => {
  console.error('Pull requests didn’t load', error);
  $('[data-chart]').hidden = true;
  $('.chart-fallback').style.display = 'block';
});

// ---------- Top bar ----------

const bar = $('[data-bar]');
const menu = $('[data-menu]');
const sections = [...document.querySelectorAll('[data-tone]')];
const links = [...document.querySelectorAll('.bar-nav a')];

const setMenu = (open) => {
  bar.classList.toggle('is-open', open);
  menu.setAttribute('aria-expanded', String(open));
  menu.textContent = open ? 'Close' : 'Menu';
};
menu.addEventListener('click', () => setMenu(!bar.classList.contains('is-open')));
links.forEach((link) => link.addEventListener('click', () => setMenu(false)));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && bar.classList.contains('is-open')) {
    setMenu(false);
    menu.focus();
  }
});

const onScroll = () => {
  const under = sections.findLast((section) => section.getBoundingClientRect().top <= 40) ?? sections[0];
  bar.classList.toggle('is-panel', under.dataset.tone === 'panel');
  bar.classList.toggle('is-scrolled', window.scrollY > 24);
  const middle = window.innerHeight * 0.4;
  const here = sections.findLast((section) => section.getBoundingClientRect().top <= middle);
  for (const link of links) {
    if (here && link.hash === `#${here.id}`) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }
};
window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', onScroll);
onScroll();

// ---------- Copy email ----------

const copy = $('[data-copy]');
copy.addEventListener('click', async () => {
  const label = copy.textContent;
  try {
    await navigator.clipboard.writeText(copy.dataset.copy);
    copy.textContent = 'Copied';
  } catch {
    copy.textContent = 'Couldn’t copy. Select it instead';
  }
  setTimeout(() => { copy.textContent = label; }, 2200);
});
