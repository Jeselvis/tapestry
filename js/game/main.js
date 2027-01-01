import { GAME_CONFIG } from './config.js';
import { BootScene  } from '../engine/scenes/BootScene.js';
import { LayerScene } from '../engine/scenes/LayerScene.js';
import { HUDScene   } from '../engine/scenes/HUDScene.js';
import { SCREEN, PALETTE } from '../engine/constants.js';
import { TOUCH, VIEW, pauseWhenUpright, refitOnResize } from '../engine/device.js';

const game = new Phaser.Game({
  type:            Phaser.AUTO,
  width:           TOUCH ? Math.round(VIEW.W * VIEW.K) : SCREEN.WIDTH + (GAME_CONFIG.village ? SCREEN.PANEL : 0),
  height:          Math.round(VIEW.H * VIEW.K),
  backgroundColor: PALETTE.parchment,
  parent:          document.body,
  scene:           [BootScene, LayerScene, HUDScene],
  scale: {
    mode:       Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  render: {
    antialias:   false,
    pixelArt:    false,
    roundPixels: true,
  },
  callbacks: {
    preBoot: (g) => g.registry.set('config', GAME_CONFIG),
  },
});

pauseWhenUpright(game);
refitOnResize(() => {
  const hud = game.scene.getScene('HUDScene');
  if (!hud.kingdom) return;   // still loading
  game.scale.setGameSize(Math.round(VIEW.W * VIEW.K), Math.round(VIEW.H * VIEW.K));
  game.scene.getScene('LayerScene').touch?.layout();
  hud.relayout();
});
