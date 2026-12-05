// The encounter deck.
// Two families share one shape — a title, a beat of scene-setting, and
// choices whose resolutions trade fuel, hull, credits, data and sols.
// Route events interrupt a hop; survey events answer a discovery. Every
// resolution draws from the voyage's seeded stream, so a seed replays its
// luck exactly. Effects are plain patches: state.js applies them, clamps
// them, and decides whether the voyage survives them.
import { rngChance, rngInt } from './random.js';

// An effect patch with every dial at rest; choices override what they move.
function fx(patch) {
  return { fuel: 0, hull: 0, credits: 0, data: 0, sols: 0, artifact: false, ...patch };
}

function outcome(text, patch) {
  return { text, fx: fx(patch) };
}

function choice(label, resolve) {
  return { label, resolve };
}

function encounter(id, title, text, choices) {
  return { id, title, text, choices };
}

export const ROUTE_EVENTS = [
  encounter(
    'asteroids',
    'Asteroid Field',
    'A band of tumbling rock crosses the route, thick as gravel in a stream.',
    [
      choice('Push through at speed', (rng) => outcome(
        'You thread the field at full burn. The hull rings like a bell, but you are through.',
        { hull: -rngInt(rng, 6, 16) },
      )),
      choice('Detour around it', () => outcome(
        'A long, careful detour. Boring, safe, and thirsty work.',
        { fuel: -7, sols: 1 },
      )),
      choice('Weave slowly between the rocks', (rng) => (rngChance(rng, 0.55)
        ? outcome(
          'A slow, patient weave. Not a scratch — and the sensor log is full of ore readings.',
          { data: 5 },
        )
        : outcome(
          'One rock was faster than it looked. It kisses the hull and spins away.',
          { hull: -6 },
        ))),
    ],
  ),
  encounter(
    'distress',
    'Distress Signal',
    'A weak beacon pulses from a drifting freighter, repeating a call for aid.',
    [
      choice('Answer the call', (rng) => outcome(
        'You tow the freighter clear and share your charts. Her captain presses credits into your hand and will not hear a refusal.',
        { credits: rngInt(rng, 35, 60), sols: 1 },
      )),
      choice('Log it and fly on', () => outcome(
        'You log the position for the patrols and hold your course. The beacon fades astern.',
        {},
      )),
    ],
  ),
  encounter(
    'storm',
    'Solar Storm',
    'The local star shrugs off a flare. Charged particles sheet across your route.',
    [
      choice('Ride it and record everything', (rng) => outcome(
        'Instruments scream, then sing. The storm data alone is worth the scorched paint.',
        { hull: -rngInt(rng, 3, 8), data: 9 },
      )),
      choice('Shelter behind a planet', () => outcome(
        'You tuck into a planet’s magnetosphere and wait out the worst of it.',
        { sols: 1 },
      )),
    ],
  ),
  encounter(
    'pirates',
    'Pirate Hail',
    'A scarred cutter matches your vector. "Nice ship. Shame if the route got… complicated."',
    [
      choice('Pay the toll', (rng) => outcome(
        'Credits change hands. The cutter peels away with exaggerated courtesy.',
        { credits: -rngInt(rng, 20, 35) },
      )),
      choice('Run for it', (rng) => (rngChance(rng, 0.6)
        ? outcome(
          'Full burn, hard turns. Their parting shot misses; your tanks feel it more than your hull.',
          { fuel: -10 },
        )
        : outcome(
          'You outrun them, but a parting volley rakes the stern before the range opens.',
          { fuel: -8, hull: -9 },
        ))),
      choice('Stand and fight', (rng) => (rngChance(rng, 0.5)
        ? outcome(
          'Your survey lasers were never meant for this, but neither was their courage. They break off, leaving a cargo pod behind.',
          { hull: -rngInt(rng, 4, 10), credits: rngInt(rng, 40, 70) },
        )
        : outcome(
          'A short, ugly exchange. They limp away; so do you.',
          { hull: -rngInt(rng, 12, 20) },
        ))),
    ],
  ),
  encounter(
    'comet',
    'Comet Crossing',
    'A bright comet crosses ahead, tail streaming — a rare visitor on a long orbit.',
    [
      choice('Chase it for samples', (rng) => outcome(
        'You match its arc and scoop pristine ice. The lab will weep with joy.',
        { fuel: -6, data: rngInt(rng, 8, 13) },
      )),
      choice('Watch it pass', () => outcome(
        'You dim the cabin lights and watch it go. Some data, and a moment of quiet.',
        { data: 3 },
      )),
    ],
  ),
  encounter(
    'ghost-signal',
    'Ghost Signal',
    'Your comms pick up a survey ship’s hail — your own registry, your own voice, timestamped three sols from now. It is asking for a route home.',
    [
      choice('Answer and trade charts', (rng) => (rngChance(rng, 0.5)
        ? outcome(
          'The voice thanks you and sends a chart annotation in your own handwriting: a depot you had not cataloged, marked "trust this". The annotation is real.',
          { data: 12, credits: rngInt(rng, 15, 35) },
        )
        : outcome(
          'The voice repeats your words back, a half-second late, until the channel dissolves into static. The crew does not discuss it. The instruments recorded everything.',
          { data: 6, sols: 1 },
        ))),
      choice('Record it and say nothing', () => outcome(
        'You record the hail in silence and fly on. Whatever it was, it did not follow.',
        { data: 4 },
      )),
      choice('Burn away from the source', () => outcome(
        'Full burn, no reply. Some signals are lures; some are echoes. You decline to learn which.',
        { fuel: -8 },
      )),
    ],
  ),
  encounter(
    'salvage-drift',
    'Salvage Drift',
    'A slow river of cargo pods, ice chunks and one intact fuel bladder drifts across the route, leftovers of some old convoy accident.',
    [
      choice('Scoop the fuel bladder', (rng) => outcome(
        'Careful work with the grapples. The bladder is sound and nearly full.',
        { fuel: rngInt(rng, 10, 18), sols: 1 },
      )),
      choice('Tow the pods for salvage', (rng) => (rngChance(rng, 0.65)
        ? outcome(
          'Two pods hold saleable machine parts. The depot brokers will pay well for these.',
          { credits: rngInt(rng, 30, 55), sols: 1 },
        )
        : outcome(
          'The pods are empty husks and one is leaking something corrosive. You cut it loose fast.',
          { hull: -5, sols: 1 },
        ))),
      choice('Chart it for the patrols', () => outcome(
        'You log the drift’s course and mass for the salvage patrols and hold your own.',
        { data: 3 },
      )),
    ],
  ),
];

