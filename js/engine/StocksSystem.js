import { ENTITY_STATES, LAYERS, STOCKS, rowScale } from './constants.js';

const REFUSE = ['MUG', 'SKULL'];   // carried things people will part with

// The stocks: anyone but a child can be sent there, and passers-by throw turnips at
// them. A building with `holds: { ticks, pelt, most }` is one: how long a sentence
// lasts, morale per hit, and the most one prisoner can raise.
export class StocksSystem {
  constructor(village) {
    this.village = village;
  }

  get all()  { return this.village.buildings.filter(b => b.holds && b.isSound); }
  get free() { return this.all.filter(b => !b.prisoner); }

  canSentence(ent) {
    return !ent.sentence && !ent.isChild && !ent.indoors && ent.isAlive && this.free.length > 0;
  }

  // Send someone to the nearest empty stocks. They walk there themselves.
  sentence(ent, ticks = null) {
    if (!this.canSentence(ent)) return false;
    const distance = b => Math.abs(b.x - ent.x) + Math.abs(b.layerIndex - ent.layerIndex) * LAYERS.ROW_REACH;
    const building = this.free.sort((a, b) => distance(a) - distance(b))[0];
    building.prisoner = ent;
    ent.sentence = { building, ticks: ticks ?? building.holds.ticks, raised: 0, pace: ent.rowSpeed };
    ent.rowSpeed = Math.max(ent.rowSpeed, STOCKS.ROW_SPEED);   // even those who keep to their row
    ent.drop();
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
    ent.lookAgain();
  }

  // Where SERVE sends the condemned
  goalFor(ent) {
    return ent.sentence && !ent.locked ? ent.sentence.building.door : null;
  }

  lock(ent) {
    const { building } = ent.sentence;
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
    for (const building of this.all) {
      const { prisoner } = building;
      if (!prisoner) continue;
      if (!prisoner.isAlive) this.release(prisoner);
      else if (prisoner.locked) this._serve(prisoner, timeOfDay);
    }
  }

  describe(ent) {
    if (ent.locked)   return 'In the stocks';
    if (ent.sentence) return 'Off to the stocks';
    return ent.jeering > 0 ? 'Throwing turnips' : null;
  }

  // ------------------------------------------------------------------ private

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
    const cures = [village.ale?.reform(ent), village.fans?.reform(ent)].filter(Boolean);
    this.release(ent);
    village.notify(`${ent.name} is out of the stocks${cures.length ? `, ${cures.join(' and ')}` : ''}.`);
  }
}
