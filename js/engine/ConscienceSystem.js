import { CONSCIENCE, ENTITY_STATES, SCREEN, rowScale } from './constants.js';
import { GossipSystem } from './GossipSystem.js';
import { JusticeSystem } from './JusticeSystem.js';

const DAY_TICKS = 5400;

const pick  = list => list[Math.floor(Math.random() * list.length)];
const rand  = (min, max) => min + Math.random() * (max - min);
const clamp = n => Math.max(0, Math.min(1, n));

// What villagers do about it when one of them harms another by accident. The game
// keeps the facts (a deed); people only have what they did or saw.
//   cfg: { cold: share born without a conscience, accidents: [min, max] days between
//          what the cold ones call accidents, keepsakes: things they take, keeps: how
//          often, words: { sorry, mourn, comfort, confront, shrug, admire } }
//
// On a villager: `conscience` 0 to 1, for good; `guilt` 0 to 1, which fades; `deeds`
// they have done; and `matter`, the one thing they mean to do about all this:
//   mourn, confess     the guilty, to the grave or to the king
//   weigh              a witness making up their mind, then comfort, confront, tell or
//                      blackmail
//
// What is said about it is GossipSystem, and what the king does about it JusticeSystem.
export class ConscienceSystem {
  constructor(village, cfg) {
    this.village = village;
    this.cfg     = cfg;
    this.gossip  = new GossipSystem(this, cfg);
    this.justice = new JusticeSystem(this, cfg);
  }

  arrive(ent) {
    ent.conscience = Math.random() < this.cfg.cold ? 0 : rand(0.35, 1);
    ent.urge       = rand(...this.cfg.accidents) * DAY_TICKS;
  }

  isCold(ent) { return ent.conscience === 0; }

  // Weighed down enough to show
  isTroubled(ent) { return ent.guilt > CONSCIENCE.SHOWS; }

  // Share of their usual working pace. The cold never felt better.
  pace(ent) {
    return this.isCold(ent) && ent.deeds.length ? 1.15 : 1 - ent.guilt * 0.5;
  }

  // Look for fresh harm. Runs before the dead are taken off the list.
  watch() {
    for (const ent of this.village.villagers) {
      if (!ent.harmed) continue;
      const { by, tool } = ent.harmed;
      ent.harmed = null;
      if (by.villager && by.conscience !== undefined) this._harm(by, ent, tool);
    }
  }

  tick() {
    this.gossip.tick();
    this.justice.tick();
    for (const ent of this.village.villagers) {
      if (ent.murmur && --ent.murmur.left <= 0) ent.murmur = null;
      ent.guilt = Math.max(0, ent.guilt - CONSCIENCE.FADE / DAY_TICKS);
      if (ent.isChild) continue;
      if (ent.squeeze) this._payUp(ent);
      if (ent.matter) this._ponder(ent);
      else if (this.isCold(ent)) this._beCold(ent);
      else if (this.isTroubled(ent)) this._fret(ent);
    }
  }

  // A piece of work is done, and now and then it comes down on whoever is nearest. Never
  // on a child, and never on a soldier, who is dressed for it.
  slip(ent, tool) {
    const { accident } = this.village.jobs[ent.job] ?? {};
    if (!accident || Math.random() >= accident) return;
    const near = this._onlookers(ent, ent).find(e => e.layerIndex === ent.layerIndex && !e.calling
      && Math.abs(e.x - ent.x) < CONSCIENCE.SLIP * rowScale(ent.layerIndex));
    if (!near) return;
    near.hitBy = tool;
    near.takeDamage(near.maxHP, ent);
  }

  // Where CONSCIENCE sends someone, once they have made up their mind
  goalFor(ent) {
    const { matter } = ent;
    if (!matter || matter.wait > 0 || matter.kind === 'weigh' || ent.sentence || ent.leaving || ent.devout || ent.carrying) return null;
    return matter.goal;
  }

  // One tick of seeing to it
  act(ent, target, touching, approach) {
    const { matter } = ent;
    const person = target === matter.deed.culprit;
    if (!touching && !matter.spoken) return approach();
    ent.entState = ENTITY_STATES.IDLE;
    ent.holdX    = true;
    if (person) ent.face(target);
    if (!matter.spoken) {
      matter.spoken = true;
      matter.left   = CONSCIENCE.TALK;
      this[`_${matter.kind}`](ent, matter.deed);
    }
    return true;
  }

