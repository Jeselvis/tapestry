import { ENTITY_STATES, DIRECTIONS, SCREEN, LAYERS, QP, PRIORITIES, TIMING, RUN, MOOD_SWING, rowScale, WALK_SPEED, THINK_EVERY, CARRY_LIMIT, ALE, VENOM, RAID, DROP_CHANCE } from './constants.js';

const BLOOD_RED = 0xb02418;

let _uid = 0;

function pickSkin(skins) {
  if (!skins?.length) return null;
  let roll = Math.random() * skins.reduce((sum, s) => sum + (s.weight ?? 1), 0);
  return skins.find(s => (roll -= s.weight ?? 1) < 0) ?? skins[0];
}

// A def's `run` laid over the defaults, or null for what never runs
const runOf = def => def.run === false ? null
  : { speed: RUN.SPEED, top: RUN.TOP, distance: RUN.DISTANCE, rest: RUN.REST, ...def.run };

export class Entity {
  constructor(type, def, layerIndex, x) {
    this.id         = `${type}_${_uid++}`;
    this.s_type     = type;
    this.e_type     = def.e_type;
    this.QP         = [...(def.QP ?? [])];
    this.layerIndex = layerIndex;
    this.x          = x;
    this.width      = def.width  ?? 40;
    this.height     = def.height ?? 50;
    this.currentHP  = def.initHP ?? def.hp ?? 2;
    this.maxHP      = def.maxHP  ?? def.initHP ?? def.hp ?? 2;
    this.sight      = def.sight  ?? 1;
    this.rowSight   = def.rowSight ?? 0;   // rows visible above and below its own
    this.speed      = def.speed  ?? 1;
    this.run        = runOf(def);          // { speed, top, distance, rest }, or null
    this.wind       = this.run?.distance ?? 0;   // px it can still run
    this.winded     = false;
    this.running    = false;
    this.hurry      = false;               // set by the AI: run next tick if able
    this.priorities = def.priorities ? [...def.priorities] : [];
    this.entState   = ENTITY_STATES.IDLE;
    this.direction  = Math.round(Math.random());
    this.memory     = {};
    this.diet       = [...(def.diet ?? [QP.IS_EDIBLE])];
    this.carrying   = null;
    this.meal       = null;    // dying victim it is waiting to eat
    this.sprite     = null;
    this.faction    = def.faction ?? null;
    this.damage     = def.damage  ?? 1;
    this.carryLimit = def.carryLimit ?? CARRY_LIMIT;
    this.carryAt    = def.carryAt ?? 0.6;   // how far up its height it holds loose pieces

    this.skin     = pickSkin(def.skins);   // one of several looks for this type
    this.plunder  = def.plunder ?? null;
    this.shoots   = def.shoots ?? null;
    this.reach    = def.reach ?? 0;   // px at full scale it can strike beyond touching
    this.tint     = def.tint ?? null;
    this.mishap   = def.mishap ?? 0;   // chance a long weapon finds a friend in the way
    this.vaultChance = def.vault ?? 0;   // per walking tick: see Vault.js
    this.vaultTip    = def.vaultTip ?? null;
    this.stays    = def.stays ?? 0;
    this.bigFoes  = def.bigFoes ?? 0;
    this.livestock = def.livestock ?? false;
    this.herdable  = def.herdable ?? null;   // what it pays a day in a pen
    this.sacred   = def.sacred ?? false;     // see SacredSystem
    this.glow     = def.glow ?? 0;           // px it lights at night, at full scale
    this.trophy   = def.trophy ?? null;
    this.trophies = 0;
    this.ammo     = def.ammo ?? Infinity;

    // The pox, managed by PoxSystem
    this.poxy         = false;
    this.poxTicks     = 0;     // until it kills or passes
    this.poxImmune    = def.poxImmune ?? false;
    this.struck       = null;  // whoever it last hit or bit, until PoxSystem looks
    this.causeOfDeath = null;

    // Village life, managed by VillageSystem
    this.villager = def.villager ?? false;
    this.name     = null;
    this.job      = null;
    this.post     = null;      // { building, slot }
    this.calling  = null;      // type it has become, such as a soldier
    this.served   = 0;         // ticks spent in a job that trains
    this.workDone = 0;         // ticks spent on the current piece of work
    this.indoors  = null;      // building it is inside: unseen and untouchable
    this.maturity = 1;         // 0 newborn, 1 adult
    this.scared   = 0;         // ticks a child will keep hiding
    // Accidents and what they leave behind, managed by ConscienceSystem
    this.conscience = undefined;   // 0 to 1, once they live here
    this.guilt     = 0;
    this.deeds     = [];
    this.keepsakes = [];
    this.matter    = null;     // what they mean to do about it
    this.murmur    = null;     // { words, ticks, left } said aloud
    this.fret      = 0;        // ticks until it gets to them again
    this.admiring  = 0;
    this.tales     = [];       // what they have heard: see GossipSystem
    this.chat      = 0;        // ticks until they pass something on again
    this.grudges   = [];       // { against, victim, left }: see JusticeSystem
    this.squeeze   = null;     // { by, deed, next }: who is being paid to keep quiet
    this.banished  = false;
    this.harmed    = null;     // { by, tool }: struck by one of their own
    this.hitBy     = null;     // what the next blow is struck with, if thrown

    this.cross    = 0;         // ticks too annoyed by a child to work
    this.bored    = null;      // ticks of idleness until a child looks for mischief
    this.visiting = null;      // building a child is about to walk into, unwelcome
    this.shooed   = null;      // building it was last thrown out of
    this.booted   = null;      // { ticks, dir } while flying out of the door

    // Beer, managed by AleSystem. Anyone can be drunk, but only villagers drink.
    this.pints      = 0;       // still in the blood
    this.reel       = 0;       // phase of a drunken stagger
    this.thirst     = 0;       // pints wanted
    this.swigs      = 0;       // ticks spent on the current one
    this.today      = 0;       // pints since morning
    this.habit      = 0;
    this.dryDays    = 0;
    this.fondness   = 0;
    this.drunkard   = false;
    this.knownDrunk = false;   // the king has noticed
    this.badBrews   = 0;
    this.millOrder  = 0;       // ticks left of the king's order to use the mill
    this.errand     = null;    // { load, store }: where they decided to take it

    // Venom: `venomous` is what each of its bites adds to the victim's `venom`
    this.venomous = def.venomous ?? 0;
    this.venom    = 0;
    this.poisoned = false;
    this.venomTicks = 0;

    // Hit and run: flees for this many ticks after each hit, then turns back
    this.hitAndRun = def.hitAndRun ?? 0;
    this.flitIn    = 0;        // ticks until it breaks away
    this.flitting  = false;
    this.fleeFrom  = null;
    this.dodge     = def.dodge ?? 0;   // chance that a blow misses it
    this.hover     = def.hover ?? 0;   // px above the ground when flying

    // Thinking: first look is immediate, then staggered so creatures take turns
    this.focus        = null;  // { name, target }: priority being acted on
    this.thinkTimer   = 0;
    this.thinkStagger = _uid % THINK_EVERY;

    // Gore: the scene watches `wounds` and spills thread. blood: null = bloodless
    this.blood    = def.blood === undefined ? BLOOD_RED : def.blood;
    this.wounds   = 0;
    this.hurtFrom = 0;   // direction blood flies: 1 right, -1 left, 0 either

    // Acts: things it stops to perform now and then, each with its own animation.
    // [{ name, ticks, weight, move }]: move is px per tick, forward, mid-act
    this.acts    = def.acts ?? null;
    this.actGap  = def.actGap ?? [240, 600];   // ticks between acts, at random
    this.act     = null;      // { def, ticks }: the one under way
    this.nextAct = this.acts ? this._actPause() : 0;

    // Devotion to a performer (see FanSystem)
    this.idol     = null;
    this.longing  = 0;       // ticks apart before she forgets him
    this.scolded  = 0;       // ticks of grudging obedience left
    this.faint    = 0;       // ticks of swoon left
    this.woe      = 0;       // ticks of mourning left
    this.mourns   = null;    // where the idol fell
    this.wary     = 0;       // ticks before she can fall for anyone again
    this.trailing = false;

    // Crime and despair (see StocksSystem and SpiritSystem)
    this.sentence = null;    // { building, ticks, raised }
    this.locked   = false;
    this.jeerWait = 0;
    this.jeering  = 0;
    this.leaving  = null;    // the edge they are walking out to
    this.departed = false;

    // Night and fire (see FireSystem)
    this.uid       = _uid;
    this.torch     = false;
    this.torchPaid = false;   // tonight's wood is spent
    this.torchWait = 0;       // ticks before lighting another
    this.alongside = null;    // building it is passing
    this.burning   = 0;       // ticks of being on fire left
    this.bucket    = false;   // carrying water
    this.dousing   = 0;
    this.abed      = false;   // indoors by order of the king

    // Holy orders (see ClergySystem)
    this.duty  = null;       // { kind, target, ticks, begun }
    this.waits = null;       // ticks until each duty comes round again
    this.sulk  = 0;

    // Moods
    this.moodSwing   = def.moodSwing   ?? MOOD_SWING;
    this.hungerTicks = def.hungerTicks ?? TIMING.HUNGER;
    this.hunger      = 0;      // 0 fed – 1 starving
    this.panics      = def.panics ?? false;
    this.panic       = 0;      // ticks of panic left
    this.calm        = 0;      // ticks of immunity to panic left

    // Overeating: { every: bites per growth, max: size limit }
    this.gluttony = def.gluttony ?? null;
    this.bites    = 0;
    this.size     = 1;
    this.spriteScale = def.spriteScale ?? 1;   // art pixels to game pixels

    // Row changing
    this.rowSpeed    = def.rowSpeed ?? 0;   // rows per tick; 0 = stays on its row
    this.wantRow     = 0;      // -1, 0 or 1, set each tick by the AI
    this.rowDir      = 0;
    this.rowProgress = 0;
    this.holdX       = false;  // stand still horizontally next tick

    this.attackCooldown = def.attackCooldown ?? TIMING.ATTACK_COOLDOWN;
    this.cooldown       = 0;
    this.actCount       = 0;   // lets the scene replay the swing on each act
    this.dyingTicks     = def.dyingTicks  ?? TIMING.DYING;
    this.corpseTicks    = def.corpseTicks ?? TIMING.CORPSE;
    this.decayTicks     = this.corpseTicks;
    this.corpseHP       = def.corpseHP ?? this.maxHP;
  }

