const CAP      = 6;     // loads a building will hold for its craftsman
const NOTICED  = 3;     // cheats before the king works out who
const FRESH    = 900;   // ticks the sign hangs out after a new batch

// Craftsmen who turn what is delivered into something better, and are not above
// cheating. A job with a `craft` is one:
//   { takes, ticks, plain,                what they work on, how long, and what a load is
//                                         worth with nobody at the craft
//     makes | yields,                     goods to carry off, or resources added at once
//     wind: { calm, gust, furl },         pace in still air, what wind adds, when to stop
//     sample, stake, spark,               chance of a pint, a sign to hang out, chance of fire
//     cheat: { chance, says, skim | worth | yields } }
export class TradeSystem {
  constructor(village) {
    this.village = village;
  }

  // Whoever works a craft at this building, if anybody
  craftsman(building) {
    return building.workers.find(w => w?.isAlive && this.village.jobs[w.job]?.craft) ?? null;
  }

  // A load has arrived. True if it is put by to be worked on.
  take(building, obj) {
    const worker = this.craftsman(building);
    const craft  = worker && this.village.jobs[worker.job].craft;
    if (!craft || craft.takes !== obj.s_type || building.stock >= CAP) return false;
    // No use making what nobody is there to finish
    if (craft.makes && this._wanted(craft.makes) && !this.village.buildings.some(b => b.isSound
      && b.accepts?.includes(craft.makes) && this.craftsman(b))) return false;
    building.stock++;
    building.takes = craft.takes;
    building.plain = craft.plain;
    return true;
  }

  work(ent) {
    const { craft } = this.village.jobs[ent.job];
    const { building } = ent.post;
    const pace = this._pace(ent, craft);
    if (!building.stock || !pace) {
      ent.entState = 'IDLE';
      ent.holdX    = true;
      return;
    }
    ent.entState = 'WORKING';
    if (ent.isDrunk && this.village._clock % 2) return;
    if ((ent.workDone += pace) < craft.ticks) return;
    ent.workDone = 0;
    building.stock--;
    building.bustle = 1;
    this._finish(ent, craft, building);
  }

  progress(ent) {
    const craft = this.village.jobs[ent.job]?.craft;
    return craft ? ent.workDone / craft.ticks : null;
  }

  describe(ent) {
    const craft = this.village.jobs[ent.job]?.craft;
    if (!craft || ent.carrying || !ent.post?.building.isSound) return null;
    if (ent.focus?.name !== 'WORK') return null;
    if (craft.wind && this._pace(ent, craft) === 0) return 'Too windy to turn the sails';
    if (ent.entState === 'WORKING') return `Working at the ${ent.post.building.label.toLowerCase()}`;
    return ent.post.building.stock ? null : `Waiting for ${craft.takes === 'GRAIN' ? 'wheat' : craft.takes.toLowerCase()}`;
  }

  // The stocks cure this too
  reform(ent) {
    const caught = ent.caught;
    ent.crook = ent.caught = false;
    ent.cheats = 0;
    return caught ? 'honest again' : null;
  }

  tick() {
    for (const building of this.village.buildings) {
      if (building.fresh > 0) building.fresh--;
      // Nobody left to work it: it goes as it would have without them
      if (!building.stock || this.craftsman(building)) continue;
      for (; building.stock > 0; building.stock--) this._gain(building.plain);
    }
  }

  // ------------------------------------------------------------------ private

  _wanted(type) {
    return this.village.belongsAtMill({ s_type: type });
  }

  _gain(amounts = {}) {
    for (const [resource, amount] of Object.entries(amounts)) this.village.scene.kingdom.delta(resource, amount);
  }

  _pace(ent, craft) {
    let pace = (this.village.spirits?.pace ?? 1) * this.village.practised(ent, 'pace');
    const wind = craft.wind && this.village.scene.wind;
    if (wind) pace *= wind.force > craft.wind.furl ? 0 : craft.wind.calm + craft.wind.gust * wind.force;
    return pace;
  }

  _finish(ent, craft, building) {
    const { village } = this;
    const { scene } = village;
    const cheat = ent.crook && Math.random() < craft.cheat?.chance ? craft.cheat : null;
    if (cheat) this._cheated(ent, cheat);

    if (craft.yields) {
      this._gain(cheat?.yields ?? craft.yields);
      building.fresh = FRESH;
      building.stake = craft.stake ?? null;
      if (village.ale) {
        village.ale.fetch();
        if (Math.random() < (craft.sample ?? 0)) village.ale.offer(ent, 1);
      }
    } else if (!cheat?.skim) {
      const goods = scene.spawnAt(craft.makes, ent.layerIndex, ent.x);
      if (goods) {
        if (cheat?.worth) goods.worth = cheat.worth;
        ent.pickUp(goods);
      }
    }

    if (craft.spark && Math.random() < craft.spark) {
      village.fire?.ignite(building, `The oven has set the ${building.label.toLowerCase()} on fire!`);
    }
  }

  _cheated(ent, cheat) {
    ent.cheats = (ent.cheats ?? 0) + 1;
    if (ent.caught || ent.cheats < NOTICED) return;
    ent.caught = true;
    this.village.notify(cheat.says.replace('NAME', ent.name));
    this.village.feel('fury', 240);
  }
}
