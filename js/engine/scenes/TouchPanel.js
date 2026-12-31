import { PALETTE } from '../constants.js';
import { VIEW } from '../device.js';
import { VillagePanel } from './VillagePanel.js';

export const BUTTONS_W = 168;   // the two buttons at the right of the top bar

const GAP     = 6;
const COLUMNS = 4;
const CHIP_H  = 34;
const ACT     = { W: 130, H: 44 };
const HINT_MS = 20000;   // how long the first hint stays up

// The village list for fingers: Folk and Build in the top bar, names in a sheet that
// covers the map, and buttons to confirm or give up on a building.
export class TouchPanel extends VillagePanel {
  _layOut() {
    const { scene, village } = this;
    this.listed   = false;    // the sheet of names is open
    this.hintLeft = HINT_MS;

    const w = (BUTTONS_W - GAP * 3) / 2;
    const x = VIEW.W - BUTTONS_W + GAP;
    this.folk = this._button(x, 4, w, VIEW.BAR - 8, () => this._list(!this.listed), 16);
    this._addBuild(x + w + GAP, 4, w, VIEW.BAR - 8);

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
    this.folk.text.setText(this.listed ? 'Close' : 'Folk');
    if (this.sells && !placing && this.buildScroll.opened) this.build.text.setText('Close');

    this._show(this.yes, !!placing);
    this._show(this.no, !!placing);
    this.yes.rect.setFillStyle(village.placement?.problem ? PALETTE.darkSepia : PALETTE.bloodRed);
    this.yes.text.setAlpha(village.placement?.problem ? 0.45 : 1);

    // Clear of whichever side the scroll is on
    this.hintLeft -= delta;
    const { box, opened, width } = this.scroll;
    const beside = !opened ? VIEW.W / 2 : box.x > VIEW.W / 2 ? (box.x - width / 2) / 2 : (box.x + width / 2 + VIEW.W) / 2;
    this.hint.setPosition(beside, placing ? this.yes.rect.y - 8 : VIEW.H - 10);
    this.hint.setVisible(!this.listed && !this.buildScroll?.opened && (!!placing || !!village.selected || this.hintLeft > 0) && this.hint.text !== '');
  }

  // Nothing to add once someone is selected, unless their skill is at stake
  _idleHint() { return this.village.selected ? '' : 'Tap a villager to give them a job. Pinch to zoom.'; }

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

  // Move the map to them first, so the scroll opens beside where they will be
  _pick(i) {
    const ent = this.village.villagers[i];
    this._list(false);
    if (!ent?.sprite) return;
    const { touch } = this.scene.scene.get('LayerScene');
    touch.lookAt(ent.x, ent.sprite.y);
    this.village.select(ent);
  }
}
