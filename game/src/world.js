// Chart generation: scatters star systems across the survey region, strings routes
// between them (a spanning tree first, so the Core Beacon is always reachable, then
// shortcuts), and stocks each system with planets and sites worth reaching.
// Revision notes: a crystal world type joins the planet deck, every system now
// carries a sector label, and the chart guarantees at least three depots so a
// bad opening draw can never make the beacon road unwinnable.
import { WORLD } from './config.js';
import { makeRng, rngChance, rngInt, rngPick, rngShuffle, starName, planetName, derelictName, artifactName, sectorName } from './random.js';

export const PLANET_TYPES = {
  garden: { label: 'Garden world', hue: 130, data: 14, blurb: 'Breathable air, green continents.' },
  ocean: { label: 'Ocean world', hue: 205, data: 11, blurb: 'One sea, no shore in sight.' },
  rocky: { label: 'Rocky world', hue: 28, data: 7, blurb: 'Craters, dust, honest geology.' },
  ice: { label: 'Ice world', hue: 190, data: 9, blurb: 'Frozen seas under a pale sun.' },
  lava: { label: 'Lava world', hue: 8, data: 10, blurb: 'Fresh crust, still glowing.' },
  gas: { label: 'Gas giant', hue: 268, data: 12, blurb: 'Storms the size of continents.' },
  desert: { label: 'Desert world', hue: 42, data: 8, blurb: 'Dunes to the horizon.' },
  crystal: { label: 'Crystal world', hue: 300, data: 13, blurb: 'Forests of glass that ring in the wind.' },
};

const STAR_CLASSES = [
  { label: 'G-type', hue: 45, size: 13 },
  { label: 'K-type', hue: 28, size: 11 },
  { label: 'M-type', hue: 4, size: 9 },
  { label: 'F-type', hue: 52, size: 15 },
  { label: 'A-type', hue: 215, size: 16 },
];

function scatterSystems(rng) {
  const systems = [];
  const margin = 130;
  let guard = 0;
  while (systems.length < WORLD.systemCount && guard < 4000) {
    guard += 1;
    const x = margin + rng() * (WORLD.width - margin * 2);
    const y = margin + rng() * (WORLD.height - margin * 2);
    if (systems.every((s) => Math.hypot(s.x - x, s.y - y) >= WORLD.minSeparation)) {
      systems.push({ x, y });
    }
  }
  return systems;
}

function linkRoutes(rng, systems) {
  const routes = [];
  const seen = new Set();
  const add = (a, b) => {
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (a === b || seen.has(key)) return;
    seen.add(key);
    routes.push({ a, b, dist: Math.hypot(systems[a].x - systems[b].x, systems[a].y - systems[b].y) });
  };
  // Prim spanning tree: every system reachable from every other.
  const inTree = new Set([0]);
  while (inTree.size < systems.length) {
    let best = null;
    for (const i of inTree) {
      for (let j = 0; j < systems.length; j += 1) {
        if (inTree.has(j)) continue;
        const d = Math.hypot(systems[i].x - systems[j].x, systems[i].y - systems[j].y);
        if (!best || d < best.d) best = { i, j, d };
      }
    }
    add(best.i, best.j);
    inTree.add(best.j);
  }
  // Shortcuts: each system also links to its nearest neighbour it is not already tied to.
  systems.forEach((s, i) => {
    const sorted = systems
      .map((t, j) => ({ j, d: Math.hypot(s.x - t.x, s.y - t.y) }))
      .filter((e) => e.j !== i)
      .sort((p, q) => p.d - q.d);
    if (sorted[0] && rngChance(rng, 0.75)) add(i, sorted[0].j);
    if (sorted[1] && rngChance(rng, 0.35)) add(i, sorted[1].j);
  });
  return routes;
}

