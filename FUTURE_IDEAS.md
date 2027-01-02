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

Both raiders (axeman and berserker) have their own sheets. Arrows and throwing axes in flight still need art.

## Battle of the bards

A wandering minstrel strolls in from off stage. The village bard is jealous at once, and they duel.

Possible shape: they face each other on one row and trade acts, singing, rocking out, knee slides, each trying to top the last. A crowd gathers and stops working. The winner lifts morale; the loser storms off, or smashes his lute over the other's head. If the minstrel wins, he might offer to stay. The bard's `acts` already cover the moves.

## Lepers

Like the pox, but slower, and their pieces fall off as they beg.

Possible shape: a leper wanders in from off stage with a bell and a bowl, and follows villagers about asking for food. Now and then a finger, an ear or an arm drops off mid-plea, and he carries on regardless. People shun him as they do the poxy. Feeding him costs food but lifts morale; driving him off is free and does the opposite. The pieces he leaves can be eaten, thrown, or pass the disease on. A villager who catches it loses pieces over days, working slower with each one.

## Dragon

A big, rare fire-breather: the worst night the village can have.

Possible shape: it flies in from off stage, on a later day than the griffin, and breathes fire along a row, setting light to buildings, wheat and people (`FireSystem.ignite` and `kindle` do the rest). Soldiers can fight it only when it lands. The comet might announce it. It needs its own flying, breathing, landing and dying sheets.

## Weather

Stitched weather that blows across the cloth and changes what the village can do. The sun and moon already have opinions; this gives them something to do about it.

- [x] **Rain:** in: slanting blue threads, faster wheat, and fires and torches go out. Still to do: puddles, and people running for cover.
- [ ] **Storm:** lightning can set a building alight, and frightens animals out of the corral.
- [x] **Wind:** in, from a breeze to a gale, with a face in the sky. Still to do: cloth, flags and smoke that blow about, and a hat chase.
- [ ] **Fog:** everyone sees less, so monsters and sails are close before anyone notices.
- [ ] **Snow:** people walk slower and crops stop growing. Goes with the seasons idea below.
- [ ] **Drought:** wheat withers and everything burns more easily.
- [ ] The priest takes credit for good weather and blames the bard for bad.

**Open questions:** how often it changes, whether the sky gives a warning, and whether the white stag's bad luck should bring storms.

## Unloading art

Creature art now loads during play, which makes the start quicker but saves no memory once it has all arrived. If phones struggle, drop sheets nobody on the map is using, such as the prophet's between visits, and fetch them again before they are needed.

## Smaller things, not decided

- **Trades follow-ups:** sails flung off in a gale, pelting the baker with short loaves, the goose stealing bread.
- **More beer trouble:** hangovers, punch-ups, and satyrs who come for the brewhouse.
- **An empty village:** everyone can die without the game ending, as long as the tower stands.
- **Seasons and taxes:** a winter to survive, and a reason to hoard.
- **A mob:** at zero morale, the people march on the tower with pitchforks.
- **Undead rising:** they appear on the spot instead of climbing out of the ground.

## Animals

Each has one bad habit that runs into something already in the game. Ticked ones are in; the rest are to do, using placeholders until there is art.

- [x] **Goose:** Le Petit Empereur is in: steals hats, fears nothing, and everyone runs from him.
- [x] **Pig:** gets into the beer, becomes a drunkard and sleeps it off in the church.
- [x] **Corral:** in, with the herder job. Still to do: a proper open-gate drawing, more payoffs (a feast), the comet as its own trigger, and letting the goose stroll in and out as he likes.
- [x] **Dog:** in: fetches loose limbs to the king's tower, pox and all, and adopts a villager. Still to do: barking at raiders, chasing the goat, herding with the herder, and waiting where his person fell.
- [x] **Goat:** in: eats clothes (fig leaves ensue) and wheat. Still to do: torches, and the tapestry's own border.
- [ ] **Cat:** sits on whoever is selected, then walks off when needed.
- [ ] **Rooster:** crows in the middle of the night, so everyone wakes and lights torches.
- [ ] **Sheep:** follows the bard as a devoted fan, to the other admirers' fury.
- [ ] **Cow:** stands in the doorway of the mill and won't move.
- [ ] **Bees:** live by the woodlot until annoyed, then chase the culprit across the rows.
- [ ] **Hare:** looks harmless, boxes the priest. (The club-wielding killer rabbit is already in; this is his cousin.)
- [ ] **Snail knights:** tiny knights ride snails along the border and joust. Purely for show.

