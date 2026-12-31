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
  {
    id: 'pestilence',
    label: 'Pestilence from the Fields',
    description: 'The unburied dead lie rotting among the crops. A foul air creeps toward the village.',
    weight: 25,
    trigger: (k) => k.get('filth') >= 4,
    spawn: [],
    choices: [
      { label: 'Burn the remains (15 wood)', cost: { wood: 15 }, outcome: 'fields_cleansed' },
      { label: 'Invite the Satyrs to dine',  cost: {},           outcome: 'satyrs_dine', spawn: [{ type: 'SATYR', layer: 4, count: 2 }] },
      { label: 'Hold your nose',             cost: {},           outcome: 'filth_spreads'   },
    ],
  },
  {
    id: 'killer_snail',
    label: 'The Snail',
    description: 'It has come. The guards will not speak of it. It is very slow.',
    weight: 7,
    trigger: (k) => k.get('day') > 3,
    spawn: [{ type: 'SNAIL', layer: 5, count: 1 }],
    choices: [
      { label: 'Offer it cabbages (15 food)', cost: { food: 15 }, outcome: 'nothing'    },
      { label: 'Pretend all is well',         cost: {},           outcome: 'morale_dip' },
    ],
  },
];

const EVENT_OUTCOMES = {
  fields_cleansed:    (k) => { k.set('filth', 0); k.delta('morale', 5); },
  satyrs_dine:        (k) => { k.set('filth', 0); k.delta('morale', -6); },
  filth_spreads:      (k) => { k.set('filth', 0); k.delta('population', -2); k.delta('morale', -12); },
  guards_dispatched:  (k) => k.delta('morale', 8),
  peasants_warned:    (k) => k.delta('morale', -5),
  livestock_lost:     (k) => { k.delta('food', -15); k.delta('morale', -10); },
  morale_feast:       (k) => k.delta('morale', 20),
  food_stored:        (k) => k.delta('food', 25),
  trade_food:         (k) => k.delta('food', 30),
  trade_wood:         (k) => k.delta('wood', 20),
  plague_contained:   (k) => k.delta('morale', 5),
  plague_spreads:     (k) => { k.delta('population', -2); k.delta('morale', -15); },
  griffin_repelled:   (k) => k.delta('morale', 12),
  griffin_appeased:   ()  => {},
  griffin_attacks:    (k) => { k.delta('population', -3); k.delta('morale', -20); k.delta('food', -20); },
  satyrs_driven_off:  (k) => k.delta('morale', 5),
  forest_cleared:     (k) => { k.delta('morale', 8); k.delta('wood', -5); },
  peasants_lured:     (k) => { k.delta('population', -1); k.delta('morale', -8); },
  population_grows:   (k) => { k.delta('population', 2); k.delta('morale', 5); },
  morale_dip:         (k) => k.delta('morale', -8),
  nothing:            ()  => {},
};

// ------------------------------------------------------------------ World rules

// What each object is worth at the storehouse (grain: at the mill), or carried off
// either side of the screen
const LOOT = {
  ORE:         { gold: 12 },
  PEOPLEROCKS: { stone: 10 },
  PLANT:       { food: 8 },
  GRAIN:       { food: 2 },
  SKULL:       { morale: 1 },
  HEAD:        { morale: 2 },   // a trophy for the gatehouse
};

const RISE_CHANCE  = 0.2;
const SKULL_CHANCE = 0.5;

// Villagers bring loot home; anyone else steals it
function onDeliver({ ent, obj, scene }) {
  const sign = ent.faction === 'village' ? 1 : -1;
  if (obj.s_type === 'GRAIN' && sign < 0) {
    // It never reached the mill, so it was never counted: only the sheaf is lost
    scene.village?.notify(`A ${ent.s_type.toLowerCase()} made off with a sheaf of wheat!`);
    return;
  }
  for (const [res, amount] of Object.entries(LOOT[obj.s_type] ?? {})) {
    scene.kingdom.delta(res, sign * amount);
  }
}

// A corpse nobody ate fouls the land. If it was one of ours, it may not stay down.
function onCorpseDecay({ ent, scene }) {
  scene.kingdom.delta('filth', 1);
  scene.kingdom.delta('morale', -2);
  if (ent.faction === 'village' && Math.random() < RISE_CHANCE) {
    scene.spawnAt('UNDEAD', ent.layerIndex, ent.x);
    if (ent.name) scene.village?.notify(`${ent.name} has risen from the dead!`);
  } else if (Math.random() < SKULL_CHANCE) {
    scene.spawnAt('SKULL', ent.layerIndex, ent.x);
  }
}

