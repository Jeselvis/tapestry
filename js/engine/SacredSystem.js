import { ENTITY_STATES, SCREEN } from './constants.js';

const DAY_TICKS = 5400;

// A beast that is more than it looks. It visits now and then, and nobody sees it as prey
// or foe unless the king says so, except drunk soldiers, who must be told one by one.
// Killing it brings no announcement, only worse luck: for some days each misfortune has
// an extra chance a day to strike, and each killing raises that chance.
//
// cfg: { type, event: id of the scroll shown when it comes, first, every: [min, max] days,
//        rows, company: { type, chance }, hunters: callings that carry spears,
//        chase: ticks with hunters close behind before it will leave by the nearest edge,
//        lost: what is said if a hunt ends without a kill,
//        favour: how much faster crops grow while it is safe here,
//        feast: resources for killing it, spare, offer: resources each choice brings,
//        wrath: { first, step, most: chance a day, days, hush: what is said at the kill } }
//
// The event's choices carry `order`: 'spare', 'hunt' or 'offer'.
export class SacredSystem {
  constructor(village, cfg) {
    this.village = village;
    this.cfg     = cfg;
    this.beast   = null;
    this.order   = null;
    this.kills   = 0;
    this.wrath   = 0;      // ticks of bad luck left
    this.next    = cfg.first * DAY_TICKS;
    village.scene.eventSystem.onChoice(({ choice }) => { if (choice.order) this.decree(choice.order); });
  }

  // Chance a day, on top of the usual, for each misfortune
  get malice() {
    const { first, step, most } = this.cfg.wrath;
    return this.wrath > 0 ? Math.min(most, first + step * (this.kills - 1)) : 0;
  }

  tick() {
    if (this.wrath > 0) this._misfortune();
    if (this.beast) this._watch();
    else if (this.village.villagers.length && --this.next <= 0) this.arrive();   // not to an empty village
  }

  arrive() {
    const { scene } = this.village;
    const { type, rows, company, event } = this.cfg;
    const row  = rows[Math.floor(Math.random() * rows.length)];
    const side = Math.random() < 0.5 ? -1 : 1;
    this.beast = scene.enterFromEdge(type, row, side);
    if (!this.beast) return;
    this.beast.attracted = true;   // takes no monster's place
    this.order = null;
    if (company && Math.random() < company.chance) {
      const friend = scene.enterFromEdge(company.type, row, -side);
      if (friend) friend.attracted = true;
    }
    scene.eventSystem.announce(event);
  }

  // The king has spoken
  decree(order) {
    if (!this.beast) return;
    this.order = order;
    const { kingdom } = this.village.scene;
    for (const ent of this.village.villagers) ent.heeds = false;
    for (const [res, n] of Object.entries(this.cfg[order] ?? {})) kingdom.delta(res, n);
    if (order === 'hunt' && !this.village.villagers.some(e => this._armed(e))) {
      this.village.notify('There is nobody with a spear to hunt him.');
    }
    if (order === 'offer') {
      this.wrath = Math.floor(this.wrath / 2);   // some of it is forgiven
      const priest = this.village.villagers.find(e => this.village.jobs[e.job]?.clergy);
      if (priest) this.village.notify(`${priest.name} the priest is appalled. Cabbages, for a DEER?`);
    }
  }

  // Is this one after it, whatever the king said?
  hunts(ent) {
    if (!this.beast?.isAlive || !this.order || ent.heeds || !this._armed(ent)) return false;
    return this.order === 'hunt' || ent.isDrunk;
  }

  goalFor(ent) { return this.hunts(ent) ? this.beast : null; }

  // The king leans over the wall and shouts at one of them
  forbid(ent) {
    if (!this.hunts(ent)) return;
    ent.heeds = true;
    ent.lookAgain();
    this.village.notify(`${ent.name} has put down his spear.`);
  }

  // Nearest of those hunting it, if close enough to worry about
  hunterNear(reach) {
    const { beast } = this;
    const far = e => Math.abs(e.x - beast.x) + Math.abs(e.layerIndex - beast.layerIndex) * 80;
    return this.village.villagers.filter(e => this.hunts(e) && far(e) < reach).sort((a, b) => far(a) - far(b))[0] ?? null;
  }

  describe(ent) {
    return this.hunts(ent) ? (this.order === 'hunt' ? 'Hunting the stag' : 'Drunk, and after the stag!') : null;
  }

  // ------------------------------------------------------------------ private

  _armed(ent) { return this.cfg.hunters.includes(ent.calling) && !ent.sentence; }

  _watch() {
    const { beast, village } = this;
    if (beast.isAlive) {
      if (!beast.departed) {
        if (this.order && !this.hunterNear(SCREEN.WIDTH)) this._favour();
        this._flee();
        for (const ent of village.villagers) {
          if (ent.sotted || this.order === 'hunt' || !this.hunts(ent)) continue;
          ent.sotted = true;
          village.notify(`${ent.name} is drunk, and going after the stag! Stop him!`);
        }
        return;
      }
      if (this.order === 'hunt' && this.cfg.lost) village.notify(this.cfg.lost);
    } else if (!beast.avenged) {
      beast.avenged = true;
      // Only the village answers for it. Monsters know better, and stray shots are nobody's
      if (village.villagers.some(e => e.id === beast.memory.src)) this._slain();
      return;
    } else if (beast.entState !== ENTITY_STATES.DEAD) return;
    beast.departed = true;   // he leaves no body
    this._leave();
  }

  // Hunted long enough, it stops doubling back at the edge and is off into the trees
  _flee() {
    const { beast } = this;
    if (!this.cfg.chase || !this.hunterNear(260)) return;
    beast.hunted = (beast.hunted ?? 0) + 1;
    if (beast.hunted >= this.cfg.chase && (beast.isAt('left') || beast.isAt('right'))) beast.departed = true;
  }

  _leave() {
    const [min, max] = this.cfg.every;
    this.beast = null;
    this.order = null;
    this.next  = (min + Math.random() * (max - min)) * DAY_TICKS;
    for (const ent of this.village.villagers) ent.sotted = ent.heeds = false;
  }

  _favour() {
    for (const building of this.village.buildings) {
      for (const plot of building.plots) if (plot.isGrowing) plot.grow(this.cfg.favour / building.crop.growTicks);
    }
  }

  _slain() {
    const { village, cfg } = this;
    this.kills++;
    this.wrath = cfg.wrath.days * DAY_TICKS;
    for (const [res, n] of Object.entries(cfg.feast)) village.scene.kingdom.delta(res, n);
    village.notify('Venison for everyone!');
    village.notify(cfg.wrath.hush);
    village.scene.sky?.react('weep', { ticks: 400, weight: 5, x: this.beast.x });
  }

  // Nothing says why. It just keeps happening.
  _misfortune() {
    const { village } = this;
    const chance = this.malice / DAY_TICKS;
    this.wrath--;
    if (Math.random() < chance) village.fire?.mishap();
    if (Math.random() < chance) village.pens?.mishap();
    if (Math.random() < chance) village.scene.hastenWanderer();
    if (Math.random() < chance) this._wilt();
  }

  _wilt() {
    const plots = this.village.buildings.flatMap(b => b.plots).filter(p => p.growth !== null);
    const plot  = plots[Math.floor(Math.random() * plots.length)];
    if (!plot) return;
    plot.growth = null;
    this.village.notify(`The ${plot.building.crop.label} has withered overnight.`);
  }
}
