// Species catalog: every animal and plant, their food-web tags, life-cycle
// parameters and terminal art. Times are in sim-days; DAY = sim-seconds per day.

export const DAY = 300; // one in-world day passes every 5 real minutes at 1x

// ---------------------------------------------------------------------------
// animals
//   zone: 'aqua' | 'terra'      layer: 'water'|'bed'|'ground'|'air'|'soil'|'surfacewater'
//   size: 0 tiny .. 4 huge      band: vertical range [top,bottom] in zone units 0..1
//   diet: detritus kinds ('detritus' = any), plant tags, or prey tags
//   tags: what this animal *is* (used by predators' diet)
//   metabD: energy burned per day  nut: energy given to whoever eats it
//   repro: { cdD, minF (energy fraction), cost (fraction), litter, cap, spawns?, inWater? }
//   meta: { to, atD, msg } metamorphosis
// ---------------------------------------------------------------------------
const A = (o) => ({
  kind: 'animal',
  size: 1,
  band: [0.1, 0.95],
  speed: 3,
  sense: 14,
  flee: 8,
  eMax: 30,
  metabD: 10,
  nut: 10,
  bite: 5,
  adultD: 1,
  lifeD: 8,
  diet: [],
  tags: [],
  flags: {},
  repro: { cdD: 1, minF: 0.62, cost: 0.28, litter: [1, 3], cap: 12 },
  ...o,
});