  describe(ent) {
    const { matter } = ent;
    if (ent.admiring > 0) return `Admiring ${ent.keepsakes.at(-1)}`;
    if (!matter) return null;
    if (matter.kind === 'weigh') return 'Troubled by something they saw';
    if (ent.focus?.name !== 'CONSCIENCE') return null;
    const { victim, culprit } = matter.deed;
    return {
      mourn:    `Paying respects to ${victim}`,
      confess:  'Has something to confess',
      tell:     'Has something to tell the king',
      comfort:  `Going to comfort ${culprit.name}`,
      confront: `Having a word with ${culprit.name}`,
      blackmail: `Having a quiet word with ${culprit.name}`,
    }[matter.kind];
  }

  // The stocks settle the account, for those who feel they have one
  reform(ent) {
    const owed = this.isTroubled(ent);
    ent.guilt  = 0;
    if (ent.matter?.deed.culprit === ent) ent.matter = null;
    return owed ? 'at peace with it' : null;
  }

  say(ent, words, about = '') {
    ent.murmur = { words: words.replaceAll('NAME', about), ticks: CONSCIENCE.TALK, left: CONSCIENCE.TALK };
  }

  // Have someone see to something, after `wait` ticks
  mean(ent, kind, deed, wait = 0, how = {}) {
    if (ent.matter) return;
    ent.matter = { ...how, kind, deed, wait, left: CONSCIENCE.PATIENCE, goal: this._goal(kind, deed) };
  }

  // ------------------------------------------------------------------ private

  // 'LOG' is a log, and 'LEG_A' somebody's leg
  _nameOf(tool) {
    return this.village.scene.registry.get('config').smartObjDefs[tool]?.called ?? tool.toLowerCase().replace(/_[a-z]$/, '').replaceAll('_', ' ');
  }

  _harm(culprit, ent, tool) {
    const { village, cfg } = this;
    const cold  = this.isCold(culprit);
    const fatal = !ent.isAlive;
    if (!fatal) {
      culprit.guilt = clamp(culprit.guilt + CONSCIENCE.HURT * culprit.conscience);
      if (!cold) this.say(culprit, pick(cfg.words.sorry), ent.name);
      return;
    }
    const deed = {
      culprit, victim: ent.name, victimId: ent.id, child: ent.isChild, parents: ent.parents ?? [],
      tool:  tool ? this._nameOf(tool) : null,
      fight: !!village._threatNear(ent.x, ent.layerIndex),   // there was something to aim at
      drunk: culprit.isDrunk,
      known: culprit.oops === ent,                           // they have blurted it out already
      kin:     this.justice.kinOf(ent),
      saw:     new Set([culprit]),                           // who needs no telling
      tried:   new Set(),                                    // who has been before the king for it
      settled: false,
      place: { layerIndex: ent.layerIndex, x: ent.x, drawnWidth: ent.drawnWidth, isBetweenRows: false, QP: [] },
    };
    if (!deed.known) ent.causeOfDeath ??= `a stray ${deed.tool ?? 'blow'}, and nobody will say whose`;
    // Soldiers get used to it, and do not like that either
    const worn = culprit.calling ? 0.75 ** culprit.deeds.length : 1;
    culprit.deeds.push(deed);
    culprit.guilt = clamp(culprit.guilt + (deed.child ? 1 : CONSCIENCE.DEATH) * (deed.fight ? 0.8 : 1) * worn * culprit.conscience);
    culprit.fret  = CONSCIENCE.PONDER;
    if (cold && !deed.child && Math.random() < cfg.keeps) culprit.keepsakes.push(`${ent.name}'s ${pick(cfg.keepsakes)}`);
    for (const witness of this._onlookers(ent, culprit).slice(0, CONSCIENCE.WITNESSES)) {
      deed.saw.add(witness);
      this.mean(witness, 'weigh', deed, CONSCIENCE.PONDER * rand(0.7, 1.4));
    }
    for (const child of deed.kin) {
      if (child.isChild && this._isNear(child, ent) && Math.random() < (deed.fight ? 0.25 : 0.5)) this.justice.resent(child, culprit, deed);
    }
    if (!deed.known) this.gossip.deny(culprit, deed);
  }

  _isNear(ent, at) {
    return Math.abs(ent.layerIndex - at.layerIndex) <= 1 && Math.abs(ent.x - at.x) < CONSCIENCE.SIGHT * rowScale(at.layerIndex);
  }

