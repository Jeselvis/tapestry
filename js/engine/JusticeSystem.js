import { JUSTICE } from './constants.js';

const DAY_TICKS = 5400;

const clamp = n => Math.max(0, Math.min(1, n));
const list  = items => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0]);

// Accusations brought to the king, what he makes of them, and the grudges left over.
// A case is { accuser, accused, deed } and how they know: `confessed`, `hoard` (they
// have seen the keepsakes) or `tale` (they have only heard). The scroll gives the king
// their version, never the truth. Its choices carry `verdict`: 'pardon', 'stocks',
// 'banish' or 'family'.
//
// `trust` is 0 to 1: how far people believe it does any good to tell him.
export class JusticeSystem {
  constructor(conscience, cfg) {
    this.conscience = conscience;
    this.village    = conscience.village;
    this.cfg        = cfg;
    this.trust      = JUSTICE.TRUST;
    this.cases      = [];
    this.open       = null;
    this.village.scene.eventSystem.onChoice(({ choice }) => { if (choice.verdict) this.decide(choice.verdict); });
  }

  bring(matter) {
    const { deed, accused, hoard } = matter;
    if (!hoard && (deed.settled || deed.tried.has(accused))) return;
    if (this.cases.some(c => c.accused === accused && c.deed === deed)) return;
    this.cases.push(matter);
  }

  tick() {
    this._coolTempers();
    const { eventSystem } = this.village.scene;
    if (!this.cases.length || eventSystem.pendingEvents.length || this.village.fallen) return;
    this.cases = this.cases.filter(({ accused: a }) => a.scapegoat || (a.isAlive && !a.departed && !a.leaving));
    const next = this.cases.findIndex(c => !c.accused.sentence);
    if (next < 0) return;
    [this.open] = this.cases.splice(next, 1);
    eventSystem.announce(this.cfg.event, { description: this._plea(this.open) });
  }

  decide(verdict) {
    const matter = this.open;
    this.open = null;
    if (!matter) return;
    const { accused, deed } = matter;
    deed.tried.add(accused);
    if (accused.scapegoat) {
      this.village.notify(this.cfg.scapegoatSays[verdict]);
      return;
    }
    const ruling = verdict === 'family' ? this._familyDecides(matter) : verdict;
    this._weigh(matter, ruling, verdict === 'family');
    this[`_${ruling}`](matter);
  }

  // ------------------------------------------------------------------ grudges

  // Those a death is personal to: parents, children, whoever they had them with, and
  // perhaps somebody they worked beside
  kinOf(ent) {
    const { villagers } = this.village;
    const children = villagers.filter(e => e.parents?.includes(ent));
    const partners = children.flatMap(c => c.parents);
    const mate     = Math.random() < 0.5 ? ent.post?.building.workers.find(w => w && w !== ent) : null;
    return [...new Set([...(ent.parents ?? []), ...children, ...partners, mate])].filter(e => e && e !== ent && e.isAlive);
  }

  resent(ent, against, deed) {
    if (against.scapegoat || ent === against || ent.grudges.some(g => g.against === against)) return;
    // Grown people get over it in the end. Children do not
    ent.grudges.push({ against, victim: deed.victim, left: ent.isChild ? Infinity : JUSTICE.GRUDGE });
  }

  // Will this one have nothing to do with someone already working there?
  isRivalAt(ent, building) {
    return ent.grudges.some(g => building.workers.includes(g.against));
  }

  // Walks off the job rather than work beside them
  refuses(ent) {
    const grudge = ent.grudges.find(g => ent.post?.building.workers.includes(g.against));
    if (!grudge) return false;
    this.village.notify(`${ent.name} will not work beside ${grudge.against.name}. Not after ${grudge.victim}.`);
    this.village.vacate(ent);
    return true;
  }

  // A child who saw it is a child no longer
  comeOfAge(ent) {
    const grudge = ent.grudges.find(g => g.against.isAlive && !g.against.departed);
    if (!grudge) return;
    grudge.left = JUSTICE.GRUDGE * 2;
    this.village.notify(`${ent.name} has not forgotten what ${grudge.against.name} did to ${grudge.victim}.`);
  }

  // ------------------------------------------------------------------ private

  _coolTempers() {
    for (const ent of this.village.villagers) {
      if (!ent.grudges.length) continue;
      for (const g of ent.grudges) g.left--;
      ent.grudges = ent.grudges.filter(g => g.left > 0 && g.against.isAlive && !g.against.departed);
    }
  }

