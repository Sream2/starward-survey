// STARWARD SURVEY — wiring: the frame loop, the ship's console panels, and every
// button. Rules live in state.js, drawing in render.js; this file translates
// between them and keeps the log, the banner and the modals honest.
// Revision notes: the top bar shows the live survey streak, planet rows flag
// singing crystal worlds and preview the streak bonus, the system card names
// its sector, surveys play the streak motif, and M toggles mute.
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
import { soundArrival, soundClick, soundDiscovery, soundDock, soundScan, soundSurvey, startHum, stopHum, toggleMute } from './audio.js';

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const shotSeed = Number(params.get('seed') ?? 7);

const canvas = document.getElementById('game');
const renderer = createRenderer(canvas);
renderer.resize();
addEventListener('resize', () => renderer.resize());

let state = createGame(shotName ? shotSeed : (Math.random() * 1e9) | 0, 'surveyor');
let screen = 'title';
let seed = state.seed;
const view = { time: 0, particles: [], scanPulse: null };
let lastLogSeen = 0;
let bannerTimer = 0;

if (shotName) {
  const staged = stageShot(shotName, shotSeed);
  state = staged.state;
  screen = staged.screen;
  seed = shotSeed;
  lastLogSeen = state.log.length;
}

const el = (id) => document.getElementById(id);
const topbar = el('topbar');
const panel = el('panel');
const logEl = el('log');
const bannerEl = el('banner');
const eventEl = el('eventmodal');
const titleEl = el('title');
const endEl = el('end');

function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function bar(label, value, max, cls) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const danger = pct < 25 ? ' danger' : pct < 50 ? ' warn' : '';
  return `<div class="res"><span class="res-label">${label}</span><div class="bar${danger}"><i style="width:${pct.toFixed(0)}%"></i></div><b>${Math.round(value)}</b></div>`;
}

function renderTopbar() {
  const nextBonus = streakBonus(state.streak + 1);
  const streakBadge = state.streak >= 1
    ? `<div class="res streak"><span class="res-label">STREAK</span><b class="num">×${state.streak}${nextBonus > 0 ? ` · next +${nextBonus}` : ''}</b></div>`
    : '';
  topbar.innerHTML = `
    <div class="brand">STARWARD <span>SURVEY</span></div>
    ${bar('FUEL', state.fuel, tankCapacity(state))}
    ${bar('HULL', state.hull, hullCapacity(state))}
    <div class="res"><span class="res-label">CREDITS</span><b class="num">⬡ ${state.credits}</b></div>
    <div class="res"><span class="res-label">DATA</span><b class="num">✦ ${state.data}</b></div>
    <div class="res"><span class="res-label">ARTIFACTS</span><b class="num">◆ ${state.artifacts.length}</b></div>
    ${streakBadge}
    <div class="res clock"><span class="res-label">SOL</span><b class="num">${state.sol} · ${Math.max(0, state.solsLeft)} left</b></div>
    <div class="res mode">${esc(state.mode.label)} · chart ${state.seed}</div>`;
}

function planetRow(planet, index, here) {
  const t = PLANET_TYPES[planet.type];
  const bonus = planet.surveyed ? 0 : streakBonus(state.streak + 1);
  const flags = [
    planet.hasRuins && !planet.surveyed ? 'ruins?' : '',
    planet.hasLife && !planet.surveyed ? 'biosignatures' : '',
    planet.sings && !planet.surveyed ? 'crystal chorus ♪' : '',
    planet.surveyed ? 'surveyed ✓' : '',
  ].filter(Boolean).join(' · ');
  return `<div class="planet">
    <span class="pdot" style="background:hsl(${t.hue} 65% 55%)"></span>
    <div class="pinfo"><b>${esc(planet.name)}</b><small>${t.label} · +${planet.data + bonus} data${bonus > 0 ? ` (streak +${bonus})` : ''}${flags ? ` · ${flags}` : ''}</small></div>
    ${planet.surveyed ? '' : `<button data-action="survey" data-index="${index}" ${state.phase !== PHASE.PLAY ? 'disabled' : ''}>Survey</button>`}
  </div>`;
}

