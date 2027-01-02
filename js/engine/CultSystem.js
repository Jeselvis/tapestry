import { AISystem } from './AISystem.js';
import { CULT, ENTITY_STATES, SCREEN, rowScale } from './constants.js';

const DAY_TICKS = 5400;
const listed = names => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const pick = list => list[Math.floor(Math.random() * list.length)];

// A travelling preacher and his followers. They walk in, set up in the middle of the
// village and hold forth. Those who stop to listen may be converted, and when he moves on
// the converts go with him: over the edge of the cloth, they are gone for good, unless
// somebody holds on to them until he is out of sight.
//
// cfg: { name, leader, follower: entity types, retinue, event: scroll shown once he has set up,
//        first, every: [min, max] days, rows, stays: ticks he preaches for,
//        who: name group at risk, chance: of stopping to listen, convert: chance per sermon
//        after the first CULT.HEARD, most: converts a visit, volunteer: chance someone near
//        grabs a convert unasked, garb: { art, tint } converts wear,
//        newNames: what converts call themselves, sayings, welcome, pay, oust: resources each choice brings, stocks: ticks,
//        words: { convert, lost, back, slain, brushoff } notices }
//
// The event's choices carry `cult`: 'welcome', 'pay', 'oust' or 'stocks'.
export class CultSystem {
  constructor(village, cfg) {
    this.village = village;
    this.cfg     = cfg;
    this.leader  = null;
    this.retinue = [];
    this.phase   = null;     // 'coming', 'preaching', 'leaving'
    this.next    = cfg.first * DAY_TICKS;
    village.scene.eventSystem.onChoice(({ choice }) => { if (choice.cult) this.decree(choice.cult); });
  }

  get converts() { return this.village.villagers.filter(e => e.devout); }

  // The more miserable the village, the better he sounds
  get pull() { return 1.5 - 0.9 * Math.min(100, this.village.scene.kingdom.get('morale')) / 100; }

  // Someone for a priest to shout at
  get heretic() { return this.phase === 'preaching' && this.leader?.isAlive && !this.leader.sentence && !this.rebuked ? this.leader : null; }

  tick() {
    for (const ent of this.village.villagers) if (ent.holding) this._keepHold(ent);
    this._sober();
    if (!this.leader) {
      if (!this.village.villagers.length) return;   // nobody to preach to
      // He likes to arrive in the morning, and not while something holier is about
      if (--this.next <= 0 && this.village.scene.timeOfDay < 0.15 && !this.village.sacred?.beast) this.arrive();
      return;
    }
    const { leader } = this;
    if (leader.departed) this._gone();
    else if (!leader.isAlive) this._slain();
    else if (this.phase === 'preaching') this._preach();
  }

  arrive() {
    const { scene } = this.village;
    const { leader, follower, retinue, rows } = this.cfg;
    const row = pick(rows);
    this.side   = Math.random() < 0.5 ? -1 : 1;
    this.leader = scene.enterFromEdge(leader, row, this.side);
    if (!this.leader) return;
    this.leader.name      = this.cfg.name ?? 'The prophet';
    this.leader.attracted = true;
    this.retinue = [];
    for (let i = 0; i < retinue; i++) {
      const ent = scene.enterFromEdge(follower, row, this.side);
      if (!ent) continue;
      ent.x += this.side * (i + 1) * ent.drawnWidth * 1.4;
      ent.attracted = true;
      this.retinue.push(ent);
    }
    this.pitch   = { layerIndex: row, x: SCREEN.WIDTH / 2, drawnWidth: 10, isBetweenRows: false, QP: [] };
    this.phase   = 'coming';
    this.sermon  = 0;
    this.stay    = this.cfg.stays;
    this.won     = 0;
    this.rebuked = this.chased = this.jailed = this.envied = false;
    for (const ent of this.village.villagers) ent.unmoved = false;
  }

