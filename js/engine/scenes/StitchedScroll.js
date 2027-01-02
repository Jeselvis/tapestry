import { STITCH } from '../constants.js';
import { TOUCH, VIEW } from '../device.js';

const FONT_BODY    = '"IM Fell English", serif';
const FONT_HEADING = 'Cinzel, serif';

const ART_SCALE = 0.5;     // scroll art is drawn at twice its game size
const LINES     = TOUCH ? 5 : Infinity;   // a phone is wide but not tall: more than this and choices go side by side
const ROW_MIN   = TOUCH ? 41 : 0;
const ROLL_W    = 272;     // knob to knob, as drawn
const ROLLER    = 38;      // height of the top roller
const CLOTH_W   = 197;
const INNER_W   = 134;     // blank cloth between the embroidered borders
const GUTTER    = 8;       // between columns
const CAP       = { CLOTH: 66, ROLLER: 110 };           // art px at each end that must not stretch
const HEADER    = 50;      // room for the name and what they are doing
const OPEN_MS   = 320;
const CLOSE_MS  = 180;

// An embroidered scroll that unrolls beside a point, with a heading and a list of
// choices. Subclasses supply:
//   heading()    -> { title, status }
//   entry(item)  -> { text, held, open }: held is the current choice, open is allowed
//   choose(item)
export class StitchedScroll {
  constructor(scene, bottomEdge, items, rowHeight = 32) {
    this.scene      = scene;
    this.bottomEdge = bottomEdge;
    const columns   = Math.ceil(items.length / LINES) || 1;
    this.rowHeight  = rowHeight = Math.max(ROW_MIN, TOUCH ? Math.min(42, rowHeight) : rowHeight);
    this.lines      = Math.ceil(items.length / columns);
    // A long list is squeezed rather than run off the bottom
    const room      = bottomEdge - VIEW.BAR - 4 - ROLLER * 2 - HEADER - 6;
    if (!TOUCH) this.rowHeight = rowHeight = Math.min(rowHeight, Math.floor(room / this.lines));
    this.extra      = (columns - 1) * (INNER_W + GUTTER);   // px the art is widened by
    this.width      = ROLL_W + this.extra;
    this.opened     = false;
    this.full       = 0;       // px of cloth when fully open
    this.openness   = 0;       // 0 rolled up, 1 fully open

    this.box = scene.add.container(0, 0).setDepth(50).setVisible(false);

    this.cloth  = this._art('scroll_body', CLOTH_W, 400, CAP.CLOTH);
    this.top    = this._art('scroll_top', ROLL_W, ROLLER, CAP.ROLLER);
    this.bottom = this._art('scroll_bottom', ROLL_W, ROLLER, CAP.ROLLER);
    // Swallows clicks so they do not reach the world behind the scroll
    this.shield = scene.add.rectangle(0, 0, this.width, 10, 0, 0).setOrigin(0.5, 0).setInteractive();

    this.name   = this._text(ROLLER + 6, 17, FONT_HEADING);
    this.status = this._text(ROLLER + 28, 12, FONT_BODY);

    this.rows = items.map((item, i) => {
      const x    = (Math.floor(i / this.lines) - (columns - 1) / 2) * (INNER_W + GUTTER);
      const y    = ROLLER + HEADER + (i % this.lines) * rowHeight;
      const band = scene.add.graphics().setPosition(x, y);
      const text = this._text(y + (rowHeight - 6) / 2, 14, FONT_BODY).setX(x).setOrigin(0.5);
      const hit  = scene.add.rectangle(x, y, INNER_W, rowHeight - 6, 0, 0).setOrigin(0.5, 0).setInteractive({ cursor: 'pointer' });
      const row  = { item, y, band, text, hit, hover: false };
      hit.on('pointerover', () => { row.hover = true; });
      hit.on('pointerout',  () => { row.hover = false; });
      hit.on('pointerdown', () => this.choose(item));
      return row;
    });

    this.box.add([
      this.shield, ...this.cloth, this.name, this.status,
      ...this.rows.flatMap(r => [r.band, r.text, r.hit]),
      ...this.top, ...this.bottom,
    ]);
  }

  // Px of cloth showing. Quick to start, slow to settle.
  get unrolled() { return this.full * (1 - (1 - this.openness) ** 3); }

  open(at) {
    this.opened = true;
    this._listen(true);
    this._place(at);
  }

  close() {
    this.opened = false;
    this._listen(false);
  }

  update(delta) {
    if (!this.box.visible) return;
    this.openness = this.opened
      ? Math.min(1, this.openness + delta / OPEN_MS)
      : Math.max(0, this.openness - delta / CLOSE_MS);
    if (!this.opened && this.openness === 0) this.box.setVisible(false);
    if (this.opened) this._write();
    this._layOut();
  }

