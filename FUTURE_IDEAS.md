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

## Viking art

The axe thrower, berserker and archer have their own sheets. The axeman still borrows the soldier's, tinted; he needs walking, attacking and dying sheets. Arrows and throwing axes need art too.

## Battle of the bards

A wandering minstrel strolls in from off stage. The village bard is jealous at once, and they duel.

Possible shape: they face each other on one row and trade acts, singing, rocking out, knee slides, each trying to top the last. A crowd gathers and stops working. The winner lifts morale; the loser storms off, or smashes his lute over the other's head. If the minstrel wins, he might offer to stay. The bard's `acts` already cover the moves.

## Lepers

Like the pox, but slower, and their pieces fall off as they beg.

Possible shape: a leper wanders in from off stage with a bell and a bowl, and follows villagers about asking for food. Now and then a finger, an ear or an arm drops off mid-plea, and he carries on regardless. People shun him as they do the poxy. Feeding him costs food but lifts morale; driving him off is free and does the opposite. The pieces he leaves can be eaten, thrown, or pass the disease on. A villager who catches it loses pieces over days, working slower with each one.

## Dragon

A big, rare fire-breather: the worst night the village can have.

Possible shape: it flies in from off stage, on a later day than the griffin, and breathes fire along a row, setting light to buildings, wheat and people (`FireSystem.ignite` and `kindle` do the rest). Soldiers can fight it only when it lands. The comet might announce it. It needs its own flying, breathing, landing and dying sheets.

## Smaller things, not decided

- **Miller and baker:** wheat becomes flour, flour becomes bread, and only bread feeds people.
- **More beer trouble:** hangovers, punch-ups, and satyrs who come for the brewhouse.
- **An empty village:** everyone can die without the game ending, as long as the tower stands.
- **Seasons and taxes:** a winter to survive, and a reason to hoard.
- **A mob:** at zero morale, the people march on the tower with pitchforks.
- **Undead rising:** they appear on the spot instead of climbing out of the ground.

## Animals

To do. Each has one bad habit that runs into something already in the game. Start with the goose, pig and dog, using placeholders until there is art.

- [x] **Goose:** Le Petit Empereur is in: steals hats, fears nothing, and soldiers run from him.
- [ ] **Pig:** gets into the beer, becomes a drunkard and sleeps it off in the church.
- [ ] **Dog:** fetches loose limbs and proudly drops them at the king's tower, pox and all.
- [ ] **Goat:** eats anything, including wheat, torches and the tapestry's own border.
- [ ] **Cat:** sits on whoever is selected, then walks off when needed.
- [ ] **Rooster:** crows in the middle of the night, so everyone wakes and lights torches.
- [ ] **Sheep:** follows the bard as a devoted fan, to the other admirers' fury.
- [ ] **Cow:** stands in the doorway of the mill and won't move.
- [ ] **Bees:** live by the woodlot until annoyed, then chase the culprit across the rows.
- [ ] **Hare:** looks harmless, boxes the priest. (The club-wielding killer rabbit is already in; this is his cousin.)
- [ ] **Snail knights:** tiny knights ride snails along the border and joust. Purely for show.

## Turnip of destiny

- [ ] One absurdly large turnip appears. People stop work to worship it, until a satyr eats it.
- [ ] The priest has views. He denounces it as a false idol and arrests the worshippers ("It is a VEGETABLE."). If enough people gather, he changes his mind, declares it holy and claims he saw it first. When the satyr eats it, he preaches its funeral.

## Shields anyone can pick up

A shield is an object that drops when its owner dies, and anyone with a free hand can take it.

- [ ] Blocks hits from the front only
- [ ] Takes a few hits, then splits; thrown axes stick in it and wear it out faster
- [ ] Slows the carrier a little; dropped to carry wheat or when panicking
- [ ] Soldiers use it well, peasants only block now and then

Funny bits:

- [ ] A peasant holds it the wrong way round
- [ ] The priest uses it as a collection plate
- [ ] A drunkard wears it as a hat and blocks only things from above
- [ ] The goose sits in it and it is hers now
- [ ] The berserker bites any shield he picks up, including yours
- [ ] A prisoner's friend holds one up against the turnips
- [ ] A legendary shield with the king's face: raiders laugh and lose a turn

Art: soldiers and raiders have shields drawn into their bodies. A first version could let only peasants carry a dropped shield, drawn as its own piece on top of them. Soldiers losing theirs means redrawing them without one.
