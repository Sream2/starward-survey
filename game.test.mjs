// STARWARD SURVEY logic tests.
// Chart generation, the depot economy, encounters, scoring, and whole
// voyages flown by the autopilot. Run with `node --test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildChart, shortestPath } from './game/src/world.js';
import {
  PHASE, arrive, buyFuel, buyUpgrade, chooseEvent, createGame, fuelCost,
  investigateSite, repairHull, routePreview, scanSystem, solCost, streakBonus,
  surveyPlanet, systemKnown, travelTo, voyageSummary,
} from './game/src/state.js';
import { autopilotStep } from './game/src/shots.js';

const CHART_SEEDS = [1, 7, 42, 1234, 99999];

function freshVoyage(seed = 7, mode = 'surveyor') {
  return createGame(seed, mode);
}

function flyToEnd(state, cap = 600) {
  for (let i = 0; i < cap && state.phase !== PHASE.OVER; i += 1) autopilotStep(state);
  return state;
}

function neighbourIds(state) {
  return state.chart.neighbours[state.at].map((edge) => edge.to);
}

test('every chart is connected and the beacon is reachable', () => {
  for (const seed of CHART_SEEDS) {
    const chart = buildChart(seed);
    assert.equal(chart.systems.length, 17, `seed ${seed}: wrong system count`);
    assert.notEqual(chart.startId, chart.beaconId);
    for (const system of chart.systems) {
      assert.ok(
        shortestPath(chart, chart.startId, system.id),
        `seed ${seed}: system ${system.id} unreachable`,
      );
    }
    const road = shortestPath(chart, chart.startId, chart.beaconId);
    assert.ok(road.length >= 3, `seed ${seed}: beacon road too short`);
  }
});

test('the same seed grows the same chart', () => {
  const first = buildChart(7);
  const second = buildChart(7);
  const fingerprint = (chart) => chart.systems.map(
    (s) => [s.name, Math.round(s.x), Math.round(s.y), s.planets.length],
  );
  assert.deepEqual(fingerprint(first), fingerprint(second));
  assert.equal(first.routes.length, second.routes.length);
});

test('start system has a depot and is cataloged at departure', () => {
  const state = freshVoyage();
  const start = state.chart.systems[state.at];
  assert.equal(start.station, true);
  assert.equal(start.cataloged, true);
  assert.equal(state.phase, PHASE.PLAY);
  assert.ok(state.log.length >= 2);
});

test('fuel and sol costs grow with distance', () => {
  const state = freshVoyage();
  assert.ok(fuelCost(state, 400) > fuelCost(state, 100));
  assert.ok(solCost(400) > solCost(100));
  assert.equal(solCost(10), 1);
  const stockCost = fuelCost(state, 400);
  state.upgrades.drive = true;
  assert.ok(fuelCost(state, 400) < stockCost);
});

test('travel burns fuel and sols, arrival catalogs the destination', () => {
  const state = freshVoyage();
  const edge = state.chart.neighbours[state.at][0];
  const preview = routePreview(state, edge.to);
  const fuelBefore = state.fuel;
  assert.equal(travelTo(state, edge.to), true);
  assert.equal(state.fuel, fuelBefore - preview.fuel);
  assert.equal(state.phase, PHASE.TRAVEL);
  arrive(state);
  assert.equal(state.at, edge.to);
  assert.equal(state.chart.systems[edge.to].cataloged, true);
  assert.equal(state.chart.systems[edge.to].visited, true);
});

test('travel refuses non-neighbours and empty tanks', () => {
  const state = freshVoyage();
  const reachable = new Set(neighbourIds(state));
  const far = state.chart.systems.find((s) => s.id !== state.at && !reachable.has(s.id));
  assert.equal(travelTo(state, far.id), false);
  state.fuel = 1;
  assert.equal(travelTo(state, state.chart.neighbours[state.at][0].to), false);
});

test('route previews price neighbours and refuse strangers', () => {
  const state = freshVoyage();
  const edge = state.chart.neighbours[state.at][0];
  const preview = routePreview(state, edge.to);
  assert.equal(preview.fuel, fuelCost(state, edge.dist));
  assert.equal(preview.sols, solCost(edge.dist));
  assert.equal(preview.affordable, true);
  const reachable = new Set(neighbourIds(state));
  const stranger = state.chart.systems.find((s) => s.id !== state.at && !reachable.has(s.id));
  assert.equal(routePreview(state, stranger.id), null);
});

test('scan reveals, survey pays data once and costs a sol', () => {
  const state = freshVoyage();
  const here = state.chart.systems[state.at];
  here.scanned = false;
  assert.equal(scanSystem(state), true);
  assert.equal(scanSystem(state), false);
  const solsBefore = state.solsLeft;
  const dataBefore = state.data;
  assert.equal(surveyPlanet(state, 0), true);
  assert.equal(state.solsLeft, solsBefore - 1);
  assert.ok(state.data > dataBefore);
  assert.equal(surveyPlanet(state, 0), false);
});

test('station economy: fuel, repairs and upgrades respect credits', () => {
  const state = freshVoyage();
  state.fuel = 10;
  assert.equal(buyFuel(state, 20), 20);
  assert.equal(state.fuel, 30);
  state.hull = 40;
  const repaired = repairHull(state, 999);
  assert.ok(repaired > 0);
  assert.equal(state.hull, 40 + repaired);
  state.credits = 0;
  assert.equal(buyFuel(state, 10), 0);
  assert.equal(buyUpgrade(state, 'tank'), false);
  state.credits = 500;
  assert.equal(buyUpgrade(state, 'tank'), true);
  assert.equal(buyUpgrade(state, 'tank'), false);
});

