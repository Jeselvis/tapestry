import { SCREEN, PALETTE, rowDepth } from './constants.js';

// Art is drawn at twice game size. Measured in art pixels:
const ART       = 0.5;
const WAIST     = 312;    // height of his waist above the ground, just behind the battlements
const POLE_X    = 41;     // flagpole from the tower's left side
const SHOULDER  = { x: 0.675, y: 0.742 };   // on the body, as fractions of its size
const ARM_PIVOT = { x: 0.108, y: 0.556 };   // the same joint on the arm
// Where his spine is on each pose, as a fraction of its width
const AXIS      = { body: 0.469, gloat: 0.5, grief: 0.5, up: 0.428, wave: 0.449, fury: 0.45, cower: 0.473 };
const HEAD      = 118;    // his mouth, above the waist

const AT_REST   = Math.PI * 0.6;    // arm hanging, out of sight behind the wall
// Pointing lower than OVER_WALL brings the arm in front of the wall, and higher than
// BEHIND_WALL puts it back. The gap stops it flickering between the two.
const OVER_WALL   = 0.5;
const BEHIND_WALL = 0.38;
const FLAIL     = 11;               // ticks per wave of the arms
const FALL_MS   = 2600;
const SUNK      = 0.8;              // share of the tower lost when it falls

// The king on top of his tower. He points at whatever the player is choosing, and
// lets everyone know how he feels about the news. Drawing only: what happens to the
// tower is up to VillageSystem.
export class KingFigure {
  constructor(scene, village, building) {
    this.scene    = scene;
    this.village  = village;
    this.building = building;
    this.facing   = 1;         // 1 right, -1 left
    this.angle    = AT_REST;   // of the arm: 0 level, positive down
    this.armSide  = 1;         // side the arm was last drawn on
    this.overWall = false;
    this.fallen   = 0;         // 0 standing, 1 down
    this.tower    = building.sprite;
    this.depth    = this.tower.depth;

    const row   = scene.layers[building.layerIndex];
    this.ground = row.groundY;
    this.unit   = row.scale * ART;
    this.centre = building.x + building.drawnWidth / 2;

    this.hasArt = scene.textures.exists('king_body');
    if (!this.hasArt) return;
    const piece = (key, ox, oy, depth) => scene.add.image(0, 0, key).setOrigin(ox, oy).setDepth(this.depth + depth);
    this.flag = piece('king_flag', 0.92, 1, -0.004);
    this.arm  = piece('king_arm', ARM_PIVOT.x, ARM_PIVOT.y, -0.003);
    this.body = piece('king_body', AXIS.body, 1, -0.002);
    this.dust = scene.add.graphics().setDepth(rowDepth(building.layerIndex) + 0.5);
  }

  render() {
    const { seat, _clock: clock } = this.village;
    const wobble = this.fallen > 0 ? 3 : seat.sinceHit < 14 ? 2 * (1 - seat.sinceHit / 14) : 0;
    const shake  = wobble * Math.sin((clock + this.fallen * 400) * 1.7);
    const lost   = this.fallen * SUNK * this.building.height * 2 * this.unit;
    this._placeTower(shake, lost);
    if (!this.hasArt) {
      this._speakFrom(this.centre, this.ground - this.building.height * this.unit * 2);
      return;
    }

    const target = this._pointsAt();
    const pose   = this._pose(clock);
    if (target)                             this.facing = target.x >= this.centre ? 1 : -1;
    else if (seat.underAttack)              this.facing = seat.hitFrom;

    const bounce = { gloat: 1.5, fury: 2, up: 3, wave: 3 }[pose] ?? 0;
    const x      = this.centre + shake;
    const waist  = this.ground - WAIST * this.unit + lost + bounce * Math.sin(clock * 0.35);
    this.body.setTexture(`king_${pose}`).setOrigin(AXIS[pose], 1);
    this.body.setPosition(x, waist).setScale(this.unit * this.facing, this.unit);
    this.flag.setPosition(this.building.x + POLE_X * this.unit + shake, this.ground - this.building.height * 2 * this.unit + lost + 3)
      .setScale(this.unit * (1 + 0.06 * Math.sin(this.scene.time.now / 260)), this.unit);

    this._aimArm(pose === 'body' ? target : null, x, waist);
    this.arm.setVisible(pose === 'body' && this.angle < AT_REST - 0.05);
    this._speakFrom(x, waist - HEAD * this.unit);
  }

