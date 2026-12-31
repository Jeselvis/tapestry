// The map. The village panel is added to the right of it, not taken out of it.
export const SCREEN = { WIDTH: 1200, HEIGHT: 780, PANEL: 200 };

export const LAYERS = {
  COUNT:          8,     // the last row walks along the border, in front of the picture
  ROW_HEIGHT:     81,    // px on screen, before perspective
  ROW_REACH:      80,    // how far apart rows count as being, when judging distance
  HUD_OFFSET:     58,
  BASE_SCALE:     0.4,
  SCALE_STEP:     0.1,
  GAMEPLAY_START: 2,
};

// Perspective scale of a row: far rows are smaller
export const rowScale = row => LAYERS.BASE_SCALE + row * LAYERS.SCALE_STEP;

// Overall walking speed multiplier for every creature on every row
export const WALK_SPEED = 1.1;

// Draw order: nearer (lower on screen) rows are drawn over farther ones.
// Accepts fractions for things between rows.
export const rowDepth = row => 20 + row;

export const DIRECTIONS = { EAST: 0, WEST: 1 };

export const ENTITY_STATES = {
  IDLE:     'IDLE',
  WALK:     'WALKING',
  ATTACK:   'ATTACKING',
  EAT:      'EATING',
  WORK:     'WORKING',
  DRINK:    'DRINKING',
  CHEER:    'CHEERING',
  SWOON:    'SWOONING',
  WEEP:     'WEEPING',
  PREACH:   'PREACHING',
  DENOUNCE: 'DENOUNCING',
  ACT:      'ACTING',    // performing one of its `acts`
  DYING:    'DYING',
  DEAD:     'DEAD',
};

export const QP = {
  IS_EDIBLE:    'IS_EDIBLE',
  IS_CORPSE:    'IS_CORPSE',
  IS_LIVING:    'IS_LIVING',   // in a diet: anything alive that is not an ally
  IS_CROP:      'IS_CROP',     // growing, not yet ripe
  IS_CARRYABLE: 'IS_CARRYABLE',
  IS_VALUABLE:  'IS_VALUABLE',
  IS_DANGEROUS: 'IS_DANGEROUS',
  IS_BLOCKING:  'IS_BLOCKING',
  IS_PRETTY:    'IS_PRETTY',
  IS_FRIENDLY:  'IS_FRIENDLY',
};

// Game logic runs in fixed ticks, 60 per second, whatever the screen's frame rate.
// After a long stall, at most MAX_TICKS_PER_FRAME are caught up and the rest dropped.
export const TICK_MS = 1000 / 60;
export const MAX_TICKS_PER_FRAME = 5;

// Creatures look for new targets every this many ticks. They still move,
// chase and strike every tick.
export const THINK_EVERY = 6;

// What people are called as they learn a job: the last one once they have mastered it.
// Their place in the list is how many stars they wear. A job's training can name its own.
export const RANKS = ['novice', 'skilled', 'expert', 'master'];

// Defaults in ticks. Override per entity def.
export const TIMING = {
  ATTACK_COOLDOWN: 30,
  DYING:           60,
  CORPSE:          900,
  HUNGER:          3600,  // from fed to starving
  GRUDGE:          1800,
  PANIC:           150,
};

// Biggest thing a creature can lift, unless its def says otherwise. Bulk is the
// side of a square with the same area: ore 25, a leg about 20, a boulder 53.
export const CARRY_LIMIT = 56;

// Beer, in pints. TIPSY creatures know no fear; DRUNK ones reel, work slowly and miss
// some of their blows. Each pint takes SOBER ticks to wear off. Dutch courage only
// reaches as far as BRAVE px at full scale.
export const ALE = { TIPSY: 0.5, DRUNK: 2.5, SOBER: 1200, MISS: 0.35, BRAVE: 130, SOAKED: 3 };

// Admirers. REACH, GAP and SLACK are px at full scale: how far a performance carries,
// how close a fan stands, and how far the idol may drift before she sets off again.
// The rest are ticks: FADE apart to forget him, WARY of falling again, SCOLDED back to
// work, FAINT for one swoon, and WOE when he dies.
export const FANS = { REACH: 260, GAP: 22, SLACK: 26, FADE: 5400, WARY: 5400, SCOLDED: 2700, FAINT: 150, WOE: 900 };

