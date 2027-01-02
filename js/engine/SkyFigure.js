import { LAYERS, SCREEN } from './constants.js';

// Everything behind the first row: a wheel carrying the sun and the moon, opposite
// each other, turning once a day behind a line of hills.
const HILLS_Y   = 189;     // foot of the hills
const HORIZON   = 165;     // height of the wheel's axle, hidden by the hills
const WHEEL     = { X: 480, Y: 68 };
const ART       = 0.5;     // art is drawn at twice game size
const HILL_ART  = 0.6;
const GAP       = 198;     // px from the left of the strip to a treeless stretch, which goes behind the tower
const STARS     = 16;
const TURN_MS   = 220;     // to change expression
const COMET_MS  = 9000;
const GREY_SKY  = 0x98a6ad;   // what rain does to the day
const GREY_WOOL = 0xc3cbd0;   // and to the clouds
const OVERCAST  = 22;         // extra clouds that roll in with the rain

// Time of day, color of the sky
const HUES = [
  [0,    0xe8bf94], [0.07, 0xd6e4de], [0.40, 0xd6e4de], [0.50, 0xdf9a6c],
  [0.58, 0x2c3a58], [0.92, 0x2c3a58], [1,    0xe8bf94],
];

// The sun and moon have faces, and opinions. Anything may call
//   react(mood, { ticks, weight, x })
// with mood 'laugh', 'horror' or 'weep'. A weightier event interrupts a lighter one.
export class SkyFigure {
  constructor(scene) {
    this.scene = scene;
    this.feeling = null;      // { mood, ticks, weight, x }
    this.shown = 'calm';
    this.turning = 1;         // 0 to 1 through a change of face
    this.cometAge = Infinity;

    this.cloth = scene.add.rectangle(0, LAYERS.HUD_OFFSET, SCREEN.WIDTH, HILLS_Y - LAYERS.HUD_OFFSET, HUES[1][1])
      .setOrigin(0, 0).setDepth(0.1);
    this.hasArt = scene.textures.exists('sky_sun_calm');
    if (!this.hasArt) return;

    this.stars = Array.from({ length: STARS }, (_, i) => {
      const x = ((i * 0.618) % 1) * SCREEN.WIDTH;
      const y = LAYERS.HUD_OFFSET + 12 + ((i * 0.377) % 1) * 66;
      return scene.add.image(x, y, 'sky_star').setDepth(0.2);
    });
    this.sun    = scene.add.image(0, 0, 'sky_sun_calm').setDepth(0.4);
    this.moon   = scene.add.image(0, 0, 'sky_moon_calm').setDepth(0.4);
    // Below the horizon they are out of sight, not in front of the village
    const window = scene.make.graphics({ add: false })
      .fillStyle(0xffffff).fillRect(0, LAYERS.HUD_OFFSET, SCREEN.WIDTH, HILLS_Y - LAYERS.HUD_OFFSET);
    const mask = window.createGeometryMask();
    this.sun.setMask(mask);
    this.moon.setMask(mask);
    this.comet  = scene.add.image(0, 0, 'sky_comet').setDepth(0.3).setScale(ART).setVisible(false);
    this.clouds = [['sky_cloud_1', 200, 92, 5], ['sky_cloud_2', 820, 104, 3.2], ['sky_cloud_1', 1100, 82, 4]].map(([key, x, y, speed]) => (
      { x, speed, sprite: scene.add.image(x, y, key).setDepth(0.5).setScale(ART * 0.9) }
    ));
    // More of the same, only seen when it rains
    this.overcast = Array.from({ length: OVERCAST }, (_, i) => {
      const x = ((i * 0.618) % 1) * (SCREEN.WIDTH + 240);
      const y = LAYERS.HUD_OFFSET + 14 + ((i * 0.377) % 1) * 56;
      const sprite = scene.add.image(x - 120, y, `sky_cloud_${i % 2 + 1}`)
        .setDepth(0.5).setScale(ART * (0.6 + 0.45 * ((i * 0.53) % 1))).setFlipX(i % 3 === 0).setTint(GREY_WOOL).setVisible(false);
      return { x, speed: 3 + (i % 4), sprite };
    });

    // Copies side by side, every other one mirrored so the edges meet
    const width = scene.textures.get('sky_hills').getSourceImage().width * HILL_ART;
    const seat  = scene.village?.seat;
    const first = (seat ? seat.x + seat.drawnWidth / 2 : SCREEN.WIDTH / 2) - GAP;
    for (let i = -2; i <= 2; i++) {
      scene.add.image(first + i * width, HILLS_Y, 'sky_hills').setOrigin(0, 1).setScale(HILL_ART).setFlipX(i % 2 !== 0).setDepth(0.6);
    }
  }

