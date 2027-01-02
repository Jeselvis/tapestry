export class EventSystem {
  constructor(kingdom, eventDefs = [], outcomes = {}) {
    this.kingdom            = kingdom;
    this.eventDefs          = eventDefs;
    this.outcomes           = outcomes;
    this.pendingEvents      = [];
    this.daysSinceLastEvent = 0;
    this.minDaysBetween     = 2;
    this._listeners         = [];
    this._spawnListeners    = [];
    this._choiceListeners   = [];
  }

  tick(dayFraction) {
    this.daysSinceLastEvent += dayFraction;
    if (this.daysSinceLastEvent < this.minDaysBetween) return;

    const eligible    = this.eventDefs.filter(e => e.trigger(this.kingdom));
    const totalWeight = eligible.reduce((sum, e) => sum + e.weight, 0);
    if (!eligible.length || Math.random() * totalWeight > 1.2) return;

    let cumulative = 0;
    const roll = Math.random() * totalWeight;
    for (const event of eligible) {
      cumulative += event.weight;
      if (roll <= cumulative) {
        this._fire(event);
        this.daysSinceLastEvent = 0;
        return;
      }
    }
  }

  resolveChoice(eventId, choiceIndex) {
    // As it was announced, which may not be as it was written
    const def = this.pendingEvents.find(e => e.id === eventId) ?? this.eventDefs.find(e => e.id === eventId);
    if (!def) return;
    let choice = def.choices[choiceIndex];
    if (!choice) return;
    if (!this.kingdom.spend(choice.cost)) {
      choice = def.choices[def.unpaid];
      if (!choice || !this.kingdom.spend(choice.cost)) {   // nothing comes of it, but it is over
        this.pendingEvents = this.pendingEvents.filter(e => e.id !== eventId);
        return;
      }
    }
    this.outcomes[choice.outcome]?.(this.kingdom);
    this._emitSpawns(choice.spawn);
    this._choiceListeners.forEach(cb => cb({ event: def, choice }));
    this.pendingEvents = this.pendingEvents.filter(e => e.id !== eventId);
  }

  onEvent(cb) {
    this._listeners.push(cb);
    return () => { this._listeners = this._listeners.filter(l => l !== cb); };
  }

  onSpawn(cb) {
    this._spawnListeners.push(cb);
    return () => { this._spawnListeners = this._spawnListeners.filter(l => l !== cb); };
  }

  onChoice(cb) {
    this._choiceListeners.push(cb);
    return () => { this._choiceListeners = this._choiceListeners.filter(l => l !== cb); };
  }

  // Show an event now, because something has happened rather than by chance. `details`
  // replace parts of it, such as its `description`.
  announce(eventId, details = {}) {
    const def = this.eventDefs.find(e => e.id === eventId);
    if (def) this._fire({ ...def, ...details });
  }

  // A list, or a function of the kingdom that returns one
  _emitSpawns(spawns = []) {
    if (typeof spawns === 'function') spawns = spawns(this.kingdom);
    spawns.forEach(s => this._spawnListeners.forEach(cb => cb(s)));
  }

  _fire(eventDef) {
    if (this.pendingEvents.find(e => e.id === eventDef.id)) return;
    this.pendingEvents.push({ ...eventDef });
    this._emitSpawns(eventDef.spawn);
    this._listeners.forEach(cb => cb(eventDef));
  }
}