  // Grown villagers near enough to see, nearest first
  _onlookers(at, except) {
    return this.village.villagers
      .filter(e => e !== at && e !== except && e.isAlive && !e.isChild && !e.indoors && !e.isDrunk && this._isNear(e, at))
      .sort((a, b) => Math.abs(a.x - at.x) - Math.abs(b.x - at.x));
  }

  _goal(kind, deed) {
    const { clergy, seat } = this.village;
    if (kind === 'mourn') return clergy?.graves.find(g => g.obj.of === deed.victimId)?.obj ?? deed.place;
    if (kind === 'confess' || kind === 'tell') return seat?.building.door ?? null;
    return deed.culprit;
  }

  _ponder(ent) {
    const { matter } = ent;
    if (matter.wait > 0) {
      matter.wait--;
      return;
    }
    if (matter.kind === 'weigh') {
      const { deed } = matter;
      let kind = this._judge(ent, deed);
      ent.matter = null;
      // No use telling a king who gets it wrong
      if (kind === 'tell' && Math.random() > this.justice.trust) kind = null;
      if (deed.kin.includes(ent) && (kind === 'tell' || kind === 'confront')) this.justice.resent(ent, deed.culprit, deed);
      if (kind) this.mean(ent, kind, deed);
      else this._keepQuiet(ent, deed);
      ent.lookAgain();
      return;
    }
    const { culprit } = matter.deed;
    const moot = ['comfort', 'confront', 'blackmail'].includes(matter.kind) && (!culprit.isAlive || culprit.departed);
    if (--matter.left <= 0 || !matter.goal || moot) ent.matter = null;
  }

  // More or less
  _keepQuiet(ent, deed) {
    if (!deed.known && this.village.ale && deed.culprit.isAlive && ent.conscience < CONSCIENCE.GREEDY && Math.random() < 0.6) {
      this.mean(ent, 'blackmail', deed);
      return;
    }
    if (Math.random() < CONSCIENCE.BLABS) this.gossip.start(ent, deed, deed.culprit);
    else ent.guilt = clamp(ent.guilt + CONSCIENCE.SECRET * ent.conscience);   // and now it is theirs to carry
  }

  // What a witness does, knowing how it happened and seeing how the culprit has taken
  // it. Null is to say nothing.
  _judge(ent, deed) {
    const { culprit } = deed;
    if (!culprit.isAlive || this.isCold(ent)) return null;     // they are only wondering what it is worth
    let blame = rand(0.05, 0.8);                               // people differ
    blame += deed.fight ? -0.2 : 0.2;                          // it was meant for a monster
    blame += deed.drunk ? 0.2 : 0;
    blame += deed.child ? 0.2 : 0;
    blame += deed.parents.includes(ent) ? 0.5 : 0;
    blame += 0.2 * (culprit.deeds.length - 1);                 // once is bad luck
    blame += this.isTroubled(culprit) ? -0.2 : 0.2;            // are they even sorry?
    blame -= ent.deeds.length ? 0.2 : 0;                       // it could have been me. It has been me
    blame -= ent.job && ent.job === culprit.job ? 0.15 : 0;    // we stick together
    if (blame > 0.7) return deed.known ? 'confront' : 'tell';
    if (blame > 0.5) return 'confront';
    if (blame > 0.3) return null;
    return 'comfort';
  }

  // Now and then it gets too much
  _fret(ent) {
    if (--ent.fret > 0) return;
    ent.fret = rand(0.3, 0.7) * DAY_TICKS;
    const deed = ent.deeds.at(-1);
    if (ent.guilt > 0.4 && Math.random() < 0.4) this.village.ale?.offer(ent, 2);
    if (!deed) return;
    this.mean(ent, !deed.known && ent.guilt > 0.5 && Math.random() < 0.4 ? 'confess' : 'mourn', deed);
  }

  _mourn(ent, deed) {
    this.say(ent, pick(this.cfg.words.mourn), deed.victim);
    ent.guilt = clamp(ent.guilt - CONSCIENCE.RELIEF);
  }

  _confess(ent, deed) {
    deed.known = true;
    ent.guilt *= 0.5;
    this.say(ent, 'It was me.');
    this.village.feel('grief');
    this.justice.bring({ accused: ent, deed, confessed: true, squeezedBy: ent.squeeze?.by });
  }

