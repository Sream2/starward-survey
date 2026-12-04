// The survey rules: state, travel, scanning, surveying, docking, events, and the
// end of the voyage. Pure logic over a chart — no DOM, no canvas — so the tests
// can fly whole voyages headlessly and the autopilot can play the same rules.
// Revision notes: a survey-streak bonus rewards finishing a system in one stay,
// crystal worlds can open the chorus event, the log names each system's sector,
// and voyage stats (best streak, systems visited) feed the end screen.
import { MODES, PRICES, SCORE, SHIP, STREAK, UPGRADES } from './config.js';
import { buildChart, shortestPath } from './world.js';
import { ROUTE_EVENTS, SURVEY_EVENTS } from './events.js';
import { makeRng, rngChance, rngPick } from './random.js';

export const PHASE = { TITLE: 'title', PLAY: 'play', EVENT: 'event', TRAVEL: 'travel', OVER: 'over' };

export function fuelCost(state, dist) {
  const driveFactor = state.upgrades.drive ? 0.8 : 1;
  return Math.max(1, Math.round((dist / 100) * SHIP.fuelPer100 * driveFactor));
}

export function solCost(dist) {
  return Math.max(1, Math.ceil((dist / 100) * SHIP.solsPer100));
}

export function tankCapacity(state) {
  return SHIP.tankBase + (state.upgrades.tank ? 40 : 0);
}

export function hullCapacity(state) {
  return SHIP.hullMax + (state.upgrades.plating ? 30 : 0);
}

/** Bonus data for the survey that extends the current streak to `streak` links. */
export function streakBonus(streak) {
  if (streak <= 1) return 0;
  return Math.min(STREAK.maxBonus, (streak - 1) * STREAK.bonusPerLink);
}

function log(state, kind, text) {
  state.log.push({ sol: state.sol, kind, text });
  if (state.log.length > 120) state.log.splice(0, state.log.length - 120);
}

export function createGame(seed, modeKey = 'surveyor') {
  const mode = MODES[modeKey] ?? MODES.surveyor;
  const chart = buildChart(seed);
  const state = {
    seed,
    modeKey,
    mode,
    chart,
    rng: makeRng(seed * 7919 + 13),
    phase: PHASE.PLAY,
    at: chart.startId,
    selected: null,
    sol: 0,
    solsLeft: mode.sols,
    fuel: Math.min(SHIP.tankBase, SHIP.startFuel + mode.startFuelBonus),
    hull: SHIP.hullMax,
    credits: SHIP.startCredits,
    data: 0,
    artifacts: [],
    upgrades: { tank: false, drive: false, scanner: false, plating: false },
    log: [],
    pendingEvent: null,
    travel: null,
    outcome: null,
    discoveries: 0,
    // Survey streak: consecutive surveys in the current system. Travel breaks it.
    streak: 0,
    bestStreak: 0,
    stats: { hops: 0, surveys: 0, eventsFaced: 0, creditsEarned: 0 },
  };
  const start = chart.systems[state.at];
  log(state, 'start', `Survey charter opened at ${start.name} (${start.sector} sector). Reach the Core Beacon and catalog what you find.`);
  catalogSystem(state, start);
  return state;
}

function catalogSystem(state, system) {
  if (system.cataloged) return;
  system.cataloged = true;
  state.discoveries += 1;
  log(state, 'catalog', `${system.name} cataloged — ${system.starLabel} star, ${system.planets.length} planet${system.planets.length === 1 ? '' : 's'}${system.station ? ', depot station' : ''}.`);
}

function applyFx(state, fx, sourceText) {
  if (fx.fuel) state.fuel = Math.min(tankCapacity(state), state.fuel + fx.fuel);
  if (fx.hull) state.hull = Math.min(hullCapacity(state), state.hull + fx.hull);
  if (fx.credits) {
    state.credits = Math.max(0, state.credits + fx.credits);
    if (fx.credits > 0) state.stats.creditsEarned += fx.credits;
  }
  if (fx.data) {
    state.data += fx.data;
    state.discoveries += 1;
  }
  if (fx.sols) spendSols(state, fx.sols);
  if (fx.artifact) {
    const name = `Recovered artifact #${state.artifacts.length + 1}`;
    state.artifacts.push(name);
    state.discoveries += 1;
    log(state, 'artifact', `Artifact recovered: ${name}.`);
  }
  if (sourceText) log(state, 'event', sourceText);
  checkEnd(state);
}

function spendSols(state, n) {
  state.sol += n;
  state.solsLeft -= n;
}

function checkEnd(state) {
  if (state.phase === PHASE.OVER) return;
  if (state.hull <= 0) return endVoyage(state, 'hull');
  if (state.at === state.chart.beaconId) return endVoyage(state, 'beacon');
  if (state.solsLeft <= 0) return endVoyage(state, 'clock');
  // Stranded: no reachable neighbour on remaining fuel and no way to buy more here.
  const here = state.chart.systems[state.at];
  const canMove = state.chart.neighbours[state.at].some((e) => fuelCost(state, e.dist) <= state.fuel);
  if (!canMove && !(here.station && state.credits >= PRICES.fuelPerUnit)) {
    return endVoyage(state, 'stranded');
  }
}

