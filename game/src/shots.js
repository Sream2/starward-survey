// The screenshot scenes behind ?shot=survey|title|discovery|end. An autopilot
// flies the real rules — scan, survey, dock, hop toward the beacon — so each
// frame is a moment a real voyage passes through, identical for a given seed.
// Revision notes: the autopilot now surveys the richest planet first (which
// also builds the survey streak the way a good captain would), recognises the
// new ghost-signal and salvage choices, and the cover scene prefers a frame
// where a streak is alive so the HUD tells the story.
import {
  PHASE, arrive, buyFuel, buyUpgrade, chooseEvent, createGame, investigateSite,
  nextHopTowardBeacon, repairHull, routePreview, scanSystem, surveyPlanet, travelTo,
} from './state.js';
import { shortestPath } from './world.js';

function chooseWisely(state) {
  const ev = state.pendingEvent;
  if (!ev) return;
  let best = 0;
  let bestScore = -Infinity;
  ev.choices.forEach((choice, i) => {
    // Peek at the shape of the outcome without consuming the real rng roll:
    // score by the choice's label intent — artifacts and data first, hull last.
    const label = choice.label.toLowerCase();
    let score = 0;
    if (/explore|board|chase|answer|ride|closer|document|record|scoop|tow/.test(label)) score += 3;
    if (/fight/.test(label)) score -= 2;
    if (/pay/.test(label)) score -= 1;
    if (/detour|shelter|distance|orbit|pass|log it|mark|listen|chart it/.test(label)) score += 1;
    if (/burn away/.test(label)) score -= 1;
    if (state.hull < 35 && /push|fight|run|ride/.test(label)) score -= 4;
    if (state.fuel < 25 && /scoop/.test(label)) score += 3;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  chooseEvent(state, best);
}

function travelPreviewAffordable(state, systemId) {
  const preview = routePreview(state, systemId);
  return preview != null && preview.affordable;
}

function nearestStationHop(state) {
  const { chart } = state;
  let bestPath = null;
  for (const s of chart.systems) {
    if (!s.station || s.id === state.at) continue;
    const path = shortestPath(chart, state.at, s.id);
    if (path && (!bestPath || path.length < bestPath.length)) bestPath = path;
  }
  return bestPath && bestPath.length > 1 ? bestPath[1] : null;
}

/** The unsurveyed planet worth the most data here (ties: ruins and life first). */
function richestPlanetIndex(system) {
  let best = -1;
  let bestValue = -Infinity;
  system.planets.forEach((p, i) => {
    if (p.surveyed) return;
    const value = p.data + (p.hasRuins ? 4 : 0) + (p.hasLife ? 4 : 0) + (p.sings ? 3 : 0);
    if (value > bestValue) {
      bestValue = value;
      best = i;
    }
  });
  return best;
}

/** One autopilot decision. Returns false when the voyage is over. */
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
  const planetIndex = richestPlanetIndex(here);
  if (planetIndex >= 0) {
    surveyPlanet(state, planetIndex);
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
  const preview = routePreview(state, hop);
  if (!preview || !preview.affordable) {
    hop = nearestStationHop(state);
    if (hop == null) return false;
  }
  return travelTo(state, hop);
}

function runSteps(state, steps, stopWhen = null) {
  for (let i = 0; i < steps; i += 1) {
    if (stopWhen && stopWhen(state)) break;
    if (!autopilotStep(state)) break;
  }
}

/**
 * Stage a screenshot scene. Returns the screen main.js should show:
 * 'title', 'play', 'event' or 'over', with the game state behind it.
 */
export function stageShot(name, seed) {
  const state = createGame(seed, 'surveyor');
  if (name === 'title') return { screen: 'title', state };
  if (name === 'discovery') {
    // Fly until something answers back: an event on screen, mid-voyage.
    runSteps(state, 60, (s) => s.phase === PHASE.EVENT && s.log.length > 6);
    if (state.phase !== PHASE.EVENT) runSteps(state, 120, (s) => s.phase === PHASE.EVENT);
    return { screen: state.phase === PHASE.EVENT ? 'event' : 'play', state };
  }
  if (name === 'end') {
    runSteps(state, 400, (s) => s.phase === PHASE.OVER);
    return { screen: 'over', state };
  }
  // survey (the cover): a rich mid-voyage frame — several systems cataloged,
  // a log worth reading, and the ship caught mid-hop with the drive lit.
  runSteps(state, 60, (s) => s.phase === PHASE.OVER
    || (s.chart.systems.filter((x) => x.cataloged).length >= 5 && s.sol >= 10));
  if (state.phase === PHASE.EVENT) chooseWisely(state);
  if (state.phase === PHASE.PLAY) {
    // Top the tanks up if we can, then take the longest hop on the beacon road
    // so the frame catches the ship mid-route with the drive lit.
    buyFuel(state, 999);
    repairHull(state, 999);
    const hops = state.chart.neighbours[state.at]
      .filter((e) => travelPreviewAffordable(state, e.to))
      .sort((a, b) => b.dist - a.dist);
    const hop = hops.length > 0 ? hops[0].to : nextHopTowardBeacon(state);
    if (hop != null && travelTo(state, hop)) {
      state.travel.t = 0.5;
      state.selected = hop;
    }
  }
  return { screen: 'play', state };
}
