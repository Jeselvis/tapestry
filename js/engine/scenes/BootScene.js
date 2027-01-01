import { ArtLoader, FRAME_RATES } from '../ArtLoader.js';
import { PALETTE } from '../constants.js';

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  preload() {
    const cfg = this.registry.get('config');

    this._buildLoadingScreen(cfg.title ?? 'LOADING');

    // Only the creatures the opening needs. The rest load during play: see ArtLoader
    this.art = new ArtLoader(this.game, cfg);
    this.registry.set('art', this.art);
    for (const name of this.art.first) this.art.queue(this.load, name);

    // Individual-frame entities
    for (const [entity, states] of Object.entries(cfg.frameSheet ?? {})) {
      if ((cfg.atlasEntities ?? []).includes(entity)) continue;
      for (const [state, frames] of Object.entries(states)) {
        frames.forEach((filename, i) => {
          this.load.image(`${entity}_${state}_${i}`, `${cfg.assets.base}/${entity}/${filename}`);
        });
      }
      this.load.image(`${entity}_DEAD`, `${cfg.assets.base}/${entity}/${entity}_DEAD.webp`);
    }

    // Environment images
    if (cfg.assets.background) this.load.image('bg_flat',  cfg.assets.background);

    // Static world-object images
    for (const { key, path } of (cfg.staticImages ?? [])) {
      this.load.image(key, path);
    }
  }

  create() {
    this._buildAnimations();
    this.scene.start('LayerScene');
  }

  _buildLoadingScreen(title) {
    const cx = this.scale.width / 2;
    const cy = this.scale.height / 2;

    this.add.rectangle(0, 0, this.scale.width, this.scale.height, PALETTE.ink).setOrigin(0, 0);

    this.add.text(cx, cy - 40, title, {
      fontFamily: 'Cinzel, serif',
      fontSize:   '52px',
      color:      '#c8a84b',
    }).setOrigin(0.5);

    const bar = this.add.rectangle(cx - 200, cy + 20, 0, 6, PALETTE.sepia).setOrigin(0, 0.5);
    const pct = this.add.text(cx, cy + 50, '0%', {
      fontFamily: 'IM Fell English, serif',
      fontSize:   '16px',
      color:      '#8b6914',
    }).setOrigin(0.5);

    this.load.on('progress', v => {
      bar.width = 400 * v;
      pct.setText(Math.round(v * 100) + '%');
    });
  }

  _buildAnimations() {
    const cfg = this.registry.get('config');

    for (const { key, smooth } of (cfg.staticImages ?? [])) {
      if (smooth && this.textures.exists(key)) this.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
    }

    this.art.open();

    // Individual-frame animations
    for (const [entity, states] of Object.entries(cfg.frameSheet ?? {})) {
      if ((cfg.atlasEntities ?? []).includes(entity)) continue;

      for (const [state, frames] of Object.entries(states)) {
        const frameRate = FRAME_RATES[state] ?? 10;
        const repeat    = (state === 'ATTACKING' || state === 'DYING') ? 0 : -1;

        this.anims.create({
          key:    `${entity}_${state}`,
          frames: frames.map((_, i) => ({ key: `${entity}_${state}_${i}` })),
          frameRate,
          repeat,
        });
      }
    }
  }
}
