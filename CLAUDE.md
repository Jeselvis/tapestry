# Tapestry

A Phaser 3.60 game drawn like the Bayeux Tapestry. The player is a tyrant king who gives peasants jobs, buys buildings and survives monsters. The code is split into a reusable engine and one game, *Peasant*.

- [README.md](README.md): what the game is and how to run it
- [MAKING_A_GAME.md](MAKING_A_GAME.md): every config option, and how to add creatures, art, events and behaviors
- [FUTURE_IDEAS.md](FUTURE_IDEAS.md): ideas not being built yet

Update these in the same change whenever you add or alter an option, row, resource or system.

## Running

```bash
npm install          # only needed for the sprite packer
npm start            # http://localhost:3001
```

The public copy is at https://jeselvis.github.io/tapestry/, served by GitHub Pages from `main`, so every push to `main` updates it.

There is no build step: the browser loads ES modules directly, and Phaser and the fonts come from CDNs. After a change, hard-refresh (Cmd+Shift+R). Check syntax with `node --check <file>`. The repo has no automated tests or linter, so check changes in a real browser.

## Where things go

- `js/game/config.js`: all content and balance. Try here first.
- `js/engine/`: rules and drawing. Must not name a specific creature, building or resource if a config option can say it instead.
- `js/engine/constants.js`: screen, rows, timing and other shared numbers.

| File | Owns |
|---|---|
| `scenes/LayerScene.js` | world, main loop, spawning, wanderers, drawing |
| `AISystem.js` | what each creature sees and which priority it acts on |
| `Entity.js` | creatures and objects: moving, striking, eating, carrying, moods |
| `VillageSystem.js` | villagers, jobs, buildings, crops, families, king's tower |
| `AleSystem.js`, `PoxSystem.js`, `FanSystem.js` | beer and drunkards; disease; the bard's admirers |
| `StocksSystem.js`, `SpiritSystem.js` | prisoners and turnips; what morale does |
| `SolitudeSystem.js` | the king with no subjects left: being alone, the family's terms, and the end |
| `FireSystem.js`, `FireFigure.js` | night, torches, fire, mending, curfew; drawing them |
| `ClergySystem.js` | the priest: sermons, burials, arrests, his feud with the bard |
| `PenSystem.js` | the corral: catching, leading and keeping animals, and breakouts |
| `GibSystem.js`, `GoreSystem.js` | loose body parts; blood |
| `WindSystem.js`, `RainSystem.js` | weather; `WindFigure.js` and `RainFigure.js` draw it |
| `ConscienceSystem.js` | accidents between villagers: guilt, witnesses, blackmail, and the few who feel nothing |
| `GossipSystem.js`, `JusticeSystem.js` | rumours and who gets blamed; the king's rulings, trust in him, and grudges |
| `TradeSystem.js` | craftsmen: working on deliveries, and cheating |
| `Vault.js` | the long-weapon pole vault |
| `Plunder.js` | raiders looting stores and getting away |
| `SacredSystem.js` | the white stag: visits, the king's order, hunts and escapes, bad luck after killing him |
| `CultSystem.js` | the prophet: visits, sermons, converts, and holding on to them |
| `WindSystem.js`, `WindFigure.js` | wind: gusts, flying objects, hats; the face in the sky |
| `ProjectileSystem.js` | arrows and thrown things |
| `KingFigure.js`, `SkyFigure.js` | the king's poses; sun, moon, hills, comet |
| `Kingdom.js`, `EventSystem.js` | resources and days; random events |
| `ArtLoader.js` | creature art: what loads before the start, what loads during play, and animations |
| `scenes/BootScene.js` | the loading screen, and loading what the start needs |
| `scenes/HUDScene.js` | top bar, event scroll, defeat |
| `scenes/VillagePanel.js` | villager list and Build button, right of the map |
| `device.js` | whether this is a touch screen, and the `VIEW` units everything but the map is laid out in |
| `scenes/TouchControls.js`, `scenes/TouchPanel.js` | drag, pinch and tap on the map; the phone's name list and buttons |
| `scenes/TouchSheet.js` | the phone's full-screen job and building pickers |
| `scenes/SpeechRibbon.js` | the king's words, on a ribbon from his mouth |
| `scenes/DoorRibbon.js` | ribbons of words on the map: shouted from a building, or said by a villager |
| `scenes/StitchedScroll.js` | base of `OrderScroll` (jobs) and `BuildScroll` (buildings) |

## Rules the code relies on

