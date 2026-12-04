// Seeded chance and the name-forge.
// All randomness in the game flows from mulberry32 streams seeded by the
// chart number, so a seed is a shareable map: chart 7 is chart 7 for
// everyone who flies it. The word banks below christen stars, worlds,
// derelicts, artifacts and chart sectors.

export function makeRng(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) | 0;
    let mix = Math.imul(state ^ (state >>> 15), 1 | state);
    mix = (mix + Math.imul(mix ^ (mix >>> 7), 61 | mix)) ^ mix;
    return ((mix ^ (mix >>> 14)) >>> 0) / 4294967296;
  };
}

// Inclusive integer draw between lo and hi.
export function rngInt(rng, lo, hi) {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

export function rngPick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

export function rngChance(rng, p) {
  return rng() < p;
}

// Fisher–Yates on a copy; the caller's array is never disturbed.
export function rngShuffle(rng, list) {
  const deck = list.slice();
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const held = deck[i];
    deck[i] = deck[j];
    deck[j] = held;
  }
  return deck;
}

// Word banks, packed as pipe-joined strings and unpacked once at load.
const bank = (joined) => joined.split('|');

const STAR_HEADS = bank('Vel|Kor|Tha|Mir|Sol|Astra|Nyx|Orin|Cal|Zeph|Ilya|Ren|Osa|Tav|Lum|Esk|Vey|Aur|Kest|Hal');
const STAR_TAILS = bank('ara|is|on|ek|ia|une|ath|or|is Prime| Minor| Reach| Deep| Gate| Crown');
const PLANET_WORDS = bank('Haven|Bastion|Verdant|Cinder|Tide|Hollow|Ember|Frost|Garden|Anvil|Mirage|Sable|Ochre|Lumen|Drift|Thicket|Quartz|Meadow|Harbor|Cairn');
const SHIP_WORDS = bank('Meridian|Pilgrim|Lantern|Cartographer|Sparrow|Vigil|Almanac|Compass|Hearth|Prospector|Wayfarer|Ledger');
const ARTIFACT_WORDS = bank('Astrolabe|Seed Vault|Star Chart|Orrery|Loom|Bell|Keystone|Mirror|Anchor|Choir|Tide Gauge|Prism');
const SECTOR_WORDS = bank('Surveyor|Beaconward|Quiet|Amber|Outer|Glass|Long|First');
const ARTIFACT_TAILS = bank('ara|is|on|ia');
const NUMERALS = bank('I|II|III|IV|V');

// A fresh star name, unique against `taken` (which it joins). Forty tries
// at a head+tail pairing, then a numbered fallback so naming never stalls.
export function starName(rng, taken) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const candidate = rngPick(rng, STAR_HEADS) + rngPick(rng, STAR_TAILS);
    if (!taken.has(candidate)) {
      taken.add(candidate);
      return candidate;
    }
  }
  const numbered = `Survey ${rngInt(rng, 100, 999)}`;
  taken.add(numbered);
  return numbered;
}

// Worlds carry their star's name nearly half the time, else a quality word.
export function planetName(rng, star, index) {
  const numeral = NUMERALS[index] ?? String(index + 1);
  if (rngChance(rng, 0.45)) return `${star} ${numeral}`;
  return `${rngPick(rng, PLANET_WORDS)} ${numeral}`;
}

export function derelictName(rng) {
  return `SSV ${rngPick(rng, SHIP_WORDS)}`;
}

export function artifactName(rng) {
  const relic = rngPick(rng, ARTIFACT_WORDS);
  const origin = rngPick(rng, STAR_HEADS) + rngPick(rng, ARTIFACT_TAILS);
  return `The ${relic} of ${origin}`;
}

// Flavour geography for the log and the system card: an adjective crossed
// with the chart third the system sits in, e.g. "Amber West". No rule
// reads it; it exists so the log can say where a discovery happened.
export function sectorName(rng, x, width) {
  const third = x < width / 3 ? 'West' : x > (width * 2) / 3 ? 'East' : 'Mid';
  return `${rngPick(rng, SECTOR_WORDS)} ${third}`;
}