  get isTipsy() { return this.pints >= ALE.TIPSY; }
  get isDrunk() { return this.pints >= ALE.DRUNK; }

  get isChild() { return this.maturity < 1; }

  // Set how grown up it is: { size, hp, damage, speed } are a newborn's share of
  // the adult's. Children do not bleed.
  mature(maturity, def, newborn) {
    this.maturity = Math.min(1, maturity);
    const share = key => newborn[key] + (1 - newborn[key]) * this.maturity;
    const maxHP = Math.max(1, Math.round((def.maxHP ?? def.initHP ?? 2) * share('hp')));
    this.currentHP += Math.max(0, maxHP - this.maxHP);
    this.maxHP      = maxHP;
    this.currentHP  = Math.min(this.currentHP, maxHP);
    this.size       = share('size');
    this.width      = def.width  * this.size;
    this.height     = def.height * this.size;
    this.speed      = def.speed  * share('speed');
    this.damage     = (def.damage ?? 1) * share('damage');
    this.blood      = this.isChild ? null : def.blood === undefined ? BLOOD_RED : def.blood;
  }

  // Take up a new calling: the body and habits of another type, while staying the
  // same person. Wounds carry over in proportion.
  become(type, def) {
    const health = this.currentHP / this.maxHP;
    this.calling    = type;
    this.QP         = [...(def.QP ?? [])];
    this.maxHP      = def.maxHP ?? def.initHP ?? 2;
    this.currentHP  = this.maxHP * health;
    this.corpseHP   = def.corpseHP ?? this.maxHP;
    this.width      = def.width;
    this.height     = def.height;
    this.sight      = def.sight ?? 1;
    this.rowSight   = def.rowSight ?? 0;
    this.speed      = def.speed ?? 1;
    this.run        = runOf(def);
    this.wind       = Math.min(this.wind, this.run?.distance ?? 0);
    this.rowSpeed   = def.rowSpeed ?? 0;
    this.damage     = def.damage ?? 1;
    this.carryLimit = def.carryLimit ?? CARRY_LIMIT;
    this.moodSwing  = def.moodSwing ?? MOOD_SWING;
    this.panics     = def.panics ?? false;
    this.panic      = 0;
    this.act        = null;
    this.acts       = def.acts ?? null;
    this.actGap     = def.actGap ?? this.actGap;
    this.nextAct    = 60;      // shows off the new trade at once
    this.priorities = [...(def.priorities ?? [])];
    this.spriteScale    = def.spriteScale ?? 1;
    this.attackCooldown = def.attackCooldown ?? TIMING.ATTACK_COOLDOWN;
    // A calling with no art of its own can borrow another's, tinted
    this.skin  = { art: def.skins?.[0]?.art ?? type, names: this.skin?.names };
    this.tint  = def.tint ?? null;
    this.shoots = def.shoots ?? null;
    this.ammo   = def.ammo ?? Infinity;
    this.reach = def.reach ?? 0;
    this.mishap = def.mishap ?? 0;
    this.vaultChance = def.vault ?? 0;
    this.vaultTip    = def.vaultTip ?? null;
    this.drop();
    this.lookAgain();
  }

