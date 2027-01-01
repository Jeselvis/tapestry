import { DIRECTIONS, ENTITY_STATES, QP, SCREEN, rowScale, rowDepth } from './constants.js';
import { SmartObj } from './Entity.js';
import { throwStats } from './ProjectileSystem.js';

const GRAVITY     = 0.2;
const BOUNCE      = 0.45;
const FADE_TICKS  = 300;
const SCRAP_TICKS = 1500;  // scraps are litter, not food: they go when bloodstains do
const MAX_LOOSE   = 60;    // loose pieces stay until eaten; past this the oldest fade
const YARN_POINTS = 9;
const YARN_LENGTH = 5;     // px between points
const YARN_TICKS  = 420;   // then the yarn has unravelled

const rand = (min, max) => min + Math.random() * (max - min);
const RAD  = Math.PI / 180;

// Dismemberment with paper-puppet physics. Pieces are boxes that tumble, bounce
// and roll on their row, trailing red yarn. Bodies may stand, or walk a few
// steps, before noticing they are dead. Loose pieces that come to rest are food
// for anything that eats corpses, and any piece can be carried off and thrown by
// something strong enough.
//
// Heights (h) are measured up from the row's ground, in front-row pixels.
export class GibSystem {
  constructor(scene, gore) {
    this.scene  = scene;
    this.gore   = gore;
    this.bodies = [];
    this.yarn   = new Map();   // row -> Graphics
  }

  // Take a freshly killed creature apart. Returns false if it has no parts, or
  // if it is to die in one piece this time.
  dismember(ent) {
    const key = `${ent.art}_PARTS`;
    if (this.gore.amount <= 0 || !this.scene.textures.exists(key)) return false;
    const { parts, deaths } = this.scene.textures.get(key).customData;
    const death = this._pickDeath(deaths);
    if (!death) return false;

    ent.dismembered = true;
    const away = ent.hurtFrom || (Math.random() < 0.5 ? 1 : -1);
    const main = death.stands ?? death.walks ?? death.drops;

    const corpse = this._add(ent, key, main, parts[main]);
    corpse.owner = ent;
    if (death.drops) {
      corpse.vh = rand(1, 2.5);
      corpse.vx = away * rand(0.2, 1);
      corpse.spin = away * rand(2, 5);
    } else {
      corpse.mode   = 'upright';
      corpse.ticks  = death.walks ? rand(50, 110) : rand(25, 60);
      corpse.stride = death.walks ? (ent.direction === DIRECTIONS.WEST ? 1 : -1) * rand(0.5, 0.9) : 0;
      corpse.fall   = away;
    }

    for (const name of death.flies) {
      const body = this._add(ent, key, name, parts[name]);
      const loft = name === 'HEAD' || name.startsWith('EYE') ? rand(4.5, 7) : rand(2.5, 5.5);
      body.vh   = loft;
      body.vx   = away * rand(0.4, 3.2) + rand(-0.8, 0.8);
      body.spin = away * rand(5, 16);
      body.bites = parts[name].bites ?? 2;
      body.round = name === 'HEAD' || name === 'SHELL' || name.startsWith('EYE');
      if (parts[name].scrap) {
        body.fading = SCRAP_TICKS;
        body.blood  = null;   // too small to bleed or trail yarn
        body.yarn   = null;
      }
      if (death.explodes) {
        // Outward from the middle of the body, in every direction
        body.vx   = rand(-4.5, 4.5) + away * 0.8;
        body.vh   = rand(2, 8.5);
        body.spin = rand(-22, 22);
      }
    }
    if (death.explodes) this.gore.splash(ent, 40, 2);
    return true;
  }

  // Throw a carried piece. It rides an invisible projectile, then bounces off
  // whatever it hits and can be picked up again.
  hurl(b, thrower, target) {
    const stats = throwStats(b.morsel.bulk);
    b.morsel.hp = 0;   // out of the world until it lands
    b.morsel    = null;
    b.mode      = 'hurled';
    b.spin      = (target.x > thrower.x ? 1 : -1) * 14;
    b.flight    = this.scene._launch(b.name, {
      ...stats, width: b.w, height: b.tall, invisible: true,
    }, thrower, target);
    b.flight.poxy = b.poxy;
    return b.flight;
  }