export const SPECIES = {
  // ---- aquarium ----
  shrimp: A({
    name: 'Cherry shrimp', zone: 'aqua', layer: 'bed', size: 0, color: [255, 120, 110],
    art: { j: ',', a: '🦐' }, diet: ['detritus', 'algae'], tags: ['shrimp', 'tinyaqua'],
    speed: 2, sense: 9, flee: 6, eMax: 18, metabD: 7, nut: 8, bite: 3, adultD: 0.8, lifeD: 6,
    repro: { cdD: 0.9, minF: 0.6, cost: 0.25, litter: [2, 4], cap: 26 },
    blurb: 'Tireless little janitor of the tank floor.',
  }),
  snail: A({
    name: 'Ramshorn snail', zone: 'aqua', layer: 'bed', size: 0, color: [214, 168, 96],
    art: { j: '.', a: '🐌' }, diet: ['detritus', 'algae'], tags: ['snail', 'tinyaqua'],
    speed: 0.5, sense: 7, flee: 3, eMax: 24, metabD: 4, nut: 10, bite: 3, adultD: 2, lifeD: 15,
    repro: { cdD: 2, minF: 0.65, cost: 0.3, litter: [1, 3], cap: 10 },
    blurb: 'Slowly mows the algae, rasp by rasp.',
  }),
  tetra: A({
    name: 'Neon tetra', zone: 'aqua', layer: 'water', size: 1, color: [90, 220, 255],
    band: [0.12, 0.7], art: { j: '·', a: '><>' }, diet: ['flake', 'larva', 'algae'],
    tags: ['fish', 'smallfish'], speed: 5.5, sense: 15, flee: 13,
    eMax: 36, metabD: 14, nut: 14, bite: 4, adultD: 2, lifeD: 12,
    repro: { cdD: 1.3, minF: 0.66, cost: 0.3, litter: [2, 4], cap: 22 },
    flags: { school: true }, blurb: 'Flashes electric blue; safety in numbers.',
  }),
  guppy: A({
    name: 'Guppy', zone: 'aqua', layer: 'water', size: 1, color: [255, 176, 66],
    band: [0.08, 0.6], art: { j: '·', a: '(o>' }, diet: ['flake', 'algae', 'larva'],
    tags: ['fish', 'smallfish'], speed: 4.8, sense: 13, flee: 12,
    eMax: 34, metabD: 13, nut: 13, bite: 4, adultD: 1.6, lifeD: 10,
    repro: { cdD: 1.1, minF: 0.64, cost: 0.28, litter: [2, 5], cap: 20 },
    blurb: 'Cheerful livebearer with a painter’s tail.',
  }),
  angelfish: A({
    name: 'Angelfish', zone: 'aqua', layer: 'water', size: 2, color: [228, 228, 240],
    band: [0.18, 0.62], art: { j: '∙', a: '🐠' }, diet: ['flake', 'shrimp', 'larva'],
    tags: ['fish'], speed: 5, sense: 18, flee: 12,
    eMax: 70, metabD: 20, nut: 30, bite: 6, adultD: 4, lifeD: 25,
    repro: { cdD: 3, minF: 0.7, cost: 0.3, litter: [1, 2], cap: 4 },
    blurb: 'Regal, patient, and not to be trusted near shrimp.',
  }),
  catfish: A({
    name: 'Bronze catfish', zone: 'aqua', layer: 'bed', size: 2, color: [180, 150, 110],
    art: { j: '∙', a: '≡≡ò>', aL: '<ò≡≡' }, diet: ['detritus', 'algae'],
    tags: ['fish'], speed: 3, sense: 12, flee: 7,
    eMax: 80, metabD: 14, nut: 34, bite: 5, adultD: 5, lifeD: 30,
    repro: { cdD: 4, minF: 0.7, cost: 0.3, litter: [1, 2], cap: 3 },
    blurb: 'Whiskers first, vacuuming the riverbed.',
  }),
  pike: A({
    name: 'Pike', zone: 'aqua', layer: 'water', size: 4, color: [140, 190, 120],
    band: [0.2, 0.8], art: { j: '>-', a: '><(((((º>' }, diet: ['smallfish', 'fish', 'amphib', 'tadpole'],
    tags: ['bigfish'], speed: 7, sense: 26, flee: 0,
    eMax: 170, metabD: 26, nut: 80, bite: 10, adultD: 8, lifeD: 60,
    repro: { cdD: 30, minF: 0.95, cost: 0.4, litter: [1, 1], cap: 1 },
    flags: { immigrant: true }, blurb: 'The long shadow every small fish dreads.',
  }),
  tadpole: A({
    name: 'Tadpole', zone: 'aqua', layer: 'water', size: 0, color: [110, 120, 90],
    band: [0.3, 0.95], art: { j: 'ᵒ', a: 'o~', aL: '~o' }, diet: ['algae', 'detritus'],
    tags: ['tadpole', 'tinyaqua'], speed: 2.6, sense: 10, flee: 7,
    eMax: 20, metabD: 9, nut: 9, bite: 3, adultD: 1, lifeD: 4,
    repro: { cdD: 99, minF: 2, cost: 0, litter: [0, 0], cap: 12 },
    meta: { to: 'frog', atD: 1.6, msg: 'A tadpole grew legs and hopped ashore! 🐸' },
    blurb: 'All tail and appetite; a frog in the making.',
  }),
  nymph: A({
    name: 'Dragonfly nymph', zone: 'aqua', layer: 'bed', size: 1, color: [130, 150, 100],
    art: { j: '.', a: 'ξ' }, diet: ['larva', 'detritus'],
    tags: ['nymph'], speed: 3.2, sense: 12, flee: 6,
    eMax: 26, metabD: 10, nut: 11, bite: 4, adultD: 1, lifeD: 4,
    repro: { cdD: 99, minF: 2, cost: 0, litter: [0, 0], cap: 8 },
    meta: { to: 'dragonfly', atD: 2.1, msg: 'A nymph climbed a stem and unfolded wings — a dragonfly!' },
    blurb: 'An armored ambusher, dreaming of air.',
  }),
  mosqlarva: A({
    name: 'Mosquito larva', zone: 'aqua', layer: 'water', size: 0, color: [190, 190, 170],
    band: [0.02, 0.16], art: { j: ',', a: '~' }, diet: ['detritus', 'algae'],
    tags: ['larva', 'tinyaqua'], speed: 1.6, sense: 8, flee: 5,
    eMax: 12, metabD: 6, nut: 5, bite: 2, adultD: 0.4, lifeD: 2,
    repro: { cdD: 99, minF: 2, cost: 0, litter: [0, 0], cap: 24 },
    meta: { to: 'mosquito', atD: 0.9, msg: null },
    blurb: 'Wriggles by the surface, breathing through a snorkel.',
  }),

  // ---- terrarium ----
  springtail: A({
    name: 'Springtail', zone: 'terra', layer: 'ground', size: 0, color: [200, 200, 190],
    art: { j: '.', a: '·' }, diet: ['detritus'], tags: ['tinybug'],
    speed: 1.6, sense: 8, flee: 4, eMax: 10, metabD: 5, nut: 4, bite: 2, adultD: 0.4, lifeD: 2,
    repro: { cdD: 0.5, minF: 0.55, cost: 0.22, litter: [2, 5], cap: 34 },
    blurb: 'Nearly invisible, utterly essential.',
  }),
  ant: A({
    name: 'Garden ant', zone: 'terra', layer: 'ground', size: 0, color: [120, 70, 50],
    art: { j: '.', a: '∙' }, diet: ['detritus', 'berry'], tags: ['tinybug', 'insect'],
    speed: 4, sense: 11, flee: 5, eMax: 14, metabD: 7, nut: 5, bite: 3, adultD: 0.6, lifeD: 6,
    repro: { cdD: 0.8, minF: 0.6, cost: 0.24, litter: [2, 4], cap: 26 },
    blurb: 'Always somewhere to be, always carrying something.',
  }),
  cricket: A({
    name: 'Field cricket', zone: 'terra', layer: 'ground', size: 1, color: [110, 100, 60],
    art: { j: ',', a: 'ς' }, diet: ['grass', 'leaf'], tags: ['insect'],
    speed: 3.4, sense: 12, flee: 8, eMax: 24, metabD: 11, nut: 12, bite: 4, adultD: 1, lifeD: 5,
    repro: { cdD: 1, minF: 0.62, cost: 0.26, litter: [2, 4], cap: 14 },
    flags: { hop: true, noct: true, sings: true }, blurb: 'The metronome of warm nights.',
  }),
  grasshopper: A({
    name: 'Grasshopper', zone: 'terra', layer: 'ground', size: 1, color: [140, 200, 80],
    art: { j: ',', a: '🦗' }, diet: ['grass', 'leaf'], tags: ['insect'],
    speed: 5, sense: 13, flee: 9, eMax: 26, metabD: 12, nut: 13, bite: 5, adultD: 1.2, lifeD: 5,
    repro: { cdD: 1.2, minF: 0.64, cost: 0.28, litter: [1, 3], cap: 8 },
    flags: { hop: true }, blurb: 'Spring-loaded lawnmower.',
  }),
  caterpillar: A({
    name: 'Caterpillar', zone: 'terra', layer: 'ground', size: 0, color: [150, 220, 90],
    art: { j: '.', a: '∾' }, diet: ['leaf', 'grass'], tags: ['insect', 'tinybug'],
    speed: 0.8, sense: 8, flee: 3, eMax: 16, metabD: 7, nut: 7, bite: 4, adultD: 0.5, lifeD: 3,
    repro: { cdD: 99, minF: 2, cost: 0, litter: [0, 0], cap: 10 },
    meta: { to: 'butterfly', atD: 1.3, msg: 'A chrysalis opened — a butterfly takes wing! 🦋' },
    blurb: 'Eats today so it can fly tomorrow.',
  }),
  butterfly: A({
    name: 'Butterfly', zone: 'terra', layer: 'air', size: 1, color: [240, 160, 220],
    band: [0.15, 0.75], art: { j: '˙', a: '🦋' }, diet: ['nectar'], tags: ['insect', 'flyer'],
    speed: 4.5, sense: 16, flee: 9, eMax: 22, metabD: 10, nut: 10, bite: 4, adultD: 0.3, lifeD: 3,
    repro: { cdD: 1, minF: 0.6, cost: 0.3, litter: [1, 3], cap: 8, spawns: 'caterpillar' },
    flags: { diurnal: true }, blurb: 'A stained-glass window with a flight plan.',
  }),
  beetle: A({
    name: 'Ground beetle', zone: 'terra', layer: 'ground', size: 1, color: [90, 90, 110],
    art: { j: '.', a: '🪲' }, diet: ['detritus', 'tinybug', 'berry'], tags: ['insect'],
    speed: 2.6, sense: 12, flee: 6, eMax: 30, metabD: 10, nut: 14, bite: 4, adultD: 1.5, lifeD: 10,
    repro: { cdD: 1.6, minF: 0.65, cost: 0.28, litter: [1, 3], cap: 9 },
    blurb: 'Armored, unhurried, omnivorous.',
  }),
  worm: A({
    name: 'Earthworm', zone: 'terra', layer: 'soil', size: 1, color: [220, 140, 130],
    art: { j: '~', a: '∿' }, diet: ['detritus'], tags: ['worm'],
    speed: 0.7, sense: 6, flee: 3, eMax: 26, metabD: 5, nut: 13, bite: 3, adultD: 1.2, lifeD: 8,
    repro: { cdD: 1.5, minF: 0.6, cost: 0.25, litter: [1, 3], cap: 12 },
    blurb: 'Turns yesterday’s leaves into tomorrow’s soil.',
  }),
  firefly: A({
    name: 'Firefly', zone: 'terra', layer: 'air', size: 0, color: [255, 240, 120],
    band: [0.35, 0.85], art: { j: '.', a: '·' }, diet: ['nectar', 'detritus'], tags: ['insect', 'flyer', 'tinybug'],
    speed: 3, sense: 10, flee: 6, eMax: 14, metabD: 7, nut: 6, bite: 3, adultD: 0.5, lifeD: 4,
    repro: { cdD: 1, minF: 0.6, cost: 0.25, litter: [1, 3], cap: 12 },
    flags: { noct: true, glow: true }, blurb: 'Cold light, warm nights.',
  }),
  mosquito: A({
    name: 'Mosquito', zone: 'terra', layer: 'air', size: 0, color: [170, 170, 170],
    band: [0.2, 0.9], art: { j: '.', a: '×' }, diet: ['nectar'], tags: ['tinybug', 'flyer'],
    speed: 3.6, sense: 9, flee: 7, eMax: 10, metabD: 6, nut: 4, bite: 2, adultD: 0.3, lifeD: 2,
    repro: { cdD: 0.7, minF: 0.55, cost: 0.3, litter: [2, 4], cap: 14, spawns: 'mosqlarva' },
    flags: { fallsInWater: true }, blurb: 'Everyone’s least favourite neighbour.',
  }),
  dragonfly: A({
    name: 'Dragonfly', zone: 'terra', layer: 'air', size: 1, color: [80, 230, 210],
    band: [0.1, 0.7], art: { j: '-', a: '∗–', aL: '–∗' }, diet: ['tinybug', 'flyer'],
    tags: ['insect'], speed: 9, sense: 20, flee: 8,
    eMax: 30, metabD: 14, nut: 13, bite: 5, adultD: 0.4, lifeD: 6,
    repro: { cdD: 1.5, minF: 0.68, cost: 0.3, litter: [1, 2], cap: 6, spawns: 'nymph' },
    flags: { diurnal: true }, blurb: 'A fighter jet with stained-glass wings.',
  }),
  frog: A({
    name: 'Tree frog', zone: 'terra', layer: 'ground', size: 2, color: [110, 220, 110],
    art: { j: 'ᵔ', a: '🐸' }, diet: ['insect', 'tinybug', 'flyer'], tags: ['amphib'],
    speed: 5.5, sense: 16, flee: 10, eMax: 70, metabD: 14, nut: 34, bite: 6, adultD: 3, lifeD: 30,
    repro: { cdD: 3, minF: 0.7, cost: 0.32, litter: [2, 4], cap: 5, spawns: 'tadpole', inWater: true },
    flags: { hop: true, amphib: true, ambush: true }, blurb: 'Sits like a stone, strikes like lightning.',
  }),
  gecko: A({
    name: 'Day gecko', zone: 'terra', layer: 'ground', size: 2, color: [90, 230, 140],
    art: { j: '~', a: '🦎' }, diet: ['insect', 'tinybug'], tags: ['lizard'],
    speed: 6, sense: 17, flee: 11, eMax: 80, metabD: 13, nut: 40, bite: 6, adultD: 4, lifeD: 40,
    repro: { cdD: 5, minF: 0.72, cost: 0.3, litter: [1, 2], cap: 3 },
    flags: { diurnal: true, ambush: true }, blurb: 'Grins at the glass, licks its own eye.',
  }),
  snake: A({
    name: 'Grass snake', zone: 'terra', layer: 'ground', size: 4, color: [150, 170, 90],
    art: { j: '~', a: '≈≈≈≈🐍', aL: '🐍≈≈≈≈' }, diet: ['amphib', 'lizard'], tags: ['snake'],
    speed: 4.5, sense: 22, flee: 0, eMax: 180, metabD: 16, nut: 90, bite: 10, adultD: 10, lifeD: 80,
    repro: { cdD: 40, minF: 0.95, cost: 0.4, litter: [1, 1], cap: 1 },
    flags: { immigrant: true }, blurb: 'The garden’s quiet, cold-blooded law.',
  }),
  robin: A({
    name: 'Robin', zone: 'terra', layer: 'air', size: 3, color: [230, 120, 70],
    band: [0.05, 0.95], art: { j: 'v', a: '🐦' }, diet: ['worm', 'insect', 'tinybug'], tags: ['bird'],
    speed: 10, sense: 26, flee: 0, eMax: 90, metabD: 30, nut: 45, bite: 6, adultD: 0.01, lifeD: 0.35,
    repro: { cdD: 99, minF: 2, cost: 0, litter: [0, 0], cap: 2 },
    flags: { visitor: true, immigrant: true, sings: true }, blurb: 'Drops in, tidies up the worms, leaves.',
  }),
};

