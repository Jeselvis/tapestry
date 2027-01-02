import { AISystem } from './AISystem.js';
import { ENTITY_STATES, FIRE, LAYERS, rowScale } from './constants.js';

const DAY_TICKS = 5400;

// Night, torches, and what comes of carrying them past thatch.
//
// A building's `burns` is how readily it catches: 0 never, 1 like timber. `fire` is
// how fierce a blaze is, 0 to 1, and `char` how much of the building it has eaten.
// Put out in time it is left `broken`, no use to anyone until mended. At a `char` of 1
// it is gone, and the ground is free to build on.
//
// cfg: { spark: fires a day from nowhere, torch: { wood: per torch per night, pass:
//        chance per building passed, drunk: times that for a drunk, thrown: chance
//        per building a thrown one passes }, mend: share of the price }
export class FireSystem {
  constructor(village, cfg) {
    this.village = village;
    this.cfg     = cfg;
    this.dark    = 0;       // 0 day, 1 night
    this.curfew  = false;
  }

  get isNight() { return this.dark > 0.5; }
  get blazes()  { return this.village.buildings.filter(b => b.fire > 0); }

  tick(timeOfDay) {
    this.dark = Math.max(0, Math.min(1, (timeOfDay - FIRE.DUSK) / FIRE.FADE, (1 - timeOfDay) / FIRE.FADE));
    if (Math.random() < this.cfg.spark / DAY_TICKS) this._spark();
    for (const building of this.blazes) this._burn(building);
    const fighting = this.blazes.length > 0;
    for (const { entities } of this.village.scene.layers) {
      for (const ent of entities) {
        if (ent.burning > 0) this._sear(ent);
        // Nothing left to throw it on, or nobody left to throw it
        if (ent.bucket && !(fighting && ent.isAlive)) {
          ent.bucket  = false;
          ent.dousing = 0;
        }
      }
    }
    for (const ent of this.village.villagers) this._carryTorch(ent);
    this._watchTorches();
  }

  // ------------------------------------------------------------------ seeing

  // How far someone sees now: { reach: share of their sight, rows }
  sightOf(ent) {
    if (!ent.villager || !this.isNight || ent.torch || this._isLit(ent)) return { reach: 1, rows: ent.rowSight };
    return { reach: FIRE.DARK_SIGHT, rows: 0 };
  }

  // ------------------------------------------------------------------ catching

  // How readily a building would catch now. A field is only as dry as its wheat.
  tinder(building) {
    if (building.fire > 0 || building.broken) return 0;
    const wet = 1 - 0.8 * (this.village.scene.rain?.strength ?? 0);   // sodden things catch badly
    if (!building.crop) return building.burns * wet;
    const dry = building.plots.map(p => (p.growth === null ? 0 : p.growth < 1 ? 0.4 * p.growth : 1));
    return wet * building.burns * dry.reduce((a, b) => a + b, 0) / dry.length;
  }

  ignite(building, news = `The ${building.label.toLowerCase()} is on fire!`) {
    if (!this.tinder(building)) return false;
    const { village } = this;
    building.fire = FIRE.START;
    village.notify(news);
    village.scene.sky?.react('horror', { ticks: 200, weight: 3, x: building.x });
    village.evacuate(building);
    village.clergy?.blameFire();
    for (const ent of village.villagers) if (!ent.indoors) ent.lookAgain();
    return true;
  }

  // Set someone alight. They run, and anything they run past may catch. Never children.
  kindle(ent) {
    if (!ent.isAlive || ent.isChild || ent.indoors || ent.burning > 0) return false;
    ent.burning = FIRE.BURN;
    ent.bucket  = false;
    if (ent.name) this.village.notify(`${ent.name} is on fire!`);
    return true;
  }

  // Hit by a torch: whatever can burn does. Stone, ore and the like have `burns: 0`.
  strikeAlight(ent) {
    if (ent.e_type !== 'SmartObj') this.kindle(ent);
    else if (ent.burns > 0) ent.burning = FIRE.BURN;
  }

  // ------------------------------------------------------------------ torches

  mayThrow(ent, target) {
    return ent.torch && !target.burning && Math.abs(target.x - ent.x) < FIRE.THROW * rowScale(ent.layerIndex);
  }

  throwTorch(ent, target) {
    ent.torch     = false;
    ent.torchWait = FIRE.RELIGHT;
    const proj = this.village.scene._launch('TORCH', { speed: 4.5, damage: 1, width: 14, height: 14, invisible: true }, ent, target);
    proj.torch  = true;
    proj.flown  = 0;
    proj.passed = new Set();
    return proj;
  }

  // ------------------------------------------------------------------ putting it out