  // The king has spoken
  decree(order) {
    if (!this.leader || this.phase === 'leaving') return;
    const { village, cfg } = this;
    if (order === 'stocks') {
      if (village.stocks.sentence(this.leader, cfg.stocks)) this.jailed = true;
      else village.notify('There are no empty stocks to put him in.');
      return;
    }
    if (order === 'oust') {
      const men = village.villagers.filter(e => this._fights(e) && !e.sentence);
      if (!men.length) {
        village.notify('There is nobody with a spear to drive him out.');
        return;
      }
      this.chased = true;
      for (const ent of men) ent.lookAgain();
    }
    for (const [res, n] of Object.entries(cfg[order] ?? {})) village.scene.kingdom.delta(res, n);
    if (order !== 'welcome') this._leave();
  }

  // Where CULT sends this one
  goalFor(ent) {
    const { leader, phase } = this;
    if (ent.holding) return ent.holding;
    const member = ent === leader || this.retinue.includes(ent);
    if (member || ent.devout) {
      if (phase === 'leaving') return this._wayOut(ent);
      return ent === leader ? this.pitch : this._place(ent);
    }
    if (ent.rapt) return leader && phase === 'preaching' ? this._place(ent) : null;
    return this.chased && leader && this._fights(ent) ? leader : null;
  }

  // One tick of it. `approach` walks toward the target.
  act(ent, target, approach) {
    if (target === ent.holding) return this._grapple(ent, target, approach);
    if (target === this.leader) {             // seeing him off
      ent.hurry = true;
      return AISystem.beside(ent, target, 30) ? AISystem.stand(ent, target, ENTITY_STATES.IDLE) : approach();
    }
    if (target === ent.wayOut) return this._walkOut(ent, target, approach);

    if (!AISystem.beside(ent, target, 4)) return approach();
    if (ent === this.leader) {
      if (this.phase === 'coming') this._setUp();
      ent.entState = ENTITY_STATES.PREACH;
      ent.holdX    = true;
      return true;
    }
    return AISystem.stand(ent, this.leader, this._rapture(ent));
  }

  // The king tells someone to stop listening. It only works until they are converted.
  scold(ent) {
    if (!ent.rapt) return;
    ent.rapt    = null;
    ent.unmoved = true;
    ent.lookAgain();
  }

  // The nearest man who can, holds on to them. Returns false if there is nobody.
  hold(convert) {
    const far = e => Math.abs(e.x - convert.x) + Math.abs(e.layerIndex - convert.layerIndex) * 80;
    const man = this.village.villagers.filter(e => this._canHold(e)).sort((a, b) => far(a) - far(b))[0];
    if (!man) {
      this.village.notify('There is nobody free to hold on to them.');
      return false;
    }
    this._seize(man, convert);
    this.village.notify(`${man.name} is going after ${convert.name}.`);
    return true;
  }

  // How many have hold of this one
  grips(convert) { return this.village.villagers.filter(e => e.holding === convert && e.grip).length; }

  describe(ent) {
    if (ent.devout)  return this.grips(ent) ? 'Being held back' : `Following ${this.leader?.name ?? 'the prophet'}`;
    if (ent.holding) return `${ent.grip ? 'Holding on to' : 'Going after'} ${ent.holding.name}`;
    if (ent.rapt && this.leader) return `Listening to ${this.leader.name}`;
    return this.chased && ent.focus?.name === 'CULT' ? 'Driving out the prophet' : null;
  }

  // The priest has said his piece. Either the listeners are ashamed of themselves, or he
  // comes off worst.
  rebuke(priest) {
    this.rebuked = true;
    const { village } = this;
    if (Math.random() < 0.5) {
      village.notify(`${priest.name} the priest has lost an argument about the soul.`);
      return;
    }
    for (const ent of village.villagers) this.scold(ent);
    village.notify(`${priest.name} the priest has shamed the listeners home.`);
  }

  // ------------------------------------------------------------------ private

  _fights(ent) { return !!this.village.jobs[ent.job]?.training?.damage && ent.isAlive; }

  _able(ent) {
    return ent.isAlive && !ent.isChild && !ent.indoors && !ent.sentence && !ent.leaving && !(ent.panic > 0);
  }

  _canHold(ent) {
    return this._able(ent) && !ent.holding && !ent.devout && ent.skin?.names !== this.cfg.who
      && ent.priorities.some(p => p.name === 'CULT');
  }