// The stocks. REACH is how near people must pass (px at full scale) to stop and throw
// something, WAIT the ticks before they do it again, JEER how long they enjoy it. After
// NIGHT (0 to 1 through the day) an admirer frees him with chance RESCUE per tick.
export const STOCKS = { REACH: 220, WAIT: 900, JEER: 55, NIGHT: 0.8, RESCUE: 1 / 700, ROW_SPEED: 0.015 };

// The priest. REACH is how far he sees sin and is heard, GAP how close he stands (px at
// full scale). LASTS is how many ticks each duty takes once he gets there, PATIENCE when
// he gives up on it. SAVES is the chance a sermon cures each sinner listening, TEMPER
// how many times he denounces his enemy before making demands, FEUD the ticks between.
export const CLERGY = {
  REACH: 300, GAP: 26, PATIENCE: 2400, SAVES: 0.5, TEMPER: 3, FEUD: 1500, PARDON: 2, PINTS: 4,
  LASTS: { preach: 780, bury: 300, accuse: 150, denounce: 320 },
  SENTENCE: 1350, GRAVE: 10800,
};

// Venom builds up bite by bite and wears off at 1 per FADE ticks. At DEADLY it takes
// hold, costing HURT hp every EVERY ticks until it falls below SAFE. Beer cures it.
export const VENOM = { DEADLY: 3, SAFE: 2, FADE: 1200, HURT: 0.5, EVERY: 240 };

export const PANIC = { RADIUS: 200, SPREAD_LOSS: 30, SPEED: 1.6 };

// How near a sick ally may come before SHUN reacts, in px at full scale
export const SHUN_GAP = 35;

// How far low HP / full hunger can raise SURVIVAL / FOOD scores
export const MOOD_SWING = 4;

// Crops lose BITE of their growth to each mouthful. Raiders are hunted for ALARM
// ticks after their last one, and only those hungrier than APPETITE bother.
// Chance that a blow knocks a carried object loose
export const DROP_CHANCE = 0.5;

// Family life. Enemies within THREAT px of a hovel door keep a couple from settling;
// a child who sees one that close bolts for shelter and stays SCARED for a while.
export const FAMILY = { THREAT: 200, SCARED: 300 };

// The king keeps up his alarm for this many ticks after the last blow to his tower
export const SIEGE_ALARM = 120;

export const RAID = { BITE: 0.2, ALARM: 600, APPETITE: 0.3 };

export const PRIORITIES = {
  SURVIVAL:   'SURVIVAL',
  AGGRESSION: 'AGGRESSION',
  FOOD:       'FOOD',
  GREED:      'GREED',
  PROTECT:    'PROTECT',
  GRUDGE:     'GRUDGE',
  THROW:      'THROW',
  WORK:       'WORK',
  DEFEND:     'DEFEND',
  HIDE:       'HIDE',
  SIEGE:      'SIEGE',
  DRINK:      'DRINK',
  FOLLOW:     'FOLLOW',
  SERVE:      'SERVE',
  JEER:       'JEER',
  LEAVE:      'LEAVE',
  DUTY:       'DUTY',
  LISTEN:     'LISTEN',
  SHUN:       'SHUN',
  WANDER:     'WANDER',
};

// Dyed wool on linen: colors of the embroidered art
export const STITCH = {
  linen:      0xf0dfbf,
  navy:       0x1d2a3f,
  terracotta: 0xb5412c,
  ochre:      0xd9a441,
};

// Woodcut / Upstart Crow palette — core visual identity of the engine
export const PALETTE = {
  parchment:    0xf3eadb,
  parchmentDim: 0xe0cfb7,
  ink:          0x1a0f07,
  inkLight:     0x2c1810,
  sepia:        0x8b6914,
  darkSepia:    0x4a3509,
  gold:         0xc8a84b,
  bloodRed:     0x7a1a1a,
  mossGreen:    0x4a5c2a,
};