  // Where DOUSE sends someone: to the well for water, then to the nearest blaze. With
  // no well they go straight there and beat at it.
  goalFor(ent) {
    if (!ent.villager || ent.isChild || ent.sentence || ent.leaving || ent.burning > 0) return null;
    const blaze = this._nearest(ent, this.blazes);
    if (!blaze) return null;
    const well = !ent.bucket && this._nearest(ent, this.village.buildings.filter(b => b.water));
    return well ? well.door : blaze.around[ent.uid % blaze.around.length];
  }

  // One tick of filling a bucket, emptying it, or flapping at the flames
  douse(ent, { building }) {
    ent.entState = ENTITY_STATES.WORK;
    ent.holdX    = true;
    if (ent.carrying) ent.drop();
    if (++ent.dousing < (building.water ? FIRE.FILL : FIRE.POUR)) return;
    ent.dousing = 0;
    if (building.water) {
      ent.bucket = true;
      ent.lookAgain();
      return;
    }
    const beer = ent.isDrunk;
    if (beer && ent.bucket) this.village.notify(`${ent.name} has thrown beer on the fire. It did not help.`);
    building.fire -= beer ? -FIRE.BEER : ent.bucket ? FIRE.BUCKET : FIRE.BEAT;
    building.splash = 20;
    ent.bucket = false;
    ent.lookAgain();
    if (building.fire <= 0) this._quench(building);
  }

  // ------------------------------------------------------------------ mending

  mendCost(building) {
    const { cost } = this.village.cfg.buildings[building.type];
    return Object.fromEntries(Object.entries(cost ?? {}).map(([res, n]) => [res, Math.ceil(n * this.cfg.mend)]));
  }

  canMend(building) {
    return building.broken && this.village.scene.kingdom.canAfford(this.mendCost(building));
  }

  mend(building) {
    if (!this.canMend(building) || !this.village.scene.kingdom.spend(this.mendCost(building))) return false;
    building.broken = false;
    building.char   = 0;
    this.village.notify(`The ${building.label.toLowerCase()} is as good as new.`);
    return true;
  }

  // ------------------------------------------------------------------ curfew

  // Told to be indoors now? Not while there is a fire to fight.
  isKeptIn(ent) {
    return ((this.curfew && this.isNight) || this.village.sheltering > 0) && !ent.isChild && !ent.calling && !ent.sentence && !ent.leaving && !ent.devout && !ent.holding
      && !ent.post?.building.family && !this.blazes.length;
  }

  describe(ent) {
    if (ent.burning > 0) return 'On fire!';
    if (ent.focus?.name === 'DOUSE') return ent.bucket ? 'Bringing water!' : ent.focus.target.building.water ? 'Fetching water!' : 'Fighting the fire!';
    if (ent.indoors && ent.abed) return this.village.sheltering > 0 ? 'Hiding at home' : 'Home for the curfew';
    return null;
  }

  // Bad luck from elsewhere
  mishap() { this._spark(); }

  // ------------------------------------------------------------------ private

  // Somewhere, a candle falls over
  _spark() {
    const { buildings } = this.village;
    let roll = Math.random() * buildings.reduce((sum, b) => sum + this.tinder(b), 0);
    const unlucky = buildings.find(b => (roll -= this.tinder(b)) < 0);
    if (unlucky) this.ignite(unlucky);
  }

  _burn(building) {
    building.fire  = Math.min(1, building.fire + 1 / FIRE.GROW);
    building.char += building.fire / FIRE.DEVOUR;
    if (building.splash > 0) building.splash--;
    const { rain } = this.village.scene;
    if (rain?.strength) {
      building.fire -= rain.strength / rain.cfg.quench;
      if (building.fire <= 0) {
        this._quench(building);
        return;
      }
    }
    if (building.fire > 0.3) for (const plot of building.plots) plot.growth = null;
    if (building.char >= 1) {
      this._lose(building);
      return;
    }
    for (const other of this.village.buildings) {
      const near = this._nearness(building, other);
      if (near > 0 && Math.random() < FIRE.SPREAD * building.fire * near * this.tinder(other) * (this.village.scene.wind?.fan(building, other) ?? 1)) {
        this.ignite(other, `The fire has spread to the ${other.label.toLowerCase()}!`);
      }
    }
  }

  // 1 side by side, 0 out of reach
  _nearness(a, b) {
    const rows = Math.abs(a.layerIndex - b.layerIndex);
    if (a === b || rows > 1) return 0;
    const gap = Math.max(0, b.x - a.x - a.drawnWidth, a.x - b.x - b.drawnWidth) / rowScale(a.layerIndex);
    return Math.max(0, 1 - (gap + rows * FIRE.ROW_GAP) / FIRE.LEAP);
  }

