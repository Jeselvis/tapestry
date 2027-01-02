import { SCREEN, PALETTE } from '../constants.js';
import { TOUCH, VIEW, sharpenText } from '../device.js';
import { VillagePanel } from './VillagePanel.js';
import { TouchPanel, BUTTONS_W } from './TouchPanel.js';

const FONT_BODY    = '"IM Fell English", serif';
const FONT_HEADING = 'Cinzel, serif';

export class HUDScene extends Phaser.Scene {
  constructor() {
    super({ key: 'HUDScene', active: false });
    this.kingdom      = null;
    this.eventSystem  = null;
    this._resTexts    = {};
    this._modal       = null;
    this._activeEvent = null;
  }

  init({ kingdom, eventSystem, village }) {
    this.village     = village;
    this.kingdom     = kingdom;
    this.eventSystem = eventSystem;
  }

  create() {
    const cfg = this.registry.get('config');
    this._resources = cfg.kingdom.resources ?? [];
    this._labels    = cfg.kingdom.labels    ?? {};

    if (TOUCH) this.cameras.main.setOrigin(0, 0).setZoom(VIEW.K);
    sharpenText(this);

    this._buildHUD();
    this._villagePanel = this.village ? new (TOUCH ? TouchPanel : VillagePanel)(this, this.village) : null;
    this._buildScrollModal();

    // This scene keeps running while the map is paused, so it does the fetching
    this.registry.get('art').begin(this);

    this.kingdom.onChange(() => this._refreshHUD());
    this.eventSystem.onEvent(eventDef => this._showScroll(eventDef));
  }

  update(_time, delta) {
    this._villagePanel?.update(delta);
  }

  // Build everything again for a screen that has changed size
  relayout() {
    const { lastNews = 0, hintLeft = 0 } = this._villagePanel ?? {};
    this.village?.select(null);
    this._villagePanel?._hold?.(false);
    this.tweens.killAll();
    this.children.removeAll(true);
    this.cameras.main.setSize(this.scale.width, this.scale.height).setZoom(VIEW.K);
    this._resTexts = {};
    this._buildHUD();
    if (this.village) {
      this._villagePanel = new TouchPanel(this, this.village);
      Object.assign(this._villagePanel, { lastNews, hintLeft });
    }
    this._buildScrollModal();
    if (this._activeEvent) this._showScroll(this._activeEvent);
  }

  // ------------------------------------------------------------------ HUD

  _buildHUD() {
    const bar = this.add.rectangle(0, 0, VIEW.MAP_W, VIEW.BAR, PALETTE.inkLight).setOrigin(0, 0);
    if (TOUCH) bar.setInteractive();   // taps on it are not for the map
    this.add.rectangle(0, VIEW.BAR - 1, VIEW.MAP_W, 2, PALETTE.sepia).setOrigin(0, 0);

    const inset = TOUCH ? 0 : 24;
    const room  = TOUCH ? VIEW.W - (this.village ? BUTTONS_W : 0) : SCREEN.WIDTH - 40;
    const colW  = room / this._resources.length;

    this._resources.forEach((res, i) => {
      const x = inset + i * colW + colW / 2;

      this.add.text(x, TOUCH ? 5 : 8, this._labels[res] ?? res.toUpperCase(), {
        fontFamily: FONT_HEADING,
        fontSize:   TOUCH ? '10px' : '9px',
        color:      '#8b6914',
        letterSpacing: 1,
      }).setOrigin(0.5, 0);

      this._resTexts[res] = this.add.text(x, TOUCH ? 18 : 24, '0', {
        fontFamily: FONT_HEADING,
        fontSize:   '18px',
        color:      '#f3eadb',
      }).setOrigin(0.5, 0);
    });

    this._refreshHUD();
  }

  _refreshHUD() {
    if (!this.kingdom) return;
    Object.entries(this._resTexts).forEach(([res, txt]) => {
      const val = this.kingdom.get(res);
      txt.setText(typeof val === 'number' ? Math.floor(val).toString() : String(val));

      if (res === 'morale') {
        const v = Math.floor(val);
        txt.setColor(v < 25 ? '#7a1a1a' : v < 50 ? '#c8a84b' : '#f3eadb');
      }
    });
  }

  // ------------------------------------------------------------------ Scroll modal

