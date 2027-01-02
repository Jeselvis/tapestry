import { AISystem } from './AISystem.js';
import { CLERGY, ENTITY_STATES, LAYERS, rowScale } from './constants.js';

const DAY_TICKS = 5400;

// A holy man: preaches to whoever is near, buries the dead, denounces the job he
// cannot abide, and sends sinners to the stocks when they stand empty.
// job.clergy: { cheer: morale per listener, most: per sermon, burial: morale each,
//               grave: SmartObj type, hates: job name, crimes: { key: what he calls it },
//               inventions: [charges for when nobody has done anything] }
export class ClergySystem {
  constructor(village) {
    this.village = village;
    this.graves  = [];   // { obj, ticks }
  }

  // What the job says about him, or undefined
  rules(ent) { return this.village.jobs[ent.job]?.clergy; }

  get priests() { return this.village.villagers.filter(e => this.rules(e)); }

  tick() {
    this.graves = this.graves.filter(grave => {
      if (--grave.ticks > 0) return true;
      grave.obj.hp = 0;
      return false;
    });
    for (const ent of this.village.villagers) if (ent.piety > 0) ent.piety--;
    for (const priest of this.priests) this._live(priest);
  }

  // Where DUTY sends him
  goalFor(ent) { return ent.duty?.target ?? null; }

  // Whose sermon LISTEN has this one stop for
  sermonFor(ent) {
    if (!ent.villager || ent.calling || ent.sentence || ent.indoors) return null;
    return this.priests.find(p => p.duty?.kind === 'preach' && p.duty.begun && p.entState === ENTITY_STATES.PREACH
      && Math.abs(p.layerIndex - ent.layerIndex) <= 1
      && Math.abs(p.x - ent.x) < CLERGY.REACH * rowScale(ent.layerIndex)) ?? null;
  }

  // One tick of standing in the congregation, a little apart from the rest
  listen(ent, priest, approach) {
    const { flock } = priest.duty;
    flock.add(ent);
    const place = [...flock].indexOf(ent);
    if (!AISystem.beside(ent, priest, CLERGY.GAP + (place >> 1) * 22 + 12)) return approach();
    return AISystem.stand(ent, priest, ENTITY_STATES.IDLE);
  }

  // One tick of whatever he is about
  act(ent, target, approach) {
    const { duty } = ent;
    const gap = duty.kind === 'accuse' || duty.kind === 'denounce' ? CLERGY.GAP : 2;
    // Once he is in full flow, a sinner edging away does not stop him
    if (!AISystem.beside(ent, target, duty.begun ? gap * 2.5 : gap)) return approach();
    if (!duty.begun && duty.kind === 'denounce') target.provoke();   // he just plays louder
    duty.begun = true;
    const raging = duty.kind === 'accuse' || duty.kind === 'denounce';
    if (raging) AISystem.stand(ent, target, ENTITY_STATES.DENOUNCE);
    else {
      ent.entState = ENTITY_STATES.PREACH;
      ent.holdX    = true;
    }
    if (++duty.ticks >= CLERGY.LASTS[duty.kind]) this._finish(ent);
    return true;
  }

  // The king has let someone go whom the priest put away
  pardoned(ent) {
    const priest = ent.sentence?.by;
    if (!priest?.isAlive) return;
    this.village.scene.kingdom.delta('morale', -CLERGY.PARDON);
    this.village.notify(`${ent.name} is pardoned. ${priest.name} the priest is appalled.`);
    this._sulk(priest, DAY_TICKS / 2);
  }

  // He knows exactly whose fault it is
  blameFire() {
    const priest = this.priests.find(p => !p.sentence);
    const foe    = priest && this._foe(priest);
    if (!foe || !priest.waits) return;
    this.village.notify(`${priest.name} the priest blames ${foe.name}.`);
    priest.waits.feud = 0;
  }

  describe(ent) {
    if (this.sermonFor(ent) && ent.focus?.name === 'LISTEN') return 'Listening to the sermon';
    if (!this.rules(ent)) return null;
    const { duty } = ent;
    if (ent.focus?.name === 'DUTY' && duty) {
      return { preach: duty.begun ? 'Preaching' : 'Off to preach', bury: 'Burying the dead', accuse: `Accusing ${duty.target.name}`, denounce: `Denouncing ${duty.target.name}` }[duty.kind];
    }
    return ent.sulk > 0 ? 'Sulking. No sermons' : null;
  }

  // ------------------------------------------------------------------ private

  _live(priest) {
    const w = priest.waits ??= { sermon: 300, arrest: 1500, feud: 600, ire: 0, demand: 0, dull: 0 };
    for (const key of ['sermon', 'arrest', 'feud']) if (w[key] > 0) w[key]--;
    w.dull++;
    if (priest.sulk > 0) priest.sulk--;
    this._reckon(priest, w);
    if (priest.locked && !w.shamed) this._foe(priest)?.provoke();     // a song for the occasion
    w.shamed = priest.locked;

    if (priest.duty && !this._stillGood(priest)) this._drop(priest);
    if (!priest.duty && !priest.sentence) {
      priest.duty = this._choose(priest, w);
      if (priest.duty) priest.lookAgain();
    }
  }

  // Has the king met his demand, or run out of time?
  _reckon(priest, w) {
    const foe = this._foe(priest);
    if (foe?.locked) {
      if (w.demand > 0) this.village.notify(`${priest.name} the priest is satisfied. For now.`);
      w.ire = w.demand = 0;
    } else if (w.demand > 0) {
      if (!foe) w.demand = w.ire = 0;
      else if (--w.demand === 0) {
        w.ire = 0;
        this.village.notify(`${priest.name} the priest refuses to preach!`);
        this._sulk(priest, DAY_TICKS);
      }
    }
  }

