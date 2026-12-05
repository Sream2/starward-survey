// STARWARD SURVEY — wiring.
// The frame loop, the ship's console panels and every button live here.
// Rules live in state.js and drawing in render.js; this file translates
// between them and keeps the log, the banner and the modals honest. The
// top bar carries the live survey streak, planet rows preview the streak
// bonus and flag singing crystal worlds, and M toggles the ship's audio.
import { GRADES, MODES, PRICES, UPGRADES } from './config.js';
import { PLANET_TYPES } from './world.js';
import {
  PHASE, arrive, buyFuel, buyUpgrade, chooseEvent, createGame, hullCapacity,
  investigateSite, repairHull, routePreview, scanSystem, streakBonus, surveyPlanet,
  systemKnown, tankCapacity, travelTo, voyageSummary,
} from './state.js';
import { createRenderer } from './render.js';
import { attachInput } from './input.js';
import { stageShot } from './shots.js';
import {
  soundArrival, soundClick, soundDiscovery, soundDock, soundScan, soundSurvey,
  startHum, stopHum, toggleMute,
} from './audio.js';

const query = new URLSearchParams(location.search);
const shotName = query.get('shot');
const shotSeed = Number(query.get('seed') ?? 7);

const canvas = document.getElementById('game');
const renderer = createRenderer(canvas);
renderer.resize();
addEventListener('resize', () => renderer.resize());

const randomSeed = () => (Math.random() * 1e9) | 0;

let state = createGame(shotName ? shotSeed : randomSeed(), 'surveyor');
let screen = 'title';
let seed = state.seed;
const view = { time: 0, particles: [], scanPulse: null };
let lastLogSeen = 0;
let bannerTimer = 0;
let pendingShotBanner = null;

if (shotName) {
  const staged = stageShot(shotName, shotSeed);
  state = staged.state;
  screen = staged.screen;
  seed = shotSeed;
  lastLogSeen = state.log.length;
  // Staged scenes freeze the clock at a composed moment: orbit angles,
  // scan rings and the discovery banner hold still for the camera.
  view.time = staged.time ?? 14;
  if (staged.scanPulse) view.scanPulse = { t: staged.scanPulse };
  if (staged.banner) {
    // els is built below; defer the banner text to just after wiring.
    pendingShotBanner = staged.banner;
  }
}

const byId = (id) => document.getElementById(id);
const els = {
  topbar: byId('topbar'),
  panel: byId('panel'),
  log: byId('log'),
  banner: byId('banner'),
  event: byId('eventmodal'),
  title: byId('title'),
  end: byId('end'),
};

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function esc(text) {
  return String(text).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

// --- Top bar -----------------------------------------------------------------
function resourceBar(label, value, max) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const mood = pct < 25 ? ' danger' : pct < 50 ? ' warn' : '';
  return `<div class="res"><span class="res-label">${label}</span><div class="bar${mood}"><i style="width:${pct.toFixed(0)}%"></i></div><b>${Math.round(value)}</b></div>`;
}

function resourceCount(label, glyph, value) {
  return `<div class="res"><span class="res-label">${label}</span><b class="num">${glyph} ${value}</b></div>`;
}

function renderTopbar() {
  const nextBonus = streakBonus(state.streak + 1);
  const streakBadge = state.streak >= 1
    ? `<div class="res streak"><span class="res-label">STREAK</span><b class="num">×${state.streak}${nextBonus > 0 ? ` · next +${nextBonus}` : ''}</b></div>`
    : '';
  els.topbar.innerHTML = `
    <div class="brand">STARWARD <span>SURVEY</span></div>
    ${resourceBar('FUEL', state.fuel, tankCapacity(state))}
    ${resourceBar('HULL', state.hull, hullCapacity(state))}
    ${resourceCount('CREDITS', '⬡', state.credits)}
    ${resourceCount('DATA', '✦', state.data)}
    ${resourceCount('ARTIFACTS', '◆', state.artifacts.length)}
    ${streakBadge}
    <div class="res clock"><span class="res-label">SOL</span><b class="num">${state.sol} · ${Math.max(0, state.solsLeft)} left</b></div>
    <div class="res mode">${esc(state.mode.label)} · chart ${state.seed}</div>`;
}