test('events resolve through choices and apply their effects', () => {
  const state = freshVoyage();
  const here = state.chart.systems[state.at];
  here.derelict = { name: 'SSV Test', looted: false };
  assert.equal(investigateSite(state, 'derelict'), true);
  assert.equal(state.phase, PHASE.EVENT);
  assert.equal(chooseEvent(state, 0), true);
  assert.equal(state.phase, PHASE.PLAY);
  assert.equal(here.derelict.looted, true);
});

test('the autopilot finishes voyages and usually reaches the beacon', () => {
  let wins = 0;
  for (const seed of [3, 7, 11, 19, 23, 42, 77, 101]) {
    const state = flyToEnd(freshVoyage(seed));
    assert.equal(state.phase, PHASE.OVER, `seed ${seed} never ended`);
    assert.ok(state.finalScore >= 0);
    if (state.outcome === 'beacon') wins += 1;
  }
  assert.ok(wins >= 5, `autopilot won only ${wins}/8 voyages`);
});

test('reaching the Core Beacon wins and pays the arrival bonuses', () => {
  const state = freshVoyage();
  const beaconId = state.chart.beaconId;
  state.at = state.chart.neighbours[beaconId][0].to;
  state.fuel = 500;
  state.solsLeft = 40;
  assert.equal(travelTo(state, beaconId), true);
  arrive(state);
  assert.equal(state.phase, PHASE.OVER);
  assert.equal(state.outcome, 'beacon');
  assert.ok(state.finalScore >= 500);
  assert.equal(voyageSummary(state).outcome, 'beacon');
});

test('deep black is harsher than cadet on the same chart', () => {
  const cadet = freshVoyage(7, 'cadet');
  const deep = freshVoyage(7, 'deepblack');
  assert.ok(deep.solsLeft < cadet.solsLeft);
  assert.ok(deep.fuel < cadet.fuel);
  assert.ok(deep.mode.hazardChance > cadet.mode.hazardChance);
});

test('a stranded ship ends the voyage', () => {
  const state = freshVoyage();
  const here = state.chart.systems[state.at];
  here.station = false;
  state.fuel = 0;
  state.credits = 0;
  // Force the end check through a harmless action cycle.
  here.anomaly = true;
  investigateSite(state, 'anomaly');
  chooseEvent(state, 1);
  assert.equal(state.phase, PHASE.OVER);
  assert.equal(state.outcome, 'stranded');
});

test('survey streak pays bonus data and travel breaks it', () => {
  assert.equal(streakBonus(1), 0);
  assert.equal(streakBonus(2), 2);
  assert.equal(streakBonus(3), 4);
  assert.equal(streakBonus(9), 6); // capped
  const state = freshVoyage();
  const here = state.chart.systems[state.at];
  here.planets.forEach((p) => { p.hasRuins = false; p.hasLife = false; p.sings = false; });
  here.artifact = null;
  assert.equal(surveyPlanet(state, 0), true);
  const afterFirst = state.data;
  assert.equal(state.streak, 1);
  if (here.planets.length > 1) {
    assert.equal(surveyPlanet(state, 1), true);
    assert.equal(state.streak, 2);
    assert.equal(state.data, afterFirst + here.planets[1].data + 2);
  }
  const edge = state.chart.neighbours[state.at][0];
  assert.equal(travelTo(state, edge.to), true);
  assert.equal(state.streak, 0);
  assert.ok(state.bestStreak >= 1);
});

test('every chart guarantees a depot network and sector labels', () => {
  for (const seed of [...CHART_SEEDS, 555]) {
    const chart = buildChart(seed);
    const depots = chart.systems.filter((s) => s.station).length;
    assert.ok(depots >= 3, `seed ${seed}: only ${depots} depots`);
    assert.equal(chart.systems[chart.startId].station, true);
    for (const system of chart.systems) {
      assert.ok(typeof system.sector === 'string' && system.sector.length > 0);
    }
  }
});

test('a Deep Scanner reveals neighbouring systems', () => {
  const state = freshVoyage();
  const neighbour = state.chart.systems[state.chart.neighbours[state.at][0].to];
  neighbour.visited = false;
  neighbour.scanned = false;
  assert.equal(systemKnown(state, neighbour), false);
  state.upgrades.scanner = true;
  assert.equal(systemKnown(state, neighbour), true);
});

test('a singing crystal world opens the chorus event', () => {
  const state = freshVoyage();
  const here = state.chart.systems[state.at];
  here.planets[0] = {
    ...here.planets[0],
    type: 'crystal',
    sings: true,
    hasRuins: false,
    hasLife: false,
    surveyed: false,
  };
  assert.equal(surveyPlanet(state, 0), true);
  assert.equal(state.phase, PHASE.EVENT);
  assert.equal(state.pendingEvent.id, 'crystal-chorus');
  assert.equal(chooseEvent(state, 1), true);
  assert.equal(state.phase, PHASE.PLAY);
  const summary = voyageSummary(state);
  assert.equal(summary.surveys, 1);
  assert.ok(summary.eventsFaced >= 1);
});