- **Fixed ticks.** Game rules run in `_tick`, 60 per second at any frame rate. Drawing runs in `_render(delta)`. Never put rules in `_render`, or drawing in `_tick`. A day is 5400 ticks.
- **Rows.** There are 8. Rows 0 and 1 are sky, 2 to 7 are playable, and 7 walks on the border in front of the picture. `rowScale(row)` is `0.4 + 0.1 × row`; row 6 is life size.
- **Perspective applies to everything.** Walking, sight, projectiles and panic distances all shrink with `rowScale`. Scale any new distance or speed too.
- **Draw order.** Use `rowDepth(row)`, so lower rows cover higher ones. It accepts fractions for things between rows.
- **Only projectiles cross rows.** Hitting, eating and picking up need the same row, both parties settled on it, and overlap.
- **Priorities fall through.** Highest score first; a handler returns `false` to pass. Creatures pick targets every `THINK_EVERY` ticks but act every tick.
- **Running is asked for every tick.** Set `ent.hurry = true` in a handler; `Entity._tickGait` decides whether there is breath for it. Never change `speed` to make something run.
- **Group news that comes in a rush** with `village.tally` instead of calling `village.notify` each time.
- **Some jobs change the body.** `becomes` on a job calls `Entity.become`, which swaps the sheet, stats and priorities but keeps the same villager, with the new type in `ent.calling`. Check `ent.calling` or `ent.job` to tell a soldier from a farmer.
- **The map is `SCREEN.WIDTH` wide.** The panel is added to the right of it (`SCREEN.PANEL`), so ignore world clicks where `pointer.x >= SCREEN.WIDTH`.
- **Touch screens have a moving camera.** Turn pointer positions into map positions with `LayerScene.toWorld`, and never compare raw `pointer.x` with an entity's `x`. Lay out anything in `HUDScene` with `VIEW`, not `SCREEN`, and check it at 844×390 as well as on a desktop.
- **`DIRECTIONS.WEST` moves right** (+x). The names are backwards; the code is consistent about it.
- **A building must be sound to be used.** Check `building.isSound` before letting anyone work, store, shelter or pray there; burnt ones stay in `village.buildings`.
- **Art may not have arrived yet.** Only `loadFirst` sheets are there at the start; the rest load during play so the game starts quickly on phones. Draw with `ent.shownArt`, not `ent.art`, ask `art.ready(name)` before using a sheet, and skip creatures that are `unseen`.
- **Asset paths are relative** (`public/res/...`, no leading slash), because GitHub Pages serves the game from `/tapestry/`.
- **Missing art must not crash.** Anything without an image falls back to a colored rectangle or is skipped.

## Art

Originals go in `art/<NAME>/`, cut frames in `staging/<NAME>/<STATE>/`, and packed sheets in `public/res/`. Pack with `node scripts/pack-entity.js <NAME>`. The game loads `.webp` copies to stay quick on phones: packing makes them, and after adding or changing any other image in `public/` run `npm run webp`.

- Bayeux style: flat wool colors, navy stitched outlines, visible thread, plain profile faces.
- Creatures face right, with every frame the same size, the body centered and feet on the bottom edge.
- Draw at about 2× and set `spriteScale`. Villagers stand about 62 px tall on row 6; size others against that.
- Generated images cost money. Ask before generating any, and show a proof of important pieces.

## Decisions to keep

- Children who are killed simply disappear: no blood, no body, no undead. The village's own throws and arrows nearly always miss them (`CHILD_RISK`): such accidents are possible, but rare.
- Vikings fight at range with thrown axes. The archer is the village's own.
- Soldiers, pikemen and archers are villagers who took the job: men only, for life, and they still eat. Two of the first villagers start as soldiers; no other fighters come free. The bard is a job on the same terms, and none exists until the king appoints one.
- Undead burst into pieces when killed. Only dead villagers rise, and all share one look.
- Monsters are mostly small, wander in from off screen, and are never placed at the start.
- Wheat counts for nothing until it is delivered. Its carrier chooses mill or brewhouse, and can throw but not strike.
- Drunkards are not labeled until the king works out who they are.
- Skill belongs to the job, not the person: changing jobs starts it over. Children never go in the stocks, and pelting does no harm. Stocks are free: there is always somewhere to send an offender, and only one stays standing once the extras are empty.
- Fire put out in time leaves a building useless until mended with resources; too late and it is gone, and its ground is free. Children never catch fire.
- Miller, baker and alewife are optional: without them the mill and brewhouse count wheat at once. Bread is never the only food.
- Harvested wheat waits for a mill or brewhouse. It never counts at the storehouse.
- The priest arrests only when the stocks are empty, about once a day, and leaves soldiers alone while a monster is about. The king can always pardon.
- There is one dog at a time, and he stays. Fetching limbs outranks everything, even his own safety. He carries the pox but never catches it, and never rises as undead.
- Nobody runs forever: a run is short, then they must walk until they get their breath back. Undead and the snail never run.
- Animals wander in by themselves now and then, and a new corral also draws some.
- Hunting the stag is about a coin flip with two soldiers. He escapes at the edge of the map once he has been chased for a while.
- The prophet wins over grown women only. Converts who follow him off the map are gone for good; anyone held until he is out of sight comes round. He is never named after, or said to be, a real person.
- Wind shifts loose things, never people, and what it blows off the map is gone for good. It never hurts children.
- The king is never told who killed a villager, or who has no conscience, until someone confesses or reports it. Judgment scrolls give the accuser's version, which may be wrong, and the game never says so outright. Witnesses weigh the circumstances; they do not follow a rule. Those without a conscience never target children or keep anything of theirs.
- Losing every villager is not the end at once: the king is alone for two days, then can win a new family over with promises (once only) or gold (the price doubles each time). Refusing or being unable to pay ends the game.
- Nothing in the game says that killing the white stag causes the bad luck. Only the village's killings count, and each makes it worse.

## Git

The GitHub repo is public. Commit and push only when asked, and check for keys and `.env` files first. The art makes big pushes fail with git's default buffer; use `git -c http.postBuffer=157286400 push`.
