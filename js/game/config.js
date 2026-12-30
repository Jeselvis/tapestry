import { QP, PRIORITIES } from '../engine/constants.js';

// ------------------------------------------------------------------ Events

const EVENT_DEFS = [
  {
    id: 'wolf_pack',
    label: 'Wolves at the Farmstead',
    description: 'Howling echoes from the eastern fields. A pack of wolves circles the livestock pens.',
    weight: 10,
    trigger: (k) => k.get('day') > 2,
    spawn: [{ type: 'WYVERN', layer: 4, count: 2 }],
    choices: [
      { label: 'Send the Guard',   cost: { gold: 15 }, outcome: 'guards_dispatched' },
      { label: 'Warn the Peasants',cost: {},           outcome: 'peasants_warned'   },
      { label: 'Leave them to it', cost: {},           outcome: 'livestock_lost'    },
    ],
  },
  {
    id: 'bountiful_harvest',
    label: 'Bountiful Harvest',
    description: 'The fields yield more than expected. Granaries fill and peasants celebrate.',
    weight: 15,
    trigger: () => true,
    spawn: [],
    choices: [
      { label: 'Hold a Feast',    cost: { food: 10 }, outcome: 'morale_feast' },
      { label: 'Store the Surplus', cost: {},         outcome: 'food_stored'  },
    ],
  },
  {
    id: 'traveling_merchant',
    label: 'Merchant at the Gates',
    description: 'A laden cart creaks to your gatehouse. The merchant offers trade.',
    weight: 12,
    trigger: (k) => k.get('gold') > 20,
    spawn: [],
    choices: [
      { label: 'Buy Food (20g → 30 food)', cost: { gold: 20 }, outcome: 'trade_food' },
      { label: 'Buy Wood (20g → 20 wood)', cost: { gold: 20 }, outcome: 'trade_wood' },
      { label: 'Turn him away',            cost: {},           outcome: 'nothing'     },
    ],
  },
  {
    id: 'plague_scare',
    label: 'Plague Scare',
    description: 'Sick travellers were turned away at the gate, but fear spreads through the village.',
    weight: 6,
    trigger: (k) => k.get('morale') > 40,
    spawn: [],
    choices: [
      { label: 'Quarantine the ill', cost: { wood: 10 }, outcome: 'plague_contained' },
      { label: 'Pray for mercy',     cost: {},           outcome: 'plague_spreads'   },
    ],
  },
  {
    id: 'griffin_descends',
    label: 'A Griffin Descends!',
    description: 'A great griffin circles the outer farmlands, its shadow casting terror on the fields below.',
    weight: 5,
    trigger: (k) => k.get('day') > 6,
    spawn: [{ type: 'GRIFFIN', layer: 5, count: 1 }],
    choices: [
      { label: 'Send Knights (30g)',           cost: { gold: 30 },  outcome: 'griffin_repelled' },
      { label: 'Sacrifice Livestock (20 food)',cost: { food: 20 }, outcome: 'griffin_appeased' },
      { label: 'Do nothing',                   cost: {},            outcome: 'griffin_attacks'  },
    ],
  },
  {
    id: 'wandering_satyr',
    label: 'Satyrs in the Woods',
    description: 'Strange music drifts from the forest. Satyrs are luring your peasants away.',
    weight: 8,
    trigger: (k) => k.get('day') > 4,
    spawn: [{ type: 'SATYR', layer: 3, count: 3 }],
    choices: [
      { label: 'Dispatch guards',      cost: { gold: 10 }, outcome: 'satyrs_driven_off' },
      { label: 'Burn the forest edge', cost: { wood: 15 }, outcome: 'forest_cleared'    },
      { label: 'Ignore them',          cost: {},           outcome: 'peasants_lured'    },
    ],
  },
  {
    id: 'new_settlers',
    label: 'Settlers Arrive',
    description: 'A family of settlers asks to join your kingdom, seeking safety and land.',
    weight: 10,
    trigger: (k) => k.get('morale') > 50 && k.get('food') > 30,
    spawn: [],
    choices: [
      { label: 'Welcome them (10 food)', cost: { food: 10 }, outcome: 'population_grows' },
      { label: 'Turn them away',         cost: {},           outcome: 'morale_dip'       },
    ],
  },
];

