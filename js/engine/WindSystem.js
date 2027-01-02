import { FIRE, SCREEN, rowScale } from './constants.js';
import { AISystem } from './AISystem.js';

const DAY_TICKS = 5400;
const RISE      = 1 / 1200;   // change in strength per tick, as it gets up or dies down
const GRAVITY   = 0.16;
const WALL      = 40;         // px tall: anything lower does not stop what is flying
const ROCK      = 24;         // px tall: what no wind can shift is a wall too, if it is this big
const NOOK      = 30;         // px: this close to a wall or behind a rock, things lie still
const MAX_HATS  = 4;          // lost in one blow

const rand = (min, max) => min + Math.random() * (max - min);

// Wind, from a breeze to a gale. It blows one way along the rows, in gusts. Loose things
// have a `weight`, from 0 to 1: the strength of wind it takes to shift them. They tumble
// along their row into whoever is in the way, pile up against walls and rocks and lie still, or leave the cloth
// for good. What is carried is safe. Rules only: WindFigure draws it.
export class WindSystem {
  constructor(scene, cfg) {
    this.scene    = scene;
    this.cfg      = cfg;
    this.dir      = 1;        // 1 blows to the right, so it comes from the left
    this.strength = 0;
    this.peak     = 0;
    this.left     = 0;        // ticks until it starts to drop
    this.puff     = { age: 0, ticks: 1, wait: 60 };
    this.next     = cfg.first * DAY_TICKS;
    this.told     = 0;
    this.hats     = 0;
  }

  get isBlowing() { return this.strength > 0 || this.left > 0; }

  // 0 in a lull, 1 at the height of a gust
  get gust() {
    const { age, ticks, wait } = this.puff;
    return wait > 0 ? 0 : Math.sin(Math.PI * age / ticks);
  }

  // What is pushing right now. It reaches full strength only in a gust.
  get force() { return this.strength * (0.45 + 0.55 * this.gust); }

  // How far up the scale it has got: 0 breeze, 1 wind, 2 strong, 3 gale
  get stage() {
    return this.cfg.stages.filter(s => this.strength >= s.from).length - 1;
  }

  blow(peak = this._pickPeak(), dir = Math.random() < 0.5 ? -1 : 1) {
    this.dir  = dir;
    this.peak = peak;
    this.left = rand(...this.cfg.lasts) * DAY_TICKS;
    this.told = 0;
    this.hats = 0;
  }

  tick() {
    if (!this.isBlowing) {
      if (--this.next <= 0) this.blow();
      else return this._tickLoose(0);   // let the last things come down
    }
    if (this.left > 0) {
      this.left--;
      this.strength = Math.min(this.peak, this.strength + RISE);
    } else {
      this.strength = Math.max(0, this.strength - RISE);
      if (!this.strength) this._drop();
    }
    this._tickPuff();
    this._announce();
    const { force } = this;
    this._tickLoose(force);
    this._tickShots(force);
    this._tickPeople(force);
  }

  // ------------------------------------------------------------------ for others

  // What walking is multiplied by: hard going into the wind, easier with it behind
  drag(ent) {
    const force = Math.max(0, this.force - 0.25);
    if (!force || !ent.velocity) return 1;
    return Math.sign(ent.velocity) === this.dir ? 1 + 0.25 * force : 1 - 0.7 * force;
  }

  // How much likelier fire is to leap from one building to another
  fan(from, to) {
    const way = Math.sign(to.x + to.drawnWidth / 2 - from.x - from.drawnWidth / 2) * this.dir;
    return way > 0 ? 1 + 1.5 * this.strength : way < 0 ? 1 - 0.7 * this.strength : 1;
  }

  // ------------------------------------------------------------------ private

  _pickPeak() {
    const { peaks } = this.cfg;
    let roll = Math.random() * peaks.reduce((sum, p) => sum + p.weight, 0);
    return (peaks.find(p => (roll -= p.weight) < 0) ?? peaks[0]).strength;
  }

  _drop() {
    this.next = rand(...this.cfg.every) * DAY_TICKS;
    if (this.told > 1) this.scene.village?.notify(this.cfg.over);
  }

  _tickPuff() {
    const { puff } = this;
    if (puff.wait > 0) puff.wait--;
    else if (++puff.age >= puff.ticks) {
      this.puff = { age: 0, ticks: rand(100, 190), wait: rand(40, 200) * (1.2 - this.strength) };
    }
  }

  _announce() {
    const { stage } = this;
    if (this.left <= 0 || stage <= this.told) return;
    this.told = stage;
    const { says, mood } = this.cfg.stages[stage];
    if (says) this.scene.village?.notify(says);
    if (mood) this.scene.sky?.react(mood, { ticks: 240, weight: 2 });
  }

