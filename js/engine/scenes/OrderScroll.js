import { StitchedScroll } from './StitchedScroll.js';

const TO_MILL = 'TO_MILL';

// Unrolls beside the selected villager, listing the jobs they can be given, and the
// king's order to take wheat to the mill rather than the brewhouse.
export class OrderScroll extends StitchedScroll {
  constructor(scene, village, bottomEdge) {
    super(scene, bottomEdge, [null, ...Object.keys(village.jobs), ...(village.ale ? [TO_MILL] : [])]);
    this.village  = village;
    this.shownFor = null;    // selection the scroll is open for
  }

  update(delta) {
    const { selected, selection } = this.village;
    if (selection !== this.shownFor) {
      this.shownFor = selection;
      if (selected) this.open(selection);
      else this.close();
    }
    super.update(delta);
  }

  heading() {
    const { selected } = this.village;
    return { title: selected.knownDrunk ? `${selected.name}, drunkard` : selected.name, status: this.village.describe(selected) };
  }

  entry(job) {
    const { selected } = this.village;
    if (job === TO_MILL) return { text: 'To the mill!', held: selected.millOrder > 0, open: !selected.isChild };
    const held = selected.job === job;
    const free = job ? this.village.freeSlots(job, selected) : 1;
    const text = job ? `${this.village.jobs[job].label}${held ? '' : `, ${free || 'none'} free`}` : 'No job';
    return { text, held, open: held || free > 0 };
  }

  choose(job) {
    const { selected } = this.village;
    if (selected && job === TO_MILL) {
      if (selected.isChild) return;
      this.village.ale.toggleOrder(selected);
      this.village.select(null);
      return;
    }
    if (selected && this.village.assign(selected, job)) this.village.select(null);
  }
}
