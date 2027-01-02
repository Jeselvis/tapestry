// Fetches creature art. What the opening needs (`loadFirst` in the config) comes before
// the game starts; the rest follows one sheet at a time while it is played, in the order
// of `atlasEntities`. Anything needed sooner jumps the queue. Whoever is waiting for art
// keeps their old looks, or stays out of the world, until it arrives.

export const FRAME_RATES = { WALKING: 8, ATTACKING: 15, DYING: 8, WORKING: 7, STAGGERING: 5, SLEEPING: 3, DRINKING: 2.5, MOONING: 8, CHEERING: 9, SWOONING: 3.3, WEEPING: 5, PREACHING: 3.5, DENOUNCING: 7 };
const PLAY_ONCE   = ['ATTACKING', 'DYING', 'SWOONING'];
const TRIES       = 3;
const RETRY_MS    = 3000;
const PAUSE_MS    = 50;     // between one sheet and the next

export class ArtLoader {
  constructor(game, cfg) {
    this.cfg      = cfg;
    this.textures = game.textures;
    this.anims    = game.anims;
    this.scene    = null;          // whose loader to use once the game is running
    this.busy     = false;
    this.tries    = {};
    this.failed   = new Set();
    this.all      = cfg.atlasEntities ?? [];
    this.first    = cfg.loadFirst ? this.all.filter(n => cfg.loadFirst.includes(n)) : [...this.all];
    this.waiting  = this.all.filter(n => !this.first.includes(n));
  }

  // Can this be drawn now? Also true for what has no art, or whose art will never come:
  // those get the usual placeholder.
  ready(name) {
    return this.textures.exists(name) || this.failed.has(name) || !this.all.includes(name);
  }

  get done() { return !this.busy && !this.waiting.length; }

  // Needed now: next in line
  request(name) {
    if (this.ready(name) || this.waiting[0] === name || this.loading === name) return;
    this.waiting = [name, ...this.waiting.filter(n => n !== name)];
    this._next();
  }

  // Put one creature's files on a loader: its sheet, and its loose pieces if it has any
  queue(load, name) {
    const { base } = this.cfg.assets;
    for (const key of [name, ...(this.cfg.goreParts?.includes(name) ? [`${name}_PARTS`] : [])]) {
      if (!this.textures.exists(key)) load.atlas(key, `${base}/${key}.webp`, `${base}/${key}.json`);
    }
  }

  // Everything loaded before the start is ready for use
  open() {
    for (const name of this.first) this._settle(name);
  }

  // The game is running: fetch the rest. The scene must be one that is never paused.
  begin(scene) {
    this.scene = scene;
    this._next();
  }

  // ------------------------------------------------------------------ private

  _next() {
    if (!this.scene || this.busy || !this.waiting.length) return;
    const name   = this.waiting.shift();
    this.busy    = true;
    this.loading = name;
    const { load, time } = this.scene;
    this.queue(load, name);
    load.once('complete', () => {
      this.loading = null;
      const again = !this._settle(name);
      if (again) this.waiting.push(name);
      time.delayedCall(again ? RETRY_MS : PAUSE_MS, () => {
        this.busy = false;
        this._next();
      });
    });
    load.start();
  }

  // Returns false if it should be tried again
  _settle(name) {
    if (this.textures.exists(name)) {
      this._prepare(name);
      return true;
    }
    this.tries[name] = (this.tries[name] ?? 0) + 1;
    if (this.scene && this.tries[name] < TRIES) return false;
    console.warn(`No art for ${name}`);
    this.failed.add(name);
    return true;
  }

  // Smooth the sheet and build its animations
  _prepare(name) {
    const { cfg, textures, anims } = this;
    const smooth = key => textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
    if (textures.exists(`${name}_PARTS`)) smooth(`${name}_PARTS`);

    // Detailed art is drawn scaled down: smooth it instead of dropping pixels
    const def     = cfg.entityDefs[name];
    const wearers = Object.values(cfg.entityDefs).filter(d => d.skins?.some(s => s.art === name));
    const uniform = Object.values(cfg.village?.jobs ?? {}).some(j => j.wears === name);
    if (uniform || [def, ...wearers].some(d => d?.spriteScale)) smooth(name);

    const states = {};
    for (const key of textures.get(name).getFrameNames()) {
      const match = key.match(/^[A-Z]+_([A-Z]+)_\d+$/);
      if (match) states[match[1]] = (states[match[1]] ?? 0) + 1;
    }
    for (const [state, count] of Object.entries(states)) {
      const act = def?.acts?.find(a => a.name === state);
      anims.create({
        key:       `${name}_${state}`,
        frames:    anims.generateFrameNames(name, { prefix: `${name}_${state}_`, start: 0, end: count - 1, zeroPad: 2 }),
        frameRate: act?.fps ?? def?.animFps?.[state] ?? FRAME_RATES[state] ?? 10,
        repeat:    PLAY_ONCE.includes(state) || act?.once ? 0 : -1,
      });
    }
  }
}
