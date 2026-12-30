# Future ideas

Ideas we like but are not building yet.

## The marginal hand

The player is the scribe whose hand draws the tapestry. Ink is a slowly refilling resource, spent to meddle directly with the rows:

- draw a plant to feed or bait a creature
- smudge out an arrow in flight
- drop a rock on a row

### Draw it, and it bloops

The player does not pick a rock from a menu. They draw a rock shape on the row, and the ink "bloops" into a real rock.

- **Recognition:** match the stroke against a few templates (a $1-style gesture recognizer is small and needs no AI). Start with three very different shapes: closed lump = rock, vertical squiggle = plant, straight slash = arrow.
- **Size matters:** a bigger drawing makes a bigger object and costs more ink.
- **Bloop:** the stroke wobbles, squashes, then pops into the object with an ink splat.
- **Bad drawings:** an unrecognized scrawl still comes alive, as a useless or troublesome ink blot. Failure should be funny, not a refusal.
- **Keep the player's line:** the object could wear the actual drawn outline, filled in, instead of stock art.

**Why:** the player currently acts only by answering event scrolls. This gives them something to do between events.

**Open questions:** how fast ink refills, whether meddling has a price (blots, morale), whether creatures notice the hand, and whether the world pauses or slows while drawing.
