import { ConscienceSystem } from './ConscienceSystem.js';
import { AleSystem } from './AleSystem.js';
import { ClergySystem } from './ClergySystem.js';
import { FanSystem } from './FanSystem.js';
import { FireSystem } from './FireSystem.js';
import { PenSystem } from './PenSystem.js';
import { CultSystem } from './CultSystem.js';
import { SacredSystem } from './SacredSystem.js';
import { SpiritSystem } from './SpiritSystem.js';
import { SolitudeSystem } from './SolitudeSystem.js';
import { StocksSystem } from './StocksSystem.js';
import { TradeSystem } from './TradeSystem.js';
import { ENTITY_STATES, LAYERS, PRIORITIES, BOOT, DIRECTIONS, FAMILY, QP, RAID, RANKS, SCREEN, SIEGE_ALARM, rowScale } from './constants.js';

const DAY_TICKS  = 5400;
const SPOT_WIDTH = 10;
const MAX_NOTICES = 20;
const TALLY = { QUIET: 600, MOST: 2700 };   // ticks without more news, and the longest it is held
const BUILD_GAP  = 4;    // px between neighbours on a row, and at the screen edge

// One worker's share of a field. Looks enough like an entity to be seen and eaten
// by creatures with IS_CROP in their diet, until it is ripe.
export class Plot {
  constructor(building, index) {
    this.id         = `${building.type}_PLOT_${index}`;
    this.e_type     = 'Plot';
    this.building   = building;
    this.layerIndex = building.layerIndex;
    this.width      = building.width / building.workers.length;
    this.x          = building.x + this.drawnWidth * index;
    this.isBetweenRows = false;
    this.isAlive    = false;
    this.growth     = null;    // null is bare soil, 1 is ripe
    this.plants     = [];      // sprites
    this.onBitten   = null;
  }

  get drawnWidth() { return this.width * rowScale(this.layerIndex); }
  get isGone()     { return !this.isGrowing; }
  get isGrowing()  { return this.growth !== null && this.growth < 1; }
  get QP()         { return this.isGrowing ? [QP.IS_CROP] : []; }

  grow(amount) {
    this.growth = Math.min(1, this.growth + amount);
  }

  // A bite sets it back; eaten to the ground, it must be sown again
  takeDamage(amount = 1, src = null) {
    if (!this.isGrowing) return;
    this.growth -= RAID.BITE * amount;
    if (this.growth <= 0) this.growth = null;
    if (src) this.onBitten?.(src);
  }
}

// What enemies strike at when they attack the king's tower. Looks enough like an
// entity to be chased and hit.
export class Seat {
  constructor(building, { hp, repair }, faction) {
    this.id            = 'SEAT';
    this.e_type        = 'Seat';
    this.building      = building;
    this.layerIndex    = building.layerIndex;
    this.x             = building.x;
    this.width         = building.width;
    this.faction       = faction;
    this.isBetweenRows = false;
    this.poxImmune     = true;
    this.QP            = [];
    this.hp            = hp;
    this.maxHP         = hp;
    this.repair        = repair ?? null;   // { cost, hp }
    this.sinceHit      = Infinity;         // ticks
    this.hitFrom       = 1;                // side of the last blow: 1 right, -1 left
    this.onStruck      = null;
  }

  get drawnWidth() { return this.width * rowScale(this.layerIndex); }
  get isAlive()    { return this.hp > 0; }
  get underAttack() { return this.sinceHit < SIEGE_ALARM; }

  takeDamage(amount = 1, src = null) {
    if (!this.isAlive) return;
    this.hp       = Math.max(0, this.hp - amount);
    this.sinceHit = 0;
    if (src) {
      this.hitFrom = src.x + src.drawnWidth / 2 < this.x + this.drawnWidth / 2 ? -1 : 1;
      this.onStruck?.(src);
    }
  }
}

// A fixed place on a row. Not part of a row's entities, so creatures and
// projectiles ignore it.
export class Building {
  constructor(type, def, layerIndex, x) {
    this.type       = type;
    this.label      = def.label ?? type;
    this.stores     = def.stores ?? false;
    this.yields     = def.yields ?? null;    // what goods turn into here: { GRAIN: { beer: 6 } }
    this.tap        = !!def.yields && Object.values(def.yields).some(y => y.beer);
    this.accepts    = def.accepts ?? null;   // only these goods; null is anything unclaimed
    this.layerIndex = layerIndex;
    this.x          = x;
    this.width      = def.width;
    this.height     = def.height;
    this.sprite     = null;
    this.workers    = Array(def.slots ?? 0).fill(null);
    this.door       = this._spot(def.doorAt ?? 0.5);
    // Couples both go to the door; workers spread out
    this.family     = def.family ?? null;
    this.spots      = this.workers.map((_, i) => (this.family ? this.door : this._spot((i + 0.5) / this.workers.length)));
    this.settled    = 0;      // ticks a couple has been inside undisturbed
    this.shoos      = def.shoos ?? null;     // what is shouted at children who get in
    this.outcry     = null;   // { words, ticks, left } shouted from inside
    this.houses     = def.houses ?? 0;
    this.holds      = def.holds ?? null;     // stocks: { ticks, pelt, most }
    this.pen        = def.pen ?? null;       // animals: { holds, lift }
    this.gateOpen   = 0;
    this.prisoner   = null;
    // Fire (see FireSystem)
    this.burns      = def.burns ?? 1;
    this.fire       = 0;
    this.char       = 0;
    this.broken     = false;
    this.splash     = 0;      // ticks since water last hit it, counting down
    this.water      = def.water ?? false;
    this.around     = [0.02, 0.98, 0.2, 0.8, 0.4, 0.6].map(at => this._spot(at));   // places to fight it from
    this.bustle     = 0;      // 1 just after a delivery, fading to 0
    // Craftsmen (see TradeSystem)
    this.stock      = 0;      // loads put by to be worked on
    this.fresh      = 0;      // ticks a new batch stays news, counting down
    // A crop gives each worker a plot
    this.crop       = def.crop ?? null;
    this.plots      = this.crop ? this.workers.map((_, i) => new Plot(this, i)) : [];
  }

