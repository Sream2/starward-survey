// The voyage rules.
// Pure logic over a chart — no DOM, no canvas — so tests can fly whole
// voyages headlessly and the screenshot autopilot plays by the same rules
// as the captain. Everything here mutates a single state object; the UI
// reads it, the renderer draws it, and this module alone decides what a
// decision costs.
import { MODES, PRICES, SCORE, SHIP, STREAK, UPGRADES } from './config.js';
import { ROUTE_EVENTS, SURVEY_EVENTS } from './events.js';
import { makeRng, rngChance, rngPick } from './random.js';
import { buildChart, shortestPath } from './world.js';

export const PHASE = {
  TITLE: 'title',
  PLAY: 'play',
  EVENT: 'event',
  TRAVEL: 'travel',
  OVER: 'over',
};

const LOG_LIMIT = 120;

// --- Pricing a hop -----------------------------------------------------------
export function fuelCost(state, dist) {
  const driveSaving = state.upgrades.drive ? 0.8 : 1;
  return Math.max(1, Math.round((dist / 100) * SHIP.fuelPer100 * driveSaving));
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

// Bonus data earned by the survey that extends the streak to `streak` links.
export function streakBonus(streak) {
  if (streak <= 1) return 0;
  return Math.min(STREAK.maxBonus, (streak - 1) * STREAK.bonusPerLink);
}

// --- The ship's log ----------------------------------------------------------
function writeLog(state, kind, text) {
  state.log.push({ sol: state.sol, kind, text });
  if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT);
}

function catalogSystem(state, system) {
  if (system.cataloged) return;
  system.cataloged = true;
  state.discoveries += 1;
  const worlds = `${system.planets.length} planet${system.planets.length === 1 ? '' : 's'}`;
  const depot = system.station ? ', depot station' : '';
  writeLog(state, 'catalog', `${system.name} cataloged — ${system.starLabel} star, ${worlds}${depot}.`);
}

// --- Voyage lifecycle --------------------------------------------------------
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
    streak: 0,
    bestStreak: 0,
    stats: { hops: 0, surveys: 0, eventsFaced: 0, creditsEarned: 0 },
  };
  const home = chart.systems[state.at];
  writeLog(
    state,
    'start',
    `Survey charter opened at ${home.name} (${home.sector} sector). Reach the Core Beacon and catalog what you find.`,
  );
  catalogSystem(state, home);
  return state;
}

function spendSols(state, count) {
  state.sol += count;
  state.solsLeft -= count;
}

function finishVoyage(state, outcome) {
  state.phase = PHASE.OVER;
  state.outcome = outcome;
  const cataloged = state.chart.systems.filter((s) => s.cataloged).length;
  let score = state.data * SCORE.perData
    + cataloged * SCORE.perSystemCataloged
    + state.artifacts.length * SCORE.perArtifact;
  if (outcome === 'beacon') {
    score += SCORE.beaconBonus
      + state.fuel * SCORE.perFuelLeft
      + state.hull * SCORE.perHullLeft
      + Math.max(0, state.solsLeft) * SCORE.perSolLeft;
  }
  state.finalScore = Math.round(score * state.mode.scoreScale);
  state.catalogedCount = cataloged;
  state.visitedCount = state.chart.systems.filter((s) => s.visited).length;
  const epitaphs = {
    beacon: 'The Core Beacon answers your hail. Survey complete — the chart is yours.',
    hull: 'The hull gives way. The beacon of your ship joins the charts of the lost.',
    clock: 'The charter clock runs out. The beacon stays lit for a faster ship.',
    stranded: 'Tanks dry, no depot in reach. You drift, and log the stars you will not visit.',
  };
  writeLog(state, 'end', epitaphs[outcome]);
}

// The four ways a voyage can close, checked in survival order: a breached
// hull outranks everything, then the beacon, then the clock, then drift.
function settleEnd(state) {
  if (state.phase === PHASE.OVER) return;
  if (state.hull <= 0) {
    finishVoyage(state, 'hull');
    return;
  }
  if (state.at === state.chart.beaconId) {
    finishVoyage(state, 'beacon');
    return;
  }
  if (state.solsLeft <= 0) {
    finishVoyage(state, 'clock');
    return;
  }
  // Stranded: no neighbour is affordable on the remaining fuel, and there
  // is no depot here to buy more.
  const here = state.chart.systems[state.at];
  const reachable = state.chart.neighbours[state.at]
    .some((edge) => fuelCost(state, edge.dist) <= state.fuel);
  const canRefuelHere = here.station && state.credits >= PRICES.fuelPerUnit;
  if (!reachable && !canRefuelHere) finishVoyage(state, 'stranded');
}