  _tickLoose(force) {
    for (const layer of this.scene.layers) {
      for (const obj of layer.entities) {
        if (obj.e_type !== 'SmartObj' || obj.gib || obj.isGone) continue;
        if (obj.carrier) this._settle(obj);
        else if (obj.blown) this._fly(obj, force);
        else if (this._lifts(obj.weight, force) && !this._sheltered(obj.layerIndex, obj.x, obj.drawnWidth)) obj.blown = this._launch(obj.weight);
      }
    }
    for (const b of this.scene.gore.gibs.bodies) {
      if (b.owner || b.fading || b.eaten) continue;
      if (b.mode !== 'tumble') b.blown = null;
      if (b.blown) this._flyGib(b, force);
      else if (b.mode === 'rest' && this._lifts(this._weigh(b), force)
        && !this._sheltered(b.row, b.x - b.w * rowScale(b.row) / 2, b.w * rowScale(b.row))) {
        b.blown = this._launch(this._weigh(b));
        b.mode  = 'tumble';
        b.vx    = b.blown.vx;
        b.vh    = b.blown.vh;
        b.spin  = b.vx * 5;
      }
    }
  }

  // Limbs are lighter than they look
  _weigh(b) { return Math.min(0.85, 0.35 + Math.sqrt(b.w * b.tall) / 110); }

  _lifts(weight, force) { return force > weight && Math.random() < 0.015; }

  _launch(weight) {
    return { weight, vx: this.dir * rand(0.8, 2), vh: rand(1.2, 2.8), struck: new Set() };
  }

  // Lighter things pick up more speed
  _push(vx, weight, force) {
    return force > weight * 0.7 ? vx + (this.dir * force * 5 * (1.25 - weight) - vx) * 0.03 : vx;
  }

  _fly(obj, force) {
    const b = obj.blown;
    if (!b.pinned) b.vx = this._push(b.vx, b.weight, force);
    b.vh -= GRAVITY;
    obj.loft = (obj.loft ?? 0) + b.vh;
    obj.tilt = (obj.tilt ?? 0) + b.vx * 3;
    const from = obj.x;
    obj.x += b.vx * rowScale(obj.layerIndex);
    if (obj.loft <= 0) {
      obj.loft = 0;
      b.vx *= 0.8;
      b.vh  = force > b.weight && !b.pinned ? rand(0.8, 2.6) : b.vh < -1 ? -b.vh * 0.35 : 0;
    }
    if (obj.x + obj.drawnWidth < 0 || obj.x > SCREEN.WIDTH) {
      obj.hp = 0;
      return this._lost(obj);
    }
    const stopped = this._meet(obj.layerIndex, from, obj.x, obj.drawnWidth, obj.loft, b, this._nameOf(obj), obj);
    if (stopped !== null) obj.x = stopped;
    if (!obj.loft && !b.vh && Math.abs(b.vx) < 0.25) this._settle(obj);
  }

  _flyGib(b, force) {
    if (!b.blown.pinned) b.vx = this._push(b.vx, b.blown.weight, force);
    const width = b.w * rowScale(b.row);
    if (b.x <= 0 || b.x >= SCREEN.WIDTH) {
      b.eaten = true;
      if (b.morsel) b.morsel.hp = 0;
      return;
    }
    b.blown.vx = b.vx;
    const from = b.x - width / 2;
    const stopped = this._meet(b.row, b.blown.from ?? from, from, width, b.h, b.blown, 'limb', b);
    b.blown.from = from;
    if (stopped === null) return;
    b.x  = stopped + width / 2;
    b.vx = b.blown.vx;
    b.blown.from = stopped;
  }

  _settle(obj) {
    obj.blown = null;
    obj.loft  = 0;
    obj.tilt  = 0;
  }

  // What stops loose things on a row: buildings, and rocks too heavy for any wind
  _walls(row) {
    const buildings = (this.scene.village?.buildings ?? []).filter(b => b.layerIndex === row && b.height > WALL && !b.plots.length && !b.pen);
    const rocks     = this.scene.layers[row].entities.filter(o => o.e_type === 'SmartObj' && o.weight === Infinity
      && o.height >= ROCK && !o.gib && !o.carrier && !o.isGone);
    return { buildings, rocks };
  }

  // Blown up against something already, or lying behind a rock
  _sheltered(row, x, width) {
    const nook  = NOOK * rowScale(row);
    const ahead = w => (this.dir > 0 ? w.x - x - width : x - w.x - w.drawnWidth);
    const { buildings, rocks } = this._walls(row);
    const near  = gap => gap > -width && gap < nook;
    return [...buildings, ...rocks].some(w => near(ahead(w)))
      || rocks.some(w => near(this.dir > 0 ? x - w.x - w.drawnWidth : w.x - x - width));
  }