function stationBlock(here) {
  if (!here.station) return '';
  const fuelRoom = tankCapacity(state) - state.fuel;
  const hullMissing = hullCapacity(state) - state.hull;
  const ups = Object.entries(UPGRADES).map(([key, up]) => {
    const owned = state.upgrades[key];
    return `<div class="uprow"><div><b>${up.name}</b><small>${up.blurb}</small></div>${
      owned ? '<span class="owned">installed</span>' : `<button data-action="upgrade" data-key="${key}" ${state.credits < up.price ? 'disabled' : ''}>⬡ ${up.price}</button>`
    }</div>`;
  }).join('');
  return `<div class="dock"><h4>Depot — ${esc(here.name)}</h4>
    <div class="dockrow">
      <button data-action="fuel" ${fuelRoom <= 0 || state.credits <= 0 ? 'disabled' : ''}>Fuel +${Math.min(fuelRoom, state.credits)} (⬡${PRICES.fuelPerUnit}/u)</button>
      <button data-action="repair" ${hullMissing <= 0 || state.credits <= 0 ? 'disabled' : ''}>Repair hull</button>
    </div>${ups}</div>`;
}

function selectedBlock() {
  if (state.selected == null || state.selected === state.at) return '';
  const sel = state.chart.systems[state.selected];
  const preview = routePreview(state, sel.id);
  const known = systemKnown(state, sel);
  const details = known
    ? `<small>${sel.starLabel} star · ${sel.planets.length} planets${sel.station ? ' · depot' : ''}${sel.beacon ? ' · CORE BEACON' : ''}</small>`
    : '<small>Uncharted — scan on arrival, or fit a Deep Scanner.</small>';
  return `<div class="course"><h4>Course: ${esc(sel.name)}</h4>${details}
    ${preview ? `<div class="coursegrid"><span>Fuel <b>${preview.fuel}</b></span><span>Time <b>${preview.sols} sol${preview.sols === 1 ? '' : 's'}</b></span><span>${preview.affordable ? '<b class="ok">in range</b>' : '<b class="bad">out of fuel range</b>'}</span></div>
    <button class="primary" data-action="travel" ${preview.affordable && state.phase === PHASE.PLAY ? '' : 'disabled'}>Engage drive ⏎</button>` : ''}
  </div>`;
}

function renderPanel() {
  const here = state.chart.systems[state.at];
  const neighbours = state.chart.neighbours[state.at]
    .map((e) => ({ sys: state.chart.systems[e.to], preview: routePreview(state, e.to) }))
    .sort((a, b) => a.preview.fuel - b.preview.fuel);
  const siteButtons = [
    here.derelict && !here.derelict.looted ? `<button data-action="site" data-kind="derelict">Board ${esc(here.derelict.name)}</button>` : '',
    here.anomaly ? '<button data-action="site" data-kind="anomaly">Investigate anomaly</button>' : '',
  ].join('');
  panel.innerHTML = `
    <div class="syscard">
      <h3>${esc(here.name)} ${here.beacon ? '<span class="beacon">CORE BEACON</span>' : ''}</h3>
      <small>${here.starLabel} star · ${esc(here.sector ?? '')} sector · ${here.planets.length} planets${here.station ? ' · depot station' : ''} · ${here.cataloged ? 'cataloged' : 'uncataloged'}${state.streak >= 2 ? ` · survey streak ×${state.streak}` : ''}</small>
      <div class="planets">${here.planets.map((p, i) => planetRow(p, i, here)).join('')}</div>
      <div class="actions">
        ${here.scanned ? '' : '<button class="primary" data-action="scan">Scan system (S)</button>'}
        ${siteButtons}
      </div>
      ${stationBlock(here)}
    </div>
    ${selectedBlock()}
    <div class="routes"><h4>Routes from ${esc(here.name)}</h4>
      ${neighbours.map(({ sys, preview }) => `<button class="route ${state.selected === sys.id ? 'sel' : ''}" data-action="select" data-id="${sys.id}">
        <span>${esc(sys.name)}${sys.beacon ? ' ◆' : ''}${sys.station && systemKnown(state, sys) ? ' ⚓' : ''}</span>
        <small>${preview.fuel} fuel · ${preview.sols} sol${preview.sols === 1 ? '' : 's'}${preview.affordable ? '' : ' · out of range'}</small>
      </button>`).join('')}
    </div>`;
}

