const DAY_TICKS = 5400;
const RISE      = 1 / 600;   // change in strength per tick, as it sets in or clears

const rand = (min, max) => min + Math.random() * (max - min);

// Rain, from a drizzle to a downpour. Wheat drinks it up, fires and torches hate it.
// Rules only: RainFigure draws it.
export class RainSystem {
  constructor(scene, cfg) {
    this.scene    = scene;
    this.cfg      = cfg;
    this.strength = 0;
    this.peak     = 0;
    this.left     = 0;      // ticks until it starts to clear
    this.next     = cfg.first * DAY_TICKS;
    this.told     = -1;
  }

  get isFalling() { return this.strength > 0 || this.left > 0; }

  // What crop growth is multiplied by
  get growth() { return 1 + this.cfg.grow * this.strength; }

  // How far up the scale it has got
  get stage() { return this.cfg.stages.filter(s => this.strength >= s.from).length - 1; }

  pour(peak = this._pickPeak()) {
    this.peak = peak;
    this.left = rand(...this.cfg.lasts) * DAY_TICKS;
    this.told = -1;
  }

  tick() {
    if (!this.isFalling) {
      if (--this.next <= 0) this.pour();
      return;
    }
    if (this.left > 0) {
      this.left--;
      this.strength = Math.min(this.peak, this.strength + RISE);
      this._announce();
    } else {
      this.strength = Math.max(0, this.strength - RISE);
      if (!this.strength) this._clear();
    }
    if (this.strength > this.cfg.snuffs) this._snuff();
    this._dampen();
  }

  _pickPeak() {
    const { peaks } = this.cfg;
    let roll = Math.random() * peaks.reduce((sum, p) => sum + p.weight, 0);
    return (peaks.find(p => (roll -= p.weight) < 0) ?? peaks[0]).strength;
  }

  _announce() {
    const { stage } = this;
    if (stage <= this.told) return;
    // The first drops are good news
    if (this.told < 0 && this.cfg.welcome) this.scene.kingdom.delta('morale', this.cfg.welcome);
    this.told = stage;
    const { says, mood } = this.cfg.stages[stage];
    if (says) this.scene.village?.notify(says);
    if (mood) this.scene.sky?.react(mood, { ticks: 240, weight: 2 });
  }

  // Nobody enjoys a soaking: heavy rain wears at morale, more the harder it falls
  _dampen() {
    const { dreary, gloom = 0 } = this.cfg;
    if (gloom && this.strength > dreary) this.scene.kingdom.delta('morale', -gloom * this.strength / DAY_TICKS);
  }

  _clear() {
    this.next = rand(...this.cfg.every) * DAY_TICKS;
    this.scene.village?.notify(this.cfg.over);
  }

  // Torches go out and stay out; anything alight soon stops
  _snuff() {
    for (const layer of this.scene.layers) {
      for (const ent of layer.entities) {
        if (ent.indoors) continue;
        if (ent.burning > 0 && Math.random() < 1 / 60) ent.burning = 0;
        if (ent.torch && Math.random() < 1 / 60) ent.torch = false;
        if (ent.villager && !ent.torch) ent.torchWait = Math.max(ent.torchWait ?? 0, 60);
      }
    }
  }
}