  _quench(building) {
    building.fire   = 0;
    building.broken = true;
    this.village.notify(`The fire is out. The ${building.label.toLowerCase()} needs mending.`);
    this.village.feel('gloat');
  }

  _lose(building) {
    const { village } = this;
    building.fire = 0;
    village.notify(`The ${building.label.toLowerCase()} has burned to the ground!`);
    village.scene.kingdom.delta('morale', -FIRE.GRIEF);
    village.feel('grief');
    village.razeBuilding(building);
  }

  // One tick of being on fire
  _sear(ent) {
    if (ent.e_type === 'SmartObj') {
      if (--ent.burning <= 0) ent.hp = 0;
      if (ent.carrier) this.kindle(ent.carrier);
      else this._pass(ent, FIRE.HUMAN_TORCH, b => `The ${b.label.toLowerCase()} has caught fire from something burning beside it!`);
      return;
    }
    if (!ent.isAlive) {
      ent.burning = 0;
      return;
    }
    ent.burning--;
    ent.panic = Math.max(ent.panic, 2);
    if (ent.burning % FIRE.HURT_EVERY === 0) {
      ent.takeDamage(FIRE.HURT);
      if (!ent.isAlive) ent.causeOfDeath = 'fire';
    }
    this._pass(ent, FIRE.HUMAN_TORCH, b => `${ent.name ?? `A burning ${ent.s_type.toLowerCase()}`} has set the ${b.label.toLowerCase()} alight!`);
  }

  // Lit at dusk by anyone out of doors, for as long as there is wood
  _carryTorch(ent) {
    if (ent.torchWait > 0) ent.torchWait--;
    if (ent.abed && !this.isKeptIn(ent)) {
      ent.abed = false;
      ent.indoors = null;
    }
    if (!this.isNight || ent.isChild || ent.indoors || ent.locked) {
      ent.torch = false;
      if (!this.isNight) ent.torchPaid = false;
      return;
    }
    if (!ent.torch && !(ent.torchWait > 0)) {
      const { kingdom } = this.village.scene;
      const { wood } = this.cfg.torch;
      if (!ent.torchPaid && kingdom.get('wood') < wood) return;
      if (!ent.torchPaid) kingdom.delta('wood', -wood);
      ent.torchPaid = true;
      ent.torch     = true;
    }
    if (!ent.torch) return;
    const { pass, drunk } = this.cfg.torch;
    this._pass(ent, pass * (ent.isDrunk ? drunk : 1), b => `${ent.name}'s torch has set the ${b.label.toLowerCase()} ablaze!`);
  }

  // Roll once for each building someone comes alongside
  _pass(ent, chance, news) {
    if (ent.isBetweenRows) return;
    const beside = this.village.buildings.find(b => b.layerIndex === ent.layerIndex && AISystem.collision(ent, b)) ?? null;
    if (beside === ent.alongside) return;
    ent.alongside = beside;
    if (beside && Math.random() < chance * this.tinder(beside)) this.ignite(beside, news(beside));
  }

  // Thrown torches may light whatever they fly past, and always light what they land on
  _watchTorches() {
    for (const proj of this.village.scene.projectiles) {
      if (!proj.torch || proj.dead) continue;
      proj.flown += Math.abs(proj.dx);
      const landed = proj.flown > FIRE.RANGE;
      if (landed) proj.dead = true;
      for (const b of this.village.buildings) {
        if (b.layerIndex !== proj.layerIndex || proj.x < b.x || proj.x > b.x + b.drawnWidth) continue;
        if (!landed && proj.passed.has(b)) continue;
        proj.passed.add(b);
        if (landed || Math.random() < this.cfg.torch.thrown * this.tinder(b)) {
          this.ignite(b, `${proj.owner.name ?? 'Someone'}'s flying torch has set the ${b.label.toLowerCase()} ablaze!`);
        }
      }
    }
  }

  // Someone else's torch or a burning building close by is light enough
  _isLit(ent) {
    const near = (x, row) => Math.abs(row - ent.layerIndex) <= 1 && Math.abs(x - ent.x) < FIRE.GLOW * rowScale(ent.layerIndex);
    return this.blazes.some(b => near(b.x + b.drawnWidth / 2, b.layerIndex))
      || this.village.villagers.some(v => v.torch && near(v.x, v.layerIndex));
  }

  _nearest(ent, buildings) {
    const far = b => Math.abs(b.door.x - ent.x) + Math.abs(b.layerIndex - ent.layerIndex) * LAYERS.ROW_REACH;
    return buildings.reduce((best, b) => (!best || far(b) < far(best) ? b : best), null);
  }
}
