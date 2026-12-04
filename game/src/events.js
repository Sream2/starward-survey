// The encounter deck: things that happen on a route or over a planet. Each event
// offers choices whose outcomes move fuel, hull, credits, data or time — so a
// discovery changes the next move instead of just decorating the log.
// Revision notes: two new route encounters (a ghost signal that may be a trap or
// a gift, and a salvage drift) and a crystal-chorus survey event for the new
// crystal worlds. Every outcome still resolves through the seeded rng.
import { rngChance, rngInt } from './random.js';

function fx(patch) {
  return { fuel: 0, hull: 0, credits: 0, data: 0, sols: 0, artifact: false, ...patch };
}

export const ROUTE_EVENTS = [
  {
    id: 'asteroids',
    title: 'Asteroid Field',
    text: 'A band of tumbling rock crosses the route, thick as gravel in a stream.',
    choices: [
      {
        label: 'Push through at speed',
        resolve: (rng) => ({ text: 'You thread the field at full burn. The hull rings like a bell, but you are through.', fx: fx({ hull: -rngInt(rng, 6, 16) }) }),
      },
      {
        label: 'Detour around it',
        resolve: () => ({ text: 'A long, careful detour. Boring, safe, and thirsty work.', fx: fx({ fuel: -7, sols: 1 }) }),
      },
      {
        label: 'Weave slowly between the rocks',
        resolve: (rng) => (rngChance(rng, 0.55)
          ? { text: 'A slow, patient weave. Not a scratch — and the sensor log is full of ore readings.', fx: fx({ data: 5 }) }
          : { text: 'One rock was faster than it looked. It kisses the hull and spins away.', fx: fx({ hull: -6 }) }),
      },
    ],
  },
  {
    id: 'distress',
    title: 'Distress Signal',
    text: 'A weak beacon pulses from a drifting freighter, repeating a call for aid.',
    choices: [
      {
        label: 'Answer the call',
        resolve: (rng) => ({ text: 'You tow the freighter clear and share your charts. Her captain presses credits into your hand and will not hear a refusal.', fx: fx({ credits: rngInt(rng, 25, 45), sols: 1 }) }),
      },
      {
        label: 'Log it and fly on',
        resolve: () => ({ text: 'You log the position for the patrols and hold your course. The beacon fades astern.', fx: fx({}) }),
      },
    ],
  },
  {
    id: 'storm',
    title: 'Solar Storm',
    text: 'The local star shrugs off a flare. Charged particles sheet across your route.',
    choices: [
      {
        label: 'Ride it and record everything',
        resolve: (rng) => ({ text: 'Instruments scream, then sing. The storm data alone is worth the scorched paint.', fx: fx({ hull: -rngInt(rng, 3, 8), data: 9 }) }),
      },
      {
        label: 'Shelter behind a planet',
        resolve: () => ({ text: 'You tuck into a planet’s magnetosphere and wait out the worst of it.', fx: fx({ sols: 1 }) }),
      },
    ],
  },
  {
    id: 'pirates',
    title: 'Pirate Hail',
    text: 'A scarred cutter matches your vector. "Nice ship. Shame if the route got… complicated."',
    choices: [
      {
        label: 'Pay the toll',
        resolve: (rng) => ({ text: 'Credits change hands. The cutter peels away with exaggerated courtesy.', fx: fx({ credits: -rngInt(rng, 20, 35) }) }),
      },
      {
        label: 'Run for it',
        resolve: (rng) => (rngChance(rng, 0.6)
          ? { text: 'Full burn, hard turns. Their parting shot misses; your tanks feel it more than your hull.', fx: fx({ fuel: -10 }) }
          : { text: 'You outrun them, but a parting volley rakes the stern before the range opens.', fx: fx({ fuel: -8, hull: -9 }) }),
      },
      {
        label: 'Stand and fight',
        resolve: (rng) => (rngChance(rng, 0.5)
          ? { text: 'Your survey lasers were never meant for this, but neither was their courage. They break off, leaving a cargo pod behind.', fx: fx({ hull: -rngInt(rng, 4, 10), credits: rngInt(rng, 30, 55) }) }
          : { text: 'A short, ugly exchange. They limp away; so do you.', fx: fx({ hull: -rngInt(rng, 12, 20) }) }),
      },
    ],
  },
  {
    id: 'comet',
    title: 'Comet Crossing',
    text: 'A bright comet crosses ahead, tail streaming — a rare visitor on a long orbit.',
    choices: [
      {
        label: 'Chase it for samples',
        resolve: (rng) => ({ text: 'You match its arc and scoop pristine ice. The lab will weep with joy.', fx: fx({ fuel: -6, data: rngInt(rng, 8, 13) }) }),
      },
      {
        label: 'Watch it pass',
        resolve: () => ({ text: 'You dim the cabin lights and watch it go. Some data, and a moment of quiet.', fx: fx({ data: 3 }) }),
      },
    ],
  },
  {
    id: 'ghost-signal',
    title: 'Ghost Signal',
    text: 'Your comms pick up a survey ship’s hail — your own registry, your own voice, timestamped three sols from now. It is asking for a route home.',
    choices: [
      {
        label: 'Answer and trade charts',
        resolve: (rng) => (rngChance(rng, 0.5)
          ? { text: 'The voice thanks you and sends a chart annotation in your own handwriting: a depot you had not cataloged, marked "trust this". The annotation is real.', fx: fx({ data: 12, credits: rngInt(rng, 10, 25) }) }
          : { text: 'The voice repeats your words back, a half-second late, until the channel dissolves into static. The crew does not discuss it. The instruments recorded everything.', fx: fx({ data: 6, sols: 1 }) }),
      },
      {
        label: 'Record it and say nothing',
        resolve: () => ({ text: 'You record the hail in silence and fly on. Whatever it was, it did not follow.', fx: fx({ data: 4 }) }),
      },
      {
        label: 'Burn away from the source',
        resolve: () => ({ text: 'Full burn, no reply. Some signals are lures; some are echoes. You decline to learn which.', fx: fx({ fuel: -8 }) }),
      },
    ],
  },
  {
    id: 'salvage-drift',
    title: 'Salvage Drift',
    text: 'A slow river of cargo pods, ice chunks and one intact fuel bladder drifts across the route, leftovers of some old convoy accident.',
    choices: [
      {
        label: 'Scoop the fuel bladder',
        resolve: (rng) => ({ text: 'Careful work with the grapples. The bladder is sound and nearly full.', fx: fx({ fuel: rngInt(rng, 10, 18), sols: 1 }) }),
      },
      {
        label: 'Tow the pods for salvage',
        resolve: (rng) => (rngChance(rng, 0.65)
          ? { text: 'Two pods hold saleable machine parts. The depot brokers will pay well for these.', fx: fx({ credits: rngInt(rng, 20, 40), sols: 1 }) }
          : { text: 'The pods are empty husks and one is leaking something corrosive. You cut it loose fast.', fx: fx({ hull: -5, sols: 1 }) }),
      },
      {
        label: 'Chart it for the patrols',
        resolve: () => ({ text: 'You log the drift’s course and mass for the salvage patrols and hold your own.', fx: fx({ data: 3 }) }),
      },
    ],
  },
];

