import { ENTITY_STATES, DIRECTIONS, PRIORITIES, QP, SCREEN } from './constants.js';

export const AISystem = {

  getTargetsInView(entity, layerEntities) {
    const viewRange = entity.sight * entity.width;
    let startX, endX;

    if (entity.direction === DIRECTIONS.WEST) {
      startX = entity.x;
      endX   = entity.x + viewRange;
    } else {
      startX = Math.max(0, entity.x - viewRange);
      endX   = entity.x;
    }

    return layerEntities.filter(other => {
      if (other.id === entity.id) return false;
      return other.x + other.width >= startX && other.x <= endX;
    });
  },

  collision(a, b, scale = 1) {
    return (
      a.x < b.x + b.width * scale &&
      a.x + a.width * scale > b.x
    );
  },

  processLayer(entities, layerScale) {
    for (const ent of entities) {
      if (ent.e_type === 'SmartObj') continue;
      if (ent.entState === ENTITY_STATES.DEAD) continue;

      if (ent.currentHP <= 0) {
        ent.entState = ENTITY_STATES.DYING;
        continue;
      }

      if (ent.entState === ENTITY_STATES.DYING) {
        ent.entState = ENTITY_STATES.DEAD;
        continue;
      }

      if (ent.entState === ENTITY_STATES.IDLE) {
        ent.entState = ENTITY_STATES.WALK;
      }

      if (ent.entState === ENTITY_STATES.WALK) {
        if (ent.isAt('left'))  ent.direction = DIRECTIONS.WEST;
        if (ent.isAt('right')) ent.direction = DIRECTIONS.EAST;
        ent.x += ent.direction === DIRECTIONS.WEST ? ent.speed : -ent.speed;
      }

      const inView = AISystem.getTargetsInView(ent, entities);
      if (inView.length > 0) {
        AISystem.decide(ent, inView[0], layerScale);
      } else if (ent.entState === ENTITY_STATES.ATTACK) {
        ent.entState = ENTITY_STATES.WALK;
      }
    }

    return entities;
  },

  decide(ent, target, layerScale) {
    const priority = ent.topPriority();
    if (!priority) return;

    const touching = AISystem.collision(ent, target, layerScale);

    switch (priority.name) {
      case PRIORITIES.SURVIVAL:
        ent.turnAway(target);
        ent.entState = ENTITY_STATES.WALK;
        break;

      case PRIORITIES.PROTECT:
        if (target.QP.includes(QP.IS_DANGEROUS)) {
          ent.face(target);
          if (touching) {
            ent.entState = ENTITY_STATES.ATTACK;
            target.takeDamage(1);
          } else {
            ent.entState = ENTITY_STATES.WALK;
          }
        }
        break;

      case PRIORITIES.AGGRESSION:
        ent.face(target);
        if (touching) {
          ent.entState = ENTITY_STATES.ATTACK;
          target.takeDamage(1);
          if (target.e_type === 'Entity') {
            target.memory = { type: 'ATTACKED_BY', src: ent.id };
          }
        } else {
          ent.entState = ENTITY_STATES.WALK;
        }
        break;

      case PRIORITIES.FOOD:
        if (target.QP.includes(QP.IS_EDIBLE)) {
          ent.face(target);
          if (touching) {
            ent.entState = ENTITY_STATES.ATTACK;
            target.takeDamage(1);
            ent.heal(1);
          } else {
            ent.entState = ENTITY_STATES.WALK;
          }
        }
        break;

      case PRIORITIES.GREED:
        if (target.QP.includes(QP.IS_VALUABLE) || target.QP.includes(QP.IS_CARRYABLE)) {
          ent.face(target);
          ent.entState = ENTITY_STATES.WALK;
        }
        break;

      default:
        break;
    }
  },
};