  _comfort(ent, { culprit, fight, victim }) {
    this.say(ent, pick(fight ? this.cfg.words.comfort : ['It was an accident, NAME.']), culprit.name);
    if (this.isCold(culprit)) this.say(culprit, pick(this.cfg.words.shrug), victim);
    culprit.guilt = clamp(culprit.guilt - CONSCIENCE.RELIEF * 2);
  }

  _confront(ent, { culprit, victim }) {
    this.say(ent, pick(this.cfg.words.confront), victim);
    if (this.isCold(culprit)) this.say(culprit, pick(this.cfg.words.shrug), victim);
    culprit.guilt = clamp(culprit.guilt + CONSCIENCE.HURT * culprit.conscience);
  }

  // The king gets what they saw, or heard, and what they make of it
  _tell(ent, deed) {
    const { hoard, tale } = ent.matter;
    const accused = tale?.accused ?? deed.culprit;
    this.say(ent, 'Sire, a word.');
    if (hoard) accused.found = true;
    else if (!tale) {
      if (deed.known) return;   // somebody got here first
      deed.known = true;
    }
    this.village.feel(deed.fight && !hoard ? 'grief' : 'fury', 240);
    this.justice.bring({ accuser: ent, accused, deed, hoard, tale });
  }

  // A beer a day, and nobody need ever know
  _blackmail(ent, deed) {
    this.say(ent, pick(this.cfg.words.blackmail), deed.victim);
    deed.culprit.squeeze ??= { by: ent, deed, next: DAY_TICKS / 4 };
  }

  _payUp(ent) {
    const { by, deed } = ent.squeeze;
    if (!by.isAlive || by.departed || deed.known) {
      ent.squeeze = null;
      return;
    }
    if (--ent.squeeze.next > 0) return;
    ent.squeeze.next = DAY_TICKS;
    const { village } = this;
    const { kingdom } = village.scene;
    if (!village.ale || kingdom.get('beer') < 1) {
      ent.squeeze = null;
      this.mean(by, 'tell', deed);   // a deal is a deal
      return;
    }
    kingdom.delta('beer', -1);
    village.ale.offer(by, 2);
    if (!ent.murmur) this.say(ent, pick(this.cfg.words.pay), by.name);
    // Better the stocks than this
    if (!this.isCold(ent) && Math.random() < CONSCIENCE.CRACKS) this.mean(ent, 'confess', deed);
  }

  // No guilt, no grave, and a little something to remember them by
  _beCold(ent) {
    if (ent.admiring > 0) ent.admiring--;
    else if (ent.keepsakes.length && --ent.fret <= 0) this._admire(ent);
    if (ent.squeeze) ent.urge = Math.min(ent.urge, DAY_TICKS);   // that will have to stop
    if (ent.urge > 0) ent.urge--;
    else this._accident(ent);
  }

  _admire(ent) {
    ent.fret     = rand(0.5, 1) * DAY_TICKS;
    ent.admiring = CONSCIENCE.TALK;
    this.say(ent, pick(this.cfg.words.admire));
    const [witness] = this._onlookers(ent, ent).filter(e => !this.isCold(e));
    if (witness && !ent.found && Math.random() < CONSCIENCE.CAUGHT) this.mean(witness, 'tell', ent.deeds.at(-1), CONSCIENCE.TALK, { hoard: true });
  }

  // Arms full, a neighbour close by, and nobody else looking. Never a child.
  _accident(ent) {
    const { carrying } = ent;
    if (!carrying || carrying.gib || carrying.s_type === 'STEIN' || ent.indoors || ent.isBetweenRows || ent.sentence || ent.panic > 0) return;
    if (ent.x < 0 || ent.x > SCREEN.WIDTH) return;
    const [victim, other] = this._onlookers(ent, ent);
    if (!victim || other || victim.layerIndex !== ent.layerIndex || victim.isBetweenRows || victim.calling) return;
    if (ent.squeeze && victim !== ent.squeeze.by) return;
    if (Math.abs(victim.x - ent.x) > CONSCIENCE.THROW * rowScale(ent.layerIndex)) return;
    ent.urge = rand(...this.cfg.accidents) * DAY_TICKS;
    ent.face(victim);
    const thrown = this.village.scene.throwCarried(ent, victim);
    if (thrown) thrown.damage = Math.max(thrown.damage, victim.maxHP);   // it is not as if they slipped
  }
}
