import { SCREEN, LAYERS } from '../constants.js';
import { VIEW } from '../device.js';

const DRAG     = 9;      // units a finger moves before it is a drag, not a tap
const REACH    = 24;     // units around a finger in which a villager still counts as tapped
const ZOOM_MAX = 2.4;    // screen units per map px, closest in
const EDGE     = 60;     // units from the edge at which a dragged building moves the map
const INSET    = 8;      // map px a dragged building keeps from the edge of the screen
const EDGE_PAN = 0.35;   // units per ms

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

// Fingers on the map: drag to look around, pinch to zoom, tap to pick a villager.
// While a building is being placed, one finger drags it and two move the map.
export class TouchControls {
  constructor(scene, village) {
    this.scene   = scene;
    this.village = village;
    this.camera  = scene.cameras.main;
    this.fingers = new Map();   // pointer id -> { x, y }, where it was last seen
    this.moved   = false;       // this touch has become a drag or a pinch
    this.spot    = null;        // where the building being placed is, in map px

    this.layout();
    this.camera.setZoom(this.minZoom);
    this.lookAt(SCREEN.WIDTH / 2, 0);   // opens on the king and his sky

    scene.input.addPointer(1);
    scene.input.on('pointerdown', p => this._down(p));
    scene.input.on('pointermove', p => this._move(p));
    scene.input.on('pointerup',   p => this._up(p));
  }

  // Size the map to the screen, keeping what was in the middle there
  layout() {
    const { camera } = this;
    const at  = this.minZoom ? this._centre() : null;
    const top = VIEW.BAR * VIEW.K;
    camera.setViewport(0, top, VIEW.W * VIEW.K, VIEW.H * VIEW.K - top);
    // Never so far out that there is nothing to show at the edges
    this.minZoom = Math.max(camera.width / SCREEN.WIDTH, camera.height / (SCREEN.HEIGHT - LAYERS.HUD_OFFSET));
    camera.setZoom(Math.max(camera.zoom, this.minZoom));
    if (at) this.lookAt(at.x, at.y);
  }

  // Centre the map on a point, or as near as its edges allow
  lookAt(x, y) {
    const { camera } = this;
    const w = camera.width  / camera.zoom / 2;
    const h = camera.height / camera.zoom / 2;
    camera.setScroll(
      clamp(x, w, SCREEN.WIDTH - w) - camera.width / 2,
      clamp(y, LAYERS.HUD_OFFSET + h, SCREEN.HEIGHT - h) - camera.height / 2,
    );
  }

  update(delta) {
    // Fingers lifted while an event scroll had the game paused
    for (const id of this.fingers.keys()) {
      if (!this.scene.input.manager.pointers.some(p => p.id === id && p.isDown)) this.fingers.delete(id);
    }
    if (!this.village.placing) this.spot = null;
    else {
      this.spot ??= this._centre();
      if (this.fingers.size === 1) this._pushEdges(delta);
    }
  }

  // ------------------------------------------------------------------ private

  _centre() {
    const { scrollX, scrollY, width, height } = this.camera;
    return { x: scrollX + width / 2, y: scrollY + height / 2 };
  }

  _down(pointer) {
    this.moved = this.fingers.size > 0;
    this.fingers.set(pointer.id, { x: pointer.x, y: pointer.y, fromX: pointer.x, fromY: pointer.y });
  }

  _move(pointer) {
    const finger = this.fingers.get(pointer.id);
    if (!finger) return;
    if (!this.moved && Math.hypot(pointer.x - finger.fromX, pointer.y - finger.fromY) < DRAG * VIEW.K) return;
    this.moved = true;

    const before = this._grip();
    const dx = pointer.x - finger.x;
    const dy = pointer.y - finger.y;
    finger.x = pointer.x;
    finger.y = pointer.y;
    if (this.fingers.size > 1) this._pinch(before, this._grip());
    else if (this.spot) this._dragSpot(dx, dy);
    else this._pan(dx, dy);
  }

  _up(pointer) {
    if (!this.fingers.delete(pointer.id) || this.moved || this.fingers.size) return;
    const at = this.scene.toWorld(pointer);
    if (this.spot) {
      this.spot = at;
      return;
    }
    this.scene.pick(at, REACH * VIEW.K / this.camera.zoom);
  }

  // The middle of the fingers, and how far apart they are
  _grip() {
    const [a, b = a] = [...this.fingers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.hypot(a.x - b.x, a.y - b.y) };
  }

  _pan(dx, dy) {
    const { x, y } = this._centre();
    this.lookAt(x - dx / this.camera.zoom, y - dy / this.camera.zoom);
  }

  // Whatever was between the fingers stays between them
  _pinch(before, after) {
    const { camera, scene } = this;
    const held = scene.toWorld(before);
    if (before.spread > 0) {
      camera.setZoom(clamp(camera.zoom * after.spread / before.spread, this.minZoom, Math.max(this.minZoom, ZOOM_MAX * VIEW.K)));
    }
    const now = scene.toWorld(after);
    const { x, y } = this._centre();
    this.lookAt(x + held.x - now.x, y + held.y - now.y);
  }

  _dragSpot(dx, dy) {
    const { zoom } = this.camera;
    this._moveSpot(this.spot.x + dx / zoom, this.spot.y + dy / zoom);
  }

  // Always somewhere on screen
  _moveSpot(x, y) {
    const { width, height, zoom } = this.camera;
    const at = this._centre();
    const w  = width  / zoom / 2 - INSET;
    const h  = height / zoom / 2 - INSET;
    this.spot = { x: clamp(x, at.x - w, at.x + w), y: clamp(y, at.y - h, at.y + h) };
  }

  // Dragged to the edge of the screen, a building pushes the map along
  _pushEdges(delta) {
    const { camera } = this;
    const on   = this.scene.toScreen(this.spot);
    const edge = EDGE * VIEW.K;
    const push = (v, from, size) => (v < from + edge ? 1 : v > from + size - edge ? -1 : 0);
    const step = EDGE_PAN * VIEW.K * delta;
    const dx   = push(on.x, camera.x, camera.width)  * step;
    const dy   = push(on.y, camera.y, camera.height) * step;
    if (!this.moved || (!dx && !dy)) return;
    const was = this._centre();
    this._pan(dx, dy);
    const now = this._centre();
    this._moveSpot(this.spot.x + now.x - was.x, this.spot.y + now.y - was.y);
  }
}
