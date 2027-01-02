import { QP, PRIORITIES, DIRECTIONS, SCREEN } from '../engine/constants.js';

// ------------------------------------------------------------------ Events

// A war band, all from the left, sized to what there is to fight and to steal. Days,
// people and stores each add to it: from 2 raiders up to 12.
const warBand = kingdom => {
  const has  = res => kingdom.get(res);
  const loot = has('gold') + has('food') + has('beer') + (has('wood') + has('stone')) / 2;
  const size = Math.max(2, Math.min(12, Math.round(has('day') / 3 + has('population') / 6 + loot / 120)));
  const berserkers = size >= 10 ? 2 : size >= 6 ? 1 : 0;
  const axemen     = size - berserkers;
  return [
    { type: 'VIKING_THROWER', layer: 5, count: Math.ceil(axemen / 2) },
    { type: 'VIKING_THROWER', layer: 4, count: Math.floor(axemen / 2) },
    { type: 'BERSERKER',      layer: 6, count: berserkers },
  ].map(party => ({ ...party, side: -1 }));
};

// Three wolves, and more as the village grows. From the right, over two rows
const wolfPack = kingdom => {
  const size = Math.min(5, 3 + Math.floor(kingdom.get('population') / 15));
  return [
    { type: 'WOLF', layer: 5, count: Math.ceil(size / 2),  side: 1 },
    { type: 'WOLF', layer: 4, count: Math.floor(size / 2), side: 1 },
  ];
};