// ---------------------------------------------------------------------------
// plants
//   form drives rendering; maxH = height as fraction of zone height
//   growD days to mature, seedD mean days between seeds when mature
//   nut = nutrient cost to grow fully (also its biomass when withering)
// ---------------------------------------------------------------------------
const P = (o) => ({
  kind: 'plant',
  maxH: 0.2,
  growD: 2,
  lifeD: 20,
  seedD: 1.5,
  cap: 10,
  nut: 2,
  tags: [],
  ...o,
});

export const FLORA = {
  // aquarium
  algae: P({ name: 'Algae mat', zone: 'aqua', form: 'mat', maxH: 0.05, color: [60, 140, 70], growD: 0.8, lifeD: 20, seedD: 1.2, cap: 30, nut: 1, tags: ['algae'], blurb: 'Green fuzz; the bottom of every food chain.' }),
  vallisneria: P({ name: 'Vallisneria', zone: 'aqua', form: 'ribbon', maxH: 0.85, color: [70, 190, 90], growD: 2.5, lifeD: 25, seedD: 2, cap: 9, nut: 3, tags: ['aquaplant', 'leaf'], blurb: 'Ribbon grass swaying in the current.' }),
  hornwort: P({ name: 'Hornwort', zone: 'aqua', form: 'fuzz', maxH: 0.5, color: [90, 170, 80], growD: 1.8, lifeD: 15, seedD: 1.6, cap: 7, nut: 2.5, tags: ['aquaplant', 'leaf'], blurb: 'A bottle-brush of soft needles.' }),
  sword: P({ name: 'Amazon sword', zone: 'aqua', form: 'sword', maxH: 0.6, color: [60, 180, 100], growD: 3, lifeD: 30, seedD: 2.5, cap: 7, nut: 3.5, tags: ['aquaplant', 'leaf'], blurb: 'Broad blades, favourite fish nursery.' }),
  lily: P({ name: 'Dwarf lily', zone: 'aqua', form: 'lily', maxH: 1.0, color: [80, 200, 110], growD: 4, lifeD: 40, seedD: 3.5, cap: 4, nut: 4, tags: ['aquaplant', 'leaf'], blurb: 'Climbs the whole water column for one pad of sun.' }),
  duckweed: P({ name: 'Duckweed', zone: 'aqua', form: 'duck', maxH: 0.04, color: [120, 220, 90], growD: 0.6, lifeD: 6, seedD: 0.8, cap: 14, nut: 0.8, tags: ['algae', 'leaf'], blurb: 'Tiny rafts multiplying while you blink.' }),
  // terrarium
  moss: P({ name: 'Cushion moss', zone: 'terra', form: 'mat', maxH: 0.05, color: [80, 170, 80], growD: 1.2, lifeD: 60, seedD: 2, cap: 16, nut: 1, tags: ['moss'], blurb: 'A velvet cushion drinking the morning fog.' }),
  grass: P({ name: 'Sweetgrass', zone: 'terra', form: 'tuft', maxH: 0.14, color: [110, 200, 80], growD: 1.2, lifeD: 12, seedD: 1, cap: 30, nut: 1.5, tags: ['grass'], blurb: 'Fast, green, and endlessly nibbled.' }),
  clover: P({ name: 'Clover', zone: 'terra', form: 'tuft', maxH: 0.1, color: [80, 190, 100], tip: '♣', growD: 1.4, lifeD: 10, seedD: 1.2, cap: 16, nut: 1.5, tags: ['leaf', 'grass'], blurb: 'Luck for whoever finds four leaves first.' }),
  fern: P({ name: 'Lady fern', zone: 'terra', form: 'fern', maxH: 0.35, color: [70, 170, 90], growD: 3, lifeD: 30, seedD: 2.5, cap: 7, nut: 3, tags: ['leaf'], blurb: 'Unrolls its fiddleheads in slow motion.' }),
  flower: P({ name: 'Meadow flower', zone: 'terra', form: 'stalk', maxH: 0.25, color: [100, 190, 90], growD: 2, lifeD: 8, seedD: 1.2, cap: 12, nut: 2, tags: ['nectar', 'leaf'], blurb: 'A landing pad painted for pollinators.' }),
  bush: P({ name: 'Berry bush', zone: 'terra', form: 'bush', maxH: 0.3, color: [60, 150, 70], growD: 6, lifeD: 90, seedD: 3, cap: 4, nut: 6, tags: ['leaf', 'berry'], blurb: 'Every ripe berry starts a small argument.' }),
  tree: P({ name: 'Dwarf oak', zone: 'terra', form: 'tree', maxH: 0.95, color: [70, 150, 60], growD: 60, lifeD: 400, seedD: 6, cap: 2, nut: 40, tags: ['leaf'], blurb: 'Grows for months; shades generations.' }),
};

