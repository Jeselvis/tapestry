import { StitchedScroll } from './StitchedScroll.js';

const ORDER = 'ORDER';

// Unrolls beside the selected villager, listing the jobs they can be given, and the
// king's order: wheat to the mill rather than the brewhouse or, for someone trailing
// after a performer, back to work.
export class OrderScroll extends StitchedScroll {
  constructor(scene, village, bottomEdge) {
    super(scene, bottomEdge, [null, ...Object.keys(village.jobs), ...(village.ale || village.fans ? [ORDER] : [])]);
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

  // Only those who carry wheat can be told where to take it
  _hauls(ent) {
    return !ent.isChild && !ent.calling;
  }

  heading() {
    const { selected } = this.village;
    return { title: selected.knownDrunk ? `${selected.name}, drunkard` : selected.name, status: this.village.describe(selected) };
  }

  entry(job) {
    const { selected } = this.village;
    if (job === ORDER && (selected.idol || !this.village.ale)) return { text: 'Back to work!', held: selected.scolded > 0, open: !!selected.idol };
    if (job === ORDER) return { text: 'To the mill!', held: selected.millOrder > 0, open: this._hauls(selected) };
    const held = selected.job === job;
    const { forLife, only } = this.village.jobs[job] ?? {};
    if (this.village.jobs[selected.job]?.forLife && !held) return { text: job ? this.village.jobs[job].label : 'No job', held, open: false };
    const free = job ? this.village.freeSlots(job, selected) : 1;
    const room = forLife && free ? 'for life' : only && !free ? `${only} only` : free ? `${free} free` : 'full';
    const text = job ? `${this.village.jobs[job].label}${held ? '' : `, ${room}`}` : 'No job';
    return { text, held, open: held || free > 0 };
  }

  choose(job) {
    const { selected } = this.village;
    if (selected && job === ORDER) {
      if (!this.entry(ORDER).open) return;
      if (selected.idol) this.village.fans.scold(selected);
      else this.village.ale.toggleOrder(selected);
      this.village.select(null);
      return;
    }
    if (selected && this.village.assign(selected, job)) this.village.select(null);
  }
}
