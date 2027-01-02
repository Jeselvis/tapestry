import { ENTITY_STATES, LAYERS, STOCKS, rowScale } from './constants.js';

const REFUSE = ['MUG', 'SKULL'];   // carried things people will part with
const LEAD   = 70;                 // px the guard gets ahead before waiting
const HEEL   = 48;                 // how close the condemned trails
const GIVE_UP = 1800;              // ticks of waiting for a guard before going alone

// The stocks: anyone but a child can be sent there, and passers-by throw turnips at
// them. A building with `holds: { ticks, pelt, most, raise }` is one: how long a sentence
// lasts, morale per hit, the most one prisoner can raise, and whether another goes up
// free when all are taken. A fighter, if one can be spared, walks the condemned there.
export class StocksSystem {
  constructor(village) {
    this.village = village;
  }

  get all()  { return this.village.buildings.filter(b => b.holds && b.isSound); }
  get free() { return this.all.filter(b => !b.prisoner); }

  // The kind of stocks that can be knocked up on the spot, if there is one
  get spare() {
    return Object.keys(this.village.cfg.buildings).find(t => this.village.cfg.buildings[t].holds?.raise) ?? null;
  }

  // The king has given his word, for now
  get forbidden() { return this.village.solitude?.truce > 0; }

  canSentence(ent) {
    return !(this.forbidden && ent.villager) && !ent.sentence && !ent.isChild && !ent.indoors && ent.isAlive && (this.free.length > 0 || !!this.spare);
  }

  // Send someone to the nearest empty stocks. They walk there themselves.
  sentence(ent, ticks = null) {
    if (!this.canSentence(ent)) return false;
    const distance = b => Math.abs(b.x - ent.x) + Math.abs(b.layerIndex - ent.layerIndex) * LAYERS.ROW_REACH;
    const building = this.free.sort((a, b) => distance(a) - distance(b))[0] ?? this._raise(ent);
    if (!building) return false;
    building.prisoner = ent;
    ent.sentence = { building, ticks: ticks ?? building.holds.ticks, raised: 0, pace: ent.rowSpeed };
    ent.rowSpeed = Math.max(ent.rowSpeed, STOCKS.ROW_SPEED);   // even those who keep to their row
    ent.drop();
    this._summon(ent);
    ent.lookAgain();
    return true;
  }

  release(ent) {
    const { sentence } = ent;
    if (!sentence) return;
    sentence.building.prisoner = null;
    ent.rowSpeed = sentence.pace;
    ent.sentence = null;
    ent.locked   = false;
    this._dismiss(sentence);
    ent.lookAgain();
  }

  // Where SERVE sends the condemned: to wait for a guard, if one is coming
  goalFor(ent) {
    return ent.sentence && !ent.locked ? ent.sentence.building.door : null;
  }

  // One tick of going quietly, or not: waiting to be collected, then hauled along
  // behind the guard. False once they are free to walk up and be locked in.
  resist(ent, approach) {
    const { guard, collared } = ent.sentence;
    if (!guard) return false;
    if (collared && (ent.layerIndex !== guard.layerIndex || Math.abs(guard.x - ent.x) > HEEL * rowScale(ent.layerIndex))) {
      return approach(ent, guard);
    }
    ent.holdX    = true;
    ent.entState = ENTITY_STATES.IDLE;
    return true;
  }

  // Where ESCORT sends the guard: to the offender, then on to the stocks
  escortFor(guard) {
    const ent = guard.escorting;
    if (!ent?.sentence || ent.locked) return null;
    return ent.sentence.collared ? ent.sentence.building.door : ent;
  }

  // One tick of escort duty, once `approach` has said how to walk there
  escort(guard, target, touching, approach) {
    const ent = guard.escorting;
    if (!ent.sentence.collared) {
      if (!touching) return approach(guard, target);
      ent.sentence.collared = true;
      ent.lookAgain();
      return true;
    }
    // At the stocks: the guard's part is done
    if (touching) {
      this._dismiss(ent.sentence);
      ent.lookAgain();
      return true;
    }
    if (Math.abs(guard.x - ent.x) > LEAD * rowScale(guard.layerIndex)) {
      guard.holdX    = true;
      guard.entState = ENTITY_STATES.IDLE;
      return true;
    }
    return approach(guard, target);
  }

  lock(ent) {
    const { building } = ent.sentence;
    this._dismiss(ent.sentence);
    ent.locked   = true;
    ent.x        = building.x + (building.drawnWidth - ent.drawnWidth) / 2;
    ent.focus    = null;
    this.village.notify(`${ent.name} is in the stocks!`);
    this.village.feel('gloat');
  }

