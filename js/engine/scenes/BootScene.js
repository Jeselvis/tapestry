import { SCREEN, PALETTE } from '../constants.js';

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  preload() {
    const cfg = this.registry.get('config');

    this._buildLoadingScreen(cfg.title ?? 'LOADING');

    // Atlas-based entities
    for (const entity of (cfg.atlasEntities ?? [])) {
      this.load.atlas(
        entity,
        `${cfg.assets.base}/${entity}.png`,
        `${cfg.assets.base}/${entity}.json`,
      );
    }

    // Individual-frame entities
    for (const [entity, states] of Object.entries(cfg.frameSheet ?? {})) {
      if ((cfg.atlasEntities ?? []).includes(entity)) continue;
      for (const [state, frames] of Object.entries(states)) {
        frames.forEach((filename, i) => {
          this.load.image(`${entity}_${state}_${i}`, `${cfg.assets.base}/${entity}/${filename}`);
        });
      }
      this.load.image(`${entity}_DEAD`, `${cfg.assets.base}/${entity}/${entity}_DEAD.png`);
    }

    // Environment images
    if (cfg.assets.background) this.load.image('bg_flat',  cfg.assets.background);
    if (cfg.assets.sunMoon)    this.load.image('sun_moon', cfg.assets.sunMoon);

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
    const cx = SCREEN.WIDTH  / 2;
    const cy = SCREEN.HEIGHT / 2;

    this.add.rectangle(0, 0, SCREEN.WIDTH, SCREEN.HEIGHT, PALETTE.ink).setOrigin(0, 0);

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

    // Atlas-based animations
    for (const entity of (cfg.atlasEntities ?? [])) {
      const atlasData = this.cache.json.get(entity) ?? this.textures.get(entity)?.customData;
      if (!atlasData) continue;

      const states = {};
      for (const key of Object.keys(atlasData.frames ?? {})) {
        const match = key.match(/^[A-Z]+_([A-Z]+)_\d+$/);
        if (!match) continue;
        const state = match[1];
        states[state] = (states[state] ?? 0) + 1;
      }

      for (const [state, count] of Object.entries(states)) {
        const frameRate = state === 'ATTACKING' ? 15 : state === 'DYING' ? 8 : 10;
        const repeat    = (state === 'ATTACKING' || state === 'DYING') ? 0 : -1;

        this.anims.create({
          key:    `${entity}_${state}`,
          frames: this.anims.generateFrameNames(entity, {
            prefix:  `${entity}_${state}_`,
            start:   0,
            end:     count - 1,
            zeroPad: 2,
          }),
          frameRate,
          repeat,
        });
      }
    }

    // Individual-frame animations
    for (const [entity, states] of Object.entries(cfg.frameSheet ?? {})) {
      if ((cfg.atlasEntities ?? []).includes(entity)) continue;

      for (const [state, frames] of Object.entries(states)) {
        const frameRate = state === 'ATTACKING' ? 15 : state === 'DYING' ? 8 : 10;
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