  // Name of its sprite sheet
  get art() { return this.garb?.art || (this.bare && this.skin?.bareArt) || this.uniform || (this.poxy && this.skin?.poxArt) || this.skin?.art || this.s_type; }

  // Width as drawn on its current row
  get drawnWidth() { return this.width * rowScale(this.layerIndex); }

  // Mid-step between two rows
  get isBetweenRows() { return this.rowProgress > 0; }

  get pace() {
    if (!this.running) return this.speed;
    // The top speed never makes running slower than walking
    return Math.max(this.speed, Math.min(this.speed * this.run.speed, this.run.top));
  }

  // Decide whether to run this tick. Running spends wind; anything else restores it.
  _tickGait() {
    const wants = this.panic > 0 || this.hurry;
    this.hurry   = false;
    this.running = false;
    if (!this.run) return;
    this.running = wants && !this.winded && !this.holdX && this.entState === ENTITY_STATES.WALK;
    if (this.running) {
      this.wind  -= this.pace * WALK_SPEED;
      this.winded = this.wind <= 0;
      return;
    }
    const { distance, rest } = this.run;
    this.wind = Math.min(distance, Math.max(0, this.wind) + distance / rest);
    if (this.wind >= distance * RUN.READY) this.winded = false;
  }

  // Pace in screen pixels. True speed is the same on every row; a distant row
  // shows a wider stretch of land, so each step covers fewer pixels there.
  get drawnPace() { return this.pace * WALK_SPEED * rowScale(this.layerIndex); }