  // Who JEER has this one throw something at: a prisoner close by, now and then
  targetFor(ent) {
    if (!ent.villager || ent.locked || ent.sentence || ent.calling) return null;
    if (ent.jeerWait > 0 && !(ent.jeering > 0)) return null;
    const reach = STOCKS.REACH * rowScale(ent.layerIndex);
    return this.all.map(b => b.prisoner).find(p => p?.locked && p !== ent.idol
      && Math.abs(p.layerIndex - ent.layerIndex) <= 1 && Math.abs(p.x - ent.x) < reach) ?? null;
  }

  // One tick of mockery: throw once, then enjoy it
  jeer(ent, target) {
    ent.face(target);
    ent.holdX    = true;
    ent.entState = ENTITY_STATES.CHEER;
    if (ent.jeering > 0) return;
    ent.jeering  = STOCKS.JEER;
    ent.jeerWait = STOCKS.WAIT * (0.7 + Math.random() * 0.6);
    this.village.scene.toss(ent, target, REFUSE.includes(ent.carrying?.s_type));
  }

  // Something has hit the prisoner
  pelted(ent) {
    const { sentence } = ent;
    if (!sentence) return;
    const { pelt, most } = sentence.building.holds;
    const gain = Math.min(pelt, most - sentence.raised);
    if (gain <= 0) return;
    if (sentence.raised === 0) this.village.scene.sky?.react('laugh', { ticks: 160, x: ent.x });
    sentence.raised += gain;
    this.village.scene.kingdom.delta('morale', gain);
  }

  tick(timeOfDay) {
    for (const ent of this.village.villagers) {
      if (ent.jeerWait > 0) ent.jeerWait--;
      if (ent.jeering > 0)  ent.jeering--;
    }
    for (const ent of this.village.villagers) {
      const { sentence } = ent;
      if (!sentence || ent.locked || !sentence.guard) continue;
      const { guard } = sentence;
      // A guard who dies or is himself condemned is replaced; one too busy to come is not waited for
      if (!guard.isAlive || guard.sentence) {
        this._dismiss(sentence);
        this._summon(ent);
      } else if (!sentence.collared && ++sentence.waited > GIVE_UP) this._dismiss(sentence);
    }
    for (const building of this.all) {
      const { prisoner } = building;
      if (!prisoner) continue;
      if (!prisoner.isAlive) this.release(prisoner);
      else if (prisoner.locked) this._serve(prisoner, timeOfDay);
    }
    this._tidy();
  }

  describe(ent) {
    if (ent.locked)   return 'In the stocks';
    if (ent.sentence) return 'Off to the stocks';
    if (ent.escorting) return `Taking ${ent.escorting.name} to the stocks`;
    return ent.jeering > 0 ? 'Throwing turnips' : null;
  }

  // ------------------------------------------------------------------ private

  // The nearest free fighter is told off to fetch them
  _summon(ent) {
    const { village } = this;
    const far = e => Math.abs(e.x - ent.x) + Math.abs(e.layerIndex - ent.layerIndex) * LAYERS.ROW_REACH;
    const guard = village.villagers.filter(e => e !== ent && e.isAlive && !e.sentence && !e.indoors && !e.escorting
      && village.jobs[e.job]?.training?.damage).sort((a, b) => far(a) - far(b))[0];
    if (!guard) return;
    Object.assign(ent.sentence, { guard, collared: false, waited: 0 });
    guard.escorting = ent;
    guard.lookAgain();
  }

  _dismiss(sentence) {
    const { guard } = sentence;
    if (!guard) return;
    sentence.guard    = null;
    sentence.collared = false;
    guard.escorting   = null;
    guard.lookAgain();
  }

  // Spare stocks pop out of existence once emptied, newest first, until one is left
  _tidy() {
    let left = this.all.length;
    for (const building of this.free.reverse()) {
      if (left < 2 || !building.holds.raise) continue;
      this.village.razeBuilding(building, { scorch: false });
      left--;
    }
  }

  // Another set of stocks, on the first clear ground near the offender
  _raise(ent) {
    const type = this.spare;
    const spot = type && this.village.openGround(type, ent.layerIndex, ent.x);
    if (!spot) return null;
    this.village.notify('More stocks go up.');
    return this.village.scene.raiseBuilding(type, spot.layerIndex, spot.x);
  }

  _serve(ent, timeOfDay) {
    const { village } = this;
    // An admirer weeping beside him may let him out after dark
    const friend = timeOfDay > STOCKS.NIGHT && village.villagers.find(e => e.idol === ent && e.entState === ENTITY_STATES.WEEP);
    if (friend && Math.random() < STOCKS.RESCUE) {
      this.release(ent);
      village.notify(`${friend.name} has let ${ent.name} out of the stocks!`);
      village.feel('fury', 240);
      return;
    }
    if (--ent.sentence.ticks > 0) return;
    const cures = [village.ale?.reform(ent), village.fans?.reform(ent), village.trades?.reform(ent), village.conscience?.reform(ent)].filter(Boolean);
    this.release(ent);
    village.notify(`${ent.name} is out of the stocks${cures.length ? `, ${cures.join(' and ')}` : ''}.`);
  }
}