// Apply an encounter's effect patch. Gains clamp at the ship's capacities;
// losses may take fuel or hull below zero, which settleEnd then judges.
function applyEffects(state, effects, narration) {
  if (effects.fuel) state.fuel = Math.min(tankCapacity(state), state.fuel + effects.fuel);
  if (effects.hull) state.hull = Math.min(hullCapacity(state), state.hull + effects.hull);
  if (effects.credits) {
    state.credits = Math.max(0, state.credits + effects.credits);
    if (effects.credits > 0) state.stats.creditsEarned += effects.credits;
  }
  if (effects.data) {
    state.data += effects.data;
    state.discoveries += 1;
  }
  if (effects.sols) spendSols(state, effects.sols);
  if (effects.artifact) {
    const name = `Recovered artifact #${state.artifacts.length + 1}`;
    state.artifacts.push(name);
    state.discoveries += 1;
    writeLog(state, 'artifact', `Artifact recovered: ${name}.`);
  }
  if (narration) writeLog(state, 'event', narration);
  settleEnd(state);
}

// --- Travel ------------------------------------------------------------------
// Begin a hop to a neighbouring system. False if the hop is impossible.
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

// Land the ship at the end of a hop: catalog, maybe an encounter, maybe
// the end of the voyage.
export function arrive(state) {
  if (!state.travel) return;
  const dest = state.chart.systems[state.travel.to];
  state.at = dest.id;
  state.travel = null;
  state.phase = PHASE.PLAY;
  dest.visited = true;
  catalogSystem(state, dest);
  if (dest.beacon) {
    settleEnd(state);
    return;
  }
  if (rngChance(state.rng, state.mode.hazardChance)) {
    const drawn = rngPick(state.rng, ROUTE_EVENTS);
    state.pendingEvent = { ...drawn, context: 'route' };
    state.phase = PHASE.EVENT;
    state.stats.eventsFaced += 1;
    return;
  }
  settleEnd(state);
}

// --- Discovery ---------------------------------------------------------------
// Scan the current system: reveal its worlds and sites in detail.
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
  const worldList = here.planets.map((p) => p.name).join(', ');
  const extras = finds.length > 0 ? `; also ${finds.join(', ')}` : '';
  writeLog(state, 'scan', `Scan of ${here.name}: ${worldList}${extras}.`);
  return true;
}

function openSurveyEvent(state, eventId, planetName) {
  const found = SURVEY_EVENTS.find((entry) => entry.id === eventId);
  if (!found) return false;
  state.pendingEvent = { ...found, context: 'survey', planet: planetName };
  state.phase = PHASE.EVENT;
  state.stats.eventsFaced += 1;
  return true;
}

// Survey one world of the current system. Costs a sol; pays data (plus any
// streak bonus), and may open an encounter or hand over an artifact.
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
  const streakNote = bonus > 0 ? `, streak ×${state.streak} bonus +${bonus}` : '';
  writeLog(state, 'survey', `${planet.name} surveyed (+${gained} data${streakNote}).`);

  // One discovery answers per survey, in wonder order: ruins outrank
  // life-signs, which outrank a singing crystal world; a quiet world may
  // still hand over the system's artifact.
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
    writeLog(state, 'artifact', `Artifact recovered on ${planet.name}: ${here.artifact.name}.`);
  }

  if (state.phase === PHASE.PLAY) settleEnd(state);
  return true;
}

// Investigate a site in the current system: a derelict or an anomaly.
export function investigateSite(state, kind) {
  if (state.phase !== PHASE.PLAY) return false;
  const here = state.chart.systems[state.at];
  let subject;
  if (kind === 'derelict') {
    if (!here.derelict || here.derelict.looted) return false;
    here.derelict.looted = true;
    subject = here.derelict.name;
  } else if (kind === 'anomaly') {
    if (!here.anomaly) return false;
    here.anomaly = false;
    subject = here.name;
  } else {
    return false;
  }
  const found = SURVEY_EVENTS.find((entry) => entry.id === kind);
  state.pendingEvent = { ...found, context: 'site', planet: subject };
  state.phase = PHASE.EVENT;
  state.stats.eventsFaced += 1;
  return true;
}

