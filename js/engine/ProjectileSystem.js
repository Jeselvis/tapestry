import { CHILD_RISK, ENTITY_STATES, SCREEN, rowScale, rowDepth } from './constants.js';

let _pid = 0;

export class Projectile {
  constructor(defName, def, layerIndex, x, dx, dLayer, ownerId) {
    this.id            = `proj_${_pid++}`;
    this.defName       = defName;
    this.layerIndex    = layerIndex;
    this.layerProgress = 0;      // 0–1 fraction of travel toward next layer
    this.x             = x;
    this.dx            = dx;     // true speed, signed (positive = right); pixels = dx × row scale
    this.dLayer        = dLayer; // layer depth change/tick (positive = toward viewer)
    this.targetLayer   = null;   // row to stop crossing at, if aimed at an entity
    this.damage        = def.damage  ?? 1;
    this.width         = def.width   ?? 12;
    this.height        = def.height  ?? 4;
    this.ownerId       = ownerId;
    this.owner         = null;
    this.mark          = null;   // if set, it passes by everyone else
    this.dead          = false;
    this.sprite        = null;
  }
}

// Bigger things fly slower and hit harder
export function throwStats(bulk) {
  return {
    speed:  Math.min(7, Math.max(3.5, 8 - bulk / 12)),
    damage: bulk < 30 ? 1 : bulk < 45 ? 2 : 3,
  };
}

export const ProjectileSystem = {

  // Create a projectile aimed at a target entity or a plain x position.
  // Without an explicit dLayer it stays on its row, unless the target entity
  // is on another row, in which case it crosses rows to reach it.
  spawn(defName, def, sourceEntity, target, dLayer) {
    const isEntity = typeof target === 'object';
    const targetX  = isEntity ? target.x : target;
    const speed    = def.speed ?? 6;
    const dx       = targetX > sourceEntity.x ? speed : -speed;
    const rowDrift = dLayer ?? (isEntity ? ProjectileSystem.aimRows(def, sourceEntity, target, speed) : 0);
    const proj = new Projectile(defName, def, sourceEntity.layerIndex, sourceEntity.x, dx, rowDrift, sourceEntity.id);
    proj.owner = sourceEntity;
    proj.spin  = def.spin;
    proj.stray = Math.random() < CHILD_RISK;
    if (isEntity && dLayer === undefined) proj.targetLayer = target.layerIndex;
    return proj;
  },

  // Rows per tick needed to be on the target's row on reaching its near edge,
  // assuming the target keeps walking the way it is now.
  aimRows(def, source, target, speed) {
    const rows = target.layerIndex - source.layerIndex;
    if (rows === 0) return 0;
    const toRight = target.x > source.x;
    const gap = toRight
      ? target.x - source.x - (def.width ?? 12)
      : source.x - (target.x + target.width) - (def.width ?? 12);
    const receding   = (target.velocity ?? 0) * (toRight ? 1 : -1);
    // Pixel speed changes on each row crossed before the target's own
    let scaleSum = 0;
    for (let row = source.layerIndex; row !== target.layerIndex; row += Math.sign(rows)) scaleSum += rowScale(row);
    const pixelSpeed = speed * scaleSum / Math.abs(rows);
    const closing    = Math.max(1, pixelSpeed - receding);
    const ticks      = Math.max(1, Math.floor(gap / closing));
    return Math.max(-1, Math.min(1, rows / ticks));
  },

  tick(projectiles, layers) {
    for (const proj of projectiles) {
      if (proj.dead) continue;

      if (proj.lob && ++proj.lob.t >= proj.lob.ticks) { proj.dead = true; continue; }

      // Horizontal movement
      proj.x += proj.dx * rowScale(proj.layerIndex);

      // Off-screen — kill
      if (proj.x < -proj.width || proj.x > SCREEN.WIDTH + proj.width) {
        proj.dead = true;
        continue;
      }

      // Layer crossing
      proj.layerProgress += Math.abs(proj.dLayer);

      if (proj.layerProgress >= 1) {
        proj.layerProgress -= 1;
        const nextLayer = proj.layerIndex + (proj.dLayer >= 0 ? 1 : -1);

        if (nextLayer < 0 || nextLayer >= layers.length) {
          proj.dead = true;
          continue;
        }

        proj.layerIndex = nextLayer;
        if (nextLayer === proj.targetLayer) proj.dLayer = 0;
      }
    }

    // Dead projectiles stay in the list so the scene can destroy their sprites.
    return projectiles;
  },

  // Match sprites to current row scale + position. Once per drawn frame.
  placeSprites(projectiles, layers) {
    for (const proj of projectiles) {
      const layer = layers[proj.layerIndex];
      if (!proj.sprite || !layer) continue;
      const rise = proj.lob ? Math.sin(Math.PI * proj.lob.t / proj.lob.ticks) * proj.lob.height : 0;
      proj.sprite.setPosition(proj.x, layer.groundY - layer.scale * (20 + rise)); // hover above ground
      proj.sprite.setScale(layer.scale * (proj.artScale ?? 1));
      proj.sprite.setDepth(rowDepth(proj.layerIndex + 0.5));
      if (proj.spin) proj.sprite.rotation += proj.spin * Math.sign(proj.dx);
    }
  },

  // Check projectile hits against entities on the same layer.
  // Returns array of { projectile, entity } hit pairs.
  checkHits(projectiles, layers) {
    const hits = [];

    for (const proj of projectiles) {
      if (proj.dead) continue;

      const layer = layers[proj.layerIndex];
      if (!layer) continue;

      for (const ent of layer.entities) {
        if (proj.mark && proj.mark !== ent) continue;
        if (proj.spares && (ent.faction === proj.spares || ent.livestock)) continue;
        // People take care around their own children. It is not always enough
        if (ent.isChild && !proj.stray && proj.owner && ent.isAlly(proj.owner)) continue;
        if (ent.id === proj.ownerId || ent.carrier || ent.isLitter || ent.indoors || ent.sacred) continue;
        if (ent.entState === ENTITY_STATES.DEAD || ent.entState === ENTITY_STATES.DYING) continue;

        // Projectile sprites are centred on x; entity sprites start at x
        const half = proj.width * layer.scale / 2;

        if (proj.x - half < ent.x + ent.drawnWidth && proj.x + half > ent.x) {
          hits.push({ projectile: proj, entity: ent });
          proj.dead = true;
          break;
        }
      }
    }

    return hits;
  },
};
