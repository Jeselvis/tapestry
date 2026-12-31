import { SCREEN, LAYERS, PALETTE } from '../constants.js';
import { OrderScroll } from './OrderScroll.js';

const FONT_BODY = '"IM Fell English", serif';

export const PANEL_TOP = 624;

const CHIP     = { W: 124, H: 26, GAP: 4, COLS: 9, ROWS: 3 };
const NOTICE_MS = 6000;

// Strip along the bottom of the screen naming everyone in the village, with news
// under the resource bar. Selecting anyone, here or in the world, unrolls the order scroll.
export class VillagePanel {
  constructor(scene, village) {
    this.scene    = scene;
    this.village  = village;
    this.lastNews = 0;
    this.newsLeft = 0;

    // Interactive so clicks on the strip do not reach the world behind it
    scene.add.rectangle(0, PANEL_TOP, SCREEN.WIDTH, SCREEN.HEIGHT - PANEL_TOP, PALETTE.inkLight)
      .setOrigin(0, 0).setInteractive();
    scene.add.rectangle(0, PANEL_TOP, SCREEN.WIDTH, 2, PALETTE.sepia).setOrigin(0, 0);

    this.chips = Array.from({ length: CHIP.COLS * CHIP.ROWS }, (_, i) => {
      const x = 12 + (i % CHIP.COLS) * (CHIP.W + CHIP.GAP);
      const y = PANEL_TOP + 7 + Math.floor(i / CHIP.COLS) * (CHIP.H + CHIP.GAP);
      return this._button(x, y, CHIP.W, CHIP.H, () => village.select(village.villagers[i] ?? null));
    });

    this.hint = this._text(SCREEN.WIDTH / 2, SCREEN.HEIGHT - 8, 13, '#c8a84b').setOrigin(0.5, 1)
      .setText('Click a villager to give them a job.');
    this.news = this._text(SCREEN.WIDTH / 2, LAYERS.HUD_OFFSET + 14, 15, '#7a1a1a').setOrigin(0.5, 0);

    this.scroll = new OrderScroll(scene, village, PANEL_TOP - 4);
  }

  update(delta) {
    const { village } = this;
    const chosen = village.selected;

    this.chips.forEach((chip, i) => {
      const ent = village.villagers[i];
      this._show(chip, !!ent);
      if (!ent) return;
      const job = village.jobs[ent.job];
      chip.text.setText(job ? `${ent.name}, ${job.label.toLowerCase()}` : ent.isChild ? `${ent.name}, child` : ent.name);
      chip.text.setColor(ent.panic > 0 ? '#e08060' : job ? '#c8a84b' : '#f3eadb');
      chip.rect.setFillStyle(ent === chosen ? PALETTE.sepia : PALETTE.darkSepia);
    });

    this.hint.setVisible(village.villagers.length <= CHIP.COLS * (CHIP.ROWS - 1));
    this.scroll.update(delta);

    this.newsLeft -= delta;
    const fresh = village.notices.filter(n => n.id > this.lastNews);
    if (fresh.length) {
      this.lastNews = fresh[fresh.length - 1].id;
      this.newsLeft = NOTICE_MS;
      this.news.setText(fresh.slice(-3).map(n => n.text).join('  '));
    }
    this.news.setVisible(this.newsLeft > 0);
  }

  _show({ rect, text }, visible) {
    rect.setVisible(visible);
    text.setVisible(visible);
  }

  _text(x, y, size, color) {
    return this.scene.add.text(x, y, '', { fontFamily: FONT_BODY, fontSize: `${size}px`, color });
  }

  _button(x, y, w, h, onClick) {
    const rect = this.scene.add.rectangle(x, y, w, h, PALETTE.darkSepia).setOrigin(0, 0);
    rect.setStrokeStyle(1, PALETTE.sepia, 0.6);
    rect.setInteractive({ cursor: 'pointer' });
    rect.on('pointerdown', onClick);
    const text = this._text(x + w / 2, y + h / 2, 13, '#f3eadb').setOrigin(0.5);
    return { rect, text };
  }
}
