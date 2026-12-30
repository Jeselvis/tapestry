import { SCREEN, LAYERS, PALETTE, DIRECTIONS, ENTITY_STATES, TICK_MS, MAX_TICKS_PER_FRAME, rowScale, rowDepth } from '../constants.js';
import { Entity, SmartObj } from '../Entity.js';
import { AISystem } from '../AISystem.js';
import { Kingdom } from '../Kingdom.js';
import { EventSystem } from '../EventSystem.js';
import { GoreSystem } from '../GoreSystem.js';
import { VillageSystem } from '../VillageSystem.js';
import { PoxSystem } from '../PoxSystem.js';
import { PANEL_TOP } from './VillagePanel.js';
import { ProjectileSystem, throwStats } from '../ProjectileSystem.js';

const SICKLY     = 0xb4c98a;   // tint for the poxy with no poxy art of their own
const DAY_MS     = 90000;
const CLICK_SLOP = 10;   // px around a villager that still counts as a click on them

export class LayerScene extends Phaser.Scene {
  constructor() {
    super({ key: 'LayerScene' });
    this.layers      = [];
    this.kingdom     = null;
    this.eventSystem = null;
    this.village     = null;
    this.dayTimer    = 0;
    this.tickDebt    = 0;   // ms of game time not yet simulated
    this.projectiles = [];
    this.ambientTimers = [];
  }

