import { DIRECTIONS, ENTITY_STATES, SCREEN, rowScale } from './constants.js';

const DAY_TICKS = 5400;

// Animal pens. A creature with `herdable` can be led to a building with a `pen`
// by a villager whose job is there, pays off while it stays, and bursts out with
// all the others when something startles them.
export class PenSystem {
  constructor(village) {
    this.village = village;
    this.cooldown = 0;
    this.burning  = false;
  }

  get rules() { return this.village.cfg.pens ?? {}; }

  _all() { return this.village.scene.layers.flatMap(l => l.entities); }

  inside(pen) { return this._all().filter(e => e.penned === pen && e.isAlive); }

  _room(pen) { return pen.pen.holds - this._all().filter(e => e.isAlive && (e.penned === pen || e.led?.post?.building === pen)).length; }

  // Where the herder is headed: the pen if leading something, else the nearest stray
  goal(ent) {
    const pen = ent.post?.building;
    if (!pen?.pen || !pen.isSound) return null;
    if (ent.leading?.isAlive && ent.leading.led === ent) return pen.door;
    ent.leading = null;
    if (this._room(pen) <= 0) return null;
    const far = e => Math.abs(e.x - ent.x) + Math.abs(e.layerIndex - ent.layerIndex) * 120;
    return this._all().filter(e => e.herdable && e.isAlive && !e.penned && !e.led && !(e.bolt > 0) && !(e.loose > 0))
      .sort((a, b) => far(a) - far(b))[0] ?? null;
  }

  // A hand on the animal's neck. It does not always care for that.
  catch(herder, beast) {
    const name = beast.petName ?? 'The beast';
    if (Math.random() < (this.rules.slip ?? 0.3)) {
      beast.bolt      = 150;
      beast.direction = herder.x < beast.x ? DIRECTIONS.WEST : DIRECTIONS.EAST;
      this.village.notify(`${name} has given ${herder.name} the slip!`);
      return;
    }
    beast.led      = herder;
    herder.leading = beast;
  }

  shut(herder) {
    const beast = herder.leading;
    const pen   = herder.post.building;
    herder.leading = null;
    if (!beast?.isAlive) return;
    beast.led        = null;
    beast.penned     = pen;
    beast.layerIndex = pen.layerIndex;
    beast.rowDir     = 0;
    beast.rowProgress = 0;
    this.village.notify(`${beast.petName ?? 'A stray'} is in the ${pen.label.toLowerCase()}.`);
  }

  // Movement for an animal that is not its own master just now. True if handled.
  steer(ent, AISystem) {
    if (ent.loose > 0) ent.loose--;
    if (ent.penned) {
      const pen = ent.penned;
      const min = pen.x + pen.drawnWidth * 0.12;
      const max = pen.x + pen.drawnWidth * 0.86 - ent.drawnWidth;
      if (ent.x < min) { ent.x = min; ent.direction = DIRECTIONS.WEST; }
      if (ent.x > max) { ent.x = Math.max(min, max); ent.direction = DIRECTIONS.EAST; }
      if (Math.random() < 1 / 120) {
        ent.pacing = !ent.pacing;
        if (Math.random() < 0.5) ent.direction = 1 - ent.direction;
      }
      ent.entState = ent.pacing ? ENTITY_STATES.WALK : ENTITY_STATES.IDLE;
      ent.x += ent.velocity * 0.4;
      return true;
    }
    if (ent.led) {
      const herder = ent.led;
      if (!herder.isAlive || herder.leading !== ent) { ent.led = null; return false; }
      if (AISystem.beside(ent, herder, 8)) {
        ent.entState = ENTITY_STATES.IDLE;
      } else {
        AISystem.approach(ent, herder);
        if (ent.wantRow) ent.advanceRow();
        ent.x += ent.velocity * 1.4;
      }
      return true;
    }
    if (ent.bolt > 0) {   // running wild
      ent.bolt--;
      ent.entState = ENTITY_STATES.WALK;
      if (ent.isAt('left'))  ent.direction = DIRECTIONS.WEST;
      if (ent.isAt('right')) ent.direction = DIRECTIONS.EAST;
      ent.x = Math.max(0, Math.min(SCREEN.WIDTH - ent.drawnWidth, ent.x + ent.velocity * 3));
      return true;
    }
    return false;
  }

  // Bad luck from elsewhere: one full pen comes open
  mishap() {
    const pen = this.village.buildings.find(b => b.pen && this.inside(b).length);
    if (pen) this.burst(pen, 'The gate was shut. Everyone is sure of it. The animals are out!');
  }

  burst(pen, why) {
    const out = this.inside(pen);
    if (!out.length) return;
    for (const beast of out) {
      beast.penned    = null;
      beast.bolt      = 240;
      beast.loose     = 900;   // too worked up to be caught again just yet
      beast.direction = Math.random() < 0.5 ? DIRECTIONS.EAST : DIRECTIONS.WEST;
    }
    pen.gateOpen  = 900;
    this.cooldown = 1800;
    this.village.notify(why);
  }

  // Anything alarming going on? Returns the news if so.
  _startle(pens) {
    const { village } = this;
    const fire  = village.buildings.some(b => b.fire > 0);
    const newFire = fire && !this.burning;
    this.burning = fire;
    let arrival = null;
    for (const e of this._all()) {
      if (e.startled || !this.rules.startledBy?.includes(e.s_type)) continue;
      e.startled = true;
      arrival = e;
    }
    if (newFire) return { pens, why: 'Fire! The animals have burst the gate!' };
    if (arrival) return { pens, why: 'Something wicked comes. The animals have burst the gate!' };
    const near = (e, pen, reach) => Math.abs(e.x - (pen.x + pen.drawnWidth / 2)) < reach * rowScale(pen.layerIndex);
    for (const pen of pens) {
      const star = village.villagers.find(e => e.act && near(e, pen, 300));
      if (star && Math.random() < 1 / 900) return { pens: [pen], why: `${star.name}'s performance is too much. The animals are out!` };
      const sot = village.villagers.find(e => e.isDrunk && !e.indoors && near(e, pen, 170));
      if (sot && Math.random() < 1 / 600) return { pens: [pen], why: `${sot.name} had a look at the gate. The animals are out!` };
    }
    return null;
  }

  tick() {
    const pens = this.village.buildings.filter(b => b.pen);
    for (const pen of pens) {
      if (pen.gateOpen > 0) pen.gateOpen--;
      for (const beast of this.inside(pen)) {
        for (const [resource, n] of Object.entries(beast.herdable)) this.village.scene.kingdom.delta(resource, n / DAY_TICKS);
      }
    }
    if (this.cooldown > 0) this.cooldown--;
    const alarm = this._startle(pens);   // always looks, so old news is not news later
    for (const pen of pens) if (!pen.isSound) this.burst(pen, `The ${pen.label.toLowerCase()} is broken. The animals are out!`);
    if (alarm && !this.cooldown) for (const pen of alarm.pens) this.burst(pen, alarm.why);
  }
}