  tick() {
    for (const b of this.bodies) {
      b.age++;
      if (b.mode === 'hurled')       this._tickHurled(b);
      else if (b.mode === 'upright')      this._tickUpright(b);
      else if (b.mode === 'topple')  this._tickTopple(b);
      else if (b.mode === 'tumble')  this._tickTumble(b);
      else if (b.round)              this._tickKick(b);
      if (b.age < YARN_TICKS) this._tickYarn(b);
      if (!b.owner) this._tickMorsel(b);
    }

    const loose = this.bodies.filter(b => !b.owner && !b.fading && b.mode !== 'carried' && b.mode !== 'hurled');
    for (const b of loose.slice(0, Math.max(0, loose.length - MAX_LOOSE))) b.fading = FADE_TICKS;

    this.bodies = this.bodies.filter(b => {
      // The main piece is the corpse: it lasts as long as the creature's body does
      const gone = b.owner ? b.owner.isGone : b.eaten || (b.fading && --b.fading <= 0);
      if (gone) b.sprite.destroy();
      return !gone;
    });
  }

  render() {
    for (const g of this.yarn.values()) g.clear();
    for (const b of this.bodies) {
      const scale = this._scaleOf(b);
      b.sprite.setPosition(b.x, this._screenY(b, b.h));
      b.sprite.setScale(scale * b.artScale);
      b.sprite.setAngle(b.angle);
      b.sprite.setDepth(rowDepth(b.row + b.rowShift) + (b.mode === 'rest' ? -0.005 : 0.2));
      b.sprite.setAlpha(b.owner?.entState === ENTITY_STATES.DEAD
        ? 0.25 + 0.75 * Math.max(0, b.owner.decayTicks / b.owner.corpseTicks)
        : b.fading ? Math.min(1, b.fading / FADE_TICKS) : 1);
      if (b.age < YARN_TICKS) this._drawYarn(b, scale);
    }
  }

  // ------------------------------------------------------------------ private

  // Weights are percentages; what is left over is an ordinary death.
  // More gore, fewer ordinary deaths.
  _pickDeath(deaths) {
    let roll = Math.random() * 100;
    for (const death of Object.values(deaths)) {
      roll -= death.weight * this.gore.amount;
      if (roll < 0) return death;
    }
    return null;
  }

  _add(ent, texture, frame, part) {
    const artScale = ent.spriteScale * ent.size;
    const flip     = ent.direction === DIRECTIONS.EAST ? -1 : 1;
    const sprite   = this.scene.add.image(0, 0, texture, frame).setFlipX(flip < 0);
    const body = {
      sprite, artScale, flip,
      row:   ent.layerIndex,
      x:     ent.x + ent.drawnWidth / 2 + part.x * artScale * rowScale(ent.layerIndex) * flip,
      h:     part.h * artScale,
      w:     sprite.width  * artScale,
      tall:  sprite.height * artScale,
      joint: { x: part.jx * artScale * flip, y: part.jy * artScale },
      vx: 0, vh: 0, angle: 0, spin: 0, age: 0,
      mode: 'tumble', round: false, owner: null,
      rowShift: 0, flight: null, name: frame, bites: 0, morsel: null, eaten: false, fading: 0,
      blood: ent.blood,
      poxy: ent.poxy,
      of: ent.name ?? null, faction: ent.faction,   // whose it was
      yarn: null,
    };
    if (body.blood !== null) {
      const at = this._jointAt(body);
      body.yarn = Array.from({ length: YARN_POINTS }, () => ({ x: at.x, h: at.h, px: at.x, ph: at.h }));
    }
    this.bodies.push(body);
    return body;
  }

  // Where the stump is now
  _jointAt(b) {
    const cos = Math.cos(b.angle * RAD);
    const sin = Math.sin(b.angle * RAD);
    return {
      x: b.x + (b.joint.x * cos - b.joint.y * sin) * rowScale(b.row),
      h: b.h - (b.joint.x * sin + b.joint.y * cos),
    };
  }

  // Distance from centre to ground when the piece touches it at this angle
  _reach(b) {
    const a = b.angle * RAD;
    return (Math.abs(b.w * Math.sin(a)) + Math.abs(b.tall * Math.cos(a))) / 2;
  }