// --- Console panel -----------------------------------------------------------
function planetRow(planet, index) {
  const kind = PLANET_TYPES[planet.type];
  const bonus = planet.surveyed ? 0 : streakBonus(state.streak + 1);
  const flags = [
    planet.hasRuins && !planet.surveyed ? 'ruins?' : '',
    planet.hasLife && !planet.surveyed ? 'biosignatures' : '',
    planet.sings && !planet.surveyed ? 'crystal chorus ♪' : '',
    planet.surveyed ? 'surveyed ✓' : '',
  ].filter(Boolean).join(' · ');
  const surveyButton = planet.surveyed
    ? ''
    : `<button data-action="survey" data-index="${index}" ${state.phase !== PHASE.PLAY ? 'disabled' : ''}>Survey</button>`;
  return `<div class="planet">
    <span class="pdot" style="background:hsl(${kind.hue} 65% 55%)"></span>
    <div class="pinfo"><b>${esc(planet.name)}</b><small>${kind.label} · +${planet.data + bonus} data${bonus > 0 ? ` (streak +${bonus})` : ''}${flags ? ` · ${flags}` : ''}</small></div>
    ${surveyButton}
  </div>`;
}

function depotBlock(here) {
  if (!here.station) return '';
  const fuelRoom = tankCapacity(state) - state.fuel;
  const hullMissing = hullCapacity(state) - state.hull;
  const fittings = Object.entries(UPGRADES).map(([key, fitting]) => {
    if (state.upgrades[key]) {
      return `<div class="uprow"><div><b>${fitting.name}</b><small>${fitting.blurb}</small></div><span class="owned">installed</span></div>`;
    }
    return `<div class="uprow"><div><b>${fitting.name}</b><small>${fitting.blurb}</small></div><button data-action="upgrade" data-key="${key}" ${state.credits < fitting.price ? 'disabled' : ''}>⬡ ${fitting.price}</button></div>`;
  }).join('');
  return `<div class="dock"><h4>Depot — ${esc(here.name)}</h4>
    <div class="dockrow">
      <button data-action="fuel" ${fuelRoom <= 0 || state.credits <= 0 ? 'disabled' : ''}>Fuel +${Math.min(fuelRoom, state.credits)} (⬡${PRICES.fuelPerUnit}/u)</button>
      <button data-action="repair" ${hullMissing <= 0 || state.credits <= 0 ? 'disabled' : ''}>Repair hull</button>
    </div>${fittings}</div>`;
}

function courseBlock() {
  if (state.selected == null || state.selected === state.at) return '';
  const selected = state.chart.systems[state.selected];
  const preview = routePreview(state, selected.id);
  const details = systemKnown(state, selected)
    ? `<small>${selected.starLabel} star · ${plural(selected.planets.length, 'planet')}${selected.station ? ' · depot' : ''}${selected.beacon ? ' · CORE BEACON' : ''}</small>`
    : '<small>Uncharted — scan on arrival, or fit a Deep Scanner.</small>';
  const verdict = preview
    ? `<div class="coursegrid"><span>Fuel <b>${preview.fuel}</b></span><span>Time <b>${plural(preview.sols, 'sol')}</b></span><span>${preview.affordable ? '<b class="ok">in range</b>' : '<b class="bad">out of fuel range</b>'}</span></div>
    <button class="primary" data-action="travel" ${preview.affordable && state.phase === PHASE.PLAY ? '' : 'disabled'}>Engage drive ⏎</button>`
    : '';
  return `<div class="course"><h4>Course: ${esc(selected.name)}</h4>${details}${verdict}</div>`;
}

