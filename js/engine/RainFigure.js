import { LAYERS, SCREEN, rowScale, rowDepth } from './constants.js';

const DROPS    = 260;
const SPLASHES = 30;
const BLUE     = 0x41688c;
const GREY     = 0x34465c;

// Slanting blue threads, little splashes, and a dull wash over the cloth. Drawing only.
export class RainFigure {
  constructor(scene, rain) {
    this.scene = scene;
    this.rain  = rain;
    const top = LAYERS.HUD_OFFSET;
    this.wash  = scene.add.rectangle(0, top, SCREEN.WIDTH, SCREEN.HEIGHT - top, GREY)
      .setOrigin(0).setDepth(rowDepth(LAYERS.COUNT) - 0.012).setVisible(false);
    this.lines = scene.add.graphics().setDepth(rowDepth(LAYERS.COUNT) - 0.011);
    this.drops = Array.from({ length: DROPS }, () => ({
      x: Math.random() * SCREEN.WIDTH, y: Math.random(), speed: 0.8 + Math.random() * 0.5,
    }));
    this.splashes = Array.from({ length: SPLASHES }, (_, i) => this._splash(i / SPLASHES));
  }

  _splash(age) {
    const rows = LAYERS.COUNT - LAYERS.GAMEPLAY_START;
    return { x: Math.random() * SCREEN.WIDTH, row: LAYERS.GAMEPLAY_START + Math.floor(Math.random() * rows), age };
  }

  render(delta) {
    const { strength } = this.rain;
    this.lines.clear();
    this.wash.setVisible(strength > 0).setAlpha(strength * 0.14);
    if (!strength) return;
    const step  = delta / 1000;
    const top   = LAYERS.HUD_OFFSET;
    const tall  = SCREEN.HEIGHT - top;
    const wind  = this.scene.wind;
    const slant = 0.18 + (wind ? wind.dir * wind.force * 0.9 : 0);
    const long  = 12 + 16 * strength;

    this.lines.lineStyle(1.6, BLUE, 0.3 + 0.4 * strength);
    const count = Math.ceil(DROPS * strength);
    for (let i = 0; i < count; i++) {
      const d = this.drops[i];
      const fall = (500 + 300 * strength) * d.speed * step;
      d.y += fall / tall;
      d.x = (d.x + fall * slant + SCREEN.WIDTH) % SCREEN.WIDTH;
      if (d.y > 1) { d.y -= 1; d.x = Math.random() * SCREEN.WIDTH; }
      const y = top + d.y * (tall - long);
      this.lines.lineBetween(d.x, y, d.x + long * slant, y + long);
    }

    this.lines.lineStyle(1.4, BLUE, 0.6);
    const splashes = Math.ceil(SPLASHES * strength);
    for (let i = 0; i < splashes; i++) {
      let s = this.splashes[i];
      s.age += step * 3;
      if (s.age > 1) s = this.splashes[i] = this._splash(0);
      const scale = rowScale(s.row);
      const y = this.scene.layers[s.row].groundY;
      const r = (3 + 6 * s.age) * scale;
      for (const side of [-1, 1]) this.lines.lineBetween(s.x + side * r * 0.4, y - 1, s.x + side * r, y - r * 0.8 * (1 - s.age));
    }
  }
}