const EVENT_OUTCOMES = {
  guards_dispatched:  (k) => k.delta('morale', 8),
  peasants_warned:    (k) => k.delta('morale', -5),
  livestock_lost:     (k) => { k.delta('food', -15); k.delta('morale', -10); },
  morale_feast:       (k) => k.delta('morale', 20),
  food_stored:        (k) => k.delta('food', 25),
  trade_food:         (k) => k.delta('food', 30),
  trade_wood:         (k) => k.delta('wood', 20),
  plague_contained:   (k) => k.delta('morale', 5),
  plague_spreads:     (k) => { k.delta('population', -3); k.delta('morale', -15); },
  griffin_repelled:   (k) => k.delta('morale', 12),
  griffin_appeased:   ()  => {},
  griffin_attacks:    (k) => { k.delta('population', -5); k.delta('morale', -20); k.delta('food', -20); },
  satyrs_driven_off:  (k) => k.delta('morale', 5),
  forest_cleared:     (k) => { k.delta('morale', 8); k.delta('wood', -5); },
  peasants_lured:     (k) => { k.delta('population', -2); k.delta('morale', -8); },
  population_grows:   (k) => { k.delta('population', 4); k.delta('morale', 5); },
  morale_dip:         (k) => k.delta('morale', -8),
  nothing:            ()  => {},
};

// ------------------------------------------------------------------ Config