export const SURVEY_EVENTS = [
  {
    id: 'ruins',
    title: 'Ruins Below',
    text: 'Your survey pass finds geometry that geology never makes: streets, a plaza, a broken tower.',
    choices: [
      {
        label: 'Land and explore',
        resolve: (rng) => (rngChance(rng, 0.45)
          ? { text: 'In a sealed vault you find something that hums when touched. The museum will pay handsomely — but it is going in the log as yours.', fx: fx({ artifact: true, sols: 1 }) }
          : { text: 'Dust, silence, and a collapsed stair that nearly takes the lander with it. The scans are still priceless.', fx: fx({ data: 10, hull: -5, sols: 1 }) }),
      },
      {
        label: 'Catalog from orbit',
        resolve: () => ({ text: 'You map every street from orbit and leave the dust undisturbed.', fx: fx({ data: 7 }) }),
      },
    ],
  },
  {
    id: 'life',
    title: 'Signs of Life',
    text: 'The spectrograph lights up: oxygen, methane, and a rhythm in the forests that looks deliberate.',
    choices: [
      {
        label: 'Take shore leave and document',
        resolve: () => ({ text: 'Two sols of careful, distant observation. The crew comes back rested; the data comes back extraordinary.', fx: fx({ data: 14, hull: 6, sols: 2 }) }),
      },
      {
        label: 'Quick pass, keep schedule',
        resolve: () => ({ text: 'A fast, respectful pass. Enough to prove it; the details will wait for a slower ship.', fx: fx({ data: 8 }) }),
      },
    ],
  },
  {
    id: 'crystal-chorus',
    title: 'Crystal Chorus',
    text: 'The crystal forests below are ringing — every spire tuned to a different note, the whole continent humming in chords as the wind turns.',
    choices: [
      {
        label: 'Land and record the chorus',
        resolve: (rng) => (rngChance(rng, 0.6)
          ? { text: 'The recording is unlike anything in the archive: structured, layered, and — the linguist insists — almost grammatical. A shard comes home in the sample case.', fx: fx({ data: 15, artifact: true, sols: 1 }) }
          : { text: 'A spire the size of a tower shears off mid-recording and the lander scrambles clear with ringing ears and half a chorus.', fx: fx({ data: 9, hull: -6, sols: 1 }) }),
      },
      {
        label: 'Listen from orbit',
        resolve: () => ({ text: 'From orbit the chorus is a single held note. Beautiful, and safely out of reach of falling glass.', fx: fx({ data: 8 }) }),
      },
    ],
  },
  {
    id: 'derelict',
    title: 'Derelict',
    text: 'A silent ship tumbles slowly, her running lights long dead. Her name is still legible.',
    choices: [
      {
        label: 'Board and salvage',
        resolve: (rng) => (rngChance(rng, 0.7)
          ? { text: 'Her tanks still hold fuel and her safe holds credits. You leave a beacon for her crew’s families.', fx: fx({ fuel: rngInt(rng, 12, 22), credits: rngInt(rng, 15, 30), sols: 1 }) }
          : { text: 'A trapped compartment vents as you cut in. You get out with a scorched suit and little else.', fx: fx({ hull: -8, sols: 1 }) }),
      },
      {
        label: 'Mark and move on',
        resolve: () => ({ text: 'You chart her position, say the words, and fly on.', fx: fx({ data: 2 }) }),
      },
    ],
  },
  {
    id: 'anomaly',
    title: 'Anomaly',
    text: 'Something out here bends your instruments’ needles in ways the manual calls impossible.',
    choices: [
      {
        label: 'Move closer and measure',
        resolve: (rng) => (rngChance(rng, 0.6)
          ? { text: 'The readings rewrite a chapter of physics. The ship hums strangely for an hour afterwards.', fx: fx({ data: 16 }) }
          : { text: 'A pulse of something rolls through the ship. Systems reboot; the data is half-garbled and half miraculous.', fx: fx({ data: 8, hull: -7 }) }),
      },
      {
        label: 'Keep a respectful distance',
        resolve: () => ({ text: 'You take the long-range readings and let the mystery keep its dignity.', fx: fx({ data: 5 }) }),
      },
    ],
  },
];
