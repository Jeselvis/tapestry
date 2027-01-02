import { GOSSIP, rowScale } from './constants.js';

const DAY_TICKS = 5400;

const pick = list => list[Math.floor(Math.random() * list.length)];
const rand = (min, max) => min + Math.random() * (max - min);

// What people say happened, which drifts away from what did. A tale is one person's
// version of a deed (see ConscienceSystem):
//   { deed, accused, stage: 0 to 3, left }     `stage` is how far it has grown: an index
//                                              into `cfg.tales`
// Told from one villager to another who is standing close, it may grow a stage, or
// attach itself to somebody else. `accused` can also be the scapegoat, who is nobody
// in particular: { name, scapegoat: true }.
export class GossipSystem {
  constructor(conscience, cfg) {
    this.conscience = conscience;
    this.village    = conscience.village;
    this.cfg        = cfg;
    this.scapegoat  = { name: cfg.scapegoat, scapegoat: true };
    this._clock     = 0;
  }

  start(ent, deed, accused, stage = 0) {
    if (ent.tales.some(t => t.deed === deed)) return;
    ent.tales.push({ deed, accused, stage, left: GOSSIP.LASTS });
    ent.chat = rand(...GOSSIP.PAUSE) / 2;
  }

  // Somebody would rather it had been anyone else. Those without a conscience do not
  // mind who; the rest settle for the goose.
  deny(culprit, deed) {
    const cold = this.conscience.isCold(culprit);
    if (!cold && culprit.conscience > GOSSIP.HONEST) return;
    if (Math.random() > GOSSIP.DENY) return;
    const other = cold && Math.random() < 0.5 && this._anyoneBut([culprit]);
    this.start(culprit, deed, other || this.scapegoat, 1);
    if (!other) this.conscience.say(culprit, pick(this.cfg.words.deny));
  }

  // Does this one believe something bad enough to keep their distance?
  shuns(ent, target) {
    return !ent.matter && ent.tales.some(t => t.accused === target && t.stage >= 2);
  }

  tick() {
    if (++this._clock % GOSSIP.EVERY) return;
    for (const ent of this.village.villagers) {
      ent.chat -= GOSSIP.EVERY;
      if (!ent.tales.length) continue;
      for (const tale of ent.tales) tale.left -= GOSSIP.EVERY;
      ent.tales = ent.tales.filter(t => t.left > 0 && !t.deed.settled && (t.accused.scapegoat || (t.accused.isAlive && !t.accused.departed)));
      if (ent.chat <= 0) this._chat(ent);
    }
  }

  // The tale in words
  tell({ deed, accused, stage }) {
    return this.cfg.tales[stage].replaceAll('NAME', accused.name).replaceAll('WHO', deed.victim).replaceAll('TOOL', deed.tool ?? 'bare hand');
  }

  // ------------------------------------------------------------------ private

  _mayTalk(ent) {
    return ent.isAlive && !ent.isChild && !ent.indoors && !ent.sentence && !ent.murmur && !ent.isBetweenRows && !(ent.panic > 0);
  }

  _chat(ent) {
    if (!this._mayTalk(ent)) return;
    const reach = GOSSIP.NEAR * rowScale(ent.layerIndex);
    for (const tale of ent.tales) {
      const ear = this.village.villagers.find(e => e !== ent && e !== tale.accused && e !== tale.deed.culprit
        && e.layerIndex === ent.layerIndex && Math.abs(e.x - ent.x) < reach && this._mayTalk(e)
        && !tale.deed.saw.has(e) && !e.tales.some(t => t.deed === tale.deed));
      if (!ear) continue;
      // Those with a grudge talk of little else
      ent.chat = rand(...GOSSIP.PAUSE) * (ent.grudges.some(g => g.against === tale.accused) ? 0.5 : 1);
      this.conscience.say(ent, this.tell(tale));
      this._hear(ear, tale, ent.isDrunk);
      return;
    }
  }

  _hear(ear, { deed, accused, stage }, slurred) {
    // A few will not have it, and that is where it stops
    if (stage >= 2 && ear.conscience > GOSSIP.UPRIGHT && Math.random() < 0.5) {
      deed.saw.add(ear);
      this.conscience.say(ear, pick(this.cfg.words.hush));
      return;
    }
    const grown = Math.min(this.cfg.tales.length - 1, stage + (Math.random() < GOSSIP.GROWS ? 1 : 0) + (slurred ? 1 : 0));
    const mixup = !accused.scapegoat && Math.random() < GOSSIP.MIXUP && this._anyoneBut([accused, ear]);
    const tale  = { deed, accused: mixup || accused, stage: grown, left: GOSSIP.LASTS };
    ear.tales.push(tale);
    ear.chat = rand(...GOSSIP.PAUSE);
    const { justice } = this.conscience;
    if (deed.kin.includes(ear) && (grown > 0 || Math.random() < 0.3)) justice.resent(ear, tale.accused, deed);
    if (Math.random() < GOSSIP.REPORT[grown]) {
      this.conscience.mean(ear, 'tell', deed, GOSSIP.EVERY * 10, { tale });
    }
  }

  _anyoneBut(these) {
    return pick(this.village.villagers.filter(e => e.isAlive && !e.isChild && !these.includes(e)));
  }
}