const EVENT_DEFS = [
  {
    id: 'wolf_pack',
    label: 'Wolves at the Farmstead',
    description: 'Howling from the eastern fields. Something thin and grey has noticed your animals, and it has brought its friends.',
    weight: 10,
    trigger: (k) => k.get('day') > 2,
    spawn: wolfPack,
    unpaid: 2,
    choices: [
      { label: 'Send the soldiers (15 gold)',     cost: { gold: 15 }, outcome: 'nothing', hunt: 'WOLF' },
      { label: 'Everyone indoors!',               cost: {},           outcome: 'nothing', shelter: 1800 },
      { label: 'Leave them to it',                cost: {},           outcome: 'nothing' },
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
    spawn: [{ type: 'SATYR', layer: 3, count: 2 }],
    choices: [
      { label: 'Dispatch soldiers',     cost: { gold: 10 }, outcome: 'satyrs_driven_off' },
      { label: 'Burn the forest edge', cost: { wood: 15 }, outcome: 'forest_cleared'    },
      { label: 'Ignore them',          cost: {},           outcome: 'peasants_lured'    },
    ],
  },
  {
    id: 'new_settlers',
    label: 'Stray Property',
    description: 'A family of unclaimed peasants wanders up, looking for an owner.',
    weight: 10,
    trigger: (k) => k.get('morale') > 50 && k.get('food') > 30,
    spawn: [],
    choices: [
      { label: 'Claim them (10 food)', cost: { food: 10 }, outcome: 'population_grows' },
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
  // A raid, with warning: they all come ashore from the same side
  {
    id: 'viking_sails',
    label: 'Sails on the Horizon',
    description: 'Striped sails, round shields and a great deal of beard. They have come for your wheat, your beer and your gold.',
    weight: 0.5,
    trigger: k => k.get('day') >= 4,
    spawn: [],
    unpaid: 0,   // cannot afford the choice taken: this one happens instead
    choices: [
      { label: 'To arms!',                cost: {},           outcome: 'nothing',        spawn: warBand },
      { label: 'Pay them to go (30g)',    cost: { gold: 30 }, outcome: 'danegeld_paid'  },
      { label: 'Hide under the table',    cost: {},           outcome: 'king_hides',     spawn: warBand },
    ],
  },
  {
    id: 'killer_snail',
    label: 'The Snail',
    description: 'It has come. The soldiers will not speak of it. It is very slow.',
    weight: 7,
    trigger: (k) => k.get('day') > 3,
    spawn: [{ type: 'SNAIL', layer: 5, count: 1 }],
    choices: [
      { label: 'Offer it cabbages (15 food)', cost: { food: 15 }, outcome: 'nothing'    },
      { label: 'Pretend all is well',         cost: {},           outcome: 'morale_dip' },
    ],
  },
];

// Never by chance: shown when the stag walks in (village.sacred)
EVENT_DEFS.push({
  id: 'white_stag',
  label: 'A White Stag',
  description: 'A white stag has walked out of the trees and is looking at you. The men are reaching for their spears. The old women are telling them not to.',
  weight: 0,
  trigger: () => false,
  spawn: [],
  unpaid: 0,
  choices: [
    { label: 'Let him pass',                  cost: {},           outcome: 'nothing', order: 'spare' },
    { label: 'Hunt him!',                     cost: {},           outcome: 'nothing', order: 'hunt'  },
    { label: 'Bring him an offering (10 food)', cost: { food: 10 }, outcome: 'nothing', order: 'offer' },
  ],
});

// He has set up in the middle of the village: see `village.cult`
EVENT_DEFS.push({
  id: 'prophet',
  label: 'The Lizard Prophet',
  description: 'A man with a great deal of hair has stopped in the middle of the village and begun to speak. Nobody asked him to. Three women in flowers gasp at every word, and some of ours are putting down their rakes.',
  weight: 0,
  trigger: () => false,
  spawn: [],
  unpaid: 0,
  choices: [
    { label: 'Let him speak',               cost: {},           outcome: 'nothing', cult: 'welcome' },
    { label: 'Pay him to move on (15 gold)', cost: { gold: 15 }, outcome: 'nothing', cult: 'pay'     },
    { label: 'Drive him out',               cost: {},           outcome: 'nothing', cult: 'oust'    },
    { label: 'To the stocks with him!',     cost: {},           outcome: 'nothing', cult: 'stocks'  },
  ],
});

// Somebody is accused of killing a neighbour. The description is whatever the accuser
// says: see `village.conscience`
EVENT_DEFS.push({
  id: 'alone',
  label: 'Somebody at the Gate',
  description: 'A family, with a handcart. They know what happened to everyone else. They will stay, on terms: say sorry, pour them half thy beer, and put nobody in the stocks for seven days.',
  weight: 0,
  trigger: () => false,
  spawn: [],
  choices: [
    { label: 'Agree to their terms',   cost: {}, outcome: 'nothing', solitude: 'terms' },
    { label: 'Pay them instead',       cost: {}, outcome: 'nothing', solitude: 'pay' },
    { label: 'A king does not haggle', cost: {}, outcome: 'nothing', solitude: 'refuse' },
  ],
}, {
  id: 'judgment',
  label: "The King's Judgment",
  description: '',
  weight: 0,
  trigger: () => false,
  spawn: [],
  unpaid: 0,
  choices: [
    { label: 'Pardon them',             cost: {}, outcome: 'nothing', verdict: 'pardon' },
    { label: 'To the stocks!',          cost: {}, outcome: 'nothing', verdict: 'stocks' },
    { label: 'Banish them',             cost: {}, outcome: 'nothing', verdict: 'banish' },
    { label: 'Let the family decide',   cost: {}, outcome: 'nothing', verdict: 'family' },
  ],
});

const EVENT_OUTCOMES = {
  fields_cleansed:    (k) => { k.set('filth', 0); k.delta('morale', 5); },
  satyrs_dine:        (k) => { k.set('filth', 0); k.delta('morale', -6); },
  filth_spreads:      (k) => { k.set('filth', 0); k.delta('population', -2); k.delta('morale', -12); },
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
  danegeld_paid:      (k) => k.delta('morale', -4),
  king_hides:         (k) => k.delta('morale', -8),
  nothing:            ()  => {},
};

// ------------------------------------------------------------------ World rules

// What each object is worth at the storehouse (grain: at the mill), or carried off
// either side of the screen
const LOOT = {
  ORE:         { gold: 12 },
  PEOPLEROCKS: { stone: 10 },
  PLANT:       { food: 8 },
  CARROT:      { food: 4 },
  GRAIN:       { food: 2 },
  FLOUR:       { food: 2 },
  BREAD:       { food: 6 },
  LOG:         { wood: 4 },
  STONE:       { stone: 3 },
  SKULL:       { morale: 1 },
  HEAD:        { morale: 2 },   // a trophy for the gatehouse
};

// Made by the village, and counted only once delivered: a thief costs nothing but the load
const HARVEST = { GRAIN: 'a sheaf of wheat', FLOUR: 'a sack of flour', BREAD: 'a loaf', LOG: 'a log', STONE: 'a block of stone' };

const RISE_CHANCE  = 0.2;
const SKULL_CHANCE = 0.5;

// Villagers bring loot home; anyone else steals it
function onDeliver({ ent, obj, scene, store }) {
  const sign = ent.faction === 'village' ? 1 : -1;
  if (HARVEST[obj.s_type] && sign < 0) {
    scene.village?.notify(`A ${ent.s_type.toLowerCase()} made off with ${HARVEST[obj.s_type]}!`);
    return;
  }
  for (const [res, amount] of Object.entries(obj.worth ?? store?.yields?.[obj.s_type] ?? LOOT[obj.s_type] ?? {})) {
    scene.kingdom.delta(res, sign * amount);
  }
}

// A corpse nobody ate fouls the land. If it was one of ours, it may not stay down.
function onCorpseDecay({ ent, scene }) {
  scene.kingdom.delta('filth', 1);
  scene.kingdom.delta('morale', -2);
  if (ent.villager && Math.random() < RISE_CHANCE) {
    scene.spawnAt('UNDEAD', ent.layerIndex, ent.x);
    scene.sky?.react('horror', { ticks: 300, weight: 3, x: ent.x });
    if (ent.name) scene.village?.notify(`${ent.name} has risen from the dead!`);
  } else if (Math.random() < SKULL_CHANCE) {
    scene.spawnAt('SKULL', ent.layerIndex, ent.x);
  }
}

// How many of its own kind, itself included, a wolf can count on
const packAt = (ent, scene) => scene.layers.slice(Math.max(0, ent.layerIndex - 2), ent.layerIndex + 3).flatMap(l => l.entities)
  .filter(e => e.s_type === ent.s_type && e.isAlive && Math.abs(e.x - ent.x) < 300).length;

// Places a creature knows its way to, by priority name
const GOALS = {
  // The wolf announces himself, once, when he has everyone's attention
  HOWL: ({ ent }) => (ent.howled || ent.x < 20 || ent.x + ent.drawnWidth > SCREEN.WIDTH - 20 ? null : ent),
  // Then it is straight to the animals: loose ones first, or else the gate of their pen
  PROWL: ({ ent, scene }) => {
    const all = scene?.layers.flatMap(l => l.entities).filter(o => o.livestock && o.isAlive && !o.departed && !o.QP.includes('IS_BEAST')) ?? [];
    const far = o => Math.abs(o.x - ent.x) + Math.abs(o.layerIndex - ent.layerIndex) * 80;
    const loose = all.filter(o => !o.penned).sort((a, b) => far(a) - far(b))[0];
    return loose ?? all.find(o => o.penned)?.penned.door ?? null;
  },
  // The dog: any loose piece of anybody, however far off, and then the king's door
  FETCH: ({ ent, scene }) => {
    if (ent.carrying) return scene?.village?.seat?.building.door ?? null;
    const far = o => Math.abs(o.x - ent.x) + Math.abs(o.layerIndex - ent.layerIndex) * 80;
    return scene?.layers.flatMap(l => l.entities)
      .filter(o => o.gib && ent.canPickUp(o) && !o.presented && !o.carrier && !o.isGone && o.gib.mode === 'rest' && o.x > 30 && o.x < SCREEN.WIDTH - 80)
      .sort((a, b) => far(a) - far(b))[0] ?? null;
  },
  // And whoever he has decided is his
  HEEL: ({ ent, scene }) => {
    if (ent.pal?.isAlive && !ent.pal.departed) return ent.pal;
    const far = o => Math.abs(o.x - ent.x) + Math.abs(o.layerIndex - ent.layerIndex) * 80;
    ent.pal = (scene?.village?.villagers ?? []).filter(v => v.isAlive && !v.isChild && !v.indoors && v.name).sort((a, b) => far(a) - far(b))[0] ?? null;
    if (ent.pal) scene.village.notify(`${ent.petName} the dog has decided that ${ent.pal.name} is his.`);
    return ent.pal;
  },
  BOLT: ({ scene }) => scene?.village?.sacred?.hunterNear(260) ?? null,
  BOW: ({ ent, scene }) => (ent.bowed ? null
    : scene?.layers.flatMap(l => l.entities).find(e => e.isAlive && e.QP.includes('IS_BEAST') && !e.departed) ?? null),
  // A stray to fetch, or the pen to fetch it to
  HERD: ({ ent, scene }) => (ent.job === 'HERDER' ? scene?.village?.pens?.goal(ent) : null),
  // Anyone the goat has undressed makes for the nearest home
  DRESS: ({ ent, scene }) => {
    if (!ent.bare) return null;
    const homes = (scene?.village?.buildings ?? []).filter(b => b.houses && b.isSound).map(b => b.door);
    const gap = b => Math.abs(b.x - ent.x) + Math.abs(b.layerIndex - ent.layerIndex) * 80;
    return homes.sort((a, b) => gap(a) - gap(b))[0] ?? ent;   // homeless: make do
  },
  // The pig: to the beer, then to church to sleep it off
  TIPPLE: ({ ent, scene }) => {
    const sound = type => scene?.village?.buildings.find(b => b.type === type && b.isSound);
    if (ent.soused) return sound('CHURCH') ?? ent;   // no church: where he stands will do
    if (ent.satisfied || !(scene?.kingdom.get('beer') >= 1)) return null;
    return sound('BREWHOUSE');
  },
};

// 'LEG_A' is a leg; some need more explaining
const PIECES = { UPPER: 'top half', LOWER: 'bottom half', EARS: 'pair of ears', BODY: 'middle', TORSO: 'middle' };
const pieceName = gib => PIECES[gib.name] ?? gib.name.toLowerCase().replace(/_[a-z]$/, '');

const COUNTS = ['no', 'a', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const listed = parts => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`);
const counted = (thing, n) => {
  if (n === 1) return `${/^[aeiou]/.test(thing) ? 'an' : 'a'} ${thing}`;
  const many = /half$/.test(thing) ? thing.replace(/half$/, 'halves') : /^pair /.test(thing) ? thing.replace('pair', 'pairs') : `${thing}s`;
  return `${COUNTS[n] ?? n} ${many}`;
};

// Everything the dog has brought lately, in one breath. Neighbours are named, up to a point.
function dogsGifts(name, gibs) {
  const owners = new Map(), loose = new Map();
  for (const gib of gibs) {
    const thing = pieceName(gib);
    if (gib.of) owners.set(gib.of, [...(owners.get(gib.of) ?? []), thing]);
    else loose.set(thing, (loose.get(thing) ?? 0) + 1);
  }
  const parts = [...loose].map(([thing, n]) => counted(thing, n));
  if (owners.size > 2) parts.push(`bits of ${COUNTS[owners.size] ?? owners.size} neighbours`);
  else for (const [of, things] of owners) parts.push(`${of}'s ${listed(things)}`);
  const pox = gibs.filter(g => g.poxy).length;
  const end = !pox ? 'He is very proud.' : gibs.length === 1 ? 'It has the pox.' : pox === gibs.length ? 'It all has the pox.' : 'Some of it has the pox.';
  return `${name} has brought you ${listed(parts)}. ${end}`;
}

const BEHAVIORS = {
  FETCH: ({ ent, target, touching, AISystem, scene }) => {
    const { carrying } = ent;
    if (!carrying) {
      if (!target.gib || target.carrier || target.presented) return false;
      if (touching) return ent.pickUp(target);
      ent.hurry = true;
      return AISystem.approach(ent, target);
    }
    if (target !== scene.village.seat?.building.door) return false;
    if (!touching) return AISystem.approach(ent, target);
    // At the king's feet. A piece of an enemy is a trophy. A piece of a neighbour is not.
    const { gib } = carrying;
    const ours  = gib.faction === 'village';
    ent.drop();
    carrying.presented = true;
    scene.kingdom.delta('morale', ours ? -1 : 1);
    scene.village.feel(ours ? 'grief' : 'gloat');
    scene.village.tally(ent.id, gib, gibs => dogsGifts(ent.petName, gibs));
    return true;
  },

  HEEL: ({ ent, target, AISystem, ENTITY_STATES }) => {
    if (ent.pal !== target || !target.isAlive) return false;
    // Sat down, he lets them get a little way off before he is up again
    ent.sitting = target.indoors || AISystem.beside(ent, target, ent.sitting ? 75 : 24);
    if (ent.sitting) return AISystem.stand(ent, target, ENTITY_STATES.IDLE);
    ent.hurry = !AISystem.beside(ent, target, 160);   // wait for me
    return AISystem.approach(ent, target);
  },

  // The stag: away from spears first
  BOLT: ({ ent, target, AISystem, ENTITY_STATES, scene }) => {
    if (scene.village.sacred?.hunterNear(260) !== target) return false;
    // Cornered at the edge of the cloth, he doubles back past them
    if (!ent.isAt('left') && !ent.isAt('right') && !(ent.doubling > 0)) ent.turnAway(target);
    else ent.doubling = ent.doubling > 0 ? ent.doubling - 1 : 90;
    ent.entState = ENTITY_STATES.WALK;
    ent.hurry    = true;
    return true;
  },

  // There is one creature the god of the forest gives way to
  BOW: ({ ent, target, AISystem, ENTITY_STATES, scene }) => {
    if (ent.bowed || !target.isAlive) return false;
    // Once begun it is finished, wherever the goose gets to
    if (!ent.bowing && !AISystem.beside(ent, target, 60)) return AISystem.approach(ent, target);
    if (!ent.bowing) scene.village.notify('The white stag bows to Le Petit Empereur.');
    ent.bowing = (ent.bowing ?? 0) + 1;
    target.audience = 2;   // he accepts it, naturally
    target.face(ent);
    if (ent.bowing > 260) {
      ent.bowed    = true;
      ent.entState = ENTITY_STATES.WALK;
      return true;
    }
    return AISystem.stand(ent, target, 'GRAZING');
  },

  HERD: ({ ent, target, touching, AISystem, ENTITY_STATES, scene }) => {
    const { pens } = scene.village;
    const leading = ent.leading;
    if (!touching) AISystem.approach(ent, target);
    else if (leading) pens.shut(ent);
    else pens.catch(ent, target);
    // Step lively, and wait for a straggler
    if (!ent.holdX && ent.entState === ENTITY_STATES.WALK && !leading) ent.x += ent.velocity;
    return true;
  },
  // The goat eats the clothes off a grown villager's back
  STRIP: ({ ent, target, touching, AISystem, ENTITY_STATES, scene }) => {
    if (ent.munch > 0 && --ent.munch) return AISystem.stand(ent, target, ENTITY_STATES.ATTACK);
    if (!target.isAlive || !target.villager || target.isChild || target.bare || !target.skin?.bareArt) return false;
    if (!touching) return AISystem.approach(ent, target);
    target.bare = true;
    ent.munch = 150;
    scene.kingdom.delta('morale', -1);
    scene.village.notify(`${ent.petName ?? 'A goat'} has eaten ${target.name ?? 'a peasant'}'s clothes!`);
    return true;
  },

  // At a run to the nearest hovel door, and away again decent
  DRESS: ({ ent, target, touching, AISystem, ENTITY_STATES }) => {
    if (!ent.bare) return false;
    if (target !== ent && !touching) {
      // Shame never gets out of breath
      ent.hurry  = true;
      ent.winded = false;
      ent.wind   = ent.run.distance;
      return AISystem.approach(ent, target);
    }
    ent.bare = false;
    return true;
  },

  TIPPLE: ({ ent, target, touching, AISystem, scene }) => {
    if (!ent.soused) {
      if (!touching) return AISystem.approach(ent, target);
      scene.kingdom.delta('beer', -Math.min(5, scene.kingdom.get('beer')));
      ent.pints   = 5;
      ent.soused  = true;
      ent.napping = 1500;
      scene.village.notify(`${ent.petName ?? 'A pig'} has got into the beer!`);
      return true;
    }
    if (target !== ent && !touching) return AISystem.approach(ent, target);
    if (ent.napping === 1500 && target !== ent) scene.village.notify(`${ent.petName ?? 'The pig'} is sleeping it off in the church.`);
    ent.entState = 'SLEEPING';
    ent.holdX    = true;
    if (--ent.napping <= 0) {
      ent.soused    = false;
      ent.satisfied = true;
      ent.pints     = 0;
      ent.stays     = 1;   // and home he goes
    }
    return true;
  },

  // Every second or few, a new whim: charge the enemy, go for whoever is nearest
  // (friends too), reel about, or stop to howl
  BERSERK: ({ ent, target, AISystem, ENTITY_STATES, touching }) => {
    if (!target.isAlive || target.e_type === 'SmartObj') return false;
    if (ent.isAt('left') || ent.isAt('right')) return false;   // get ashore first
    if (!(--ent.whimTicks > 0)) {
      ent.whimTicks = 60 + Math.random() * 150;
      ent.whim      = ['charge', 'charge', 'charge', 'amok', 'reel', 'howl'][Math.floor(Math.random() * 6)];
      ent.basePace ??= ent.speed;
      ent.speed     = ent.basePace * (ent.whim === 'howl' ? 1 : 1.8);
      ent.reeling   = Math.random() < 0.5 ? DIRECTIONS.EAST : DIRECTIONS.WEST;
    }
    if (ent.whim === 'howl') return AISystem.stand(ent, target, ENTITY_STATES.IDLE);
    if (ent.whim === 'reel') {
      ent.direction = ent.reeling;
      ent.entState  = ENTITY_STATES.WALK;
      return true;
    }
    if (ent.whim === 'charge' && ent.isAlly(target)) return false;
    return AISystem.chaseAndStrike(ent, target, touching);
  },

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

  // The emperor marches up to a grown villager and takes their hat. Each only has the one.
  ANNEX: ({ ent, target, touching, AISystem, ENTITY_STATES, scene }) => {
    if (ent.audience > 0) {   // being bowed to
      ent.audience--;
      ent.entState = ENTITY_STATES.IDLE;
      ent.holdX    = true;
      return true;
    }
    // Still yanking the last one off
    if (ent.yank > 0 && --ent.yank) return AISystem.stand(ent, target, ENTITY_STATES.ATTACK);
    // The cap is over his eyes: he blunders about until he can shake it back
    if (ent.blind > 0) {
      ent.blind--;
      if (ent.blind % 45 === 0) ent.direction = Math.random() < 0.5 ? DIRECTIONS.EAST : DIRECTIONS.WEST;
      ent.entState = ENTITY_STATES.WALK;
      return true;
    }
    if (!target.isAlive || !target.villager || target.isChild || target.hatless) return false;
    if (!touching) return AISystem.approach(ent, target);
    target.hatless = true;
    ent.trophies++;
    ent.yank = 40;
    ent.blind = 180;
    target.startPanic();
    scene.kingdom.delta('morale', -1);
    scene.village.notify(`Le Petit Empereur has annexed ${target.name ?? 'a peasant'}'s hat!`);
    return true;
  },

  HOWL: ({ ent }) => {
    ent.howling = (ent.howling ?? 0) + 1;
    ent.entState = 'HOWLING';
    ent.holdX    = true;
    if (ent.howling < 120) return true;
    ent.howled   = true;
    ent.entState = 'WALKING';
    return true;
  },

  PROWL: ({ ent, target, touching, AISystem, scene }) => {
    ent.hurry = true;
    if (!target.building) return target.isAlive && !target.penned && AISystem.chaseAndStrike(ent, target, touching);
    if (!scene.village.pens?.inside(target.building).length) return false;
    if (!touching) return AISystem.approach(ent, target);
    scene.village.pens.burst(target.building, 'The wolves have opened the gate. Nobody knows who taught them.');
    return true;
  },

  // Brave in company, and only towards people on their own in the dark. Never children
  POUNCE: ({ ent, target, touching, AISystem, scene }) => {
    if (!target.isAlive || !target.villager || target.isChild || target.calling || target.torch || packAt(ent, scene) < 2) return false;
    return AISystem.chaseAndStrike(ent, target, touching);
  },

  // Geese, fire, and, for a wolf with no friends left, anyone with a spear
  WOLF_DREAD: ({ ent, target, ENTITY_STATES, scene }) => {
    if (!target.isAlive || target.s_type === ent.s_type) return false;
    const gap   = Math.abs(target.x - ent.x);
    const armed = target.faction === 'village' && target.calling && target.QP.includes('IS_DANGEROUS');
    const scary = (target.QP.includes('IS_BEAST') && gap < 140) || (target.torch && gap < 80) || (armed && gap < 170 && packAt(ent, scene) < 2);
    if (!scary) return false;
    ent.turnAway(target);
    ent.entState = ENTITY_STATES.WALK;
    ent.hurry    = true;
    return true;
  },

  // The goose is a terror to every man, woman and child. Monsters are not impressed.
  BEAST_DREAD: ({ ent, target, ENTITY_STATES }) => {
    if (!target.isAlive || !target.QP.includes('IS_BEAST')) return false;
    if (Math.abs(target.x - ent.x) > 100) return false;
    ent.turnAway(target);
    ent.entState = ENTITY_STATES.WALK;
    ent.startPanic();
    return true;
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
    base:       'public/res',
    background: 'public/background-flat.webp',
  },

  // Sheets loaded before the game starts. Only what is on the map from the first minute
  // belongs here: every one added makes everybody wait longer.
  loadFirst: ['PEASANTMAN', 'PEASANTWOMAN', 'SOLDIER'],

  // Every creature with a sheet. Those not above load during play in this order, so keep
  // it soonest first. Anything needed early jumps the queue.
  atlasEntities: [
    'PEASANTMAN', 'PEASANTWOMAN', 'SOLDIER',
    'POXYMAN', 'POXYWOMAN', 'BARD', 'PRIEST', 'PIKEMAN',      // the first day: illness and new jobs
    'SATYR', 'DOG', 'GOAT', 'BAREMAN', 'BAREWOMAN', 'PIG', 'GOOSE', 'UNDEAD',
    'MILLER', 'BAKER', 'ALEWIFE',                             // trades
    'KILLER_RABBIT', 'WOLF', 'STAG', 'GRIFFIN', 'PROPHET', 'ACOLYTE',
    'ARCHER', 'VIKING_THROWER', 'BERSERKER', 'SNAIL', 'WYVERN',
  ],

  // Entities that can be taken apart (public/res/<NAME>_PARTS.png)
  goreParts: ['SATYR', 'SOLDIER', 'SNAIL', 'PEASANTMAN', 'PEASANTWOMAN', 'POXYMAN', 'POXYWOMAN', 'UNDEAD', 'GRIFFIN', 'WYVERN', 'BARD', 'PRIEST', 'KILLER_RABBIT', 'GOOSE', 'PIG', 'GOAT'],

  // Passive world objects loaded as single images
  staticImages: [
    { key: 'skull', path: 'public/res/skull.webp' },
    { key: 'plant', path: 'public/res/plant.webp' },
    { key: 'carrot', path: 'public/res/carrot.webp' },
    { key: 'cap', path: 'public/res/cap.webp' },
    { key: 'ore',   path: 'public/res/ore.webp'   },
    { key: 'peoplerocks', path: 'public/res/peoplerocks.webp' },
    { key: 'mill',       path: 'public/res/mill.webp',       smooth: true },
    { key: 'mill_sails', path: 'public/res/mill_sails.webp', smooth: true },
    ...['bakehouse', 'flour', 'bread', 'ale_stake'].map(key => ({ key, path: `public/res/${key}.webp`, smooth: true })),
    { key: 'tower',      path: 'public/res/tower.webp',      smooth: true },
    ...['flag', 'body', 'arm', 'gloat', 'grief', 'up', 'wave', 'fury', 'cower'].map(part => (
      { key: `king_${part}`, path: `public/res/king/${part}.webp`, smooth: true }
    )),
    ...['sun', 'moon'].flatMap(who => ['calm', 'laugh', 'horror', 'weep'].map(mood => (
      { key: `sky_${who}_${mood}`, path: `public/res/sky/${who}_${mood}.webp`, smooth: true }
    ))),
    ...['hills', 'cloud_1', 'cloud_2', 'star', 'comet'].map(part => (
      { key: `sky_${part}`, path: `public/res/sky/${part}.webp`, smooth: true }
    )),
    ...['asleep', 'puffing', 'straining', 'furious'].map(face => (
      { key: `sky_wind_${face}`, path: `public/res/sky/wind_${face}.webp`, smooth: true }
    )),
    { key: 'border', path: 'public/res/border.webp', smooth: true },
    { key: 'storehouse', path: 'public/res/storehouse.webp', smooth: true },
    { key: 'brewhouse',  path: 'public/res/brewhouse.webp',  smooth: true },
    { key: 'stein',      path: 'public/res/stein.webp',      smooth: true },
    { key: 'mug',        path: 'public/res/mug.webp',        smooth: true },
    { key: 'ale_splash', path: 'public/res/ale_splash.webp', smooth: true },
    { key: 'hovel',      path: 'public/res/hovel.webp',      smooth: true },
    { key: 'corral', path: 'public/res/corral.webp', smooth: true },
    { key: 'corral_front', path: 'public/res/corral_front.webp', smooth: true },
    { key: 'corral_gate', path: 'public/res/corral_gate.webp', smooth: true },
    { key: 'woodlot',    path: 'public/res/woodlot.webp',    smooth: true },
    { key: 'quarry',     path: 'public/res/quarry.webp',     smooth: true },
    { key: 'well',       path: 'public/res/well.webp',       smooth: true },
    { key: 'log',        path: 'public/res/log.webp',        smooth: true },
    { key: 'stone',      path: 'public/res/stone.webp',      smooth: true },
    ...['', '_peasantman', '_peasantwoman', '_bard', '_soldier', '_priest', '_prophet', '_acolyte'].map(who => (
      { key: `stocks${who}`, path: `public/res/stocks${who}.webp`, smooth: true }
    )),
    { key: 'church', path: 'public/res/church.webp', smooth: true },
    { key: 'grave',  path: 'public/res/grave.webp',  smooth: true },
    { key: 'field',   path: 'public/res/field.webp',   smooth: true },
    { key: 'grain',   path: 'public/res/grain.webp',   smooth: true },
    { key: 'wheat_1', path: 'public/res/wheat_1.webp', smooth: true },
    { key: 'wheat_2', path: 'public/res/wheat_2.webp', smooth: true },
    { key: 'wheat_3', path: 'public/res/wheat_3.webp', smooth: true },
    { key: 'wheat_4', path: 'public/res/wheat_4.webp', smooth: true },
    { key: 'scroll_top',    path: 'public/res/ui/scroll_top.webp'    },
    { key: 'scroll_body',   path: 'public/res/ui/scroll_body.webp'   },
    { key: 'scroll_bottom', path: 'public/res/ui/scroll_bottom.webp' },
  ],

  behaviors: BEHAVIORS,
  goals: GOALS,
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
        { name: PRIORITIES.SIEGE,      score: 1.5 },
        { name: PRIORITIES.GREED,      score: 1 },
      ],
    },
    // Half starved and not very clever. Comes in a pack, for the animals: see wolfPack
    WOLF: {
      e_type: 'Entity',
      QP: [QP.IS_DANGEROUS],
      color: 0x5c5f66,
      faction: 'wolves', called: 'wolf',
      initHP: 3, maxHP: 3,
      height: 33, width: 62, spriteScale: 0.38,
      attackCooldown: 40,       // long enough for the whole snap
      dyingTicks: 130, animFps: { WALKING: 10, ATTACKING: 9, HOWLING: 4, DYING: 4 },   // milks it
      sight: 7, speed: 1,
      run: { distance: 320, rest: 420 },
      rowSight: 2, rowSpeed: 0.022,
      stays: 4500,
      diet: [QP.IS_CORPSE],
      priorities: [
        { name: 'WOLF_DREAD',     score: 20 },
        { name: 'HOWL',           score: 10 },
        { name: PRIORITIES.GRUDGE, score: 6 },
        { name: 'PROWL',          score: 5 },
        { name: PRIORITIES.FOOD,  score: 4.5 },
        { name: 'POUNCE',         score: 4 },
      ],
    },
    // A pest: darts in, nips, flits off, steals what it can. One nip is nothing;
    // three close together are poison.
    WYVERN: {
      e_type: 'Entity',
      QP: [QP.IS_DANGEROUS],
      color: 0x7f8f55,
      initHP: 2, maxHP: 2,
      height: 40, width: 40,
      spriteScale: 0.5,
      hover: 24, dodge: 0.6,    // hard to swat out of the air
      damage: 0.25, venomous: 1, hitAndRun: 80,
      attackCooldown: 40,
      sight: 6.5, speed: 1.5,
      carryLimit: 30,
      rowSight: 2, rowSpeed: 0.025,
      diet: [QP.IS_EDIBLE, QP.IS_CORPSE],
      priorities: [
        { name: PRIORITIES.GREED,      score: 6 },
        { name: PRIORITIES.AGGRESSION, score: 5 },
        { name: PRIORITIES.FOOD,       score: 3 },
        { name: PRIORITIES.SURVIVAL,   score: 2 },
      ],
    },
    // Half-grown and mostly a nuisance to the wheat
    SATYRLING: {
      e_type: 'Entity',
      skins: [{ art: 'SATYR' }],
      QP: [QP.IS_DANGEROUS],
      color: 0x7a1a1a,
      initHP: 1, maxHP: 1,
      height: 38, width: 22,
      spriteScale: 0.21,
      damage: 0.5,
      attackCooldown: 34,
      sight: 9, speed: 1.2,
      rowSight: 1, rowSpeed: 0.015,
      diet: [QP.IS_EDIBLE, QP.IS_CORPSE, QP.IS_CROP],
      priorities: [
        { name: 'LURED',               score: 9 },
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
        { name: PRIORITIES.SIEGE,      score: 1.5 },
        { name: PRIORITIES.GREED,      score: 1 },
      ],
    },
    // Straight out of the margins: small, quick, hard to hit, and armed
    KILLER_RABBIT: {
      e_type: 'Entity',
      QP: [QP.IS_DANGEROUS],
      color: 0x9a968c,
      faction: 'rabbits',
      initHP: 4, maxHP: 4,
      height: 32, width: 24,
      spriteScale: 0.3,
      damage: 2, dodge: 0.35,
      deathToss: 'CARROT',      // where was he keeping it?
      deathTossDelay: 27,       // as he tips over backward
      attackCooldown: 40,
      sight: 10, speed: 1.3,
      rowSight: 2, rowSpeed: 0.025,
      diet: [QP.IS_CROP],
      priorities: [
        { name: PRIORITIES.GRUDGE,     score: 5 },
        { name: PRIORITIES.AGGRESSION, score: 4 },
        { name: PRIORITIES.FOOD,       score: 2 },
        { name: PRIORITIES.SIEGE,      score: 1 },
      ],
    },
    // Le Petit Empereur: collects hats, fears nothing, and goes home after a while
    GOOSE: {
      e_type: 'Entity',
      QP: [QP.IS_DANGEROUS, 'IS_BEAST'],
      color: 0xf4efe2,
      faction: 'geese',
      initHP: 4, maxHP: 4,
      height: 32, width: 28,
      spriteScale: 0.23,
      sight: 10, speed: 1.4,
      rowSight: 3, rowSpeed: 0.02,
      stays: 4500,
      // Worn on his head, one on another: `at` is px above his feet, `step` between hats
      trophy: { art: 'cap', at: 33, step: 5, max: 8, ahead: 5, drop: 4,
                poses: { WALKING: { at: 17, ahead: 22 } } },   // head down, charging
      livestock: true,   // villagers never try to kill it
      bigFoes: 1.4,   // only a creature this much taller will go for it
      priorities: [ { name: 'ANNEX', score: 5 } ],
    },
    // Wants the beer. Drinks it, reels to church, sleeps, and wanders off
    PIG: {
      e_type: 'Entity',
      QP: [QP.IS_DANGEROUS],
      color: 0xe8a090,
      faction: 'pigs',
      kind: 'pig',
      herdable: { food: 3 },
      names: ['Oinketh', 'Hamkin', 'Porkyn', 'Snoutwyn', 'Malkin', 'Nosewise', 'Dame Trotter', 'Grunthilda'],
      initHP: 30, maxHP: 30,   // very hard to kill
      dodge: 0.25,
      height: 32, width: 52,
      spriteScale: 0.26,
      sight: 8, speed: 0.6,
      rowSight: 2, rowSpeed: 0.012,
      livestock: true,   // villagers never try to kill it
      bigFoes: 1.4,   // only a creature this much taller will go for it
      priorities: [ { name: 'TIPPLE', score: 5 } ],
    },
    // Eats anything, starting with whatever you are wearing
    GOAT: {
      e_type: 'Entity',
      QP: [QP.IS_DANGEROUS],
      color: 0x9a7b55,
      faction: 'goats',
      kind: 'goat',
      herdable: { food: 2 },
      names: ['Nibbleth', 'Gnawbert', 'Chewald', 'Holdfast', 'Amiable', 'Clenche', 'Bleatrice', 'Munchard'],
      initHP: 5, maxHP: 5,
      spriteScale: 0.31, animFps: { ATTACKING: 4 }, height: 38, width: 44,
      sight: 9, speed: 0.9,
      rowSight: 2, rowSpeed: 0.018,
      stays: 5400,
      diet: [QP.IS_CROP],
      livestock: true,
      bigFoes: 1.4,
      priorities: [
        { name: 'STRIP',              score: 5 },
        { name: PRIORITIES.FOOD,      score: 3 },
      ],
    },
    // Man's best friend, in his own opinion. Comes once, and stays
    DOG: {
      e_type: 'Entity',
      QP: [],
      color: 0x8a5a3c,
      faction: 'village',
      kind: 'dog',
      names: ['Bragge', 'Ringwood', 'Havegoodday', 'Nameless', 'Smylfeste', 'Troy', 'Sturdy', 'Whitefoot', 'Garlik', 'Jakke', 'Plodder', 'Filthe'],
      poxImmune: true,          // carries it about, and never catches it
      initHP: 6, maxHP: 6, dodge: 0.4,
      height: 30, width: 42, spriteScale: 0.38, carryAt: 0.95,   // in his mouth
      dyingTicks: 115, animFps: { IDLE: 7, WALKING: 11, DYING: 5 },   // a great performance
      sight: 7, speed: 0.95,
      run: { distance: 500, rest: 600 },
      rowSight: 2, rowSpeed: 0.022,
      panics: true,
      priorities: [
        { name: 'FETCH',             score: 20 },   // wounds do not put him off
        { name: PRIORITIES.SURVIVAL, score: 5 },
        { name: 'HEEL',              score: 3 },
      ],
    },
    // A god of the forest, going about as a deer. Nobody is told.
    STAG: {
      e_type: 'Entity',
      QP: [],
      color: 0xf7f2e4,
      faction: 'forest',
      sacred: true, glow: 120, poxImmune: true, dodge: 0.35,
      blood: 0x5f7a4a,          // leaves
      initHP: 6, maxHP: 6,
      height: 84, width: 60,
      spriteScale: 0.4,
      dyingTicks: 160, animFps: { DYING: 3, WALKING: 7 },   // he goes in his own time
      sight: 8, speed: 0.75, stays: 4000,
      run: { speed: 1.9, distance: 600, rest: 1200 },
      rowSight: 2, rowSpeed: 0.014,
      actGap: [200, 500],
      acts: [{ name: 'GRAZING', label: 'Grazing', ticks: 290, fps: 1.8, once: true }],
      priorities: [
        { name: 'BOLT', score: 9 },
        { name: 'BOW',  score: 5 },
      ],
    },
    // A wandering prophet. He notices very little.
    PROPHET: {
      e_type: 'Entity',
      QP: [],
      color: 0xe8dcc0,
      faction: 'village',       // nobody here would hurt him. Monsters might
      initHP: 4, maxHP: 4,
      height: 66, width: 30, spriteScale: 0.48,
      dyingTicks: 130, animFps: { WALKING: 6.5, PREACHING: 2.2, DYING: 4 },   // one last remark
      sight: 6, speed: 0.6,
      rowSight: 1, rowSpeed: 0.015,
      priorities: [
        { name: PRIORITIES.SERVE, score: 6 },
        { name: PRIORITIES.CULT,  score: 5 },
      ],
    },
    ACOLYTE: {
      e_type: 'Entity',
      QP: [],
      color: 0xb7a3d8,
      faction: 'village',
      initHP: 2, maxHP: 2,
      height: 62, width: 30, spriteScale: 0.48,
      dyingTicks: 90, animFps: { WALKING: 6.5, CHEERING: 3, SWOONING: 4 },
      sight: 8, speed: 0.68,
      rowSight: 1, rowSpeed: 0.015,
      panics: true,
      priorities: [
        { name: PRIORITIES.SURVIVAL, score: 5 },
        { name: PRIORITIES.CULT,     score: 4 },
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
      sight: 8, speed: 0.4, run: false,   // shambles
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
      sight: 4, speed: 0.15, damage: 3, run: false,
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
        { art: 'PEASANTMAN',   poxArt: 'POXYMAN',   bareArt: 'BAREMAN',   names: 'men'   },
        { art: 'PEASANTWOMAN', poxArt: 'POXYWOMAN', bareArt: 'BAREWOMAN', names: 'women' },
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
        { name: 'BEAST_DREAD',         score: 25 },
        { name: 'DRESS',               score: 24 },
        { name: 'HERD',                score: 4.05 },
        { name: PRIORITIES.HIDE,       score: 9 },     // small children only
        { name: PRIORITIES.GRUDGE,     score: 8 },
        { name: PRIORITIES.THROW,      score: 7.5 },
        { name: PRIORITIES.DEFEND,     score: 7 },
        { name: PRIORITIES.SURVIVAL,   score: 5 },
        { name: PRIORITIES.SHUN,       score: 4.5 },
        { name: PRIORITIES.DOUSE,      score: 4.75 },
        { name: PRIORITIES.SERVE,      score: 4.7 },   // the condemned
        { name: PRIORITIES.LEAVE,      score: 4.6 },   // the fed up
        { name: PRIORITIES.CULT,       score: 4.55 },  // the converted, and whoever holds on to them
        { name: PRIORITIES.CONSCIENCE, score: 4.3 },   // after an accident
        { name: PRIORITIES.DRINK,      score: 4.2 },
        { name: PRIORITIES.JEER,       score: 4.15 },
        { name: PRIORITIES.LISTEN,     score: 4.12 },
        { name: PRIORITIES.FOLLOW,     score: 4.1 },   // the besotted
        { name: PRIORITIES.WORK,       score: 4 },
        { name: PRIORITIES.GREED,      score: 3 },
        { name: PRIORITIES.FOOD,       score: 2 },
      ],
    },
    // What a villager becomes when given the SOLDIER job. Also an example of a fully
    // drawn creature: see staging/SOLDIER and art/SOLDIER.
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
        { name: 'BEAST_DREAD',         score: 25 },
        { name: 'SNAIL_DREAD',         score: 20 },
        { name: PRIORITIES.GRUDGE,     score: 6 },
        { name: PRIORITIES.DEFEND,     score: 5.5 },
        { name: PRIORITIES.PROTECT,    score: 5 },
        { name: PRIORITIES.ESCORT,     score: 4.5 },   // marching someone to the stocks
        { name: PRIORITIES.AGGRESSION, score: 4 },
        { name: PRIORITIES.HUNT,       score: 3.9 },   // the white stag, if so ordered or so drunk
        { name: PRIORITIES.CULT,       score: 3.85 },
        { name: PRIORITIES.CONSCIENCE, score: 3.83 },
        { name: PRIORITIES.LEAVE,      score: 4.6 },   // the banished
        { name: PRIORITIES.SERVE,      score: 3.8 },
        { name: PRIORITIES.DOUSE,      score: 3.7 },
        { name: PRIORITIES.DRINK,      score: 3.5 },
        { name: PRIORITIES.SHUN,       score: 3 },
        { name: PRIORITIES.SURVIVAL,   score: 1 },
      ],
    },
    // A soldier with a longer weapon: slower, but strikes first.
    PIKEMAN: {
      e_type: 'Entity',
      QP: [QP.IS_DANGEROUS, QP.IS_BLOCKING, QP.IS_FRIENDLY],
      color: 0x8a6a3f,
      skins: [{ art: 'PIKEMAN' }],
      faction: 'village',
      initHP: 6, maxHP: 6,
      height: 67, width: 36,
      spriteScale: 0.48,        // art pixels to game pixels
      sight: 8.5, speed: 0.7,
      rowSight: 2, rowSpeed: 0.02,
      attackCooldown: 55,
      reach: 60,                // the pike lands before anyone can close
      mishap: 0.3,              // green: 3 thrusts in 10 past a neighbour find the neighbour
      vault: 1 / 2500,          // green: the point digs in about once a day on the march
      vaultTip: [203, 75],      // where the point is in ATTACKING frame 0, from the feet
      priorities: [
        { name: 'BEAST_DREAD',         score: 25 },
        { name: 'SNAIL_DREAD',         score: 20 },
        { name: PRIORITIES.GRUDGE,     score: 6 },
        { name: PRIORITIES.DEFEND,     score: 5.5 },
        { name: PRIORITIES.PROTECT,    score: 5 },
        { name: PRIORITIES.ESCORT,     score: 4.5 },   // marching someone to the stocks
        { name: PRIORITIES.AGGRESSION, score: 4 },
        { name: PRIORITIES.HUNT,       score: 3.9 },   // the white stag, if so ordered or so drunk
        { name: PRIORITIES.CULT,       score: 3.85 },
        { name: PRIORITIES.CONSCIENCE, score: 3.83 },
        { name: PRIORITIES.LEAVE,      score: 4.6 },   // the banished
        { name: PRIORITIES.SERVE,      score: 3.8 },
        { name: PRIORITIES.DOUSE,      score: 3.7 },
        { name: PRIORITIES.DRINK,      score: 3.5 },
        { name: PRIORITIES.SHUN,       score: 3 },
        { name: PRIORITIES.SURVIVAL,   score: 1 },
      ],
    },
    // A soldier on the same terms, with a bow. A green one sometimes puts an arrow
    // into a neighbour on the way.
    ARCHER: {
      e_type: 'Entity',
      QP: [QP.IS_DANGEROUS, QP.IS_BLOCKING, QP.IS_FRIENDLY],
      color: 0x8a7a2a,
      skins: [{ art: 'ARCHER' }],
      faction: 'village',
      initHP: 4, maxHP: 4,
      height: 67, width: 36,
      spriteScale: 0.41,
      attackCooldown: 120,
      sight: 11, speed: 0.75,
      rowSight: 3, rowSpeed: 0.02,
      shoots: 'ARROW',
      mishap: 0.25,             // green: 1 arrow in 4 will hit whoever is in the way
      priorities: [
        { name: 'BEAST_DREAD',         score: 25 },
        { name: 'SNAIL_DREAD',         score: 20 },
        { name: PRIORITIES.VOLLEY,     score: 5 },
        { name: PRIORITIES.ESCORT,     score: 4.5 },
        { name: PRIORITIES.CULT,       score: 3.85 },
        { name: PRIORITIES.CONSCIENCE, score: 3.83 },
        { name: PRIORITIES.LEAVE,      score: 4.6 },   // the banished
        { name: PRIORITIES.SERVE,      score: 3.8 },
        { name: PRIORITIES.DOUSE,      score: 3.7 },
        { name: PRIORITIES.DRINK,      score: 3.5 },
        { name: PRIORITIES.SHUN,       score: 3 },
        { name: PRIORITIES.SURVIVAL,   score: 1 },
      ],
    },
    // The axeman. Throws his spare axes, then goes for the stores with the one he has left
    VIKING_THROWER: {
      e_type: 'Entity',
      skins: [{ art: 'VIKING_THROWER' }], called: 'viking',
      QP: [QP.IS_DANGEROUS, QP.IS_BLOCKING],
      color: 0x7a6a3a,
      faction: 'vikings', stays: 5400,   // a day, then home
      initHP: 6, maxHP: 6,
      height: 67, width: 36,
      spriteScale: 0.41,
      attackCooldown: 80,
      sight: 8, speed: 0.75,
      rowSight: 2, rowSpeed: 0.018,
      shoots: 'AXE', ammo: 2,
      plunder: { gold: 15, beer: 5, food: 10 },   // the most one can carry off
      priorities: [
        { name: PRIORITIES.GRUDGE,     score: 6 },
        { name: PRIORITIES.VOLLEY,     score: 5 },
        { name: PRIORITIES.PLUNDER,    score: 4.5 },
        { name: PRIORITIES.AGGRESSION, score: 4 },
        { name: PRIORITIES.SIEGE,      score: 1.5 },
      ],
    },
    // Very hard to kill, and not entirely on anyone's side
    BERSERKER: {
      e_type: 'Entity',
      skins: [{ art: 'BERSERKER' }],
      QP: [QP.IS_DANGEROUS, QP.IS_BLOCKING],
      color: 0x9a2a1a,
      faction: 'vikings', stays: 5400,   // a day, then home
      initHP: 16, maxHP: 16,
      height: 76, width: 42,
      spriteScale: 0.46,
      dodge: 0.25,
      attackCooldown: 30,
      sight: 9, speed: 0.9, run: false,   // BERSERK sets his pace
      rowSight: 2, rowSpeed: 0.025,
      priorities: [
        { name: 'BERSERK',         score: 5 },
        { name: PRIORITIES.SIEGE,  score: 1.5 },
      ],
    },
    PRIEST: {
      e_type: 'Entity',
      QP: [QP.IS_FRIENDLY],
      color: 0x2a3a5a,
      faction: 'village',
      initHP: 3, maxHP: 3,
      height: 66, width: 30,
      spriteScale: 0.48,
      sight: 8, speed: 0.85,     // strides: sinners do not wait
      rowSight: 1, rowSpeed: 0.015,
      priorities: [
        { name: 'BEAST_DREAD',         score: 25 },
        { name: PRIORITIES.SURVIVAL, score: 5 },
        { name: PRIORITIES.SERVE,    score: 4.7 },
        { name: PRIORITIES.DUTY,     score: 4 },
        { name: PRIORITIES.CONSCIENCE, score: 4.2 },
        { name: PRIORITIES.LEAVE,      score: 4.6 },
        { name: PRIORITIES.DRINK,    score: 3 },
      ],
    },
    BARD: {
      e_type: 'Entity',
      QP: [QP.IS_FRIENDLY, 'IS_LOUD'],
      color: 0x6b3a6b,
      faction: 'village',
      initHP: 3, maxHP: 3,
      height: 66, width: 30,
      spriteScale: 0.48,
      sight: 10, speed: 0.5,
      rowSight: 1,
      moodSwing: 6,             // plays on bravely until hurt
      actGap: [240, 600],
      acts: [
        { name: 'PLAYING', label: 'Singing',         ticks: 320, fps: 5,  weight: 3 },
        { name: 'ROCKING', label: 'Rocking out!',    ticks: 270, fps: 11, weight: 2, defiant: true },
        { name: 'SLIDING', label: 'Showing off',     ticks: 84,  fps: 6,  weight: 1.5, once: true, move: 1.8, swoon: true },
      ],
      priorities: [
        { name: 'BEAST_DREAD',         score: 25 },
        { name: 'PERFORM',           score: 20 },
        { name: PRIORITIES.SERVE,    score: 5 },
        { name: PRIORITIES.CONSCIENCE, score: 4.2 },
        { name: PRIORITIES.LEAVE,      score: 4.6 },
        { name: PRIORITIES.DRINK,    score: 4 },
        { name: PRIORITIES.SURVIVAL, score: 1 },
      ],
    },
  },

  projectileDefs: {
    ARROW: { speed: 5, damage: 1, width: 18, height: 3 },
    AXE:   { speed: 4, damage: 2, width: 12, height: 12, spin: 0.35 },
  },

  // Passive objects
  smartObjDefs: {
    SKULL:      { e_type: 'SmartObj', weight: 0.6, burns: 0, QP: [QP.IS_EDIBLE, QP.IS_CARRYABLE],                     spriteScale: 0.5, hp: 2, height: 22, width: 30 },
    PLANT:      { e_type: 'SmartObj', weight: 0.38, QP: [QP.IS_EDIBLE, QP.IS_CARRYABLE, QP.IS_PRETTY],       spriteScale: 0.5, hp: 2, height: 34, width: 26 },
    CARROT:     { e_type: 'SmartObj', weight: 0.45, QP: [QP.IS_EDIBLE, QP.IS_CARRYABLE], color: 0xd67028, spriteScale: 1, hp: 2, height: 18, width: 34 },
    ORE:        { e_type: 'SmartObj', burns: 0, called: 'lump of ore', QP: [QP.IS_VALUABLE, QP.IS_CARRYABLE],                   spriteScale: 0.5, hp: 2, height: 26, width: 31 },
    PEOPLEROCKS:{ e_type: 'SmartObj', burns: 0, called: 'boulder', QP: [QP.IS_VALUABLE, QP.IS_CARRYABLE],                   spriteScale: 0.5, hp: 2, height: 42, width: 54 },
    STEIN:      { e_type: 'SmartObj', weight: 0.55, QP: [QP.IS_CARRYABLE], color: 0x8a5a2c, spriteScale: 0.34, ale: true, hp: 2, height: 18, width: 16 },
    MUG:        { e_type: 'SmartObj', weight: 0.5, QP: [QP.IS_CARRYABLE], color: 0x6b4a2a, spriteScale: 0.34, hp: 2, height: 14, width: 15 },
    // A hat blown off. Not worth picking up, unless you have a bare head, or are the goose
    CAP:        { e_type: 'SmartObj', burns: 0, weight: 0.3, QP: [], color: 0x8a3a2a, hp: 2, height: 10, width: 16, called: 'hat' },
    GRAIN:      { e_type: 'SmartObj', weight: 0.6, called: 'load of wheat', prized: true, QP: [QP.IS_CARRYABLE], color: 0xd9a520, spriteScale: 0.5, sturdy: true, hp: 2, height: 32, width: 20 },
    FLOUR:      { e_type: 'SmartObj', weight: 0.6, called: 'sack of flour', prized: true, QP: [QP.IS_CARRYABLE], color: 0xe8dcc0, spriteScale: 0.5, sturdy: true, hp: 2, height: 32, width: 34 },
    BREAD:      { e_type: 'SmartObj', weight: 0.5, called: 'loaf', prized: true, QP: [QP.IS_CARRYABLE], color: 0xa86a2a, spriteScale: 0.5, sturdy: true, hp: 2, height: 18, width: 25 },
    GRAVE:      { e_type: 'SmartObj', burns: 0, QP: [], color: 0x7a5a3a, spriteScale: 0.5, hp: 2, height: 32, width: 40 },
    LOG:        { e_type: 'SmartObj', weight: 0.85, prized: true, QP: [QP.IS_CARRYABLE], color: 0x7a4a2c, spriteScale: 0.5, sturdy: true, hp: 2, height: 22, width: 39 },
    STONE:      { e_type: 'SmartObj', weight: 0.9, prized: true, burns: 0, QP: [QP.IS_CARRYABLE], color: 0xb9b4a0, spriteScale: 0.5, sturdy: true, hp: 2, height: 21, width: 26 },
  },

  // Entities present at game start — engine spawns these in _populateLayers
  startingSpawns: [
    { type: 'ORE',     layer: 2, x: 500 },
    { type: 'PLANT',   layer: 2, x: 1050 },
    { type: 'ORE',     layer: 3, x: 1000 },
  ],

  // Monsters that wander in from off screen now and then: mostly small ones, alone or
  // in pairs, and once in a while something worse.
  // Times are in ticks, 5400 to a day. No more come while `max` are about.
  wanderers: {
    first: 3600, every: [4500, 8100], pairChance: 0.3, max: 2,
    layers: [2, 3, 4, 5, 7],
    types: [
      { type: 'SATYRLING', weight: 6, pairs: true },
      { type: 'WYVERN',    weight: 4, pairs: true },
      { type: 'SATYR',     weight: 2,   fromDay: 2 },
      { type: 'KILLER_RABBIT', weight: 1.5, fromDay: 3 },
      { type: 'GOOSE',     weight: 2,   fromDay: 2 },
      { type: 'PIG',       weight: 2,   fromDay: 2 },
      { type: 'GOAT',      weight: 2,   fromDay: 2 },
      { type: 'DOG',       weight: 3,   fromDay: 2, unique: true },
      { type: 'GRIFFIN',   weight: 0.6, fromDay: 5, omen: true },   // a comet foretells it
    ],
  },

  // Restocked over time: checks once per `every` ticks, never above `max` on screen
  ambientSpawns: [
    { type: 'ORE',         layers: [2, 3, 4, 5], every: 900,  max: 4 },
    { type: 'PLANT',       layers: [3, 4, 5, 6, 7], every: 1200, max: 3 },
    { type: 'PEOPLEROCKS', layers: [5, 6, 7],    every: 2400, max: 1 },
  ],

  // Wind, from 0 to 1. It gets up every few days, blows along the rows from one side, and
  // shifts anything loose with a lower `weight` than its strength. Days throughout.
  wind: {
    first: 2.5, every: [1.5, 4], lasts: [0.3, 0.7],
    peaks: [{ strength: 0.3, weight: 3 }, { strength: 0.55, weight: 4 }, { strength: 0.8, weight: 2.5 }, { strength: 1, weight: 1 }],
    stages: [
      { from: 0 },   // a breeze is not news
      { from: 0.35, says: 'The wind is getting up.' },
      { from: 0.6,  says: 'Hold on to your hats!' },
      { from: 0.85, says: 'A gale! Anything not tied down is leaving.', mood: 'horror' },
    ],
    over: 'The wind has dropped.',
    hurts: 0.5,    // things this heavy do harm when they hit someone
    snuffs: 0.6,   // strength that blows torches out
    hat: { type: 'CAP', from: 0.55 },
  },

  // Rain, from a drizzle to a downpour. Days throughout, except `quench`.
  rain: {
    first: 1.5, every: [1.5, 3.5], lasts: [0.2, 0.5],
    peaks: [{ strength: 0.35, weight: 4 }, { strength: 0.65, weight: 4 }, { strength: 1, weight: 2 }],
    stages: [
      { from: 0.1, says: 'It is raining. The wheat is delighted.' },
      { from: 0.8, says: 'A downpour! Torches give up.', mood: 'weep' },
    ],
    over: 'The rain has stopped.',
    grow: 1.5,     // wheat grows this much faster again in a downpour
    quench: 500,   // ticks for a downpour to put out a full blaze
    snuffs: 0.5,   // strength that puts torches out
    welcome: 2,    // morale when it sets in
    dreary: 0.5, gloom: 14,   // harder than this, morale drips away
  },

  // Spreads by touch: from the sick, their corpses and their loose limbs
  pox: { startChance: 0.1, spread: 0.1, days: 1, deathChance: 0.3 },

  // Villagers and their jobs. A villager with a job walks to its workplace, works
  // there for `workTicks`, then carries what they `makes` to the storehouse.
  village: {
    villagerType: 'PEASANT',
    deathMorale:  3,
    founders:     { SOLDIER: 2 },   // how many of the first villagers start in a job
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
    // Idle ones get bored `every` so many days, and wander into a building with `shoos`.
    // Whoever works there shouts one of them for `ticks`, and is too `cross` to work.
    childhood: { ticks: 16200, size: 0.5, hp: 0.5, damage: 0.25, speed: 0.75, morale: 3,
                 mischief: { every: [0.6, 1.4], ticks: 360, cross: 240 } },
    // Needs a building that yields beer. They drink at `evening`, 0 to 1 through the day.
    ale: { drunkards: 0.12, morale: 0.3, dry: 0.4, evening: 0.6 },
    // Nobody left to rule
    solitude: {
      days: 2, event: 'alone', price: 150, bring: { terms: 3, pay: 4 },
      mercy: { days: 7, beer: 0.5 }, larder: 30, spirits: 50,
      mutters: [
        'Farmer! ... Farmer? ... Anyone?',
        'I have appointed a turnip Captain of the Guard. It is doing well.',
        'I raised taxes this morning. I paid them. I resent it.',
        'Has it always been this quiet?',
        'The turnip and I are no longer speaking.',
        'I think I see someone on the road! Act popular!',
      ],
      sorry: 'I am s... I am sss... I am SORRY. There. Who wants a job?',
      truceOver: 'Seven days! The stocks are open again!',
      pay: 'Pay them GOLD gold, and promise nothing',
      again: 'Another family at the gate. They have heard about the last lot, and the lot before that. Thy word is worth nothing now. They will take money.',
      over: {
        label: 'Long Live the King',
        description: 'After DAYS of rule there is nobody left to say it. The tower still stands. At night a voice can be heard from the top, telling a turnip to sit up straight.',
      },
    },
    // Working pace at morale 0 and 100. Below `low` people leave; above `high`, if there
    // are beds, they come. `leave` and `arrive` are how many a day.
    spirits: { slow: 0.6, quick: 1.3, low: 25, high: 75, leave: 1, arrive: 0.5 },
    // What people do after one of them kills another by accident. `cold` is the share born
    // without a conscience: every few days (`accidents`) they have an accident of their own.
    conscience: {
      cold: 0.05, accidents: [3, 6], keeps: 0.6,
      event: 'judgment', scapegoat: 'Le Petit Empereur',
      // How a story grows in the telling. NAME did it to WHO, with a TOOL
      tales: [
        "It was NAME's TOOL that hit WHO. An accident.",
        'NAME hit WHO with a TOOL.',
        'NAME never could stand WHO.',
        'NAME is a WITCH.',
      ],
      scapegoatSays: {
        pardon: 'Le Petit Empereur has been pardoned. He does not accept.',
        stocks: 'Nobody is willing to go and fetch the goose.',
        banish: 'The goose has been told to leave. He has told you to leave.',
        family: 'The family would rather not upset the goose.',
      },
      keepsakes: ['left shoe', 'good spoon', 'comb', 'favourite turnip', 'belt', 'Sunday hat'],
      words: {
        sorry:    ['Sorry, NAME!', 'Mind thyself, NAME!', 'I did not see thee, NAME!'],
        mourn:    ['I am sorry, NAME.', 'It should have been me, NAME.', 'I brought thee a turnip, NAME.'],
        comfort:  ['There was a monster, NAME. Anyone would have thrown it.', 'It was not thy fault, NAME.', 'Thou wert trying to save us, NAME.'],
        confront: ['I saw what happened to NAME.', 'NAME had a name, you know.', 'Look me in the eye. NAME.'],
        shrug:    ['Who?', 'Accidents happen.', 'NAME was very much in the way.'],
        deny:     ['It was the goose.', 'Did anyone see that goose?', 'Terrible, what geese can do.'],
        hush:     ['I do not listen to gossip.', 'Hast thou no work to do?'],
        blackmail: ['I saw what happened to NAME. I am also very thirsty.', 'Poor NAME. Shall we discuss it over thy beer?'],
        pay:      ['Here. Now hush, NAME.', 'Drink it and be quiet, NAME.'],
        admire:   ['Hello again.', 'So well made.', 'Mine now.'],
      },
    },
    dread: ['IS_SNAIL'],        // nobody defends the fields against these
    jobs: {
      FARMER: { label: 'Farmer', color: 0x7a8f3a, workplace: 'FIELD', makes: 'GRAIN', training: { ticks: 21600, pace: 1.6 } },   // four days to master
      WOODCUTTER: { label: 'Woodcutter', color: 0x6b4a2a, workplace: 'WOODLOT', makes: 'LOG', workTicks: 900, accident: 0.025, training: { ticks: 21600, pace: 1.6 } },
      QUARRIER:   { label: 'Quarrier', color: 0x6f7f86, workplace: 'QUARRY', makes: 'STONE', workTicks: 1200, accident: 0.025, training: { ticks: 21600, pace: 1.6 } },
      // Optional trades. Each works on what is delivered to their building, and some cheat
      MILLER: { label: 'Miller', color: 0xbfae84, workplace: 'MILL', needs: 'MILL', only: 'men', wears: 'MILLER',
                training: { ticks: 21600, pace: 1.6 },
                craft: { takes: 'GRAIN', makes: 'FLOUR', ticks: 600, plain: { food: 2 },
                         wind: { calm: 0.6, gust: 1.2, furl: 0.85 },
                         cheat: { chance: 0.25, skim: true, says: 'NAME the miller has his thumb on the scales!' } } },
      BAKER:  { label: 'Baker', color: 0xb8743a, workplace: 'BAKEHOUSE', needs: 'BAKEHOUSE', only: 'women', wears: 'BAKER',
                training: { ticks: 21600, pace: 1.6 },
                craft: { takes: 'FLOUR', makes: 'BREAD', ticks: 600, plain: { food: 2 }, spark: 0.02,
                         cheat: { chance: 0.35, worth: { food: 3 }, says: 'NAME the baker is selling short loaves!' } } },
      ALEWIFE: { label: 'Alewife', color: 0x9a4a2c, workplace: 'BREWHOUSE', needs: 'BREWHOUSE', only: 'women', wears: 'ALEWIFE',
                 training: { ticks: 21600, pace: 1.6 },
                 craft: { takes: 'GRAIN', yields: { beer: 8 }, ticks: 600, plain: { beer: 6 }, sample: 0.25, stake: 'ale_stake',
                          cheat: { chance: 0.35, yields: { beer: 12, morale: -2 }, says: 'NAME the alewife is watering the ale!' } } },
      // Fetches strays home to the pen
      HERDER: { label: 'Herder', color: 0x8a7a4a, workplace: 'CORRAL' },
      PARENT: { label: 'Parent', color: 0xb5412c, workplace: 'HOVEL' },
      // For life: a soldier never farms again, but still eats, drinks and counts as folk
      SOLDIER: { label: 'Soldier', color: 0xa8452f, becomes: 'SOLDIER', only: 'men', forLife: true,
                 training: { ticks: 27000, damage: 2, ranks: ['recruit', 'seasoned', 'hardened', 'veteran'] } },   // five days to double their blows
      // A soldier on the same terms, who reaches further and swings slower
      PIKEMAN: { label: 'Pikeman', color: 0x8a6a3f, becomes: 'PIKEMAN', only: 'men', forLife: true,
                 training: { ticks: 27000, damage: 2, mishap: 0.03, vault: 1 / 20000, ranks: ['recruit', 'seasoned', 'hardened', 'veteran'] } },
      // Shoots from a distance. Practice makes the arrows hurt more and stray less
      ARCHER:  { label: 'Archer', color: 0x8a7a2a, becomes: 'ARCHER', only: 'men', forLife: true,
                 training: { ticks: 27000, damage: 2, mishap: 0.03, ranks: ['recruit', 'seasoned', 'hardened', 'veteran'] } },
      // Lifts spirits while performing, and brings satyrs from far and wide. Also for life.
      BARD:    { label: 'Bard', color: 0x6b3a6b, becomes: 'BARD', only: 'men', forLife: true, cheer: 5, idle: 'Seeking an audience',
                 training: { ticks: 21600, cheer: 1.6 },
                 // Now and then someone watching is smitten, and will not work until she is over him
                 fans: { who: 'women', chance: 0.15, max: 3, complaint: 'Why is nobody in the FIELDS?!' } },
      // Preaches daily, buries the dead, loathes the bard, and arrests sinners when the
      // stocks are empty: the crimes he knows, worst first
      PRIEST:  { label: 'Priest', color: 0x2a3a5a, becomes: 'PRIEST', only: 'men', forLife: true, needs: 'CHURCH', idle: 'Looking for sin',
                 training: { ticks: 21600, cheer: 1.6 },
                 clergy: {
                   cheer: 0.6, most: 4, burial: 2, grave: 'GRAVE', hates: 'BARD',
                   crimes: { lute: 'excessive lute', drunk: 'drunkenness', swoon: 'lewd swooning', greed: 'gluttony', heads: 'handling a severed head', sloth: 'sloth' },
                   inventions: ['humming', 'smiling on a weekday', 'an immodest elbow', 'owning a suspicious turnip', 'whistling at a cow', 'thinking'],
                 } },
    },
    // Torches are lit at dusk. `burns` on a building is how readily it catches.
    fire: {
      spark: 1 / 8,                                            // a day, from nowhere
      torch: { wood: 0.25, pass: 0.01, drunk: 5, thrown: 0.3 },
      mend: 0.5,                                               // of the price of a new one
    },
    // The white stag. Days between visits; `wrath` is the extra chance a day of each
    // misfortune (fire, open gates, monsters, withered wheat) after killing him.
    sacred: {
      type: 'STAG', event: 'white_stag', first: 4, every: [6, 10], rows: [4, 5, 6],
      company: { type: 'GOOSE', chance: 0.35 },
      hunters: ['SOLDIER', 'PIKEMAN'],   // not the archer: the stag is taken on foot
      chase: 150, lost: 'The stag is gone. There will be no venison.',
      favour: 1,
      spare: { morale: -2 }, offer: { morale: 4 }, feast: { food: 40, morale: 6 },
      wrath: { first: 0.1, step: 0.2, most: 0.9, days: 4, hush: 'The forest has gone very quiet.' },
    },
    // Serpentyne and his acolytes. Grown women may follow him out of the village for good
    cult: {
      name: 'Serpentyne', leader: 'PROPHET', follower: 'ACOLYTE', retinue: 3, event: 'prophet',
      first: 6, every: [8, 13], rows: [6], stays: 2600,
      who: 'women', chance: 0.35, convert: 0.3, most: 3, volunteer: 0.35,
      garb: { art: 'ACOLYTE' },
      newNames: ['Moonbeam', 'Dewdrop', 'Willow', 'Starling', 'Cloud', 'Also Moonbeam'],
      sayings: [
        'The snail... is the road.',
        'I have SEEN the other side of the cloth. It is mostly knots.',
        'You are not a farmer. You are a wolf, who farms.',
        'Close your eyes. Now you are the moon. Now open them. Still the moon.',
        'Who among us has truly looked at a turnip?',
        'This is the end. Or possibly the middle.',
      ],
      welcome: { morale: 4 }, oust: { morale: -4 }, stocks: 1800,
      words: {
        convert: 'NAME has put flowers in her hair. She says her name is NEW now.',
        lost:    'NAME has followed the prophet over the edge. She is gone for good.',
        back:    '"Why am I wearing a curtain?" NAME has come to her senses.',
        slain:   'The prophet is dead. He did not foresee it.',
      },
    },
    pens: {
      slip: 0.3,   // chance an animal gets away when first caught
      startledBy: ['VIKING_THROWER', 'BERSERKER', 'GRIFFIN', 'WYVERN'],
    },
    buildings: {
      // The king lives here. If it falls, the game is over.
      TOWER: {
        burns: 0,
        label: "King's tower", color: 0xb9a888, width: 90, height: 173, spriteScale: 0.5,
        shoos: ['There is a CHILD in my tower!', 'It has licked the CROWN. Get it OUT!'],
        seat: { hp: 80, repair: { cost: { stone: 5 }, hp: 20 } },
      },
      FIELD: {
        burns: 1.6,
        label: 'Field', color: 0xb59a52, width: 220, height: 14, slots: 3, spriteScale: 0.5,
        cost: { wood: 10 },
        // Sown, tended until ripe, then reaped. Untended wheat grows at a quarter speed.
        crop: {
          label: 'wheat', art: 'wheat', stages: 4, plants: 5, height: 50, color: 0x7a8f3a,
          sowTicks: 150, growTicks: 1500, reapTicks: 150, untended: 0.25,
        },
      },
      // The herder brings strays here. They pay by the day, until something sets them off.
      CORRAL: { burns: 0.8, label: 'Corral', color: 0x8a6a3a, width: 250, height: 70, spriteScale: 0.5, slots: 1, doorAt: 0.5,
                cost: { wood: 25 }, pen: { holds: 4, lift: 24 },
                attracts: ['PIG', 'GOAT'] },   // one of each turns up when it is built
      // Without one, people can only beat at a fire with whatever is to hand
      WELL:       { label: 'Well', color: 0x7f8a8c, burns: 0, width: 38, height: 56, spriteScale: 0.5, water: true, cost: { wood: 5, stone: 15 } },
      // Bought with gold, so a village that runs out of wood can still recover
      WOODLOT:    { burns: 1.2, label: 'Woodlot', color: 0x5f7a4a, width: 112, height: 120, spriteScale: 0.5, slots: 2, cost: { gold: 30 },
                    shoos: ['That axe is not a toy!', 'Out from under the tree!'] },
      QUARRY:     { burns: 0.1, label: 'Quarry', color: 0x7f8a8c, width: 109, height: 105, spriteScale: 0.5, slots: 2, cost: { gold: 40 },
                    shoos: ['Put down the rock!', 'We do not eat gravel!'] },
      STOREHOUSE: { label: 'Storehouse', color: 0x8a6a48, width: 115, height: 85, spriteScale: 0.5, stores: true,
                    cost: { wood: 30, stone: 10 } },
      MILL:       { label: 'Mill',       color: 0xa8603c, width: 88, height: 178, spriteScale: 0.5, stores: true, accepts: ['GRAIN'], slots: 1,
                    sails: { art: 'mill_sails', height: 105 }, cost: { wood: 40, stone: 20 },
                    shoos: ['Get thee off the sails!', 'Who sneezed in the flour?'] },
      // Farmers choose between this and the mill
      BREWHOUSE:  { label: 'Brewhouse',  color: 0x9a5a3c, width: 112, height: 100, spriteScale: 0.5, stores: true, accepts: ['GRAIN'], slots: 1,
                    yields: { GRAIN: { beer: 6 } }, cost: { wood: 25, stone: 10 },
                    shoos: ['That is not a bathtub!', 'Out of the barrel!'] },
      BAKEHOUSE:  { burns: 0.9, label: 'Bakehouse', color: 0xb8743a, width: 112, height: 110, spriteScale: 0.5, stores: true, accepts: ['FLOUR'], slots: 1,
                    cost: { wood: 30, stone: 20 },
                    shoos: ['Who hath bitten every loaf?', 'Out, thou crumb thief!'] },
      CHURCH:     { burns: 0.3, label: 'Church', color: 0xcfc4a4, width: 137, height: 129, spriteScale: 0.5, doorAt: 0.58, cost: { wood: 30, stone: 25 },
                    shoos: ['That is the HOLY water!', 'Get down from the altar!'] },
      // Half a day of turnips. Sobers up drunkards and cures the besotted.
      STOCKS:     { burns: 0.5, label: 'Stocks', color: 0x7a5a3a, width: 52, height: 75, spriteScale: 0.5,
                    holds: { ticks: 2700, pelt: 0.25, most: 4, raise: true } },
      HOVEL: {
        burns: 1.3,
        label: 'Hovel', color: 0xd8c49a, width: 95, height: 80, spriteScale: 0.5, slots: 2, doorAt: 0.42, houses: 4,
        cost: { wood: 20, stone: 5 },
        // A man and a woman, half a day undisturbed, and enough food make a child
        family: {
          couple: ['men', 'women'], ticks: 2700, food: 10,
          // `after` a share of that time, there is a `chance` the nearest child comes home
          walkIn: { after: 0.25, chance: 0.5, ticks: 420, words: ['We were just wrestleth!'] },
        },
      },
    },
    startingBuildings: [
      { type: 'TOWER',      layer: 3, x: 575 },
      { type: 'STOREHOUSE', layer: 4, x: 555 },
      { type: 'MILL',       layer: 4, x: 740 },
      { type: 'HOVEL',      layer: 3, x: 90 },
      { type: 'HOVEL',      layer: 3, x: 330 },
      { type: 'HOVEL',      layer: 3, x: 910 },
      { type: 'HOVEL',      layer: 4, x: 1050 },
      { type: 'WELL',       layer: 5, x: 600 },
      { type: 'STOCKS',     layer: 5, x: 430 },
      { type: 'FIELD',      layer: 5, x: 180 },
      { type: 'FIELD',      layer: 6, x: 820 },
    ],
  },

  // Kingdom resource model
  kingdom: {
    defaults: {
      gold:       100,
      food:       40,
      beer:       0,
      wood:       50,
      stone:      30,
      population: 12,
      morale:     70,
      filth:      0,      // hidden: rises as uneaten corpses rot
      day:        1,
    },
    rates: { foodPerFolk: 1, starvation: 2 },   // per day
    resources: ['gold', 'food', 'beer', 'wood', 'stone', 'population', 'morale', 'day'],
    labels: {
      gold:       'GOLD',
      food:       'FOOD',
      beer:       'BEER',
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
