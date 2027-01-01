// The point of a long weapon digs in, and its owner goes over the top of it,
// lands on his back and thinks about it for a while. Only a def with `vault` and
// `vaultTip` (where the point is in its art, from the middle of the feet) does this.
import { SCREEN, ENTITY_STATES, DIRECTIONS, rowScale } from './constants.js';

const PLANT = 12, SWING = 42, DOWN = 90;       // ticks
const DIP = 22, OVER = 150;                    // degrees the pike has turned
const THROW = 1.7;                             // lands this many pike lengths on

const ahead = ent => ent.direction === DIRECTIONS.EAST ? -1 : 1;
const travel = ent => THROW * ent.vaultTip[0] * ent.spriteScale * rowScale(ent.layerIndex) * ahead(ent);

export const Vault = {
  // Runs every tick. True while he is in no state to do anything else.
  tick(ent, scene) {
    if (!ent.vault) {
      if (!ent.vaultChance || !ent.vaultTip || ent.entState !== ENTITY_STATES.WALK || !ent.velocity
        || ent.rowProgress > 0 || ent.carrying || Math.random() >= ent.vaultChance) return false;
      const land = ent.x + travel(ent);
      if (land < 0 || land > SCREEN.WIDTH - ent.drawnWidth) return false;   // not off the edge of the cloth
      ent.vault = { t: 0, land };
      scene?.village?.notify(`${ent.name ?? 'A pikeman'} has invented the pole vault!`);
    }
    ent.entState = ENTITY_STATES.IDLE;
    ent.vault.t++;
    if (ent.vault.t === PLANT + SWING) { ent.vault.from = ent.x; ent.x = ent.vault.land; }
    if (ent.vault.t >= PLANT + SWING + DOWN) {
      ent.vault = null;
      ent.shownState = null;   // back to its animations
      ent.lookAgain();
    }
    return true;
  },

  // Pose the sprite, which has already been placed standing at (ent.x)
  pose(ent, sprite) {
    const { t } = ent.vault;
    const art = ent.shownArt ?? ent.art;
    const flying = t < PLANT + SWING;
    sprite.anims?.stop();
    sprite.setFrame(flying ? `${art}_ATTACKING_00` : `${art}_DYING_07`);
    ent.shownState = ent.entState;   // or the renderer restarts the animation
    ent.shownAct   = ent.actCount;
    if (!flying) return sprite.setAngle(0);

    const dir = ahead(ent);
    const dx = ent.vaultTip[0] * sprite.scaleX * dir, dy = -ent.vaultTip[1] * sprite.scaleY;
    const dip = Math.min(1, t / PLANT), swing = Math.max(0, t - PLANT) / SWING;
    const turn = (DIP * dip + (OVER - DIP) * swing) * dir;
    const rad = turn * Math.PI / 180;
    // Hold the point still, and turn the rest of him around it
    const tipX = sprite.x + dx, tipY = sprite.y + dy * (1 - dip);
    sprite.setPosition(
      tipX - (dx * Math.cos(rad) - dy * Math.sin(rad)),
      tipY - (dx * Math.sin(rad) + dy * Math.cos(rad)),
    );
    sprite.setAngle(turn);
  },
};
