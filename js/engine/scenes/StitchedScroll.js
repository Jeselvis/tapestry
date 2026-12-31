import { SCREEN, STITCH } from '../constants.js';

const FONT_BODY    = '"IM Fell English", serif';
const FONT_HEADING = 'Cinzel, serif';

const ART_SCALE = 0.5;     // scroll art is drawn at twice its game size
const WIDTH     = 272;     // knob to knob
const ROLLER    = 38;      // height of the top roller
const CLOTH_W   = 197;
const INNER_W   = 134;     // blank cloth between the embroidered borders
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
    this.rowHeight  = rowHeight;
    this.opened     = false;
    this.full       = 0;       // px of cloth when fully open
    this.openness   = 0;       // 0 rolled up, 1 fully open

    this.box = scene.add.container(0, 0).setDepth(50).setVisible(false);

    this.cloth  = this._art('scroll_body', CLOTH_W, 400);
    this.top    = this._art('scroll_top', WIDTH, ROLLER);
    this.bottom = this._art('scroll_bottom', WIDTH, ROLLER);
    // Swallows clicks so they do not reach the world behind the scroll
    this.shield = scene.add.rectangle(0, 0, WIDTH, 10, 0, 0).setOrigin(0.5, 0).setInteractive();

    this.name   = this._text(ROLLER + 6, 17, FONT_HEADING);
    this.status = this._text(ROLLER + 28, 12, FONT_BODY);

    this.rows = items.map((item, i) => {
      const y    = ROLLER + HEADER + i * rowHeight;
      const band = scene.add.graphics().setPosition(0, y);
      const text = this._text(y + 4, 14, FONT_BODY);
      const hit  = scene.add.rectangle(0, y, INNER_W, rowHeight - 6, 0, 0).setOrigin(0.5, 0).setInteractive({ cursor: 'pointer' });
      const row  = { item, y, band, text, hit, hover: false };
      hit.on('pointerover', () => { row.hover = true; });
      hit.on('pointerout',  () => { row.hover = false; });
      hit.on('pointerdown', () => this.choose(item));
      return row;
    });

    this.box.add([
      this.shield, this.cloth, this.name, this.status,
      ...this.rows.flatMap(r => [r.band, r.text, r.hit]),
      this.top, this.bottom,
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
    this.full = HEADER + this.rows.length * this.rowHeight + 6;
    const height = ROLLER * 2 + this.full;
    // A long list stretches the cloth
    if (this.cloth.setCrop) this.cloth.scaleY = Math.max(ART_SCALE, (this.full + 6) / this.cloth.height);
    const right  = x + 24 + WIDTH <= SCREEN.WIDTH;
    const left   = right ? x + 24 : Math.max(0, x - 24 - WIDTH);
    this.box.setPosition(
      left + WIDTH / 2,
      Math.max(60, Math.min(y - ROLLER, this.bottomEdge - height)),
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
    this.cloth.setY(ROLLER - 3);
    if (this.cloth.setCrop) this.cloth.setCrop(0, 0, this.cloth.width, (h + 6) / this.cloth.scaleY);
    else this.cloth.setSize(CLOTH_W, h + 6);
    this.bottom.setY(ROLLER + h);
    this.shield.setSize(WIDTH, h + ROLLER * 2);
    this.shield.input.hitArea.setSize(WIDTH, h + ROLLER * 2);

    const shows = bottom => bottom <= ROLLER + h;
    this.name.setVisible(shows(ROLLER + 26));
    this.status.setVisible(shows(ROLLER + 44));
    for (const row of this.rows) {
      const visible = shows(row.y + this.rowHeight - 6);
      for (const part of [row.band, row.text, row.hit]) part.setVisible(visible);
    }
  }

  _art(key, w, h) {
    const { scene } = this;
    if (!scene.textures.exists(key)) {
      return scene.add.rectangle(0, 0, w, h, STITCH.linen).setOrigin(0.5, 0).setStrokeStyle(2, STITCH.navy);
    }
    scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
    return scene.add.image(0, 0, key).setOrigin(0.5, 0).setScale(ART_SCALE);
  }

  _text(y, size, fontFamily) {
    return this.scene.add.text(0, y, '', {
      fontFamily, fontSize: `${size}px`, color: '#1d2a3f', align: 'center',
    }).setOrigin(0.5, 0);
  }
}