  // Walls stop it, and people feel it. Returns where it was stopped, or null.
  _meet(row, from, to, width, loft, blown, name, thing) {
    const right = blown.vx > 0;
    const { buildings, rocks } = this._walls(row);
    const wall  = [...buildings, ...rocks.filter(o => loft < o.height)].find(b => (right ? from + width <= b.x && to + width > b.x : from >= b.x + b.drawnWidth && to < b.x + b.drawnWidth));
    if (wall) {
      blown.vx *= -rand(0.15, 0.5);          // so that a pile spreads out
      if (right === this.dir > 0) blown.pinned = true;   // the wind holds it there
      return right ? wall.x - width - 1 : wall.x + wall.drawnWidth + 1;   // just clear of it
    }
    for (const ent of this.scene.layers[row].entities) {
      if (ent.e_type === 'SmartObj' || !ent.isAlive || ent.indoors || ent.unseen || ent.isBetweenRows || ent.sacred) continue;
      if (loft > ent.height || to > ent.x + ent.drawnWidth || to + width < ent.x || blown.struck.has(ent)) continue;
      blown.struck.add(ent);
      if (thing.wear && this._puton(ent, thing)) return null;
      if (Math.abs(blown.vx) < 1.5) continue;
      if (thing.poxy) this.scene.pox?.expose(ent);
      if (blown.weight >= this.cfg.hurts && !ent.isChild) this._strike(ent, blown, name);
      blown.vx *= -0.3;
      blown.vh  = 1.5;
      return null;
    }
    return null;
  }

  _strike(ent, blown, name) {
    ent.takeDamage(blown.weight >= 0.8 ? 1 : 0.5);
    if (!ent.isAlive) ent.causeOfDeath = `a flying ${name}`;
    else if (ent.name) this.scene.village?.tally('struck', ent.name, who => `${this._list(who)} ${new Set(who).size > 1 ? 'have' : 'has'} been hit by flying things.`);
  }

  _lost(obj) {
    if (!obj.QP.includes('IS_CARRYABLE') || !obj.prized) return;
    this.scene.village?.tally('blown', this._nameOf(obj), what => `The wind has carried off ${this._count(what)}.`);
  }

  // Arrows and axes are carried along, or held back until they turn round
  _tickShots(force) {
    if (force < 0.2) return;
    for (const proj of this.scene.projectiles) {
      if (!proj.lob && !proj.mark) proj.dx += this.dir * force * 0.035;
    }
  }

  _tickPeople(force) {
    const { hat } = this.cfg;
    for (const ent of this.scene.village?.villagers ?? []) {
      if (ent.indoors || !ent.isAlive) continue;
      if (ent.torch && force > this.cfg.snuffs && Math.random() < 1 / 150) {
        ent.torch     = false;
        ent.torchWait = FIRE.RELIGHT;
      }
      if (!hat || ent.hatless || ent.isChild || ent.calling || force < hat.from || this.hats >= MAX_HATS || Math.random() > 1 / 900) continue;
      const cap = this.scene.spawnAt(hat.type, ent.layerIndex, ent.x);
      if (!cap) continue;
      ent.hatless = true;
      this.hats++;
      cap.wear  = true;
      cap.blown = this._launch(cap.weight);
      cap.blown.struck.add(ent);
      cap.loft  = ent.height * 0.9;
      this.scene.village.tally('hats', ent.name, who => `${this._list(who)} ${new Set(who).size > 1 ? 'have lost their hats' : 'has lost a hat'} to the wind!`);
    }
    // A hat on the ground goes to the first bare head to pass, or to a collector
    for (const layer of this.scene.layers) {
      for (const cap of layer.entities) {
        if (!cap.wear || cap.blown || cap.isGone) continue;
        layer.entities.some(ent => ent.isAlive && !ent.unseen && !ent.isBetweenRows && AISystem.collision(ent, cap) && this._puton(ent, cap));
      }
    }
  }

  _puton(ent, cap) {
    if (ent.trophy) ent.trophies++;
    else if (ent.hatless && !ent.isChild) ent.hatless = false;
    else return false;
    cap.hp = 0;
    return true;
  }

  _nameOf(obj) { return obj.called ?? obj.s_type.toLowerCase(); }

  _list(names) {
    const all = [...new Set(names)];
    if (all.length > 3) return `${all.slice(0, 2).join(', ')} and ${all.length - 2} others`;
    return all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0];
  }

  // "2 loads of wheat and 1 log"
  _count(things) {
    const sums = {};
    for (const t of things) sums[t] = (sums[t] ?? 0) + 1;
    return this._list(Object.entries(sums).map(([t, n]) => `${n} ${n > 1 ? t.replace(/^\w+/, '$&s') : t}`));
  }
}