  // Bring the tower down a little further. Returns true once it is all over.
  fall(delta) {
    this.fallen = Math.min(1, this.fallen + delta / FALL_MS);
    if (this.dust) {
      const g = this.dust.clear();
      for (let i = 0; i < 16; i++) {
        const age = (this.fallen * 3 + i * 0.37) % 1;
        const px  = this.centre + (((i * 0.618) % 1) - 0.5) * this.building.drawnWidth * (1.3 + age);
        g.fillStyle(i % 2 ? PALETTE.parchmentDim : 0xb9a888, 0.8 * (1 - age) * Math.min(1, (1 - this.fallen) * 6));
        g.fillCircle(px, this.ground - age * 26, 5 + age * 11);
      }
    }
    return this.fallen === 1;
  }

  // ------------------------------------------------------------------ private

  _placeTower(shake, lost) {
    const { tower } = this;
    tower.setPosition(this.building.x + shake, this.ground + lost);
    // What has sunk stays hidden below the ground
    if (lost > 0) tower.setCrop?.(0, 0, tower.width, tower.height - lost / tower.scaleY);
  }

  // What the player is choosing: a spot, a building on the scroll, or a villager
  _pointsAt() {
    const { village, scene } = this;
    const pointer = scene.input.activePointer;
    if (village.placing) return pointer;
    if (village.fallen || village.seat.underAttack) return null;
    if (village.pondering) return pointer;
    const ent = village.selected;
    return ent ? { x: ent.x + ent.drawnWidth / 2, y: ent.sprite.y - ent.height * scene.layers[ent.layerIndex].scale / 2 } : null;
  }

  _pose(clock) {
    const { village } = this;
    const { seat }    = village;
    const flailing    = Math.floor(clock / FLAIL) % 2 ? 'up' : 'wave';
    if (village.fallen)  return 'up';
    if (village.placing) return 'body';
    if (seat.underAttack) {
      const beat = clock % 240;
      if (seat.hp < seat.maxHP * 0.3) return beat < 110 ? 'cower' : flailing;
      return beat < 160 ? flailing : 'fury';
    }
    if (village.pondering || village.selected) return 'body';
    return village.mood?.name ?? 'body';
  }

  _aimArm(target, x, waist) {
    const art = this.body;
    const sx  = x + (SHOULDER.x - AXIS.body) * art.width * this.unit * this.facing;
    const sy  = waist - (1 - SHOULDER.y) * art.height * this.unit;
    const aim = target ? Math.atan2(target.y - sy, Math.max(1, (target.x - sx) * this.facing)) : AT_REST;
    const wasOver = this.overWall;
    this.overWall = !!target && aim > (wasOver ? BEHIND_WALL : OVER_WALL);
    // Swing there, unless that would sweep the arm across the front of him: when he
    // turns round, or brings it over the wall from out of sight
    const turned  = this.armSide !== this.facing;
    const emerges = this.overWall && !wasOver && !this.arm.visible;
    this.angle    = target && (turned || emerges) ? aim : this.angle + (aim - this.angle) * 0.25;
    this.armSide  = this.facing;
    this.arm.setPosition(sx, sy).setScale(this.unit * this.facing, this.unit).setRotation(this.angle * this.facing);
    this.arm.setDepth(this.depth + (this.overWall ? 0.001 : -0.003));
  }

  // Where his speech ribbon starts
  _speakFrom(x, y) {
    this.village.seat.mouth = { x: Math.max(0, Math.min(SCREEN.WIDTH, x)), y, facing: this.facing };
  }
}