// Resolve the pending encounter with one of its choices.
export function chooseEvent(state, choiceIndex) {
  if (state.phase !== PHASE.EVENT || !state.pendingEvent) return false;
  const chosen = state.pendingEvent.choices[choiceIndex];
  if (!chosen) return false;
  const resolved = chosen.resolve(state.rng);
  state.pendingEvent = null;
  state.phase = PHASE.PLAY;
  applyEffects(state, resolved.fx, resolved.text);
  return true;
}

// --- Depots ------------------------------------------------------------------
// Buy fuel at a station. Returns the units actually taken on.
export function buyFuel(state, units) {
  const here = state.chart.systems[state.at];
  if (state.phase !== PHASE.PLAY || !here.station) return 0;
  const room = tankCapacity(state) - state.fuel;
  const affordable = Math.floor(state.credits / PRICES.fuelPerUnit);
  const bought = Math.max(0, Math.min(units, room, affordable));
  if (bought > 0) {
    state.fuel += bought;
    state.credits -= bought * PRICES.fuelPerUnit;
    writeLog(state, 'dock', `Took on ${bought} fuel at ${here.name} depot.`);
  }
  return bought;
}

// Repair hull at a station. Ceramic plating halves the per-point price
// (rounded up). Returns the points actually repaired.
export function repairHull(state, points) {
  const here = state.chart.systems[state.at];
  if (state.phase !== PHASE.PLAY || !here.station) return 0;
  const price = state.upgrades.plating
    ? Math.ceil(PRICES.repairPerPoint / 2)
    : PRICES.repairPerPoint;
  const missing = hullCapacity(state) - state.hull;
  const affordable = Math.floor(state.credits / price);
  const repaired = Math.max(0, Math.min(points, missing, affordable));
  if (repaired > 0) {
    state.hull += repaired;
    state.credits -= repaired * price;
    writeLog(state, 'dock', `Hull patched +${repaired} at ${here.name} depot.`);
  }
  return repaired;
}

// Install one of the four refits at a station.
export function buyUpgrade(state, key) {
  const here = state.chart.systems[state.at];
  if (state.phase !== PHASE.PLAY || !here.station || state.upgrades[key]) return false;
  const fitting = UPGRADES[key];
  if (!fitting || state.credits < fitting.price) return false;
  state.credits -= fitting.price;
  state.upgrades[key] = true;
  writeLog(state, 'dock', `${fitting.name} installed (${fitting.blurb}).`);
  return true;
}

// --- Queries the UI and autopilot share --------------------------------------
// Is a system's detail visible? Visited, scanned, or next door to a ship
// carrying a Deep Scanner.
export function systemKnown(state, system) {
  if (system.visited || system.scanned) return true;
  if (!state.upgrades.scanner) return false;
  return state.chart.neighbours[state.at].some((edge) => edge.to === system.id);
}

// Course preview for a neighbour: fuel, sols, and whether the tanks allow it.
export function routePreview(state, systemId) {
  const edge = state.chart.neighbours[state.at].find((e) => e.to === systemId);
  if (!edge) return null;
  const fuel = fuelCost(state, edge.dist);
  return { fuel, sols: solCost(edge.dist), affordable: fuel <= state.fuel };
}

// The next hop on the shortest road to the beacon (autopilot and tests).
export function nextHopTowardBeacon(state) {
  const path = shortestPath(state.chart, state.at, state.chart.beaconId);
  return path && path.length > 1 ? path[1] : null;
}

// The voyage in one object: score inputs, the best survey streak, and how
// the road was travelled. Feeds the end screen.
export function voyageSummary(state) {
  return {
    outcome: state.outcome,
    score: state.finalScore ?? 0,
    data: state.data,
    cataloged: state.chart.systems.filter((s) => s.cataloged).length,
    visited: state.chart.systems.filter((s) => s.visited).length,
    artifacts: state.artifacts.length,
    bestStreak: state.bestStreak,
    hops: state.stats.hops,
    surveys: state.stats.surveys,
    eventsFaced: state.stats.eventsFaced,
  };
}