function renderPanel() {
  const here = state.chart.systems[state.at];
  const routes = state.chart.neighbours[state.at]
    .map((edge) => ({ sys: state.chart.systems[edge.to], preview: routePreview(state, edge.to) }))
    .sort((a, b) => a.preview.fuel - b.preview.fuel);
  const siteButtons = [
    here.derelict && !here.derelict.looted
      ? `<button data-action="site" data-kind="derelict">Board ${esc(here.derelict.name)}</button>`
      : '',
    here.anomaly ? '<button data-action="site" data-kind="anomaly">Investigate anomaly</button>' : '',
  ].join('');
  const routeButtons = routes.map(({ sys, preview }) => `<button class="route ${state.selected === sys.id ? 'sel' : ''}" data-action="select" data-id="${sys.id}">
        <span>${esc(sys.name)}${sys.beacon ? ' ◆' : ''}${sys.station && systemKnown(state, sys) ? ' ⚓' : ''}</span>
        <small>${preview.fuel} fuel · ${plural(preview.sols, 'sol')}${preview.affordable ? '' : ' · out of range'}</small>
      </button>`).join('');
  els.panel.innerHTML = `
    <div class="syscard">
      <h3>${esc(here.name)} ${here.beacon ? '<span class="beacon">CORE BEACON</span>' : ''}</h3>
      <small>${here.starLabel} star · ${esc(here.sector ?? '')} sector · ${plural(here.planets.length, 'planet')}${here.station ? ' · depot station' : ''} · ${here.cataloged ? 'cataloged' : 'uncataloged'}${state.streak >= 2 ? ` · survey streak ×${state.streak}` : ''}</small>
      <div class="planets">${here.planets.map((planet, i) => planetRow(planet, i)).join('')}</div>
      <div class="actions">
        ${here.scanned ? '' : '<button class="primary" data-action="scan">Scan system (S)</button>'}
        ${siteButtons}
      </div>
      ${depotBlock(here)}
    </div>
    ${courseBlock()}
    <div class="routes"><h4>Routes from ${esc(here.name)}</h4>${routeButtons}</div>`;
}

// --- Ship's log and banner ---------------------------------------------------
const LOG_ICONS = {
  start: '✦', catalog: '✧', scan: '◎', survey: '✦',
  artifact: '◆', event: '◈', dock: '⚓', end: '✦',
};

function renderLog() {
  const lines = state.log.slice(-9).map((entry) => `
    <div class="logline ${entry.kind}"><span class="sol">Sol ${entry.sol}</span><span class="licon">${LOG_ICONS[entry.kind] ?? '·'}</span><p>${esc(entry.text)}</p></div>`).join('');
  els.log.innerHTML = `<h4>Ship's Log</h4>${lines}`;
  els.log.scrollTop = els.log.scrollHeight;
}

function showBanner(text) {
  els.banner.textContent = text;
  els.banner.classList.add('show');
  bannerTimer = 2.6;
}

// Fresh catalog and artifact lines earn a banner, a chime and a burst of
// sparks at the ship — discoveries should feel like discoveries.
function watchLog() {
  if (state.log.length <= lastLogSeen) return;
  const fresh = state.log.slice(lastLogSeen);
  lastLogSeen = state.log.length;
  const notable = [...fresh].reverse().find((e) => e.kind === 'artifact' || e.kind === 'catalog');
  if (!notable || screen !== 'play') return;
  showBanner(notable.text);
  soundDiscovery();
  const pos = renderer.shipScreenPos(state);
  for (let i = 0; i < 16; i += 1) {
    view.particles.push({
      x: pos.x,
      y: pos.y,
      vx: (Math.random() - 0.5) * 90,
      vy: (Math.random() - 0.5) * 90,
      life: 0.7 + Math.random() * 0.4,
      hue: 45,
    });
  }
}

// --- Modals ------------------------------------------------------------------
function renderEvent() {
  const pending = state.pendingEvent;
  if (!pending) {
    els.event.classList.remove('show');
    els.event.innerHTML = '';
    return;
  }
  const choices = pending.choices
    .map((c, i) => `<button data-action="choice" data-index="${i}">${esc(c.label)}</button>`)
    .join('');
  els.event.innerHTML = `<div class="eventcard">
    <div class="evkicker">${pending.context === 'route' ? 'EN ROUTE' : 'DISCOVERY'}${pending.planet ? ` · ${esc(pending.planet)}` : ''}</div>
    <h2>${esc(pending.title)}</h2>
    <p>${esc(pending.text)}</p>
    <div class="choices">${choices}</div>
  </div>`;
  els.event.classList.add('show');
}

