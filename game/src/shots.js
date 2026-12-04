// Screenshot staging and the autopilot that flies it.
// The ?shot= scenes are not mock-ups: an autopilot plays the real rules —
// scan, survey the richest world, work the sites, dock, hop beacon-ward —
// so every frame is a moment an honest voyage passes through, identical
// for a given seed.
import {
  PHASE, arrive, buyFuel, buyUpgrade, chooseEvent, createGame, investigateSite,
  nextHopTowardBeacon, repairHull, routePreview, scanSystem, surveyPlanet, travelTo,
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

// Stage one screenshot scene; returns the screen the UI should present:
// 'title', 'play', 'event' or 'over', with the game state behind it.
export function stageShot(name, seed) {
  const state = createGame(seed, 'surveyor');
  if (name === 'title') return { screen: 'title', state };
  if (name === 'discovery') {
    // Fly until something answers back: an encounter on screen, mid-voyage.
    flySteps(state, 60, (s) => s.phase === PHASE.EVENT && s.log.length > 6);
    if (state.phase !== PHASE.EVENT) flySteps(state, 120, (s) => s.phase === PHASE.EVENT);
    return { screen: state.phase === PHASE.EVENT ? 'event' : 'play', state };
  }
  if (name === 'end') {
    flySteps(state, 400, (s) => s.phase === PHASE.OVER);
    return { screen: 'over', state };
  }
  // The cover scene: a rich mid-voyage moment — several systems cataloged,
  // a log worth reading, the ship caught mid-hop with the drive lit.
  flySteps(state, 60, (s) => s.phase === PHASE.OVER || (catalogedCount(s) >= 5 && s.sol >= 10));
  if (state.phase === PHASE.EVENT) chooseWisely(state);
  if (state.phase === PHASE.PLAY) {
    buyFuel(state, 999);
    repairHull(state, 999);
    const affordableHops = state.chart.neighbours[state.at]
      .filter((edge) => canAffordHop(state, edge.to))
      .sort((a, b) => b.dist - a.dist);
    const hop = affordableHops.length > 0 ? affordableHops[0].to : nextHopTowardBeacon(state);
    if (hop != null && travelTo(state, hop)) {
      state.travel.t = 0.5;
      state.selected = hop;
    }
  }
  return { screen: 'play', state };
}