  get drawnWidth() { return this.width * rowScale(this.layerIndex); }

  // Fit for use: neither on fire nor waiting to be mended
  get isSound() { return this.fire <= 0 && !this.broken; }

  // A place to stand, usable as an AI target
  _spot(fraction) {
    return {
      layerIndex:    this.layerIndex,
      x:             this.x + this.drawnWidth * fraction - SPOT_WIDTH / 2,
      drawnWidth:    SPOT_WIDTH,
      isBetweenRows: false,
      building:      this,
      QP:            [],
    };
  }
}

// Villagers, their jobs and workplaces. Keeps the kingdom's `population` equal
// to the number of living villagers: a death lowers it, and an event that
// changes it brings settlers or takes lives.
export class VillageSystem {
  constructor(scene, cfg) {
    this.scene     = scene;
    this.cfg       = cfg;
    this.jobs      = cfg.jobs ?? {};
    this.buildings = [];
    this.villagers = [];
    this.placing   = null;   // building type the king is choosing a spot for
    this.placement = null;   // { layerIndex, x, problem } under the pointer
    this.seat      = null;   // the king's tower, if there is one
    this.mood      = null;   // { name, ticks }: how the king takes the latest news
    this.pondering = false;  // the king is looking over the Build scroll
    this.tallies   = new Map();   // key -> { items, tell, quiet, age }: see tally
    this.raids     = new Map();   // raider -> { building, ticks }
    this.sheltering = 0;     // ticks everyone who can stays indoors, by order of the king
    scene.eventSystem.onChoice(({ choice }) => {
      if (choice.hunt) this.hunt(choice.hunt);
      if (choice.shelter) this.sheltering = choice.shelter;
    });
    this.ale       = cfg.ale ? new AleSystem(this, cfg.ale) : null;
    this.fans      = Object.values(this.jobs).some(j => j.fans) ? new FanSystem(this) : null;
    this.pens      = Object.values(cfg.buildings ?? {}).some(b => b.pen) ? new PenSystem(this) : null;
    this.stocks    = new StocksSystem(this);
    this.conscience = cfg.conscience ? new ConscienceSystem(this, cfg.conscience) : null;
    this.trades    = Object.values(this.jobs).some(j => j.craft) ? new TradeSystem(this) : null;
    this.clergy    = Object.values(this.jobs).some(j => j.clergy) ? new ClergySystem(this) : null;
    this.fire      = cfg.fire ? new FireSystem(this, cfg.fire) : null;
    this.spirits   = cfg.spirits ? new SpiritSystem(this, cfg.spirits) : null;
    this.sacred    = cfg.sacred ? new SacredSystem(this, cfg.sacred) : null;
    this.cult      = cfg.cult ? new CultSystem(this, cfg.cult) : null;
    this.solitude  = cfg.solitude ? new SolitudeSystem(this, cfg.solitude) : null;
    this.selected  = null;
    this.selection = null;   // { x, y }: a new object for every selection
    this.notices   = [];     // newest last: { text, id }
    this._noticeId = 0;
    this._counted  = 0;      // population as of last tick
    this._founded  = false;
    this._clock    = 0;
    this._names    = {};
    for (const [group, names] of Object.entries(cfg.names ?? {})) {
      this._names[group] = [...names].sort(() => Math.random() - 0.5);
    }
  }

  addBuilding(type, layerIndex, x) {
    const building = new Building(type, this.cfg.buildings[type], layerIndex, x);
    for (const plot of building.plots) plot.onBitten = raider => this._alarm(building, raider);
    this.buildings.push(building);
    const { seat } = this.cfg.buildings[type];
    if (seat && !this.seat) {
      this.seat = new Seat(building, seat, this.cfg.villagerDef.faction);
      this.seat.onStruck = raider => {
        this._alarm(building, raider);
        this.scene.sky?.react('horror', { ticks: 120, weight: 4, x: building.x });
      };
    }
    return building;
  }

  // ------------------------------------------------------------------ building

  forSale() {
    return Object.keys(this.cfg.buildings).filter(type => this.cfg.buildings[type].cost);
  }

  canAfford(type) {
    return this.scene.kingdom.canAfford(this.cfg.buildings[type].cost);
  }

  // Where the building being placed would stand if centred on px, and what is
  // wrong with that, if anything
  tryPlacement(layerIndex, px) {
    const width = this.cfg.buildings[this.placing].width * rowScale(layerIndex);
    const x     = Math.max(BUILD_GAP, Math.min(SCREEN.WIDTH - BUILD_GAP - width, px - width / 2));
    const blocker = this.buildings.find(b => b.layerIndex === layerIndex
      && x < b.x + b.drawnWidth + BUILD_GAP && x + width + BUILD_GAP > b.x);
    const problem = !this.canAfford(this.placing) ? 'We cannot afford it.'
      : blocker ? `The ${blocker.label.toLowerCase()} is in the way.`
      : null;
    this.placement = { layerIndex, x, problem };
    return this.placement;
  }

  // Clear ground for a building, as near (layerIndex, px) as it can be had. Rows
  // in front of the picture and in the far distance are left alone.
  openGround(type, layerIndex, px) {
    const rows = [...new Set([layerIndex, 5, 6, 4, 3])].filter(r => r >= 3 && r <= 6);
    for (const row of rows) {
      const width = this.cfg.buildings[type].width * rowScale(row);
      for (let off = 0; off < SCREEN.WIDTH; off += 40) {
        for (const side of [-1, 1]) {
          const x = px + off * side - width / 2;
          if (x < BUILD_GAP || x + width > SCREEN.WIDTH - BUILD_GAP) continue;
          if (!this.buildings.some(b => b.layerIndex === row
            && x < b.x + b.drawnWidth + BUILD_GAP && x + width + BUILD_GAP > b.x)) return { layerIndex: row, x };
        }
      }
    }
    return null;
  }