function endVoyage(state, outcome) {
  state.phase = PHASE.OVER;
  state.outcome = outcome;
  const cataloged = state.chart.systems.filter((s) => s.cataloged).length;
  const won = outcome === 'beacon';
  let score = state.data * SCORE.perData
    + cataloged * SCORE.perSystemCataloged
    + state.artifacts.length * SCORE.perArtifact;
  if (won) {
    score += SCORE.beaconBonus
      + state.fuel * SCORE.perFuelLeft
      + state.hull * SCORE.perHullLeft
      + Math.max(0, state.solsLeft) * SCORE.perSolLeft;
  }
  state.finalScore = Math.round(score * state.mode.scoreScale);
  state.catalogedCount = cataloged;
  state.visitedCount = state.chart.systems.filter((s) => s.visited).length;
  const lines = {
    beacon: 'The Core Beacon answers your hail. Survey complete — the chart is yours.',
    hull: 'The hull gives way. The beacon of your ship joins the charts of the lost.',
    clock: 'The charter clock runs out. The beacon stays lit for a faster ship.',
    stranded: 'Tanks dry, no depot in reach. You drift, and log the stars you will not visit.',
  };
  log(state, 'end', lines[outcome]);
}

/** Begin a hop to a neighbouring system. Returns false if the hop is impossible. */
export function travelTo(state, systemId) {
  if (state.phase !== PHASE.PLAY) return false;
  const edge = state.chart.neighbours[state.at].find((e) => e.to === systemId);
  if (!edge) return false;
  const cost = fuelCost(state, edge.dist);
  if (cost > state.fuel) return false;
  state.fuel -= cost;
  spendSols(state, solCost(edge.dist));
  state.travel = { from: state.at, to: systemId, dist: edge.dist, cost, t: 0 };
  state.phase = PHASE.TRAVEL;
  state.selected = null;
  state.streak = 0; // leaving the system breaks the survey chain
  state.stats.hops += 1;
  return true;
}

/** Land the ship at the end of a hop: catalog, maybe an encounter, maybe the end. */
export function arrive(state) {
  if (!state.travel) return;
  const dest = state.chart.systems[state.travel.to];
  state.at = dest.id;
  state.travel = null;
  state.phase = PHASE.PLAY;
  dest.visited = true;
  catalogSystem(state, dest);
  if (dest.beacon) {
    checkEnd(state);
    return;
  }
  if (rngChance(state.rng, state.mode.hazardChance)) {
    const ev = rngPick(state.rng, ROUTE_EVENTS);
    state.pendingEvent = { ...ev, context: 'route' };
    state.phase = PHASE.EVENT;
    state.stats.eventsFaced += 1;
    return;
  }
  checkEnd(state);
}

/** Scan the current system: reveal its planets and sites in detail. */
export function scanSystem(state) {
  if (state.phase !== PHASE.PLAY) return false;
  const here = state.chart.systems[state.at];
  if (here.scanned) return false;
  here.scanned = true;
  const finds = [];
  if (here.derelict && !here.derelict.looted) finds.push(`derelict ${here.derelict.name}`);
  if (here.anomaly) finds.push('an anomaly');
  if (here.artifact && !here.artifact.claimed) finds.push('a strong artifact signature');
  const singing = here.planets.filter((p) => p.sings && !p.surveyed);
  if (singing.length > 0) finds.push(`a ringing crystal world (${singing[0].name})`);
  log(state, 'scan', `Scan of ${here.name}: ${here.planets.map((p) => p.name).join(', ')}${finds.length ? `; also ${finds.join(', ')}` : ''}.`);
  return true;
}

function openSurveyEvent(state, id, planetName) {
  const ev = SURVEY_EVENTS.find((e) => e.id === id);
  if (!ev) return false;
  state.pendingEvent = { ...ev, context: 'survey', planet: planetName };
  state.phase = PHASE.EVENT;
  state.stats.eventsFaced += 1;
  return true;
}

/** Survey one planet of the current system. Costs a sol; yields data, maybe an event. */
export function surveyPlanet(state, planetIndex) {
  if (state.phase !== PHASE.PLAY) return false;
  const here = state.chart.systems[state.at];
  const planet = here.planets[planetIndex];
  if (!planet || planet.surveyed) return false;
  planet.surveyed = true;
  spendSols(state, 1);
  state.streak += 1;
  state.bestStreak = Math.max(state.bestStreak, state.streak);
  state.stats.surveys += 1;
  const bonus = streakBonus(state.streak);
  const gained = planet.data + bonus;
  state.data += gained;
  state.discoveries += 1;
  log(state, 'survey', `${planet.name} surveyed (+${gained} data${bonus > 0 ? `, streak ×${state.streak} bonus +${bonus}` : ''}).`);
  if (planet.hasRuins) {
    openSurveyEvent(state, 'ruins', planet.name);
  } else if (planet.hasLife) {
    openSurveyEvent(state, 'life', planet.name);
  } else if (planet.sings) {
    openSurveyEvent(state, 'crystal-chorus', planet.name);
  } else if (here.artifact && !here.artifact.claimed) {
    here.artifact.claimed = true;
    state.artifacts.push(here.artifact.name);
    state.discoveries += 1;
    log(state, 'artifact', `Artifact recovered on ${planet.name}: ${here.artifact.name}.`);
  }
  if (state.phase === PHASE.PLAY) checkEnd(state);
  return true;
}

