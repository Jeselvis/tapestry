import { SCREEN, PRIORITIES } from './constants.js';

// Raiders with `plunder: { resource: amount }` make for a store, fill their sacks and
// run for the side they came from. Kill one before it gets away and it all comes back.

// Somewhere to walk to, just past the edge of the cloth
function exit(ent) {
  ent.exit ??= { layerIndex: ent.layerIndex, x: 0, drawnWidth: 1 };
  ent.exit.layerIndex = ent.layerIndex;
  ent.exit.x = ent.home < 0 ? 0 : SCREEN.WIDTH - 1;
  return ent.exit;
}

export const Plunder = {
  goalFor(ent, scene) {
    if (!(ent.plunder || ent.sack) || !scene?.village) return null;
    ent.home ??= ent.x < SCREEN.WIDTH / 2 ? -1 : 1;
    if (ent.sack) return exit(ent);
    const stores = scene.village.buildings.filter(b => b.stores && b.isSound);
    const gap = b => Math.abs(b.x - ent.x) + Math.abs(b.layerIndex - ent.layerIndex) * 80;
    return stores.sort((a, b) => gap(a) - gap(b))[0] ?? null;
  },

  arrive(ent, target, scene) {
    if (target === ent.exit) {
      ent.departed = true;   // and the loot with him
      if (Object.keys(ent.sack).length) scene.village.notify('A raider got away with your goods!');
      return;
    }
    const sack = {};
    for (const [res, most] of Object.entries(ent.plunder ?? {})) {
      const taken = Math.min(most, Math.floor(scene.kingdom.get(res)));
      if (taken > 0) sack[res] = taken;
      scene.kingdom.delta(res, -taken);
    }
    ent.sack = sack;
    scene.village.alarm(target, ent);   // soldiers, to arms
    scene.village.notify('Raiders are looting your stores!');
  },

  // After `stays` ticks a raider has had enough and makes for home
  weary(entities) {
    for (const ent of entities) {
      if (!ent.stays || ent.unseen || ent.penned || ent.led || !ent.isAlive || --ent.stays > 0) continue;
      // Already off the cloth: simply gone
      if (ent.x + ent.drawnWidth <= 0 || ent.x >= SCREEN.WIDTH) ent.departed = true;
      ent.home    ??= -1;
      ent.sack    ??= {};
      ent.priorities = [{ name: PRIORITIES.PLUNDER, score: 1 }];
      ent.focus      = null;
    }
  },

  // Whatever a fallen raider was carrying goes home
  recover(entities, scene) {
    for (const ent of entities) {
      if (!ent.sack || ent.departed || ent.isAlive) continue;
      for (const [res, amount] of Object.entries(ent.sack)) scene.kingdom.delta(res, amount);
      const took = Object.keys(ent.sack).length > 0;
      ent.sack = null;
      if (took) scene.village?.notify('The stolen goods are recovered.');
    }
  },
};
