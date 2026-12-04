// Chart generation.
// A chart is grown from one seed in four passes: scatter the systems,
// string the routes (a spanning tree guarantees the Core Beacon can always
// be reached, then a few shortcuts), stock every system with worlds and
// sites, and finally top up the depot network so the opening draw can
// never strand a captain before the voyage begins.
import { WORLD } from './config.js';
import {
  artifactName, derelictName, makeRng, planetName, rngChance, rngInt,
  rngPick, rngShuffle, sectorName, starName,
} from './random.js';

function planetKind(label, hue, data, blurb) {
  return { label, hue, data, blurb };
}

// The world deck. Key order is load-bearing: chart generation draws a kind
// by index into these keys, so reordering would regrow every chart.
export const PLANET_TYPES = {
  garden: planetKind('Garden world', 130, 14, 'Breathable air, green continents.'),
  ocean: planetKind('Ocean world', 205, 11, 'One sea, no shore in sight.'),
  rocky: planetKind('Rocky world', 28, 7, 'Craters, dust, honest geology.'),
  ice: planetKind('Ice world', 190, 9, 'Frozen seas under a pale sun.'),
  lava: planetKind('Lava world', 8, 10, 'Fresh crust, still glowing.'),
  gas: planetKind('Gas giant', 268, 12, 'Storms the size of continents.'),
  desert: planetKind('Desert world', 42, 8, 'Dunes to the horizon.'),
  crystal: planetKind('Crystal world', 300, 13, 'Forests of glass that ring in the wind.'),
};

const KIND_KEYS = Object.keys(PLANET_TYPES);

const STAR_CLASSES = [
  { label: 'G-type', hue: 45, size: 13 },
  { label: 'K-type', hue: 28, size: 11 },
  { label: 'M-type', hue: 4, size: 9 },
  { label: 'F-type', hue: 52, size: 15 },
  { label: 'A-type', hue: 215, size: 16 },
];

const CHART_MARGIN = 130;

function distanceBetween(p, q) {
  return Math.hypot(p.x - q.x, p.y - q.y);
}

// Pass 1 — placement: rejection-sample points that keep the minimum
// separation, so systems never crowd each other off the chart.
function scatterSystems(rng) {
  const placed = [];
  let attempts = 0;
  while (placed.length < WORLD.systemCount && attempts < 4000) {
    attempts += 1;
    const candidate = {
      x: CHART_MARGIN + rng() * (WORLD.width - CHART_MARGIN * 2),
      y: CHART_MARGIN + rng() * (WORLD.height - CHART_MARGIN * 2),
    };
    const clear = placed.every((s) => distanceBetween(s, candidate) >= WORLD.minSeparation);
    if (clear) placed.push(candidate);
  }
  return placed;
}

// Pass 2 — routes: Prim's spanning tree first (connectivity is a promise),
// then near-neighbour shortcuts so the chart offers real route choices.
function linkRoutes(rng, systems) {
  const routes = [];
  const linked = new Set();
  const addRoute = (a, b) => {
    if (a === b) return;
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (linked.has(key)) return;
    linked.add(key);
    routes.push({ a, b, dist: distanceBetween(systems[a], systems[b]) });
  };

  const inTree = new Set([0]);
  while (inTree.size < systems.length) {
    let cheapest = null;
    for (const from of inTree) {
      for (let to = 0; to < systems.length; to += 1) {
        if (inTree.has(to)) continue;
        const d = distanceBetween(systems[from], systems[to]);
        if (cheapest === null || d < cheapest.d) cheapest = { from, to, d };
      }
    }
    addRoute(cheapest.from, cheapest.to);
    inTree.add(cheapest.to);
  }

  systems.forEach((system, i) => {
    const byDistance = systems
      .map((other, j) => ({ j, d: distanceBetween(system, other) }))
      .filter((entry) => entry.j !== i)
      .sort((p, q) => p.d - q.d);
    if (byDistance[0] && rngChance(rng, 0.75)) addRoute(i, byDistance[0].j);
    if (byDistance[1] && rngChance(rng, 0.35)) addRoute(i, byDistance[1].j);
  });
  return routes;
}