  _choose(priest, w) {
    const start = (kind, target, more = {}) => ({ kind, target, ticks: 0, age: 0, begun: false, ...more });
    const rival = this.village.cult?.heretic;
    if (rival) return start('denounce', rival);
    const foe = this._foe(priest);
    if (foe && w.feud <= 0 && !foe.sentence && this._near(priest, foe)) return start('denounce', foe);

    if (w.arrest <= 0 && this.village.stocks.free.length) {
      const found = this._sinner(priest, w);
      if (found) return start('accuse', found.ent, { charge: found.charge });
    }
    const body = this._body(priest);
    if (body) return start('bury', body);
    if (w.sermon <= 0 && !(priest.sulk > 0)) {
      const church = this.village.buildings.find(b => b.isSound && b.type === this.village.jobs[priest.job].needs);
      if (church) return start('preach', church.door, { flock: new Set() });
    }
    return null;
  }

  _stillGood({ duty }) {
    const { kind, target } = duty;
    if (++duty.age > CLERGY.PATIENCE) return false;
    if (kind === 'bury') return !target.isGone && !target.carrier;
    if (kind === 'preach') return true;
    return target.isAlive && !target.sentence && !target.indoors && !target.departed;
  }

  _finish(priest) {
    const { duty, waits: w } = priest;
    const { village } = this;
    const { kingdom } = village.scene;
    const rules = this.rules(priest);
    this._drop(priest);

    if (duty.kind === 'preach') {
      w.sermon = DAY_TICKS;
      const flock = [...duty.flock].filter(e => e.isAlive);
      kingdom.delta('morale', Math.min(rules.most, flock.length * rules.cheer) * village.practised(priest, 'cheer'));
      const saved = flock.filter(e => (e.idol || e.drunkard || e.isDrunk) && Math.random() < CLERGY.SAVES
        && [village.fans?.reform(e), village.ale?.reform(e)].some(Boolean));
      if (saved.length) village.notify(`${saved.map(e => e.name).join(' and ')} ${saved.length > 1 ? 'have' : 'has'} seen the light.`);
    } else if (duty.kind === 'bury') {
      const { target } = duty;
      target.departed = true;
      const obj = village.scene.spawnAt(rules.grave, target.layerIndex, target.x);
      if (obj) obj.of = target.id;
      if (obj) this.graves.push({ obj, ticks: CLERGY.GRAVE });
      kingdom.delta('morale', rules.burial);
      if (target.name) village.notify(`${target.name} is laid to rest.`);
    } else if (duty.kind === 'accuse') {
      w.arrest = DAY_TICKS;
      w.dull   = 0;
      if (!village.stocks.sentence(duty.target, CLERGY.SENTENCE)) return;
      duty.target.sentence.by = priest;
      village.notify(`${duty.target.name} is charged with ${duty.charge}!`);
    } else if (duty.target === village.cult?.leader) {
      village.cult.rebuke(priest);
    } else {
      w.feud = CLERGY.FEUD;
      if (w.demand > 0 || ++w.ire < CLERGY.TEMPER || !village.stocks.all.length) return;
      w.demand = DAY_TICKS;
      village.notify(`"Put ${duty.target.name} in the stocks, or I stop preaching!"`);
    }
  }

  _drop(priest) {
    priest.duty = null;
    priest.lookAgain();
  }

  _sulk(priest, ticks) {
    priest.sulk = Math.max(priest.sulk ?? 0, ticks);
    if (priest.duty?.kind === 'preach') this._drop(priest);
  }

  _foe(priest) {
    const { hates } = this.rules(priest);
    return this.village.villagers.find(e => e.job === hates) ?? null;
  }

  _near(priest, other, reach = CLERGY.REACH) {
    return Math.abs(priest.layerIndex - other.layerIndex) <= 1
      && Math.abs(priest.x - other.x) < reach * rowScale(priest.layerIndex);
  }

  // Someone in sight who has it coming, worst offence first. After a couple of days
  // without one, anybody will do.
  _sinner(priest, w) {
    const { crimes, inventions, hates } = this.rules(priest);
    const danger = this.village.scene.layers.some(l => l.entities.some(e => e.e_type === 'Entity' && e.isAlive && !e.isAlly(priest)));
    const seen = this.village.villagers.filter(e => e !== priest && this.village.stocks.canSentence(e) && this._near(priest, e)
      && !(danger && this.village.jobs[e.job]?.training?.damage));   // fighters are needed
    const guilty = {
      lute:  e => e.job === hates,
      drunk: e => e.isDrunk,
      swoon: e => !!e.idol,
      greed: e => e.today >= CLERGY.PINTS,
      heads: e => e.carrying?.s_type === 'HEAD',
      sloth: e => !e.job,
    };
    for (const [key, charge] of Object.entries(crimes)) {
      const ent = seen.find(guilty[key]);
      if (ent) return { ent, charge };
    }
    if (w.dull < DAY_TICKS * 2 || !seen.length) return null;
    const pick = list => list[Math.floor(Math.random() * list.length)];
    return { ent: pick(seen), charge: pick(inventions) };
  }

  // The nearest of the village's own dead still lying about
  _body(priest) {
    const far = e => Math.abs(e.x - priest.x) + Math.abs(e.layerIndex - priest.layerIndex) * LAYERS.ROW_REACH;
    return this.village.scene.layers.flatMap(l => l.entities)
      .filter(e => e.e_type === 'Entity' && e.villager && e.entState === ENTITY_STATES.DEAD && !e.isGone && !e.isChild)
      .sort((a, b) => far(a) - far(b))[0] ?? null;
  }
}
