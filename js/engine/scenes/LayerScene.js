import { SCREEN, STITCH, LAYERS, PALETTE, ALE, DIRECTIONS, ENTITY_STATES, PRIORITIES, TICK_MS, MAX_TICKS_PER_FRAME, rowScale, rowDepth } from '../constants.js';
import { TOUCH, VIEW, sharpenText } from '../device.js';
import { Plunder } from '../Plunder.js';
import { TouchControls } from './TouchControls.js';
import { DoorRibbon } from './DoorRibbon.js';
import { Entity, SmartObj } from '../Entity.js';
import { AISystem } from '../AISystem.js';
import { Kingdom } from '../Kingdom.js';
import { EventSystem } from '../EventSystem.js';
import { FireFigure } from '../FireFigure.js';
import { GoreSystem } from '../GoreSystem.js';
import { VillageSystem } from '../VillageSystem.js';
import { PoxSystem } from '../PoxSystem.js';
import { RainSystem } from '../RainSystem.js';
import { RainFigure } from '../RainFigure.js';
import { WindSystem } from '../WindSystem.js';
import { WindFigure } from '../WindFigure.js';
import { SkyFigure } from '../SkyFigure.js';
import { KingFigure } from '../KingFigure.js';
import { Vault } from '../Vault.js';
import { ProjectileSystem, throwStats } from '../ProjectileSystem.js';

