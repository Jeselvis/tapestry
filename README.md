# Tapestry

A game engine for making games that look like illuminated manuscripts and medieval tapestries — woodcut figures, parchment skies, ink-line aesthetics.

Inspired by the Bayeux Tapestry and the opening animation of *Upstart Crow*.

---

## The core idea

Seven horizontal rows render a pseudo-3D scene. Lower rows are closer and bigger; upper rows are distant and smaller. Figures walk, fight, eat, and die across the rows. You write content. The engine renders the stage.

```
row 0 ─── sky / far horizon (background only)
row 1 ─── distant hills
row 2 ─── far field          ← first gameplay row
row 3 ─── mid field
row 4 ─── mid ground
row 5 ─── near ground
row 6 ─── foreground         ← largest, closest
```

Layer scale formula: `scale = 0.4 + (distance × 0.1)`

---

## Quick start

```bash
npm install
npm start        # → http://localhost:3001
```

Drop your sprite frames into `staging/MYENTITY/IDLE/` etc., then:

```bash
node scripts/pack-entity.js MYENTITY --preview
```

See **MAKING_A_GAME.md** for the full workflow.

---

## Project layout

```
js/
  engine/          reusable engine — do not edit
  game/            your game content — edit everything here
scripts/
  pack-entity.js   sprite atlas packer
staging/           drop raw frames here before packing
public/
  res/             packed atlases and assets go here
MAKING_A_GAME.md   full authoring guide
```

---

## Example game

**Peasant** — a medieval kingdom management game built on this engine.  
Source: `/Volumes/Crucial X8/code projects/ooop game/peasant/`