  react(mood, { ticks = 200, weight = 1, x = null } = {}) {
    if (this.feeling && this.feeling.weight > weight) return;
    this.feeling = { mood, ticks, weight, x };
  }

  // An omen, as in 1066
  sendComet() {
    this.cometAge = 0;
  }

  tick() {
    if (this.feeling && --this.feeling.ticks <= 0) this.feeling = null;
  }

  render(timeOfDay, delta) {
    const night = Math.max(0, Math.min(1, (0.5 - Math.abs(timeOfDay - 0.75)) * 6 - 1.4));
    // A drizzle greys the sky a little, anything harder than half covers it. Night is night.
    const grey  = Math.min(1, (this.scene.rain?.strength ?? 0) * 2) * (1 - night);
    this.cloth.setFillStyle(this._mix(this._hue(timeOfDay), GREY_SKY, grey));
    if (!this.hasArt) return;
    const now   = this.scene.time.now;

    this._change(delta);
    this._ride(this.sun, 'sun', timeOfDay, now);
    this._ride(this.moon, 'moon', timeOfDay + 0.5, now);

    this.stars.forEach((star, i) => {
      star.setAlpha(night * (0.65 + 0.35 * Math.sin(now / 500 + i * 2)));
      star.setScale(ART * (0.14 + 0.07 * ((i * 0.44) % 1)));
    });
    for (const cloud of this.clouds) {
      this._drift(cloud, delta);
      cloud.sprite.setAlpha(0.9 - 0.45 * night);
    }
    for (const cloud of this.overcast) {
      cloud.sprite.setVisible(grey > 0);
      if (!grey) continue;
      this._drift(cloud, delta);
      cloud.sprite.setAlpha(grey * 0.95);
    }
    this.cometAge += delta;
    const flown = this.cometAge / COMET_MS;
    this.comet.setVisible(flown < 1);
    if (flown < 1) this.comet.setPosition(SCREEN.WIDTH + 80 - flown * (SCREEN.WIDTH + 160), 84 + 26 * flown).setAngle(-4);
  }

  // ------------------------------------------------------------------ private

  // Along with the wind, and round again
  _drift(cloud, delta) {
    const { dir = 1, strength = 0 } = this.scene.wind ?? {};
    const span = SCREEN.WIDTH + 240;
    cloud.x = ((cloud.x + cloud.speed * (strength ? dir * (1 + 14 * strength) : 1) * delta / 1000) % span + span) % span;
    cloud.sprite.setX(cloud.x - 120);
  }

  // Shrink the old face away, and swell into the new one
  _change(delta) {
    const wanted = this.feeling?.mood ?? 'calm';
    if (this.turning < 1) {
      const before = this.turning;
      this.turning = Math.min(1, before + delta / TURN_MS);
      if (before < 0.5 && this.turning >= 0.5) this.shown = this.next;
    } else if (wanted !== this.shown) {
      this.next    = wanted;
      this.turning = 0;
    }
  }

  _ride(sprite, name, turn, now) {
    const angle = turn * Math.PI * 2;
    const { shown, feeling } = this;
    const x = SCREEN.WIDTH / 2 - Math.cos(angle) * WHEEL.X;
    const y = HORIZON - Math.sin(angle) * WHEEL.Y;
    const shake  = shown === 'horror' ? Math.sin(now / 28) * 1.6 : 0;
    const chuckle = shown === 'laugh' ? Math.abs(Math.sin(now / 110)) * -4 : 0;
    const squash = 1 - 0.75 * Math.sin(this.turning * Math.PI);
    const size   = ART * (shown === 'horror' ? 1.12 : 1);

    sprite.setTexture(`sky_${name}_${shown}`);
    sprite.setPosition(x + shake, y + chuckle).setScale(size * squash, size);
    sprite.setAngle(-Math.cos(angle) * 14 + (shown === 'laugh' ? Math.sin(now / 90) * 4 : 0));
    // The moon is in profile: it looks at what happened, or else at the village
    if (name === 'moon') sprite.setFlipX((feeling?.x ?? SCREEN.WIDTH / 2) < x);
  }

  _hue(time) {
    const i = Math.max(1, HUES.findIndex(([at]) => at >= time));
    const [t0, a] = HUES[i - 1];
    const [t1, b] = HUES[i];
    return this._mix(a, b, (time - t0) / (t1 - t0));
  }

  _mix(a, b, t) {
    const mix = shift => Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t) << shift;
    return mix(16) | mix(8) | mix(0);
  }
}