  // Everyone out: the family inside, the curfewed, the prisoner
  evacuate(building) {
    for (const ent of this.villagers) {
      if (ent.indoors !== building) continue;
      ent.indoors = null;
      ent.abed    = false;
    }
    building.settled = 0;
    if (building.prisoner) this.stocks.release(building.prisoner);
  }

  // Gone for good. Its workers are out of a job, and the ground is free. Unless
  // `scorch` is off it leaves a black patch; otherwise it just pops.
  razeBuilding(building, { scorch = true } = {}) {
    this.evacuate(building);
    for (const worker of building.workers) if (worker) this._leavePost(worker);
    this.buildings = this.buildings.filter(b => b !== building);
    for (const [raider, raid] of this.raids) if (raid.building === building) this.raids.delete(raider);
    for (const ent of this.villagers) {
      if (ent.errand?.store === building) ent.errand = null;
      ent.lookAgain();
    }
    this.scene.clearBuilding(building, scorch);
  }

  // Pay for the building and raise it at the last placement tried
  confirmPlacement() {
    const type = this.placing;
    if (!type || !this.placement || this.placement.problem) return false;
    if (!this.scene.kingdom.spend(this.cfg.buildings[type].cost)) return false;
    const { layerIndex, x } = this.placement;
    this.scene.raiseBuilding(type, layerIndex, x);
    this.placing   = null;
    this.placement = null;
    this.notify(`A new ${this.cfg.buildings[type].label.toLowerCase()} stands.`);
    this.scene.drawIn(this.cfg.buildings[type].attracts ?? [], layerIndex);
    return true;
  }

  placingHint(touch = false) {
    if (!this.placing) return null;
    const label = this.cfg.buildings[this.placing].label.toLowerCase();
    return this.placement?.problem ?? (touch ? `Drag the ${label} into place.` : `Click the ground to build a ${label}. Right-click or Esc to cancel.`);
  }

  // Select a villager, remembering where on screen they were picked. Null clears.
  select(ent, x = ent?.x, y = ent?.sprite?.y) {
    this.selected  = ent;
    this.selection = ent ? { x, y } : null;
  }

  // ------------------------------------------------------------------ orders

  // Pass a villager to count only the places open to them
  freeSlots(jobName, ent = null) {
    if (ent?.isChild || ent?.devout || (ent && this.jobs[ent.job]?.forLife)) return 0;
    const { becomes, only } = this.jobs[jobName];
    if (becomes && this.lacks(jobName)) return 0;
    if (becomes) return !only || !ent?.skin?.names || ent.skin.names === only ? Infinity : 0;
    return this._workplaces(jobName).reduce((n, b) => n + b.workers.filter((_, i) => this._admits(b, i, ent)).length, 0);
  }

  // Some jobs `need` a building, one each. True if there is none to spare.
  lacks(jobName) {
    const { needs } = this.jobs[jobName];
    return !!needs && this.buildings.filter(b => b.type === needs && b.isSound).length <= this.villagers.filter(e => e.job === jobName).length;
  }

  // Villagers the hovels have beds for
  get beds() { return this.buildings.reduce((n, b) => n + (b.isSound ? b.houses : 0), 0); }

  // Give a villager a job, or none (null). Returns false if there is no room.
  assign(ent, jobName) {
    if (!ent.isAlive || ent.devout) return false;
    if (jobName === ent.job) return true;
    if (this.jobs[ent.job]?.forLife) return false;
    if (jobName && !this.freeSlots(jobName, ent)) return false;
    this._leavePost(ent);
    const { becomes } = this.jobs[jobName] ?? {};
    if (becomes) {
      ent.job = jobName;
      ent.become(becomes, this.scene.registry.get('config').entityDefs[becomes]);
    } else if (jobName) {
      const distance = b => Math.abs(b.x - ent.x) + Math.abs(b.layerIndex - ent.layerIndex) * LAYERS.ROW_REACH;
      const building = this._workplaces(jobName)
        .filter(b => b.workers.some((_, i) => this._admits(b, i, ent)))
        // A hovel where someone is already waiting comes first
        .sort((a, b) => (b.family ? b.workers.filter(Boolean).length - a.workers.filter(Boolean).length : 0)
          || distance(a) - distance(b))[0];
      const slot = building.workers.findIndex((_, i) => this._admits(building, i, ent));
      building.workers[slot] = ent;
      ent.job  = jobName;
      ent.post = { building, slot };
      const { wears, craft } = this.jobs[jobName];
      ent.uniform = wears ?? null;
      // Some of them are not to be trusted
      if (craft?.cheat) ent.crook ??= Math.random() < 0.5;
    }
    ent.lookAgain();
    return true;
  }

