import { VIEW } from '../device.js';
import { StitchedScroll } from './StitchedScroll.js';

const ORDER  = 'ORDER';
const STOCKS = 'STOCKS';

// Unrolls beside the selected villager, listing the jobs they can be given, and the
// king's order: wheat to the mill rather than the brewhouse or, for someone trailing
// after a performer, back to work.
export class OrderScroll extends StitchedScroll {
  constructor(scene, village, bottomEdge) {
    super(scene, bottomEdge, [null, ...Object.keys(village.jobs), ...(village.ale || village.fans ? [ORDER] : []),
      ...(Object.values(village.cfg.buildings).some(b => b.holds) ? [STOCKS] : [])]);
    this.village  = village;
    this.shownFor = null;    // selection the scroll is open for
  }

  update(delta) {
    const { selected, selection } = this.village;
    if (selection !== this.shownFor) {
      this.shownFor = selection;
      if (selected) this.open(this._beside(selection));
      else this.close();
    }
    super.update(delta);
  }

  // Where a point on the map is in the units scrolls are laid out in
  _beside(point) {
    const { x, y } = this.scene.scene.get('LayerScene').toScreen(point);
    return { x: x / VIEW.K, y: y / VIEW.K };
  }

  // Telling someone where to take a load only matters if their work could end up as ale
  _hauls(ent) {
    const made = this.village.jobs[ent.job]?.makes;
    return !!made && this.village.buildings.some(b => b.isSound && b.yields?.[made]);
  }

  _justice(ent) {
    const { stocks } = this.village;
    if (ent.sentence) return { text: ent.locked ? 'Let them out' : 'Pardon', held: true, open: true };
    const why = stocks.forbidden ? 'you promised' : ent.isChild || stocks.spare ? null : !stocks.all.length ? 'none built' : !stocks.free.length ? 'in use' : null;
    return { text: why ? `Stocks, ${why}` : 'To the stocks!', held: false, open: stocks.canSentence(ent) };
  }

  heading() {
    const { selected } = this.village;
    return { title: selected.knownDrunk ? `${selected.name}, drunkard` : selected.caught ? `${selected.name}, cheat` : selected.name, status: this.village.describe(selected) };
  }

  entry(job) {
    const { selected } = this.village;
    if (job === STOCKS) return this._justice(selected);
    if (job === ORDER && this.village.sacred?.hunts(selected)) return { text: 'Put down the spear!', held: false, open: true };
    if (job === ORDER && selected.devout) return { text: 'Hold on to them!', held: false, open: true };
    if (job === ORDER && selected.rapt) return { text: 'Back to work!', held: false, open: true };
    if (job === ORDER && (selected.idol || !this.village.ale || !this._hauls(selected))) return { text: 'Back to work!', held: selected.scolded > 0, open: !!selected.idol };
    if (job === ORDER) return { text: 'To the mill!', held: selected.millOrder > 0, open: true };
    if (selected.devout) return { text: job ? this.village.jobs[job].label : 'No job', held: false, open: false };
    const held = selected.job === job;
    const { forLife, only } = this.village.jobs[job] ?? {};
    if (this.village.jobs[selected.job]?.forLife && !held) return { text: job ? this.village.jobs[job].label : 'No job', held, open: false };
    const free = job ? this.village.freeSlots(job, selected) : 1;
    const { needs, craft } = this.village.jobs[job] ?? {};
    const missing = needs && !free && (craft ? !this.village.buildings.some(b => b.type === needs && b.isSound) : this.village.lacks(job)) && `no ${this.village.cfg.buildings[needs].label.toLowerCase()}`;
    const room = missing || (forLife && free ? 'for life' : only && !free && selected.skin?.names !== only ? `${only} only` : free ? `${free} free` : 'full');
    const text = job ? `${this.village.jobs[job].label}${held ? '' : `, ${room}`}` : 'No job';
    return { text, held, open: held || free > 0 };
  }

  choose(job) {
    const { selected } = this.village;
    if (selected && job === STOCKS) {
      if (!this.entry(STOCKS).open) return;
      const { stocks } = this.village;
      if (selected.sentence) {
        this.village.clergy?.pardoned(selected);
        stocks.release(selected);
      }
      else stocks.sentence(selected);
      this.village.select(null);
      return;
    }
    if (selected && job === ORDER) {
      if (!this.entry(ORDER).open) return;
      if (this.village.sacred?.hunts(selected)) this.village.sacred.forbid(selected);
      else if (selected.devout) this.village.cult.hold(selected);
      else if (selected.rapt) this.village.cult.scold(selected);
      else if (selected.idol) this.village.fans.scold(selected);
      else this.village.ale.toggleOrder(selected);
      this.village.select(null);
      return;
    }
    if (selected && this.village.assign(selected, job)) this.village.select(null);
  }
}
