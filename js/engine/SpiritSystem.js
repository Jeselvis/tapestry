import { SCREEN } from './constants.js';

const DAY_TICKS = 5400;
const FEW       = 3;     // the last few have nowhere better to go

// What morale does. Happy people work faster and draw settlers; miserable ones slack,
// and then leave.
// cfg: { slow, quick: working pace at 0 and 100, 1 being the pace at 50,
//        low, high: morale at which people leave, or come,
//        leave, arrive: how many a day }
export class SpiritSystem {
  constructor(village, cfg) {
    this.village = village;
    this.cfg     = cfg;
    this.told    = false;
  }

  get morale() { return this.village.scene.kingdom.get('morale'); }

  get pace() {
    const { slow, quick } = this.cfg;
    const m = Math.min(100, this.morale);
    return m < 50 ? slow + (1 - slow) * m / 50 : 1 + (quick - 1) * (m - 50) / 50;
  }

  tick() {
    const { village, morale, cfg } = this;
    const { villagers } = village;
    if (morale >= cfg.low) {
      for (const ent of villagers) if (ent.leaving && !ent.banished) this._stay(ent);
      if (morale > cfg.low + 5) this.told = false;
      if (morale > cfg.high && villagers.length < village.beds && Math.random() < cfg.arrive / DAY_TICKS) {
        village.scene.kingdom.delta('population', 1);
      }
      return;
    }
    if (!this.told) {
      this.told = true;
      village.notify('Your property is miserable. Some of it talks of leaving.');
    }
    if (villagers.length <= FEW || villagers.some(e => e.leaving) || Math.random() >= cfg.leave / DAY_TICKS) return;
    const able = villagers.filter(e => !e.isChild && !e.calling && !e.indoors && !e.sentence);
    const ent  = able[Math.floor(Math.random() * able.length)];
    if (!ent) return;
    this._send(ent);
    village.notify(`${ent.name} has had enough and is leaving!`);
  }

  // By order of the king, whatever the mood
  banish(ent) {
    ent.banished = true;
    this._send(ent);
    this.village.notify(`${ent.name} is banished.`);
  }

  // Over the edge of the cloth and away
  depart(ent) {
    const { village } = this;
    village.dismiss(ent);
    ent.departed = true;
    village.notify(`${ent.name} is gone for good.`);
  }

  _send(ent) {
    const right = ent.x > SCREEN.WIDTH / 2;
    ent.leaving = { layerIndex: ent.layerIndex, x: right ? SCREEN.WIDTH - 12 : 2, drawnWidth: 10, isBetweenRows: false, QP: [] };
    ent.drop();
    ent.lookAgain();
  }

  _stay(ent) {
    ent.leaving = null;
    ent.lookAgain();
    this.village.notify(`${ent.name} has decided to stay.`);
  }
}
