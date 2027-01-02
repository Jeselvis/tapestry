import { ENTITY_STATES } from './constants.js';

const DAY_TICKS = 5400;
const SWIG      = 120;    // ticks to drink one at the tap
const NURSE     = 600;    // ticks to finish one carried away
const MAX_MUGS  = 6;      // empties lying about before people tidy up after themselves
const DAILY_HABIT = 7;    // drink this much, day after day, and it becomes a need
const LEAN_DAYS   = 2;    // the king starts to worry about food below this many days
const PATIENCE    = 2;    // bad deliveries before he works out who is to blame

// Beer: who makes it, who drinks it, and who drinks too much. Wheat goes wherever
// its carrier decides, so what the village lives on is up to them.
// cfg: { drunkards: share of newcomers, morale: per pint, dry: morale lost per
//        thirsty villager each morning, evening: when they drink, 0 to 1 }
export class AleSystem {
  constructor(village, cfg) {
    this.village = village;
    this.kingdom = village.scene.kingdom;
    this.cfg     = cfg;
    this.last    = 0;     // time of day at the last tick
  }

  get taps() { return this.village.buildings.filter(b => b.tap && b.isSound); }

  // Everyone has a taste for it. Some have more than that.
  arrive(ent) {
    ent.fondness = Math.random();
    ent.drunkard = Math.random() < this.cfg.drunkards;
  }

  tick(timeOfDay) {
    const { villagers } = this.village;
    const passed = moment => this.last < moment && timeOfDay >= moment;
    const open   = this.taps.length > 0;
    if (open && passed(this.cfg.evening)) villagers.forEach(e => this._thirst(e, e.drunkard ? 5 : e.fondness > 0.85 ? 4 : e.fondness > 0.5 ? 2 : 1));
    if (open && passed(this.cfg.evening / 2)) villagers.forEach(e => e.drunkard && this._thirst(e, 2));
    if (timeOfDay < this.last) this._morning(open);
    this.last = timeOfDay;

    for (const ent of villagers) {
      if (ent.millOrder > 0) ent.millOrder--;
      if (ent.poisoned && open && !ent.thirst) this._thirst(ent, 1);   // the only cure they know
      if (ent.carrying?.s_type === 'STEIN' && ++ent.swigs >= NURSE) {
        ent.carrying.hp = 0;
        ent.drop();
        this._swallow(ent);
      }
    }
  }

  // ------------------------------------------------------------------ wheat

  // Which of several stores a villager takes their load to. They make up their
  // mind once per load.
  choose(ent, stores) {
    const load = ent.carrying;
    if (ent.errand?.load !== load || !stores.includes(ent.errand.store)) {
      ent.errand = { load, store: this._pick(ent, stores, load) };
    }
    return ent.errand.store;
  }

  // The king insists on the mill, or stops insisting. A drunkard listens for a day.
  toggleOrder(ent) {
    ent.millOrder = ent.millOrder > 0 ? 0 : ent.drunkard ? DAY_TICKS : Infinity;
    ent.errand    = null;
    ent.lookAgain();
  }

  // A load of wheat has arrived somewhere
  delivered(ent, store) {
    ent.errand = null;
    if (!store.tap) return;
    if (ent.drunkard) this._thirst(ent, 1);   // one for the trouble
    const { villagers } = this.village;
    if (this.kingdom.get('food') >= villagers.length * LEAN_DAYS) return;
    ent.badBrews++;
    if (!ent.drunkard || ent.knownDrunk || ent.badBrews < PATIENCE) return;
    ent.knownDrunk = true;
    this.village.notify(`Why is ${ent.name} brewing when we have NO BREAD?!`);
    this.village.feel('fury', 240);
    this.village.scene.sky?.react('laugh', { ticks: 240, weight: 2, x: ent.x });
  }

  // ------------------------------------------------------------------ drinking

  // A fresh batch: the drunkards have heard
  fetch() {
    for (const ent of this.village.villagers) if (ent.drunkard && !ent.thirst) this._thirst(ent, 1);
  }

  offer(ent, pints) {
    this._thirst(ent, pints);
  }

