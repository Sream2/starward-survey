// Screenshot staging and the autopilot that flies it.
// The ?shot= scenes are not mock-ups: an autopilot plays the real rules —
// scan, survey the richest world, work the sites, dock, hop beacon-ward —
// so every frame is a moment an honest voyage passes through, identical
// for a given seed.
import {
  PHASE, arrive, buyFuel, buyUpgrade, chooseEvent, createGame, fuelCost,
  investigateSite, nextHopTowardBeacon, repairHull, routePreview, scanSystem,
  solCost, surveyPlanet, tankCapacity, travelTo,
} from './state.js';
import { shortestPath } from './world.js';

// Rank an encounter choice by its label's intent: discovery first, caution
// second, violence and tolls last. A battered ship re-weights toward
// safety; a thirsty one toward fuel. Ties keep the earlier choice.
function rankChoice(state, label) {
  const text = label.toLowerCase();
  let score = 0;
  if (/explore|board|chase|answer|ride|closer|document|record|scoop|tow/.test(text)) score += 3;
  if (/fight/.test(text)) score -= 2;
  if (/pay/.test(text)) score -= 1;
  if (/detour|shelter|distance|orbit|pass|log it|mark|listen|chart it/.test(text)) score += 1;
  if (/burn away/.test(text)) score -= 1;
  if (state.hull < 35 && /push|fight|run|ride/.test(text)) score -= 4;
  if (state.fuel < 25 && /scoop/.test(text)) score += 3;
  return score;
}

function chooseWisely(state) {
  const pending = state.pendingEvent;
  if (!pending) return;
  let bestIndex = 0;
  let bestScore = -Infinity;
  pending.choices.forEach((candidate, i) => {
    const score = rankChoice(state, candidate.label);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = i;
    }
  });
  chooseEvent(state, bestIndex);
}

function canAffordHop(state, systemId) {
  const preview = routePreview(state, systemId);
  return preview !== null && preview.affordable;
}

// First hop on the shortest road to the nearest other depot.
function hopTowardDepot(state) {
  let bestPath = null;
  for (const system of state.chart.systems) {
    if (!system.station || system.id === state.at) continue;
    const path = shortestPath(state.chart, state.at, system.id);
    if (path && (bestPath === null || path.length < bestPath.length)) bestPath = path;
  }
  return bestPath && bestPath.length > 1 ? bestPath[1] : null;
}

// The unsurveyed world worth most here; ruins, life-signs and a singing
// crystal world count extra because they may open an encounter.
function richestWorldIndex(system) {
  let bestIndex = -1;
  let bestValue = -Infinity;
  system.planets.forEach((planet, i) => {
    if (planet.surveyed) return;
    const value = planet.data
      + (planet.hasRuins ? 4 : 0)
      + (planet.hasLife ? 4 : 0)
      + (planet.sings ? 3 : 0);
    if (value > bestValue) {
      bestValue = value;
      bestIndex = i;
    }
  });
  return bestIndex;
}

// One autopilot decision; false once the voyage is over. The order is the
// captain's routine: answer encounters, land, scan, survey, work sites,
// dock, then fly beacon-ward (or depot-ward when the tanks say so).
export function autopilotStep(state) {
  if (state.phase === PHASE.OVER) return false;
  if (state.phase === PHASE.EVENT) {
    chooseWisely(state);
    return true;
  }
  if (state.phase === PHASE.TRAVEL) {
    arrive(state);
    return true;
  }
  const here = state.chart.systems[state.at];
  if (!here.scanned) {
    scanSystem(state);
    return true;
  }
  const worldIndex = richestWorldIndex(here);
  if (worldIndex >= 0) {
    surveyPlanet(state, worldIndex);
    return true;
  }
  if (here.derelict && !here.derelict.looted) {
    investigateSite(state, 'derelict');
    return true;
  }
  if (here.anomaly) {
    investigateSite(state, 'anomaly');
    return true;
  }
  if (here.station) {
    if (state.fuel < 70 && buyFuel(state, 999) > 0) return true;
    if (state.hull < 65 && repairHull(state, 999) > 0) return true;
    if (!state.upgrades.drive && buyUpgrade(state, 'drive')) return true;
    if (!state.upgrades.tank && buyUpgrade(state, 'tank')) return true;
  }
  let hop = nextHopTowardBeacon(state);
  if (hop == null) return false;
  if (!canAffordHop(state, hop)) {
    hop = hopTowardDepot(state);
    if (hop == null) return false;
  }
  return travelTo(state, hop);
}

