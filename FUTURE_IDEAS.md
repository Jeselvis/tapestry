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

**Why:** the king gives orders and buys buildings, but never touches the cloth itself. This would let the player meddle directly, in the heat of the moment.

**Open questions:** how fast ink refills, whether meddling has a price (blots, morale), whether creatures notice the hand, and whether the world pauses or slows while drawing.

## Dancing sickness

A madness that makes people dance and not stop, after the real dancing plagues of the Middle Ages.

Possible shape: it spreads by watching rather than touching, so a crowd is the danger. Dancers do no work, drop what they carry, and wear themselves out. The bard could make it worse, or be the only one who can lead them out of it.

## Viking attack

A raid by a band of Vikings: axemen who charge and archers who shoot from other rows.

Possible shape: they arrive together from one edge, with warning. Axemen go for the tower and the people, archers hang back on a far row. Engine support for archers exists already (projectiles, `rowSight`, aiming across rows), but nothing in the game uses it yet. They could carry off wheat, beer and gold rather than fight to the death.

## Battle of the bards

A wandering minstrel strolls in from off stage. The village bard is jealous at once, and they duel.

Possible shape: they face each other on one row and trade acts, singing, rocking out, knee slides, each trying to top the last. A crowd gathers and stops working. The winner lifts morale; the loser storms off, or smashes his lute over the other's head. If the minstrel wins, he might offer to stay. The bard's `acts` already cover the moves.

## Lepers

Like the pox, but slower, and their pieces fall off as they beg.

Possible shape: a leper wanders in from off stage with a bell and a bowl, and follows villagers about asking for food. Now and then a finger, an ear or an arm drops off mid-plea, and he carries on regardless. People shun him as they do the poxy. Feeding him costs food but lifts morale; driving him off is free and does the opposite. The pieces he leaves can be eaten, thrown, or pass the disease on. A villager who catches it loses pieces over days, working slower with each one.

## Priest and stocks

A priest who raises morale and hates the bard, and stocks to put people in.

Possible shape, the priest: a job for grown men, for life, working from a church. He preaches there, which lifts morale but stops work while people listen. He also buries the dead, so they neither rot nor rise. He cannot bear the bard: if they meet, he drops everything to denounce him, and the bard plays louder. His sermons cure groupies and drunkards. If it goes on too long he demands the king put the bard in the stocks.

Possible shape, the stocks: a cheap building. The king sends anyone there for half a day from their scroll. Passers-by stop to throw turnips, mugs and severed heads, which lifts morale. A drunkard comes out sober and a groupie comes out cured, but the prisoner does no work, and monsters can reach him. Locking up the bard delights the priest and breaks his groupies' hearts: they weep beside him, or try to let him out.

## Morale that matters

Morale barely does anything yet: it only decides whether two events can happen. High morale could speed up work and draw settlers. Low morale could mean slacking, then people leaving. At zero, a mob marches on the tower.

## Smaller things, not decided

- **Miller and baker:** wheat becomes flour, flour becomes bread, and only bread feeds people.
- **More beer trouble:** hangovers, punch-ups, and satyrs who come for the brewhouse.
- **An empty village:** everyone can die without the game ending, as long as the tower stands.
- **Seasons and taxes:** a winter to survive, and a reason to hoard.
- **Undead rising:** they appear on the spot instead of climbing out of the ground.