function renderLog() {
  const icons = { start: '✦', catalog: '✧', scan: '◎', survey: '✦', artifact: '◆', event: '◈', dock: '⚓', end: '✦' };
  logEl.innerHTML = `<h4>Ship's Log</h4>` + state.log.slice(-9).map((entry) => `
    <div class="logline ${entry.kind}"><span class="sol">Sol ${entry.sol}</span><span class="licon">${icons[entry.kind] ?? '·'}</span><p>${esc(entry.text)}</p></div>`).join('');
  logEl.scrollTop = logEl.scrollHeight;
}

function showBanner(text) {
  bannerEl.textContent = text;
  bannerEl.classList.add('show');
  bannerTimer = 2.6;
}

function watchLog() {
  if (state.log.length <= lastLogSeen) return;
  const fresh = state.log.slice(lastLogSeen);
  lastLogSeen = state.log.length;
  const notable = [...fresh].reverse().find((e) => e.kind === 'artifact' || e.kind === 'catalog');
  if (notable && screen === 'play') {
    showBanner(notable.text);
    soundDiscovery();
    const pos = renderer.shipScreenPos(state);
    for (let i = 0; i < 16; i += 1) {
      view.particles.push({
        x: pos.x, y: pos.y,
        vx: (Math.random() - 0.5) * 90, vy: (Math.random() - 0.5) * 90,
        life: 0.7 + Math.random() * 0.4, hue: 45,
      });
    }
  }
}

function renderEvent() {
  const ev = state.pendingEvent;
  if (!ev) {
    eventEl.classList.remove('show');
    eventEl.innerHTML = '';
    return;
  }
  eventEl.innerHTML = `<div class="eventcard">
    <div class="evkicker">${ev.context === 'route' ? 'EN ROUTE' : 'DISCOVERY'}${ev.planet ? ` · ${esc(ev.planet)}` : ''}</div>
    <h2>${esc(ev.title)}</h2>
    <p>${esc(ev.text)}</p>
    <div class="choices">${ev.choices.map((c, i) => `<button data-action="choice" data-index="${i}">${esc(c.label)}</button>`).join('')}</div>
  </div>`;
  eventEl.classList.add('show');
}

function renderTitle() {
  titleEl.innerHTML = `<div class="titlecard">
    <div class="tkicker">DEEP SURVEY CHARTER · CHART ${seed}</div>
    <h1>STARWARD<br><span>SURVEY</span></h1>
    <p class="tagline">Chart a young arm of the galaxy. Reach the Core Beacon before the charter clock runs out — and bring back a log worth reading.</p>
    <div class="modes">${Object.entries(MODES).map(([key, m]) => `
      <button class="modebtn ${key === state.modeKey ? 'sel' : ''}" data-action="mode" data-key="${key}">
        <b>${m.label}</b><small>${m.blurb}</small><small class="mstat">${m.sols} sols · score ×${m.scoreScale}</small>
      </button>`).join('')}
    </div>
    <button class="primary big" data-action="begin">Begin Survey</button>
    <button class="ghost" data-action="reroll">↻ New chart</button>
    <div class="howto">
      <p><b>Fly:</b> click a neighbouring system (or use ← →), press <b>Enter</b> to engage the drive. Every hop burns fuel and sols — route choice is the game.</p>
      <p><b>Discover:</b> <b>Scan (S)</b> a system, <b>Survey</b> its planets (1–4), board derelicts, chase anomalies. Consecutive surveys in one system build a <b>streak</b> that pays bonus data — finish a system before you jump. Data and artifacts are your score.</p>
      <p><b>Survive:</b> depots (⚓) sell fuel, repairs and upgrades. Watch the hull, watch the tanks, watch the clock. <b>M</b> mutes the ship.</p>
    </div>
  </div>`;
  titleEl.classList.toggle('show', screen === 'title');
}