  // Everyone gets a spot to one side of him or the other, the old hands nearest
  _place(ent) {
    const crowd = [...this.retinue, ...this.village.villagers.filter(e => e.devout || e.rapt)];
    const i     = crowd.indexOf(ent);
    const { leader } = this;
    const scale = rowScale(leader.layerIndex);
    const off   = (CULT.GAP + CULT.SPACE * (i >> 1)) * scale;
    const spot  = ent.cultSpot ??= { drawnWidth: 4, isBetweenRows: false, QP: [] };
    spot.layerIndex = leader.layerIndex;
    spot.x = i % 2 ? leader.x - off - ent.drawnWidth : leader.x + leader.drawnWidth + off;
    return spot;
  }

  _wayOut(ent) {
    const out = ent.wayOut ??= { drawnWidth: 1, isBetweenRows: false, QP: [] };
    out.layerIndex = ent.layerIndex;
    out.x = this.side < 0 ? 0 : SCREEN.WIDTH - 1;   // back the way they came
    return out;
  }

  _rapture(ent) {
    if (this.sermon <= 0) return ENTITY_STATES.IDLE;
    if (ent.rapt && !ent.rapt.heard) return ENTITY_STATES.IDLE;   // not sure about this yet
    const turn = Math.floor(this.sermon / 140) + this.retinue.indexOf(ent);
    return turn % 4 === 0 ? ENTITY_STATES.SWOON : ENTITY_STATES.CHEER;
  }

  _setUp() {
    this.phase = 'preaching';
    this.village.scene.eventSystem.announce(this.cfg.event);
  }

  _preach() {
    const { leader, village } = this;
    if (this.jailed && !leader.sentence) return this._leave();   // he has done his time
    if (leader.sentence && !leader.locked) return;               // on his way there
    if (!leader.sentence && --this.stay <= 0) return this._leave();

    if (this.sermon <= 0) {
      this.sermon = CULT.SERMON;
      const unsaid = this.cfg.sayings.filter(s => s !== this.said);
      this.said = pick(unsaid);
      village.notify(`${leader.name}: "${this.said}"`);
      this._beckon();
    } else if (--this.sermon === 0) this._reap();
  }

  // Who stops to listen?
  _beckon() {
    const { leader, village, cfg } = this;
    const came  = [];
    const reach = CULT.REACH * rowScale(leader.layerIndex) * (leader.locked ? CULT.MARTYR : 1);
    for (const ent of village.villagers) {
      if (!this._able(ent) || ent.skin?.names !== cfg.who || ent.calling || ent.carrying) continue;
      if (ent.rapt || ent.devout || ent.unmoved || ent.bare || Math.abs(ent.layerIndex - leader.layerIndex) > 2) continue;
      if (Math.abs(ent.x - leader.x) > reach || Math.random() >= cfg.chance * this.pull) continue;
      ent.rapt = { heard: 0 };
      ent.lookAgain();
      came.push(ent.name);
    }
    if (came.length) village.notify(`${listed(came)} ${came.length > 1 ? 'have' : 'has'} stopped to listen to ${leader.name}.`);
  }

  // The end of a sermon. Has it worked on anyone?
  _reap() {
    const { village, cfg, leader } = this;
    const star = village.villagers.find(e => village.jobs[e.job]?.fans && e.isAlive);
    const rival = star?.act && Math.abs(star.x - leader.x) < CULT.REACH ? 0.5 : 1;
    for (const ent of village.villagers) {
      if (!ent.rapt || !AISystem.beside(ent, this._place(ent), 30)) continue;
      if (++ent.rapt.heard < CULT.HEARD || this.won >= cfg.most) continue;
      if (Math.random() < cfg.convert * this.pull * rival) this._convert(ent);
    }
    if (star && !this.envied && this.won > 0) {
      this.envied = true;
      village.notify(`${star.name} is furious. The man does not even have a lute!`);
      star.provoke();
    }
  }

  _convert(ent) {
    const { village, cfg } = this;
    this.won++;
    village.fans?.reform(ent);     // she has found somebody better
    village.vacate(ent);
    ent.rapt   = null;
    ent.devout = true;
    ent.garb   = cfg.garb;
    ent.lookAgain();
    this.renamed = (this.renamed ?? -1) + 1;
    village.notify(cfg.words.convert.replace('NAME', ent.name).replace('NEW', cfg.newNames[this.renamed % cfg.newNames.length]));
    village.feel('fury', 240);
  }