  // Horizontal px per tick, signed. Zero unless walking.
  get velocity() {
    if (this.entState !== ENTITY_STATES.WALK) return 0;
    // Drunks lurch: a few quick steps on, one back
    const pace = this.isDrunk ? this.drawnPace * (0.65 + 0.9 * Math.sin(this.reel)) : this.drawnPace;
    return this.direction === DIRECTIONS.WEST ? pace : -pace;
  }

  get isAlive() {
    return this.entState !== ENTITY_STATES.DYING && this.entState !== ENTITY_STATES.DEAD;
  }

  // Corpse fully eaten or decayed: the scene removes it.
  get isGone() {
    if (this.departed) return true;
    return this.entState === ENTITY_STATES.DEAD && (this.decayTicks <= 0 || this.corpseHP <= 0);
  }

  sortedPriorities() {
    const score = p => p.score + this.mood(p.name);
    return [...this.priorities].sort((a, b) => score(b) - score(a));
  }

  // Score bonus from current state: wounds breed fear, hunger breeds appetite.
  mood(priorityName) {
    if (priorityName === PRIORITIES.SURVIVAL) return (1 - this.currentHP / this.maxHP) * this.moodSwing;
    if (priorityName === PRIORITIES.FOOD)     return this.hunger * this.moodSwing;
    return 0;
  }

