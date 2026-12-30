export const SCREEN = { WIDTH: 1200, HEIGHT: 720 };

export const LAYERS = {
  COUNT:          7,
  ROW_HEIGHT:     80,
  HUD_OFFSET:     58,
  BASE_SCALE:     0.4,
  SCALE_STEP:     0.1,
  GAMEPLAY_START: 2,
};

export const DIRECTIONS = { EAST: 0, WEST: 1 };

export const ENTITY_STATES = {
  IDLE:     'IDLE',
  WALK:     'WALKING',
  ATTACK:   'ATTACKING',
  DYING:    'DYING',
  DEAD:     'DEAD',
};

export const QP = {
  IS_EDIBLE:    'IS_EDIBLE',
  IS_CARRYABLE: 'IS_CARRYABLE',
  IS_VALUABLE:  'IS_VALUABLE',
  IS_DANGEROUS: 'IS_DANGEROUS',
  IS_BLOCKING:  'IS_BLOCKING',
  IS_PRETTY:    'IS_PRETTY',
  IS_FRIENDLY:  'IS_FRIENDLY',
};

export const PRIORITIES = {
  SURVIVAL:   'SURVIVAL',
  AGGRESSION: 'AGGRESSION',
  FOOD:       'FOOD',
  GREED:      'GREED',
  PROTECT:    'PROTECT',
  WANDER:     'WANDER',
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
