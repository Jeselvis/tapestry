import { ENTITY_STATES, FANS, rowScale } from './constants.js';

// Admirers. A performer whose job has `fans` may win over someone watching, who then
// drops everything to trail after them until kept away long enough to forget.
// job.fans: { who: name group, chance: per watcher per act, max: at once,
//             complaint: what the king says when there are that many }
export class FanSystem {
  constructor(village) {
    this.village = village;
    this.seen    = new Map();   // performer -> the act last rolled for
    this.grumbled = false;
  }

  tick() {
    const { villagers, jobs } = this.village;
    for (const star of villagers) {
      const { fans } = jobs[star.job] ?? {};
      if (!fans || !star.act || this.seen.get(star) === star.act) continue;
      this.seen.set(star, star.act);
      this._charm(star, fans);
    }
    for (const star of this.seen.keys()) if (!star.isAlive) this.seen.delete(star);
    for (const ent of villagers) this._feel(ent);
    if (!villagers.some(e => e.idol)) this.grumbled = false;
  }

  // Where FOLLOW sends this one: after their idol, or to where the idol fell
  goalFor(ent) {
    if (ent.woe > 0) return ent.mourns;
    return ent.idol?.isAlive && !(ent.scolded > 0) ? ent.idol : null;
  }

  // One tick of devotion. `approach` walks toward the target.
  follow(ent, target, approach) {
    if (ent.woe > 0) {
      if (!this._beside(ent, target, FANS.GAP)) return approach();
      return this._stand(ent, target, ENTITY_STATES.WEEP);
    }
    if (ent.faint > 0) return this._stand(ent, target, ENTITY_STATES.SWOON);

    // Each keeps her own distance, so they do not stand on one another. Once settled,
    // she lets the idol drift a little before setting off again.
    const place = this.village.villagers.filter(e => e.idol === target).indexOf(ent);
    const gap   = FANS.GAP * (1 + Math.max(0, place));
    ent.trailing = !this._beside(ent, target, ent.trailing ? gap : gap + FANS.SLACK);
    if (ent.trailing) return approach();

    if (target.locked) return this._stand(ent, target, ENTITY_STATES.WEEP);
    const { act } = target;
    if (act?.def.swoon && ent.swoonedAt !== act) {
      ent.swoonedAt = act;
      ent.faint     = FANS.FAINT;
      ent.actCount++;            // starts the animation over
      return this._stand(ent, target, ENTITY_STATES.SWOON);
    }
    return this._stand(ent, target, act ? ENTITY_STATES.CHEER : ENTITY_STATES.IDLE);
  }

  // The king orders her back to work. She obeys, for a while.
  scold(ent) {
    ent.scolded = ent.scolded > 0 ? 0 : FANS.SCOLDED;
    ent.faint   = 0;
    ent.lookAgain();
  }

  describe(ent) {
    if (ent.entState === ENTITY_STATES.SWOON) return 'Swooning!';
    if (ent.entState === ENTITY_STATES.CHEER) return `Cheering for ${ent.idol?.name}`;
    if (ent.focus?.name !== 'FOLLOW')         return null;
    return ent.woe > 0 || ent.idol?.locked ? `Weeping for ${(ent.mourns ?? ent.idol).name}` : `Trailing after ${ent.idol?.name}`;
  }

  // A spell in the stocks clears the head. Says so if there was anything to clear.
  reform(ent) {
    if (!ent.idol) return null;
    const { name } = ent.idol;
    ent.wary = FANS.WARY;
    this._forget(ent);
    return `over ${name}`;
  }

  // ------------------------------------------------------------------ private

  _charm(star, fans) {
    const { villagers } = this.village;
    let following = villagers.filter(e => e.idol === star).length;
    const reach   = FANS.REACH * rowScale(star.layerIndex);
    for (const ent of villagers) {
      if (following >= fans.max) return;
      if (ent.idol || ent.woe > 0 || ent.wary > 0 || ent.isChild || ent.calling || ent.indoors || ent.panic > 0) continue;
      if (ent.skin?.names !== fans.who || Math.abs(ent.layerIndex - star.layerIndex) > 1) continue;
      if (Math.abs(ent.x - star.x) > reach || Math.random() >= fans.chance) continue;
      ent.idol    = star;
      ent.longing = FANS.FADE;
      ent.drop();
      ent.lookAgain();
      this.village.notify(`${ent.name} is besotted with ${star.name}!`);
      if (++following >= fans.max && !this.grumbled && fans.complaint) {
        this.grumbled = true;
        this.village.notify(fans.complaint);
        this.village.feel('fury', 240);
        this.village.scene.sky?.react('laugh', { ticks: 240, weight: 2, x: star.x });
      }
    }
  }

  _feel(ent) {
    if (ent.wary > 0)    ent.wary--;
    if (ent.faint > 0)   ent.faint--;
    if (ent.scolded > 0) ent.scolded--;
    if (ent.woe > 0 && --ent.woe === 0) ent.mourns = null;
    if (!ent.idol) return;

    if (!ent.idol.isAlive) {
      const { name, x, layerIndex, drawnWidth } = ent.idol;
      ent.mourns = { name, x, layerIndex, drawnWidth, isBetweenRows: false, QP: [] };
      ent.woe    = FANS.WOE;
      this._forget(ent);
      return;
    }
    // It fades while she is away from him or under orders, and grows back beside him
    const near = !(ent.scolded > 0) && Math.abs(ent.layerIndex - ent.idol.layerIndex) <= 1
      && Math.abs(ent.x - ent.idol.x) < FANS.REACH * rowScale(ent.layerIndex);
    if (near) ent.longing = Math.min(FANS.FADE, ent.longing + 1);
    else if (--ent.longing <= 0) {
      this.village.notify(`${ent.name} is over ${ent.idol.name}.`);
      ent.wary = FANS.WARY;
      this._forget(ent);
    }
  }

  _forget(ent) {
    ent.idol     = null;
    ent.scolded  = 0;
    ent.faint    = 0;
    ent.trailing = false;
    ent.lookAgain();
  }

  // Settled on the same row, with no more than `gap` px of ground between them
  _beside(ent, target, gap) {
    if (ent.layerIndex !== target.layerIndex || ent.isBetweenRows) return false;
    const apart = Math.max(target.x - (ent.x + ent.drawnWidth), ent.x - (target.x + target.drawnWidth));
    return apart <= gap * rowScale(ent.layerIndex);
  }

  _stand(ent, target, state) {
    ent.face(target);
    ent.entState = state;
    ent.holdX    = true;
    return true;
  }
}
