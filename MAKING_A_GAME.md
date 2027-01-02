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
    base:       'public/res',          // root for entity sprites
    background: 'public/my-bg.png',    // horizon image (optional)
  },

  loadFirst:     ['HERO'],    // sheets loaded before the game starts
  atlasEntities: ['HERO', 'TROLL'],   // every packed sheet; the rest load during play, in this order
  frameSheet:    {},           // legacy individual-frame entities (see §5)

  staticImages: [              // passive world objects loaded as images
    { key: 'barrel', path: 'public/res/barrel.png' },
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

The game loads `.webp` files, which are much smaller than the `.png` originals. The pack script writes both; for any other image under `public/`, run `npm run webp` and point the config at the `.webp`.

## 3. Entity definitions

### AI-driven creature

```js
entityDefs: {
  TROLL: {
    e_type: 'Entity',
    QP: ['IS_DANGEROUS', 'IS_BLOCKING'],  // queryable properties (see §3a)
    initHP: 5, maxHP: 5,
    height: 70, width: 55,    // pixels at scale 1.0 (row 6)
    sight: 1,                 // sight range = sight × width, shrinking with row scale
    rowSight: 0,              // optional: rows it can see above and below its own (default 0)
    speed: 0.8,               // true speed, same on every row (pixels = speed × WALK_SPEED × row scale)
    diet: ['IS_EDIBLE', 'IS_CORPSE'],  // optional: tags it can eat (default ['IS_EDIBLE']); 'IS_LIVING' = anything alive that isn't an ally, 'IS_CROP' = growing crops
    attackCooldown: 30,       // optional: ticks between hits or bites (default 30)
    dyingTicks: 60,           // optional: ticks spent in DYING (default 60)
    corpseTicks: 900,         // optional: ticks before corpse decays (default 900, ~15s)
    corpseHP: 5,              // optional: bites in the corpse (default maxHP)
    priorities: [             // AI tries highest score first each tick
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
| `IS_CORPSE` | set by the engine on death; eaten only if listed in the eater's `diet` |
| `IS_CARRYABLE` | flavour/custom handlers; what can be lifted depends on size (see §3c) |
| `IS_VALUABLE` | flavour/custom handlers |
| `IS_FRIENDLY` | player-side unit |
| `IS_PRETTY` | flavour/future use |

### 3b. Priority names

| Name | Behaviour |
|---|---|
| `AGGRESSION` | chase and attack nearest living entity |
| `SURVIVAL` | flee from nearest living entity |
| `FOOD` | walk to and eat nearest thing matching the entity's `diet` |
| `GREED` | walk to nearest object small enough to lift and pick it up |
| `GRUDGE` | hunt whoever last hurt it, for up to 1800 ticks |
| `THROW` | hurl the carried object at the nearest living non-ally |
| `PROTECT` | charge and attack nearest living IS_DANGEROUS |
| `SIEGE` | attack the king's tower, if near enough to notice it (see §3g) |
| `WORK` | do the assigned job, or carry goods to a store (villagers; see §3g) |
| `DEFEND` | answer an alarm: fight crop raiders or whoever attacks the tower (see §3g) |
| `HUNT` | go after the sacred beast, if ordered to or too drunk to care (see §3g) |
| `CONSCIENCE` | after an accident: visit the grave, confess, or as a witness comfort, confront or tell the king (see §3g) |
| `CULT` | follow a travelling preacher, hold on to someone who is, or chase him off (see §3g) |
| `HIDE` | small children run into the nearest home (see §3g) |
| `DRINK` | go for a beer in the evening, or when poisoned (see §3g) |
| `FOLLOW` | trail after a performer she is besotted with, or mourn him (see §3g) |
| `DUTY`, `LISTEN` | go about a priest's work; stop for a sermon (see §3g) |
| `SERVE`, `JEER`, `LEAVE` | walk to the stocks; throw things at whoever is in them; walk out for good (see §3g) |
| `SHUN` | keep clear of allies with the pox (see §3i) |
| `WANDER` | (reserved, no behaviour yet) |

Priorities are tried from highest score down. If one applies to nothing in view, the next is tried.

Scores shift with mood: wounds raise `SURVIVAL` and hunger raises `FOOD`, each by up to `moodSwing` (default 4, `0` turns it off).

### 3c. Carrying

An entity carries one object at a time. Carried objects move with the carrier and cannot be targeted. They drop where the carrier dies, or when a handler calls `ent.drop()`.

Define `onDeliver({ ent, obj, scene })` in `GAME_CONFIG` to make loot count: when a carrier reaches either screen edge, the object is removed and your function runs. Use `scene.kingdom` to change resources. Without `onDeliver`, objects are simply carried about.

Anything loose can be lifted if it is small enough: objects, severed heads and limbs, shields, shells. Size is `bulk`, the square root of width × height. A creature lifts up to its `carryLimit` (default 56), more once it has grown.

Whatever is carried can be thrown by a `THROW` priority. Bigger things fly slower and hit harder: 1 damage under bulk 30, 2 under 45, 3 above. A SmartObj def can override this with `throwDamage` and `throwSpeed`. Objects break when thrown; body parts bounce off and can be thrown again.

### 3d. Death and corpses

`DYING` → `DEAD` (corpse) → removed. A corpse's QP becomes `['IS_CORPSE']`. Entities with a `FOOD` priority eat it if their `diet` includes `IS_CORPSE`: usually monsters, but any entity can. It fades as it decays and disappears after `corpseTicks`, or sooner if fully eaten. One tick is 1/60 second at any frame rate.

A melee killer that eats corpses (`FOOD` priority and `IS_CORPSE` in its `diet`) stands by its victim until it can eat, unless hurt or frightened.

Define `onCorpseDecay({ ent, scene })` in `GAME_CONFIG` to react when a corpse rots without being fully eaten. `scene.spawnAt(type, layer, x)` can leave something behind.

### 3e. Personality options

All optional, set on an entity def:

| Option | Effect |
|---|---|
| `faction: 'village'` | built-in priorities never attack, flee or throw at members of the same faction |
| `damage: 3` | damage per hit (default 1) |
| `rowSpeed: 0.02` | can change rows, at this many rows per tick; needs `rowSight` to notice other rows |
| `run: { speed: 1.6, top: 2, distance: 260, rest: 900 }` | how it runs, when fleeing or within 150 px of an enemy it is attacking. `speed` multiplies its walk, `top` caps the result, `distance` is how many px (at scale 1.0) it can run before it is winded, `rest` the ticks to recover fully. Once winded it walks until half recovered. Give only what differs from these defaults (`RUN` in constants.js), or `run: false` for what never runs |
| `panics: true` | runs away when `SURVIVAL` triggers, and frightens nearby allies on its row that also panic |
| `gluttony: { every: 3, max: 1.8 }` | grows bigger, tougher and slower every 3 bites, up to 1.8× size |
| `hitAndRun: 80` | after each hit, flees for this many ticks, then turns back |
| `venomous: 1` | each hit adds this much venom. Three points before it wears off (1 per 1200 ticks) is poison: 0.5 HP every 240 ticks, until it fades or the victim drinks beer |
| `dodge: 0.6` | chance that a blow misses it (thrown things do not) |
| `trophy: { art, at, step, max, ahead, drop }` | a `staticImages` picture worn once per `ent.trophies`, stacked from `at` px above the feet; a behavior counts them up (`ANNEX`, the goose). `ahead` moves them toward the way it faces; while `ent.blind`, the newest sits `drop` px low, over the eyes. `poses: { WALKING: { at, ahead } }` moves them when the head does |
| `bigFoes: 1.4` | only a creature at least this many times taller picks a fight with it (`AGGRESSION`) |
| `herdable: { food: 2 }` | can be led to a pen, and pays that much a day while there |
| `skins[].bareArt` | sheet used while `ent.bare` (the goat's doing) |
| `carryAt: 0.95` | how far up its height it holds a severed piece it carries (default 0.6); the dog's are in his mouth |
| `sacred: true` | nobody sees it as prey or foe, and shots pass it by; only `HUNT` can touch it (see `village.sacred`, §3g) |
| `glow: 120` | lights the ground around it at night, this many px at full scale |
| `livestock: true` | `village` creatures never strike it, and `SURVIVAL` does not make them flee it; others may |
| `deathTossDelay: 27` | ticks into dying before `deathToss` flies out (default 0) |
| `deathToss: 'CARROT'` | an object from `smartObjDefs` that flies out as it dies and stays where it lands; it is drawn from the `staticImages` entry named after it in lower case (`carrot`). The killer rabbit uses it |
| `reach: 40` | strikes from this many px beyond touching (a pike) |
| `vault: 1/2500`, `vaultTip: [x, y]` | chance each walking tick that the weapon digs in and pole-vaults its owner; `vaultTip` is the point in `ATTACKING` frame 0, in art px from the feet. Needs a `DYING` sheet of 8 frames. `training: { vault }` is the figure for a master |
| `mishap: 0.3` | chance a blow hits a grown villager standing between; a job's `training: { mishap }` is the figure for a master |
| `acts: [{ name, ticks, fps, weight, once, move, defiant }]` | stops now and then to perform one, picked by `weight`, playing the animation called `name`. `once` plays it a single time, `defiant` marks the one played back at a priest who denounces him. `move` slides forward mid-act. Danger or a blow interrupts. `actGap: [240, 600]` sets the ticks between acts. The bard is the example |
| `hover: 24` | drawn flying this high; lands to eat |
| `hungerTicks: 3600` | ticks from fed to starving (raises `FOOD`; does not hurt) |
| `color: 0x7a1a1a` | placeholder colour when there is no art |
| `spriteScale: 0.5` | size of one art pixel in the game; draw at 2× and set 0.5 for finer detail |
| `animFps: { ATTACKING: 4 }` | plays one of this creature's animations slower or faster than the usual rate |
| `names: ['Oinketh']`, `kind: 'pig'` | each one gets a pet name, announced when it wanders in or dies; behaviors read it as `ent.petName` |

### 3f. Gore

Wounds spill wool: red threads fly, land and stay in the cloth for about 25 seconds, and a pool stitches itself under each corpse. Set `gore` in `GAME_CONFIG`: `0` off, `1` normal, `2` heavy. Set `blood: 0x7f8f35` on an entity def to change its colour, or `blood: null` for none.

Entities listed in `goreParts` can also be dismembered: beheaded, cut in half, or burst. Each needs an atlas `public/res/<NAME>_PARTS.png` and `.json`. Besides `frames`, the JSON holds `parts` (each piece's position and stump, in art pixels from the feet) and `deaths`. A death has a `weight` in percent, a list of pieces that go `flies`, and one main piece that `stands`, `walks` or `drops`; that piece becomes the corpse. Any percentage left over is an ordinary death. `explodes: true` on a death throws its pieces in every direction, as the undead do; mark tiny pieces `scrap: true` so they fade after about 25 seconds instead of staying as food. Loose heads roll, and get kicked by passers-by.

Loose pieces stay until eaten (at most 60; then the oldest fade). Once landed they carry the `IS_CORPSE` tag, so anything with a `FOOD` priority and `IS_CORPSE` in its `diet` will eat them. A part's `bites` in the JSON sets how many bites it takes; `0` means inedible, like a shield.

Pieces can be carried and thrown like any object (see §3c). At the screen edge they reach `onDeliver` with `obj.s_type` set to `'HEAD'` or `'MORSEL'`.

### 3g. Villagers and jobs

Optional. Leave `village` out of the config and none of this runs.

- Mark one entity def `villager: true` and name it in `village.villagerType`. Give it a `WORK` priority, scored below `SURVIVAL` so danger interrupts work.
- `population` always equals the number of living villagers. A death lowers it. An outcome that calls `k.delta('population', n)` brings settlers in from the edge, or takes lives.
- `village.jobs.<NAME>`: `label`, `color` (placeholder tint), `workplace` (building type), `makes` (SmartObj type), `workTicks`. The worker carries what they made to a store, and it counts for nothing until `onDeliver`. `WOODCUTTER` and its `WOODLOT` are the simplest example.
- A job with `becomes: 'SOLDIER'` has no workplace: the villager takes on that entity def's sheet, stats and priorities, but keeps their name and still counts as folk. `only: 'men'` limits it to one name group, and `forLife: true` means they can never change job again. Any job can have `training: { ticks, pace, damage, cheer, ranks }`: over that many ticks they get steadily better, up to `pace` times the working speed, `damage` per hit, or `cheer` times the morale. `ranks` names the steps, worst first (default `RANKS` in constants.js); each step past the first is a star over their head. Changing jobs starts it over. `cheer` is the morale a job brings per day of performing `acts` (§3e); only one performer counts at a time. `idle` is what the scroll says they are doing between acts. `fans: { who, chance, max, complaint }` lets each act win over someone from the name group `who` watching nearby (`chance` each, `max` at once). They need a `FOLLOW` priority, scored above `WORK`, and trail after the performer instead of working; an act marked `swoon: true` makes them faint. "Back to work!" on their scroll holds for half a day, and a day kept away cures them. `complaint` is what the king says when there are `max`. Distances and times are `FANS` in constants.js. `village.founders: { SOLDIER: 2 }` starts some villagers in a job.
- `village.buildings.<NAME>`: `label`, `color`, `width`, `height`, `slots` (how many can work there), `stores: true` if goods are delivered there. `accepts: ['GRAIN']` makes a store take only those goods, and makes it the only place villagers take them. An image loaded under the lowercase type name replaces the placeholder; `spriteScale` shrinks detailed art.
- `holds: { ticks, pelt, most, raise }` makes a building stocks: sentence length, morale per hit and the most one prisoner can raise. With `raise: true` (and no `cost`) another goes up free whenever all are taken, and spares pop away once empty. Creatures with a `damage` job that list the `ESCORT` priority march the condemned there.
- `pen: { holds: 4, lift: 24 }` on a building keeps `herdable` creatures; `lift` is how far above the ground line they stand inside. Images named `<type>_front` and `<type>_gate` are drawn over them, and the gate swings aside when they burst out. Give it a job with that `workplace` and no `makes`, and priority `HERD` fetches strays (`goals.HERD`, `behaviors.HERD`).
- `attracts: ['PIG', 'GOAT']` on a building brings one of each walking in from the edges when the player builds it. They do not count toward the wanderers' `max`.
- `village.sacred: { type, event, first, every, rows, company, hunters, chase, lost, favour, spare, offer, feast, wrath }` brings a creature that no one may touch unless the king says so (the white stag). Its def needs `sacred: true`; give soldiers a `HUNT` priority. `first` and `every: [min, max]` are days between visits, and `company: { type, chance }` may bring a friend from the other side. The scroll named by `event` offers choices with `order: 'spare'`, `'hunt'` or `'offer'`; the settings of those names (`feast` for a kill) are resources gained or lost. Callings listed in `hunters` chase it when told to, and when drunk whatever they are told, until the king clicks them and says "Put down the spear!". Once hunters have been close behind it for `chase` ticks, it escapes at the next edge it reaches; `lost` is the notice if that ends a hunt. Its `dodge` and `run` also decide how often it gets away. While it is safe, crops grow an extra `favour` times their tended speed. After a killing, for `wrath.days`, each misfortune (a fire, a pen left open, a monster, a withered plot) has an extra chance a day: `first`, plus `step` for every further killing, up to `most`. Nothing tells the player why. An offering halves the time left.
- `village.cult: { name, leader, follower, retinue, event, first, every, rows, stays, who, chance, convert, most, volunteer, garb, newNames, sayings, welcome, oust, stocks, words }` sends a travelling preacher through (the Lizard Prophet). He walks in with `retinue` followers, sets up in the middle of a row from `rows`, shows the scroll `event` and preaches for `stays` ticks. At each sermon, villagers from name group `who` may stop to listen (`chance`); after two, each further one may convert them (`convert`), up to `most` a visit. Low morale raises both, a bard performing nearby halves conversion, and a priest may come and argue. Converts wear `garb: { art, tint }` and leave when he does: over the edge they are lost. The king can order "Back to work!" to a listener and "Hold on to them!" to a convert; `volunteer` is the chance that a man close by grabs one unasked. Choices on the scroll carry `cult: 'welcome'`, `'pay'`, `'oust'` or `'stocks'`; `welcome` and `oust` are resources gained or lost, `stocks` his sentence in ticks. Everyone involved needs a `CULT` priority, and the leader `SERVE` above it. Distances and grip are `CULT` in constants.js.
- In code, `village.notify(text)` shows a piece of news. `village.tally(key, item, tell)` saves up news that comes in a rush, such as the dog's gifts. When nothing new has come for 600 ticks, or after 2700 at most, `tell(items)` returns the one notice to show.
- `village.pens`: `slip` is the chance an animal gets away when first caught; `startledBy` lists creature types whose arrival bursts the pens. Fire anywhere, a performer nearby and a drunkard at the gate do it too.
- `crop` on a building makes its workers grow things, each on their own plot, instead of using `workTicks`: `sowTicks`, `growTicks` (while tended), `reapTicks`, and `untended` (growth speed with nobody there, 0 to 1). Nothing can be reaped until fully grown. It is drawn with images `<art>_1` to `<art>_<stages>`; the last is shown only when ripe. `plants` is how many per plot, `height` their full height.
- Hungry creatures with `IS_CROP` in their `diet` and a `FOOD` priority raid crops until they ripen. Each bite costs a fifth of full growth; eaten to the ground, a plot must be sown again.
- `DEFEND` priority: the first bite raises an alarm. A healthy villager fights for their own field, so score it above `SURVIVAL`; anyone else with `DEFEND` comes from any row. Creatures tagged with anything in `village.dread` are never opposed.
- `cost: { wood: 20, stone: 5 }` on a building puts it on the Build scroll. The king picks one, then clicks the ground; buildings on the same row may not overlap. Without any `cost`, there is no Build button.
- `seat: { hp, repair: { cost, hp } }` on a building makes it the king's tower. Enemies with a `SIEGE` priority attack it when it is within their `sight` (either side) and `rowSight`; the first blow calls everyone with `DEFEND`. If it falls, the game is over. `repair` adds a "Mend tower" line to the Build scroll. Only one building may have a seat.
- The king on the tower is drawn with images `king_body`, `king_arm`, `king_flag` and the poses `king_gloat` (births), `king_grief` (deaths), and `king_up`, `king_wave`, `king_fury`, `king_cower` (under attack). His arm points at the spot being built on, or the selected villager, and he speaks the village news. Call `scene.village.feel('gloat')` or `'grief'` to make him react to something else.
- `yields: { GRAIN: { beer: 6 } }` on a store says what goods turn into there, passed to `onDeliver` as `store.yields`. When several stores accept the same goods and one yields `beer`, each villager picks where to take a load, by what the village lacks, distance and taste.
- `needs: 'CHURCH'` on a job means one such building per worker.
- `clergy: { cheer, most, burial, grave, hates, crimes, inventions }` on a job makes a priest. Once a day he preaches at his church: `cheer` is morale per listener, up to `most`. He buries dead villagers for `burial` morale each and leaves a `grave` object. He denounces whoever holds the job he `hates`, and in time demands the stocks for them. When the stocks are empty he charges someone he can see: `crimes` names each offence (`lute`, `drunk`, `swoon`, `greed`, `heads`, `sloth`), worst first, and `inventions` are used when nobody has sinned for two days. His creature needs `DUTY` and `SERVE` priorities and `PREACHING` and `DENOUNCING` animations; villagers need `LISTEN`. Timings are `CLERGY` in `constants.js`.
- `holds: { ticks, pelt, most }` on a building makes it the stocks. The king sends anyone but a child there from their scroll, for `ticks`. Creatures need a `SERVE` priority to go, and villagers a `JEER` one to throw things: `pelt` is the morale gained per hit, `most` the limit per prisoner. Images named `<building>_<sheet>`, such as `stocks_bard`, show who is locked in.
- `village.solitude: { days, mutters, event, price, pay, again, bring, mercy, larder, spirits, sorry, truceOver, over }` decides what happens when the last villager is gone. Without it the king just rules nobody. He says the `mutters` over `days`, while monsters lose interest and leave. Then `event` is shown, whose choices carry `solitude`: `'terms'` (first time only; costs him `mercy.beer` of the beer, as a share, and the use of the stocks for `mercy.days`), `'pay'` (`price` gold, doubling each time, left out if he cannot afford it) or `'refuse'`. `bring` is how many come for each. They start with at least `larder` food and `spirits` morale. Refusing, or having no way to get anyone, shows `over: { label, description }` and ends the game.
- `village.spirits: { slow, quick, low, high, leave, arrive }` gives morale its effects: working pace at 0 and 100 (1 at 50), the morale below which people leave and above which they come, and how many a day. Leavers need a `LEAVE` priority.
- `village.ale: { drunkards, morale, dry, evening }` turns on drinking, once a building yields beer. Villagers with a `DRINK` priority drink at `evening` (0 to 1 through the day): `morale` gained per pint, `dry` lost for each one still thirsty at dawn. `drunkards` is the share of newcomers who always choose beer; heavy drinkers join them, and two dry days cure it. The order scroll offers "To the mill!" to those whose loads could go to a brewhouse, which drunkards obey for one day.
- Beer is measured in `ent.pints`. From 0.5, a creature stops fleeing, and a villager attacks enemies that come close; from 2.5 it reels, works at half speed and misses a third of its blows (`ALE` in constants.js). `ale: true` on an object soaks whoever it is thrown at. Optional animations: `STAGGERING` and `DRINKING`. Carriers of a `STEIN` sip it, then drop it.
- `sails: { art, height }` on a building turns an image about a hub `height` px above the ground, faster just after a delivery (the mill).
- `village.conscience: { cold, accidents, keeps, keepsakes, words }` makes people live with the harm they do each other. Everyone is born with a hidden conscience; `cold` is the share with none. Someone who kills a neighbour by accident feels guilt, which fades slowly: they work slower, stop throwing things, drink, visit the grave, and may confess to the king. Up to two witnesses think it over, weighing whether there was a monster to aim at, whether the culprit was drunk, has done it before or looks sorry, and whether the victim was their child. Then they comfort, confront, tell the king or keep the secret. The cold feel nothing and work faster. Every `accidents` (`[min, max]` days) they may throw what they carry at a lone neighbour, never a child. They take one of `keepsakes` from the dead with a chance of `keeps`, and someone who sees them admiring it may tell the king. `words` are what is said: `sorry`, `mourn`, `comfort`, `confront`, `shrug`, `admire`, `deny`, `hush`, `blackmail`, `pay`; `NAME` is filled in. Time in the stocks clears guilt. Numbers are `CONSCIENCE` in constants.js, and `CHILD_RISK` is how often a throw can hit the village's own child. Leave it out to do without.
  - **Accidents at work:** `accident` on a job with `makes` is the chance, per load, that it comes down on someone close by.
  - **Gossip:** `tales` are the stages a story grows through as it passes between people standing close, from the truth to the absurd (`NAME`, `WHO` and `TOOL` are filled in). It may also move to the wrong person. Anyone who believes the third stage or worse keeps their distance. Culprits may blame `scapegoat`, a name that cannot be punished; `scapegoatSays` is the answer to each verdict. Numbers are `GOSSIP`.
  - **Judgment:** accusations and confessions come up as the scroll `event`, with the accuser's version as its description. Its choices carry `verdict: 'pardon'`, `'stocks'`, `'banish'` or `'family'`. Punishing the innocent, pardoning the remorseless and banishing the sorry cost morale and trust, and people who do not trust the king stop reporting. Numbers are `JUSTICE`. Banishing needs `village.spirits`, and a `LEAVE` priority on everyone.
  - **Blackmail:** needs `village.ale`. A witness with a weak conscience takes a beer a day to keep quiet, and talks when the beer runs out.
  - **Grudges:** family, and sometimes a workmate, will not work beside someone they blame. Adults get over it; children do not until they are grown.
- `village.deathMorale` is the morale lost when a villager dies.
- `village.startingBuildings`: `{ type, layer, x }`, free. Creatures and projectiles ignore buildings.
- Anything a villager carries goes to the nearest store, where `onDeliver` decides its worth. Until then it counts for nothing: a carrier cannot strike, only throw; each blow has a 50% chance (`DROP_CHANCE`) of knocking the load loose; and dying drops it, for anyone to pick up. `sturdy: true` on an object means it survives being thrown. Without a store it goes to the screen edge.
- `family: { couple, ticks, food }` on a building with two `slots` makes it a home: one villager from each name group in `couple` meets at the door (`doorAt`, 0 to 1 across), and after `ticks` inside with no enemy near, a child is born for `food`. `houses` on buildings adds up to the population that births can reach.
- `family.walkIn: { after, chance, ticks, words }` has children walk in on the couple. Once `after` (0 to 1) of the time inside has gone by, there is a `chance` that the nearest child heads for the door. Any child who gets in, including one fleeing a monster, is thrown out unharmed, while one of `words` hangs over the building on a ribbon for `ticks` (60 a second). A frightened child runs on to another home, or stays if there is none free. The couple carry on. Leave it out and children come and go unnoticed.
- `village.childhood.mischief: { every, ticks, cross }` makes children pests. One with nothing to do gets bored after `every` (`[min, max]` days) and wanders into a building that has `shoos`, a list of things to shout, and somebody at work in it. They are thrown out unharmed, one of the `shoos` hangs over the building for `ticks`, and the worker is too cross to work for `cross` ticks. At the king's tower, he says it himself. Children do not do this at night or near a monster.
- `village.childhood`: `ticks` to grow up, a newborn's share of adult `size`, `hp`, `damage` and `speed`, and `morale` per birth. Children take no jobs. While small, those with a `HIDE` priority run into the nearest home when an enemy is near. A child that dies just disappears.
- `kingdom.rates`, per day: `foodPerFolk`, `goldPerFolk`, `starvation` (deaths while food is 0).

- `village.names`: lists of names, keyed by whatever a skin's `names` says (`men`, `women`). Use `any` if the villager has no skins.

Clicking a villager, or their name in the panel on the right, unrolls a scroll listing the jobs. Its art is `scroll_top`, `scroll_body` and `scroll_bottom` in `staticImages`; without them it is drawn plain.

A `WORKING` animation is optional.

### 3g-2. Night and fire

`village.fire` turns on darkness, torches and fire. Leave it out for a village where none of that happens.

```js
fire: {
  spark: 1 / 8,                                          // fires a day from nowhere
  torch: { wood: 0.25, pass: 0.01, drunk: 5, thrown: 0.3 },
  mend: 0.5,                                             // share of the price to mend
},
```

- `torch.wood` is what one torch costs for the night. `pass` is the chance that a carried torch lights a building it is taken past, `drunk` multiplies that, and `thrown` is the chance for each building a thrown one flies past.
- `burns` on a building is how readily it catches: `0` never, `1` (the default) like timber. A field is only as dry as its wheat.
- Whatever a thrown torch hits or lands on catches for certain: people, creatures, loose things and buildings. Give an object `burns: 0` if it cannot burn.
- `water: true` makes a building somewhere to fill buckets. Without one, people beat at the flames, which takes a crowd.
- A fire put out in time leaves the building `broken`: useless until mended for `mend` of its price. Otherwise it is destroyed and its ground is free.
- Creatures that should fight fires need the `DOUSE` priority.
- In code, `village.fire.ignite(building)` and `kindle(entity)` start fires. Timings, spread and sight in the dark are under `FIRE` in `constants.js`.

### 3h. Skins

`skins` on an entity def gives one type several looks. Each creature picks one at random: `{ art, poxArt, names, weight }`. `art` is the sheet name, and must also be in `atlasEntities` (and `goreParts` if it has loose pieces). Sheet names are letters only. `poxArt` is worn while sick.

### 3i. The pox

Optional: `pox: { startChance, spread, days, deathChance }` at the top of the config.

- Carried by the sick, their corpses and their loose pieces.
- Every touch has a `spread` chance of passing it on: brushing past, a blow either way, a bite, picking a piece up, or being hit by a thrown one. Staying in contact counts as one touch.
- After about `days`, it kills (`deathChance`) or passes, leaving immunity.
- Any living creature can catch it unless its def has `poxImmune: true`. Those without `poxArt` turn a sickly green.
- `startChance` is the chance that a new villager arrives sick.
- Creatures with a `SHUN` priority keep clear of sick allies by stepping onto another row, or turning back if they cannot change rows. The sick and the immune do not bother.

### 3j. Ambient spawns

Keep the world stocked. Each rule is checked every `every` ticks and never exceeds `max` on screen:

```js
ambientSpawns: [
  { type: 'ORE', layers: [2, 3, 4], every: 900, max: 4 },
],
```

---

**Own destinations.** `goals: { NAME: ({ ent, scene }) => target }` in `GAME_CONFIG` tells a creature with priority `NAME` where to head (a building, say), or returns null. Its `behaviors.NAME` then runs against that target. The pig's `TIPPLE` is the example.

`python3 scripts/cut-parts.py` makes a `_PARTS` sheet from a creature's own standing frame, with no new art: add its cut lines to `CUTS`.

### 3k. Wanderers

`wanderers` in `GAME_CONFIG` brings monsters in from off screen: `{ first, every: [min, max], pairChance, max, layers, types: [{ type, weight, fromDay, pairs, unique }] }`, times in ticks (5400 to a day). One comes at a time, or `pairChance` of two for types with `pairs`; nobody new arrives while `max` of those types are alive. A `unique` type (the dog) comes only if there is none alive, and does not count toward `max`. Event spawns also walk in from the edge.

### 3k-2. Raiders

A creature with `plunder: { resource: amount }` and the `PLUNDER` priority makes for a store, takes up to that much and leaves; killing it first returns the goods. `shoots: 'ARROW'` with the `VOLLEY` priority fires that projectile at enemies in sight. `stays` sends a raider home after that many ticks, `ammo` limits the shots, and `spin` on a projectile turns it in flight. An event's `spawn` may be a function of the kingdom, to size a raid. `tint` recolors a borrowed sprite. `called: 'viking'` is the name used for it in the news, in place of its type. On an event, a spawn with `side: -1` or `1` arrives from that edge in file, and `unpaid` names the choice taken when the picked one cannot be afforded.

### 3k-3. Wind

`wind` in the config makes it blow every few days, from a breeze (near 0) to a gale (1). Leave it out for none. It blows one way along the rows, in gusts, from the side where the face appears.

```js
wind: {
  first: 2.5, every: [1.5, 4], lasts: [0.3, 0.7],       // days
  peaks:  [{ strength: 0.55, weight: 4 }, { strength: 1, weight: 1 }],   // how strong it gets, and how often
  stages: [{ from: 0 }, { from: 0.35, says: 'The wind is getting up.' }], // one per face, mildest first; `mood` is the sun's
  over: 'The wind has dropped.',
  hurts: 0.5,                          // objects of this weight or more do harm
  snuffs: 0.6,                         // blows out torches
  hat: { type: 'CAP', from: 0.55 },    // object that comes off people's heads
},
```

Each entry in `smartObjDefs` may have:

- `weight`: the strength of wind that shifts it. Without one it never moves, and if it is also 24 px tall or more, it stops loose things like a wall and shelters what lies just behind it. Loose limbs weigh by size.
- `called`: its name in the news. `prized: true` makes its loss news.

Things in the air hit whoever is in their row, stop at walls over 40 px tall, and are gone for good past the edge. Carried things are safe. Wind also slows anyone walking into it, bends the speed of arrows, and makes fire spread faster downwind. To start one from code, call `scene.wind.blow(strength, direction)`; direction 1 blows to the right.

The faces are `sky_wind_asleep`, `_puffing`, `_straining` and `_furious`.

### 3k-4. Rain

`rain` in the config makes it rain every few days, from a drizzle (near 0) to a downpour (1). Leave it out for none. `first`, `every` and `lasts` are in days; `peaks` is how hard it can fall, and how often. `stages` works as for wind (`from`, `says`, `mood`), with `over` when it stops.

- `grow`: crops grow `1 + grow × strength` times as fast.
- `quench`: ticks a downpour takes to put out a full blaze. Wet buildings also catch and spread fire less.
- `snuffs`: strength that puts out torches and burning people, and stops torches being lit.
- `welcome`: morale gained when rain sets in. `gloom`: morale lost per day of rain, times its strength, while it is stronger than `dreary`.

By day the sky turns grey and extra clouds roll in.

Wind slants the rain. To start it from code, call `scene.rain.pour(strength)`.

### 3k-5. Trades

A job with a `craft` works on what is delivered to its building, which needs `slots: 1`. `only` limits it to `men` or `women`, and `wears` names a sheet (in `atlasEntities`) they wear while they hold the job.

- `takes`, `ticks`: the goods worked on, and how long a load takes. `plain` is what a load is worth if the craftsman is lost.
- `makes` (goods they carry off) or `yields` (resources added at once).
- `wind: { calm, gust, furl }`: pace in still air, what wind adds, and the wind that stops work.
- `spark`: chance of fire per load. `sample`: chance of a pint. `stake`: image hung out after a batch.
- `cheat: { chance, says }` with `skim: true` (the load vanishes), `worth` (the goods are worth less) or `yields`. Half of all appointees are crooks; the king notices on the third cheat, and the stocks reform them.

Without a craftsman, deliveries count at once, as before. A miller only holds wheat while a baker is there to take the flour.

### 3l. The sky

Sun and moon ride a wheel behind the hills, once round per day, the moon up for the second half. Each has four faces, images `sky_sun_<mood>` and `sky_moon_<mood>`: `calm`, `laugh`, `horror`, `weep`. Call `scene.sky.react('horror', { ticks, weight, x })` from any handler to make them react; a heavier `weight` interrupts a lighter one, and the moon looks towards `x`. `scene.sky.sendComet()` sends a comet across; `omen: true` on a wanderer type does it when one arrives. Scenery images: `sky_hills`, `sky_cloud_1`, `sky_cloud_2`, `sky_star`, `sky_comet`. Without the art, only the sky's color changes.

### 3m. The border row

Rows 2 to 7 are playable. Row 7 is nearer than the picture: it stands on the embroidered border along the bottom (`border` in `staticImages`), slightly larger than life, and overlaps the rows behind. Creatures can walk there like any other row, and buildings can be placed there.

---

## 4. Starting spawns

Entities placed on screen at game start:

```js
startingSpawns: [
  { type: 'TROLL',   layer: 3, x: 200 },
  { type: 'TROLL',   layer: 4, x: 800 },
  { type: 'PEASANT', layer: 2, x: 500 },
  { type: 'BARREL',  layer: 3, x: 600 },   // SmartObj types work too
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
| 6 | foreground | 1.00 | life size |
| 7 | border | 1.10 | in front of the picture (see §3m) |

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
    EATING/     frame_00.png, ...   (optional, falls back to ATTACKING)
    DYING/      frame_00.png, ...   (optional)
    WORKING/    frame_00.png, ...   (optional, villagers)
    STAGGERING/ frame_00.png, ...   (optional, drunk)
    MOONING/  CHEERING/  SWOONING/  WEEPING/   (optional, a performer's admirers)
    DRINKING/   frame_00.png, ...   (optional)
    ANYTHING/   frame_00.png, ...   (optional, one per act; letters only)
```

2. Pack:

```bash
node scripts/pack-entity.js TROLL
# → public/res/TROLL.png, TROLL.json, and the TROLL.webp the game loads

node scripts/pack-entity.js TROLL --preview
# opens browser preview of all states
```

3. Add to config:

```js
atlasEntities: ['TROLL'],
```

Done. Engine auto-builds animations from the atlas frame names.

Draw creatures facing **right**, with every frame the same size, the body centred and the feet on the bottom edge. Frames may be wider than the def's `width` (weapons, a fallen body). `SOLDIER` is a complete example: `staging/SOLDIER` holds its frames and `art/SOLDIER` the originals.

### When art loads

**What.** Only the sheets in `loadFirst` are downloaded before the game starts. The rest of `atlasEntities` follow during play, one at a time, in the order listed. Each sheet brings its `goreParts` pieces with it. Scenery in `staticImages` always loads at the start.

**Why.** Creature art is most of the download, and most of it is for things that happen days into the game. In *Peasant* this cut the download before play from 9.2 MB to 2.4 MB. On a 10 Mbps connection the wait fell from about 27 seconds to 6. Loading ahead of need, rather than when a creature appears, means visitors are rarely held up.

**How to use it**

- Put in `loadFirst` only what is on the map from the first minute. Every sheet added makes everybody wait longer.
- Keep `atlasEntities` soonest first. A new creature needs nothing else: it loads later by default.
- Leave `loadFirst` out to load everything before the start.

**If something is needed early**, its sheet goes to the front of the queue. Meanwhile:

- A new creature is `unseen`: in the world, but not drawn, not acting, and not noticed by others.
- A villager who changes looks (new job, pox, lost clothes) keeps the old ones. `ent.art` is what they should wear, and `ent.shownArt` is what they are wearing.
- A sheet that fails three times is given up on, and the creature is drawn as a colored rectangle.

`ArtLoader.js` does this. It fetches through `HUDScene`, because Phaser stops the loader of a paused scene and the map is paused while an event scroll is open. Once everything has arrived, the game uses as much memory as if it had all loaded at the start.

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

A choice can also carry `hunt: 'TYPE'`, which sends the village's fighters after every creature of that type, and `shelter: ticks`, which keeps everyone without a weapon indoors for a while (it needs `village.fire`). If the king cannot pay for a choice, the one numbered `unpaid` happens instead.

An event can have up to four choices. A choice may also have its own `spawn` list, spawned when the player picks it.

An event with `weight: 0` and `trigger: () => false` never comes up by chance, only when code calls `scene.eventSystem.announce(id, details)`, where `details` can replace parts of it, such as the `description`. `scene.eventSystem.onChoice(({ choice }) => ...)` runs a function on every choice made, so a choice can carry extra fields of its own, such as the white stag's `order`.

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
import { TOUCH, VIEW, pauseWhenUpright } from '../engine/device.js';

const game = new Phaser.Game({
  type:   Phaser.AUTO,
  width:  TOUCH ? Math.round(VIEW.W * VIEW.K) : SCREEN.WIDTH + (GAME_CONFIG.village ? SCREEN.PANEL : 0),  // map, plus the villager panel
  height: Math.round(VIEW.H * VIEW.K),
  parent: document.body,
  scene:  [BootScene, LayerScene, HUDScene],
  scale:  { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  render: { antialias: false, roundPixels: true },
  callbacks: {
    preBoot: (g) => g.registry.set('config', GAME_CONFIG),
  },
});

pauseWhenUpright(game);
```

That's it. The engine reads everything else from the registry.

`autoCenter` already centers the game, so do not center it again in the page's CSS, or it ends up off to one side.

---

### Phones and tablets

On a touch screen the engine switches layout by itself; there is nothing to configure. The map can be dragged and pinched, names move to a sheet behind the Folk button, scrolls have two columns, and buildings are dragged into place and confirmed. Held upright, the game pauses and asks to be turned. For this, `main.js` must size the game from `VIEW` when `TOUCH` is set and call `pauseWhenUpright(game)`, as the copy in `js/game/` does.

## 7b. Custom behaviors and queryable properties

### Custom QP tags

QP tags are plain strings — invent any you need directly in `entityDefs`:

```js
entityDefs: {
  BARD: {
    QP: ['IS_FRIENDLY', 'IS_LOUD', 'IS_MUSICAL'],  // IS_LOUD / IS_MUSICAL are new
    ...
  },
}
```

No engine change needed. Use them in behavior handlers below.

### Custom priority behaviors

Add a `behaviors` map to `GAME_CONFIG`. Each key is a priority name; the value is a handler function called when the AI tries that priority, once per target in view, nearest first, until one applies.

Return `false` when the handler does not apply to `target`, so the AI tries the next target or priority. Any other return value (including none) ends the entity's turn.

```js
// game/config.js
export const GAME_CONFIG = {
  ...

  behaviors: {

    // Replace a built-in by using the same name
    AGGRESSION: ({ ent, target, touching, ENTITY_STATES }) => {
      if (!target.isAlive) return false;  // skip corpses and objects
      // Custom aggression — only attacks IS_DANGEROUS targets, flees others
      if (target.QP.includes('IS_DANGEROUS')) {
        ent.face(target);
        ent.entState = touching ? ENTITY_STATES.ATTACK : ENTITY_STATES.WALK;
        if (touching) ent.strike(target, 2);  // hits harder
      } else {
        ent.turnAway(target);
        ent.entState = ENTITY_STATES.WALK;
      }
    },

    // Add a wholly new priority
    THIRST: ({ ent, target, touching, ENTITY_STATES }) => {
      if (!target.QP.includes('IS_DRINKABLE')) return false;
      ent.face(target);
      ent.entState = touching ? ENTITY_STATES.ATTACK : ENTITY_STATES.WALK;
      if (touching && ent.strike(target)) ent.heal(1);
    },

    FEAR: ({ ent, target, ENTITY_STATES }) => {
      if (!target.QP.includes('IS_LOUD')) return false;
      ent.turnAway(target);
      ent.entState = ENTITY_STATES.WALK;
    },

  },
};
```

Then use the priority name in any entity's `priorities` array:

```js
entityDefs: {
  PEASANT: {
    priorities: [
      { name: 'THIRST',     score: 6 },
      { name: 'SURVIVAL',   score: 4 },
      { name: 'FEAR',       score: 3 },
    ],
  },
}
```

A creature looks for targets every 6 ticks (`THINK_EVERY`), or at once when hurt. In between, the handler that last applied keeps being called every tick with the same target.

**Handler receives:**

| Param | What it is |
|---|---|
| `ent` | the entity taking its turn |
| `target` | entity, corpse or object in its sight cone (check `target.isAlive`) |
| `touching` | true if they overlap on the same row and neither is mid-step between rows. Only projectiles can hit across rows |
| `sameRow` | true if `target` is on the entity's own row; only matters when `rowSight` > 0 |
| `AISystem` | full AISystem object (call `AISystem.collision()` etc.) |
| `ENTITY_STATES` | `IDLE`, `WALK`, `ATTACK`, `EAT`, `WORK`, `DRINK`, `DYING`, `DEAD` and a few more, listed in `constants.js` |
| `QP` | built-in QP constants for convenience |
| `scene` | the LayerScene (see §7c) |

**Entity actions:**

| Method | What it does |
|---|---|
| `ent.strike(target, n)` | deal `n` damage if off cooldown; returns true if it landed |
| `ent.tryAct()` | claim an action if off cooldown (use for non-melee actions) |
| `ent.eat(target, n)` | bite for `n` and heal `n`, if `diet` allows and off cooldown |
| `ent.pickUp(obj)` / `ent.drop()` | carry or release an object |
| `ent.face(target)` / `ent.turnAway(target)` | set direction |
| `ent.heal(n)` | restore HP up to `maxHP` |
| `ent.startPanic()` / `ent.soothe()` | start or stop a panic |
| `AISystem.approach(ent, target)` | walk toward a target, changing rows if able |
| `ent.hurry = true` | run on the next tick if not winded; set it every tick to keep running |
| `scene.throwCarried(ent, target)` | hurl the carried object |

Custom handlers defined in `behaviors` take precedence over built-in handlers for the same priority name, so you can override `AGGRESSION`, `FOOD`, etc. without touching engine code.

---

## 7c. Projectiles

Projectiles fly along their own row when the target is on it, or diagonally across rows to reach a target on another one, scaling as they cross.

### Define in config

```js
projectileDefs: {
  ARROW: {
    speed:   6,       // px per tick on row 6, fewer on distant rows
    damage:  1,
    width:   18,
    height:  4,
    texture: 'arrow', // key from staticImages (optional — falls back to ink rectangle)
  },
  FIREBALL: {
    speed:   4,
    damage:  2,
    width:   16,
    height:  16,
    texture: 'fireball',
  },
},
```

### Spawn from a behavior handler

Behavior handlers receive `scene` — call `scene.spawnProjectile()`:

```js
behaviors: {
  RANGED: ({ ent, target, touching, ENTITY_STATES, scene }) => {
    if (!target.isAlive) return false;
    ent.face(target);
    if (!touching) {
      ent.entState = ENTITY_STATES.ATTACK;
      if (ent.tryAct()) scene.spawnProjectile('ARROW', ent, target);
    } else {
      ent.entState = ENTITY_STATES.WALK;
    }
  },
},
```

To let an entity target other rows, set `rowSight` on its def. Give it a long `sight` too, since the horizontal range is `sight × width`:

```js
ARCHER: {
  e_type: 'Entity', QP: ['IS_FRIENDLY'],
  width: 30, height: 50, initHP: 3,
  sight: 15,      // 450 px on row 6, fewer on distant rows
  rowSight: 2,    // two rows up and down
  attackCooldown: 60,
  priorities: [{ name: 'RANGED', score: 5 }],
},
```

Built-in melee priorities walk to targets on other rows only if the entity has `rowSpeed`; otherwise they ignore them. Custom melee handlers on an entity with `rowSight` should start with `if (!sameRow) return false;`, or call `return AISystem.approach(ent, target)` to walk there.

Shots lead a walking target, but it can still dodge by turning. A shot hits the first thing in its path, including anything on the rows it crosses.

**`spawnProjectile(defName, sourceEntity, target, dLayer)`**

| Param | Description |
|---|---|
| `defName` | key in `projectileDefs` |
| `sourceEntity` | the entity firing |
| `target` | entity to aim at, or a plain x position |
| `dLayer` | optional. Omitted: stays on the row, or crosses to the target entity's row. Set it to force row-crossing speed per tick: positive = toward viewer, negative = away, `0.02` = 1 row per ~50 ticks, `0` = never cross. |

### How diagonal movement works

Each tick the projectile moves `speed` × row scale px horizontally and, if `dLayer` is not 0, advances toward the next row. When `layerProgress` reaches 1, the projectile crosses into the adjacent row and its sprite scales to match the new layer's perspective scale (`0.4 + distance × 0.1`). Hit detection runs on whatever layer the projectile currently occupies.

---

## 8. Checklist for a new game

- [ ] Copy `js/game/` → `js/mygame/`
- [ ] Update `index.html` script src
- [ ] Edit `config.js`: title, assets, kingdom resources
- [ ] Define `entityDefs` for your creatures
- [ ] Add sprite frames to `staging/` and pack them
- [ ] Add entity names to `atlasEntities`, soonest needed first, and to `loadFirst` if they are there from the start
- [ ] Set `startingSpawns`
- [ ] Write event `defs` and `outcomes`
- [ ] Add `behaviors` map for any custom priority logic
- [ ] Add `projectileDefs` if any entities fire projectiles
- [ ] Open `http://localhost:3001` and play

---

## Engine file map (don't edit these)

```
js/engine/
  device.js             touch or mouse, layout units, turn-your-phone notice
  constants.js          SCREEN, LAYERS, QP, PRIORITIES, RUN and other shared numbers
  Entity.js             Entity + SmartObj: moving, running, striking, eating, carrying
  ArtLoader.js          loads creature art, at the start and during play, and builds its animations
  AISystem.js           what creatures see, and which priority they act on
  VillageSystem.js      villagers, jobs, buildings, crops, families, king's tower, news
  AleSystem.js          beer and drunkards
  PoxSystem.js          disease
  FanSystem.js          a performer's admirers
  StocksSystem.js       prisoners and turnips
  SpiritSystem.js       what morale does
  SolitudeSystem.js     what happens when everybody is gone
  ClergySystem.js       the priest
  FireSystem.js         night, torches, fire, mending, curfew
  FireFigure.js         draws them
  PenSystem.js          animal pens
  SacredSystem.js       a beast only the king may have hunted
  CultSystem.js         a travelling preacher and his converts
  Plunder.js            raiders looting stores, and visitors going home
  Vault.js              the long-weapon pole vault
  GibSystem.js          loose body parts
  GoreSystem.js         blood
  WindSystem.js         gusts, what they shift, and who gets hit
  WindFigure.js         the wind's face, and threads of breath
  RainSystem.js         when it rains, and what that puts out
  RainFigure.js         threads of rain and splashes
  ProjectileSystem.js   arrows and thrown things
  KingFigure.js         the king's poses
  SkyFigure.js          sun, moon, hills, comet
  Kingdom.js            resource model + drain logic
  EventSystem.js        weighted random events
  ConscienceSystem.js   accidents, guilt and witnesses
  GossipSystem.js       rumours
  JusticeSystem.js      judgments and grudges
  scenes/
    BootScene.js        loads what the start needs, reads config from registry
    LayerScene.js       world, main loop, spawning, drawing
    HUDScene.js         top bar, event scroll, defeat
    VillagePanel.js     villager list and Build button
    TouchPanel.js       the same for phones and tablets
    TouchControls.js    drag, pinch and tap on the map
    TouchSheet.js       the phone's full-screen job and building pickers
    StitchedScroll.js   base of the two scrolls below
    OrderScroll.js      gives a villager a job
    BuildScroll.js      buys buildings, mends the tower
    SpeechRibbon.js     the king's words
    DoorRibbon.js       words shouted from a building or said by a villager
```
