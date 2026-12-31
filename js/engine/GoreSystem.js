import { rowScale, rowDepth } from './constants.js';
import { GibSystem } from './GibSystem.js';

const TEXTURE     = 'gore_thread';
const GRAVITY     = 0.22;
const STAIN_TICKS = 1500;  // how long a landed thread stays in the cloth
const FADE_TICKS  = 300;
const MAX_THREADS = 500;   // oldest go first
const POOL_TICKS  = 120;   // time for a pool to stitch itself under a corpse

const rand = (min, max) => min + Math.random() * (max - min);

// Blood as loose wool: threads fly from a wound, land, and stay stitched into
// the cloth on that row. Sizes and speeds are for the front row and shrink with
// perspective.
export class GoreSystem {
  // amount: 0 turns gore off, 1 is normal, 2 is a bad day at Hastings
  constructor(scene, amount = 1) {
    this.scene   = scene;
    this.amount  = amount;
    this.threads = [];
    this.pools   = [];
    this.gibs    = new GibSystem(scene, this);
    if (amount > 0) this._makeTexture();
  }

  // Spot fresh wounds and new deaths since the last tick
  watch(entities) {
    if (this.amount <= 0) return;
    for (const ent of entities) {
      if (ent.wounds === undefined || ent.wounds === ent.shownWounds) continue;
      const fresh = ent.wounds - (ent.shownWounds ?? 0);
      ent.shownWounds = ent.wounds;
      if (fresh <= 0 || ent.blood === null) continue;

      const died = !ent.isAlive && !ent.hasBledOut;
      if (died) {
        ent.hasBledOut = true;
        this.splash(ent, 26);
        this.pools.push({ ent, ticks: 0 });
        this.gibs.dismember(ent);
        // Heaven enjoys a monster coming apart
        if (ent.dismembered && ent.faction !== 'village') this.scene.sky?.react('laugh', { ticks: 150, x: ent.x });
      } else {
        this.splash(ent, ent.isAlive ? Math.min(16, 5 + fresh * 3) : 4);
      }
    }
  }

  // force above 1 sprays both ways and higher
  splash(ent, count, force = 1) {
    const scale  = rowScale(ent.layerIndex);
    const corpse = !ent.isAlive && ent.hasBledOut && count < 10;
    const height = ent.height * (corpse ? 0.15 : 0.6);
    for (let i = 0; i < count * this.amount; i++) {
      this._add({
        x:   ent.x + ent.drawnWidth * rand(0.35, 0.65),
        h:   height * rand(0.8, 1.2),
        vx:  (ent.hurtFrom || (Math.random() < 0.5 ? 1 : -1)) * (force > 1 ? rand(-2, 2) * force : rand(-0.6, 3.2)) * scale,
        vh:  rand(0.5, corpse ? 2 : 4) * force,
        row: ent.layerIndex,
        color: ent.blood,
      });
    }
  }

  // Beer rather than blood
  foam(ent) {
    if (this.amount <= 0) return;
    const { x, drawnWidth, height, layerIndex, hurtFrom } = ent;
    for (const blood of [0xd9a441, 0xf6efdc]) {
      this.splash({ x, drawnWidth, height, layerIndex, hurtFrom, blood, isAlive: true }, 7);
    }
  }

  // Threads from a point on a loose piece
  spurt(body, at, count, force = 1.5) {
    if (body.blood === null) return;
    for (let i = 0; i < count * this.amount; i++) {
      this._add({
        x: at.x, h: Math.max(0.1, at.h), row: body.row, color: body.blood,
        vx: body.vx * 0.5 + rand(-0.7, 0.7) * force * 0.6,
        vh: rand(0.3, 1) * force,
      });
    }
  }

  tick() {
    this.gibs.tick();
    for (const pool of this.pools) {
      pool.ticks++;
      if (pool.ticks % Math.max(1, Math.round(5 / this.amount)) !== 0) continue;
      const { ent } = pool;
      const spread = 0.3 + 0.7 * pool.ticks / POOL_TICKS;
      this._add({
        x:   ent.x + ent.drawnWidth * (0.5 + rand(-0.8, 0.8) * spread),
        h: 0, vx: 0, vh: 0, row: ent.layerIndex, color: ent.blood,
      });
    }
    this.pools = this.pools.filter(p => p.ticks < POOL_TICKS);

    for (const t of this.threads) {
      if (t.landed) {
        t.age++;
        continue;
      }
      t.x  += t.vx;
      t.h  += t.vh;
      t.vh -= GRAVITY;
      t.angle += t.spin;
      if (t.h <= 0) this._land(t);
    }

    const excess = this.threads.length - MAX_THREADS;
    this.threads = this.threads.filter((t, i) => {
      if (i >= excess && t.age < STAIN_TICKS) return true;
      t.sprite.destroy();
      return false;
    });
  }

  render() {
    this.gibs.render();
    for (const t of this.threads) {
      const scale  = rowScale(t.row);
      const ground = this.scene.layers[t.row].groundY;
      t.sprite.setPosition(t.x, ground - t.h * scale + t.offset * scale);
      t.sprite.setScale(scale * t.length, scale * 0.75);
      t.sprite.setAngle(t.angle);
      // In the air: in front of its row. In the cloth: behind everyone on it.
      t.sprite.setDepth(rowDepth(t.row) + (t.landed ? -0.01 : 0.4));
      t.sprite.setAlpha(Math.min(1, (STAIN_TICKS - t.age) / FADE_TICKS));
    }
  }

  // ------------------------------------------------------------------ private

  _add({ x, h, vx, vh, row, color }) {
    const shade  = Phaser.Display.Color.IntegerToColor(color).darken(Math.floor(rand(0, 25))).color;
    const thread = {
      x, h, vx, vh, row,
      angle:  rand(0, 180),
      spin:   rand(-14, 14),
      length: rand(0.35, 0.95),
      offset: 0,
      age:    0,
      landed: false,
      sprite: this.scene.add.image(x, 0, TEXTURE).setTint(shade),
    };
    this.threads.push(thread);
    if (h <= 0) this._land(thread);
  }

  // Lie flat, like a laid stitch
  _land(thread) {
    thread.h      = 0;
    thread.landed = true;
    thread.angle  = rand(-12, 12);
    thread.offset = rand(-3, 7);
  }

  // One strand of wool, pale so it takes the tint, darker at the edge and twists
  _makeTexture() {
    if (this.scene.textures.exists(TEXTURE)) return;
    const g = this.scene.make.graphics({ add: false });
    g.fillStyle(0x8c8c8c).fillRoundedRect(0, 0, 13, 3, 1);
    g.fillStyle(0xffffff).fillRect(1, 0, 11, 2);
    g.fillStyle(0xc4c4c4);
    for (let x = 3; x < 11; x += 3) g.fillRect(x, 0, 1, 2);
    g.generateTexture(TEXTURE, 13, 3);
    g.destroy();
  }
}