function renderTitle() {
  const modeButtons = Object.entries(MODES).map(([key, mode]) => `
      <button class="modebtn ${key === state.modeKey ? 'sel' : ''}" data-action="mode" data-key="${key}">
        <b>${mode.label}</b><small>${mode.blurb}</small><small class="mstat">${mode.sols} sols · score ×${mode.scoreScale}</small>
      </button>`).join('');
  els.title.innerHTML = `<div class="titlecard">
    <div class="tkicker">DEEP SURVEY CHARTER · CHART ${seed}</div>
    <h1>STARWARD<br><span>SURVEY</span></h1>
    <p class="tagline">Chart a young arm of the galaxy. Reach the Core Beacon before the charter clock runs out — and bring back a log worth reading.</p>
    <p class="tagline" style="color: var(--gold); font-size: 0.85rem; letter-spacing: 0.08em;">17 SYSTEMS · 40+ WORLDS · 12 ENCOUNTERS · 4 REFITS · 3 CHARTERS</p>
    <div class="modes">${modeButtons}</div>
    <button class="primary big" data-action="begin">Begin Survey</button>
    <button class="ghost" data-action="reroll">↻ New chart</button>
    <div class="howto">
      <p><b>Fly:</b> click a neighbouring system (or use ← →), press <b>Enter</b> to engage the drive. Every hop burns fuel and sols — route choice is the game.</p>
      <p><b>Discover:</b> <b>Scan (S)</b> a system, <b>Survey</b> its planets (1–4), board derelicts, chase anomalies. Consecutive surveys in one system build a <b>streak</b> that pays bonus data — finish a system before you jump. Data and artifacts are your score.</p>
      <p><b>Survive:</b> depots (⚓) sell fuel, repairs and upgrades. Watch the hull, watch the tanks, watch the clock. <b>M</b> mutes the ship.</p>
    </div>
  </div>`;
  els.title.classList.toggle('show', screen === 'title');
  // The title card owns the left of the screen; the log waits for play.
  els.log.style.display = screen === 'title' ? 'none' : '';
}

function renderEnd() {
  if (screen !== 'over') {
    els.end.classList.remove('show');
    return;
  }
  const headlines = {
    beacon: 'Survey Complete',
    hull: 'Ship Lost',
    clock: 'Charter Expired',
    stranded: 'Adrift',
  };
  const grade = (GRADES.find((g) => state.finalScore >= g.min) ?? GRADES[GRADES.length - 1]).grade;
  const summary = voyageSummary(state);
  const highlights = state.log
    .filter((e) => ['artifact', 'catalog', 'survey'].includes(e.kind))
    .slice(-6);
  els.end.innerHTML = `<div class="endcard">
    <div class="evkicker">${esc(state.mode.label)} · CHART ${state.seed}</div>
    <h2>${headlines[state.outcome] ?? 'Voyage Over'}</h2>
    <div class="grade">${grade}</div>
    <div class="scoregrid">
      <span>Survey data <b>${summary.data}</b></span>
      <span>Systems cataloged <b>${summary.cataloged}/${state.chart.systems.length}</b></span>
      <span>Artifacts <b>${summary.artifacts}</b></span>
      <span>Best survey streak <b>×${summary.bestStreak}</b></span>
      <span>Hops flown <b>${summary.hops}</b></span>
      <span>Encounters faced <b>${summary.eventsFaced}</b></span>
      <span>Fuel left <b>${Math.round(state.fuel)}</b></span>
      <span>Hull left <b>${Math.round(state.hull)}</b></span>
    </div>
    <div class="finalscore">SCORE <b>${state.finalScore}</b></div>
    <div class="endlog">${highlights.map((e) => `<p><span>Sol ${e.sol}</span>${esc(e.text)}</p>`).join('')}</div>
    <button class="primary big" data-action="again">New Voyage</button>
  </div>`;
  els.end.classList.add('show');
}

function refresh() {
  // A voyage can end away from a hop (an encounter can breach the hull);
  // whenever the rules say it is over, the end screen takes the stage.
  if (state.phase === PHASE.OVER && screen === 'play') screen = 'over';
  renderTopbar();
  renderPanel();
  renderLog();
  renderEvent();
  renderTitle();
  renderEnd();
  watchLog();
}

// --- Actions -----------------------------------------------------------------
function startGame(modeKey, newSeed) {
  seed = newSeed;
  state = createGame(seed, modeKey);
  screen = 'play';
  lastLogSeen = state.log.length;
  view.scanPulse = { t: 0 };
  refresh();
}