function stockSystem(rng, system) {
  const star = rngPick(rng, STAR_CLASSES);
  system.starLabel = star.label;
  system.hue = star.hue;
  system.starSize = star.size;
  system.sector = sectorName(rng, system.x, WORLD.width);
  const planetCount = rngInt(rng, 1, 4);
  system.planets = [];
  for (let i = 0; i < planetCount; i += 1) {
    const type = rngPick(rng, Object.keys(PLANET_TYPES));
    system.planets.push({
      name: planetName(rng, system.name, i),
      type,
      ring: type === 'gas' && rngChance(rng, 0.6),
      surveyed: false,
      data: PLANET_TYPES[type].data + rngInt(rng, -2, 3),
      hasRuins: rngChance(rng, 0.16),
      hasLife: type === 'garden' && rngChance(rng, 0.5),
      // Crystal worlds sometimes sing: surveying one can open the chorus event.
      sings: type === 'crystal' && rngChance(rng, 0.55),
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

/**
 * Guarantee a minimum depot network: the start plus at least two more stations
 * spread along the west→east road, so fuel planning is a decision rather than
 * a coin flip. Extra depots are placed on shuffled non-beacon systems.
 */
function ensureDepots(rng, systems, startId, beaconId) {
  const wanted = 3;
  let have = systems.filter((s) => s.station).length;
  if (have >= wanted) return;
  const candidates = rngShuffle(rng, systems.filter((s) => s.id !== startId && s.id !== beaconId && !s.station));
  // Prefer mid-chart systems first: they split the beacon road into legs.
  candidates.sort((a, b) => Math.abs(a.x - WORLD.width / 2) - Math.abs(b.x - WORLD.width / 2));
  for (const s of candidates) {
    if (have >= wanted) break;
    s.station = true;
    have += 1;
  }
}

/**
 * Build a chart from a seed. The start system is the westernmost, the Core Beacon
 * the easternmost; a depot is guaranteed at the start and the depot network is
 * topped up so a captain is never stranded by the opening draw.
 */
export function buildChart(seed) {
  const rng = makeRng(seed);
  const raw = scatterSystems(rng);
  const taken = new Set();
  const systems = raw.map((pos, i) => ({ id: i, x: pos.x, y: pos.y, name: starName(rng, taken) }));
  const routes = linkRoutes(rng, systems);
  systems.forEach((s) => stockSystem(rng, s));

  let startId = 0;
  let beaconId = 0;
  systems.forEach((s) => {
    if (s.x < systems[startId].x) startId = s.id;
    if (s.x > systems[beaconId].x) beaconId = s.id;
  });
  systems[startId].station = true;
  systems[startId].visited = true;
  systems[startId].scanned = true;
  systems[beaconId].beacon = true;
  ensureDepots(rng, systems, startId, beaconId);

  const neighbours = systems.map(() => []);
  routes.forEach((r) => {
    neighbours[r.a].push({ to: r.b, dist: r.dist });
    neighbours[r.b].push({ to: r.a, dist: r.dist });
  });
  // Neighbours sorted by distance: the panel and the autopilot both read the
  // cheapest hop first, and a stable order keeps seeded voyages reproducible.
  neighbours.forEach((list) => list.sort((a, b) => a.dist - b.dist));
  return { seed, systems, routes, neighbours, startId, beaconId };
}

/** Shortest path (by distance) between two systems, as a list of system ids. */
export function shortestPath(chart, from, to) {
  const dist = new Map([[from, 0]]);
  const prev = new Map();
  const queue = [from];
  while (queue.length > 0) {
    queue.sort((a, b) => dist.get(a) - dist.get(b));
    const cur = queue.shift();
    if (cur === to) break;
    for (const edge of chart.neighbours[cur]) {
      const next = dist.get(cur) + edge.dist;
      if (next < (dist.get(edge.to) ?? Infinity)) {
        dist.set(edge.to, next);
        prev.set(edge.to, cur);
        queue.push(edge.to);
      }
    }
  }
  if (!dist.has(to)) return null;
  const path = [to];
  while (path[0] !== from) path.unshift(prev.get(path[0]));
  return path;
}

/** Total route distance along a path of system ids (Infinity if a hop is missing). */
export function pathDistance(chart, path) {
  if (!path || path.length < 2) return 0;
  let total = 0;
  for (let i = 0; i + 1 < path.length; i += 1) {
    const edge = chart.neighbours[path[i]].find((e) => e.to === path[i + 1]);
    if (!edge) return Infinity;
    total += edge.dist;
  }
  return total;
}