  _actPause() {
    const [min, max] = this.actGap;
    return Math.round(min + Math.random() * (max - min));
  }

  // One tick of performing, for a creature with nothing more pressing to do.
  perform() {
    if (!this.act) {
      if (--this.nextAct > 0) return;
      let roll  = Math.random() * this.acts.reduce((sum, a) => sum + (a.weight ?? 1), 0);
      const def = this.acts.find(a => (roll -= a.weight ?? 1) < 0) ?? this.acts[0];
      this.act  = { def, ticks: 0 };
      this.actCount++;
    }
    const { def } = this.act;
    if (++this.act.ticks > def.ticks) {
      this.stopAct();
      return;
    }
    this.entState = ENTITY_STATES.ACT;
    const done = this.act.ticks / def.ticks;
    if (def.move && done > 0.2 && done < 0.6) {
      const right = this.direction === DIRECTIONS.WEST;
      if (!this.isAt(right ? 'right' : 'left')) this.x += (right ? 1 : -1) * def.move * rowScale(this.layerIndex);
    }
  }

  // Finished, or interrupted
  // Launch straight into the act marked `defiant`, if there is one
  provoke() {
    const def = this.isAlive && !this.sentence && this.acts?.find(a => a.defiant);
    if (!def) return;
    this.act = { def, ticks: 0 };
    this.actCount++;
  }

  stopAct() {
    if (!this.act) return;
    this.act      = null;
    this.nextAct  = this._actPause();
    if (this.entState === ENTITY_STATES.ACT) this.entState = ENTITY_STATES.WALK;
  }

  // Per-tick timers for a living entity
  tickTimers() {
    if (this.cooldown > 0) this.cooldown--;
    if (this.panic > 0) this.panic--;
    if (this.calm > 0) this.calm--;
    if (this.venom > 0) this._festers();
    if (this.hitAndRun) this._flit();
    if (this.pints > 0) {
      this.pints = Math.max(0, this.pints - 1 / ALE.SOBER);
      this.reel += 0.07;
    }
    this.hunger = Math.min(1, this.hunger + 1 / this.hungerTicks);
    if (this.memory.ticks !== undefined && --this.memory.ticks <= 0) this.memory = {};
    this._tickGait();
  }

  _festers() {
    this.venom = Math.max(0, this.venom - 1 / VENOM.FADE);
    if (this.venom >= VENOM.DEADLY) this.poisoned = true;
    if (this.venom < VENOM.SAFE)    this.poisoned = false;
    if (!this.poisoned || ++this.venomTicks % VENOM.EVERY !== 0) return;
    this.takeDamage(VENOM.HURT);
    if (this.currentHP <= 0) this.causeOfDeath = 'venom';
  }

  cureVenom() {
    this.venom    = 0;
    this.poisoned = false;
  }