function flySteps(state, budget, stopWhen = null) {
  for (let step = 0; step < budget; step += 1) {
    if (stopWhen && stopWhen(state)) break;
    if (!autopilotStep(state)) break;
  }
}

const catalogedCount = (state) => state.chart.systems.filter((s) => s.cataloged).length;

// --- The completionist: staging's stronger captain ---------------------------
// Same real rules, greedier orders: finish every system, work every site,
// detour to the nearest uncataloged system while the beacon stays
// reachable, and fit refits as soon as the purse allows. The screenshot
// scenes stage moments from this voyage — a fuller chart, a longer log,
// an end screen with more of the arm cataloged — because the frame should
// show the game a good captain actually plays.
function rankMerchantChoice(state, label) {
  const text = label.toLowerCase();
  let score = rankChoice(state, label);
  if (state.hull > 60 && /fight/.test(text)) score += 3; // salvage pays for refits
  if (/pay/.test(text)) score -= 1;
  return score;
}

function chooseMerchant(state) {
  const pending = state.pendingEvent;
  if (!pending) return;
  let bestIndex = 0;
  let bestScore = -Infinity;
  pending.choices.forEach((candidate, i) => {
    const score = rankMerchantChoice(state, candidate.label);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = i;
    }
  });
  chooseEvent(state, bestIndex);
}

function pathSols(state, path) {
  if (!path || path.length < 2) return 0;
  let sols = 0;
  for (let i = 0; i + 1 < path.length; i += 1) {
    const edge = state.chart.neighbours[path[i]].find((e) => e.to === path[i + 1]);
    sols += edge ? solCost(edge.dist) : 0;
  }
  return sols;
}

function pathFuel(state, path) {
  if (!path || path.length < 2) return 0;
  let fuel = 0;
  for (let i = 0; i + 1 < path.length; i += 1) {
    const edge = state.chart.neighbours[path[i]].find((e) => e.to === path[i + 1]);
    fuel += edge ? fuelCost(state, edge.dist) : 0;
  }
  return fuel;
}