const BEHAVIORS = {
  // Drawn to music. Once there, other appetites take over.
  LURED: ({ ent, target, touching, AISystem }) => {
    if (!target.isAlive || !target.QP.includes('IS_LOUD') || touching) return false;
    return AISystem.approach(ent, target);
  },

  // Calms every panicking ally in earshot without using up the turn
  PERFORM: ({ ent, target }) => {
    if (target.isAlive && ent.isAlly(target) && target.panic > 0) target.soothe();
    return false;
  },

  SNAIL_DREAD: ({ ent, target, ENTITY_STATES }) => {
    if (!target.isAlive || !target.QP.includes('IS_SNAIL')) return false;
    ent.turnAway(target);
    ent.entState = ENTITY_STATES.WALK;
    return true;
  },
};

// ------------------------------------------------------------------ Config

export const GAME_CONFIG = {
  title: 'PEASANT',

  gore: 1,   // 0 none, 1 normal, 2 a bad day at Hastings

  assets: {
    base:       '/public/res',
    background: '/public/background-flat.png',
    sunMoon:    '/public/sun_and_moon.png',
  },

  // Entities packed as atlas (run: node scripts/pack-entity.js <NAME>)
  atlasEntities: ['SATYR', 'SOLDIER', 'SNAIL', 'PEASANTMAN', 'PEASANTWOMAN', 'POXYMAN', 'POXYWOMAN', 'UNDEAD', 'GRIFFIN'],

  // Entities that can be taken apart (public/res/<NAME>_PARTS.png)
  goreParts: ['SATYR', 'SOLDIER', 'SNAIL', 'PEASANTMAN', 'PEASANTWOMAN', 'POXYMAN', 'POXYWOMAN', 'UNDEAD', 'GRIFFIN'],

  // Entities still using individual frame files
  frameSheet: {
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
    { key: 'mill',       path: '/public/res/mill.png',       smooth: true },
    { key: 'mill_sails', path: '/public/res/mill_sails.png', smooth: true },
    { key: 'storehouse', path: '/public/res/storehouse.png', smooth: true },
    { key: 'hovel',      path: '/public/res/hovel.png',      smooth: true },
    { key: 'field',   path: '/public/res/field.png',   smooth: true },
    { key: 'grain',   path: '/public/res/grain.png',   smooth: true },
    { key: 'wheat_1', path: '/public/res/wheat_1.png', smooth: true },
    { key: 'wheat_2', path: '/public/res/wheat_2.png', smooth: true },
    { key: 'wheat_3', path: '/public/res/wheat_3.png', smooth: true },
    { key: 'wheat_4', path: '/public/res/wheat_4.png', smooth: true },
    { key: 'scroll_top',    path: '/public/res/ui/scroll_top.png'    },
    { key: 'scroll_body',   path: '/public/res/ui/scroll_body.png'   },
    { key: 'scroll_bottom', path: '/public/res/ui/scroll_bottom.png' },
  ],

  behaviors: BEHAVIORS,
  onDeliver,
  onCorpseDecay,

  // AI-driven creature definitions
  entityDefs: {
    GRIFFIN: {
      e_type: 'Entity',
      QP: [QP.IS_DANGEROUS, QP.IS_BLOCKING],
      color: 0x8a5a1c,
      initHP: 4, maxHP: 4,
      height: 76, width: 84,
      spriteScale: 0.5,
      attackCooldown: 40,       // long enough for the whole pounce
      sight: 4.6, speed: 0.9,
      carryLimit: 80,
      rowSight: 2, rowSpeed: 0.02,
      diet: [QP.IS_EDIBLE, QP.IS_CORPSE],
      gluttony: { every: 3, max: 1.5 },
      priorities: [
        { name: PRIORITIES.THROW,      score: 7 },
        { name: PRIORITIES.GRUDGE,     score: 6 },
        { name: PRIORITIES.AGGRESSION, score: 5 },
        { name: PRIORITIES.SURVIVAL,   score: 3 },
        { name: PRIORITIES.FOOD,       score: 2 },
        { name: PRIORITIES.GREED,      score: 1 },
      ],
    },
    WYVERN: {
      e_type: 'Entity',
      QP: [QP.IS_DANGEROUS, QP.IS_BLOCKING],
      color: 0x4a5c2a,
      initHP: 3, maxHP: 3,
      height: 54, width: 81,
      sight: 3, speed: 1.6,
      rowSight: 1, rowSpeed: 0.02,
      diet: [QP.IS_EDIBLE, QP.IS_CORPSE],
      gluttony: { every: 3, max: 1.8 },
      priorities: [
        { name: PRIORITIES.GRUDGE,     score: 5 },
        { name: PRIORITIES.FOOD,       score: 4 },
        { name: PRIORITIES.AGGRESSION, score: 3 },
        { name: PRIORITIES.SURVIVAL,   score: 2 },
        { name: PRIORITIES.GREED,      score: 1 },
      ],
    },
    SATYR: {
      e_type: 'Entity',
      QP: [QP.IS_DANGEROUS, QP.IS_BLOCKING],
      color: 0x7a1a1a,
      initHP: 3, maxHP: 3,
      height: 58, width: 34,
      spriteScale: 0.32,
      attackCooldown: 34,       // long enough for the whole club swing
      sight: 7.8, speed: 1.1,
      rowSight: 1, rowSpeed: 0.015,
      diet: [QP.IS_EDIBLE, QP.IS_CORPSE, QP.IS_CROP],
      gluttony: { every: 3, max: 1.4 },
      priorities: [
        { name: 'LURED',               score: 9 },
        { name: PRIORITIES.GRUDGE,     score: 5 },
        { name: PRIORITIES.FOOD,       score: 4 },
        { name: PRIORITIES.AGGRESSION, score: 3 },
        { name: PRIORITIES.SURVIVAL,   score: 2 },
        { name: PRIORITIES.GREED,      score: 1 },
      ],
    },
    UNDEAD: {
      e_type: 'Entity',
      poxImmune: true,
      QP: [QP.IS_DANGEROUS],
      color: 0x8f9a86,
      faction: 'undead',
      blood: 0x3f3324,          // long dried
      initHP: 3, maxHP: 3,
      height: 62, width: 30,
      spriteScale: 0.48,
      attackCooldown: 42,       // each bite heals it: much faster and it devours the village
      sight: 8, speed: 0.4,
      rowSight: 1, rowSpeed: 0.008,
      diet: [QP.IS_LIVING],     // eats its prey alive
      moodSwing: 0,             // the dead know no fear
      priorities: [
        { name: PRIORITIES.FOOD, score: 5 },
      ],
    },
    SNAIL: {
      e_type: 'Entity',
      poxImmune: true,
      QP: ['IS_SNAIL'],
      blood: 0x7f8f35,          // slime
      color: 0x1a0f07,
      initHP: 40, maxHP: 40,
      height: 62, width: 76,
      spriteScale: 0.5,
      attackCooldown: 34,       // long enough for the whole lunge
      sight: 4, speed: 0.15, damage: 3,
      diet: [QP.IS_CROP],
      moodSwing: 0,
      priorities: [
        { name: PRIORITIES.AGGRESSION, score: 5 },
        { name: PRIORITIES.FOOD,       score: 4 },
      ],
    },
    PEASANT: {
      e_type: 'Entity',
      villager: true,
      skins: [
        { art: 'PEASANTMAN',   poxArt: 'POXYMAN',   names: 'men'   },
        { art: 'PEASANTWOMAN', poxArt: 'POXYWOMAN', names: 'women' },
      ],
      QP: [QP.IS_FRIENDLY, QP.IS_CARRYABLE],
      color: 0xc8a84b,
      faction: 'village',
      initHP: 2, maxHP: 2,
      height: 62, width: 30,
      spriteScale: 0.48,
      attackCooldown: 34,       // long enough for the whole pitchfork jab
      sight: 8, speed: 0.6,
      rowSight: 1, rowSpeed: 0.015,
      panics: true,
      priorities: [
        { name: PRIORITIES.HIDE,       score: 9 },     // small children only
        { name: PRIORITIES.GRUDGE,     score: 8 },
        { name: PRIORITIES.THROW,      score: 7.5 },
        { name: PRIORITIES.DEFEND,     score: 7 },
        { name: PRIORITIES.SURVIVAL,   score: 5 },
        { name: PRIORITIES.SHUN,       score: 4.5 },
        { name: PRIORITIES.WORK,       score: 4 },
        { name: PRIORITIES.GREED,      score: 3 },
        { name: PRIORITIES.FOOD,       score: 2 },
      ],
    },
    GUARD: {
      e_type: 'Entity',
      QP: [QP.IS_DANGEROUS, QP.IS_BLOCKING, QP.IS_FRIENDLY],
      color: 0x3a4a6b,
      faction: 'village',
      initHP: 5, maxHP: 5,
      height: 55, width: 35,
      sight: 8, speed: 0.8,
      rowSight: 2, rowSpeed: 0.02,
      priorities: [
        { name: 'SNAIL_DREAD',         score: 20 },
        { name: PRIORITIES.GRUDGE,     score: 6 },
        { name: PRIORITIES.DEFEND,     score: 5.5 },
        { name: PRIORITIES.PROTECT,    score: 5 },
        { name: PRIORITIES.AGGRESSION, score: 4 },
        { name: PRIORITIES.SURVIVAL,   score: 3 },
        { name: PRIORITIES.SHUN,       score: 2 },
        { name: PRIORITIES.GREED,      score: 1 },
      ],
    },
    // Example of a fully drawn creature: see staging/SOLDIER and art/SOLDIER
    SOLDIER: {
      e_type: 'Entity',
      QP: [QP.IS_DANGEROUS, QP.IS_BLOCKING, QP.IS_FRIENDLY],
      color: 0xa8452f,
      faction: 'village',
      initHP: 6, maxHP: 6,
      height: 67, width: 36,
      spriteScale: 0.41,        // art pixels to game pixels
      sight: 8.5, speed: 0.8,
      rowSight: 2, rowSpeed: 0.02,
      attackCooldown: 40,       // long enough for the whole spear thrust
      priorities: [
        { name: 'SNAIL_DREAD',         score: 20 },
        { name: PRIORITIES.GRUDGE,     score: 6 },
        { name: PRIORITIES.DEFEND,     score: 5.5 },
        { name: PRIORITIES.PROTECT,    score: 5 },
        { name: PRIORITIES.AGGRESSION, score: 4 },
        { name: PRIORITIES.SHUN,       score: 3 },
        { name: PRIORITIES.SURVIVAL,   score: 1 },
      ],
    },
    BARD: {
      e_type: 'Entity',
      QP: [QP.IS_FRIENDLY, 'IS_LOUD'],
      color: 0x6b3a6b,
      faction: 'village',
      initHP: 3, maxHP: 3,
      height: 50, width: 30,
      sight: 10, speed: 0.5,
      rowSight: 1,
      moodSwing: 6,             // plays on bravely until hurt
      priorities: [
        { name: 'PERFORM',           score: 20 },
        { name: PRIORITIES.SURVIVAL, score: 1 },
      ],
    },
  },

  // Passive objects
  smartObjDefs: {
    SKULL:      { e_type: 'SmartObj', QP: [QP.IS_EDIBLE, QP.IS_CARRYABLE],                     hp: 2, height: 20, width: 41 },
    PLANT:      { e_type: 'SmartObj', QP: [QP.IS_EDIBLE, QP.IS_CARRYABLE, QP.IS_PRETTY],       hp: 2, height: 25, width: 25 },
    ORE:        { e_type: 'SmartObj', QP: [QP.IS_VALUABLE, QP.IS_CARRYABLE],                   hp: 2, height: 25, width: 25 },
    PEOPLEROCKS:{ e_type: 'SmartObj', QP: [QP.IS_VALUABLE, QP.IS_CARRYABLE],                   hp: 2, height: 44, width: 64 },
    GRAIN:      { e_type: 'SmartObj', QP: [QP.IS_CARRYABLE], color: 0xd9a520, spriteScale: 0.5, sturdy: true, hp: 2, height: 32, width: 20 },
  },

  // Entities present at game start — engine spawns these in _populateLayers
  startingSpawns: [
    { type: 'SATYR',   layer: 2, x: 180 },
    { type: 'SATYR',   layer: 3, x: 650 },
    { type: 'WYVERN',  layer: 2, x: 900 },
    { type: 'GRIFFIN', layer: 3, x: 300 },
    { type: 'ORE',     layer: 2, x: 500 },
    { type: 'PLANT',   layer: 2, x: 1050 },
    { type: 'ORE',     layer: 3, x: 1000 },
    { type: 'GUARD',   layer: 5, x: 700 },
    { type: 'BARD',    layer: 6, x: 600 },
    { type: 'SOLDIER', layer: 6, x: 250 },
    { type: 'SOLDIER', layer: 4, x: 800 },
  ],

  // Restocked over time: checks once per `every` ticks, never above `max` on screen
  ambientSpawns: [
    { type: 'ORE',         layers: [2, 3, 4, 5], every: 900,  max: 4 },
    { type: 'PLANT',       layers: [3, 4, 5, 6], every: 1200, max: 3 },
    { type: 'PEOPLEROCKS', layers: [4, 5, 6],    every: 2400, max: 1 },
    { type: 'GUARD',       layers: [4, 5],       every: 3600, max: 2 },
    { type: 'BARD',        layers: [5, 6],       every: 5400, max: 1 },
  ],

  // Spreads by touch: from the sick, their corpses and their loose limbs
  pox: { startChance: 0.1, spread: 0.1, days: 1, deathChance: 0.3 },

  // Villagers and their jobs. A villager with a job walks to its workplace, works
  // there for `workTicks`, then carries what they `makes` to the storehouse.
  village: {
    villagerType: 'PEASANT',
    deathMorale:  3,
    names: {
      men: [
        'Wulfric', 'Odo', 'Leofwin', 'Turold', 'Osbert', 'Wadard', 'Vital', 'Godwin',
        'Hereward', 'Ranulf', 'Cuthbert', 'Swithun', 'Dunstan', 'Gyrth', 'Tostig', 'Harding',
      ],
      women: [
        'Aldith', 'Godgifu', 'Edith', 'Hawise', 'Emma', 'Gunnhild', 'Mildred', 'Eadgyth',
        'Aelfgyva', 'Sunniva', 'Ymma', 'Rohese', 'Beatrix', 'Judith', 'Matilda', 'Wynflaed',
      ],
    },
    // A newborn's share of adult stats. Three days to grow up.
    childhood: { ticks: 16200, size: 0.5, hp: 0.5, damage: 0.25, speed: 0.75, morale: 3 },
    dread: ['IS_SNAIL'],        // nobody defends the fields against these
    jobs: {
      FARMER: { label: 'Farmer', color: 0x7a8f3a, workplace: 'FIELD', makes: 'GRAIN' },
      PARENT: { label: 'Parent', color: 0xb5412c, workplace: 'HOVEL' },
    },
    buildings: {
      FIELD: {
        label: 'Field', color: 0xb59a52, width: 220, height: 14, slots: 3, spriteScale: 0.5,
        // Sown, tended until ripe, then reaped. Untended wheat grows at a quarter speed.
        crop: {
          label: 'wheat', art: 'wheat', stages: 4, plants: 5, height: 50, color: 0x7a8f3a,
          sowTicks: 150, growTicks: 1500, reapTicks: 150, untended: 0.25,
        },
      },
      STOREHOUSE: { label: 'Storehouse', color: 0x8a6a48, width: 115, height: 85, spriteScale: 0.5, stores: true },
      MILL:       { label: 'Mill',       color: 0xa8603c, width: 88, height: 178, spriteScale: 0.5, stores: true, accepts: ['GRAIN'],
                    sails: { art: 'mill_sails', height: 105 } },
      HOVEL: {
        label: 'Hovel', color: 0xd8c49a, width: 95, height: 80, spriteScale: 0.5, slots: 2, doorAt: 0.42, houses: 4,
        // A man and a woman, half a day undisturbed, and enough food make a child
        family: { couple: ['men', 'women'], ticks: 2700, food: 10 },
      },
    },
    startingBuildings: [
      { type: 'STOREHOUSE', layer: 4, x: 555 },
      { type: 'MILL',       layer: 4, x: 740 },
      { type: 'HOVEL',      layer: 3, x: 90 },
      { type: 'HOVEL',      layer: 3, x: 330 },
      { type: 'HOVEL',      layer: 3, x: 910 },
      { type: 'HOVEL',      layer: 4, x: 1050 },
      { type: 'FIELD',      layer: 5, x: 180 },
      { type: 'FIELD',      layer: 6, x: 820 },
    ],
  },

  // Kingdom resource model
  kingdom: {
    defaults: {
      gold:       100,
      food:       40,
      wood:       50,
      stone:      30,
      population: 12,
      morale:     70,
      filth:      0,      // hidden: rises as uneaten corpses rot
      day:        1,
    },
    rates: { foodPerFolk: 1, starvation: 2 },   // per day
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