  create() {
    const cfg = this.registry.get('config');

    this.kingdom     = new Kingdom(cfg.kingdom.defaults, cfg.kingdom.rates);
    this.eventSystem = new EventSystem(this.kingdom, cfg.events.defs, cfg.events.outcomes);

    this._drawBackground();
    this._buildLayers();
    this.gore = new GoreSystem(this, cfg.gore ?? 1);
    this.pox = cfg.pox ? new PoxSystem(this, cfg.pox) : null;
    this._populateLayers(cfg.startingSpawns ?? []);
    if (cfg.village) this._buildVillage(cfg.village);
    this._wireEvents();

    this.scene.launch('HUDScene', {
      kingdom:     this.kingdom,
      eventSystem: this.eventSystem,
      village:     this.village,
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
    this.village?.tick();

    const cfg = this.registry.get('config');
    for (const layer of this.layers) {
      AISystem.processLayer(layer.entities, cfg, this);
    }
    this.pox?.tick(this.layers);
    for (const layer of this.layers) this.gore.watch(layer.entities);
    this.gore.tick();
    this._removeGone();
    this._moveBetweenRows();

    const hits = ProjectileSystem.checkHits(this.projectiles, this.layers);
    for (const { projectile, entity } of hits) {
      entity.takeDamage(projectile.damage, projectile.owner);
      if (projectile.poxy) this.pox?.expose(entity);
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
        if (ent.dismembered) ent.sprite.setVisible(false);   // its pieces stand in for it

        const flipped = ent.direction === DIRECTIONS.EAST;
        // Placeholder rectangles have no flip support
        if (ent.sprite.setFlipX && ent.sprite.flipX !== flipped) ent.sprite.setFlipX(flipped);

        // Corpses fade as they decay
        if (ent.entState === ENTITY_STATES.DEAD) {
          ent.sprite.setAlpha(0.25 + 0.5 * Math.max(0, ent.decayTicks / ent.corpseTicks));
        }

        // Change of looks: caught the pox, or got over it
        if (ent.poxy !== ent.shownPox) {
          ent.shownPox = ent.poxy;
          if (ent.poxy && !ent.skin?.poxArt) ent.sprite.setTint?.(SICKLY);
          else ent.sprite.clearTint?.();
          if (ent.sprite.anims && this.textures.exists(ent.art)) {
            ent.sprite.setTexture(ent.art);
            ent.shownState = null;
          }
        }

        // Play on state change, and again for every hit or bite
        if (ent.entState !== ent.shownState || ent.actCount !== ent.shownAct) {
          ent.shownState = ent.entState;
          ent.shownAct   = ent.actCount;
          this._playAnim(ent);
        }
      }
    }
    ProjectileSystem.placeSprites(this.projectiles, this.layers);
    this.gore.render();
    if (this.village) this._renderVillage();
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

  // Hurl whatever the entity carries. Objects break: they become the projectile.
  // Severed pieces survive to be thrown again.
  throwCarried(ent, target) {
    const obj = ent.drop();
    if (!obj) return null;
    if (obj.gib) return this.gore.gibs.hurl(obj.gib, ent, target);
    obj.hp = 0;
    const objDef = this.registry.get('config').smartObjDefs[obj.s_type];
    const stats  = throwStats(obj.bulk);
    const def = {
      speed:   objDef.throwSpeed  ?? stats.speed,
      damage:  objDef.throwDamage ?? stats.damage,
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

  // Villager drawn at a screen position, nearest row first
  villagerAt(px, py) {
    let best = null;
    for (const ent of this.village.villagers) {
      const { scale } = this.layers[ent.layerIndex];
      const bottom = ent.sprite.y;
      if (px < ent.x - CLICK_SLOP || px > ent.x + ent.width * scale + CLICK_SLOP) continue;
      if (py < bottom - ent.height * scale - CLICK_SLOP || py > bottom + CLICK_SLOP) continue;
      if (!best || ent.layerIndex > best.layerIndex) best = ent;
    }
    return best;
  }

  // ------------------------------------------------------------------ private

  _buildVillage(cfg) {
    this.village = new VillageSystem(this, cfg);
    for (const { type, layer, x } of cfg.startingBuildings ?? []) {
      const def      = cfg.buildings[type];
      const row      = this.layers[layer];
      const building = this.village.addBuilding(type, layer, x);
      const key      = type.toLowerCase();
      building.sprite = this.textures.exists(key)
        ? this.add.image(x, row.groundY, key).setOrigin(0, 1).setScale(row.scale)
        : this._drawPlaceholder(type, x, row.groundY, def, row.scale, def.color);
      // Behind everyone on its row, in front of the row behind
      building.sprite.setDepth(rowDepth(layer) - 0.02);
      this.add.text(x + building.drawnWidth / 2, row.groundY + 2, building.label, {
        fontFamily: '"IM Fell English", serif', fontSize: '12px', color: '#4a3509',
      }).setOrigin(0.5, 0).setDepth(rowDepth(layer) - 0.02);
    }

    this.villageMarks = this.add.graphics().setDepth(rowDepth(LAYERS.COUNT));
    this.nameTag = this.add.text(0, 0, '', {
      fontFamily: '"IM Fell English", serif', fontSize: '14px', color: '#1a0f07',
    }).setOrigin(0.5, 1).setDepth(rowDepth(LAYERS.COUNT));

    this.input.on('pointerdown', pointer => {
      if (pointer.y < PANEL_TOP) this.village.select(this.villagerAt(pointer.x, pointer.y), pointer.x, pointer.y);
    });
    this.village.tick();   // founders arrive
  }

  // Job colors, work progress, and the selected villager's name
  _renderVillage() {
    const g = this.villageMarks.clear();
    for (const ent of this.village.villagers) {
      const { scale } = this.layers[ent.layerIndex];
      const top = ent.sprite.y - ent.height * scale;
      const w   = ent.width * scale;
      const job = this.village.jobs[ent.job];

      if (ent.shownJob !== ent.job) {
        ent.shownJob = ent.job;
        const base = this.registry.get('config').entityDefs[ent.s_type].color;
        ent.sprite.setFillStyle?.(job?.color ?? base);   // placeholders only
      }
      if (ent.entState === ENTITY_STATES.WORK && job) {
        g.fillStyle(PALETTE.ink, 0.35).fillRect(ent.x, top - 8, w, 4);
        g.fillStyle(PALETTE.mossGreen, 1).fillRect(ent.x, top - 8, w * ent.workDone / job.workTicks, 4);
      }
      if (ent === this.village.selected) {
        g.lineStyle(2, PALETTE.bloodRed, 1).strokeRect(ent.x - 3, top - 3, w + 6, ent.height * scale + 6);
        this.nameTag.setPosition(ent.x + w / 2, top - 10).setText(ent.name);
      }
    }
    this.nameTag.setVisible(!!this.village.selected);
  }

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

    // Creature art is centred on the body; everything else starts at x
    const centring = ent.sprite.originX * ent.width * scale;
    ent.sprite.setPosition(ent.x + centring, y - lift);
    ent.sprite.setScale(scale * (ent.size ?? 1) * (ent.spriteScale ?? 1));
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
    this.pox?.arrive(entity);
    const sprY   = layer.groundY;

    let sprite;
    const { art }  = entity;
    const idleKey = `${art}_IDLE_0`;
    if (this.textures.exists(idleKey) || this.textures.exists(art)) {
      const texKey = this.textures.exists(art) ? art : idleKey;
      sprite = this.add.sprite(x, sprY, texKey);
      sprite.setOrigin(0.5, 1);   // art may be wider than the body: centre it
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
    if (!layer || def.invisible) return;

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
    const animKey = `${entity.art}_${state}`;

    if (state === ENTITY_STATES.DEAD) {
      const deadKey = `${entity.art}_DEAD`;
      if (this.textures.exists(deadKey)) {
        sprite.setTexture(deadKey);
        sprite.anims?.stop();
      }
      return;
    }

    if (this.anims.exists(animKey)) {
      sprite.play(animKey, true);
    } else if (state === ENTITY_STATES.EAT && this.anims.exists(`${entity.art}_${ENTITY_STATES.ATTACK}`)) {
      // No EATING frames: reuse the attack animation
      sprite.play(`${entity.art}_${ENTITY_STATES.ATTACK}`, true);
    }
  }

  _drawPlaceholder(type, x, y, def, scale, color) {
    const c = color ?? PALETTE.sepia;
    const r = this.add.rectangle(x, y, def.width, def.height, c).setOrigin(0, 1).setScale(scale);
    r.setStrokeStyle(1, PALETTE.ink, 0.7);
    return r;
  }
}
