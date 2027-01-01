import { LAYERS, SCREEN, rowScale, rowDepth } from './constants.js';

const ART_H   = 230;              // px tall the heads are drawn
const SIZE    = [58, 112];        // px tall in the sky, in a breeze and in a gale
const FACES   = ['asleep', 'puffing', 'straining', 'furious'];
const THREADS = 16;
const SLATE   = 0x5f7f9c;

// The wind: a cloud with a face, at the edge it blows from, and threads of breath
// across the cloth. Drawing only: WindSystem decides what it does.
export class WindFigure {
  constructor(scene, wind) {
    this.scene = scene;
    this.wind  = wind;
    this.shown = 0;             // 0 off the cloth, 1 fully in
    this.swell = 0;
    this.lines = scene.add.graphics().setDepth(rowDepth(LAYERS.COUNT) - 0.01);
    this.threads = Array.from({ length: THREADS }, (_, i) => ({
      x: Math.random() * SCREEN.WIDTH, row: LAYERS.GAMEPLAY_START + i % (LAYERS.COUNT - LAYERS.GAMEPLAY_START),
      up: 15 + Math.random() * 60, long: 50 + Math.random() * 60, turn: Math.random() * 6,
    }));
    if (scene.textures.exists('sky_wind_asleep')) this.head = scene.add.image(0, 0, 'sky_wind_asleep').setDepth(0.65).setVisible(false);
  }

  render(delta) {
    const { wind } = this;
    const step = delta / 1000;
    const goal = wind.strength > 0.02 && wind.left + wind.strength * 1200 > 90 ? 1 : 0;
    this.shown += Math.max(-step / 1.5, Math.min(step / 1.5, goal - this.shown));
    this.swell += (wind.gust - this.swell) * Math.min(1, step * 8);
    this.lines.clear();
    if (this.shown > 0) this._drawHead();
    else this.head?.setVisible(false);
    if (wind.strength > 0.05) this._drawThreads(step);
  }

  _drawHead() {
    const { head, wind, scene } = this;
    if (!head) return;
    const { dir, strength } = wind;
    const face  = `sky_wind_${FACES[Math.max(0, wind.stage)]}`;
    if (head.texture.key !== face && scene.textures.exists(face)) head.setTexture(face);
    const scale = (SIZE[0] + (SIZE[1] - SIZE[0]) * strength) / ART_H;
    const wide  = head.width * scale;
    const ease  = this.shown * this.shown * (3 - 2 * this.shown);
    const edge  = -wide / 2 + ease * (wide + 8);
    const shake = wind.stage >= 2 ? Math.sin(scene.time.now / 30) * this.swell * wind.stage * 0.5 : 0;
    const x     = dir > 0 ? edge : SCREEN.WIDTH - edge;
    const y     = LAYERS.HUD_OFFSET + 6 + head.height * scale / 2 + Math.sin(scene.time.now / 900) * 2;
    head.setVisible(true).setFlipX(dir < 0).setPosition(x + shake - dir * this.swell * 4, y)
      .setScale(scale * (1 + 0.05 * this.swell), scale * (1 + 0.09 * this.swell));
    // Breath from his lips, longer as he blows
    const mouth = x + dir * wide * 0.47;
    const reach = (14 + 60 * strength) * (0.25 + 0.75 * this.swell);
    for (const [drop, share] of [[-5, 0.8], [1, 1], [7, 0.7]]) {
      this._thread(mouth, y + head.height * scale * 0.06 + drop * scale * 2, reach * share, 1.6, scene.time.now / 200 + drop, 0.9 * ease, dir);
    }
  }

  _drawThreads(step) {
    const { wind, threads } = this;
    const speed = wind.dir * (60 + 620 * wind.force);
    for (const t of threads) {
      const scale = rowScale(t.row);
      const span  = SCREEN.WIDTH + 300;
      t.x = ((t.x + 150 + speed * scale * step) % span + span) % span - 150;
      const alpha = Math.min(0.65, wind.strength * (0.12 + 0.75 * this.swell));
      const y = this.scene.layers[t.row].groundY - t.up * scale;
      this._thread(t.x, y, t.long * scale * (0.6 + wind.strength), 1.8 * scale, t.turn + t.x / 70, alpha, wind.dir);
    }
  }

  // A wavy stitch ending in a curl, like the clouds
  _thread(x, y, long, width, phase, alpha, dir) {
    const g = this.lines.lineStyle(width, SLATE, alpha);
    const curl = Math.min(7, long * 0.14);
    g.beginPath();
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const px = x + dir * long * t, py = y + Math.sin(phase + t * 4) * 3 * (1 - t);
      if (i) g.lineTo(px, py); else g.moveTo(px, py);
    }
    for (let i = 1; i <= 14; i++) {
      const a = i / 14 * Math.PI * 1.7;
      const r = curl * (1 - 0.5 * i / 14);
      g.lineTo(x + dir * (long + Math.sin(a) * r), y - curl + Math.cos(a) * r);
    }
    g.strokePath();
  }
}