  _tickTumble(b) {
    b.vh -= GRAVITY;
    b.h  += b.vh;
    b.x  += b.vx * rowScale(b.row);
    b.angle += b.spin;
    if (!b.blown && (b.x < 0 || b.x > SCREEN.WIDTH)) {
      b.x  = Math.min(SCREEN.WIDTH, Math.max(0, b.x));
      b.vx *= -BOUNCE;
    }
    if (b.age % 3 === 0 && b.age < 90) this._drip(b);

    const reach = this._reach(b);
    if (b.h > reach) return;
    b.h = reach;
    if (b.vh < -1.2) {
      this.gore.spurt(b, this._jointAt(b), 3);
      b.vh   = -b.vh * BOUNCE;
      b.vx  *= 0.75;
      b.spin = b.round ? b.vx * 9 : b.spin * 0.5;
      return;
    }
    // Out of bounce: round pieces roll to a stop, the rest flop onto their long side
    b.vh  = 0;
    b.vx *= b.round ? 0.97 : 0.8;
    if (b.round && Math.abs(b.vx) > 0.15) {
      b.spin = b.vx * 9;
      return;
    }
    b.spin = 0;
    const flat = b.round || b.w > b.tall ? 0 : 90;
    const rest = flat + 180 * Math.round((b.angle - flat) / 180);
    b.angle += (rest - b.angle) * 0.2;
    b.h = this._reach(b);
    if (Math.abs(rest - b.angle) < 1) {
      b.angle = rest;
      b.h     = this._reach(b);
      b.mode  = 'rest';
    }
  }

  // Not yet aware of being dead: sways, or wanders off, fountaining
  _tickUpright(b) {
    b.ticks--;
    const at = b.age * 0.35;
    b.angle = Math.sin(at) * 3;
    b.x += b.stride * rowScale(b.row);
    b.h  = b.tall / 2 + (b.stride ? Math.abs(Math.sin(at)) * 3 : 0);
    if (b.x < 0 || b.x > SCREEN.WIDTH) b.stride *= -1;
    if (b.age % 2 === 0) this.gore.spurt(b, this._jointAt(b), 1, 3.5);
    if (b.ticks <= 0) {
      b.mode  = 'topple';
      b.foot  = b.x;
      b.angle = 0;
      b.spin  = 0.6 * b.fall;
    }
  }

  // Falls like a plank, pivoting on its feet. Four-legged bodies are too wide to
  // lie on their end: they roll right over, legs in the air.
  _tickTopple(b) {
    b.spin += 0.05 * b.fall + 0.35 * Math.sin(b.angle * RAD);
    b.angle += b.spin;
    const lying = b.w > b.tall ? 180 : 90;
    const done  = Math.abs(b.angle) >= lying;
    if (done) b.angle = lying * b.fall;
    const a = b.angle * RAD;
    b.x = b.foot + Math.sin(a) * b.tall / 2 * rowScale(b.row);
    b.h = Math.max(this._reach(b), Math.cos(a) * b.tall / 2);
    if (done) {
      b.h    = this._reach(b);
      b.mode = 'rest';
      this.gore.spurt(b, this._jointAt(b), 10, 2.5);
    }
  }

  // Anyone walking into a loose head kicks it
  _tickKick(b) {
    if (b.owner) return;
    for (const ent of this.scene.layers[b.row].entities) {
      if (!ent.isAlive || !ent.velocity || ent.isBetweenRows) continue;
      const toe = ent.x + ent.drawnWidth / 2 + Math.sign(ent.velocity) * ent.drawnWidth * 0.3;
      if (Math.abs(b.x - toe) > 5) continue;
      b.mode = 'tumble';
      b.vx   = Math.sign(ent.velocity) * rand(1.5, 3.5);
      b.vh   = rand(1.5, 3.5);
      b.spin = b.vx * 6;
      return;
    }
  }

