// STARWARD SURVEY — the balance sheet.
// Every number the rules consult lives in this one module: chart geometry,
// the ship's starting outfit, depot prices, the three charter modes, the
// survey-streak ladder and the scoring table. state.js holds the logic;
// this file holds the tuning, so a rebalance never rewrites a rule.

// --- The survey region -------------------------------------------------------
// World units are abstract chart units; routes are priced per 100 of them.
export const WORLD = {
  width: 1680,
  height: 1050,
  systemCount: 17,
  minSeparation: 210,
};

// --- The ship at departure ---------------------------------------------------
export const SHIP = {
  startFuel: 72,
  tankBase: 100,
  hullMax: 100,
  startCredits: 60,
  fuelPer100: 4.6, // fuel burned per 100 units of route, before drive mods
  solsPer100: 0.55, // sols per 100 units of route (rounded up, at least 1)
};

// --- Depot price list (credits) ----------------------------------------------
// Priced against a typical voyage's income (start 60cr plus two to four
// paying encounters): one refit is reachable mid-voyage, two on a lucky
// run, so the shop is a real decision instead of scenery.
export const PRICES = {
  fuelPerUnit: 1,
  repairPerPoint: 1,
  tankUpgrade: 85,
  driveUpgrade: 95,
  scannerUpgrade: 60,
  platingUpgrade: 80,
};

function fitting(name, blurb, price) {
  return { name, blurb, price };
}

// The four refits a depot can bolt on. Insertion order is the shop order.
export const UPGRADES = {
  tank: fitting('Long-Haul Tank', '+40 fuel capacity', PRICES.tankUpgrade),
  drive: fitting('Ion-Weave Drive', '−20% fuel burn', PRICES.driveUpgrade),
  scanner: fitting('Deep Scanner', 'Neighbouring systems revealed', PRICES.scannerUpgrade),
  plating: fitting('Ceramic Plating', '+30 hull, repairs half price', PRICES.platingUpgrade),
};

function charter(label, blurb, sols, hazardChance, startFuelBonus, scoreScale) {
  return { label, blurb, sols, hazardChance, startFuelBonus, scoreScale };
}

// Difficulty charters: clock length, encounter odds, departure fuel, score weight.
export const MODES = {
  cadet: charter('Cadet', 'A forgiving first survey. Generous clock, gentle space.', 64, 0.22, 20, 0.8),
  surveyor: charter('Surveyor', 'The standard charter. Fuel and time both bite.', 48, 0.34, 0, 1),
  deepblack: charter('Deep Black', 'Thin margins, hostile dark. For captains who chart their own luck.', 38, 0.46, -10, 1.35),
};

// Survey streak: back-to-back planet surveys in one system chain together.
// Every link after the first adds bonus data (capped), rewarding a captain
// who finishes a system instead of skimming it. A hop breaks the chain.
export const STREAK = {
  bonusPerLink: 2,
  maxBonus: 6,
};

// --- Scoring -----------------------------------------------------------------
export const SCORE = {
  perData: 10,
  perSystemCataloged: 60,
  perArtifact: 220,
  beaconBonus: 500,
  perFuelLeft: 2,
  perHullLeft: 1,
  perSolLeft: 6,
};

// Letter grades, best first; the first threshold the final score clears wins.
export const GRADES = [
  { grade: 'S', min: 2600 },
  { grade: 'A', min: 2000 },
  { grade: 'B', min: 1400 },
  { grade: 'C', min: 800 },
  { grade: 'D', min: 0 },
];