/** Investigate a site in the current system (derelict or anomaly). */
export function investigateSite(state, kind) {
  if (state.phase !== PHASE.PLAY) return false;
  const here = state.chart.systems[state.at];
  if (kind === 'derelict') {
    if (!here.derelict || here.derelict.looted) return false;
    here.derelict.looted = true;
    state.pendingEvent = { ...SURVEY_EVENTS.find((e) => e.id === 'derelict'), context: 'site', planet: here.derelict.name };
  } else if (kind === 'anomaly') {
    if (!here.anomaly) return false;
    here.anomaly = false;
    state.pendingEvent = { ...SURVEY_EVENTS.find((e) => e.id === 'anomaly'), context: 'site', planet: here.name };
  } else {
    return false;
  }
  state.phase = PHASE.EVENT;
  state.stats.eventsFaced += 1;
  return true;
}

/** Resolve the pending event with one of its choices. */
export function chooseEvent(state, choiceIndex) {
  if (state.phase !== PHASE.EVENT || !state.pendingEvent) return false;
  const choice = state.pendingEvent.choices[choiceIndex];
  if (!choice) return false;
  const outcome = choice.resolve(state.rng);
  state.pendingEvent = null;
  state.phase = PHASE.PLAY;
  applyFx(state, outcome.fx, outcome.text);
  return true;
}

/** Buy fuel at a station. Returns units bought. */
export function buyFuel(state, units) {
  const here = state.chart.systems[state.at];
  if (state.phase !== PHASE.PLAY || !here.station) return 0;
  const room = tankCapacity(state) - state.fuel;
  const bought = Math.max(0, Math.min(units, room, Math.floor(state.credits / PRICES.fuelPerUnit)));
  if (bought > 0) {
    state.fuel += bought;
    state.credits -= bought * PRICES.fuelPerUnit;
    log(state, 'dock', `Took on ${bought} fuel at ${here.name} depot.`);
  }
  return bought;
}

/** Repair hull at a station. Returns points repaired. */
export function repairHull(state, points) {
  const here = state.chart.systems[state.at];
  if (state.phase !== PHASE.PLAY || !here.station) return 0;
  const price = state.upgrades.plating ? Math.ceil(PRICES.repairPerPoint / 2) : PRICES.repairPerPoint;
  const missing = hullCapacity(state) - state.hull;
  const done = Math.max(0, Math.min(points, missing, Math.floor(state.credits / price)));
  if (done > 0) {
    state.hull += done;
    state.credits -= done * price;
    log(state, 'dock', `Hull patched +${done} at ${here.name} depot.`);
  }
  return done;
}

/** Install an upgrade at a station. */
export function buyUpgrade(state, key) {
  const here = state.chart.systems[state.at];
  if (state.phase !== PHASE.PLAY || !here.station || state.upgrades[key]) return false;
  const up = UPGRADES[key];
  if (!up || state.credits < up.price) return false;
  state.credits -= up.price;
  state.upgrades[key] = true;
  log(state, 'dock', `${up.name} installed (${up.blurb}).`);
  return true;
}

/** Is a system's detail visible? Visited, scanned, or next door to a Deep Scanner. */
export function systemKnown(state, system) {
  if (system.visited || system.scanned) return true;
  if (!state.upgrades.scanner) return false;
  return state.chart.neighbours[state.at].some((e) => e.to === system.id);
}

/** Route preview for the UI: fuel and sols to a neighbour, and whether it is affordable. */
export function routePreview(state, systemId) {
  const edge = state.chart.neighbours[state.at].find((e) => e.to === systemId);
  if (!edge) return null;
  const fuel = fuelCost(state, edge.dist);
  return { fuel, sols: solCost(edge.dist), affordable: fuel <= state.fuel };
}

/** The autopilot's next hop toward the beacon (used by screenshot scenes and tests). */
export function nextHopTowardBeacon(state) {
  const path = shortestPath(state.chart, state.at, state.chart.beaconId);
  return path && path.length > 1 ? path[1] : null;
}

/**
 * A one-line voyage summary for the end screen and the log's last page:
 * score inputs, the best survey streak, and how the road was travelled.
 */
export function voyageSummary(state) {
  const cataloged = state.chart.systems.filter((s) => s.cataloged).length;
  return {
    outcome: state.outcome,
    score: state.finalScore ?? 0,
    data: state.data,
    cataloged,
    visited: state.chart.systems.filter((s) => s.visited).length,
    artifacts: state.artifacts.length,
    bestStreak: state.bestStreak,
    hops: state.stats.hops,
    surveys: state.stats.surveys,
    eventsFaced: state.stats.eventsFaced,
  };
}
