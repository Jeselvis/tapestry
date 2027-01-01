import { SCREEN } from './constants.js';

const matches = query => !!globalThis.matchMedia?.(query).matches;

const PORTRAIT   = '(orientation: portrait)';
const SHORT_SIDE = 390;    // the touch layout needs at least this many units of height
const MAX_CANVAS = 1000;   // px of canvas height, however sharp the screen
const SETTLE_MS  = 350;    // phones report the new size a moment after turning

// A finger, not a mouse: the map gets its own camera, and everything else is laid out
// for fingers. Decided once, when the page loads.
export const TOUCH = matches('(pointer: coarse)');

if (TOUCH) await sideways();

// Everything but the map is laid out in these units. K is canvas px per unit.
// MAP_W is the width free for scrolls and messages, BAR the height of the top bar.
export const VIEW = TOUCH ? touchView() : {
  W: SCREEN.WIDTH + SCREEN.PANEL, H: SCREEN.HEIGHT, K: 1, MAP_W: SCREEN.WIDTH, BAR: 56,
};

function touchView() {
  const { innerWidth, innerHeight } = window;
  const H = Math.max(SHORT_SIDE, innerHeight);
  const W = Math.round(H * innerWidth / innerHeight);
  return { W, H, K: Math.min(2, window.devicePixelRatio || 1, MAX_CANVAS / H), MAP_W: W, BAR: 44 };
}

// Covers the page with a request to turn it, and waits until that is done
function sideways() {
  const note = document.createElement('div');
  note.textContent = 'Turn your phone sideways, my liege.';
  note.style.cssText = 'position:fixed;inset:0;z-index:9;align-items:center;justify-content:center;padding:32px;'
    + 'background:#f3eadb;color:#1d2a3f;font:26px "IM Fell English",serif;text-align:center;'
    + 'border:10px solid #a8452f;outline:2px dashed #f3eadb;outline-offset:-7px';
  document.body.appendChild(note);
  const show = () => { note.style.display = matches(PORTRAIT) ? 'flex' : 'none'; };
  show();
  matchMedia(PORTRAIT).addEventListener('change', show);
  if (!matches(PORTRAIT)) return null;
  return new Promise(resolve => {
    matchMedia(PORTRAIT).addEventListener('change', () => setTimeout(resolve, SETTLE_MS), { once: true });
  });
}

// Fit the layout to a screen that has changed size: full screen, or the browser's bars
// coming and going. `apply` is called only if it did change.
export function refitOnResize(apply) {
  if (!TOUCH) return;
  let timer;
  window.addEventListener('resize', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (matches(PORTRAIT)) return;
      const next = touchView();
      if (next.W === VIEW.W && next.H === VIEW.H) return;
      Object.assign(VIEW, next);
      apply();
    }, SETTLE_MS);
  });
}

// Nothing happens to the kingdom while the request to turn the phone hides it
export function pauseWhenUpright(game) {
  if (!TOUCH) return;
  matchMedia(PORTRAIT).addEventListener('change', e => (e.matches ? game.pause() : game.resume()));
}

// Text drawn at the canvas's real resolution, so a zoomed camera does not blur it
export function sharpenText(scene, resolution = VIEW.K) {
  if (!TOUCH) return;
  const make = scene.add.text.bind(scene.add);
  scene.add.text = (x, y, text, style) => make(x, y, text, { resolution, ...style });
}
