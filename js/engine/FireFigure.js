import { DIRECTIONS, FIRE, LAYERS, PALETTE, SCREEN, STITCH, rowDepth } from './constants.js';

const SHRINK  = 2;        // the dark is drawn at half size: it has no detail to lose
const NIGHT   = 0x131b33;
const GLOOM   = 0.66;     // how dark the darkest night is
const LIGHT   = 128;      // px radius of the light texture
const SOOT    = 0x7a675a;
const SCORCH_MS = 60000;

// Draws night, light, flames, torches, buckets and burnt ground
export class FireFigure {
  constructor(scene, village) {
    this.scene    = scene;
    this.village  = village;
    this.scorched = [];   // { x, y, w, left }
    // One sheet per row, in front of everyone on it
    this.sheets = scene.layers.map((_, row) => scene.add.graphics().setDepth(rowDepth(row) + 0.4));
    this.ground = scene.add.graphics().setDepth(rowDepth(LAYERS.GAMEPLAY_START) - 0.5);

    if (!scene.textures.exists('light')) {
      const canvas = scene.textures.createCanvas('light', LIGHT * 2, LIGHT * 2);
      const ctx    = canvas.getContext();
      const fade   = ctx.createRadialGradient(LIGHT, LIGHT, 0, LIGHT, LIGHT, LIGHT);
      fade.addColorStop(0, 'rgba(255,255,255,1)');
      fade.addColorStop(0.45, 'rgba(255,255,255,0.8)');
      fade.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, LIGHT * 2, LIGHT * 2);
      canvas.refresh();
    }
    this.lamps = [];   // one per light, made as needed
    this.night = scene.add.renderTexture(0, LAYERS.HUD_OFFSET, SCREEN.WIDTH / SHRINK, (SCREEN.HEIGHT - LAYERS.HUD_OFFSET) / SHRINK)
      .setOrigin(0, 0).setScale(SHRINK).setDepth(rowDepth(LAYERS.COUNT) - 0.05).setVisible(false);
    this.night.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
  }

  // Leave a black patch where a building stood
  scorch(building) {
    const { groundY } = this.scene.layers[building.layerIndex];
    this.scorched.push({ x: building.x + building.drawnWidth / 2, y: groundY, w: building.drawnWidth, left: SCORCH_MS });
  }

  render(delta) {
    const { scene, village } = this;
    const { fire } = village;
    const now    = scene.time.now;
    const lights = [];   // [x, y, radius]
    for (const sheet of this.sheets) sheet.clear();
    this._drawScorches(delta);

    for (const b of village.buildings) {
      this._soot(b);
      if (!(b.fire > 0)) continue;
      const { groundY, scale } = scene.layers[b.layerIndex];
      const g      = this.sheets[b.layerIndex];
      const tall   = (b.crop ? 55 : Math.min(b.height, 120)) * scale * (0.35 + 0.65 * b.fire);
      const count  = Math.max(3, Math.round(b.drawnWidth / 20));
      const base   = b.crop ? groundY : groundY - b.height * scale * 0.12;
      for (let i = 0; i < count; i++) {
        const x    = b.x + b.drawnWidth * (i + 0.5) / count;
        const lick = 0.7 + 0.3 * Math.sin(now / 110 + i * 2.3) + 0.15 * Math.sin(now / 47 + i);
        this._flame(g, x, base, 15 * scale + 8 * b.fire, tall * lick * (i % 2 ? 0.75 : 1), now / 160 + i);
      }
      if (b.splash > 0) {
        g.fillStyle(0x6f93a5, b.splash / 20);
        for (let i = 0; i < 6; i++) g.fillCircle(b.x + b.drawnWidth * (i + 0.5) / 6, base - tall * 0.5 - (20 - b.splash) * (i % 3), 3 * scale);
      }
      lights.push([b.x + b.drawnWidth / 2, groundY - tall / 2, (150 + b.drawnWidth) * (0.6 + 0.5 * b.fire)]);
    }

    for (const { entities } of scene.layers) {
      for (const ent of entities) {
        if (ent.glow && ent.isAlive && ent.sprite) lights.push([ent.x + ent.drawnWidth / 2, ent.sprite.y - ent.height * scene.layers[ent.layerIndex].scale / 2, ent.glow * scene.layers[ent.layerIndex].scale]);
        if (!(ent.burning > 0 || ent.torch || ent.bucket) || ent.indoors || !ent.sprite) continue;
        const { scale } = scene.layers[ent.layerIndex];
        const g     = this.sheets[ent.layerIndex];
        const w     = ent.width * scale;
        const h     = ent.height * scale;
        const right = ent.direction === DIRECTIONS.WEST;
        if (ent.burning > 0) {
          for (let i = 0; i < 3; i++) this._flame(g, ent.x + w * (0.2 + 0.3 * i), ent.sprite.y - h * 0.15, 13 * scale, h * (0.75 + 0.25 * Math.sin(now / 90 + i * 2)), now / 120 + i);
          lights.push([ent.x + w / 2, ent.sprite.y - h / 2, 150 * scale]);
        }
        if (ent.torch) {
          const hand = { x: ent.x + w * (right ? 0.95 : 0.05), y: ent.sprite.y - h * 0.48 };
          const tip  = { x: hand.x + (right ? 5 : -5) * scale, y: hand.y - 20 * scale };
          g.lineStyle(5 * scale, STITCH.navy, 1).lineBetween(hand.x, hand.y + 5 * scale, tip.x, tip.y);
          g.lineStyle(2.5 * scale, 0x9a6a3a, 1).lineBetween(hand.x, hand.y + 5 * scale, tip.x, tip.y);
          this._flame(g, tip.x, tip.y + 3 * scale, 9 * scale, (17 + 3 * Math.sin(now / 80 + ent.uid)) * scale, now / 130 + ent.uid);
          lights.push([tip.x, tip.y + 12 * scale, FIRE.GLOW * scale * (1 + 0.03 * Math.sin(now / 90 + ent.uid))]);
        }
        if (ent.bucket) this._bucket(g, ent.x + w * (right ? 0.95 : 0.05), ent.sprite.y - h * 0.32, scale);
      }
    }

    for (const proj of scene.projectiles) {
      if (!proj.torch || proj.dead) continue;
      const { groundY, scale } = scene.layers[proj.layerIndex];
      this._flame(this.sheets[proj.layerIndex], proj.x, groundY - 14 * scale, 13 * scale, 24 * scale, now / 60);
      lights.push([proj.x, groundY - 20 * scale, 110 * scale]);
    }

    this._drawNight(fire.dark, lights);
  }

  // ------------------------------------------------------------------ private

  _drawNight(dark, lights) {
    this.night.setVisible(dark > 0);
    if (dark <= 0) return;
    const { sky, king } = this.scene;
    if (sky?.moon?.visible) lights.push([sky.moon.x, sky.moon.y, 95]);
    if (king) lights.push([king.building.x + king.building.drawnWidth / 2, this.scene.layers[king.building.layerIndex].groundY - king.building.height * 0.65, 100]);
    this.night.clear().fill(NIGHT, GLOOM * dark);
    while (this.lamps.length < lights.length) this.lamps.push(this.scene.make.image({ key: 'light', add: false }));
    lights.forEach(([x, y, radius], i) => {
      this.lamps[i].setScale(radius / LIGHT / SHRINK).setPosition(x / SHRINK, (y - LAYERS.HUD_OFFSET) / SHRINK);
    });
    if (lights.length) this.night.erase(this.lamps.slice(0, lights.length));
  }

  // A tongue of wool: navy outline, terracotta, and an ochre heart
  _flame(g, x, y, w, h, phase) {
    const lean = Math.sin(phase) * w * 0.35;
    const tongue = (fw, fh) => [
      { x: x - fw / 2, y }, { x: x - fw * 0.55, y: y - fh * 0.32 }, { x: x - fw * 0.18 + lean * 0.3, y: y - fh * 0.62 },
      { x: x + lean, y: y - fh }, { x: x + fw * 0.26 + lean * 0.3, y: y - fh * 0.58 }, { x: x + fw * 0.55, y: y - fh * 0.3 }, { x: x + fw / 2, y },
    ];
    const outer = tongue(w, h);
    g.fillStyle(STITCH.terracotta, 1).fillPoints(outer, true);
    g.lineStyle(1.5, STITCH.navy, 1).strokePoints(outer, true, true);
    g.fillStyle(STITCH.ochre, 1).fillPoints(tongue(w * 0.55, h * 0.6), true);
  }

  _bucket(g, x, y, scale) {
    const s = 6 * scale;
    const sides = [{ x: x - s, y: y - s }, { x: x + s, y: y - s }, { x: x + s * 0.7, y: y + s }, { x: x - s * 0.7, y: y + s }];
    g.fillStyle(0x9a6a3a, 1).fillPoints(sides, true);
    g.lineStyle(1.5, STITCH.navy, 1).strokePoints(sides, true, true);
    g.fillStyle(0x6f93a5, 1).fillRect(x - s * 0.8, y - s, s * 1.6, s * 0.5);
  }

  // Blackened walls, and a sign saying what it takes to put them right
  _soot(building) {
    const state = building.broken ? 'broken' : building.fire > 0 ? 'fire' : 'sound';
    if (state === building.shownState) return;
    building.shownState = state;
    const soot = state === 'broken' ? SOOT : 0xffffff;
    for (const part of [building.sprite, building.sails]) part?.setTint?.(soot);
    building.sprite.setAlpha?.(state === 'broken' ? 0.85 : 1);
    if (!building.sign) return;
    const cost = Object.entries(this.village.fire.mendCost(building)).map(([res, n]) => `${n} ${res}`).join(', ');
    building.sign.setText(state === 'broken' ? `Burnt ${building.label.toLowerCase()}\nMend: ${cost}` : building.label)
      .setColor(state === 'broken' ? '#7a1a1a' : '#4a3509').setAlign('center');
  }

  _drawScorches(delta) {
    const g = this.ground.clear();
    this.scorched = this.scorched.filter(s => (s.left -= delta) > 0);
    for (const { x, y, w, left } of this.scorched) {
      g.fillStyle(PALETTE.ink, 0.45 * Math.min(1, left / 15000)).fillEllipse(x, y, w, 12);
    }
  }
}
