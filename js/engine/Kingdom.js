export class Kingdom {
  constructor(defaults = {}) {
    this.resources  = { ...defaults };
    this._listeners = [];
  }

  get(resource) {
    return this.resources[resource] ?? 0;
  }

  delta(resource, amount) {
    const prev = this.resources[resource] ?? 0;
    this.resources[resource] = Math.max(0, prev + amount);
    if (this.resources[resource] !== prev) {
      this._emit(resource, this.resources[resource]);
    }
  }

  set(resource, value) {
    this.resources[resource] = Math.max(0, value);
    this._emit(resource, this.resources[resource]);
  }

  canAfford(costs) {
    return Object.entries(costs).every(([res, amt]) => this.get(res) >= amt);
  }

  spend(costs) {
    if (!this.canAfford(costs)) return false;
    Object.entries(costs).forEach(([res, amt]) => this.delta(res, -amt));
    return true;
  }

  // Called each game tick — override per game for custom drain/income logic
  onTick(dayFraction) {
    this.delta('food', -(this.resources.population * 0.015 * dayFraction));

    if (this.resources.food <= 0) {
      this.delta('morale',     -3   * dayFraction);
      this.delta('population', -0.5 * dayFraction);
    }

    this.delta('gold', this.resources.population * 0.005 * dayFraction);

    this.resources.morale = Math.min(100, this.resources.morale ?? 0);
  }

  onChange(cb) {
    this._listeners.push(cb);
    return () => { this._listeners = this._listeners.filter(l => l !== cb); };
  }

  _emit(resource, value) {
    this._listeners.forEach(cb => cb(resource, value));
  }
}
