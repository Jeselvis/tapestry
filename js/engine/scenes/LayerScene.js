import { SCREEN, LAYERS, PALETTE, DIRECTIONS, ENTITY_STATES } from '../constants.js';
import { Entity, SmartObj } from '../Entity.js';
import { AISystem } from '../AISystem.js';
import { Kingdom } from '../Kingdom.js';
import { EventSystem } from '../EventSystem.js';

const DAY_MS = 90000;

export class LayerScene extends Phaser.Scene {
  constructor() {
    super({ key: 'LayerScene' });
    this.layers      = [];
    this.kingdom     = null;
    this.eventSystem = null;
    this.dayTimer    = 0;
  }

  create() {
    const cfg = this.registry.get('config');

    this.kingdom     = new Kingdom(cfg.kingdom.defaults);
    this.eventSystem = new EventSystem(this.kingdom, cfg.events.defs, cfg.events.outcomes);

    this._drawBackground();
    this._buildLayers();
    this._populateLayers(cfg.startingSpawns ?? []);
    this._wireEvents();

    this.scene.launch('HUDScene', {
      kingdom:     this.kingdom,
      eventSystem: this.eventSystem,
    });
  }

  update(_time, delta) {
    this.dayTimer += delta;
    if (this.dayTimer >= DAY_MS) {
      this.dayTimer -= DAY_MS;
      this.kingdom.set('day', this.kingdom.get('day') + 1);
    }

    const dayFraction = delta / DAY_MS;
    this.kingdom.onTick(dayFraction);
    this.eventSystem.tick(dayFraction);

    for (const layer of this.layers) {
      const prevStates = new Map(layer.entities.map(e => [e.id, { state: e.entState, dir: e.direction, x: e.x }]));

      AISystem.processLayer(layer.entities, layer.scale);

      for (const ent of layer.entities) {
        if (!ent.sprite) continue;

        ent.sprite.x = ent.x;

        const flipped = ent.direction === DIRECTIONS.EAST;
        if (ent.sprite.flipX !== flipped) ent.sprite.setFlipX(flipped);

        if (ent.entState !== prevStates.get(ent.id)?.state) {
          this._playAnim(ent);
        }
      }

      layer.entities = layer.entities.filter(ent => {
        if (ent.entState === ENTITY_STATES.DEAD) {
          ent.sprite?.destroy();
          return false;
        }
        return true;
      });

      layer.entities = layer.entities.filter(ent => {
        if (ent.e_type === 'SmartObj' && ent.hp <= 0) {
          ent.sprite?.destroy();
          return false;
        }
        return true;
      });
    }
  }

  spawnEntity(type, layerIndex, count = 1) {
    const safeLayer = Math.max(LAYERS.GAMEPLAY_START, layerIndex);
    for (let i = 0; i < count; i++) {
      const x = Phaser.Math.Between(80, SCREEN.WIDTH - 80);
      this._createEntity(type, safeLayer, x);
    }
  }

  // ------------------------------------------------------------------ private

  _drawBackground() {
    const sky = this.add.rectangle(0, 0, SCREEN.WIDTH, SCREEN.HEIGHT, PALETTE.parchment).setOrigin(0, 0);
    sky.setDepth(0);

    if (this.textures.exists('sun_moon')) {
      const hour    = new Date().getHours();
      const sunMoon = this.add.image(SCREEN.WIDTH / 2, LAYERS.HUD_OFFSET + 60, 'sun_moon');
      sunMoon.setAngle(hour * 15);
      sunMoon.setDepth(1);
    }

    if (this.textures.exists('bg_flat')) {
      const bg      = this.add.image(0, LAYERS.HUD_OFFSET, 'bg_flat').setOrigin(0, 0);
      const bgFrame = this.textures.get('bg_flat').getSourceImage();
      bg.setScale(SCREEN.WIDTH / bgFrame.width, 1);
      bg.setDepth(2);
    }
  }

  _buildLayers() {
    for (let d = 0; d < LAYERS.COUNT; d++) {
      const scale   = LAYERS.BASE_SCALE + d * LAYERS.SCALE_STEP;
      const posY    = LAYERS.HUD_OFFSET + scale * LAYERS.ROW_HEIGHT * d;
      const groundY = posY + LAYERS.ROW_HEIGHT * scale * 0.9;
      this.layers.push({ distance: d, scale, posY, groundY, entities: [] });
    }
  }

  _populateLayers(spawns) {
    for (const s of spawns) {
      this._createEntity(s.type, s.layer, s.x);
    }
  }

  _wireEvents() {
    this.eventSystem.onSpawn(({ type, layer, count }) => {
      this.spawnEntity(type, layer, count);
    });
  }

  _createEntity(type, layerIndex, x) {
    const cfg = this.registry.get('config');
    const def = cfg.entityDefs[type];
    if (!def || layerIndex >= this.layers.length) return null;

    const layer  = this.layers[layerIndex];
    const entity = new Entity(type, def, layerIndex, x);
    const sprY   = layer.groundY;

    let sprite;
    const idleKey = `${type}_IDLE_0`;
    if (this.textures.exists(idleKey) || this.textures.exists(type)) {
      const texKey = this.textures.exists(type) ? type : idleKey;
      sprite = this.add.sprite(x, sprY, texKey);
      sprite.setScale(layer.scale);
      sprite.setOrigin(0, 1);
      this._playAnim(entity, sprite);
    } else {
      sprite = this._drawPlaceholder(type, x, sprY, def, layer.scale);
    }

    sprite.setDepth(20 + layerIndex);
    entity.sprite = sprite;
    layer.entities.push(entity);
    return entity;
  }

  _createSmartObj(type, layerIndex, x) {
    const cfg = this.registry.get('config');
    const def = cfg.smartObjDefs?.[type];
    if (!def || layerIndex >= this.layers.length) return null;

    const layer = this.layers[layerIndex];
    const obj   = new SmartObj(type, def, layerIndex, x);
    const sprY  = layer.groundY;

    let sprite;
    const imgKey = type.toLowerCase();
    if (this.textures.exists(imgKey)) {
      sprite = this.add.image(x, sprY, imgKey);
      sprite.setScale(layer.scale);
      sprite.setOrigin(0, 1);
    } else {
      sprite = this._drawPlaceholder(type, x, sprY, def, layer.scale, 0x556b2f);
    }

    sprite.setDepth(20 + layerIndex);
    obj.sprite = sprite;
    layer.entities.push(obj);
    return obj;
  }

  _playAnim(entity, spriteOverride) {
    const sprite = spriteOverride ?? entity.sprite;
    if (!sprite?.anims) return;

    const state   = entity.entState;
    const animKey = `${entity.s_type}_${state}`;

    if (state === ENTITY_STATES.DEAD) {
      const deadKey = `${entity.s_type}_DEAD`;
      if (this.textures.exists(deadKey)) {
        sprite.setTexture(deadKey);
        sprite.anims?.stop();
      }
      return;
    }

    if (this.anims.exists(animKey)) {
      sprite.play(animKey, true);
    }
  }

  _drawPlaceholder(type, x, y, def, scale, color) {
    const c = color ?? PALETTE.sepia;
    const w = def.width  * scale;
    const h = def.height * scale;
    const r = this.add.rectangle(x, y, w, h, c).setOrigin(0, 1);
    r.setStrokeStyle(1, PALETTE.ink, 0.7);
    return r;
  }
}
