import { ENTITY_STATES, DIRECTIONS, LAYERS, PANIC, PRIORITIES, QP, rowScale } from './constants.js';

export const AISystem = {

  // Living entities, corpses and loose objects in the sight cone, nearest first.
  getTargetsInView(entity, layerEntities) {
    const viewRange = entity.sight * entity.drawnWidth;
    let startX, endX;

    if (entity.direction === DIRECTIONS.WEST) {
      startX = entity.x;
      endX   = entity.x + viewRange;
    } else {
      startX = Math.max(0, entity.x - viewRange);
      endX   = entity.x;
    }

    const centre   = e => e.x + e.drawnWidth / 2;
    const distance = e => Math.abs(centre(e) - centre(entity))
      + Math.abs(e.layerIndex - entity.layerIndex) * LAYERS.ROW_HEIGHT;

    return layerEntities.filter(other => {
      if (other.id === entity.id) return false;
      if (other.carrier || other.isGone) return false;
      if (other.entState === ENTITY_STATES.DYING) return false;
      return other.x + other.drawnWidth >= startX && other.x <= endX;
    }).sort((a, b) => distance(a) - distance(b));
  },

  // Entities on every row this entity can see. Its own row only, unless rowSight is set.
  visibleEntities(entity, rowEntities, scene) {
    if (!entity.rowSight || !scene?.layers) return rowEntities;
    return scene.layers
      .filter(l => Math.abs(l.distance - entity.layerIndex) <= entity.rowSight)
      .flatMap(l => l.entities);
  },

  // Horizontal overlap as drawn. Says nothing about rows: see canTouch.
  collision(a, b) {
    return a.x < b.x + b.drawnWidth && a.x + a.drawnWidth > b.x;
  },

  // Close enough to hit, eat or grab: overlapping, on the same row,
  // and neither of them mid-step between rows.
  canTouch(a, b) {
    return a.layerIndex === b.layerIndex
      && !a.isBetweenRows && !b.isBetweenRows
      && AISystem.collision(a, b);
  },

  processLayer(entities, config = {}, scene = null) {
    for (const ent of entities) {
      if (ent.e_type === 'SmartObj') continue;

      if (ent.entState === ENTITY_STATES.DEAD) {
        if (--ent.decayTicks === 0 && ent.corpseHP > 0) config.onCorpseDecay?.({ ent, scene });
        continue;
      }

      if (ent.entState === ENTITY_STATES.DYING) {
        if (--ent.dyingTicks <= 0) ent.becomeCorpse();
        continue;
      }

      if (ent.currentHP <= 0) {
        ent.die();
        continue;
      }

      ent.tickTimers();
      ent.advanceRow();

      // Stand by a fresh kill until it is a corpse, unless hurt or frightened
      if (ent.meal?.entState === ENTITY_STATES.DYING) {
        ent.face(ent.meal);
        ent.entState = ENTITY_STATES.IDLE;
        continue;
      }
      ent.meal = null;

      if (ent.entState === ENTITY_STATES.IDLE) {
        ent.entState = ENTITY_STATES.WALK;
      }

      if (ent.entState === ENTITY_STATES.WALK) {
        if (ent.isAt('left'))  ent.direction = DIRECTIONS.WEST;
        if (ent.isAt('right')) ent.direction = DIRECTIONS.EAST;
        if (!ent.holdX) ent.x += ent.velocity;
      }
      ent.holdX = false;

      if (ent.carrying) {
        ent.carrying.x = ent.x;
        if (config.onDeliver && (ent.isAt('left') || ent.isAt('right'))) AISystem.deliver(ent, config, scene);
      }

      // Panic: just run, and frighten allies nearby
      if (ent.panic > 0) {
        AISystem.spreadPanic(ent, entities);
        continue;
      }

      const inView = AISystem.getTargetsInView(ent, AISystem.visibleEntities(ent, entities, scene));
      const acted  = AISystem.decide(ent, inView, config, scene);
      if (!acted && (ent.entState === ENTITY_STATES.ATTACK || ent.entState === ENTITY_STATES.EAT)) {
        ent.entState = ENTITY_STATES.WALK;
      }
    }

    return entities;
  },

  // Carried object leaves the screen with its carrier's blessing
  deliver(ent, config, scene) {
    const obj = ent.drop();
    obj.hp = 0;
    config.onDeliver({ ent, obj, scene });
  },

  spreadPanic(ent, rowEntities) {
    const ticks = ent.panic - PANIC.SPREAD_LOSS;
    if (ticks <= 0) return;
    const radius = PANIC.RADIUS * rowScale(ent.layerIndex);
    for (const other of rowEntities) {
      if (other === ent || !other.isAlive || !ent.isAlly(other)) continue;
      if (Math.abs(other.x - ent.x) > radius || other.panic > 0) continue;
      if (other.startPanic(ticks)) other.direction = ent.direction;
    }
  },

  // Walk toward a target, changing rows if needed.
  // Returns false if it is on another row and the entity cannot change rows.
  approach(ent, target) {
    const sameRow = ent.layerIndex === target.layerIndex;
    if (!sameRow && !ent.rowSpeed) return false;
    ent.face(target);
    ent.entState = ENTITY_STATES.WALK;
    ent.holdX = AISystem.collision(ent, target);
    if (!sameRow && !AISystem.shouldWaitFor(ent, target)) ent.stepToward(target.layerIndex);
    return true;
  },

  // Two entities chasing each other would swap rows forever.
  // The one further into its step goes; the other waits.
  shouldWaitFor(ent, target) {
    if (!target.isBetweenRows || target.layerIndex + target.rowDir !== ent.layerIndex) return false;
    if (target.rowProgress !== ent.rowProgress) return target.rowProgress > ent.rowProgress;
    return target.id < ent.id;
  },

  // Tries priorities from highest score down, each against targets nearest first.
  // The first pair that applies wins. Returns false if nothing applied.
  decide(ent, targets, config = {}, scene = null) {
    for (const priority of ent.sortedPriorities()) {
      for (const target of targets) {
        if (AISystem.runPriority(priority.name, ent, target, config, scene)) return true;
      }
    }
    return false;
  },

  // Returns true if the priority applied to this target.
  runPriority(name, ent, target, config = {}, scene = null) {
    const sameRow  = ent.layerIndex === target.layerIndex;
    const touching = AISystem.canTouch(ent, target);

    // Game-defined behavior takes precedence over built-ins.
    // Only an explicit `false` means "does not apply, try the next option".
    const customHandler = config.behaviors?.[name];
    if (customHandler) {
      return customHandler({ ent, target, touching, sameRow, AISystem, ENTITY_STATES, QP, scene }) !== false;
    }

    switch (name) {
      case PRIORITIES.SURVIVAL:
        if (!sameRow || !target.isAlive || ent.isAlly(target)) return false;
        ent.turnAway(target);
        ent.entState = ENTITY_STATES.WALK;
        ent.startPanic();
        return true;

      case PRIORITIES.PROTECT:
        if (!target.isAlive || !target.QP.includes(QP.IS_DANGEROUS) || ent.isAlly(target)) return false;
        return AISystem.chaseAndStrike(ent, target, touching);

      case PRIORITIES.AGGRESSION:
        if (!target.isAlive || ent.isAlly(target)) return false;
        return AISystem.chaseAndStrike(ent, target, touching);

      case PRIORITIES.GRUDGE:
        if (!target.isAlive || ent.memory.src !== target.id) return false;
        return AISystem.chaseAndStrike(ent, target, touching);

      case PRIORITIES.THROW:
        if (!ent.carrying || touching || !target.isAlive || ent.isAlly(target)) return false;
        if (!scene || !ent.tryAct()) return false;
        ent.face(target);
        scene.throwCarried(ent, target);
        return true;

      case PRIORITIES.FOOD:
        if (!ent.canEat(target)) return false;
        if (!touching) return AISystem.approach(ent, target);
        ent.face(target);
        ent.eat(target);
        return true;

      case PRIORITIES.GREED:
        if (!ent.canPickUp(target)) return false;
        if (!touching) return AISystem.approach(ent, target);
        return ent.pickUp(target);

      default:
        return false;
    }
  },

  // Returns false if the target cannot be reached.
  chaseAndStrike(ent, target, touching) {
    if (!touching) return AISystem.approach(ent, target);
    ent.face(target);
    ent.entState = ENTITY_STATES.ATTACK;
    ent.strike(target);
    return true;
  },
};
