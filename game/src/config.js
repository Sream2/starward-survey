// STARWARD SURVEY — tuning constants: the mission clock, the ship's tanks, prices,
// the three difficulty modes, and the survey-streak bonus. Everything the rules in
// state.js read lives here, so balance changes never touch logic.
export const WORLD = {
  width: 1680,
  height: 1050,
  systemCount: 17,
  minSeparation: 210,
};

export const SHIP = {
  startFuel: 72,
  tankBase: 100,
  hullMax: 100,
  startCredits: 60,
  // Fuel burned per 100 world units of route length, before drive upgrades.
  fuelPer100: 4.6,
  // Sols a hop takes per 100 world units (rounded up, minimum 1).
  solsPer100: 0.55,
};

export const PRICES = {
  fuelPerUnit: 1, // credits per fuel unit at a station
  repairPerPoint: 1, // credits per hull point
  tankUpgrade: 120, // +40 max fuel
  driveUpgrade: 150, // -20% fuel burn
  scannerUpgrade: 100, // neighbours' contents shown without visiting
  platingUpgrade: 130, // +30 max hull, repairs half price
};

export const UPGRADES = {
  tank: { name: 'Long-Haul Tank', blurb: '+40 fuel capacity', price: PRICES.tankUpgrade },
  drive: { name: 'Ion-Weave Drive', blurb: '−20% fuel burn', price: PRICES.driveUpgrade },
  scanner: { name: 'Deep Scanner', blurb: 'Neighbouring systems revealed', price: PRICES.scannerUpgrade },
  plating: { name: 'Ceramic Plating', blurb: '+30 hull, repairs half price', price: PRICES.platingUpgrade },
};

export const MODES = {
  cadet: {
    label: 'Cadet',
    blurb: 'A forgiving first survey. Generous clock, gentle space.',
    sols: 64,
    hazardChance: 0.22,
    startFuelBonus: 20,
    scoreScale: 0.8,
  },
  surveyor: {
    label: 'Surveyor',
    blurb: 'The standard charter. Fuel and time both bite.',
    sols: 48,
    hazardChance: 0.34,
    startFuelBonus: 0,
    scoreScale: 1,
  },
  deepblack: {
    label: 'Deep Black',
    blurb: 'Thin margins, hostile dark. For captains who chart their own luck.',
    sols: 38,
    hazardChance: 0.46,
    startFuelBonus: -10,
    scoreScale: 1.35,
  },
};

// Survey streak: consecutive planet surveys inside one system build a chain.
// Each link past the first pays bonus data, so finishing a system beats
// skimming one planet and jumping. Travelling breaks the chain.
export const STREAK = {
  bonusPerLink: 2, // extra data per streak link beyond the first survey
  maxBonus: 6, // the chain bonus never exceeds this on a single survey
};

export const SCORE = {
  perData: 10,
  perSystemCataloged: 60,
  perArtifact: 220,
  beaconBonus: 500,
  perFuelLeft: 2,
  perHullLeft: 1,
  perSolLeft: 6,
};

// Grade thresholds on the final score (after the mode's scoreScale).
export const GRADES = [
  { grade: 'S', min: 2600 },
  { grade: 'A', min: 2000 },
  { grade: 'B', min: 1400 },
  { grade: 'C', min: 800 },
  { grade: 'D', min: 0 },
];
