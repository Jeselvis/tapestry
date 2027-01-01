import { PALETTE } from '../constants.js';

const FRAME_RATES = { WALKING: 8, ATTACKING: 15, DYING: 8, WORKING: 7, STAGGERING: 5, SLEEPING: 3, DRINKING: 2.5, MOONING: 8, CHEERING: 9, SWOONING: 3.3, WEEPING: 5, PREACHING: 3.5, DENOUNCING: 7 };
const PLAY_ONCE = ['ATTACKING', 'DYING', 'SWOONING'];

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
        `${cfg.assets.base}/${entity}.webp`,
        `${cfg.assets.base}/${entity}.json`,
      );
    }

    // Loose heads and limbs
    for (const entity of (cfg.goreParts ?? [])) {
      const key = `${entity}_PARTS`;
      this.load.atlas(key, `${cfg.assets.base}/${key}.webp`, `${cfg.assets.base}/${key}.json`);
    }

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

    for (const entity of (cfg.goreParts ?? [])) {
      const key = `${entity}_PARTS`;
      if (this.textures.exists(key)) this.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
    }

    // Atlas-based animations
    for (const entity of (cfg.atlasEntities ?? [])) {
      if (!this.textures.exists(entity)) continue;
      const texture = this.textures.get(entity);

      // Detailed art is drawn scaled down: smooth it instead of dropping pixels
      const wearers = Object.values(cfg.entityDefs).filter(d => d.skins?.some(s => s.art === entity));
      if ([cfg.entityDefs[entity], ...wearers].some(d => d?.spriteScale)) texture.setFilter(Phaser.Textures.FilterMode.LINEAR);

      const states = {};
      for (const key of texture.getFrameNames()) {
        const match = key.match(/^[A-Z]+_([A-Z]+)_\d+$/);
        if (!match) continue;
        const state = match[1];
        states[state] = (states[state] ?? 0) + 1;
      }

      for (const [state, count] of Object.entries(states)) {
        const act       = cfg.entityDefs[entity]?.acts?.find(a => a.name === state);
        const frameRate = act?.fps ?? cfg.entityDefs[entity]?.animFps?.[state] ?? FRAME_RATES[state] ?? 10;
        const repeat    = (PLAY_ONCE.includes(state) || act?.once) ? 0 : -1;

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
