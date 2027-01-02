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

// Night falls at DUSK (time of day) over FADE, and lifts as long before dawn. DARK_SIGHT is
// the share of their sight people keep without a light, GLOW how far a torch lights the
// ground, THROW and RANGE how near a target must be to throw one and how far it flies.
//
// A blaze begins at START and is at its worst after GROW ticks, when it would take DEVOUR
// more to eat the building. SPREAD is the chance per tick that it jumps to timber right
// next door, LEAP how far it can, ROW_GAP how far apart rows count for that. BUCKET, BEAT
// and BEER are what each takes off a blaze, or adds; FILL and POUR the ticks they take.
//
// Someone on fire burns for BURN ticks, losing HURT every HURT_EVERY, and sets light to
// what they pass at HUMAN_TORCH. GRIEF is the morale lost with a building.
export const FIRE = {
  DUSK: 0.5, FADE: 0.08, DARK_SIGHT: 0.2, GLOW: 150, THROW: 230, RANGE: 420, RELIGHT: 900,
  START: 0.12, GROW: 1500, DEVOUR: 1500, SPREAD: 1 / 900, LEAP: 130, ROW_GAP: 60,
  BUCKET: 0.16, BEAT: 0.003, BEER: 0.05, FILL: 40, POUR: 40,
  BURN: 240, HURT: 0.5, HURT_EVERY: 80, HUMAN_TORCH: 0.12, GRIEF: 3,
};

// The priest. REACH is how far he sees sin and is heard, GAP how close he stands (px at
// full scale). LASTS is how many ticks each duty takes once he gets there, PATIENCE when
// he gives up on it. SAVES is the chance a sermon cures each sinner listening, TEMPER
// how many times he denounces his enemy before making demands, FEUD the ticks between.
export const CLERGY = {
  REACH: 300, GAP: 26, PATIENCE: 2400, SAVES: 0.5, TEMPER: 3, FEUD: 1500, PARDON: 2, PINTS: 4,
  LASTS: { preach: 780, bury: 300, accuse: 150, denounce: 320 },
  SENTENCE: 1350, GRAVE: 10800,
};

// A travelling preacher. SERMON ticks each; REACH is how far he is heard (px at full scale),
// times MARTYR from the stocks. After HEARD sermons a listener may be converted. The crowd
// stands GAP px from him and SPACE apart. A convert held by one person moves on one tick in
// DRAG and wriggles free with chance SLIP per tick; NEAR is how close a volunteer must be.
export const CULT = { SERMON: 480, REACH: 330, MARTYR: 1.6, HEARD: 2, GAP: 26, SPACE: 36, DRAG: 3, SLIP: 1 / 450, NEAR: 170 };

// Venom builds up bite by bite and wears off at 1 per FADE ticks. At DEADLY it takes
// hold, costing HURT hp every EVERY ticks until it falls below SAFE. Beer cures it.
export const VENOM = { DEADLY: 3, SAFE: 2, FADE: 1200, HURT: 0.5, EVERY: 240 };

export const PANIC = { RADIUS: 200, SPREAD_LOSS: 30 };

// Running, to flee or to charge. SPEED multiplies a creature's walk, up to TOP. Each has
// breath for DISTANCE px at full scale, then is winded and walks until READY (a share of
// it) is back; REST is the ticks from empty to full. CHARGE is how near an enemy must be,
// in px at full scale, before the attacker breaks into a run. Override per def with `run`.
export const RUN = { SPEED: 1.6, TOP: 2, DISTANCE: 260, REST: 900, READY: 0.5, CHARGE: 150 };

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

// Accidents between villagers, and living with them. Guilt runs 0 to 1: it SHOWS above
// a point, HURT and DEATH add to it, a SECRET adds a little to a witness, RELIEF is what
// a visit to the grave takes off, and it FADEs by so much a day. WITNESSES within SIGHT
// px PONDER for some ticks, then have PATIENCE ticks to act. THROW is how near someone
// must be for a cold-blooded "accident", and SLIP for a clumsy one at work; CAUGHT, the chance a keepsake is noticed.
export const CONSCIENCE = {
  SHOWS: 0.25, HURT: 0.15, DEATH: 0.8, SECRET: 0.3, RELIEF: 0.12, FADE: 0.08,
  WITNESSES: 2, SIGHT: 260, PONDER: 420, PATIENCE: 2700, TALK: 300, THROW: 170, CAUGHT: 0.35,
  SLIP: 110, GREEDY: 0.55, BLABS: 0.5, CRACKS: 0.25,   // a conscience below GREEDY may blackmail; CRACKS a day under it
};

// Tales pass between people within NEAR px, with a PAUSE of some ticks after each telling.
// Each time there is a chance that it GROWS, or a MIXUP over who it was. The worse it is,
// the likelier it is taken to the king (REPORT, by stage). Culprits with a conscience above HONEST do not DENY it, and
// those above UPRIGHT may refuse to listen.
export const GOSSIP = {
  EVERY: 30, NEAR: 60, PAUSE: [500, 1200], LASTS: 13500, GROWS: 0.65, MIXUP: 0.1, REPORT: [0, 0.06, 0.18, 0.35],
  HONEST: 0.7, DENY: 0.5, UPRIGHT: 0.9,
};

// How far people TRUST the king to judge, what a good or bad ruling does to it, and how
// many ticks a GRUDGE lasts
export const JUSTICE = { TRUST: 0.85, GAIN: 0.1, LOSE: 0.25, LOW: 0.4, GRUDGE: 32400 };

// How often something thrown or shot by the village can hit one of its own children
export const CHILD_RISK = 0.05;

// A child thrown out of doors: TICKS in the air, px FAR and HIGH at full scale
export const BOOT = { TICKS: 40, FAR: 80, HIGH: 45 };

// The king keeps up his alarm for this many ticks after the last blow to his tower
export const SIEGE_ALARM = 120;

export const RAID = { BITE: 0.2, ALARM: 600, APPETITE: 0.3, HUNT: 3600 };   // HUNT: when the king sends soldiers after something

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
  PLUNDER:    'PLUNDER',
  HUNT:       'HUNT',
  CULT:       'CULT',
  CONSCIENCE: 'CONSCIENCE',
  VOLLEY:     'VOLLEY',
  DRINK:      'DRINK',
  FOLLOW:     'FOLLOW',
  SERVE:      'SERVE',
  ESCORT:     'ESCORT',
  JEER:       'JEER',
  LEAVE:      'LEAVE',
  DUTY:       'DUTY',
  LISTEN:     'LISTEN',
  DOUSE:      'DOUSE',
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
