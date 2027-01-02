import { PALETTE } from '../constants.js';
import { VIEW } from '../device.js';
import { VillagePanel } from './VillagePanel.js';
import { BuildScroll } from './BuildScroll.js';
import { TouchSheet } from './TouchSheet.js';

export const BUTTONS_W = 84;    // the Folk button at the right of the top bar

const GAP     = 6;
const COLUMNS = 4;
const CHIP_H  = 34;
const ACT     = { W: 130, H: 44 };
const FAB     = 30;       // radius of the round Build button
const HINT_MS = 20000;   // how long the first hint stays up

function toggleFullscreen() {
  const page = document.documentElement;
  if (document.fullscreenElement || document.webkitFullscreenElement) {
    (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    return;
  }
  // Holding it sideways too, where the browser allows that
  Promise.resolve((page.requestFullscreen || page.webkitRequestFullscreen).call(page))
    .then(() => screen.orientation?.lock?.('landscape'))
    .catch(() => {});
}

// The village for fingers: Folk in the top bar, names in a sheet that covers the map,
// a round Build button in the corner, and full-screen pickers for jobs and buildings.
// The world stands still while any of them is open.
export class TouchPanel extends VillagePanel {
  constructor(scene, village) {
    super(scene, village);
    this.held  = false;   // we have paused the world
    this.shown = null;    // the selection the job sheet is open for

    const jobs = this.scroll;   // never unrolled: it supplies the words and rules
    // An order leaves them chosen, so the sheet stays up for the next one
    const give = jobs.choose.bind(jobs);
    jobs.choose = job => {
      const who = village.selected;
      give(job);
      if (!village.selected) village.select(who);
    };
    const sheet = new TouchSheet(scene, jobs, {
      onClose: () => village.select(null),
      onStep:  by => this._step(by),
    });
    sheet.update = () => {
      if (village.selection !== this.shown) {
        this.shown = village.selection;
        if (village.selected) sheet.open();
        else sheet.close();
        return;
      }
      TouchSheet.prototype.update.call(sheet);
    };
    this.scroll = sheet;
  }

  _layOut() {
    const { scene, village } = this;
    this.listed   = false;    // the sheet of names is open
    this.hintLeft = HINT_MS;

    this.folk = this._button(VIEW.W - BUTTONS_W + GAP, 4, BUTTONS_W - GAP * 2, VIEW.BAR - 8, () => this._list(!this.listed), 16);
    this._addBuild();
    this._addFullscreen();
    // Beside the full-screen button, and hidden along with it
    const before = this.full?.length ? 12 + FAB * 2 + 10 : 12;
    this._addHelp(before + FAB * 0.7, VIEW.H - FAB - 12, FAB * 0.7);

    const free = VIEW.H - VIEW.BAR;
    this.sheet = scene.add.rectangle(0, VIEW.BAR, VIEW.W, free, PALETTE.ink, 0.72)
      .setOrigin(0, 0).setDepth(60).setInteractive().on('pointerdown', () => this._list(false));
    const rows  = Math.floor((free - GAP) / (CHIP_H + GAP));
    const chipW = (VIEW.W - GAP * (COLUMNS + 1)) / COLUMNS;
    this.chips  = Array.from({ length: rows * COLUMNS }, (_, i) => {
      const chip = this._button(GAP + Math.floor(i / rows) * (chipW + GAP), VIEW.BAR + GAP + (i % rows) * (CHIP_H + GAP), chipW, CHIP_H, () => this._pick(i), 15);
      chip.rect.setDepth(61);
      chip.text.setDepth(61);
      return chip;
    });

    const y = VIEW.H - ACT.H - 8;
    this.yes = this._button(VIEW.W / 2 - ACT.W - GAP, y, ACT.W, ACT.H, () => village.confirmPlacement(), 17);
    this.no  = this._button(VIEW.W / 2 + GAP, y, ACT.W, ACT.H, () => { village.placing = null; }, 17);
    this.yes.text.setText('✓ Build here');
    this.no.text.setText('✗ Cancel');

    this.hint = this._text(0, 0, 15, '#f3eadb').setOrigin(0.5, 1).setAlign('center').setWordWrapWidth(300)
      .setBackgroundColor('#2c1810').setPadding(10, 5, 10, 5);
  }

  update(delta) {
    const { village } = this;
    const { placing } = village;
    if (placing && this.listed) this._list(false);
    super.update(delta);
    this.sheet.setVisible(this.listed);
    const busy = this.listed || this.scroll.opened || !!this.buildScroll?.opened || !!placing;
    for (const part of [this.help.rect, this.help.text]) part.setVisible(!busy);
    this.folk.text.setText(this.listed ? 'Close' : 'Folk');
    if (this.sells) {
      this.build.text.setText('⚒');
      this._show(this.build, !placing && !this.listed);
    }
    if (this.full) {
      const covered = this.listed || this.scroll.opened || !!this.buildScroll?.opened;
      for (const part of this.full) part.setVisible(!covered && !placing);
    }
    this._hold(this.listed || this.scroll.opened || !!this.buildScroll?.opened);

    this._show(this.yes, !!placing);
    this._show(this.no, !!placing);
    this.yes.rect.setFillStyle(village.placement?.problem ? PALETTE.darkSepia : PALETTE.bloodRed);
    this.yes.text.setAlpha(village.placement?.problem ? 0.45 : 1);

    this.hintLeft -= delta;
    this.hint.setPosition(VIEW.W / 2, placing ? this.yes.rect.y - 8 : VIEW.H - 10);
    this.hint.setVisible(!this.held && (!!placing || this.hintLeft > 0) && this.hint.text !== '');
  }

  // Nothing to add once someone is selected, unless their skill is at stake
  _idleHint() { return this.village.selected ? '' : 'Tap a villager to give them a job. Pinch to zoom.'; }

  _addBuild() {
    if (!this.sells) return;
    const x = VIEW.W - FAB - 12;
    const y = VIEW.H - FAB - 12;
    const rect = this.scene.add.circle(x, y, FAB, PALETTE.bloodRed).setStrokeStyle(2, PALETTE.sepia).setDepth(40);
    rect.setInteractive().on('pointerdown', () => this._toggleBuild());
    this.build = { rect, text: this._text(x, y, 30, '#f3eadb').setOrigin(0.5).setDepth(41) };

    const model = new BuildScroll(this.scene, this.village, VIEW.H - 4);
    this.buildScroll = new TouchSheet(this.scene, model, { onClose: () => this.buildScroll.close() });
    model.close = () => this.buildScroll.close();   // choosing a building shuts the sheet
  }

  // Bottom left: fill the screen, or give it back. iPhone browsers cannot, so no button there.
  _addFullscreen() {
    if (!(document.fullscreenEnabled || document.webkitFullscreenEnabled)) return;
    const x = FAB + 12;
    const y = VIEW.H - FAB - 12;
    const circle = this.scene.add.circle(x, y, FAB, PALETTE.inkLight).setStrokeStyle(2, PALETTE.sepia).setDepth(40);
    const icon = this.scene.add.graphics().setDepth(41).lineStyle(3, 0xf3eadb, 1);
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const cx = x + sx * 11;
      const cy = y + sy * 11;
      icon.lineBetween(cx, cy, cx - sx * 8, cy).lineBetween(cx, cy, cx, cy - sy * 8);
    }
    // On release: browsers only allow it then
    circle.setInteractive().on('pointerup', toggleFullscreen);
    this.full = [circle, icon];
  }

  // Pause or restart the world. An event scroll keeps its own hold on it.
  _hold(on) {
    const plugin = this.scene.scene;
    if (on) {
      if (!plugin.isPaused('LayerScene')) plugin.pause('LayerScene');
    } else if (this.held && !this.scene._activeEvent) plugin.resume('LayerScene');
    this.held = on;
  }

  // On to the next villager, or back to the one before
  _step(by) {
    const { villagers, selected } = this.village;
    const n = villagers.length;
    this._visit(villagers[(villagers.indexOf(selected) + by + n) % n]);
  }

  _list(open) {
    this.listed = open;
    if (!open) return;
    this.village.select(null);
    this.village.placing = null;
    this.buildScroll?.close();
  }

  _toggleBuild() {
    this._list(false);
    super._toggleBuild();
  }

  _pick(i) {
    this._list(false);
    this._visit(this.village.villagers[i]);
  }

  // Bring the map to them and open their jobs
  _visit(ent) {
    if (!ent?.sprite) return;
    const { touch } = this.scene.scene.get('LayerScene');
    touch.lookAt(ent.x, ent.sprite.y);
    this.village.select(ent);
  }
}