  _leave() {
    this.phase = 'leaving';
    const { village } = this;
    for (const ent of village.villagers) ent.rapt = null;
    for (const ent of [this.leader, ...this.retinue, ...this.converts]) ent?.lookAgain();
    if (!this.converts.length) return;
    village.notify(`${this.leader.name} is leaving, and ${listed(this.converts.map(e => e.name))} with him! Hold on to them!`);
    // Not everyone needs telling
    for (const ent of this.converts) {
      const man = village.villagers.find(e => this._canHold(e) && Math.abs(e.layerIndex - ent.layerIndex) <= 1
        && Math.abs(e.x - ent.x) < CULT.NEAR * rowScale(ent.layerIndex));
      if (!man || Math.random() >= this.cfg.volunteer) continue;
      this._seize(man, ent);
      village.notify(`${man.name} has grabbed hold of ${ent.name}!`);
    }
  }

  _walkOut(ent, out, approach) {
    const held = ent.devout ? this.grips(ent) : 0;
    if (!AISystem.collision(ent, out)) {
      approach();
      if (this.chased) ent.hurry = true;
      // One pair of hands slows them to a crawl. Two stop them dead.
      if (held > 1 || (held === 1 && this.village._clock % CULT.DRAG)) ent.holdX = true;
      return true;
    }
    if (held) return AISystem.stand(ent, out, ENTITY_STATES.WALK);
    if (ent.devout) {
      this.village.dismiss(ent);
      this.village.notify(this.cfg.words.lost.replace('NAME', ent.name));
      this.village.feel('grief');
    }
    ent.departed = true;
    return true;
  }

  _seize(man, convert) {
    man.drop();
    man.holding = convert;
    man.grip    = false;
    man.lookAgain();
  }

  _grapple(ent, convert, approach) {
    if (ent.fumble > 0) return AISystem.stand(ent, convert, ENTITY_STATES.IDLE);
    if (!ent.grip) {
      if (!AISystem.beside(ent, convert, 2)) {
        ent.hurry = true;
        return approach();
      }
      ent.grip = true;
      ent.pull = ent.x < convert.x ? -1 : 1;
    }
    // Hauled along, heels dug in
    ent.x = Math.max(0, Math.min(SCREEN.WIDTH - ent.drawnWidth, convert.x + ent.pull * convert.drawnWidth * 0.7));
    return AISystem.stand(ent, convert, ENTITY_STATES.IDLE);
  }

  _keepHold(ent) {
    if (ent.fumble > 0) ent.fumble--;
    const convert = ent.holding;
    if (!convert.isAlive || !convert.devout || convert.departed || ent.sentence || ent.leaving) {
      ent.holding = null;
      ent.grip    = false;
      ent.lookAgain();
      return;
    }
    if (ent.panic > 0 || ent.focus?.name !== 'CULT') ent.grip = false;
    if (ent.grip && this.phase === 'leaving' && this.grips(convert) === 1 && Math.random() < CULT.SLIP) {
      ent.grip   = false;
      ent.fumble = 45;
      this.village.notify(`${convert.name} has wriggled free!`);
    }
  }

  // With him out of sight, whoever is still being held comes round
  _sober() {
    if (this.leader) return;
    for (const ent of this.converts) if (ent.locked || this.grips(ent)) this._comeRound(ent);
  }

  _comeRound(ent) {
    ent.devout  = false;
    ent.garb    = null;
    ent.unmoved = true;
    ent.lookAgain();
    this.village.notify(this.cfg.words.back.replace('NAME', ent.name));
  }

  _gone() {
    this._finish();
  }

  _slain() {
    this.village.notify(this.cfg.words.slain);
    for (const ent of this.converts) this._comeRound(ent);
    this._finish();
  }

  // Anyone still on the road keeps walking
  _finish() {
    const [min, max] = this.cfg.every;
    this.leader = null;
    this.phase  = 'leaving';
    this.chased = false;
    this.next   = (min + Math.random() * (max - min)) * DAY_TICKS;
    for (const ent of this.village.villagers) ent.rapt = null;
  }
}