export const SURVEY_EVENTS = [
  encounter(
    'ruins',
    'Ruins Below',
    'Your survey pass finds geometry that geology never makes: streets, a plaza, a broken tower.',
    [
      choice('Land and explore', (rng) => (rngChance(rng, 0.45)
        ? outcome(
          'In a sealed vault you find something that hums when touched. The museum will pay handsomely — but it is going in the log as yours.',
          { artifact: true, sols: 1 },
        )
        : outcome(
          'Dust, silence, and a collapsed stair that nearly takes the lander with it. The scans are still priceless.',
          { data: 10, hull: -5, sols: 1 },
        ))),
      choice('Catalog from orbit', () => outcome(
        'You map every street from orbit and leave the dust undisturbed.',
        { data: 7 },
      )),
    ],
  ),
  encounter(
    'life',
    'Signs of Life',
    'The spectrograph lights up: oxygen, methane, and a rhythm in the forests that looks deliberate.',
    [
      choice('Take shore leave and document', () => outcome(
        'Two sols of careful, distant observation. The crew comes back rested; the data comes back extraordinary.',
        { data: 14, hull: 6, sols: 2 },
      )),
      choice('Quick pass, keep schedule', () => outcome(
        'A fast, respectful pass. Enough to prove it; the details will wait for a slower ship.',
        { data: 8 },
      )),
    ],
  ),
  encounter(
    'crystal-chorus',
    'Crystal Chorus',
    'The crystal forests below are ringing — every spire tuned to a different note, the whole continent humming in chords as the wind turns.',
    [
      choice('Land and record the chorus', (rng) => (rngChance(rng, 0.6)
        ? outcome(
          'The recording is unlike anything in the archive: structured, layered, and — the linguist insists — almost grammatical. A shard comes home in the sample case.',
          { data: 15, artifact: true, sols: 1 },
        )
        : outcome(
          'A spire the size of a tower shears off mid-recording and the lander scrambles clear with ringing ears and half a chorus.',
          { data: 9, hull: -6, sols: 1 },
        ))),
      choice('Listen from orbit', () => outcome(
        'From orbit the chorus is a single held note. Beautiful, and safely out of reach of falling glass.',
        { data: 8 },
      )),
    ],
  ),
  encounter(
    'derelict',
    'Derelict',
    'A silent ship tumbles slowly, her running lights long dead. Her name is still legible.',
    [
      choice('Board and salvage', (rng) => (rngChance(rng, 0.7)
        ? outcome(
          'Her tanks still hold fuel and her safe holds credits. You leave a beacon for her crew’s families.',
          { fuel: rngInt(rng, 12, 22), credits: rngInt(rng, 20, 40), sols: 1 },
        )
        : outcome(
          'A trapped compartment vents as you cut in. You get out with a scorched suit and little else.',
          { hull: -8, sols: 1 },
        ))),
      choice('Mark and move on', () => outcome(
        'You chart her position, say the words, and fly on.',
        { data: 2 },
      )),
    ],
  ),
  encounter(
    'anomaly',
    'Anomaly',
    'Something out here bends your instruments’ needles in ways the manual calls impossible.',
    [
      choice('Move closer and measure', (rng) => (rngChance(rng, 0.6)
        ? outcome(
          'The readings rewrite a chapter of physics. The ship hums strangely for an hour afterwards.',
          { data: 16 },
        )
        : outcome(
          'A pulse of something rolls through the ship. Systems reboot; the data is half-garbled and half miraculous.',
          { data: 8, hull: -7 },
        ))),
      choice('Keep a respectful distance', () => outcome(
        'You take the long-range readings and let the mystery keep its dignity.',
        { data: 5 },
      )),
    ],
  ),
];
