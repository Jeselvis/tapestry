import { AISystem } from './AISystem.js';

const DAY_TICKS = 5400;

// The pox. It lives on the sick, on their corpses and on their loose pieces, and
// each touch may pass it on: brushing past, a blow either way, a bite, picking
// something up, or being hit by a thrown limb.
// cfg: { spread: chance per touch, startChance: chance a newcomer arrives sick,
//        days: how long it lasts, deathChance: chance it kills }
export class PoxSystem {
  constructor(scene, cfg) {
    this.scene    = scene;
    this.cfg      = cfg;
    this.contacts = new Set();   // pairs touching last tick: a touch counts once
  }

  tick(layers) {
    const contacts = new Set();
    for (const { entities } of layers) {
      for (const ent of entities) {
        if (ent.struck) this._blow(ent);
        if (ent.poxy && ent.isAlive) this._sicken(ent);
      }
      const sick = entities.filter(e => e.poxy && !e.isGone && !e.carrier && !e.indoors);
      if (!sick.length) continue;
      const well = entities.filter(e => this._canCatch(e));
      for (const a of sick) {
        for (const b of well) {
          if (!AISystem.canTouch(a, b)) continue;
          const pair = `${a.id}/${b.id}`;
          contacts.add(pair);
          if (!this.contacts.has(pair)) this.expose(b);
        }
      }
    }
    this.contacts = contacts;
  }

  // One touch. Returns true if it passed the pox on.
  expose(ent) {
    if (!this._canCatch(ent) || Math.random() >= this.cfg.spread) return false;
    this.infect(ent);
    if (ent.name) this.scene.village?.notify(`${ent.name} has caught the pox.`);
    return true;
  }

  infect(ent) {
    ent.poxy     = true;
    ent.poxTicks = this.cfg.days * DAY_TICKS * (0.75 + Math.random() * 0.5);
  }

  // Some arrive with it already
  arrive(ent) {
    if (ent.villager && this._canCatch(ent) && Math.random() < this.cfg.startChance) this.infect(ent);
  }

  // ------------------------------------------------------------------ private

  _canCatch(ent) {
    return ent.isAlive && !ent.indoors && !ent.poxy && !ent.poxImmune;
  }

  _blow(ent) {
    const { struck } = ent;
    ent.struck = null;
    if (struck.poxy) this.expose(ent);
    else if (ent.poxy) this.expose(struck);
  }

  // The pox runs its course: death, or recovery and never again
  _sicken(ent) {
    if (--ent.poxTicks > 0) return;
    if (Math.random() < this.cfg.deathChance) {
      ent.causeOfDeath = 'the pox';
      ent.die();
      return;
    }
    ent.poxy      = false;
    ent.poxImmune = true;
    if (ent.name) this.scene.village?.notify(`${ent.name} has recovered from the pox.`);
  }
}
