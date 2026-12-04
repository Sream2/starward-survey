// Seeded randomness (mulberry32) and the name-forge that christens stars, planets,
// derelicts and chart sectors. Every chart is grown from one seed, so a seed is a
// shareable map: hand a friend chart 7 and they fly the same stars you did.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rngInt(rng, lo, hi) {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

export function rngPick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

export function rngChance(rng, p) {
  return rng() < p;
}

/** A shuffled copy of `list` (Fisher–Yates), leaving the input untouched. */
export function rngShuffle(rng, list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const STAR_HEADS = ['Vel', 'Kor', 'Tha', 'Mir', 'Sol', 'Astra', 'Nyx', 'Orin', 'Cal', 'Zeph', 'Ilya', 'Ren', 'Osa', 'Tav', 'Lum', 'Esk', 'Vey', 'Aur', 'Kest', 'Hal'];
const STAR_TAILS = ['ara', 'is', 'on', 'ek', 'ia', 'une', 'ath', 'or', 'is Prime', ' Minor', ' Reach', ' Deep', ' Gate', ' Crown'];
const PLANET_WORDS = ['Haven', 'Bastion', 'Verdant', 'Cinder', 'Tide', 'Hollow', 'Ember', 'Frost', 'Garden', 'Anvil', 'Mirage', 'Sable', 'Ochre', 'Lumen', 'Drift', 'Thicket', 'Quartz', 'Meadow', 'Harbor', 'Cairn'];
const SHIP_WORDS = ['Meridian', 'Pilgrim', 'Lantern', 'Cartographer', 'Sparrow', 'Vigil', 'Almanac', 'Compass', 'Hearth', 'Prospector', 'Wayfarer', 'Ledger'];
const ARTIFACT_WORDS = ['Astrolabe', 'Seed Vault', 'Star Chart', 'Orrery', 'Loom', 'Bell', 'Keystone', 'Mirror', 'Anchor', 'Choir', 'Tide Gauge', 'Prism'];
const SECTOR_WORDS = ['Surveyor', 'Beaconward', 'Quiet', 'Amber', 'Outer', 'Glass', 'Long', 'First'];

export function starName(rng, taken) {
  for (let i = 0; i < 40; i += 1) {
    const name = rngPick(rng, STAR_HEADS) + rngPick(rng, STAR_TAILS);
    if (!taken.has(name)) {
      taken.add(name);
      return name;
    }
  }
  const fallback = `Survey ${rngInt(rng, 100, 999)}`;
  taken.add(fallback);
  return fallback;
}

export function planetName(rng, star, index) {
  const numerals = ['I', 'II', 'III', 'IV', 'V'];
  if (rngChance(rng, 0.45)) return `${star} ${numerals[index] ?? index + 1}`;
  return `${rngPick(rng, PLANET_WORDS)} ${numerals[index] ?? index + 1}`;
}

export function derelictName(rng) {
  return `SSV ${rngPick(rng, SHIP_WORDS)}`;
}

export function artifactName(rng) {
  return `The ${rngPick(rng, ARTIFACT_WORDS)} of ${rngPick(rng, STAR_HEADS)}${rngPick(rng, ['ara', 'is', 'on', 'ia'])}`;
}

/**
 * A sector label for a point on the chart: west/east halves crossed with a
 * surveyor's adjective, e.g. "Amber West". Pure flavour for the log and the
 * system card — it never changes a rule.
 */
export function sectorName(rng, x, width) {
  const side = x < width / 3 ? 'West' : x > (width * 2) / 3 ? 'East' : 'Mid';
  return `${rngPick(rng, SECTOR_WORDS)} ${side}`;
}