  // Break away once the blow has been seen to land, and come round again
  _flit() {
    if (this.flitIn > 0 && --this.flitIn === 0) {
      this.panic    = this.hitAndRun;
      this.flitting = true;
      this.entState = ENTITY_STATES.WALK;
      this.turnAway(this.fleeFrom);
    } else if (this.flitting && this.panic === 0) {
      this.flitting  = false;
      this.direction = this.direction === DIRECTIONS.WEST ? DIRECTIONS.EAST : DIRECTIONS.WEST;
    }
  }

  // Drop the current focus and look for targets on the next tick
  lookAgain() {
    this.focus      = null;
    this.thinkTimer = 0;
  }

  isAlly(target) {
    return this.faction !== null && this.faction === target.faction;
  }

  startPanic(ticks = TIMING.PANIC) {
    if (!this.panics || this.isTipsy || this.calm > 0 || this.panic >= ticks) return false;
    this.panic    = ticks;
    this.meal     = null;
    this.entState = ENTITY_STATES.WALK;
    return true;
  }

  soothe(ticks = 180) {
    this.panic = 0;
    this.calm  = ticks;
  }

  // Ask to move one row toward the given row. Takes effect over the next ticks.
  stepToward(row) {
    this.wantRow = Math.sign(row - this.layerIndex);
  }

  advanceRow() {
    const want = this.wantRow;
    this.wantRow = 0;
    if (want === 0) {
      this.rowProgress = Math.max(0, this.rowProgress - this.rowSpeed);
      return;
    }
    const next = this.layerIndex + want;
    if (next < LAYERS.GAMEPLAY_START || next >= LAYERS.COUNT) return;
    if (want !== this.rowDir) {
      this.rowDir      = want;
      this.rowProgress = 0;
    }
    this.rowProgress += this.rowSpeed;
    if (this.rowProgress < 1) return;
    this.layerIndex  = next;
    this.rowProgress = 0;
    if (this.carrying) this.carrying.layerIndex = next;
  }

  face(target) {
    this.direction = this.x < target.x ? DIRECTIONS.WEST : DIRECTIONS.EAST;
  }

  turnAway(target) {
    this.direction = this.x < target.x ? DIRECTIONS.EAST : DIRECTIONS.WEST;
  }

  // src: the entity responsible, if any. It is remembered for GRUDGE.
  takeDamage(amount = 1, src = null) {
    if (this.entState === ENTITY_STATES.DYING) return;
    this.wounds  += amount;
    this.hurtFrom = src ? Math.sign(this.x - src.x) : 0;
    if (this.entState === ENTITY_STATES.DEAD) {
      this.corpseHP -= amount;
      return;
    }
    this.harmed = src && src !== this && src.villager && this.villager ? { by: src, tool: this.hitBy } : null;
    this.hitBy  = null;
    this.currentHP -= amount;
    this.stopAct();
    if (this.carrying && Math.random() < DROP_CHANCE) this.drop();
    if (src) {
      this.meal = null;
      this.lookAgain();
    }
    if (src && !this.isAlly(src)) {
      this.memory = { type: 'ATTACKED_BY', src: src.id, ticks: TIMING.GRUDGE };
      if (this.priorities.some(p => p.name === PRIORITIES.GRUDGE)) {
        this.panic = 0;
        this.face(src);
      }
    }
    if (this.currentHP <= 0) this.die();
  }

  die() {
    this.currentHP = 0;
    this.entState  = ENTITY_STATES.DYING;
    this.drop();
    if (this.isChild) {
      // Children are simply gone: no body, no blood
      this.entState   = ENTITY_STATES.DEAD;
      this.QP         = [];
      this.decayTicks = 0;
    }
  }

  becomeCorpse() {
    this.entState = ENTITY_STATES.DEAD;
    this.QP       = [QP.IS_CORPSE];
  }

  // Claims this entity's next action. Returns false while still cooling down.
  tryAct() {
    if (this.cooldown > 0) return false;
    this.cooldown = this.attackCooldown;
    this.actCount++;
    return true;
  }

