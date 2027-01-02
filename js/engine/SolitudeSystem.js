import { QP } from './constants.js';

const DAY_TICKS = 5400;
const BORED     = 1500;   // ticks a monster hangs about with nobody left to eat

// What becomes of a king with no subjects. He talks to himself for a while, then a family
// turns up at the gate. They want promises, or money. Once he has used up his promises
// it is money or nothing, and the price goes up every time. If he cannot pay, or sends
// them away, that is the end of him.
//
// cfg: { days: how long he is alone, mutters: said one after another meanwhile, event: the
//        scroll, whose choices carry `solitude`: 'terms', 'pay' or 'refuse', again: its
//        description once promises no longer work, pay: label for the paying choice (GOLD
//        is the price), price, bring: { terms, pay } how many come, mercy: { days, beer }
//        what terms cost him, larder, spirits: least food and morale they start with, over }
export class SolitudeSystem {
  constructor(village, cfg) {
    this.village = village;
    this.cfg     = cfg;
    this.ticks   = 0;       // how long he has been alone
    this.rescues = 0;
    this.truce   = 0;       // ticks he has promised to keep people out of the stocks
    this.over    = false;
    village.scene.eventSystem.onChoice(({ choice }) => { if (choice.solitude) this.decide(choice.solitude); });
  }

  get price() { return this.cfg.price * 2 ** this.rescues; }

  tick() {
    const { village, cfg } = this;
    const { scene } = village;
    if (this.truce > 0 && --this.truce === 0) village.notify(cfg.truceOver);
    if (this.over) return this._end();
    if (village.villagers.length) {
      this.ticks = 0;
      return;
    }
    const wait = cfg.days * DAY_TICKS;
    const gap  = wait / (cfg.mutters.length + 1);
    this.ticks++;
    scene.eventSystem.daysSinceLastEvent = 0;   // no one to bring him news
    scene.holdWanderers(DAY_TICKS / 2);
    this._bore();
    if (this.ticks < wait && this.ticks % Math.round(gap) === 0) {
      const line = cfg.mutters[Math.round(this.ticks / gap) - 1];
      if (line) village.notify(line);
    }
    if (this.ticks >= wait && !scene.eventSystem.pendingEvents.length) this._offer();
  }

  decide(answer) {
    const { village, cfg } = this;
    const { kingdom } = village.scene;
    if (answer === 'refuse') {
      this.over = true;
      return;
    }
    if (answer === 'terms') {
      this.truce = cfg.mercy.days * DAY_TICKS;
      kingdom.delta('beer', -kingdom.get('beer') * cfg.mercy.beer);
      village.notify(cfg.sorry);
    }
    this.rescues++;
    this.ticks = 0;
    kingdom.set('food',   Math.max(cfg.larder,  kingdom.get('food')));
    kingdom.set('morale', Math.max(cfg.spirits, kingdom.get('morale')));
    kingdom.delta('population', cfg.bring[answer]);
  }

  // ------------------------------------------------------------------ private

  _offer() {
    const { cfg, price, rescues } = this;
    const { eventSystem, kingdom } = this.village.scene;
    const open = {
      terms:  rescues === 0,
      pay:    kingdom.canAfford({ gold: price }),
      refuse: true,
    };
    if (!open.terms && !open.pay) {
      this.over = true;
      return;
    }
    const choices = eventSystem.eventDefs.find(e => e.id === cfg.event).choices
      .filter(c => open[c.solitude])
      .map(c => (c.solitude === 'pay' ? { ...c, label: cfg.pay.replace('GOLD', price), cost: { gold: price } } : c));
    eventSystem.announce(cfg.event, { choices, ...(rescues && { description: cfg.again }) });
  }

  // Monsters with nobody to eat do not stay for the conversation
  _bore() {
    for (const { entities } of this.village.scene.layers) {
      for (const ent of entities) {
        if (!ent.isAlive || ent.home || ent.faction === 'village' || ent.livestock || !ent.QP.includes(QP.IS_DANGEROUS)) continue;
        if (!ent.stays || ent.stays > BORED) ent.stays = BORED;
      }
    }
  }

  _end() {
    const { scene } = this.village;
    if (scene.defeated) return;
    scene.defeated = true;
    scene.scene.get('HUDScene').showDefeat(this.cfg.over);
  }
}
