import { StitchedScroll } from './StitchedScroll.js';

const priceOf = cost => Object.entries(cost).map(([res, amount]) => `${amount} ${res}`).join(', ');

const REPAIR = 'REPAIR';
const CURFEW = 'CURFEW';

// Lists the buildings that can be bought, and repairs to the king's tower. Choosing
// a building starts placing it.
export class BuildScroll extends StitchedScroll {
  constructor(scene, village, bottomEdge) {
    super(scene, bottomEdge, [...village.forSale(), ...(village.seat?.repair ? [REPAIR] : []), ...(village.fire ? [CURFEW] : [])], 46);
    this.village = village;
  }

  heading() {
    return { title: 'Build', status: 'What shall we raise?' };
  }

  entry(type) {
    if (type === CURFEW) {
      const { curfew } = this.village.fire;
      return { text: `Curfew\n${curfew ? 'all home at dusk' : 'none'}`, held: curfew, open: true };
    }
    if (type === REPAIR) {
      const { seat } = this.village;
      const whole = seat.hp >= seat.maxHP;
      const state = whole ? 'sound' : `${Math.ceil(100 * seat.hp / seat.maxHP)}%, ${priceOf(seat.repair.cost)}`;
      return { text: `Mend tower\n${state}`, held: false, open: this.village.canRepair() };
    }
    const { label, cost } = this.village.cfg.buildings[type];
    return { text: `${label}\n${priceOf(cost)}`, held: false, open: this.village.canAfford(type) };
  }

  choose(type) {
    if (type === CURFEW) {
      this.village.fire.curfew = !this.village.fire.curfew;
      return;
    }
    if (type === REPAIR) {
      this.village.repairSeat();   // stays open: it may take several
      return;
    }
    if (!this.village.canAfford(type)) return;
    this.close();
    this.village.placing = type;
  }
}
