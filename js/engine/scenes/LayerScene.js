import { SCREEN, LAYERS, PALETTE, DIRECTIONS, ENTITY_STATES, TICK_MS, MAX_TICKS_PER_FRAME, rowScale, rowDepth } from '../constants.js';
import { Entity, SmartObj } from '../Entity.js';
import { AISystem } from '../AISystem.js';
import { Kingdom } from '../Kingdom.js';
import { EventSystem } from '../EventSystem.js';
import { Projectile, ProjectileSystem } from '../ProjectileSystem.js';

const DAY_MS = 90000;

export class LayerScene extends Phaser.Scene {
  constructor() {
    super({ key: 'LayerScene' });
    this.layers      = [];
    this.kingdom     = null;
    this.eventSystem = null;
    this.dayTimer    = 0;
    this.tickDebt    = 0;   // ms of game time not yet simulated
    this.projectiles = [];
    this.ambientTimers = [];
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

  // Logic runs in fixed ticks so game speed does not depend on frame rate.
  // Sprites are placed once per drawn frame.
  update(_time, delta) {
    this.tickDebt = Math.min(this.tickDebt + delta, TICK_MS * MAX_TICKS_PER_FRAME);
    while (this.tickDebt >= TICK_MS) {
      this.tickDebt -= TICK_MS;
      this._tick();
    }
    this._render();
  }

  _tick() {
    this.dayTimer += TICK_MS;
    if (this.dayTimer >= DAY_MS) {
      this.dayTimer -= DAY_MS;
      this.kingdom.set('day', this.kingdom.get('day') + 1);
    }

    const dayFraction = TICK_MS / DAY_MS;
    this.kingdom.onTick(dayFraction);
    this.eventSystem.tick(dayFraction);
    this._tickAmbientSpawns();

    const cfg = this.registry.get('config');
    for (const layer of this.layers) {
      AISystem.processLayer(layer.entities, cfg, this);
    }
    this._removeGone();
    this._moveBetweenRows();

    const hits = ProjectileSystem.checkHits(this.projectiles, this.layers);
    for (const { projectile, entity } of hits) {
      entity.takeDamage(projectile.damage, projectile.owner);
    }

    ProjectileSystem.tick(this.projectiles, this.layers);
    this.projectiles = this.projectiles.filter(proj => {
      if (!proj.dead) return true;
      proj.sprite?.destroy();
      return false;
    });
  }

  _render() {
    for (const layer of this.layers) {
      for (const ent of layer.entities) {
        if (!ent.sprite) continue;
        this._placeSprite(ent);

        const flipped = ent.direction === DIRECTIONS.EAST;
        // Placeholder rectangles have no flip support
        if (ent.sprite.setFlipX && ent.sprite.flipX !== flipped) ent.sprite.setFlipX(flipped);

        // Corpses fade as they decay
        if (ent.entState === ENTITY_STATES.DEAD) {
          ent.sprite.setAlpha(0.25 + 0.5 * Math.max(0, ent.decayTicks / ent.corpseTicks));
        }

        if (ent.entState !== ent.shownState) {
          ent.shownState = ent.entState;
          this._playAnim(ent);
        }
      }
    }
    ProjectileSystem.placeSprites(this.projectiles, this.layers);
  }

  spawnEntity(type, layerIndex, count = 1) {
    const safeLayer = Math.max(LAYERS.GAMEPLAY_START, layerIndex);
    for (let i = 0; i < count; i++) {
      const x = Phaser.Math.Between(80, SCREEN.WIDTH - 80);
      this.spawnAt(type, safeLayer, x);
    }
  }

  // Spawn a projectile from a source entity aimed at a target entity or x position.
  // Stays on its row unless the target entity is on another one.
  // dLayer (optional) forces the row drift: positive = toward viewer, negative = away.
  // e.g. scene.spawnProjectile('ARROW', sourceEntity, target)
  spawnProjectile(defName, sourceEntity, target, dLayer) {
    const cfg = this.registry.get('config');
    const def = cfg.projectileDefs?.[defName];
    if (!def) return null;
    return this._launch(defName, def, sourceEntity, target, dLayer);
  }

  // Hurl whatever the entity carries. The object breaks: it becomes the projectile.
  throwCarried(ent, target) {
    const obj = ent.drop();
    if (!obj) return null;
    obj.hp = 0;
    const objDef = this.registry.get('config').smartObjDefs[obj.s_type];
    const def = {
      speed:   objDef.throwSpeed  ?? 5,
      damage:  objDef.throwDamage ?? 1,
      width:   obj.width,
      height:  obj.height,
      texture: obj.s_type.toLowerCase(),
    };
    return this._launch(obj.s_type, def, ent, target);
  }

  // Spawn any entity or SmartObj type at an exact spot.
  spawnAt(type, layerIndex, x) {
    const cfg = this.registry.get('config');
    return cfg.smartObjDefs?.[type]
      ? this._createSmartObj(type, layerIndex, x)
      : this._createEntity(type, layerIndex, x);
  }

  // ------------------------------------------------------------------ private

  _launch(defName, def, sourceEntity, target, dLayer) {
    const proj = ProjectileSystem.spawn(defName, def, sourceEntity, target, dLayer);
    this._createProjectileSprite(proj, def);
    this.projectiles.push(proj);
    return proj;
  }

  // Keep the world stocked: config.ambientSpawns = [{ type, layers, every, max }]
  _tickAmbientSpawns() {
    const rules = this.registry.get('config').ambientSpawns ?? [];
    rules.forEach((rule, i) => {
      this.ambientTimers[i] = (this.ambientTimers[i] ?? 0) + 1;
      if (this.ambientTimers[i] < rule.every) return;
      this.ambientTimers[i] = 0;
      const count = this.layers.flatMap(l => l.entities)
        .filter(e => e.s_type === rule.type && (e.isAlive || e.e_type === 'SmartObj')).length;
      if (count < rule.max) this.spawnEntity(rule.type, Phaser.Utils.Array.GetRandom(rule.layers));
    });
  }

  _removeGone() {
    for (const layer of this.layers) {
      if (!layer.entities.some(e => e.isGone)) continue;
      layer.entities = layer.entities.filter(ent => {
        if (!ent.isGone) return true;
        ent.sprite?.destroy();
        return false;
      });
    }
  }

  // Hand entities that changed row over to their new layer
  _moveBetweenRows() {
    const movers = [];
    for (const layer of this.layers) {
      const moved = layer.entities.filter(e => e.layerIndex !== layer.distance);
      if (!moved.length) continue;
      movers.push(...moved);
      layer.entities = layer.entities.filter(e => e.layerIndex === layer.distance);
    }
    for (const ent of movers) this.layers[ent.layerIndex].entities.push(ent);
  }

  // Position, scale and depth, blending between rows mid-step.
  // Carried objects follow their carrier.
  _placeSprite(ent) {
    const host  = ent.carrier ?? ent;
    const from  = this.layers[host.layerIndex];
    const to    = this.layers[host.layerIndex + (host.rowDir ?? 0)] ?? from;
    const t     = host.rowProgress ?? 0;
    const scale = from.scale + (to.scale - from.scale) * t;
    const y     = from.groundY + (to.groundY - from.groundY) * t;
    const lift  = ent.carrier ? host.height * scale * 0.5 : 0;

    ent.sprite.setPosition(ent.x, y - lift);
    ent.sprite.setScale(scale * (ent.size ?? 1));
    const row   = host.layerIndex + (host.rowDir ?? 0) * t;
    // Carried objects sit just in front of their carrier
    ent.sprite.setDepth(rowDepth(row) + (ent.carrier ? 0.001 : 0));
  }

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
      const scale   = rowScale(d);
      const posY    = LAYERS.HUD_OFFSET + scale * LAYERS.ROW_HEIGHT * d;
      const groundY = posY + LAYERS.ROW_HEIGHT * scale * 0.9;
      this.layers.push({ distance: d, scale, posY, groundY, entities: [] });
    }
  }

  _populateLayers(spawns) {
    for (const s of spawns) {
      this.spawnAt(s.type, s.layer, s.x);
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
      sprite = this._drawPlaceholder(type, x, sprY, def, layer.scale, def.color);
    }

    sprite.setDepth(rowDepth(layerIndex));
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
      sprite = this._drawPlaceholder(type, x, sprY, def, layer.scale, def.color ?? 0x556b2f);
    }

    sprite.setDepth(rowDepth(layerIndex));
    obj.sprite = sprite;
    layer.entities.push(obj);
    return obj;
  }

  _createProjectileSprite(proj, def) {
    const layer = this.layers[proj.layerIndex];
    if (!layer) return;

    const y = layer.groundY - layer.scale * 20;

    let sprite;
    if (def.texture && this.textures.exists(def.texture)) {
      sprite = this.add.image(proj.x, y, def.texture);
      sprite.setScale(layer.scale);
      sprite.setOrigin(0.5, 0.5);
      if (proj.dx < 0) sprite.setFlipX(true);
    } else {
      // Ink-line placeholder: a thin dark rectangle
      sprite = this.add.rectangle(proj.x, y, def.width ?? 12, def.height ?? 4, PALETTE.ink);
      sprite.setScale(layer.scale);
      sprite.setOrigin(0.5, 0.5);
    }

    sprite.setDepth(rowDepth(proj.layerIndex + 0.5));
    proj.sprite = sprite;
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
    } else if (state === ENTITY_STATES.EAT && this.anims.exists(`${entity.s_type}_${ENTITY_STATES.ATTACK}`)) {
      // No EATING frames: reuse the attack animation
      sprite.play(`${entity.s_type}_${ENTITY_STATES.ATTACK}`, true);
    }
  }

  _drawPlaceholder(type, x, y, def, scale, color) {
    const c = color ?? PALETTE.sepia;
    const r = this.add.rectangle(x, y, def.width, def.height, c).setOrigin(0, 1).setScale(scale);
    r.setStrokeStyle(1, PALETTE.ink, 0.7);
    return r;
  }
}