export const flowerTips = ['✿', '❀', '✾'];
export const flowerColors = [
  [255, 120, 160],
  [255, 200, 90],
  [200, 140, 255],
  [255, 255, 255],
];

// mirror ascii art for left-facing critters
const MIRROR = { '<': '>', '>': '<', '(': ')', ')': '(', '/': '\\', '\\': '/', '[': ']', ']': '[', '{': '}', '}': '{', 'd': 'b', 'b': 'd', 'q': 'p', 'p': 'q' };
export function mirror(s) {
  let out = '';
  for (const ch of [...s].reverse()) out += MIRROR[ch] || ch;
  return out;
}

// ---- derived lookup tables -------------------------------------------------
export const DETRITUS_KINDS = new Set(['flake', 'crumb', 'berry', 'leaf', 'corpse', 'seedbit']);
const PLANT_TAGS = new Set();
for (const f of Object.values(FLORA)) f.tags.forEach((t) => PLANT_TAGS.add(t));

export const dietOf = {}; // spId -> {detritus:Set|null(any), plants:Set, prey:Set(tags)}
for (const [id, d] of Object.entries(SPECIES)) {
  const det = new Set();
  const plants = new Set();
  const prey = new Set();
  let anyDet = false;
  for (const item of d.diet) {
    if (item === 'detritus') anyDet = true;
    else if (DETRITUS_KINDS.has(item)) det.add(item);
    else if (PLANT_TAGS.has(item)) plants.add(item);
    else prey.add(item);
  }
  dietOf[id] = { anyDet, det, plants, prey };
}

// spId -> Set of species ids that prey on it
export const predsOf = {};
for (const id of Object.keys(SPECIES)) predsOf[id] = new Set();
for (const [pid, pd] of Object.entries(SPECIES)) {
  const prey = dietOf[pid].prey;
  if (!prey.size) continue;
  for (const [id, d] of Object.entries(SPECIES)) {
    if (id === pid) continue;
    if (d.tags.some((t) => prey.has(t))) predsOf[id].add(pid);
  }
}