function completionistStep(state) {
  if (state.phase === PHASE.OVER) return false;
  const beaconPathNow = shortestPath(state.chart, state.at, state.chart.beaconId);
  const solsHome = pathSols(state, beaconPathNow);
  // Final-run discipline, in layers: sites (which can cost sols through
  // their encounters) stop first, then surveys, then all detours — the
  // clock should never strand a voyage that was winning.
  const rushing = state.solsLeft <= solsHome + 7;
  const finalRun = state.solsLeft <= solsHome + 3;
  if (state.phase === PHASE.EVENT) {
    if (rushing) chooseWisely(state);
    else chooseMerchant(state);
    return true;
  }
  if (state.phase === PHASE.TRAVEL) {
    arrive(state);
    return true;
  }
  const here = state.chart.systems[state.at];
  if (!here.scanned) {
    scanSystem(state);
    return true;
  }
  if (!finalRun) {
    const worldIndex = richestWorldIndex(here);
    if (worldIndex >= 0) {
      surveyPlanet(state, worldIndex);
      return true;
    }
  }
  if (!rushing) {
    if (here.derelict && !here.derelict.looted) {
      investigateSite(state, 'derelict');
      return true;
    }
    if (here.anomaly) {
      investigateSite(state, 'anomaly');
      return true;
    }
  }
  if (here.station) {
    if (!state.upgrades.scanner && state.credits >= 65 && buyUpgrade(state, 'scanner')) return true;
    if (state.fuel < tankCapacity(state) - 1 && buyFuel(state, 999) > 0) return true;
    if (state.hull < 92 && repairHull(state, 999) > 0) return true;
    for (const key of ['tank', 'drive', 'plating']) {
      if (!state.upgrades[key] && state.credits > 120 && buyUpgrade(state, key)) return true;
    }
  }
  const beaconPath = shortestPath(state.chart, state.at, state.chart.beaconId);
  const solsToBeacon = pathSols(state, beaconPath);
  const fuelToBeacon = pathFuel(state, beaconPath);
  if (state.solsLeft > solsToBeacon + 9) {
    let best = null;
    let bestCost = Infinity;
    for (const system of state.chart.systems) {
      if (system.cataloged || system.id === state.at) continue;
      const path = shortestPath(state.chart, state.at, system.id);
      if (!path) continue;
      const solsThere = pathSols(state, path);
      const solsBack = pathSols(state, shortestPath(state.chart, system.id, state.chart.beaconId));
      if (state.solsLeft - solsThere - solsBack < 7) continue;
      const fuelThere = pathFuel(state, path);
      const depotEscape = hopTowardDepotFrom(state, system.id);
      const escapePath = depotEscape == null ? null : shortestPath(state.chart, system.id, depotEscape);
      const fuelEscape = escapePath ? pathFuel(state, escapePath) : 999;
      const fuelHome = pathFuel(state, shortestPath(state.chart, system.id, state.chart.beaconId));
      if (state.fuel < fuelThere + Math.min(fuelEscape, fuelHome) * 0.7 && !here.station) {
        const depotHop = hopTowardDepot(state);
        if (depotHop != null) return travelTo(state, depotHop);
        continue;
      }
      const cost = solsThere * 2 + path.length;
      if (cost < bestCost) {
        bestCost = cost;
        best = path;
      }
    }
    if (best && best.length > 1) {
      if (canAffordHop(state, best[1])) return travelTo(state, best[1]);
      const depotHop = hopTowardDepot(state);
      if (depotHop != null) return travelTo(state, depotHop);
    }
  }
  if (state.fuel < fuelToBeacon && !here.station) {
    const depotHop = hopTowardDepot(state);
    if (depotHop != null) return travelTo(state, depotHop);
  }
  const hop = nextHopTowardBeacon(state);
  if (hop == null) return false;
  if (!canAffordHop(state, hop)) {
    const depotHop = hopTowardDepot(state);
    if (depotHop != null && depotHop !== hop) return travelTo(state, depotHop);
    return false;
  }
  return travelTo(state, hop);
}

function hopTowardDepotFrom(state, from) {
  let best = null;
  for (const system of state.chart.systems) {
    if (!system.station) continue;
    const path = shortestPath(state.chart, from, system.id);
    if (path && (best === null || path.length < best.length)) best = path;
  }
  return best ? best[best.length - 1] : null;
}

function flyCompletionist(state, budget, stopWhen = null) {
  for (let step = 0; step < budget; step += 1) {
    if (stopWhen && stopWhen(state)) break;
    if (!completionistStep(state)) break;
  }
}

// A rich depot moment: several systems cataloged, docked at a station
// with worlds to show and refits on the shelf.
function atRichDepot(state) {
  const here = state.chart.systems[state.at];
  return state.phase === PHASE.PLAY
    && catalogedCount(state) >= 5
    && here.station
    && here.planets.length >= 4;
}

function dockForCamera(state) {
  const here = state.chart.systems[state.at];
  if (state.phase !== PHASE.PLAY) return;
  if (!here.scanned) scanSystem(state);
  if (!here.station) return;
  if (!state.upgrades.scanner) buyUpgrade(state, 'scanner');
  buyFuel(state, 16);
  repairHull(state, 10);
}

