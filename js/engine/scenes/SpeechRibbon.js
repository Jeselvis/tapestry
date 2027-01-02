import { LAYERS, SCREEN, STITCH } from '../constants.js';
import { TOUCH, VIEW } from '../device.js';

const FONT_BODY = '"IM Fell English", serif';

const CLEAR = 46;    // px between the king's mouth and the ribbon, room for his hands
const WRAP  = 300;
const PAD   = { X: 20, Y: 7 };
const NOTCH = 11;    // depth of the swallowtail ends

// A linen ribbon with swallowtail ends and a stitched hem
export function weaveRibbon(g, x, y, w, h) {
  const mid = y + h / 2;
  const outline = [
    { x, y }, { x: x + w, y }, { x: x + w - NOTCH, y: mid }, { x: x + w, y: y + h }, { x, y: y + h }, { x: x + NOTCH, y: mid },
  ];
  g.fillStyle(STITCH.linen, 1).fillPoints(outline, true);
  g.lineStyle(2, STITCH.navy, 1).strokePoints(outline, true, true);
  g.lineStyle(1, STITCH.terracotta, 0.9);
  for (let px = x + 9; px < x + w - 12; px += 7) {
    g.lineBetween(px, y + 3.5, px + 4, y + 3.5);
    g.lineBetween(px, y + h - 3.5, px + 4, y + h - 3.5);
  }
}

// The king's words on a linen ribbon, unfurled from his mouth
export class SpeechRibbon {
  constructor(scene, seat) {
    this.seat  = seat;
    this.cloth = scene.add.graphics().setDepth(40);
    this.text  = scene.add.text(0, 0, '', {
      fontFamily: FONT_BODY, fontSize: '15px', color: '#1d2a3f', align: 'center', wordWrap: { width: WRAP },
    }).setOrigin(0.5).setDepth(41);
    this.show(false);
  }

  // Stays on the side he was facing when he began to speak
  say(words) {
    const { x, y, facing } = this.seat.mouth ?? { x: SCREEN.WIDTH / 2, y: LAYERS.HUD_OFFSET + 40, facing: 1 };
    this.text.setText(words);
    const w   = this.text.width + PAD.X * 2;
    const h   = this.text.height + PAD.Y * 2;
    // On a phone he is often out of view, so his words go under the top bar
    const cx  = TOUCH ? VIEW.W / 2 : x + facing * (CLEAR + w / 2);
    const top = TOUCH ? VIEW.BAR + 6 : Math.max(LAYERS.HUD_OFFSET + 6, y - h + 8);
    this.text.setPosition(cx, top + h / 2);
    this._weave(cx - w / 2, top, w, h, x + facing * 24, y, facing);
  }

  show(visible) {
    this.cloth.setVisible(visible);
    this.text.setVisible(visible);
  }

  // ------------------------------------------------------------------ private

  _weave(x, y, w, h, mouthX, mouthY, facing) {
    const near = facing > 0 ? x : x + w;
    const g    = this.cloth.clear();

    // Thread from his lips, clear of his head if he turns away
    if (!TOUCH) g.lineStyle(2, STITCH.terracotta, 1).lineBetween(mouthX, mouthY, near + facing * NOTCH, Math.min(y + h - 6, mouthY));

    weaveRibbon(g, x, y, w, h);
  }
}