export const GAME_CONFIG = {
  title: 'PEASANT',

  assets: {
    base:       '/public/res',
    background: '/public/background-flat.png',
    sunMoon:    '/public/sun_and_moon.png',
  },

  // Entities packed as atlas (run: node scripts/pack-entity.js <NAME>)
  atlasEntities: ['SATYR'],

  // Entities still using individual frame files
  frameSheet: {
    GRIFFIN: {
      IDLE:      Array.from({ length: 25 }, (_, i) => `GRIFFIN_IDLE_${String(i).padStart(2,'0')}.png`),
      WALKING:   Array.from({ length: 25 }, (_, i) => `GRIFFIN_WALK_${String(i).padStart(2,'0')}.png`),
      ATTACKING: Array.from({ length: 11 }, (_, i) => `GRIFFIN_ATTACKING_${String(i).padStart(2,'0')}.png`),
      DYING:     Array.from({ length: 11 }, (_, i) => `GRIFFIN_DYING_${String(i).padStart(2,'0')}.png`),
    },
    WYVERN: {
      IDLE:      Array.from({ length: 17 }, (_, i) => `WYVERN_IDLE_${String(i).padStart(2,'0')}.png`),
      WALKING:   Array.from({ length: 17 }, (_, i) => `WYVERN_WALKING_${String(i).padStart(2,'0')}.png`),
      ATTACKING: Array.from({ length: 17 }, (_, i) => `WYVERN_ATTACKING_${String(i).padStart(2,'0')}.png`),
      DYING:     Array.from({ length: 17 }, (_, i) => `WYVERN_DYING_${String(i).padStart(2,'0')}.png`),
    },
  },

  // Passive world objects loaded as single images
  staticImages: [
    { key: 'skull', path: '/public/res/skull.png' },
    { key: 'plant', path: '/public/res/plant.png' },
    { key: 'ore',   path: '/public/res/ore.png'   },
  ],

  // AI-driven creature definitions
  entityDefs: {
    GRIFFIN: {
      e_type: 'Entity',
      QP: [QP.IS_DANGEROUS, QP.IS_BLOCKING],
      initHP: 4, maxHP: 4,
      height: 46, width: 192,
      sight: 2, speed: 0.9,
      priorities: [
        { name: PRIORITIES.SURVIVAL,   score: 3 },
        { name: PRIORITIES.AGGRESSION, score: 5 },
        { name: PRIORITIES.FOOD,       score: 2 },
        { name: PRIORITIES.GREED,      score: 1 },
      ],
    },
    WYVERN: {
      e_type: 'Entity',
      QP: [QP.IS_DANGEROUS, QP.IS_BLOCKING],
      initHP: 3, maxHP: 3,
      height: 54, width: 81,
      sight: 1, speed: 1.6,
      priorities: [
        { name: PRIORITIES.SURVIVAL,   score: 2 },
        { name: PRIORITIES.AGGRESSION, score: 3 },
        { name: PRIORITIES.FOOD,       score: 4 },
        { name: PRIORITIES.GREED,      score: 1 },
      ],
    },
    SATYR: {
      e_type: 'Entity',
      QP: [QP.IS_DANGEROUS, QP.IS_BLOCKING],
      initHP: 3, maxHP: 3,
      height: 58, width: 44,
      sight: 1, speed: 1.1,
      priorities: [
        { name: PRIORITIES.SURVIVAL,   score: 2 },
        { name: PRIORITIES.AGGRESSION, score: 3 },
        { name: PRIORITIES.FOOD,       score: 4 },
        { name: PRIORITIES.GREED,      score: 1 },
      ],
    },
    PEASANT: {
      e_type: 'Entity',
      QP: [QP.IS_FRIENDLY, QP.IS_CARRYABLE],
      initHP: 2, maxHP: 2,
      height: 50, width: 30,
      sight: 1, speed: 0.6,
      priorities: [
        { name: PRIORITIES.SURVIVAL,   score: 5 },
        { name: PRIORITIES.FOOD,       score: 3 },
        { name: PRIORITIES.GREED,      score: 2 },
        { name: PRIORITIES.AGGRESSION, score: 1 },
      ],
    },
    GUARD: {
      e_type: 'Entity',
      QP: [QP.IS_DANGEROUS, QP.IS_BLOCKING, QP.IS_FRIENDLY],
      initHP: 5, maxHP: 5,
      height: 55, width: 35,
      sight: 2, speed: 0.8,
      priorities: [
        { name: PRIORITIES.PROTECT,    score: 5 },
        { name: PRIORITIES.AGGRESSION, score: 4 },
        { name: PRIORITIES.SURVIVAL,   score: 3 },
        { name: PRIORITIES.GREED,      score: 1 },
      ],
    },
  },

  // Passive objects
  smartObjDefs: {
    SKULL:      { e_type: 'SmartObj', QP: [QP.IS_EDIBLE, QP.IS_CARRYABLE],                     hp: 2, height: 20, width: 41 },
    PLANT:      { e_type: 'SmartObj', QP: [QP.IS_EDIBLE, QP.IS_CARRYABLE, QP.IS_PRETTY],       hp: 2, height: 25, width: 25 },
    ORE:        { e_type: 'SmartObj', QP: [QP.IS_VALUABLE, QP.IS_CARRYABLE],                   hp: 2, height: 25, width: 25 },
    PEOPLEROCKS:{ e_type: 'SmartObj', QP: [QP.IS_VALUABLE, QP.IS_CARRYABLE],                   hp: 2, height: 44, width: 64 },
  },

  // Entities present at game start — engine spawns these in _populateLayers
  startingSpawns: [
    { type: 'SATYR',   layer: 2, x: 180 },
    { type: 'SATYR',   layer: 3, x: 650 },
    { type: 'WYVERN',  layer: 2, x: 900 },
    { type: 'GRIFFIN', layer: 3, x: 300 },
  ],

  // Kingdom resource model
  kingdom: {
    defaults: {
      gold:       100,
      food:       80,
      wood:       50,
      stone:      30,
      population: 20,
      morale:     70,
      day:        1,
    },
    resources: ['gold', 'food', 'wood', 'stone', 'population', 'morale', 'day'],
    labels: {
      gold:       'GOLD',
      food:       'FOOD',
      wood:       'WOOD',
      stone:      'STONE',
      population: 'FOLK',
      morale:     'MORALE',
      day:        'DAY',
    },
  },

  events: {
    defs:     EVENT_DEFS,
    outcomes: EVENT_OUTCOMES,
  },
};