  _buildScrollModal() {
    const cx = VIEW.MAP_W / 2;
    const cy = VIEW.H / 2 + (TOUCH ? 0 : 20);
    const W  = 540;
    const H  = 370;

    this._modal = this.add.container(cx, cy);
    this._modal.setVisible(false);
    this._modal.setDepth(100);

    const shadow  = this.add.rectangle(6, 6, W, H, 0x000000, 0.35).setOrigin(0.5);
    const body    = this.add.rectangle(0, 0, W, H, PALETTE.parchment).setOrigin(0.5);
    body.setStrokeStyle(2, PALETTE.darkSepia, 1);

    const curlTop = this.add.rectangle(0, -H / 2, W, 18, PALETTE.darkSepia, 0.9).setOrigin(0.5, 0.5);
    const curlBot = this.add.rectangle(0,  H / 2, W, 18, PALETTE.darkSepia, 0.9).setOrigin(0.5, 0.5);

    const knots = [-W / 2 + 12, W / 2 - 12].flatMap(x => [
      this.add.text(x, -H / 2, '◉', { fontFamily: FONT_BODY, fontSize: '14px', color: '#8b6914' }).setOrigin(0.5),
      this.add.text(x,  H / 2, '◉', { fontFamily: FONT_BODY, fontSize: '14px', color: '#8b6914' }).setOrigin(0.5),
    ]);

    const divider = this.add.rectangle(0, -H / 2 + 50, W - 60, 1, PALETTE.darkSepia, 0.5).setOrigin(0.5);

    this._modalTitle = this.add.text(0, -H / 2 + 28, '', {
      fontFamily: FONT_HEADING,
      fontSize:   '20px',
      color:      '#1a0f07',
    }).setOrigin(0.5);

    this._modalBody = this.add.text(0, -H / 2 + 68, '', {
      fontFamily: FONT_BODY,
      fontSize:   TOUCH ? '16px' : '14px',
      color:      '#2c1810',
      wordWrap:   { width: W - 60 },
      lineSpacing: 4,
    }).setOrigin(0.5, 0);

    this._choiceButtons = [];
    this._lastChoiceY   = H / 2 - 34;
    for (let i = 0; i < 4; i++) {
      const btn = this._makeChoiceButton(0, 0, W - 60, i);
      this._choiceButtons.push(btn);
    }

    this._modal.add([
      shadow, body, curlTop, curlBot, ...knots, divider,
      this._modalTitle, this._modalBody,
      ...this._choiceButtons.flatMap(b => [b.rect, b.text]),
    ]);
  }

  _makeChoiceButton(x, y, w, index) {
    const rect = this.add.rectangle(x, y, w, TOUCH ? 40 : 36, PALETTE.darkSepia).setOrigin(0.5);
    rect.setStrokeStyle(1, PALETTE.sepia, 0.6);
    rect.setInteractive({ cursor: 'pointer' });

    const text = this.add.text(x, y, '', {
      fontFamily: FONT_BODY,
      fontSize:   TOUCH ? '16px' : '13px',
      color:      '#f3eadb',
    }).setOrigin(0.5);

    rect.on('pointerover',  () => rect.setFillStyle(PALETTE.sepia));
    rect.on('pointerout',   () => rect.setFillStyle(PALETTE.darkSepia));
    rect.on('pointerdown',  () => this._resolveChoice(index));

    return { rect, text };
  }

  _showScroll(eventDef) {
    this._activeEvent = eventDef;
    this._modalTitle.setText(eventDef.label);
    this._modalBody.setText(eventDef.description);

    const slots = Math.max(3, eventDef.choices.length);
    this._choiceButtons.forEach((btn, i) => {
      const y = this._lastChoiceY - (slots - 1 - i) * 46;
      btn.rect.setY(y);
      btn.text.setY(y);
      const choice = eventDef.choices[i];
      const visible = !!choice;
      btn.rect.setVisible(visible);
      btn.text.setVisible(visible);
      if (choice) btn.text.setText(choice.label);
    });

    this._modal.setVisible(true);
    this._modal.setAlpha(0);
    this.tweens.add({
      targets:  this._modal,
      alpha:    1,
      scaleX:   { from: 0.6, to: 1 },
      scaleY:   { from: 0.6, to: 1 },
      duration: 280,
      ease:     'Back.Out',
    });

    this.scene.pause('LayerScene');
  }

  _hideScroll() {
    this.tweens.add({
      targets:  this._modal,
      alpha:    0,
      scaleX:   0.7,
      scaleY:   0.7,
      duration: 200,
      ease:     'Cubic.In',
      onComplete: () => {
        this._modal.setVisible(false);
        this._activeEvent = null;
        this.scene.resume('LayerScene');
      },
    });
  }

  // The tower has fallen, or `ending` has happened: { label, description }, where DAYS is how
  // long he ruled. The only way on is a fresh start.
  showDefeat(ending = null) {
    const days  = this.kingdom.get('day');
    const folk  = Math.floor(this.kingdom.get('population'));
    this._showScroll({
      label:       ending?.label ?? 'The Tower Has Fallen',
      description: ending?.description.replace('DAYS', `${days} ${days === 1 ? 'day' : 'days'}`) ?? `The king is buried under his own battlements after ${days} ${days === 1 ? 'day' : 'days'} of rule. `
        + `${folk || 'No'} ${folk === 1 ? 'soul remains' : 'souls remain'} in the village. They do not seem very upset.`,
      choices:     [{ label: 'Begin again' }],
      onChoose:    () => window.location.reload(),
    });
  }

  _resolveChoice(index) {
    if (!this._activeEvent) return;
    if (this._activeEvent.onChoose) {
      this._activeEvent.onChoose(index);
      return;
    }
    this.eventSystem.resolveChoice(this._activeEvent.id, index);
    this._hideScroll();
  }
}