function renderEnd() {
  if (screen !== 'over') {
    endEl.classList.remove('show');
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
  const highlights = state.log.filter((e) => ['artifact', 'catalog', 'survey'].includes(e.kind)).slice(-6);
  endEl.innerHTML = `<div class="endcard">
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
  endEl.classList.add('show');
}

function refresh() {
  renderTopbar();
  renderPanel();
  renderLog();
  renderEvent();
  renderTitle();
  renderEnd();
  watchLog();
}

function startGame(modeKey, newSeed) {
  seed = newSeed;
  state = createGame(seed, modeKey);
  screen = 'play';
  lastLogSeen = state.log.length;
  view.scanPulse = { t: 0 };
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

document.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-action]');
  if (!btn || btn.disabled) return;
  const action = btn.dataset.action;
  soundClick();
  if (action === 'begin') startGame(state.modeKey, seed);
  else if (action === 'reroll') {
    seed = (Math.random() * 1e9) | 0;
    state = createGame(seed, state.modeKey);
    lastLogSeen = state.log.length;
    refresh();
  } else if (action === 'mode') {
    state = createGame(seed, btn.dataset.key);
    lastLogSeen = state.log.length;
    refresh();
  } else if (action === 'again') {
    screen = 'title';
    seed = (Math.random() * 1e9) | 0;
    state = createGame(seed, state.modeKey);
    lastLogSeen = state.log.length;
    refresh();
  } else if (action === 'select') {
    state.selected = Number(btn.dataset.id);
    refresh();
  } else if (action === 'travel') doTravel(state.selected);
  else if (action === 'scan') doScan();
  else if (action === 'survey') {
    if (surveyPlanet(state, Number(btn.dataset.index))) { soundSurvey(state.streak); refresh(); }
  } else if (action === 'site') {
    if (investigateSite(state, btn.dataset.kind)) refresh();
  } else if (action === 'choice') {
    if (chooseEvent(state, Number(btn.dataset.index))) refresh();
  } else if (action === 'fuel') {
    if (buyFuel(state, 999) > 0) { soundDock(); refresh(); }
  } else if (action === 'repair') {
    if (repairHull(state, 999) > 0) { soundDock(); refresh(); }
  } else if (action === 'upgrade') {
    if (buyUpgrade(state, btn.dataset.key)) { soundDock(); refresh(); }
  }
});

attachInput(canvas, renderer, {
  pickAt(x, y) {
    let best = null;
    let bestDist = 46;
    for (const s of state.chart.systems) {
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = s.id;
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
    const ids = state.chart.neighbours[state.at].map((e) => e.to);
    if (ids.length === 0) return;
    const idx = ids.indexOf(state.selected);
    state.selected = ids[(idx + dir + ids.length) % ids.length];
    refresh();
  },
  scan: doScan,
  survey(index) {
    if (screen === 'play' && surveyPlanet(state, index)) { soundSurvey(state.streak); refresh(); }
  },
  mute() {
    const nowMuted = toggleMute();
    showBanner(nowMuted ? 'Ship audio muted (M to restore).' : 'Ship audio on.');
  },
  buyFuel() {
    if (screen === 'play' && buyFuel(state, 999) > 0) { soundDock(); refresh(); }
  },
  repair() {
    if (screen === 'play' && repairHull(state, 999) > 0) { soundDock(); refresh(); }
  },
});

let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  view.time += dt;
  if (view.scanPulse) {
    view.scanPulse.t += dt * 0.9;
    if (view.scanPulse.t > 1.4) view.scanPulse = null;
  }
  if (bannerTimer > 0) {
    bannerTimer -= dt;
    if (bannerTimer <= 0) bannerEl.classList.remove('show');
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
requestAnimationFrame(frame);