  // ------------------------------------------------------------------ private

  // While it rolls up, clicks go through to whatever is behind
  _listen(on) {
    for (const part of [this.shield, ...this.rows.map(row => row.hit)]) part.input.enabled = on;
  }

  // To the right of the click, or to the left if there is no room
  _place({ x, y }) {
    this.full = HEADER + this.lines * this.rowHeight + 6;
    const height = ROLLER * 2 + this.full;
    // A long list stretches the cloth
    for (const part of this.cloth) if (part.setCrop) part.scaleY = Math.max(ART_SCALE, (this.full + 6) / part.height);
    const right  = x + 24 + this.width <= VIEW.MAP_W;
    const left   = right ? x + 24 : Math.max(0, x - 24 - this.width);
    this.box.setPosition(
      left + this.width / 2,
      Math.max(VIEW.BAR + (TOUCH ? 1 : 4), Math.min(y - ROLLER, this.bottomEdge - height)),
    );
    this.box.setVisible(true);
    this.openness = 0;
  }

  _write() {
    const { title, status } = this.heading();
    this.name.setText(title);
    this.status.setText(status);
    for (const row of this.rows) {
      const { text, held, open } = this.entry(row.item);
      row.text.setText(text);
      row.text.setColor(held ? '#f3e6cc' : '#1d2a3f').setAlpha(open ? 1 : 0.45);
      this._stitch(row, held ? STITCH.terracotta : row.hover && open ? STITCH.ochre : null);
    }
  }

  // Embroidered band: wool fill, navy outline, running stitch inside
  _stitch({ band }, fill) {
    const w = INNER_W;
    const h = this.rowHeight - 6;
    band.clear();
    if (fill) band.fillStyle(fill, 1).fillRect(-w / 2, 0, w, h);
    band.lineStyle(2, STITCH.navy, 1).strokeRect(-w / 2, 0, w, h);
    band.lineStyle(1, fill ? STITCH.linen : STITCH.terracotta, 0.9);
    for (let x = -w / 2 + 5; x < w / 2 - 7; x += 7) {
      band.lineBetween(x, 3.5, x + 4, 3.5);
      band.lineBetween(x, h - 3.5, x + 4, h - 3.5);
    }
  }

  // Show only what has been unrolled so far
  _layOut() {
    const h = this.unrolled;
    for (const part of this.cloth) {
      part.setY(ROLLER - 3);
      if (part.setCrop) part.setCrop(part.from, 0, part.span, (h + 6) / part.scaleY);
      else part.setSize(CLOTH_W + this.extra, h + 6);
    }
    for (const part of this.bottom) part.setY(ROLLER + h);
    this.shield.setSize(this.width, h + ROLLER * 2);
    this.shield.input.hitArea.setSize(this.width, h + ROLLER * 2);

    const shows = bottom => bottom <= ROLLER + h;
    this.name.setVisible(shows(ROLLER + 26));
    this.status.setVisible(shows(ROLLER + 44));
    for (const row of this.rows) {
      const visible = shows(row.y + this.rowHeight - 6);
      for (const part of [row.band, row.text, row.hit]) part.setVisible(visible);
    }
  }

  // The pieces of one part of the scroll. Widened, it is cut in three so that only the
  // middle stretches. `from` and `span` are the art px each piece shows.
  _art(key, w, h, cap) {
    const { scene } = this;
    if (!scene.textures.exists(key)) {
      return [scene.add.rectangle(0, 0, w + this.extra, h, STITCH.linen).setOrigin(0.5, 0).setStrokeStyle(2, STITCH.navy)];
    }
    scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
    const piece = (x, from, span, widen = 1) => {
      const image = scene.add.image(x, 0, key).setOrigin(0.5, 0).setScale(ART_SCALE * widen, ART_SCALE);
      image.setCrop(from, 0, span, image.height);
      return Object.assign(image, { from, span });
    };
    const { width } = scene.textures.get(key).getSourceImage();
    if (!this.extra) return [piece(0, 0, width)];
    const middle = width - cap * 2;
    return [
      piece(0, cap, middle, 1 + this.extra / ART_SCALE / middle),
      piece(-this.extra / 2, 0, cap),
      piece(this.extra / 2, width - cap, cap),
    ];
  }

  _text(y, size, fontFamily) {
    return this.scene.add.text(0, y, '', {
      fontFamily, fontSize: `${size}px`, color: '#1d2a3f', align: 'center',
    }).setOrigin(0.5, 0);
  }
}