// Pass 3 — stocking: a star, a sector, 1–4 worlds, and the sites that make
// a system worth the fuel. Draw order here is part of the seed's identity:
// reshuffling these rolls would regrow every chart from the same seed.
function stockSystem(rng, system) {
  const star = rngPick(rng, STAR_CLASSES);
  system.starLabel = star.label;
  system.hue = star.hue;
  system.starSize = star.size;
  system.sector = sectorName(rng, system.x, WORLD.width);

  const worldCount = rngInt(rng, 1, 4);
  system.planets = [];
  for (let i = 0; i < worldCount; i += 1) {
    const kind = rngPick(rng, KIND_KEYS);
    const name = planetName(rng, system.name, i);
    const ring = kind === 'gas' && rngChance(rng, 0.6);
    const data = PLANET_TYPES[kind].data + rngInt(rng, -2, 3);
    const hasRuins = rngChance(rng, 0.16);
    const hasLife = kind === 'garden' && rngChance(rng, 0.5);
    // Crystal worlds sometimes sing: surveying one can open the chorus.
    const sings = kind === 'crystal' && rngChance(rng, 0.55);
    system.planets.push({
      name, type: kind, ring, surveyed: false, data, hasRuins, hasLife, sings,
    });
  }

  system.station = rngChance(rng, 0.3);
  system.derelict = rngChance(rng, 0.22) ? { name: derelictName(rng), looted: false } : null;
  system.anomaly = rngChance(rng, 0.2);
  system.artifact = rngChance(rng, 0.14) ? { name: artifactName(rng), claimed: false } : null;
  system.visited = false;
  system.scanned = false;
  system.cataloged = false;
}

// Pass 4 — the depot guarantee: at least three stations chart-wide, with
// extras planted mid-chart so the beacon road splits into flyable legs.
// Fuel planning should be a decision, never a coin flip.
function ensureDepots(rng, systems, startId, beaconId) {
  const MINIMUM_DEPOTS = 3;
  let depots = systems.filter((s) => s.station).length;
  if (depots >= MINIMUM_DEPOTS) return;
  const pool = rngShuffle(
    rng,
    systems.filter((s) => s.id !== startId && s.id !== beaconId && !s.station),
  );
  pool.sort((a, b) => Math.abs(a.x - WORLD.width / 2) - Math.abs(b.x - WORLD.width / 2));
  for (const system of pool) {
    if (depots >= MINIMUM_DEPOTS) break;
    system.station = true;
    depots += 1;
  }
}

// Grow a whole chart from a seed. The westernmost system is home port
// (depot fitted, already visited and scanned); the easternmost carries
// the Core Beacon.
export function buildChart(seed) {
  const rng = makeRng(seed);
  const positions = scatterSystems(rng);
  const usedNames = new Set();
  const systems = positions.map((pos, i) => ({
    id: i, x: pos.x, y: pos.y, name: starName(rng, usedNames),
  }));
  const routes = linkRoutes(rng, systems);
  systems.forEach((system) => stockSystem(rng, system));

  let startId = 0;
  let beaconId = 0;
  for (const system of systems) {
    if (system.x < systems[startId].x) startId = system.id;
    if (system.x > systems[beaconId].x) beaconId = system.id;
  }
  systems[startId].station = true;
  systems[startId].visited = true;
  systems[startId].scanned = true;
  systems[beaconId].beacon = true;
  ensureDepots(rng, systems, startId, beaconId);

  const neighbours = systems.map(() => []);
  for (const route of routes) {
    neighbours[route.a].push({ to: route.b, dist: route.dist });
    neighbours[route.b].push({ to: route.a, dist: route.dist });
  }
  // Cheapest hop first everywhere: panels, keyboard cycling and the
  // autopilot all read this order, and a stable order keeps seeded
  // voyages reproducible.
  neighbours.forEach((list) => list.sort((p, q) => p.dist - q.dist));

  return { seed, systems, routes, neighbours, startId, beaconId };
}

// Dijkstra over route distance; returns the id path, or null if cut off.
export function shortestPath(chart, from, to) {
  const best = new Map([[from, 0]]);
  const cameFrom = new Map();
  const frontier = [from];
  while (frontier.length > 0) {
    frontier.sort((a, b) => best.get(a) - best.get(b));
    const current = frontier.shift();
    if (current === to) break;
    for (const edge of chart.neighbours[current]) {
      const via = best.get(current) + edge.dist;
      if (via < (best.get(edge.to) ?? Infinity)) {
        best.set(edge.to, via);
        cameFrom.set(edge.to, current);
        frontier.push(edge.to);
      }
    }
  }
  if (!best.has(to)) return null;
  const path = [to];
  while (path[0] !== from) path.unshift(cameFrom.get(path[0]));
  return path;
}

// Summed route distance along an id path (Infinity if a hop is not a route).
export function pathDistance(chart, path) {
  if (!path || path.length < 2) return 0;
  let total = 0;
  for (let i = 0; i + 1 < path.length; i += 1) {
    const hop = chart.neighbours[path[i]].find((edge) => edge.to === path[i + 1]);
    if (!hop) return Infinity;
    total += hop.dist;
  }
  return total;
}
