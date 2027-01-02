import { Plunder } from './Plunder.js';
import { Vault } from './Vault.js';
import { SCREEN, ALE, ENTITY_STATES, DIRECTIONS, LAYERS, PANIC, PRIORITIES, QP, RUN, SHUN_GAP, THINK_EVERY, rowScale } from './constants.js';

// States that last only while something is being acted on
const BUSY = ['ATTACK', 'EAT', 'WORK', 'DRINK', 'CHEER', 'SWOON', 'WEEP', 'PREACH', 'DENOUNCE'].map(s => ENTITY_STATES[s]);

export const AISystem = {

  // Living entities, corpses and loose objects in the sight cone, nearest first.
  // Looks at the entity's own row, plus neighbours within rowSight.
  getTargetsInView(entity, rowEntities, scene = null) {
    const { reach, rows } = scene?.village?.fire?.sightOf(entity) ?? { reach: 1, rows: entity.rowSight };
    const viewRange = entity.sight * entity.drawnWidth * reach;
    const facesWest = entity.direction === DIRECTIONS.WEST;
    const startX    = facesWest ? entity.x : Math.max(0, entity.x - viewRange);
    const endX      = facesWest ? entity.x + viewRange : entity.x;
    const centre    = entity.x + entity.drawnWidth / 2;
    const found     = [];
    const raids     = scene?.village && entity.diet.includes(QP.IS_CROP);

    const scan = (row, others) => {
      const scale       = rowScale(row);
      const rowDistance = Math.abs(row - entity.layerIndex) * LAYERS.ROW_REACH;
      for (const other of others) {
        const width = other.width * scale;
        if (other.x > endX || other.x + width < startX) continue;
        // Sacred beasts are nobody's business unless the king makes them so: see HUNT
        if (other === entity || other.sacred || !AISystem.isTargetable(other)) continue;
        found.push({ other, distance: Math.abs(other.x + width / 2 - centre) + rowDistance });
      }
    };

    if (rows && scene?.layers) {
      const last = Math.min(scene.layers.length - 1, entity.layerIndex + rows);
      for (let row = Math.max(0, entity.layerIndex - rows); row <= last; row++) {
        scan(row, scene.layers[row].entities);
        if (raids) scan(row, scene.village.cropsOn(row));
      }
    } else {
      scan(entity.layerIndex, rowEntities);
      if (raids) scan(entity.layerIndex, scene.village.cropsOn(entity.layerIndex));
    }

    if (found.length > 1) found.sort((a, b) => a.distance - b.distance);
    return found.map(f => f.other);
  },

  // Known, not seen: the village says where these goals are. Null for all others.
  villageGoal(name, ent, scene, config = {}) {
    // The game's own goals: `goals.NAME` says where to head, or null
    if (config.goals?.[name]) return [config.goals[name]({ ent, scene })].filter(Boolean);
    if (name === PRIORITIES.WORK)   return [scene?.village?.goalFor(ent)].filter(Boolean);
    if (name === PRIORITIES.HIDE)   return [scene?.village?.shelterFor(ent)].filter(Boolean);
    if (name === PRIORITIES.DRINK)  return [scene?.village?.ale?.tapFor(ent)].filter(Boolean);
    if (name === PRIORITIES.FOLLOW) return [scene?.village?.fans?.goalFor(ent)].filter(Boolean);
    if (name === PRIORITIES.SERVE)  return [scene?.village?.stocks.goalFor(ent)].filter(Boolean);
    if (name === PRIORITIES.JEER)   return [scene?.village?.stocks.targetFor(ent)].filter(Boolean);
    if (name === PRIORITIES.ESCORT) return [scene?.village?.stocks.escortFor(ent)].filter(Boolean);
    if (name === PRIORITIES.DOUSE)  return [scene?.village?.fire?.goalFor(ent)].filter(Boolean);
    if (name === PRIORITIES.DUTY)   return [scene?.village?.clergy?.goalFor(ent)].filter(Boolean);
    if (name === PRIORITIES.LISTEN) return [scene?.village?.clergy?.sermonFor(ent)].filter(Boolean);
    if (name === PRIORITIES.LEAVE)  return [ent.leaving].filter(Boolean);
    if (name === PRIORITIES.PLUNDER) return [Plunder.goalFor(ent, scene)].filter(Boolean);
    if (name === PRIORITIES.HUNT)   return [scene?.village?.sacred?.goalFor(ent)].filter(Boolean);
    if (name === PRIORITIES.CULT)   return [scene?.village?.cult?.goalFor(ent)].filter(Boolean);
    if (name === PRIORITIES.CONSCIENCE) return [scene?.village?.conscience?.goalFor(ent)].filter(Boolean);
    if (name === PRIORITIES.SIEGE)  return [scene?.village?.siegeFor(ent)].filter(Boolean);
    if (name === PRIORITIES.DEFEND) return [scene?.village?.raiderFor(ent)].filter(Boolean);
    return null;
  },

  isTargetable(other) {
    return !other.carrier && !other.unseen && !other.indoors && !other.isGone && other.entState !== ENTITY_STATES.DYING;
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

  // Long weapons land from a gap away, on the same row. Striking only: eating,
  // carrying and catching the pox still take a touch.
  inReach(a, b) {
    if (!a.reach || a.layerIndex !== b.layerIndex || a.isBetweenRows || b.isBetweenRows) return false;
    const gap = Math.max(b.x - (a.x + a.drawnWidth), a.x - (b.x + b.drawnWidth));
    return gap < a.reach * rowScale(a.layerIndex);
  },

  // A grown villager standing between a fighter and what he is jabbing at
  inTheWay(ent, target) {
    const mid = e => e.x + e.drawnWidth / 2;
    const a = mid(ent), b = mid(target);
    return (AISystem._row ?? []).find(o => o !== ent && o !== target && o.villager && !o.isChild && !o.indoors
      && o.isAlive && !o.isBetweenRows && ent.isAlly(o)
      && mid(o) > Math.min(a, b) && mid(o) < Math.max(a, b)) ?? null;
  },

  processLayer(entities, config = {}, scene = null) {
    AISystem._row = entities;
    for (const ent of entities) {
      if (ent.e_type === 'SmartObj') continue;
      if (ent.unseen) continue;   // its art is on the way, and so is it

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

      if (ent.indoors) continue;   // the village decides when they come out
      if (ent.booted) continue;    // and where they land

      ent.tickTimers();
      if (ent.locked) {
        ent.stopAct?.();
        ent.panic    = 0;
        ent.entState = ENTITY_STATES.IDLE;
        continue;
      }
      if (Vault.tick(ent, scene)) continue;
      ent.advanceRow();
      if (ent.isAlive && ent.herdable && scene?.village?.pens?.steer(ent, AISystem)) continue;

      // Stand by a fresh kill until it is a corpse, unless hurt or frightened
      if (ent.meal?.entState === ENTITY_STATES.DYING) {
        ent.face(ent.meal);
        ent.entState = ENTITY_STATES.IDLE;
        ent.lookAgain();
        continue;
      }
      ent.meal = null;

      if (ent.entState === ENTITY_STATES.IDLE) {
        ent.entState = ENTITY_STATES.WALK;
      }

      if (ent.entState === ENTITY_STATES.WALK) {
        if (ent.isAt('left'))  ent.direction = DIRECTIONS.WEST;
        if (ent.isAt('right')) ent.direction = DIRECTIONS.EAST;
        if (!ent.holdX) ent.x += ent.velocity * (scene?.wind?.drag(ent) ?? 1);
      }
      ent.holdX = false;

      if (ent.carrying) {
        ent.carrying.x = ent.x;
        const atEdge = ent.isAt('left') || ent.isAt('right');
        // Villagers with somewhere to take it, or to wait for, never lose it over the edge
        const village = ent.villager && scene?.village;
        if (config.onDeliver && atEdge && !(village && (village.belongsAtMill(ent.carrying) || village.storeFor(ent.carrying)))) AISystem.deliver(ent, config, scene);
      }

      // Panic: just run, and frighten allies nearby
      if (ent.panic > 0) {
        ent.stopAct?.();
        AISystem.spreadPanic(ent, entities);
        ent.lookAgain();
        continue;
      }

      AISystem.think(ent, entities, config, scene);
      if (ent.acts) {
        if (ent.focus) ent.stopAct();
        else ent.perform();
      }
    }

    return entities;
  },

  // Between looks, keep acting on the current focus. Look again when the timer
  // runs out, or at once if the focus no longer applies.
  think(ent, entities, config, scene) {
    if (--ent.thinkTimer > 0) {
      if (!ent.focus) return;
      const { name, target } = ent.focus;
      if (AISystem.isTargetable(target) && AISystem.runPriority(name, ent, target, config, scene)) return;
    }

    ent.thinkTimer   = THINK_EVERY + ent.thinkStagger;
    ent.thinkStagger = 0;
    ent.focus        = null;

    const inView = AISystem.getTargetsInView(ent, entities, scene);
    const acted  = AISystem.decide(ent, inView, config, scene);
    if (!acted && BUSY.includes(ent.entState)) {
      ent.entState = ENTITY_STATES.WALK;
    }
  },

  // Carried object reaches a store, or leaves the screen
  deliver(ent, config, scene, store = null) {
    const obj = ent.drop();
    obj.hp = 0;
    // A craftsman may want it to work on, rather than have it counted now
    if (store && scene.village.trades?.take(store, obj)) {
      scene.village.ale?.delivered(ent, store);
      return;
    }
    config.onDeliver({ ent, obj, scene, store });
    if (store) scene.village.ale?.delivered(ent, store);
  },

  spreadPanic(ent, rowEntities) {
    const ticks = ent.panic - PANIC.SPREAD_LOSS;
    if (ticks <= 0) return;
    const radius = PANIC.RADIUS * rowScale(ent.layerIndex);
    for (const other of rowEntities) {
      if (other === ent || !other.isAlive || other.indoors || !ent.isAlly(other)) continue;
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

  // Settled on the target's row, with no more than `gap` px of ground between them
  beside(ent, target, gap) {
    if (ent.layerIndex !== target.layerIndex || ent.isBetweenRows) return false;
    const apart = Math.max(target.x - (ent.x + ent.drawnWidth), ent.x - (target.x + target.drawnWidth));
    return apart <= gap * rowScale(ent.layerIndex);
  },

  // Stay put, facing the target
  stand(ent, target, state) {
    ent.face(target);
    ent.entState = state;
    ent.holdX    = true;
    return true;
  },

  // Get out of someone's way: step onto a neighbouring row while still walking,
  // or turn back if the entity cannot change rows.
  sidestep(ent, target) {
    ent.entState = ENTITY_STATES.WALK;
    if (!ent.rowSpeed) {
      ent.turnAway(target);
      return;
    }
    const nearest = LAYERS.COUNT - 1;
    const dir = ent.isBetweenRows ? ent.rowDir : ent.layerIndex === nearest ? -1 : 1;
    ent.stepToward(ent.layerIndex + dir);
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
      const options = AISystem.villageGoal(priority.name, ent, scene, config) ?? targets;
      for (const target of options) {
        if (AISystem.runPriority(priority.name, ent, target, config, scene)) {
          ent.focus = { name: priority.name, target };
          return true;
        }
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
        // Nobody runs from a pig, least of all whoever has to fetch it
        if (target.livestock && ent.faction === 'village') return false;
        if (ent.isTipsy) {
          // Beer turns the timid into fools, if the enemy is close enough
          if (!ent.panics || Math.abs(target.x - ent.x) > ALE.BRAVE * rowScale(ent.layerIndex)) return false;
          return AISystem.chaseAndStrike(ent, target, touching);
        }
        ent.turnAway(target);
        ent.entState = ENTITY_STATES.WALK;
        ent.startPanic();
        return true;

      case PRIORITIES.PROTECT:
        if (!target.isAlive || !target.QP.includes(QP.IS_DANGEROUS) || ent.isAlly(target)) return false;
        // Some quarry is only worth it to something much larger
        if (target.bigFoes && ent.height < target.height * target.bigFoes) return false;
        return AISystem.chaseAndStrike(ent, target, touching);

      case PRIORITIES.AGGRESSION:
        if (!target.isAlive || ent.isAlly(target)) return false;
        // Some quarry is only worth it to something much larger
        if (target.bigFoes && ent.height < target.height * target.bigFoes) return false;
        return AISystem.chaseAndStrike(ent, target, touching);

      case PRIORITIES.SHUN: {
        // Keep clear of the sick, unless sick or past catching it, and of anyone with
        // a bad enough name
        if (!sameRow || target.e_type === 'SmartObj' || !ent.isAlly(target)) return false;
        const catching = target.poxy && !ent.poxy && !ent.poxImmune;
        if (!catching && !(target.villager && ent.villager && scene?.village?.conscience?.gossip.shuns(ent, target))) return false;
        const gap = Math.max(target.x - (ent.x + ent.drawnWidth), ent.x - (target.x + target.drawnWidth));
        if (gap > SHUN_GAP * rowScale(ent.layerIndex)) return false;
        AISystem.sidestep(ent, target);
        return true;
      }

      case PRIORITIES.GRUDGE:
        if (!target.isAlive || ent.memory.src !== target.id) return false;
        return AISystem.chaseAndStrike(ent, target, touching);

      case PRIORITIES.THROW:
        if (touching || !target.isAlive || ent.isAlly(target)) return false;
        if (ent.guilt > 0.4) return false;   // never again
        if (target.livestock && ent.faction === 'village') return false;
        if (!ent.carrying) {
          const fire = scene?.village?.fire;
          if (!fire?.mayThrow(ent, target) || !ent.tryAct()) return false;
          ent.face(target);
          fire.throwTorch(ent, target);
          return true;
        }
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
        if (!ent.canPickUp(target) || scene?.village?.leavesToHaulers(ent, target)) return false;
        if (!touching) return AISystem.approach(ent, target);
        return ent.pickUp(target);

      case PRIORITIES.HIDE:
        if (scene?.village?.shelterFor(ent) !== target) return false;
        if (!touching) {
          ent.hurry = ent.scared > 0;   // but nobody runs home to bed
          return AISystem.approach(ent, target);
        }
        scene.village.hide(ent, target);
        return true;

      case PRIORITIES.DEFEND:
        if (!scene?.village?.isRaiding(target)) return false;
        return AISystem.chaseAndStrike(ent, target, touching);

      case PRIORITIES.DRINK:
        if (scene?.village?.ale?.tapFor(ent) !== target) return false;
        if (!touching) return AISystem.approach(ent, target);
        scene.village.ale.drink(ent);
        return true;

      case PRIORITIES.FOLLOW:
        if (!target || scene?.village?.fans?.goalFor(ent) !== target) return false;
        return scene.village.fans.follow(ent, target, () => AISystem.approach(ent, target));

      case PRIORITIES.SERVE:
        if (!target || scene?.village?.stocks.goalFor(ent) !== target) return false;
        if (ent.sentence.guard) return scene.village.stocks.resist(ent, (a, b) => AISystem.approach(a, b));
        if (!touching) return AISystem.approach(ent, target);
        scene.village.stocks.lock(ent);
        return true;

      case PRIORITIES.ESCORT:
        if (!target || scene?.village?.stocks.escortFor(ent) !== target) return false;
        return scene.village.stocks.escort(ent, target, touching, (a, b) => AISystem.approach(a, b));

      case PRIORITIES.JEER:
        if (!target || scene?.village?.stocks.targetFor(ent) !== target) return false;
        scene.village.stocks.jeer(ent, target);
        return true;

      case PRIORITIES.DOUSE:
        if (!target || scene?.village?.fire?.goalFor(ent) !== target) return false;
        if (!touching) return AISystem.approach(ent, target);
        scene.village.fire.douse(ent, target);
        return true;

      case PRIORITIES.DUTY:
        if (!target || scene?.village?.clergy?.goalFor(ent) !== target) return false;
        return scene.village.clergy.act(ent, target, () => AISystem.approach(ent, target));

      case PRIORITIES.LISTEN:
        if (!target || scene?.village?.clergy?.sermonFor(ent) !== target) return false;
        return scene.village.clergy.listen(ent, target, () => AISystem.approach(ent, target));

      case PRIORITIES.LEAVE:
        if (!target || ent.leaving !== target) return false;
        if (!touching) return AISystem.approach(ent, target);
        scene.village.spirits.depart(ent);
        return true;

      case PRIORITIES.PLUNDER:
        if (!target || Plunder.goalFor(ent, scene) !== target) return false;
        if (!touching) return AISystem.approach(ent, target);
        Plunder.arrive(ent, target, scene);
        return true;

      // Stand off and shoot. Shots cross rows, so there is no need to close in.
      case PRIORITIES.VOLLEY:
        if (!scene || ent.x < 0 || ent.x > SCREEN.WIDTH || !target.isAlive || target.e_type === 'SmartObj' || ent.isAlly(target) || (target.livestock && ent.faction === 'village')) return false;
        // Raiders leave wild things be. The village shoots whatever is dangerous
        if (!target.faction && !(ent.faction === 'village' && target.QP.includes(QP.IS_DANGEROUS))) return false;
        if (ent.ammo <= 0) return false;
        AISystem.stand(ent, target, ENTITY_STATES.ATTACK);
        if (ent.tryAct() && ent.ammo--) {
          const shot = scene.spawnProjectile(ent.shoots, ent, target);
          if (shot) {
            shot.damage *= ent.damage;
            // The village's arrows find their way past friends, unless the aim is off
            if (ent.faction === 'village' && Math.random() >= ent.mishap) shot.spares = ent.faction;
          }
        }
        return true;

      case PRIORITIES.HUNT:
        if (!target || scene?.village?.sacred?.goalFor(ent) !== target) return false;
        return AISystem.chaseAndStrike(ent, target, touching);

      case PRIORITIES.CULT:
        if (!target || scene?.village?.cult?.goalFor(ent) !== target) return false;
        return scene.village.cult.act(ent, target, () => AISystem.approach(ent, target));

      case PRIORITIES.CONSCIENCE:
        if (!target || scene?.village?.conscience?.goalFor(ent) !== target) return false;
        return scene.village.conscience.act(ent, target, touching, () => AISystem.approach(ent, target));

      case PRIORITIES.SIEGE:
        if (scene?.village?.siegeFor(ent) !== target) return false;
        return AISystem.chaseAndStrike(ent, target, touching);

      case PRIORITIES.WORK:
        if (scene?.village?.goalFor(ent) !== target) return false;
        if (!touching) return AISystem.approach(ent, target);
        if (!ent.carrying) scene.village.work(ent);
        else if (config.onDeliver) {
          target.building.bustle = 1;
          AISystem.deliver(ent, config, scene, target.building);
        }
        return true;

      default:
        return false;
    }
  },

  // Returns false if the target cannot be reached, or the attacker's hands are full:
  // a loaded creature can only THROW.
  chaseAndStrike(ent, target, touching) {
    if (ent.carrying) return false;
    // The village does not butcher its own supper; that is left to outsiders
    if (target.livestock && ent.faction === 'village') return false;
    if (!touching && !AISystem.inReach(ent, target)) {
      ent.hurry = AISystem.beside(ent, target, RUN.CHARGE);   // the last stretch at a run
      return AISystem.approach(ent, target);
    }
    ent.face(target);
    ent.entState = ENTITY_STATES.ATTACK;
    // The clumsy sometimes skewer whoever is in between instead
    const friend = ent.mishap && ent.cooldown <= 0 ? AISystem.inTheWay(ent, target) : null;
    if (friend && Math.random() < ent.mishap) {
      if (ent.strike(friend)) ent.oops = friend;
    } else ent.strike(target);
    return true;
  },
};