  _plea({ accuser, accused, deed, confessed, hoard, tale, squeezedBy }) {
    const tool = deed.tool ?? 'hand';
    if (confessed) {
      const excuse = deed.fight ? ' I was aiming at the monster.' : deed.drunk ? ' I was drunk.' : ' I was not looking.';
      const drain  = squeezedBy ? ` ${squeezedBy.name} saw it, and has been drinking on my silence ever since.` : '';
      return `${accused.name} has come to confess. "It was my ${tool} that killed ${deed.victim}.${excuse}${drain}"`;
    }
    if (hoard) return `${accuser.name} has seen where ${accused.name} keeps ${list(accused.keepsakes)}. ${accused.name} was smiling at them.`;
    if (tale) {
      return `${accuser.name} has come about the death of ${deed.victim}. "${this.conscience.gossip.tell(tale)}" Did ${accuser.name} see it happen? Not as such. But everybody is saying it.`;
    }
    const how   = deed.fight ? 'It was meant for a monster.' : deed.drunk ? 'There was no monster, only beer.' : 'There was no monster anywhere near.';
    const since = this.conscience.isTroubled(accused) ? `${accused.name} has hardly slept since.` : `${accused.name} has not shed a tear.`;
    return `${accuser.name} saw it happen. It was ${accused.name}'s ${tool} that killed ${deed.victim}. ${how} ${since}`;
  }

  // What everyone thinks of the ruling. They know more than the king does.
  _weigh({ accused, deed }, ruling, byFamily) {
    const { village } = this;
    const guilty  = deed.culprit === accused;
    const sorry   = this.conscience.isTroubled(accused);
    const unjust  = guilty ? (ruling === 'pardon' ? !deed.fight && !sorry : ruling === 'banish' && deed.fight && sorry) : ruling !== 'pardon';
    if (unjust && !byFamily) {
      const was  = this.trust;
      this.trust = clamp(this.trust - JUSTICE.LOSE);
      village.scene.kingdom.delta('morale', -3);
      village.notify(was >= JUSTICE.LOW && this.trust < JUSTICE.LOW ? 'People have stopped bringing you their troubles.' : 'Nobody will meet your eye.');
    } else {
      this.trust = clamp(this.trust + JUSTICE.GAIN);
      village.scene.kingdom.delta('morale', 1);
    }
    if (guilty) deed.settled = deed.known = true;
    else if (ruling !== 'pardon') {
      // Someone else is paying for it, and whoever did it has to watch
      const { culprit } = deed;
      culprit.guilt = clamp(culprit.guilt + 0.4 * culprit.conscience);
    }
    for (const kin of deed.kin) {
      if (!kin.isAlive) continue;
      if (ruling !== 'pardon') kin.grudges = kin.grudges.filter(g => g.against !== accused || kin.isChild);
      else if (guilty && !byFamily && Math.random() < (deed.fight ? 0.2 : 0.5)) this.resent(kin, accused, deed);
    }
  }

  // They were there, or near enough, and they have to live next door
  _familyDecides({ accused, deed }) {
    const { village } = this;
    const kin = deed.kin.find(e => e.isAlive && !e.isChild && !e.departed && e !== accused);
    if (!kin) {
      village.notify(`${deed.victim} had no family left to ask.`);
      return 'pardon';
    }
    const mercy = 0.3 + (deed.fight ? 0.3 : 0) + (this.conscience.isTroubled(accused) ? 0.25 : -0.15) + (kin.conscience - 0.6) * 0.4;
    if (Math.random() < mercy) {
      village.notify(`${kin.name} has forgiven ${accused.name}. There is not a dry eye in the village.`);
      kin.grudges = kin.grudges.filter(g => g.against !== accused);
      return 'pardon';
    }
    const ruling = deed.fight || Math.random() < 0.6 ? 'stocks' : 'banish';
    village.notify(ruling === 'stocks' ? `${kin.name} would like to throw the first turnip.` : `${kin.name} never wants to see ${accused.name} again.`);
    return ruling;
  }

  _pardon({ accused }) {
    accused.guilt *= 0.5;
    this.village.notify(`${accused.name} is pardoned.`);
  }

  _stocks({ accused, hoard }) {
    this._fetchOut(accused);
    if (hoard) accused.keepsakes = [];
    this.village.notify(this.village.stocks.sentence(accused) ? `To the stocks with ${accused.name}!` : this.village.stocks.forbidden ? 'You promised. No stocks.' : `${accused.name} is nowhere to be found.`);
  }

  _banish({ accused }) {
    this._fetchOut(accused);
    if (this.village.spirits) this.village.spirits.banish(accused);
    else this._stocks({ accused });
  }

  // No hiding indoors from the king's justice
  _fetchOut(ent) {
    if (ent.post?.building.family) this.village.vacate(ent);
    ent.indoors = null;
    ent.abed    = false;
    ent.matter  = null;
  }
}
