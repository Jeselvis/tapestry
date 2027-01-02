import { SCREEN, PALETTE } from '../constants.js';
import { TOUCH, VIEW } from '../device.js';
import { OrderScroll } from './OrderScroll.js';
import { BuildScroll } from './BuildScroll.js';
import { SpeechRibbon } from './SpeechRibbon.js';

const FONT_BODY = '"IM Fell English", serif';

const LEFT      = SCREEN.WIDTH;
const MARGIN    = 12;
const W         = SCREEN.PANEL - MARGIN * 2;
const CHIP      = { H: 20, GAP: 3, COUNT: 26 };
const BUILD_H   = 38;
const BUILD_Y   = SCREEN.HEIGHT - MARGIN - BUILD_H;
const NOTICE_MS = 6000;

// Opens beside the game, which holds still while its tab is out of sight
export const openHelp = () => window.open('how-to-play.html', '_blank');

// Column to the right of the map naming everyone in the village, with the Build
// button at its foot. Selecting anyone, here or in the world, unrolls the order
// scroll. News is spoken by the king, or shown under the resource bar if there is none.
export class VillagePanel {
  constructor(scene, village) {
    this.scene    = scene;
    this.village  = village;
    this.lastNews = 0;
    this.newsLeft = 0;
    this.listed   = true;    // the names are on show
    this.sells    = village.forSale().length > 0;

    this._layOut();
    this.ribbon = village.seat ? new SpeechRibbon(scene, village.seat) : null;
    this.news = this._text(VIEW.MAP_W / 2, VIEW.BAR + 16, 15, '#7a1a1a').setOrigin(0.5, 0);
    this.scroll = new OrderScroll(scene, village, VIEW.H - 4);
  }

  // The frame, names, Build button and hint. TouchPanel arranges them for fingers.
  _layOut() {
    const { scene, village } = this;
    // Interactive so clicks on the panel do not reach the world behind it
    scene.add.rectangle(LEFT, 0, SCREEN.PANEL, SCREEN.HEIGHT, PALETTE.inkLight)
      .setOrigin(0, 0).setInteractive();
    scene.add.rectangle(LEFT, 0, 2, SCREEN.HEIGHT, PALETTE.sepia).setOrigin(0, 0);

    this.chips = Array.from({ length: CHIP.COUNT }, (_, i) => (
      this._button(LEFT + MARGIN, MARGIN + i * (CHIP.H + CHIP.GAP), W, CHIP.H, () => village.select(village.villagers[i] ?? null))
    ));

    this._addBuild(LEFT + MARGIN, BUILD_Y, W, BUILD_H);
    this._addHelp(22, VIEW.BAR / 2, 15);

    this.hint = this._text(LEFT + SCREEN.PANEL / 2, BUILD_Y - 8, 13, '#c8a84b').setOrigin(0.5, 1)
      .setAlign('center').setWordWrapWidth(W);
  }

  _addBuild(x, y, w, h) {
    if (!this.sells) return;
    this.build = this._button(x, y, w, h, () => this._toggleBuild(), 17);
    this.build.rect.setFillStyle(PALETTE.bloodRed);
    this.buildScroll = new BuildScroll(this.scene, this.village, VIEW.H - 4);
  }

  _addHelp(x, y, radius) {
    const rect = this.scene.add.circle(x, y, radius, PALETTE.bloodRed).setStrokeStyle(2, PALETTE.sepia).setDepth(40);
    rect.setInteractive({ cursor: 'pointer' }).on('pointerdown', openHelp);
    this.help = { rect, text: this._text(x, y, radius + 4, '#f3eadb').setText('?').setOrigin(0.5).setDepth(41) };
  }

  _idleHint() { return 'Click a villager to give them a job.'; }

  update(delta) {
    const { village } = this;
    const chosen = village.selected;

    this.chips.forEach((chip, i) => {
      const ent = village.villagers[i];
      this._show(chip, !!ent && this.listed);
      if (!ent || !this.listed) return;
      const job = village.jobs[ent.job];
      const stars = '★'.repeat(village.starsOf(ent));
      chip.text.setText(job ? `${ent.name}, ${job.label.toLowerCase()}${stars && ` ${stars}`}` : ent.isChild ? `${ent.name}, child` : ent.name);
      chip.text.setColor(ent.panic > 0 ? '#e08060' : job ? '#c8a84b' : '#f3eadb');
      chip.rect.setFillStyle(ent === chosen ? PALETTE.sepia : PALETTE.darkSepia);
    });

    const skill = chosen && village.starsOf(chosen) && !village.jobs[chosen.job].forLife
      ? `${chosen.name} is ${village.rankOf(chosen) === 'expert' ? 'an' : 'a'} ${village.rankOf(chosen)} ${village.jobs[chosen.job].label.toLowerCase()}. A new job means starting over.` : null;
    this.hint.setText(village.placingHint(TOUCH) ?? skill ?? this._idleHint());
    this.scroll.update(delta);
    if (this.sells) {
      this.build.text.setText(village.placing ? 'Cancel' : 'Build');
      if (village.selected) this.buildScroll.close();
      this.buildScroll.update(delta);
      village.pondering = this.buildScroll.opened;
    }

    this.newsLeft -= delta;
    const fresh = village.notices.filter(n => n.id > this.lastNews);
    if (fresh.length) {
      this.lastNews = fresh[fresh.length - 1].id;
      this.newsLeft = NOTICE_MS;
      const text = fresh.slice(-3).map(n => n.text).join('  ');
      if (this.ribbon) this.ribbon.say(text);
      else this.news.setText(text);
    }
    if (this.ribbon) this.ribbon.show(this.newsLeft > 0 && !village.fallen);
    else this.news.setVisible(this.newsLeft > 0);
  }

  _toggleBuild() {
    const { village, buildScroll } = this;
    if (village.placing) {
      village.placing = null;
      return;
    }
    if (buildScroll.opened) {
      buildScroll.close();
      return;
    }
    village.select(null);
    buildScroll.open({ x: this.build.rect.x, y: this.build.rect.y });
  }

  _show({ rect, text }, visible) {
    rect.setVisible(visible);
    text.setVisible(visible);
  }

  _text(x, y, size, color) {
    return this.scene.add.text(x, y, '', { fontFamily: FONT_BODY, fontSize: `${size}px`, color });
  }

  _button(x, y, w, h, onClick, size = 13) {
    const rect = this.scene.add.rectangle(x, y, w, h, PALETTE.darkSepia).setOrigin(0, 0);
    rect.setStrokeStyle(1, PALETTE.sepia, 0.6);
    rect.setInteractive({ cursor: 'pointer' });
    rect.on('pointerdown', onClick);
    const text = this._text(x + w / 2, y + h / 2, size, '#f3eadb').setOrigin(0.5);
    return { rect, text };
  }
}
