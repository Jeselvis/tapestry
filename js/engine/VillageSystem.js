import { ENTITY_STATES, LAYERS, PRIORITIES, FAMILY, QP, RAID, SCREEN, rowScale } from './constants.js';

const SPOT_WIDTH = 10;
const MAX_NOTICES = 20;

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

// A fixed place on a row. Not part of a row's entities, so creatures and
// projectiles ignore it.
export class Building {
  constructor(type, def, layerIndex, x) {
    this.type       = type;
    this.label      = def.label ?? type;
    this.stores     = def.stores ?? false;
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
    this.houses     = def.houses ?? 0;
    this.bustle     = 0;      // 1 just after a delivery, fading to 0
    // A crop gives each worker a plot
    this.crop       = def.crop ?? null;
    this.plots      = this.crop ? this.workers.map((_, i) => new Plot(this, i)) : [];
  }

  get drawnWidth() { return this.width * rowScale(this.layerIndex); }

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
    this.raids     = new Map();   // raider -> { building, ticks }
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
    return building;
  }

  // Select a villager, remembering where on screen they were picked. Null clears.
  select(ent, x = ent?.x, y = ent?.sprite?.y) {
    this.selected  = ent;
    this.selection = ent ? { x, y } : null;
  }

  // ------------------------------------------------------------------ orders

  // Pass a villager to count only the places open to them
  freeSlots(jobName, ent = null) {
    if (ent?.isChild) return 0;
    return this._workplaces(jobName).reduce((n, b) => n + b.workers.filter((_, i) => this._admits(b, i, ent)).length, 0);
  }

  // Villagers the hovels have beds for
  get beds() { return this.buildings.reduce((n, b) => n + b.houses, 0); }

  // Give a villager a job, or none (null). Returns false if there is no room.
  assign(ent, jobName) {
    if (!ent.isAlive) return false;
    if (jobName === ent.job) return true;
    if (jobName && !this.freeSlots(jobName, ent)) return false;
    this._leavePost(ent);
    if (jobName) {
      const distance = b => Math.abs(b.x - ent.x) + Math.abs(b.layerIndex - ent.layerIndex) * LAYERS.ROW_HEIGHT;
      const building = this._workplaces(jobName)
        .filter(b => b.workers.some((_, i) => this._admits(b, i, ent)))
        // A hovel where someone is already waiting comes first
        .sort((a, b) => (b.family ? b.workers.filter(Boolean).length - a.workers.filter(Boolean).length : 0)
          || distance(a) - distance(b))[0];
      const slot = building.workers.findIndex((_, i) => this._admits(building, i, ent));
      building.workers[slot] = ent;
      ent.job  = jobName;
      ent.post = { building, slot };
    }
    ent.lookAgain();
    return true;
  }

  // What the villager is doing, in words
  describe(ent) {
    if (ent.indoors)                               return ent.isChild ? 'Hiding in the hovel' : 'Behind closed doors';
    if (ent.scared > 0 || ent.panic > 0)           return 'Fleeing!';
    if (ent.focus?.name === PRIORITIES.DEFEND)     return `Defending the ${ent.post?.building.crop?.label ?? 'field'}!`;
    if (ent.entState === ENTITY_STATES.ATTACK)     return 'Fighting';
    if (ent.entState === ENTITY_STATES.EAT)        return 'Eating';
    if (ent.entState === ENTITY_STATES.WORK && this._plotOf(ent)) {
      const { crop } = ent.post.building;
      const { growth } = this._plotOf(ent);
      return growth === null ? `Sowing ${crop.label}` : growth < 1 ? `Tending the ${crop.label}` : `Harvesting ${crop.label}`;
    }
    if (ent.entState === ENTITY_STATES.WORK)       return `Working at the ${ent.post?.building.label.toLowerCase()}`;
    if (ent.carrying) {
      const store = this.storeFor(ent.carrying);
      return `Carrying ${ent.carrying.s_type.toLowerCase()}${store ? ` to the ${store.label.toLowerCase()}` : ''}`;
    }
    if (ent.isChild)                               return 'A child, too young for work';
    if (ent.focus?.name === 'WORK')                return ent.post?.building.family ? 'At the hovel, waiting' : 'Walking to work';
    return ent.job ? 'Distracted' : 'Idle, gathering what they find';
  }

  // ------------------------------------------------------------------ work

  // Where WORK sends a villager now: goods go to the nearest store, otherwise to
  // their post. Null if there is nothing to do.
  goalFor(ent) {
    if (!ent.villager) return null;
    if (ent.carrying) {
      return this.storeFor(ent.carrying, ent.x)?.door ?? null;
    }
    return ent.post ? ent.post.building.spots[ent.post.slot] : null;
  }

  // Where goods belong: the nearest building that asks for them by name, or
  // failing that the nearest one that takes anything
  storeFor(obj, x = obj.x) {
    const stores = this.buildings.filter(b => b.stores);
    const asking = stores.filter(b => b.accepts?.includes(obj.s_type));
    const usable = asking.length ? asking : stores.filter(b => !b.accepts);
    return usable.sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0] ?? null;
  }

  // Guards and the like leave harvested goods for villagers to bring in
  leavesToHaulers(ent, obj) {
    return !ent.villager
      && this.buildings.some(b => b.accepts?.includes(obj.s_type))
      && this.villagers.some(v => v.isAlly(ent));
  }

  // One tick of labour at the villager's post. On a plot: sow bare soil, tend the
  // crop until it is ripe, then reap it.
  work(ent) {
    const job  = this.jobs[ent.job];
    const plot = this._plotOf(ent);
    if (ent.post.building.family) {
      // Wait on the doorstep for the other half
      ent.entState = ENTITY_STATES.IDLE;
      ent.holdX    = true;
      ent.atDoor   = this._clock;
      return;
    }
    ent.entState = ENTITY_STATES.WORK;
    if (plot?.isGrowing) {
      const { crop } = ent.post.building;
      plot.grow((1 - crop.untended) / crop.growTicks);
      return;
    }
    if (++ent.workDone < this._taskTicks(ent)) return;
    ent.workDone = 0;
    if (plot) {
      const sowing = plot.growth === null;
      plot.growth  = sowing ? 0 : null;
      if (sowing) return;
    }
    const goods = this.scene.spawnAt(job.makes, ent.layerIndex, ent.x);
    if (goods) ent.pickUp(goods);
  }

  // How far along the current task is, 0 to 1
  progress(ent) {
    const plot = this._plotOf(ent);
    return plot?.isGrowing ? plot.growth : ent.workDone / this._taskTicks(ent);
  }

  // ------------------------------------------------------------------ families

  // The door a frightened child runs to
  shelterFor(ent) {
    if (!ent.scared || !ent.isChild) return null;
    const distance = b => Math.abs(b.door.x - ent.x) + Math.abs(b.layerIndex - ent.layerIndex) * LAYERS.ROW_HEIGHT;
    return this.buildings.filter(b => b.houses).sort((a, b) => distance(a) - distance(b))[0]?.door ?? null;
  }

  hide(ent, door) {
    ent.indoors = door.building;
    ent.focus   = null;
  }

  // ------------------------------------------------------------------ raids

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
    if (ent.villager && ent.currentHP <= ent.maxHP / 2) return null;
    let best = null;
    let near = Infinity;
    for (const [raider, { building }] of this.raids) {
      if (!raider.isAlive || this._isDreaded(raider) || ent.isAlly(raider)) continue;
      if (ent.villager && ent.post?.building !== building) continue;
      const distance = Math.abs(raider.x - ent.x) + Math.abs(raider.layerIndex - ent.layerIndex) * LAYERS.ROW_HEIGHT;
      if (distance < near) [best, near] = [raider, distance];
    }
    return best;
  }

  // ------------------------------------------------------------------ people

  tick() {
    const { kingdom, layers } = this.scene;
    this._clock++;
    const ordered = Math.round(kingdom.get('population')) - this._counted;

    for (const ent of this.villagers) if (!ent.isAlive) this._bury(ent);
    this.villagers = this.villagers.filter(e => e.isAlive);

    for (const layer of layers) {
      for (const ent of layer.entities) {
        if (ent.villager && ent.isAlive && !ent.name) this._welcome(ent);
      }
    }

    if (ordered > 0) this._settle(ordered);
    if (ordered < 0) this._sicken(-ordered);
    this._founded = true;

    for (const building of this.buildings) if (building.family) this._keepHouse(building);
    for (const ent of this.villagers) if (ent.isChild) this._raise(ent);

    // Crops creep up on their own; tending them is much faster
    for (const { crop, plots } of this.buildings) {
      for (const plot of plots) if (plot.isGrowing) plot.grow(crop.untended / crop.growTicks);
    }
    for (const [raider, raid] of this.raids) {
      if (--raid.ticks <= 0 || !raider.isAlive) this.raids.delete(raider);
    }

    this._counted = this.villagers.length;
    if (kingdom.get('population') !== this._counted) kingdom.set('population', this._counted);
  }

  notify(text) {
    this.notices.push({ text, id: ++this._noticeId });
    if (this.notices.length > MAX_NOTICES) this.notices.shift();
  }

  // ------------------------------------------------------------------ private

  _workplaces(jobName) {
    return this.buildings.filter(b => b.type === this.jobs[jobName]?.workplace);
  }

  // Can this one take that slot? Hovels want one man, one woman, and spare beds.
  _admits(building, slot, ent) {
    if (building.workers[slot]) return false;
    if (!building.family) return true;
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

  // A couple arrives together, settles in undisturbed, and comes out with a child
  _keepHouse(building) {
    const { family, workers, door } = building;
    const together = workers.every(Boolean);
    if (!together || !workers[0].indoors) {
      for (const w of workers) if (w) w.indoors = null;
      building.settled = 0;
      if (together && workers.every(w => this._clock - w.atDoor <= 1)) {
        for (const w of workers) this.hide(w, door);
      }
      return;
    }
    const threat = this._threatNear(door.x, building.layerIndex);
    if (threat) {
      if (building.settled > 0) this.notify(`${workers[0].name} and ${workers[1].name} are disturbed by a ${threat.s_type.toLowerCase()} at the door.`);
      building.settled = 0;
      return;
    }
    if (++building.settled < family.ticks || this.scene.kingdom.get('food') < family.food) return;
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
    this._growUp(child);
    this._welcome(child, name => `${name} is born to ${parents[0].name} and ${parents[1].name}!`);
    this.scene.kingdom.delta('morale', this.cfg.childhood.morale ?? 0);
  }

  _growUp(child) {
    child.mature(child.age / this.cfg.childhood.ticks, this.cfg.villagerDef, this.cfg.childhood);
  }

  // Grow a little, and keep out of harm's way while small
  _raise(child) {
    child.age++;
    if (child.age % 60 === 0 || child.age >= this.cfg.childhood.ticks) this._growUp(child);
    if (!child.isChild) {
      child.scared  = 0;
      child.indoors = null;
      this.notify(`${child.name} has come of age.`);
      return;
    }
    const small = child.maturity < 0.5;
    const rows  = child.indoors ? [0] : [0, -1, 1];
    if (small && rows.some(d => this.scene.layers[child.layerIndex + d] && this._threatNear(child.x, child.layerIndex + d))) {
      if (!child.scared) child.lookAgain();
      child.scared = FAMILY.SCARED;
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

  // First bite of a raid: tell the king, and put heart into the field's farmers
  _alarm(building, raider) {
    const fresh = !this.raids.has(raider);
    this.raids.set(raider, { building, ticks: RAID.ALARM });
    if (!fresh) return;
    const kind = raider.s_type.toLowerCase();
    this.notify(`${/^[aeiou]/.test(kind) ? 'An' : 'A'} ${kind} is eating the ${building.crop.label}!`);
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
    ent.job      = null;
    ent.indoors  = null;
    ent.workDone = 0;
  }

  _welcome(ent, news = name => `${name} has joined the village.`) {
    ent.name = this._names[ent.skin?.names ?? 'any']?.pop() ?? `Stranger ${this.villagers.length + 1}`;
    this.villagers.push(ent);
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

  // Lives lost to an event or hunger, not to anything on screen
  _sicken(count) {
    for (let i = 0; i < count && this.villagers.length; i++) {
      const [ent] = this.villagers.splice(Math.floor(Math.random() * this.villagers.length), 1);
      ent.memory = {};
      ent.die();
      this._bury(ent);
    }
  }

  _bury(ent) {
    const killer = ent.memory.src?.replace(/_\d+$/, '').toLowerCase();
    const title  = ent.job ? `${ent.name} the ${this.jobs[ent.job].label.toLowerCase()}` : ent.name;
    this.notify(ent.isChild ? `Little ${ent.name} is gone.`
      : ent.causeOfDeath ? `${title} has died of ${ent.causeOfDeath}.`
      : killer ? `${title} was slain by ${/^[aeiou]/.test(killer) ? 'an' : 'a'} ${killer}.`
      : `${title} has died.`);
    this._leavePost(ent);
    if (this.selected === ent) this.select(null);
    this.scene.kingdom.delta('morale', -(this.cfg.deathMorale ?? 0));
  }
}