## The saga of your reign

- [ ] **Chronicle:** the game keeps a log of what happens (arrivals, deaths, raids, the goat's crimes, who went in the stocks, how it all ended), with names and day numbers.
- [ ] **Saga on defeat:** when the realm falls, the log goes to an LLM, which turns it into a short saga shown on the defeat screen, in the voice of an old chronicler.
- Needs a small server function to hold the API key: the repo and the site are public, so the key cannot live in the game. Each saga costs a little, so cap the log length and how often it can be asked for. If the call fails, show the plain log.

## Turnip of destiny

- [ ] One absurdly large turnip appears. People stop work to worship it, until a satyr eats it.
- [ ] The priest has views. He denounces it as a false idol and arrests the worshippers ("It is a VEGETABLE."). If enough people gather, he changes his mind, declares it holy and claims he saw it first. When the satyr eats it, he preaches its funeral.

## When everyone is dead

The king is already left alone for two days, and then a family offers terms or takes money. Other things that could happen instead, or as well:

- [ ] **The king comes down:** he has to farm his own turnips, badly and in full regalia, until somebody pities him. Needs new art of the king on foot.
- [ ] **They come back:** the dead return as subjects. They work slowly, never eat and never complain, but bits fall off them. Undead are enemies now, so these would have to be told apart.
- [ ] **The heir:** years pass under a dark sky. A new king takes the same tower, with the graves and ruins where the last one left them. Goes well with the saga.

## Miracles

One of the happenings that come along during ordinary play, like the weather, the Lizard Prophet and the white stag. Now and then something holy happens, or something the priest says is holy. It draws a crowd and stops work, runs its course in a few days, and the village goes back to normal.

Possible shape: one kind of happening with several versions, picked at random each time, so the player knows a miracle is coming but not which. It plays out on the map, with a scroll only where the king has a choice to make, such as the monks' fee.

- [ ] **Surprise spring:** water bursts out of the ground, sometimes under a building or a sleeping drunkard. Drinking or bathing heals wounds and cures the pox. It dries up after a few days, sooner if the pig gets in.
- [ ] **Blessed objects:** an ordinary thing starts to glow and does one small, real, silly miracle. A bucket that is never empty, but only of turnip soup. A hat that always blows back to its owner. A loaf nobody can finish. A holy chamber pot that puts out fires. The goat can eat any of them, and is then blessed himself.
- [ ] **The saint's bone:** monks pass through with the "penis bone" of a saint on a velvet cushion, and people queue to kiss it. It lifts morale and may heal, for a fee. Men have no such bone, and it is plainly a walrus's. Nobody mentions this except the bard.
    - The dog wants it more than he has ever wanted anything, and takes it to the king's tower with the other limbs.
    - The king can pay the fee, drive the monks off, or steal it and draw pilgrims of his own.
    - A second party of monks arrives with the same saint's other one.
- [ ] **The priest:** he claims every miracle as his own work, charges for the spring, and arrests anyone who was healed without permission.

**Open questions:** how often they come, whether one can overlap with another happening (a spring during a drought, monks arriving mid-sermon), whether they are pure chance or answer something (high morale, a good sermon, a desperate village), whether fakes do anything if people believe in them, and how healing works for people who are wounded but not sick.

## More conscience

Guilt, witnesses, gossip, judgment, blackmail, grudges and blaming the goose are in. Not built:

- [ ] **Atonement:** the guilty step in front of something meant for someone else.
- [ ] **Telling the priest:** he takes confession, and is not good at keeping it to himself.
- [ ] The dog digs up the keepsakes and brings them to the king.
- [ ] The goose hears what is being said about him.
- [ ] Someone called a witch too often takes it up professionally.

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

## More for the Lizard Prophet

He is in. Not built:

- [ ] The goose annexes a flower crown, and he declares her the new prophet
- [ ] The dog brings him a leg in the middle of a sermon, and he takes it as a sign
- [ ] If the white stag visits too, he walks up and listens
- [ ] Holding on to people elsewhere: soldiers dragging drunkards to the stocks, guards stopping looters
- [ ] Someone who was lost comes back, years older, with stories

## More for the white stag

He is in. Not built:

- [ ] His killer grows antlers, and the other soldiers start hunting him
- [ ] The priest calls him a demon, or claims him as a saint when the wheat does well
- [ ] He stops to listen to the bard, which holds the hunters off
- [ ] A shrine that ends the bad luck, to the priest's disgust
- [ ] He comes back undead, and not to graze