function freshTitleState() {
  seed = randomSeed();
  state = createGame(seed, state.modeKey);
  lastLogSeen = state.log.length;
  refresh();
}

function doTravel(id) {
  if (screen !== 'play') return;
  if (travelTo(state, id)) {
    startHum();
    refresh();
  }
}

function doScan() {
  if (screen !== 'play') return;
  if (scanSystem(state)) {
    view.scanPulse = { t: 0 };
    soundScan();
    refresh();
  }
}

function doSurvey(index) {
  if (screen === 'play' && surveyPlanet(state, index)) {
    soundSurvey(state.streak);
    refresh();
  }
}

function doBuyFuel() {
  if (screen === 'play' && buyFuel(state, 999) > 0) {
    soundDock();
    refresh();
  }
}

function doRepair() {
  if (screen === 'play' && repairHull(state, 999) > 0) {
    soundDock();
    refresh();
  }
}

const ACTIONS = {
  begin: () => startGame(state.modeKey, seed),
  reroll: () => freshTitleState(),
  mode: (btn) => {
    state = createGame(seed, btn.dataset.key);
    lastLogSeen = state.log.length;
    refresh();
  },
  again: () => {
    screen = 'title';
    freshTitleState();
  },
  select: (btn) => {
    state.selected = Number(btn.dataset.id);
    refresh();
  },
  travel: () => doTravel(state.selected),
  scan: () => doScan(),
  survey: (btn) => doSurvey(Number(btn.dataset.index)),
  site: (btn) => {
    if (investigateSite(state, btn.dataset.kind)) refresh();
  },
  choice: (btn) => {
    if (chooseEvent(state, Number(btn.dataset.index))) refresh();
  },
  fuel: () => doBuyFuel(),
  repair: () => doRepair(),
  upgrade: (btn) => {
    if (buyUpgrade(state, btn.dataset.key)) {
      soundDock();
      refresh();
    }
  },
};

document.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-action]');
  if (!btn || btn.disabled) return;
  const handler = ACTIONS[btn.dataset.action];
  if (!handler) return;
  soundClick();
  handler(btn);
});

attachInput(canvas, renderer, {
  pickAt(x, y) {
    let best = null;
    let bestDist = 46;
    for (const system of state.chart.systems) {
      const d = Math.hypot(system.x - x, system.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = system.id;
      }
    }
    return best;
  },
  hover(id) {
    canvas.style.cursor = id != null ? 'pointer' : 'default';
  },
  select(id) {
    if (screen !== 'play') return;
    state.selected = id;
    refresh();
  },
  travel(id) {
    doTravel(id);
  },
  confirm() {
    if (screen === 'title') startGame(state.modeKey, seed);
    else if (state.selected != null) doTravel(state.selected);
  },
  cycle(dir) {
    if (screen !== 'play') return;
    const ids = state.chart.neighbours[state.at].map((edge) => edge.to);
    if (ids.length === 0) return;
    const idx = ids.indexOf(state.selected);
    state.selected = ids[(idx + dir + ids.length) % ids.length];
    refresh();
  },
  scan: doScan,
  survey: doSurvey,
  mute() {
    const nowMuted = toggleMute();
    showBanner(nowMuted ? 'Ship audio muted (M to restore).' : 'Ship audio on.');
  },
  buyFuel: doBuyFuel,
  repair: doRepair,
});

// --- Frame loop --------------------------------------------------------------
let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  if (!shotName) {
    view.time += dt;
    if (view.scanPulse) {
      view.scanPulse.t += dt * 0.9;
      if (view.scanPulse.t > 1.4) view.scanPulse = null;
    }
    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) els.banner.classList.remove('show');
    }
  }
  if (!shotName && screen === 'play' && state.phase === PHASE.TRAVEL && state.travel) {
    state.travel.t += dt / (1.1 + state.travel.dist / 700);
    if (state.travel.t >= 1) {
      stopHum();
      arrive(state);
      soundArrival();
      if (state.phase === PHASE.OVER) screen = 'over';
      refresh();
    }
  }
  if (screen === 'title') renderer.drawTitleBackdrop(state, view, dt);
  else renderer.draw(state, view, dt);
  requestAnimationFrame(frame);
}

refresh();
if (pendingShotBanner) showBanner(pendingShotBanner);
requestAnimationFrame(frame);