  // The door of the nearest brewhouse, for the thirsty, while the beer lasts
  tapFor(ent) {
    if (!ent.villager || !(ent.thirst > 0) || ent.carrying || this.kingdom.get('beer') < 1) return null;
    return this.taps.sort((a, b) => Math.abs(a.x - ent.x) - Math.abs(b.x - ent.x))[0]?.door ?? null;
  }

  // One tick at the tap
  drink(ent) {
    ent.entState = ENTITY_STATES.DRINK;
    if (++ent.swigs < SWIG) return;
    this.kingdom.delta('beer', -1);
    ent.thirst--;
    this._swallow(ent);
    // One for the road
    if (ent.thirst > 0 || this.kingdom.get('beer') < 1 || !(ent.drunkard || Math.random() < 0.3)) return;
    const stein = this.village.scene.spawnAt('STEIN', ent.layerIndex, ent.x);
    if (stein && ent.pickUp(stein)) this.kingdom.delta('beer', -1);
    else if (stein) stein.hp = 0;
  }

  // A spell in the stocks sobers anyone up. Says so if there was need.
  reform(ent) {
    const needed = ent.isDrunk || ent.drunkard;
    ent.pints = ent.thirst = ent.habit = ent.badBrews = 0;
    ent.drunkard = ent.knownDrunk = false;
    return needed ? 'sober' : null;
  }

  // ------------------------------------------------------------------ private

  _thirst(ent, pints) {
    if (ent.isChild) return;
    ent.thirst += pints;
    ent.lookAgain();
  }

  _swallow(ent) {
    const { scene } = this.village;
    ent.swigs = 0;
    ent.pints++;
    ent.cureVenom();
    ent.today++;
    this.kingdom.delta('morale', this.cfg.morale);
    if (ent.isDrunk) scene.sky?.react('laugh', { ticks: 140, x: ent.x });
    const mugs = scene.layers.reduce((n, l) => n + l.entities.filter(e => e.s_type === 'MUG').length, 0);
    if (mugs < MAX_MUGS && Math.random() < 0.4) scene.spawnAt('MUG', ent.layerIndex, ent.x);
  }

  _morning(open) {
    const { villagers } = this.village;
    const parched = open ? villagers.filter(e => e.thirst > 0) : [];
    if (parched.length) {
      this.kingdom.delta('morale', -this.cfg.dry * parched.length);
      if (this.kingdom.get('beer') < 1) this.village.notify('The brewhouse has run dry!');
    }
    for (const ent of villagers) {
      ent.habit = ent.habit / 2 + ent.today;
      ent.dryDays = ent.today ? 0 : ent.dryDays + 1;
      ent.today  = 0;
      ent.thirst = 0;
      if (!ent.drunkard && ent.habit >= DAILY_HABIT) ent.drunkard = true;   // nobody tells the king
      if (ent.drunkard && open && ent.dryDays >= 2) {
        ent.drunkard = false;
        if (ent.knownDrunk) this.village.notify(`${ent.name} has sworn off beer.`);
        ent.knownDrunk = false;
        ent.badBrews   = 0;
      }
    }
  }

  // Need, distance and taste. Beer is wanted most by those who like it.
  _pick(ent, stores, load) {
    const taps  = stores.filter(b => b.tap);
    const mills = stores.filter(b => !b.tap);
    if (ent.millOrder > 0 && mills.length) return this._nearest(mills, ent);
    if (ent.drunkard && taps.length)       return this._nearest(taps, ent);
    const folk = Math.max(1, this.village.villagers.length);
    const lack = (resource, days) => Math.max(0, 1 - this.kingdom.get(resource) / (folk * days));
    const appeal = b => (b.tap ? lack('beer', 1.5) * (0.6 + ent.fondness * 0.8) : 0.3 + lack('food', 4) * 2)
      - Math.abs(b.x - ent.x) / 2400 + Math.random() * 0.3;
    return stores.map(b => ({ b, score: appeal(b) })).sort((a, b) => b.score - a.score)[0].b;
  }

  _nearest(buildings, ent) {
    return buildings.sort((a, b) => Math.abs(a.x - ent.x) - Math.abs(b.x - ent.x))[0];
  }
}