  // Cooldown-limited hit. Returns true if damage landed.
  strike(target, amount = this.damage) {
    if (!this.tryAct()) return false;
    if (this.isDrunk && Math.random() < ALE.MISS) return false;
    if (target.dodge && Math.random() < target.dodge) return false;
    target.takeDamage(amount, this);
    this.struck = target;
    if (this.venomous && target.venom !== undefined) target.venom += this.venomous;
    if (this.hitAndRun) {
      this.flitIn   = 30;
      this.fleeFrom = target;
    }
    if (target.entState === ENTITY_STATES.DYING && this.eatsCorpses) this.meal = target;
    return true;
  }

  get eatsCorpses() {
    return this.diet.includes(QP.IS_CORPSE) && this.priorities.some(p => p.name === PRIORITIES.FOOD);
  }

  canEat(target) {
    if (target.QP.includes(QP.IS_CROP) && this.hunger < RAID.APPETITE) return false;
    if (target.isAlive && this.diet.includes(QP.IS_LIVING) && !this.isAlly(target)) return true;
    return this.diet.some(tag => target.QP.includes(tag));
  }

  // Cooldown-limited bite that heals the eater. Returns true if it landed.
  eat(target, amount = 1) {
    if (!this.canEat(target)) return false;
    this.entState = ENTITY_STATES.EAT;
    if (!this.strike(target, amount)) return false;
    this.heal(amount);
    this.hunger = Math.max(0, this.hunger - 0.34);
    this.bites++;
    if (this.gluttony && this.bites % this.gluttony.every === 0) this.grow();
    return true;
  }

  // Bigger, tougher, slower
  grow() {
    if (this.size >= this.gluttony.max) return;
    const factor = Math.min(1.15, this.gluttony.max / this.size);
    this.size   *= factor;
    this.width  *= factor;
    this.height *= factor;
    this.speed  /= factor;
    this.maxHP++;
    this.currentHP++;
  }

  canPickUp(target) {
    return !this.carrying
      && target.e_type === 'SmartObj'
      && !target.carrier
      && target.bulk <= this.carryLimit * this.size;
  }

  pickUp(target) {
    if (!this.canPickUp(target)) return false;
    this.carrying  = target;
    target.carrier = this;
    target.x       = this.x;
    return true;
  }

  drop() {
    const obj = this.carrying;
    if (!obj) return null;
    obj.x          = this.x;
    obj.layerIndex = this.layerIndex;
    obj.carrier   = null;
    this.carrying = null;
    return obj;
  }

  heal(amount = 1) {
    this.currentHP = Math.min(this.maxHP, this.currentHP + amount);
  }

  isAt(screenEdge) {
    if (screenEdge === 'left')  return this.x <= 0;
    if (screenEdge === 'right') return this.x + this.drawnWidth >= SCREEN.WIDTH;
    return false;
  }
}

export class SmartObj {
  constructor(type, def, layerIndex, x) {
    this.id         = `${type}_${_uid++}`;
    this.s_type     = type;
    this.e_type     = 'SmartObj';
    this.QP         = [...(def.QP ?? [])];
    this.layerIndex = layerIndex;
    this.x          = x;
    this.width      = def.width  ?? 30;
    this.height     = def.height ?? 30;
    this.hp         = def.hp     ?? 2;
    this.burns   = def.burns ?? 1;   // 0 for what no torch can light
    this.burning = 0;
    this.spriteScale = def.spriteScale ?? 1;   // art pixels to game pixels
    this.weight  = def.weight ?? Infinity;      // strength of wind that shifts it
    this.called  = def.called;
    this.prized  = def.prized ?? false;         // its loss is news
    this.carrier    = null;
    this.poxy       = false;
    this.sprite     = null;
  }

  get drawnWidth() { return this.width * rowScale(this.layerIndex); }

  // How big it is to lift and throw
  get bulk() { return Math.sqrt(this.width * this.height); }

  get isAlive() { return false; }
  get isGone()  { return this.hp <= 0; }

  takeDamage(amount = 1) {
    this.hp -= amount;
  }
}