  // What the villager is doing, in words
  describe(ent) {
    const alarm = this.fire?.describe(ent);
    if (alarm)                                     return alarm;
    const quarry = !ent.indoors && !ent.panic && this.sacred?.describe(ent);
    if (quarry)                                    return quarry;
    if (ent.booted)                                return 'Out on their ear';
    if (ent.indoors)                               return ent.isChild ? 'Hiding in the hovel' : 'Behind closed doors';
    if (ent.poisoned)                              return 'Poisoned! Needs a beer';
    if (ent.scared > 0 || ent.panic > 0)           return 'Fleeing!';
    if (ent.focus?.name === PRIORITIES.DEFEND)     return ent.calling ? 'Answering the alarm!' : `Defending the ${ent.post?.building.crop?.label ?? 'field'}!`;
    if (ent.entState === ENTITY_STATES.ATTACK)     return 'Fighting';
    if (ent.entState === ENTITY_STATES.EAT)        return 'Eating';
    if (ent.leaving)                               return 'Leaving for good';
    const justice = this.stocks.describe(ent);
    if (justice)                                   return justice;
    const swayed = this.cult?.describe(ent);
    if (swayed)                                    return swayed;
    const holy = this.clergy?.describe(ent);
    if (holy)                                      return holy;
    const devotion = this.fans?.describe(ent);
    if (devotion)                                  return devotion;
    if (ent.entState === ENTITY_STATES.WORK && this._plotOf(ent)) {
      const { crop } = ent.post.building;
      const { growth } = this._plotOf(ent);
      return growth === null ? `Sowing ${crop.label}` : growth < 1 ? `Tending the ${crop.label}` : `Harvesting ${crop.label}`;
    }
    const trade = this.trades?.describe(ent);
    if (trade)                                     return trade;
    if (ent.leading)                               return `Leading ${ent.leading.petName ?? 'a stray'} home`;
    if (ent.focus?.name === 'HERD')                return 'Chasing a stray';
    if (ent.entState === ENTITY_STATES.WORK)       return `Working at the ${ent.post?.building.label.toLowerCase()}`;
    if (ent.entState === ENTITY_STATES.DRINK)      return 'Drinking at the brewhouse';
    if (ent.carrying?.s_type === 'STEIN')          return 'Nursing an ale';
    if (ent.isDrunk && !ent.carrying)              return 'Blind drunk';
    if (ent.carrying) {
      const store = this.storeFor(ent.carrying, ent.x, ent);
      return `Carrying ${ent.carrying.s_type.toLowerCase()}${store ? ` to the ${store.label.toLowerCase()}` : ''}`;
    }
    if (ent.visiting)                              return ent.visiting.family ? 'Off home to see what the noise is' : 'Up to no good';
    if (ent.isChild)                               return 'A child, too young for work';
    if (ent.post && !ent.post.building.isSound)    return `The ${ent.post.building.label.toLowerCase()} is burnt`;
    const mind = this.conscience?.describe(ent);
    if (mind)                                      return mind;
    if (ent.cross > 0 && ent.focus?.name === 'WORK') return 'Too cross to work';
    if (ent.focus?.name === 'WORK')                return ent.post?.building.family ? 'At the hovel, waiting' : 'Walking to work';
    if (ent.act)                                   return ent.act.def.label ?? 'Performing';
    if (ent.calling && this.rankOf(ent) && !this.jobs[ent.job].idle) return `On watch, ${this.rankOf(ent)}`;
    if (this.jobs[ent.job]?.idle)                  return this.jobs[ent.job].idle;
    if (this.conscience?.isTroubled(ent))          return 'Something is weighing on them';
    return ent.job ? 'Distracted' : 'Idle, picking up loot';
  }

  // How much of their job someone has mastered, 0 to 1
  skillOf(ent) {
    const training = this.jobs[ent.job]?.training;
    return training ? Math.min(1, ent.served / training.ticks) : 0;
  }

  // Skill in whole steps, worn as stars
  starsOf(ent) {
    const ranks = this.jobs[ent.job]?.training?.ranks ?? RANKS;
    return Math.floor(this.skillOf(ent) * (ranks.length - 1) + 1e-9);
  }

  // Standing in a job that trains, or null
  rankOf(ent) {
    const training = this.jobs[ent.job]?.training;
    return training ? (training.ranks ?? RANKS)[this.starsOf(ent)] : null;
  }

  // What practice makes of one of the job's figures: its own value for a beginner,
  // `training[key]` times that for a master
  practised(ent, key) {
    const mind = key === 'pace' && this.conscience ? this.conscience.pace(ent) : 1;
    return mind * (1 + ((this.jobs[ent.job]?.training?.[key] ?? 1) - 1) * this.skillOf(ent));
  }

  // ------------------------------------------------------------------ work

  // Where WORK sends a villager now: goods go to the nearest store, otherwise to
  // their post. Null if there is nothing to do.
  goalFor(ent) {
    if (!ent.villager) return null;
    if (ent.carrying) {
      if (ent.carrying.s_type === 'STEIN') return null;   // no hurry
      return this.storeFor(ent.carrying, ent.x, ent)?.door ?? null;
    }
    return ent.post?.building.isSound ? ent.post.building.spots[ent.post.slot] : null;
  }