const SICKLY     = 0xb4c98a;   // tint for the poxy with no poxy art of their own
const VENOMOUS   = 0xa6d67e;   // and for the poisoned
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
    this.murmurs = new Map();   // villager -> ribbon
    this.nextWanderer  = null;   // ticks until monsters next wander in
  }

  create() {
    const cfg = this.registry.get('config');
    this.art  = this.registry.get('art');

    this.kingdom     = new Kingdom(cfg.kingdom.defaults, cfg.kingdom.rates);
    this.eventSystem = new EventSystem(this.kingdom, cfg.events.defs, cfg.events.outcomes);

    sharpenText(this, VIEW.K * 1.5);
    this._drawBackground();
    this._buildLayers();
    this.gore = new GoreSystem(this, cfg.gore ?? 1);
    this.pox = cfg.pox ? new PoxSystem(this, cfg.pox) : null;
    this._populateLayers(cfg.startingSpawns ?? []);
    if (cfg.village) this._buildVillage(cfg.village);
    this.sky = new SkyFigure(this);
    this.wind = cfg.wind ? new WindSystem(this, cfg.wind) : null;
    this.gale = this.wind && new WindFigure(this, this.wind);
    this.rain    = cfg.rain ? new RainSystem(this, cfg.rain) : null;
    this.shower  = this.rain && new RainFigure(this, this.rain);
    this.fires = this.village?.fire ? new FireFigure(this, this.village) : null;
    this.touch = TOUCH && this.village ? new TouchControls(this, this.village) : null;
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
    this.touch?.update(delta);
    if (this.village?.fallen) {
      this._fallDown(delta);
      return;
    }
    // With fingers, choosing a spot to build takes a while, so the world waits
    if (this.touch && this.village.placing) {
      this.tickDebt = 0;
      this._render(delta);
      return;
    }
    this.tickDebt = Math.min(this.tickDebt + delta, TICK_MS * MAX_TICKS_PER_FRAME);
    while (this.tickDebt >= TICK_MS) {
      this.tickDebt -= TICK_MS;
      this._tick();
    }
    this._render(delta);
  }

  // Between a point on the canvas and one on the map. With a mouse they are the same.
  toWorld({ x, y }) {
    const { scrollX, scrollY, width, height, zoom, x: left, y: top } = this.cameras.main;
    return { x: scrollX + width / 2 + (x - left - width / 2) / zoom, y: scrollY + height / 2 + (y - top - height / 2) / zoom };
  }

  toScreen({ x, y }) {
    const { scrollX, scrollY, width, height, zoom, x: left, y: top } = this.cameras.main;
    return { x: left + width / 2 + (x - scrollX - width / 2) * zoom, y: top + height / 2 + (y - scrollY - height / 2) * zoom };
  }

  // Where on the map the building being placed is wanted, or null
  get aim() {
    if (this.touch) return this.touch.spot;
    const { x, y } = this.input.activePointer;
    return x < SCREEN.WIDTH ? { x, y } : null;
  }

  // 0 at dawn, 1 at the end of the day
  get timeOfDay() { return this.dayTimer / DAY_MS; }

  // The world stands still while the tower comes down
  _fallDown(delta) {
    this.village.placing = null;
    this.village.select(null);
    this.sky.react('weep', { weight: 9 });
    this._render(delta);
    if (this.defeated || !this.king.fall(delta)) return;
    this.defeated = true;
    this.scene.get('HUDScene').showDefeat();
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
    this._tickWanderers();
    this.village?.tick();
    this.sky.tick();

    const cfg = this.registry.get('config');
    for (const layer of this.layers) {
      AISystem.processLayer(layer.entities, cfg, this);
    }
    this.pox?.tick(this.layers);
    for (const layer of this.layers) this.gore.watch(layer.entities);
    for (const layer of this.layers) {
      Plunder.weary(layer.entities);
      Plunder.recover(layer.entities, this);
    }
    this._deathTosses();
    this.wind?.tick();
    this.rain?.tick();
    this.gore.tick();
    this._removeGone();
    this._moveBetweenRows();

    const hits = ProjectileSystem.checkHits(this.projectiles, this.layers);
    for (const { projectile, entity } of hits) {
      if (projectile.mark) {
        this.village.stocks.pelted(entity);
        continue;
      }
      entity.hitBy = projectile.defName;
      entity.takeDamage(projectile.damage, projectile.owner);
      if (projectile.poxy) this.pox?.expose(entity);
      if (projectile.ale) this._soak(entity);
      if (projectile.torch) this.village.fire.strikeAlight(entity);
    }

    ProjectileSystem.tick(this.projectiles, this.layers);
    this.projectiles = this.projectiles.filter(proj => {
      if (!proj.dead) return true;
      proj.sprite?.destroy();
      if (proj.lands) {
        const x = Math.max(5, Math.min(SCREEN.WIDTH - 40, proj.x));
        this.spawnAt(proj.lands, Math.max(LAYERS.GAMEPLAY_START, proj.layerIndex), x);
      }
      return false;
    });
  }

  _render(delta = 0) {
    this.sky.render(this.timeOfDay, delta);
    this.gale?.render(delta);
    this.shower?.render(delta);
    for (const b of this.village.buildings) {
      // A burst gate swings half out of sight
      if (b.gate) b.gate.setCrop(0, 0, b.gate.width * (b.gateOpen > 0 ? 0.47 : 1), b.gate.height);
    }
    for (const layer of this.layers) {
      for (const ent of layer.entities) {
        if (!ent.sprite) continue;
        if (ent.unseen && !this._unveil(ent)) continue;
        this._placeSprite(ent);
        // Dismembered: its pieces stand in for it
        // A staggering drunk is drawn with a stein already in hand
        const inArt = ent.s_type === 'STEIN' && ent.carrier?.isDrunk && this.anims.exists(`${ent.carrier.shownArt ?? ent.carrier.art}_STAGGERING`);
        if (ent.dismembered || ent.indoors || inArt || this._drawnInStocks(ent)) ent.sprite.setVisible(false);
        else if (!ent.sprite.visible) ent.sprite.setVisible(true);

        const flipped = ent.direction === DIRECTIONS.EAST;
        // Placeholder rectangles have no flip support
        if (ent.sprite.setFlipX && ent.sprite.flipX !== flipped) ent.sprite.setFlipX(flipped);

        if (ent.petName && !ent.isAlive && !ent.mourned) {
          ent.mourned = true;
          this.village.notify(`Alas, ${ent.petName} the ${ent.kind} is no more.`);
        }

        // Corpses fade as they decay
        if (ent.entState === ENTITY_STATES.DEAD) {
          ent.sprite.setAlpha(0.25 + 0.5 * Math.max(0, ent.decayTicks / ent.corpseTicks));
        }

        // Change of looks: a new calling, caught the pox, was poisoned, or got over it
        const changed = ent.poxy !== ent.shownPox || ent.poisoned !== ent.shownVenom || ent.calling !== ent.shownCalling || ent.bare !== ent.shownBare || ent.garb !== ent.shownGarb || ent.uniform !== ent.shownUniform;
        // New clothes may still be on their way. Until then the old ones will do
        if (changed && !this.art.ready(ent.art)) this.art.request(ent.art);
        else if (changed) {
          ent.shownGarb  = ent.garb;
          ent.shownUniform = ent.uniform;
          ent.shownBare  = ent.bare;
          ent.shownCalling = ent.calling;
          ent.shownPox   = ent.poxy;
          ent.shownVenom = ent.poisoned;
          if (ent.poisoned) ent.sprite.setTint?.(VENOMOUS);
          else if (ent.poxy && !ent.skin?.poxArt) ent.sprite.setTint?.(SICKLY);
          else if (ent.garb?.tint) ent.sprite.setTint?.(ent.garb.tint);
          else if (ent.tint) ent.sprite.setTint?.(ent.tint);
          else ent.sprite.clearTint?.();
          if (ent.sprite.anims && this.textures.exists(ent.art)) {
            ent.sprite.setTexture(ent.art);
            ent.shownArt   = ent.art;
            ent.shownState = null;
          }
        }

        // Play on state change, and again for every hit or bite
        if (ent.isDrunk !== ent.shownDrunk) {
          ent.shownDrunk = ent.isDrunk;
          ent.shownState = null;
        }
        if (ent.entState !== ent.shownState || ent.actCount !== ent.shownAct) {
          ent.shownState = ent.entState;
          ent.shownAct   = ent.actCount;
          this._playAnim(ent);
        }
        // Legs keep up with a run
        if (ent.sprite.anims) {
          ent.sprite.anims.timeScale = ent.running && ent.entState === ENTITY_STATES.WALK ? ent.pace / ent.speed : 1;
        }
      }
    }
    ProjectileSystem.placeSprites(this.projectiles, this.layers);
    this.gore.render();
    if (this.village) this._renderVillage();
    this.fires?.render(delta);
  }

  spawnEntity(type, layerIndex, count = 1) {
    const safeLayer = Math.max(LAYERS.GAMEPLAY_START, layerIndex);
    for (let i = 0; i < count; i++) {
      const x = Phaser.Math.Between(80, SCREEN.WIDTH - 80);
      this.spawnAt(type, safeLayer, x);
    }
  }

  // Walks in from just off either side of the screen
  enterFromEdge(type, layerIndex, side = Math.random() < 0.5 ? -1 : 1) {
    const ent = this.spawnAt(type, Math.max(LAYERS.GAMEPLAY_START, layerIndex), 0);
    if (!ent) return null;
    // Art can be wider than the body, so leave as much room again
    ent.x         = side < 0 ? -ent.drawnWidth * 2 : SCREEN.WIDTH + ent.drawnWidth;
    ent.direction = side < 0 ? DIRECTIONS.WEST : DIRECTIONS.EAST;
    return ent;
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

  // Hurl whatever the entity carries. Objects break, unless they are `sturdy`.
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
      spriteScale: obj.spriteScale,
    };
    const proj = this._launch(obj.s_type, def, ent, target);
    proj.ale = objDef.ale ?? false;
    if (objDef.sturdy) proj.lands = obj.s_type;
    return proj;
  }

  // Throw something harmless at someone in the stocks: what they hold, or a turnip
  toss(ent, target, carried) {
    const proj = carried
      ? this.throwCarried(ent, target)
      : this._launch('TURNIP', { speed: 5, width: 14, height: 18, texture: 'plant', spriteScale: 0.32 }, ent, target);
    proj.mark = target;
  }

  // A `deathToss` object flies out of the dying, and stays where it comes down
  _deathTosses() {
    const defs = this.registry.get('config');
    for (const layer of this.layers) {
      for (const ent of layer.entities) {
        if (ent.tossed || (ent.entState !== ENTITY_STATES.DYING && ent.entState !== ENTITY_STATES.DEAD)) continue;
        const type = defs.entityDefs[ent.s_type]?.deathToss;
        if (!type) continue;
        ent.tossWait = (ent.tossWait ?? 0) + 1;
        if (ent.tossWait <= (defs.entityDefs[ent.s_type].deathTossDelay ?? 0)) continue;
        ent.tossed = true;
        const obj  = defs.smartObjDefs[type];
        const side = Math.random() < 0.5 ? -1 : 1;
        const proj = this._launch(type, { speed: 2, width: obj.width, height: obj.height, texture: type.toLowerCase() },
          ent, ent.x + side * 100);
        if (!proj) continue;
        proj.mark  = ent;       // hits nobody
        proj.lands = type;
        proj.spin  = 0.3;
        proj.lob   = { t: 0, ticks: 50, height: 90 };
      }
    }
  }

  // Spawn any entity or SmartObj type at an exact spot.
  spawnAt(type, layerIndex, x) {
    const cfg = this.registry.get('config');
    return cfg.smartObjDefs?.[type]
      ? this._createSmartObj(type, layerIndex, x)
      : this._createEntity(type, layerIndex, x);
  }

  // Villager drawn at a point on the map: the closest within `slop` px, nearest row first
  villagerAt(px, py, slop = CLICK_SLOP) {
    let best  = null;
    let least = Infinity;
    for (const ent of this.village.villagers) {
      if (ent.indoors) continue;
      const { scale } = this.layers[ent.layerIndex];
      const bottom = ent.sprite.y;
      const dx = Math.max(ent.x - px, px - ent.x - ent.width * scale, 0);
      const dy = Math.max(bottom - ent.height * scale - py, py - bottom, 0);
      if (dx > slop || dy > slop) continue;
      const off = Math.max(0, Math.hypot(dx, dy) - CLICK_SLOP);   // a near miss is as good as a hit
      if (off > least || (off === least && ent.layerIndex <= best.layerIndex)) continue;
      best  = ent;
      least = off;
    }
    return best;
  }

  // Put up a building, free of charge
  raiseBuilding(type, layerIndex, x) {
    const def      = this.village.cfg.buildings[type];
    const row      = this.layers[layerIndex];
    const depth    = rowDepth(layerIndex) - 0.02;   // behind everyone on its row, in front of the row behind
    const building = this.village.addBuilding(type, layerIndex, x);
    building.sprite = this._drawBuilding(type, def, layerIndex, x).setDepth(depth);
    if (def.pen) {   // the front fence and gate go over whatever is inside
      for (const [part, at] of [['front', 0.008], ['gate', 0.009]]) {
        const key = `${type.toLowerCase()}_${part}`;
        if (!this.textures.exists(key)) continue;
        building[part] = this.add.image(x, row.groundY, key).setOrigin(0, 1)
          .setScale(row.scale * (def.spriteScale ?? 1)).setDepth(depth + at);
      }
    }
    building.plots.forEach((plot, i) => this._plantPlot(building, plot, i));
    if (def.seat && this.village.seat.building === building) this.king = new KingFigure(this, this.village, building);
    if (def.sails && this.textures.exists(def.sails.art)) {
      building.sails = this.add.image(x + building.drawnWidth / 2, row.groundY - def.sails.height * row.scale, def.sails.art)
        .setScale(row.scale * (def.spriteScale ?? 1)).setDepth(depth + 0.001);
    }
    building.sign = this.add.text(x + building.drawnWidth / 2, row.groundY + 2, building.label, {
      fontFamily: '"IM Fell English", serif', fontSize: '12px', color: '#4a3509',
    }).setOrigin(0.5, 0).setDepth(depth);
    return building;
  }

  // Burned down: nothing is left but a black patch
  clearBuilding(building, scorch = true) {
    building.ribbon?.destroy();
    for (const plot of building.plots) for (const { sprite } of plot.plants) sprite.destroy();
    const parts = [building.sprite, building.front, building.gate, building.sails, building.stakeSprite, building.sign].filter(Boolean);
    if (scorch) {
      for (const part of parts) part.destroy();
      this.fires?.scorch(building);
      return;
    }
    // Bloop: a little swell, then down to nothing
    for (const part of parts) {
      this.tweens.add({ targets: part, scaleX: 0, scaleY: 0, duration: 300, ease: 'Back.easeIn', onComplete: () => part.destroy() });
    }
  }

  // A click or tap on the map: choose a villager, or have a burnt building mended
  pick({ x, y }, slop = CLICK_SLOP) {
    const { village } = this;
    const ent = this.villagerAt(x, y, slop);
    village.select(ent, x, y);
    if (ent) return;
    const burnt = village.buildings.find(b => {
      const { groundY, scale } = this.layers[b.layerIndex];
      return b.broken && x >= b.x - slop && x <= b.x + b.drawnWidth + slop && y >= groundY - b.height * scale - slop && y <= groundY + 32 + slop;
    });
    if (burnt && !village.fire.mend(burnt)) village.notify(`We cannot afford to mend the ${burnt.label.toLowerCase()}.`);
  }

  // ------------------------------------------------------------------ private

  _drawBuilding(type, def, layerIndex, x) {
    const { groundY, scale } = this.layers[layerIndex];
    const key = type.toLowerCase();
    return this.textures.exists(key)
      ? this.add.image(x, groundY, key).setOrigin(0, 1).setScale(scale * (def.spriteScale ?? 1))
      : this._drawPlaceholder(type, x, groundY, def, scale, def.color);
  }

  // The row whose ground is nearest the point
  _aimPlacement(point) {
    let row = LAYERS.GAMEPLAY_START;
    for (let i = row; i < this.layers.length; i++) {
      if (Math.abs(this.layers[i].groundY - point.y) < Math.abs(this.layers[row].groundY - point.y)) row = i;
    }
    return this.village.tryPlacement(row, point.x);
  }

  // A see-through building under the pointer: red where it cannot go
  _renderGhost() {
    const { village } = this;
    const { aim } = this;
    const spot    = village.placing && aim ? this._aimPlacement(aim) : null;
    const key     = spot && `${village.placing} ${spot.layerIndex}`;
    if (key !== this.ghostKey) {
      this.ghost?.destroy();
      this.ghostKey = key;
      this.ghost    = spot && this._drawBuilding(village.placing, village.cfg.buildings[village.placing], spot.layerIndex, spot.x)
        .setDepth(rowDepth(LAYERS.COUNT)).setAlpha(0.65);
    }
    if (!spot) return;
    this.ghost.setX(spot.x);
    const color = spot.problem ? 0xff6a5a : 0xffffff;
    if (this.ghost.setTint) this.ghost.setTint(color);
    else this.ghost.setFillStyle(spot.problem ? PALETTE.bloodRed : village.cfg.buildings[village.placing].color);
  }

  _buildVillage(cfg) {
    const { entityDefs } = this.registry.get('config');
    this.village = new VillageSystem(this, { ...cfg, villagerDef: entityDefs[cfg.villagerType] });
    for (const { type, layer, x } of cfg.startingBuildings ?? []) this.raiseBuilding(type, layer, x);

    this.villageMarks = this.add.graphics().setDepth(rowDepth(LAYERS.COUNT));
    this.nameTag = this.add.text(0, 0, '', {
      fontFamily: '"IM Fell English", serif', fontSize: '14px', color: '#1a0f07',
    }).setOrigin(0.5, 1).setDepth(rowDepth(LAYERS.COUNT));

    this.input.mouse?.disableContextMenu();
    this.input.keyboard?.on('keydown-ESC', () => { this.village.placing = null; });
    if (!TOUCH) this.input.on('pointerdown', pointer => {
      if (this.village.placing) {
        if (pointer.rightButtonDown()) this.village.placing = null;
        else if (pointer.x < SCREEN.WIDTH) {
          this._aimPlacement(pointer);
          this.village.confirmPlacement();
        }
        return;
      }
      if (pointer.x < SCREEN.WIDTH) this.pick(pointer);
    });
    this.village.tick();   // founders arrive
  }

  // Sprites for one plot's crop, spread across its share of the field
  _plantPlot({ crop, x, drawnWidth, plots, layerIndex }, plot, index) {
    const { groundY, scale } = this.layers[layerIndex];
    const { plants } = crop;
    for (let i = 0; i < plants; i++) {
      const along  = (index + (i + 0.5) / plants) / plots.length;
      const jitter = ((index * plants + i) * 0.618) % 1;          // fixed, uneven
      const front  = i % 3 === 1;                                  // some stand in front of the farmer
      const px     = x + drawnWidth * along + (jitter - 0.5) * 6;
      const py     = groundY - (front ? 1 : 6) * scale;
      const sprite = this.textures.exists(`${crop.art}_1`)
        ? this.add.image(px, py, `${crop.art}_1`)
        : this.add.rectangle(px, py, 5, 40, crop.color);
      sprite.setOrigin(0.5, 1).setDepth(rowDepth(layerIndex) + (front ? 0.002 : -0.015)).setVisible(false);
      plot.plants.push({ sprite, vigour: 0.85 + jitter * 0.3 });
    }
  }

  // Crops change picture as they grow, swell in between, and sway
  _renderCrops() {
    const sway = this.time.now / 700;
    for (const { crop, plots, layerIndex } of this.village.buildings) {
      const { scale } = this.layers[layerIndex];
      for (const { growth, plants } of plots) {
        for (const { sprite, vigour } of plants) {
          sprite.setVisible(growth !== null);
          if (growth === null) continue;
          const stage = growth >= 1 ? crop.stages : 1 + Math.floor(growth * (crop.stages - 1));
          if (sprite.setTexture) sprite.setTexture(`${crop.art}_${stage}`);
          sprite.setScale(crop.height * (0.2 + 0.8 * growth) * vigour * scale / sprite.height);
          sprite.setAngle(Math.sin(sway + sprite.x * 0.03) * 2.5 * growth);
        }
      }
    }
  }

  // A hovel with a couple settled in rocks on its foundations, in fits and starts
  _shake({ sprite, settled, x, layerIndex }) {
    const busy = settled > 0 && settled % 150 < 90;
    const rock = busy ? Math.sin(settled * 0.55) * Math.sin((settled % 150) / 90 * Math.PI) : 0;
    sprite.setPosition(x + rock * 2.5 * this.layers[layerIndex].scale, this.layers[layerIndex].groundY);
    sprite.setAngle(rock * 1.2);
  }

  // Job colors, work progress, and the selected villager's name
  // Little stitched stars over someone's head: how good they are at their job
  _drawStars(g, x, y, count, scale) {
    const r = 4.5 * scale;
    for (let i = 0; i < count; i++) {
      const cx = x + (i - (count - 1) / 2) * r * 2.3;
      const points = Array.from({ length: 10 }, (_, k) => {
        const reach = k % 2 ? r * 0.45 : r;
        const angle = -Math.PI / 2 + k * Math.PI / 5;
        return { x: cx + reach * Math.cos(angle), y: y + reach * Math.sin(angle) };
      });
      g.fillStyle(STITCH.ochre, 1).fillPoints(points, true);
      g.lineStyle(1, STITCH.navy, 1).strokePoints(points, true);
    }
  }

  // The image of this one locked up, if there is any
  _stocksArt(ent) {
    const key = `${ent.sentence?.building.type}_${ent.garb?.art ?? ent.skin?.art ?? ent.s_type}`.toLowerCase();
    return this.textures.exists(key) ? key : null;
  }

  _drawnInStocks(ent) {
    return ent.locked && !!this._stocksArt(ent);
  }

  _renderStocks(building) {
    const { sprite, prisoner, type } = building;
    if (!sprite.setTexture) return;
    const key = (prisoner?.locked && this._stocksArt(prisoner)) || type.toLowerCase();
    if (sprite.texture.key !== key) sprite.setTexture(key);
    if (prisoner?.locked && prisoner.poxy) sprite.setTint(SICKLY);
    else sprite.clearTint();
  }

  // What people are heard to say, and a little cloud over those with something on their mind
  _renderMurmurs(g) {
    const { villagers, conscience } = this.village;
    if (!conscience) return;
    const heard = ent => ent.murmur && !ent.indoors && ent.sprite && villagers.includes(ent);
    for (const ent of villagers) {
      if (heard(ent) && !this.murmurs.has(ent)) this.murmurs.set(ent, DoorRibbon.ofPerson(this, ent));
      if (!ent.indoors && !ent.locked && ent.sprite && conscience.isTroubled(ent)) this._drawGloom(g, ent);
    }
    for (const [ent, ribbon] of this.murmurs) {
      if (heard(ent)) ribbon.render();
      else {
        ribbon.destroy();
        this.murmurs.delete(ent);
      }
    }
  }

  _drawGloom(g, ent) {
    const { scale } = this.layers[ent.layerIndex];
    const x = ent.x + ent.drawnWidth / 2;
    const y = ent.sprite.y - (ent.height + (this.village.starsOf(ent) ? 32 : 18)) * scale;
    const puffs = [[-9, 1, 6], [9, 1, 6], [0, -3, 8]];
    for (const [dx, dy, r] of puffs) g.fillStyle(STITCH.navy, 1).fillCircle(x + dx * scale, y + dy * scale, (r + 1.8) * scale);
    for (const [dx, dy, r] of puffs) g.fillStyle(0x8b97a0, 1).fillCircle(x + dx * scale, y + dy * scale, r * scale);
    g.lineStyle(1.5, 0x5b7c99, 1);
    for (let i = -1; i <= 1; i++) {
      const fall = (this.time.now / 90 + i * 3 + 6) % 7;
      g.lineBetween(x + i * 7 * scale, y + (8 + fall) * scale, x + (i * 7 - 1) * scale, y + (12 + fall) * scale);
    }
  }

  _renderVillage() {
    this._renderCrops();
    this._renderGhost();
    this.king?.render();
    const g = this.villageMarks.clear();
    // The rope the guard hauls on
    for (const ent of this.village.villagers) {
      const { guard, collared } = ent.sentence ?? {};
      if (!collared || ent.locked || !ent.sprite || !guard.sprite) continue;
      const waist = who => [who.sprite.x, who.sprite.y - 30 * rowScale(who.layerIndex)];   // follows them between rows
      g.lineStyle(2, 0x7a5a3a, 1).lineBetween(...waist(guard), ...waist(ent));
    }
    for (const building of this.village.buildings) {
      // A sign hung out while the batch is fresh
      if (building.fresh > 0 && !building.stakeSprite && this.textures.exists(building.stake)) {
        const row = this.layers[building.layerIndex];
        building.stakeSprite = this.add.image(building.x + building.drawnWidth, row.groundY, building.stake)
          .setOrigin(0.6, 1).setScale(row.scale * 0.5).setDepth(rowDepth(building.layerIndex) - 0.019);
      }
      building.stakeSprite?.setVisible(building.fresh > 0 && building.isSound);
      if (building.sails) {
        // Idling in the breeze, whirling when grain comes in
        building.sails.angle += 0.25 + building.bustle * 4 + (this.wind?.force ?? 0) * 3;
        building.bustle = Math.max(0, building.bustle - 0.005);
      }
      if (building.family) this._shake(building);
      if (building.outcry) building.ribbon ??= DoorRibbon.ofBuilding(this, building);
      building.ribbon?.render();
      if (building.holds) this._renderStocks(building);
      if (building.settled > 0) {
        const { groundY, scale } = this.layers[building.layerIndex];
        const top = groundY - building.height * scale - 8;
        g.fillStyle(PALETTE.ink, 0.35).fillRect(building.x, top, building.drawnWidth, 4);
        g.fillStyle(PALETTE.bloodRed, 1).fillRect(building.x, top, building.drawnWidth * Math.min(1, building.settled / building.family.ticks), 4);
      }
    }
    for (const ent of this.village.villagers) {
      if (ent.indoors) continue;
      const { scale } = this.layers[ent.layerIndex];
      const top = ent.sprite.y - ent.height * scale;
      const w   = ent.width * scale;
      const job = this.village.jobs[ent.job];

      if (ent.shownJob !== ent.job) {
        ent.shownJob = ent.job;
        const base = this.registry.get('config').entityDefs[ent.s_type].color;
        ent.sprite.setFillStyle?.(job?.color ?? base);   // placeholders only
      }
      if (ent.entState === ENTITY_STATES.WORK && ent.focus?.name === PRIORITIES.WORK && job) {
        g.fillStyle(PALETTE.ink, 0.35).fillRect(ent.x, top - 8, w, 4);
        g.fillStyle(PALETTE.mossGreen, 1).fillRect(ent.x, top - 8, w * this.village.progress(ent), 4);
      }
      if (!ent.locked) this._drawStars(g, ent.x + w / 2, top - 14 * scale, this.village.starsOf(ent), scale);
      if (ent === this.village.selected) {
        g.lineStyle(2, PALETTE.bloodRed, 1).strokeRect(ent.x - 3, top - 3, w + 6, ent.height * scale + 6);
        this.nameTag.setPosition(ent.x + w / 2, top - (this.village.starsOf(ent) ? 20 * scale : 10)).setText(ent.name);
      }
    }
    this._renderMurmurs(g);
    this.nameTag.setVisible(!!this.village.selected);
  }

  // Hit by a full stein: drunk on the spot
  _soak(ent) {
    ent.pints += ALE.SOAKED;
    this.gore.foam(ent);
    if (!this.textures.exists('ale_splash')) return;
    const { groundY, scale } = this.layers[ent.layerIndex];
    const splash = this.add.image(ent.x + ent.drawnWidth / 2, groundY - ent.height * scale * 0.6, 'ale_splash')
      .setDepth(rowDepth(ent.layerIndex) + 0.45).setScale(scale * 0.15);
    this.tweens.add({ targets: splash, scale: scale * 0.5, duration: 160, ease: 'Back.Out' });
    this.tweens.add({ targets: splash, alpha: 0, delay: 260, duration: 260, onComplete: () => splash.destroy() });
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

  // config.wanderers: { first, every: [min, max], pairChance, max, layers, types }
  // Creatures a new building attracts stroll in along its row, from alternate sides.
  // They take no wanderer's place, so they never keep monsters away.
  drawIn(types, row) {
    const first = Math.random() < 0.5 ? -1 : 1;
    types.forEach((type, i) => {
      const ent = this.enterFromEdge(type, row, i % 2 ? -first : first);
      if (!ent) return;
      ent.attracted = true;
      if (ent.petName) this.village.notify(`${ent.petName} the ${ent.kind} has come to see what the fuss is about.`);
    });
  }

  // The next wanderer is on its way now
  // Keep new monsters away for at least this many ticks
  holdWanderers(ticks) { this.nextWanderer = Math.max(this.nextWanderer ?? 0, ticks); }

  hastenWanderer() { if (this.registry.get('config').wanderers) this.nextWanderer = 1; }

  _tickWanderers() {
    const cfg = this.registry.get('config').wanderers;
    if (!cfg) return;
    this.nextWanderer = (this.nextWanderer ?? cfg.first) - 1;
    if (this.nextWanderer > 0) return;
    this.nextWanderer = Phaser.Math.Between(...cfg.every);

    // One of a kind, and here to stay: he takes nobody's place, and no second one comes
    const kinds = cfg.types.filter(t => !t.unique).map(t => t.type);
    const here  = type => this.layers.some(l => l.entities.some(e => e.s_type === type && e.isAlive));
    const about = this.layers.flatMap(l => l.entities).filter(e => e.isAlive && !e.penned && !e.attracted && kinds.includes(e.s_type)).length;
    const count = Math.min(cfg.max - about, Math.random() < cfg.pairChance ? 2 : 1);
    if (count <= 0) return;

    const day    = this.kingdom.get('day');
    const ready  = cfg.types.filter(t => day >= (t.fromDay ?? 1) && !(t.unique && here(t.type)));
    let roll     = Math.random() * ready.reduce((sum, t) => sum + t.weight, 0);
    const { type, pairs, omen } = ready.find(t => (roll -= t.weight) < 0) ?? ready[0];
    const row    = Phaser.Utils.Array.GetRandom(cfg.layers);
    if (omen) {
      this.sky.sendComet();
      this.sky.react('horror', { ticks: 300, weight: 2 });
    }
    const side   = Math.random() < 0.5 ? -1 : 1;
    for (let i = 0; i < (pairs ? count : 1); i++) {
      const ent = this.enterFromEdge(type, row, side);
      if (ent) ent.x += side * i * ent.drawnWidth * 1.5;
      if (ent?.petName) this.village.notify(`${ent.petName} the ${ent.kind} has wandered in.`);
    }
  }

  _removeGone() {
    for (const layer of this.layers) {
      if (!layer.entities.some(e => e.isGone)) continue;
      layer.entities = layer.entities.filter(ent => {
        if (!ent.isGone) return true;
        ent.sprite?.destroy();
        ent.worn?.forEach(w => w.destroy());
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
    // Fliers bob in the air, and come down to eat, or to die
    if (host.hover && host === ent) {
      const aloft = ent.isAlive && ent.entState !== ENTITY_STATES.EAT;
      const goal  = aloft ? ent.hover * (1 + 0.18 * Math.sin(this.time.now / 240 + ent.thinkStagger)) : 0;
      ent.air     = (ent.air ?? goal) + (goal - (ent.air ?? goal)) * 0.12;
    }
    const lift  = (ent.carrier ? host.height * scale * 0.5 : 0) + (host.air ?? 0) * scale;

    // Creature art is centred on the body; everything else starts at x
    const centring = ent.sprite.originX * ent.width * scale;
    ent.sprite.setPosition(ent.x + centring, y - lift);
    if (ent.isDrunk || ent.sprite.angle) ent.sprite.setAngle(ent.isDrunk && ent.isAlive ? 7 * Math.sin(ent.reel) : 0);
    ent.sprite.setScale(scale * (ent.size ?? 1) * (ent.spriteScale ?? 1));
    if (ent.tilt || ent.loft) this._tumble(ent, y, scale);
    else if (ent.blownOnce) this._untumble(ent);
    if (ent.vault && ent.isAlive) {
      Vault.pose(ent, ent.sprite);
    }
    const row   = host.layerIndex + (host.rowDir ?? 0) * t;
    // Carried objects sit just in front of their carrier
    ent.sprite.setDepth(rowDepth(row) + (ent.carrier ? 0.001 : 0));
    if (ent.penned && ent.isAlive) {   // between the back of the pen and its front fence
      ent.sprite.y -= ent.penned.pen.lift * scale;
      ent.sprite.setDepth(rowDepth(row) - 0.015);
    }
    if (ent.trophy) this._wearTrophies(ent, y, scale, row);
  }

  // Turning over in the air, about its middle
  _tumble(ent, y, scale) {
    const { sprite } = ent;
    if (!ent.blownOnce) ent.stoodAt = [sprite.originX, sprite.originY];
    ent.blownOnce = true;
    sprite.setOrigin(0.5, 0.5).setAngle(ent.tilt)
      .setPosition(ent.x + ent.drawnWidth / 2, y - ent.loft * scale - sprite.displayHeight / 2);
  }

  _untumble(ent) {
    ent.blownOnce = false;
    ent.sprite.setOrigin(...ent.stoodAt).setAngle(0);
  }

  // Things taken, stacked on the taker's head until it falls
  _wearTrophies(ent, feet, scale, row) {
    const { art, at, step, max, ahead = 0, drop = 0 } = { ...ent.trophy, ...ent.trophy.poses?.[ent.entState] };
    const head = (ent.sprite.flipX ? -ahead : ahead) * scale;
    // While `blind`, the newest sits down over the eyes instead of on the pile
    const over = i => ent.blind > 0 && !ent.yank && i === count - 1;
    const count = ent.isAlive && this.textures.exists(art) ? Math.min(ent.trophies, max) : 0;
    ent.worn ??= [];
    while (ent.worn.length < count) ent.worn.push(this.add.image(0, 0, art).setOrigin(0.5, 1));
    ent.worn.forEach((w, i) => w.setVisible(i < count).setScale(scale)
      .setPosition(ent.x + ent.width * scale / 2 + head, feet - (over(i) ? at - drop : at + i * step) * scale)
      .setDepth(rowDepth(row) + 0.002));
  }

  _drawBackground() {
    const sky = this.add.rectangle(0, 0, SCREEN.WIDTH, SCREEN.HEIGHT, PALETTE.parchment).setOrigin(0, 0);
    sky.setDepth(0);

    if (this.textures.exists('bg_flat')) {
      const bg      = this.add.image(0, LAYERS.HUD_OFFSET, 'bg_flat').setOrigin(0, 0);
      const bgFrame = this.textures.get('bg_flat').getSourceImage();
      bg.setScale(SCREEN.WIDTH / bgFrame.width, 1);
      bg.setDepth(2);
    }
  }

  _buildLayers() {
    // Embroidered margin along the foot of the cloth. The nearest row stands on it,
    // so whoever walks there overlaps the picture.
    if (this.textures.exists('border')) {
      this.add.image(0, SCREEN.HEIGHT, 'border').setOrigin(0, 1).setScale(0.5).setDepth(0.7);
    }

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
    this.eventSystem.onSpawn(({ type, layer, count, side }) => {
      for (let i = 0; i < count; i++) {
        const ent = this.enterFromEdge(type, layer, side);
        if (ent && side) ent.x += side * i * ent.drawnWidth * 1.5;   // a party, in file
      }
    });
  }

  _createEntity(type, layerIndex, x) {
    const cfg = this.registry.get('config');
    const def = cfg.entityDefs[type];
    if (!def || layerIndex >= this.layers.length) return null;

    const layer  = this.layers[layerIndex];
    const entity = new Entity(type, def, layerIndex, x);
    if (def.names) {   // a pet name, not one already about
      const taken = new Set(this.layers.flatMap(l => l.entities).filter(e => e.isAlive).map(e => e.petName));
      const free  = def.names.filter(n => !taken.has(n));
      entity.petName = Phaser.Utils.Array.GetRandom(free.length ? free : def.names);
      entity.kind    = def.kind;
    }
    this.pox?.arrive(entity);
    this._dress(entity, def, layer);
    layer.entities.push(entity);
    return entity;
  }

  // Give a creature its sprite. If its art has not arrived it is left out of the world,
  // unseen and doing nothing, until it has.
  _dress(entity, def, layer) {
    const y   = layer.groundY;
    const art = [entity.art, entity.skin?.art].find(a => a && this.art.ready(a));   // the poxy can look well for now
    let sprite;
    entity.unseen = !art;
    if (!art) {
      this.art.request(entity.art);
      sprite = this._drawPlaceholder(entity.s_type, entity.x, y, def, layer.scale, def.color).setVisible(false);
    } else if (this.textures.exists(art) || this.textures.exists(`${art}_IDLE_0`)) {
      sprite = this.add.sprite(entity.x, y, this.textures.exists(art) ? art : `${art}_IDLE_0`);
      sprite.setOrigin(0.5, 1);   // art may be wider than the body: centre it
      entity.shownArt = art;
      this._playAnim(entity, sprite);
    } else {
      sprite = this._drawPlaceholder(entity.s_type, entity.x, y, def, layer.scale, def.color);
    }
    if (def.tint) sprite.setTint?.(def.tint);
    sprite.setDepth(rowDepth(entity.layerIndex));
    entity.sprite = sprite;
  }

  // Returns false while the art is still on its way
  _unveil(ent) {
    if (!this.art.ready(ent.art)) return false;
    ent.sprite.destroy();
    this._dress(ent, this.registry.get('config').entityDefs[ent.s_type], this.layers[ent.layerIndex]);
    return true;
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
    proj.artScale = def.spriteScale ?? 1;
    proj.sprite = sprite;
  }

  _playAnim(entity, spriteOverride) {
    const sprite = spriteOverride ?? entity.sprite;
    if (!sprite?.anims) return;

    const state   = entity.entState;
    const art     = entity.shownArt ?? entity.art;   // what it is wearing, not what it is waiting for
    const animKey = `${art}_${state === ENTITY_STATES.ACT ? entity.act?.def.name : state}`;

    if (state === ENTITY_STATES.DEAD) {
      const deadKey = `${art}_DEAD`;
      if (this.textures.exists(deadKey)) {
        sprite.setTexture(deadKey);
        sprite.anims?.stop();
      }
      return;
    }

    if (state === ENTITY_STATES.WALK && entity.isDrunk && this.anims.exists(`${art}_STAGGERING`)) {
      sprite.play(`${art}_STAGGERING`, true);
    } else if (state === ENTITY_STATES.WALK && (entity.focus?.name === PRIORITIES.FOLLOW || entity.devout) && !entity.woe && this.anims.exists(`${art}_MOONING`)) {
      sprite.play(`${art}_MOONING`, true);
    } else if (this.anims.exists(animKey)) {
      sprite.play(animKey, true);
    } else if (state === ENTITY_STATES.EAT && this.anims.exists(`${art}_${ENTITY_STATES.ATTACK}`)) {
      // No EATING frames: reuse the attack animation
      sprite.play(`${art}_${ENTITY_STATES.ATTACK}`, true);
    } else if ([ENTITY_STATES.CHEER, ENTITY_STATES.SWOON, ENTITY_STATES.WEEP].includes(state) && this.anims.exists(`${art}_IDLE`)) {
      sprite.play(`${art}_IDLE`, true);
    } else if (entity.uniform === art && this.anims.exists(`${art}_IDLE`)) {
      sprite.play(`${art}_IDLE`, true);   // a work outfit has only a few poses
    }
  }

  _drawPlaceholder(type, x, y, def, scale, color) {
    const c = color ?? PALETTE.sepia;
    const r = this.add.rectangle(x, y, def.width, def.height, c).setOrigin(0, 1).setScale(scale);
    r.setStrokeStyle(1, PALETTE.ink, 0.7);
    return r;
  }
}
