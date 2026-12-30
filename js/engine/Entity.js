import { ENTITY_STATES, DIRECTIONS, SCREEN } from './constants.js';

let _uid = 0;

export class Entity {
  constructor(type, def, layerIndex, x) {
    this.id         = `${type}_${_uid++}`;
    this.s_type     = type;
    this.e_type     = def.e_type;
    this.QP         = [...(def.QP ?? [])];
    this.layerIndex = layerIndex;
    this.x          = x;
    this.width      = def.width  ?? 40;
    this.height     = def.height ?? 50;
    this.currentHP  = def.initHP ?? def.hp ?? 2;
    this.maxHP      = def.maxHP  ?? def.initHP ?? def.hp ?? 2;
    this.sight      = def.sight  ?? 1;
    this.speed      = def.speed  ?? 1;
    this.priorities = def.priorities ? [...def.priorities] : [];
    this.entState   = ENTITY_STATES.IDLE;
    this.direction  = Math.round(Math.random());
    this.memory     = {};
    this.sprite     = null;
  }

  topPriority() {
    if (!this.priorities.length) return null;
    return [...this.priorities].sort((a, b) => b.score - a.score)[0];
  }

  face(target) {
    this.direction = this.x < target.x ? DIRECTIONS.WEST : DIRECTIONS.EAST;
  }

  turnAway(target) {
    this.direction = this.x < target.x ? DIRECTIONS.EAST : DIRECTIONS.WEST;
  }

  takeDamage(amount = 1) {
    this.currentHP -= amount;
    if (this.currentHP <= 0) {
      this.currentHP = 0;
      this.entState = ENTITY_STATES.DYING;
    }
  }

  heal(amount = 1) {
    this.currentHP = Math.min(this.maxHP, this.currentHP + amount);
  }

  isAt(screenEdge) {
    if (screenEdge === 'left')  return this.x <= 0;
    if (screenEdge === 'right') return this.x + this.width >= SCREEN.WIDTH;
    return false;
  }
}

export class SmartObj {
  constructor(type, def, layerIndex, x) {
    this.id         = `${type}_${_uid++}`;
    this.s_type     = type;
    this.e_type     = 'SmartObj';
    this.QP         = [...(def.QP ?? [])];
    this.layerIndex = layerIndex;
    this.x          = x;
    this.width      = def.width  ?? 30;
    this.height     = def.height ?? 30;
    this.hp         = def.hp     ?? 2;
    this.sprite     = null;
  }

  takeDamage(amount = 1) {
    this.hp -= amount;
  }
}
