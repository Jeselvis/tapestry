import { ENTITY_STATES, LAYERS, SCREEN, rowScale } from './constants.js';

const SPOT_WIDTH = 10;
const MAX_NOTICES = 20;

// A fixed place on a row. Not part of a row's entities, so creatures and
// projectiles ignore it.
export class Building {
  constructor(type, def, layerIndex, x) {
    this.type       = type;
    this.label      = def.label ?? type;
    this.stores     = def.stores ?? false;
    this.layerIndex = layerIndex;
    this.x          = x;
    this.width      = def.width;
    this.height     = def.height;
    this.sprite     = null;
    this.workers    = Array(def.slots ?? 0).fill(null);
    this.spots      = this.workers.map((_, i) => this._spot((i + 0.5) / this.workers.length));
    this.door       = this._spot(0.5);
  }

  get drawnWidth() { return this.width * rowScale(this.layerIndex); }

  // A place to stand, usable as an AI target
  _spot(fraction) {
    return {
      layerIndex:    this.layerIndex,
      x:             this.x + this.drawnWidth * fraction - SPOT_WIDTH / 2,
      drawnWidth:    SPOT_WIDTH,
      isBetweenRows: false,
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
    this.selected  = null;
    this.selection = null;   // { x, y }: a new object for every selection
    this.notices   = [];     // newest last: { text, id }
    this._noticeId = 0;
    this._counted  = 0;      // population as of last tick
    this._founded  = false;
    this._names    = {};
    for (const [group, names] of Object.entries(cfg.names ?? {})) {
      this._names[group] = [...names].sort(() => Math.random() - 0.5);
    }
  }

  addBuilding(type, layerIndex, x) {
    const building = new Building(type, this.cfg.buildings[type], layerIndex, x);
    this.buildings.push(building);
    return building;
  }

  // Select a villager, remembering where on screen they were picked. Null clears.
  select(ent, x = ent?.x, y = ent?.sprite?.y) {
    this.selected  = ent;
    this.selection = ent ? { x, y } : null;
  }

  // ------------------------------------------------------------------ orders

  freeSlots(jobName) {
    return this._workplaces(jobName).reduce((n, b) => n + b.workers.filter(w => !w).length, 0);
  }

  // Give a villager a job, or none (null). Returns false if there is no room.
  assign(ent, jobName) {
    if (!ent.isAlive) return false;
    if (jobName === ent.job) return true;
    if (jobName && !this.freeSlots(jobName)) return false;
    this._leavePost(ent);
    if (jobName) {
      const distance = b => Math.abs(b.x - ent.x) + Math.abs(b.layerIndex - ent.layerIndex) * LAYERS.ROW_HEIGHT;
      const building = this._workplaces(jobName)
        .filter(b => b.workers.includes(null))
        .sort((a, b) => distance(a) - distance(b))[0];
      const slot = building.workers.indexOf(null);
      building.workers[slot] = ent;
      ent.job  = jobName;
      ent.post = { building, slot };
    }
    ent.lookAgain();
    return true;
  }

  // What the villager is doing, in words
  describe(ent) {
    if (ent.panic > 0)                             return 'Fleeing!';
    if (ent.entState === ENTITY_STATES.ATTACK)     return 'Fighting';
    if (ent.entState === ENTITY_STATES.EAT)        return 'Eating';
    if (ent.entState === ENTITY_STATES.WORK)       return `Working at the ${ent.post?.building.label.toLowerCase()}`;
    if (ent.carrying)                              return `Carrying ${ent.carrying.s_type.toLowerCase()}`;
    if (ent.focus?.name === 'WORK')                return 'Walking to work';
    return ent.job ? 'Distracted' : 'Idle, gathering what they find';
  }

  // ------------------------------------------------------------------ work

  // Where WORK sends a villager now: goods go to the nearest store, otherwise to
  // their post. Null if there is nothing to do.
  goalFor(ent) {
    if (!ent.villager) return null;
    if (ent.carrying) {
      const stores = this.buildings.filter(b => b.stores);
      stores.sort((a, b) => Math.abs(a.x - ent.x) - Math.abs(b.x - ent.x));
      return stores[0]?.door ?? null;
    }
    return ent.post ? ent.post.building.spots[ent.post.slot] : null;
  }

  // One tick of labour at the villager's post
  work(ent) {
    const job = this.jobs[ent.job];
    ent.entState = ENTITY_STATES.WORK;
    if (++ent.workDone < job.workTicks) return;
    ent.workDone = 0;
    const goods = this.scene.spawnAt(job.makes, ent.layerIndex, ent.x);
    if (goods) ent.pickUp(goods);
  }

  // ------------------------------------------------------------------ people

  tick() {
    const { kingdom, layers } = this.scene;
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

  _leavePost(ent) {
    if (ent.post) ent.post.building.workers[ent.post.slot] = null;
    ent.post     = null;
    ent.job      = null;
    ent.workDone = 0;
  }

  _welcome(ent) {
    ent.name = this._names[ent.skin?.names ?? 'any']?.pop() ?? `Stranger ${this.villagers.length + 1}`;
    this.villagers.push(ent);
    if (this._founded) this.notify(`${ent.name} has joined the village.`);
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
    this.notify(ent.causeOfDeath ? `${title} has died of ${ent.causeOfDeath}.`
      : killer ? `${title} was slain by ${/^[aeiou]/.test(killer) ? 'an' : 'a'} ${killer}.`
      : `${title} has died.`);
    this._leavePost(ent);
    if (this.selected === ent) this.select(null);
    this.scene.kingdom.delta('morale', -(this.cfg.deathMorale ?? 0));
  }
}
