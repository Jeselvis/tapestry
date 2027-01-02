import { LAYERS, PALETTE, SCREEN, rowDepth } from '../constants.js';
import { weaveRibbon } from './SpeechRibbon.js';

const WRAP   = 240;
const PAD    = { X: 20, Y: 7 };
const ABOVE  = 14;    // px between the speaker and the ribbon
const UNFURL = 18;    // ticks to come out, and to go back in

// A ribbon of words on the map, unfurling from whoever says them. `says` returns
// { words, ticks, left } or null, and `from` where they come out, { x, y }, and the
// `top` of the speaker, which the ribbon stays above.
export class DoorRibbon {
  constructor(scene, { says, from, size = 17 }) {
    this.says  = says;
    this.from  = from;
    this.cloth = scene.add.graphics();
    this.text  = scene.add.text(0, 0, '', {
      fontFamily: '"IM Fell English", serif', fontSize: `${size}px`, color: '#1d2a3f', align: 'center', wordWrap: { width: WRAP },
    }).setOrigin(0.5);
    this.box = scene.add.container(0, 0, [this.cloth, this.text]).setDepth(rowDepth(LAYERS.COUNT)).setVisible(false);
  }

  // Shouted from inside a building
  static ofBuilding(scene, building) {
    const { groundY, scale } = scene.layers[building.layerIndex];
    const height = building.height * scale;
    return new DoorRibbon(scene, {
      says: () => building.outcry,
      from: () => ({ x: building.door.x, y: groundY - height * 0.25, top: groundY - height }),
    });
  }

  // Said by a villager, and carried along with them
  static ofPerson(scene, ent) {
    return new DoorRibbon(scene, {
      size: 14,
      says: () => ent.murmur,
      from: () => {
        const height = ent.height * scene.layers[ent.layerIndex].scale;
        const above  = 34 * scene.layers[ent.layerIndex].scale;   // clear of stars and clouds
        return { x: ent.x + ent.drawnWidth / 2, y: ent.sprite.y - height * 0.85, top: ent.sprite.y - height - above };
      },
    });
  }

  render() {
    const said = this.says();
    this.box.setVisible(!!said);
    if (!said) {
      this.shown = null;
      return;
    }
    const at = this.from();
    if (this.shown !== said) this._write(said, at);
    const out = Math.min(1, (said.ticks - said.left) / UNFURL, said.left / UNFURL);
    this.box.setPosition(at.x, at.y).setScale(Math.max(0.01, out));
  }

  destroy() { this.box.destroy(); }

  // ------------------------------------------------------------------ private

  // Drawn around the speaker, so that growing the box pulls the ribbon out of them
  _write(said, at) {
    this.shown = said;
    this.text.setText(said.words);
    const w    = this.text.width + PAD.X * 2;
    const h    = this.text.height + PAD.Y * 2;
    const left = Math.max(6, Math.min(SCREEN.WIDTH - w - 6, at.x - w / 2)) - at.x;
    const top  = at.top - ABOVE - h - at.y;
    this.text.setPosition(left + w / 2, top + h / 2);
    this.cloth.clear().lineStyle(2, PALETTE.bloodRed, 1).lineBetween(0, 0, 0, top + h);
    weaveRibbon(this.cloth, left, top, w, h);
  }
}
