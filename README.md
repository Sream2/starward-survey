# STARWARD SURVEY

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/Sream2/starward-survey/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/Sream2/starward-survey/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

**STARWARD SURVEY** is a space exploration game about route decisions under
pressure. You captain a survey ship on a procedural star chart — **17
systems, 40+ worlds, 12 kinds of encounter, 4 depot refits, 3 charters** —
and every hop burns fuel and sols while the charter clock runs down. Scan
systems, chain survey streaks, board derelicts, answer ghost signals, fit a
Deep Scanner and watch the dark chart light up — then reach the **Core
Beacon** before time, fuel or hull gives out, and bring back a ship's log
worth reading.

**At a glance**

- **Explore:** 17 seeded systems (shareable chart numbers), each with 1–4
  worlds — garden, crystal, gas, ice, lava, desert, rocky, ocean — plus
  ruins, biosignatures, derelicts and anomalies to investigate.
- **Decide:** routes are priced in fuel and sols before you commit; survey
  streaks reward finishing a system; encounters (pirates, solar storms,
  crystal choruses, a hail in your own voice from three sols in the future)
  trade hull, fuel, credits, data and time.
- **Progress:** depots sell fuel and repairs and fit four refits — Long-Haul
  Tank, Ion-Weave Drive, Deep Scanner, Ceramic Plating — priced so a good
  voyage actually earns them.
- **Finish:** reach the Core Beacon for an S–D grade scored on data,
  systems cataloged, artifacts and what you brought home unused. Three
  charters: Cadet (64 sols), Surveyor (48), Deep Black (38, score ×1.35).

## Run it

Play in the browser (fully offline, no build step):

```sh
node serve.ts              # serves game/ at http://localhost:8080
```

make.fun hand-in (copies `game/` + `screenshots/` to the output dir and writes
`dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Logic tests:

```sh
node --test
```

## How a voyage works

- **The chart.** 17 star systems strung together by routes, grown from a seed —
  the same seed always grows the same chart, so a chart number is shareable.
  Your home port sits at the west edge; the **Core Beacon** glows at the east.
- **Routes are decisions.** Each hop costs fuel by distance and sols by time.
  The course card shows both before you commit, and the dashed gold line is the
  course you are about to fly. A shortcut through empty systems can strand you;
  a detour past a depot can save the voyage.
- **Discoveries change the next move.** Scan a system to reveal its planets,
  survey them for data, board derelicts, chase anomalies, explore ruins.
  Consecutive surveys inside one system build a **streak** that pays bonus
  data, so finishing a system beats skimming it. Crystal worlds sometimes
  sing — survey one and the chorus may answer. En route, asteroid fields,
  solar storms, pirates, distress calls, comets, ghost signals and salvage
  drifts force choices whose outcomes move fuel, hull, credits and time.
- **Depots matter.** Stations sell fuel and repairs and fit upgrades: a bigger
  tank, an efficient drive, a deep scanner that reveals neighbouring systems,
  ceramic plating. Every chart guarantees a depot network of at least three
  stations. Credits come from salvage, rescues and standoffs.
- **The log is the score's story.** Every catalog, survey, artifact and close
  call is written into the ship's log with its sol stamp.

### Win, lose, score

- **Win:** reach the Core Beacon. **Lose:** hull breach, charter clock expired,
  or stranded with dry tanks and no depot in reach.
- **Score:** survey data, systems cataloged and artifacts recovered, plus — on a
  win — bonuses for fuel, hull and sols left in hand. Grades run S to D.
- **Modes:** Cadet (64 sols, gentle space), Surveyor (48 sols, the standard
  charter), Deep Black (38 sols, hostile dark, score ×1.35).

## Controls

- **Click** a neighbouring system (or a route in the panel) to plot a course;
  **Enter** or double-click engages the drive. **← →** cycles routes.
  On touch screens, tap to plot and tap again to fly.
- **S** scans the current system; **1–4** survey its planets.
- **F** buys fuel, **R** repairs — at a depot. **M** mutes. Everything is also a button.

## How it's built

The game is plain static files — one HTML page and eleven ES modules, no build
step, no network requests, no audio files (the ship's sounds are synthesized
with WebAudio). The rules are pure logic with no DOM in sight, which is what
lets the test suite fly whole voyages headlessly.

- `game/index.html` — the page: layout, console styling, HUD panels, log, modals.
- `game/src/config.js` — the balance sheet: chart size, tanks, prices, the
  three charters, the streak ladder and the scoring table.
- `game/src/random.js` — seeded randomness (mulberry32) and the name-forge for
  stars, worlds, derelicts, artifacts and chart sectors.
- `game/src/world.js` — chart generation in four passes: scatter, routes (a
  spanning tree plus shortcuts, so the beacon is always reachable), stocking
  (worlds including crystal worlds, sites, sector labels) and the guaranteed
  depot network.
- `game/src/events.js` — the encounter deck: route hazards (asteroids,
  distress calls, storms, pirates, comets, ghost signals, salvage drifts) and
  survey discoveries (ruins, life-signs, the crystal chorus, derelicts,
  anomalies), each with choices whose outcomes move the ship's resources.
- `game/src/state.js` — the voyage rules: travel, scanning, surveying with
  streaks, docking, encounters, win/lose and scoring. Pure logic, no DOM.
- `game/src/render.js` — the canvas chart: parallax starfield, nebulae,
  routes, orbiting worlds with crystal sparkles, sector labels, scan pulses
  and the ship with its thrust flame and drift.
- `game/src/input.js` — mouse, touch and keyboard, funnelled into one set of
  intent hooks.
- `game/src/audio.js` — WebAudio ship sounds: engine hum, scan ping, discovery
  chime, a survey motif that climbs with the streak, and the mute switch.
- `game/src/shots.js` — screenshot scenes (`?shot=survey|title|discovery|end&seed=N`)
  staged by an autopilot that plays the real rules.
- `game/src/main.js` — the wiring: frame loop, console panels, ship's log,
  discovery banner, encounter/title/end modals.
- `main.ts` — the make.fun hand-in program; `vendor/makefun-game.ts` is the
  kit's library, unchanged. `serve.ts` serves the game locally.
- `game.test.mjs` — 18 logic tests: chart connectivity and determinism, the
  depot economy, encounters, whole autopilot voyages, the beacon win, the
  survey streak, crystal worlds and the guaranteed depot network.

---

<sub>Entered on [make.fun](https://make.fun/?ref=ab7ntqk4&utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
