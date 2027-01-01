import { PALETTE } from '../constants.js';
import { VIEW } from '../device.js';

const FONT_BODY    = '"IM Fell English", serif';
const FONT_HEADING = 'Cinzel, serif';

const GAP     = 8;
const HEAD    = 68;   // title and status, above the choices
const COLUMNS = 3;
const ROW_MAX = 64;
const KEY     = 52;   // height of the arrows and the close button
const CLOSE_W = 96;

// A list of choices that covers the whole screen, for fingers. The words and the rules
// come from a scroll (its rows, heading, entry and choose), which is never unrolled.
export class TouchSheet {
  constructor(scene, model, { onClose, onStep } = {}) {
    this.scene  = scene;
    this.model  = model;
    this.opened = false;
    this.parts  = [];

    this._add(scene.add.rectangle(0, 0, VIEW.W, VIEW.H, PALETTE.parchment).setOrigin(0, 0).setInteractive());
    this.title  = this._text(VIEW.W / 2, 22, 22, '#1a0f07', FONT_HEADING);
    this.status = this._text(VIEW.W / 2, 50, 15, '#2c1810').setWordWrapWidth(VIEW.W - KEY * 6);

    this._key(VIEW.W - CLOSE_W - GAP, 'Close', onClose, CLOSE_W);
    if (onStep) {
      this._key(GAP, '◀', () => onStep(-1));
      this._key(GAP * 2 + KEY, '▶', () => onStep(1));
    }

    const items = model.rows.map(row => row.item);
    const lines = Math.ceil(items.length / COLUMNS);
    const w = (VIEW.W - GAP * (COLUMNS + 1)) / COLUMNS;
    const h = Math.min(ROW_MAX, (VIEW.H - HEAD - GAP) / lines - GAP);
    this.cells = items.map((item, i) => {
      const x = GAP + (i % COLUMNS) * (w + GAP);
      const y = HEAD + Math.floor(i / COLUMNS) * (h + GAP);
      const rect = this._add(scene.add.rectangle(x, y, w, h, PALETTE.darkSepia).setOrigin(0, 0).setInteractive());
      rect.on('pointerdown', () => model.choose(item));
      const text = this._text(x + w / 2, y + h / 2, 16, '#f3eadb').setAlign('center');
      return { item, rect, text };
    });
  }

  open() {
    this.opened = true;
    this._show(true);
    this.update();
  }

  close() {
    this.opened = false;
    this._show(false);
  }

  update() {
    if (!this.opened) return;
    const { title, status } = this.model.heading();
    this.title.setText(title);
    this.status.setText(status);
    for (const { item, rect, text } of this.cells) {
      const { text: words, held, open } = this.model.entry(item);
      text.setText(words).setAlpha(open ? 1 : 0.45);
      rect.setFillStyle(held ? PALETTE.bloodRed : PALETTE.darkSepia);
    }
  }

  // ------------------------------------------------------------------ private

  _add(part) {
    this.parts.push(part.setDepth(70).setVisible(false));
    return part;
  }

  _show(on) {
    for (const part of this.parts) part.setVisible(on);
  }

  _text(x, y, size, color, fontFamily = FONT_BODY) {
    return this._add(this.scene.add.text(x, y, '', { fontFamily, fontSize: `${size}px`, color }).setOrigin(0.5));
  }

  _key(x, label, onTap, w = KEY) {
    const rect = this._add(this.scene.add.rectangle(x, GAP, w, KEY, PALETTE.inkLight).setOrigin(0, 0).setInteractive());
    rect.on('pointerdown', onTap);
    this._text(x + w / 2, GAP + KEY / 2, 20, '#f3eadb').setText(label);
  }
}