function latestNotableLine(state) {
  const notable = [...state.log].reverse().find((e) => e.kind === 'artifact' || e.kind === 'catalog');
  return notable ? notable.text : null;
}

const DRAMATIC_EVENTS = new Set(['Crystal Chorus', 'Ghost Signal', 'Pirate Hail', 'Signs of Life', 'Ruins Below']);

// Stage one screenshot scene; returns the screen the UI should present:
// 'title', 'play', 'event' or 'over', with the game state behind it, plus
// the frozen camera moment (view time, scan pulse, banner) for the frame.
export function stageShot(name, seed) {
  const state = createGame(seed, 'surveyor');
  if (name === 'cover' || name === 'title') {
    // The cover: the title card over a voyage already under way — a
    // cataloged chart, a depot panel full of worlds and refits.
    flyCompletionist(state, 120, atRichDepot);
    if (!atRichDepot(state)) flyCompletionist(state, 200, (s) => catalogedCount(s) >= 7 && s.phase === PHASE.PLAY);
    if (state.phase === PHASE.EVENT) chooseMerchant(state);
    dockForCamera(state);
    return { screen: 'title', state, time: 14 };
  }
  if (name === 'discovery') {
    // A discovery worth framing: a dramatic encounter on a chart that
    // already shows a voyage's worth of cataloged systems.
    flyCompletionist(state, 220, (s) => s.phase === PHASE.EVENT
      && DRAMATIC_EVENTS.has(s.pendingEvent.title)
      && catalogedCount(s) >= 5);
    if (state.phase !== PHASE.EVENT) {
      flyCompletionist(state, 220, (s) => s.phase === PHASE.EVENT && catalogedCount(s) >= 4);
    }
    if (state.phase !== PHASE.EVENT) flyCompletionist(state, 220, (s) => s.phase === PHASE.EVENT);
    return { screen: state.phase === PHASE.EVENT ? 'event' : 'play', state, time: 14 };
  }
  if (name === 'end') {
    flyCompletionist(state, 600, (s) => s.phase === PHASE.OVER);
    return { screen: 'over', state, time: 14 };
  }
  // The survey scene: mid-voyage at a rich system — streak live, scan
  // pulse in the air, course plotted beacon-ward, banner still up.
  // Stage late enough that the chart is dense and the system sits clear
  // of the log panel: a station with worlds, seven systems cataloged.
  const atSurveyStage = (s) => {
    const sys = s.chart.systems[s.at];
    return s.phase === PHASE.PLAY && catalogedCount(s) >= 7 && sys.station && sys.planets.length >= 3;
  };
  flyCompletionist(state, 160, atSurveyStage);
  if (!atSurveyStage(state)) flyCompletionist(state, 120, atRichDepot);
  if (state.phase === PHASE.EVENT) chooseMerchant(state);
  dockForCamera(state);
  const here = state.chart.systems[state.at];
  if (!here.scanned && state.phase === PHASE.PLAY) scanSystem(state);
  let surveyed = 0;
  for (let guard = 0; guard < 24 && surveyed < 2; guard += 1) {
    if (state.phase === PHASE.EVENT) {
      chooseMerchant(state);
      continue;
    }
    if (state.phase !== PHASE.PLAY) break;
    const idx = richestWorldIndex(here);
    if (idx < 0) break;
    surveyPlanet(state, idx);
    surveyed += 1;
  }
  if (state.phase === PHASE.EVENT) chooseMerchant(state);
  const hop = nextHopTowardBeacon(state);
  if (hop != null && state.phase === PHASE.PLAY) state.selected = hop;
  return {
    screen: 'play',
    state,
    time: 23,
    scanPulse: 0.4,
    banner: latestNotableLine(state),
  };
}
