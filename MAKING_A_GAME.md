# Making a New Game with the Layer Engine

The engine renders a pseudo-3D scene of horizontal rows — lower rows are closer and bigger, upper rows are distant and smaller. Entities walk, fight, eat, and die on these rows. You bring content; the engine brings the stage.

---

## 1. Copy the game folder

```
cp -r js/game js/mygame
```

Edit `index.html` to point at the new entry:

```html
<script type="module" src="js/mygame/main.js"></script>
```

---

## 2. `config.js` — everything that makes your game yours

This single file is the full contract between your game and the engine.

```js
export const GAME_CONFIG = {
  title: 'MY GAME',           // shown on loading screen

  assets: {
    base:       '/public/res',          // root for entity sprites
    background: '/public/my-bg.png',    // horizon image (optional)
    sunMoon:    '/public/sun_moon.png', // rotating disc (optional)
  },

  atlasEntities: ['TROLL'],   // packed with pack-entity.js
  frameSheet:    {},           // legacy individual-frame entities (see §5)

  staticImages: [              // passive world objects loaded as images
    { key: 'barrel', path: '/public/res/barrel.png' },
  ],

  entityDefs:   { ... },      // AI-driven creatures (see §3)
  smartObjDefs: { ... },      // passive objects (see §3)
  startingSpawns: [ ... ],    // what appears at game start (see §4)

  kingdom: {
    defaults:  { gold: 100, population: 20 },   // starting resource values
    resources: ['gold', 'population'],           // order = HUD column order
    labels:    { gold: 'GOLD', population: 'FOLK' },
  },

  events: {
    defs:     [ ... ],        // event definitions (see §6)
    outcomes: { ... },        // outcome handlers (see §6)
  },
};
```

---

## 3. Entity definitions

### AI-driven creature

```js
entityDefs: {
  TROLL: {
    e_type: 'Entity',
    QP: ['IS_DANGEROUS', 'IS_BLOCKING'],  // queryable properties (see §3a)
    initHP: 5, maxHP: 5,
    height: 70, width: 55,    // pixels at scale 1.0 (layer 6, closest row)
    sight: 1,                 // sight range = sight × width
    speed: 0.8,               // pixels moved per tick
    priorities: [             // AI picks highest score each tick
      { name: 'AGGRESSION', score: 6 },
      { name: 'SURVIVAL',   score: 2 },
      { name: 'FOOD',       score: 1 },
    ],
  },
}
```

### Passive object (SmartObj)

```js
smartObjDefs: {
  BARREL: {
    e_type: 'SmartObj',
    QP: ['IS_VALUABLE', 'IS_CARRYABLE'],
    hp: 2, height: 30, width: 24,
  },
}
```

### 3a. Queryable properties (QP)

| Tag | Meaning |
|---|---|
| `IS_DANGEROUS` | AI with AGGRESSION/PROTECT will target this |
| `IS_BLOCKING` | can be collided with |
| `IS_EDIBLE` | AI with FOOD priority will eat this |
| `IS_CARRYABLE` | AI with GREED priority will approach this |
| `IS_VALUABLE` | same as above |
| `IS_FRIENDLY` | player-side unit |
| `IS_PRETTY` | flavour/future use |

### 3b. Priority names

| Name | Behaviour |
|---|---|
| `AGGRESSION` | chase and attack nearest entity |
| `SURVIVAL` | flee from nearest entity |
| `FOOD` | chase and eat nearest IS_EDIBLE |
| `GREED` | walk toward nearest IS_VALUABLE |
| `PROTECT` | charge and attack nearest IS_DANGEROUS |
| `WANDER` | (reserved, no behaviour yet) |

---

## 4. Starting spawns

Entities placed on screen at game start:

```js
startingSpawns: [
  { type: 'TROLL',   layer: 3, x: 200 },
  { type: 'TROLL',   layer: 4, x: 800 },
  { type: 'PEASANT', layer: 2, x: 500 },
]
```

**Layer guide:**

| Layer | Distance | Scale | Feel |
|---|---|---|---|
| 0 | sky | 0.40 | background only — no entities |
| 1 | far horizon | 0.50 | background only — no entities |
| 2 | distant | 0.60 | first valid gameplay row |
| 3 | mid-far | 0.70 | |
| 4 | mid | 0.80 | |
| 5 | mid-near | 0.90 | |
| 6 | foreground | 1.00 | largest, closest |

Layers 0–1 are sky/horizon. Engine clamps any spawn below layer 2 up to 2.

---

## 5. Adding sprite animations

### Recommended: atlas workflow

1. Drop frames into staging folders:

```
staging/
  TROLL/
    IDLE/       frame_00.png, frame_01.png, ...
    WALKING/    frame_00.png, ...
    ATTACKING/  frame_00.png, ...
    DYING/      frame_00.png, ...   (optional)
```

2. Pack:

```bash
node scripts/pack-entity.js TROLL
# → public/res/TROLL.png + public/res/TROLL.json

node scripts/pack-entity.js TROLL --preview
# opens browser preview of all states
```

3. Add to config:

```js
atlasEntities: ['TROLL'],
```

Done. Engine auto-builds animations from the atlas frame names.

### Legacy: individual frames

If sprites are already individual PNGs named `ENTITY_STATE_00.png`:

```js
frameSheet: {
  TROLL: {
    IDLE:      Array.from({ length: 8 },  (_, i) => `TROLL_IDLE_${String(i).padStart(2,'0')}.png`),
    WALKING:   Array.from({ length: 10 }, (_, i) => `TROLL_WALKING_${String(i).padStart(2,'0')}.png`),
    ATTACKING: Array.from({ length: 6 },  (_, i) => `TROLL_ATTACKING_${String(i).padStart(2,'0')}.png`),
  },
},
```

Place files at `public/res/TROLL/TROLL_IDLE_00.png` etc.

---

## 6. Events

Events fire randomly based on weight and trigger conditions. Each event shows a scroll modal; player picks a choice; outcome runs.

```js
events: {
  defs: [
    {
      id:          'bridge_troll',
      label:       'Troll at the Bridge',
      description: 'A troll has taken up residence under the old stone bridge.',
      weight:      8,                          // higher = fires more often
      trigger:     (k) => k.get('day') > 3,   // k = Kingdom instance
      spawn:       [{ type: 'TROLL', layer: 4, count: 1 }],  // spawned on fire
      choices: [
        { label: 'Pay the toll (10 gold)', cost: { gold: 10 }, outcome: 'troll_paid'   },
        { label: 'Send a hero',            cost: { gold: 25 }, outcome: 'troll_slain'  },
        { label: 'Avoid the bridge',       cost: {},           outcome: 'trade_suffers' },
      ],
    },
  ],

  outcomes: {
    troll_paid:    (k) => k.delta('morale', -5),
    troll_slain:   (k) => { k.delta('morale', 15); },
    trade_suffers: (k) => { k.delta('gold', -10); k.delta('morale', -8); },
  },
}
```

**Kingdom methods available in triggers and outcomes:**

| Method | Description |
|---|---|
| `k.get('resource')` | read a value |
| `k.delta('resource', n)` | add/subtract (clamped at 0) |
| `k.set('resource', n)` | set directly |
| `k.spend({ gold: 10 })` | deduct costs, returns false if can't afford |

---

## 7. main.js — wiring it up

```js
import { GAME_CONFIG } from './config.js';
import { BootScene  } from '../engine/scenes/BootScene.js';
import { LayerScene } from '../engine/scenes/LayerScene.js';
import { HUDScene   } from '../engine/scenes/HUDScene.js';
import { SCREEN, PALETTE } from '../engine/constants.js';

const game = new Phaser.Game({
  type:   Phaser.AUTO,
  width:  SCREEN.WIDTH,
  height: SCREEN.HEIGHT,
  parent: document.body,
  scene:  [BootScene, LayerScene, HUDScene],
  scale:  { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  render: { antialias: false, roundPixels: true },
  callbacks: {
    preBoot: (g) => g.registry.set('config', GAME_CONFIG),
  },
});
```

That's it. The engine reads everything else from the registry.

---

## 8. Checklist for a new game

- [ ] Copy `js/game/` → `js/mygame/`
- [ ] Update `index.html` script src
- [ ] Edit `config.js`: title, assets, kingdom resources
- [ ] Define `entityDefs` for your creatures
- [ ] Add sprite frames to `staging/` and pack them
- [ ] Add entity names to `atlasEntities`
- [ ] Set `startingSpawns`
- [ ] Write event `defs` and `outcomes`
- [ ] Open `http://localhost:3001` and play

---

## Engine file map (don't edit these)

```
js/engine/
  constants.js          SCREEN, LAYERS, QP, PRIORITIES, PALETTE
  Entity.js             Entity + SmartObj data models
  AISystem.js           per-layer AI tick
  Kingdom.js            resource model + drain logic
  EventSystem.js        weighted random events
  scenes/
    BootScene.js        loads assets, builds animations, reads config from registry
    LayerScene.js       renders layers, runs AI, spawns entities
    HUDScene.js         top bar + scroll modal
```