  // Once a piece has landed, put an object in the world that follows it, for
  // creatures to eat or pick up
  _tickMorsel(b) {
    if (!b.morsel) {
      if (b.mode !== 'rest' || b.fading) return;
      const def = { QP: b.bites ? [QP.IS_CORPSE] : [], width: Math.max(b.w, b.tall), height: Math.min(b.w, b.tall), hp: b.bites || 1 };
      b.morsel = new SmartObj(b.name === 'HEAD' ? 'HEAD' : 'MORSEL', def, b.row, 0);
      b.morsel.isLitter = true;   // projectiles fly over it
      b.morsel.gib      = b;
      b.morsel.poxy     = b.poxy;
      this.scene.layers[b.row].entities.push(b.morsel);
    }
    if (b.mode === 'carried' && b.morsel.isGone) {
      b.eaten = true;   // carried off the screen
      return;
    }
    const { carrier } = b.morsel;
    if (carrier) {
      b.mode     = 'carried';
      b.angle    = 0;
      b.row      = carrier.layerIndex;
      b.rowShift = carrier.rowProgress * carrier.rowDir;
      b.x        = carrier.x + carrier.drawnWidth * (carrier.direction === DIRECTIONS.WEST ? 1 : 0);
      b.h        = carrier.height * carrier.carryAt;
      return;
    }
    if (b.mode === 'carried') this._letGo(b, 0, 2);
    b.morsel.x = b.x - b.morsel.drawnWidth / 2;
    if (b.fading) b.morsel.hp = 0;
    if (b.morsel.hp < b.bites) {
      b.bites = b.morsel.hp;
      if (!b.fading) this.gore.spurt(b, this._jointAt(b), 4, 2);
    }
    b.eaten = b.morsel.isGone && !b.fading;
  }

  _tickHurled(b) {
    const { flight } = b;
    b.x        = Math.min(SCREEN.WIDTH, Math.max(0, flight.x));
    b.row      = flight.layerIndex;
    b.rowShift = flight.layerProgress * Math.sign(flight.dLayer);
    b.h       += (22 - b.h) * 0.04;
    b.angle   += b.spin;
    if (b.age % 2 === 0) this._drip(b);
    if (!flight.dead) return;
    b.flight = null;
    this.gore.spurt(b, this._jointAt(b), 6, 2.5);
    this._letGo(b, -Math.sign(flight.dx) * rand(0.8, 2.2), rand(2.5, 4.5));
  }

  _letGo(b, vx, vh) {
    b.mode     = 'tumble';
    b.rowShift = 0;
    b.vx       = vx;
    b.vh       = vh;
    b.spin     = vx * 6;
  }

  _drip(b) {
    this.gore.spurt(b, this._jointAt(b), 1, 0.8);
  }

  // Yarn: points that keep their momentum, tied at the stump, a fixed length apart
  _tickYarn(b) {
    if (!b.yarn) return;
    const scale = rowScale(b.row);
    for (const p of b.yarn) {
      const vx = (p.x - p.px) * 0.96;
      const vh = (p.h - p.ph) * 0.96;
      p.px = p.x;
      p.ph = p.h;
      p.x += p.h > 0 ? vx : vx * 0.3;
      p.h  = Math.max(0, p.h + vh - GRAVITY);
    }
    for (let pass = 0; pass < 3; pass++) {
      Object.assign(b.yarn[0], this._jointAt(b));
      for (let i = 1; i < b.yarn.length; i++) {
        const a = b.yarn[i - 1];
        const p = b.yarn[i];
        const dx = (p.x - a.x) / scale;
        const dh = p.h - a.h;
        const d  = Math.hypot(dx, dh);
        if (d <= YARN_LENGTH) continue;
        p.x = a.x + dx / d * YARN_LENGTH * scale;
        p.h = Math.max(0, a.h + dh / d * YARN_LENGTH);
      }
    }
  }

  _drawYarn(b, scale) {
    if (!b.yarn) return;
    if (!this.yarn.has(b.row)) {
      this.yarn.set(b.row, this.scene.add.graphics().setDepth(rowDepth(b.row) + 0.3));
    }
    const g = this.yarn.get(b.row);
    g.lineStyle(2.2 * scale, b.blood, Math.min(1, (YARN_TICKS - b.age) / 60));
    g.beginPath();
    b.yarn.forEach((p, i) => (i ? g.lineTo(p.x, this._screenY(b, p.h)) : g.moveTo(p.x, this._screenY(b, p.h))));
    g.strokePath();
  }

  _screenY(b, h) {
    const { layers } = this.scene;
    const from = layers[b.row].groundY;
    const to   = layers[b.row + Math.sign(b.rowShift)]?.groundY ?? from;
    return from + (to - from) * Math.abs(b.rowShift) - h * this._scaleOf(b);
  }

  // Row scale, blended while between rows
  _scaleOf(b) {
    return rowScale(b.row + b.rowShift);
  }
}