  // Where goods belong: the nearest building that asks for them by name, or
  // failing that the nearest one that takes anything. A carrier with a choice of
  // ways to use the goods makes up their own mind.
  storeFor(obj, x = obj.x, ent = null) {
    const stores = this.buildings.filter(b => b.stores && b.isSound);
    const asking = stores.filter(b => b.accepts?.includes(obj.s_type));
    const usable = this.belongsAtMill(obj) ? asking : stores.filter(b => !b.accepts);
    if (this.ale && ent?.villager && usable.some(b => b.tap)) return this.ale.choose(ent, usable);
    return usable.sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0] ?? null;
  }

  // Does only a particular kind of building take this? Then it waits for one.
  belongsAtMill(obj) {
    return Object.values(this.cfg.buildings).some(def => def.accepts?.includes(obj.s_type));
  }

  // Fighters leave harvested goods for villagers to bring in
  leavesToHaulers(ent, obj) {
    return !ent.villager
      && this.buildings.some(b => b.accepts?.includes(obj.s_type))
      && this.villagers.some(v => v.isAlly(ent));
  }

  // One tick of labour at the villager's post. On a plot: sow bare soil, tend the
  // crop until it is ripe, then reap it.
  work(ent) {
    if (this.conscience?.justice.refuses(ent)) return;
    const job  = this.jobs[ent.job];
    if (ent.cross > 0) {
      ent.cross--;
      ent.entState = ENTITY_STATES.IDLE;
      ent.holdX    = true;
      return;
    }
    if (job.craft) { this.trades.work(ent); return; }
    const plot = this._plotOf(ent);
    if (ent.post.building.family) {
      // Wait on the doorstep for the other half
      ent.entState = ENTITY_STATES.IDLE;
      ent.holdX    = true;
      ent.atDoor   = this._clock;
      return;
    }
    if (!job.makes && !plot) {   // nothing to make here: the work is elsewhere
      ent.entState = ENTITY_STATES.IDLE;
      ent.holdX    = true;
      return;
    }
    ent.entState = ENTITY_STATES.WORK;
    if (ent.isDrunk && this._clock % 2) return;   // half speed
    const pace = (this.spirits?.pace ?? 1) * this.practised(ent, 'pace');
    if (plot?.isGrowing) {
      const { crop } = ent.post.building;
      plot.grow(pace * (this.scene.rain?.growth ?? 1) * (1 - crop.untended) / crop.growTicks);
      return;
    }
    if ((ent.workDone += pace) < this._taskTicks(ent)) return;
    ent.workDone = 0;
    if (plot) {
      const sowing = plot.growth === null;
      plot.growth  = sowing ? 0 : null;
      if (sowing) return;
    }
    const goods = this.scene.spawnAt(job.makes, ent.layerIndex, ent.x);
    if (goods) ent.pickUp(goods);
    this.conscience?.slip(ent, job.makes);
  }

  // How far along the current task is, 0 to 1
  progress(ent) {
    const crafted = this.trades?.progress(ent);
    if (crafted != null) return crafted;
    const plot = this._plotOf(ent);
    return plot?.isGrowing ? plot.growth : ent.workDone / this._taskTicks(ent);
  }

  // ------------------------------------------------------------------ families

  // The door a frightened child runs to, or a curious one wanders up to
  shelterFor(ent) {
    const keptIn = this.fire?.isKeptIn(ent);
    if (!keptIn && (!ent.scared || !ent.isChild)) return this._canPester(ent.visiting) ? ent.visiting.door : null;
    const distance = b => Math.abs(b.door.x - ent.x) + Math.abs(b.layerIndex - ent.layerIndex) * LAYERS.ROW_REACH;
    const homes = this.buildings.filter(b => b.houses && b.isSound).sort((a, b) => distance(a) - distance(b));
    return (homes.find(b => b !== ent.shooed || !this._isBusy(b)) ?? homes[0])?.door ?? null;
  }

  hide(ent, door) {
    if (ent.isChild && this._walkIn(ent, door.building)) return;
    if (ent.visiting === door.building) {
      this._pester(ent, door.building);
      return;
    }
    ent.indoors = door.building;
    ent.abed    = !ent.isChild;
    ent.focus   = null;
  }

  // ------------------------------------------------------------------ raids

  // Someone is at a building who should not be
  alarm(building, raider) {
    this._alarm(building, raider);
  }

  // The king wants every one of these dead: fighters go after them wherever they are
  hunt(type) {
    for (const { entities } of this.scene.layers) {
      for (const ent of entities) if (ent.s_type === type && ent.isAlive) this.raids.set(ent, { building: null, ticks: RAID.HUNT });
    }
  }

  cropsOn(row) {
    return this.buildings.filter(b => b.layerIndex === row).flatMap(b => b.plots);
  }

  isRaiding(target) {
    return target.isAlive && this.raids.has(target);
  }

  // Who DEFEND sends this one after. Villagers stand up for their own field while
  // in good health; fighters answer an alarm anywhere. Nobody faces what the
  // village dreads.
  raiderFor(ent) {
    const farmer = ent.villager && !ent.calling;
    if (farmer && ent.currentHP <= ent.maxHP / 2) return null;
    let best = null;
    let near = Infinity;
    for (const [raider, { building }] of this.raids) {
      if (!raider.isAlive || this._isDreaded(raider) || ent.isAlly(raider)) continue;
      if (farmer && ent.post?.building !== building) continue;
      const distance = Math.abs(raider.x - ent.x) + Math.abs(raider.layerIndex - ent.layerIndex) * LAYERS.ROW_REACH;
      if (distance < near) [best, near] = [raider, distance];
    }
    return best;
  }

  // ------------------------------------------------------------------ the king

  // The tower has fallen, and the kingdom with it
  get fallen() { return !!this.seat && !this.seat.isAlive; }

  // The tower, if this one is an enemy near enough to notice it
  siegeFor(ent) {
    const { seat } = this;
    if (!seat?.isAlive || seat.faction === ent.faction) return null;
    if (Math.abs(seat.layerIndex - ent.layerIndex) > ent.rowSight) return null;
    const gap = Math.max(seat.x - (ent.x + ent.drawnWidth), ent.x - (seat.x + seat.drawnWidth));
    return gap <= ent.sight * ent.drawnWidth ? seat : null;
  }

  canRepair() {
    const { seat } = this;
    return !!seat?.repair && seat.isAlive && seat.hp < seat.maxHP && this.scene.kingdom.canAfford(seat.repair.cost);
  }

  repairSeat() {
    const { seat } = this;
    if (!this.canRepair() || !this.scene.kingdom.spend(seat.repair.cost)) return false;
    seat.hp = Math.min(seat.maxHP, seat.hp + seat.repair.hp);
    return true;
  }

  // The king reacts to news for a while
  feel(name, ticks = 180) {
    this.mood = { name, ticks };
  }

  // ------------------------------------------------------------------ people

  tick() {
    const { kingdom, layers } = this.scene;
    this._clock++;
    if (this.seat) this.seat.sinceHit++;
    if (this.sheltering > 0) this.sheltering--;
    if (this.mood && --this.mood.ticks <= 0) this.mood = null;
    const ordered = Math.round(kingdom.get('population')) - this._counted;

    this.conscience?.watch();
    for (const ent of this.villagers) if (!ent.isAlive) this._bury(ent);
    this.villagers = this.villagers.filter(e => e.isAlive);

    for (const layer of layers) {
      for (const ent of layer.entities) {
        if (ent.villager && ent.isAlive && !ent.name) this._welcome(ent);
      }
    }

    if (ordered > 0) this._settle(ordered);
    if (!this._founded) this._appoint(this.cfg.founders ?? {});
    if (ordered < 0) this._sicken(-ordered);
    this._founded = true;

    for (const building of this.buildings) {
      if (building.family) this._keepHouse(building);
      if (building.outcry && --building.outcry.left <= 0) building.outcry = null;
    }
    for (const ent of this.villagers) if (ent.isChild) this._raise(ent);

    for (const ent of this.villagers) if (this.jobs[ent.job]?.training) this._train(ent);
    for (const ent of this.villagers) {
      if (!ent.oops) continue;
      this.notify(`${ent.name} stabbed ${ent.oops.name ?? 'a neighbour'}! Sorry!`);
      ent.oops = null;
    }
    // One performer lifts the village. A second is just noise.
    const star = this.villagers.find(e => e.act && this.jobs[e.job]?.cheer);
    if (star) kingdom.delta('morale', this.jobs[star.job].cheer * this.practised(star, 'cheer') / DAY_TICKS);

    this.fire?.tick(this.scene.timeOfDay);
    this.fans?.tick();
    this.pens?.tick();
    this.sacred?.tick();
    this.cult?.tick();
    this.stocks.tick(this.scene.timeOfDay);
    this.clergy?.tick();
    this.trades?.tick();
    this.conscience?.tick();
    this.ale?.tick(this.scene.timeOfDay);
    for (const ent of this.villagers) {
      if (ent.poisoned && !ent.poisonTold) this.notify(`${ent.name} is poisoned! Beer is the only cure.`);
      ent.poisonTold = ent.poisoned;
    }

    for (const [key, t] of this.tallies) {
      t.age++;
      if (--t.quiet > 0 && t.age < TALLY.MOST) continue;
      this.tallies.delete(key);
      this.notify(t.tell(t.items));
    }

    // Crops creep up on their own; tending them is much faster
    for (const { crop, plots } of this.buildings) {
      for (const plot of plots) if (plot.isGrowing) plot.grow(crop.untended * (this.scene.rain?.growth ?? 1) / crop.growTicks);
    }
    for (const [raider, raid] of this.raids) {
      if (--raid.ticks <= 0 || !raider.isAlive) this.raids.delete(raider);
    }

    this._counted = this.villagers.length;
    if (kingdom.get('population') !== this._counted) kingdom.set('population', this._counted);
    this.spirits?.tick();
    this.solitude?.tick();
  }

  // Out of a job
  vacate(ent) { this._leavePost(ent); }

  // No longer one of us, though alive and well
  dismiss(ent) {
    this._leavePost(ent);
    this.villagers = this.villagers.filter(e => e !== ent);
    if (this.selected === ent) this.select(null);
  }

  notify(text) {
    this.notices.push({ text, id: ++this._noticeId });
    if (this.notices.length > MAX_NOTICES) this.notices.shift();
  }

  // Save up news that comes in a rush, and tell it all at once when it lets up.
  // `tell` turns the list of items into one notice.
  tally(key, item, tell) {
    const t = this.tallies.get(key) ?? { items: [], age: 0 };
    t.items.push(item);
    t.tell  = tell;
    t.quiet = TALLY.QUIET;
    this.tallies.set(key, t);
  }

  // ------------------------------------------------------------------ private

  _workplaces(jobName) {
    return this.buildings.filter(b => b.type === this.jobs[jobName]?.workplace && b.isSound);
  }

  // Can this one take that slot? Hovels want one man, one woman, and spare beds.
  _admits(building, slot, ent) {
    if (building.workers[slot]) return false;
    if (ent && this.conscience?.justice.isRivalAt(ent, building)) return false;
    if (!building.family) {
      const { only } = Object.values(this.jobs).find(j => j.craft && j.workplace === building.type) ?? {};
      return !only || !ent?.skin?.names || ent.skin.names === only;
    }
    if (this.villagers.length + this._expected(building) >= this.beds) return false;
    return !ent?.skin?.names || building.family.couple[slot] === ent.skin.names;
  }

  // Children already on the way at other hovels
  _expected(building) {
    return this.buildings.filter(b => b !== building && b.family && b.workers.some(Boolean)).length;
  }

  _threatNear(x, row) {
    const reach = FAMILY.THREAT * rowScale(row);
    return this.scene.layers[row].entities.find(e => e.isAlive && !e.isBetweenRows && Math.abs(e.x - x) < reach
      && e.e_type === 'Entity' && !this.villagers[0]?.isAlly(e));
  }

  // Is a couple inside, hoping for some peace?
  _isBusy(building) {
    return !!building?.family && building.isSound && building.workers.every(w => w?.indoors === building);
  }

  // Now and then a child picks the worst moment to come home
  _sendCaller(building) {
    const { door, layerIndex } = building;
    const distance = e => Math.abs(door.x - e.x) + Math.abs(layerIndex - e.layerIndex) * LAYERS.ROW_REACH;
    const [child] = this.villagers
      .filter(e => e.isChild && e.isAlive && !e.indoors && !e.booted && !e.visiting && !e.scared && !(e.panic > 0) && !e.carrying)
      .sort((a, b) => distance(a) - distance(b));
    if (!child) return;
    child.visiting = building;
    child.lookAgain();
  }

  // A child has walked in on a couple, and goes straight out again. Returns false if
  // it may stay: nobody is thrown out to a monster with nowhere else to hide.
  _walkIn(child, building) {
    const { walkIn } = building.family ?? {};
    if (!walkIn || !this._isBusy(building)) return false;
    if (child.scared && !this.buildings.some(b => b !== building && b.houses && b.isSound && !this._isBusy(b))) return false;
    this._shout(building, walkIn);
    this.notify(`${child.name} has walked in on ${building.workers.map(w => w.name).join(' and ')}.`);
    this._throwOut(child, building);
    return true;
  }

  // Whoever is at this building and would mind a child in it: the king in his tower,
  // or someone whose work is there. Null if nobody is about.
  _ownerOf(building) {
    if (!building?.shoos || !building.isSound) return null;
    if (this.seat?.building === building) return this.seat.isAlive ? this.seat : null;
    return this.villagers.find(e => e.isAlive && !e.indoors && !e.sentence && e.layerIndex === building.layerIndex
      && (e.post?.building === building || this.jobs[e.job]?.needs === building.type)
      && e.x < building.x + building.drawnWidth && e.x + e.drawnWidth > building.x) ?? null;
  }

  // Would a child get a rise out of someone here?
  _canPester(building) {
    return this._isBusy(building) || !!this._ownerOf(building);
  }

  // A child with nothing to do goes looking for someone to annoy, in daylight
  _growBored(child) {
    const { mischief } = this.cfg.childhood;
    if (!mischief || child.focus || child.carrying || child.indoors || child.booted || child.visiting || child.scared || child.panic > 0) return;
    child.bored ??= this._patience(mischief);
    if (--child.bored > 0 || this.fire?.isNight) return;
    child.bored = this._patience(mischief);
    const open  = this.buildings.filter(b => this._ownerOf(b));
    child.visiting = open[Math.floor(Math.random() * open.length)] ?? null;
  }

  _patience({ every: [min, max] }) {
    return (min + Math.random() * (max - min)) * DAY_TICKS;
  }

  // A child has got in where it has no business. The owner downs tools to say so.
  _pester(child, building) {
    const { mischief } = this.cfg.childhood;
    const owner = this._ownerOf(building);
    if (!owner) { child.visiting = null; return; }   // they left just as the child got there
    if (owner === this.seat) {
      this.notify(building.shoos[Math.floor(Math.random() * building.shoos.length)]);
      this.feel('fury', 240);
    } else {
      this._shout(building, { words: building.shoos, ticks: mischief.ticks });
      owner.cross = mischief.cross;
    }
    this._throwOut(child, building);
  }

  _shout(building, { words, ticks }) {
    building.outcry = { words: words[Math.floor(Math.random() * words.length)], ticks, left: ticks };
  }

  _throwOut(child, building) {
    const far = BOOT.FAR * rowScale(child.layerIndex) * 2;
    const dir = child.x < far ? 1 : child.x > SCREEN.WIDTH - far ? -1 : Math.random() < 0.5 ? -1 : 1;
    child.visiting = null;
    child.shooed   = building;
    child.booted   = { ticks: 0, dir };
  }

  // One tick of flying out of the door, heels over head. It does no harm.
  _fly(child) {
    const { booted } = child;
    const done = ++booted.ticks / BOOT.TICKS;
    child.x   += booted.dir * BOOT.FAR * rowScale(child.layerIndex) / BOOT.TICKS;
    child.loft = BOOT.HIGH * 4 * done * (1 - done);
    child.tilt = booted.dir * 360 * done;
    if (done >= 1) this._land(child);
  }

  _land(child) {
    child.direction = child.booted.dir > 0 ? DIRECTIONS.WEST : DIRECTIONS.EAST;
    child.booted    = null;
    child.loft      = 0;
    child.tilt      = 0;
    child.lookAgain();
  }

  // A couple arrives together, settles in undisturbed, and comes out with a child
  _keepHouse(building) {
    const { family, workers, door } = building;
    const together = building.isSound && workers.every(Boolean);
    if (!together || !workers[0].indoors) {
      for (const w of workers) if (w) w.indoors = null;
      building.settled = 0;
      if (together && workers.every(w => this._clock - w.atDoor <= 1)) {
        for (const w of workers) {
          this.hide(w, door);
          w.abed = false;
        }
      }
      return;
    }
    const threat = this._threatNear(door.x, building.layerIndex);
    if (threat) {
      if (building.settled > 0) this.notify(`${workers[0].name} and ${workers[1].name} are disturbed by a ${this._kindOf(threat.s_type)} at the door.`);
      building.settled = 0;
      return;
    }
    building.settled++;
    if (family.walkIn && building.settled === Math.round(family.ticks * family.walkIn.after) && Math.random() < family.walkIn.chance) this._sendCaller(building);
    if (building.settled < family.ticks || this.scene.kingdom.get('food') < family.food) return;
    this.scene.kingdom.delta('food', -family.food);
    const parents = [...workers];
    for (const parent of parents) this._leavePost(parent);
    this._birth(building, parents);
  }

  _birth(building, parents) {
    const child = this.scene.spawnAt(this.cfg.villagerType, building.layerIndex, building.door.x);
    if (!child) return;
    child.poxy = false;
    child.age  = 0;
    child.parents = parents;
    this._growUp(child);
    this._welcome(child, name => `${name} is born to ${parents[0].name} and ${parents[1].name}!`);
    this.feel('gloat');
    this.scene.sky?.react('laugh', { ticks: 260, weight: 3, x: child.x });
    this.scene.kingdom.delta('morale', this.cfg.childhood.morale ?? 0);
  }

  _growUp(child) {
    child.mature(child.age / this.cfg.childhood.ticks, this.cfg.villagerDef, this.cfg.childhood);
  }

  // Grow a little, and keep out of harm's way while small
  _raise(child) {
    child.age++;
    if (child.booted) this._fly(child);
    // Not worth it once they have gone, or with a monster about
    if (child.visiting && (!this._canPester(child.visiting) || this._threatNear(child.x, child.layerIndex))) child.visiting = null;
    this._growBored(child);
    if (child.age % 60 === 0 || child.age >= this.cfg.childhood.ticks) this._growUp(child);
    if (!child.isChild) {
      child.scared   = 0;
      child.indoors  = null;
      child.visiting = null;
      if (child.booted) this._land(child);
      this.notify(`${child.name} has come of age.`);
      this.conscience?.justice.comeOfAge(child);
      return;
    }
    const small = child.maturity < 0.5;
    const rows  = child.indoors ? [0] : [0, -1, 1];
    if (small && rows.some(d => this.scene.layers[child.layerIndex + d] && this._threatNear(child.x, child.layerIndex + d))) {
      if (!child.scared) child.lookAgain();
      child.scared   = FAMILY.SCARED;
      child.visiting = null;
    } else if (child.scared > 0) child.scared--;
    if (!child.scared) child.indoors = null;
  }

  _plotOf(ent) {
    return ent.post?.building.plots[ent.post.slot] ?? null;
  }

  _taskTicks(ent) {
    const plot = this._plotOf(ent);
    if (!plot) return this.jobs[ent.job].workTicks;
    const { crop } = ent.post.building;
    return plot.growth === null ? crop.sowTicks : crop.reapTicks;
  }

  _isDreaded(raider) {
    return raider.QP.some(tag => this.cfg.dread?.includes(tag));
  }

  // First bite of a raid, or blow at the tower: raise the alarm, and put heart into
  // the field's farmers
  _alarm(building, raider) {
    const fresh = !this.raids.has(raider);
    this.raids.set(raider, { building, ticks: RAID.ALARM });
    if (!fresh) return;
    const kind = this._kindOf(raider.s_type);
    const deed = building.crop ? `eating the ${building.crop.label}` : 'attacking my tower';
    this.notify(`${/^[aeiou]/.test(kind) ? 'An' : 'A'} ${kind} is ${deed}!`);
    if (this._isDreaded(raider)) return;
    for (const farmer of building.workers) {
      if (!farmer || farmer.currentHP <= farmer.maxHP / 2) continue;
      farmer.soothe(RAID.ALARM);
      farmer.lookAgain();
    }
  }

  _leavePost(ent) {
    if (ent.post) ent.post.building.workers[ent.post.slot] = null;
    ent.post     = null;
    if (ent.isAlive) ent.uniform = null;   // the dead are buried in what they wore
    ent.job      = null;
    ent.indoors  = null;
    ent.workDone = 0;
    ent.cross    = 0;
    ent.served   = 0;      // whatever they knew of the old job is lost
  }

  _welcome(ent, news = name => `${name} has joined the village.`) {
    ent.name = this._names[ent.skin?.names ?? 'any']?.pop() ?? `Stranger ${this.villagers.length + 1}`;
    this.villagers.push(ent);
    this.ale?.arrive(ent);
    this.conscience?.arrive(ent);
    if (this._founded) this.notify(news(ent.name));
  }

  // Founders start around the village; later settlers walk in from the edge
  _settle(count) {
    for (let i = 0; i < count; i++) {
      const row = LAYERS.COUNT - 1 - (i % 3);
      const x   = this._founded
        ? (Math.random() < 0.5 ? 2 : SCREEN.WIDTH - 40)
        : 250 + Math.random() * 700;
      const ent = this.scene.spawnAt(this.cfg.villagerType, row, x);
      if (ent) this._welcome(ent);
    }
  }

  // Practice makes perfect, up to a limit. Nobody learns in the stocks, or in love.
  _train(ent) {
    const { ticks, damage, mishap, vault } = this.jobs[ent.job].training;
    if (ent.served >= ticks || ent.sentence || ent.idol) return;
    ent.served++;
    if (damage) {
      const { damage: green = 1 } = this.scene.registry.get('config').entityDefs[ent.calling ?? ent.s_type];
      ent.damage = green + (damage - green) * this.skillOf(ent);
    }
    if (mishap !== undefined) {
      const { mishap: green = 0 } = this.scene.registry.get('config').entityDefs[ent.calling ?? ent.s_type];
      ent.mishap = green + (mishap - green) * this.skillOf(ent);
    }
    if (vault !== undefined) {
      const { vault: green = 0 } = this.scene.registry.get('config').entityDefs[ent.calling ?? ent.s_type];
      ent.vaultChance = green + (vault - green) * this.skillOf(ent);
    }
    if (ent.served === ticks) this.notify(`${ent.name} is a ${this.rankOf(ent)} ${this.jobs[ent.job].label.toLowerCase()} now.`);
  }

  // Put some of the founders to work
  _appoint(founders) {
    for (const [job, count] of Object.entries(founders)) {
      this.villagers.filter(e => !e.job && this.freeSlots(job, e)).slice(0, count).forEach(e => this.assign(e, job));
    }
  }

  // Lives lost to an event or hunger, not to anything on screen
  _sicken(count) {
    for (let i = 0; i < count && this.villagers.length; i++) {
      const [ent] = this.villagers.splice(Math.floor(Math.random() * this.villagers.length), 1);
      ent.memory = {};
      ent.die();
      this._bury(ent);
    }
  }

  // What people call a type of creature in the news
  _kindOf(type) {
    return this.scene.registry.get('config').entityDefs[type]?.called ?? type.toLowerCase().replaceAll('_', ' ');
  }

  _bury(ent) {
    const killer = ent.memory.src && this._kindOf(ent.memory.src.replace(/_\d+$/, ''));
    const title  = ent.job ? `${ent.name} the ${this.jobs[ent.job].label.toLowerCase()}` : ent.name;
    this.notify(ent.isChild ? `Little ${ent.name} is gone.`
      : ent.causeOfDeath ? `${title} has died of ${ent.causeOfDeath}.`
      : killer ? `${title} was slain by ${/^[aeiou]/.test(killer) ? 'an' : 'a'} ${killer}.`
      : `${title} has died.`);
    this._leavePost(ent);
    this.feel('grief');
    this.scene.sky?.react('weep', { ticks: 260, weight: 3, x: ent.x });
    if (this.selected === ent) this.select(null);
    this.scene.kingdom.delta('morale', -(this.cfg.deathMorale ?? 0));
  }
}
