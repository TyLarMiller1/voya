# Horror direction (Phase 8, owner's playtest 3)

The owner after playing the live demo: "The intro should be scary and intense. The chase is pretty lame, mostly because the eater is lame. The streets are all the same and the same businesses are repeated. Learn what makes horror games great and rebuild these scenes. It must be great."

This page sets out the principles every rebuild is judged against. Each principle comes from the games that do it best. The scene specs follow it.

## What makes horror work (and what we were missing)

1. **The threat must come for the player, not just happen in front of them.** RE7's opening, Outlast's lockers and Alien: Isolation's vents all frighten because *you* are the one hunted, in a space you cannot leave. Our P.1 made the child a spectator at a crack in the door. Watching someone else get taken is sad. Being next is terrifying.
2. **Vulnerability with one rule you can hold on to.** P.T. and RE7 take away fighting back and leave you a single fragile tool. In P.1 that tool is the TV: "Loud means safe." The scene has to make the player *rely* on it, in a moment where it is failing.
3. **Withhold, then confirm.** Glimpses, silhouettes and sound first ("information is not your friend with horror", Mason Smith, FAITH). Then, once, a clear look at something *close*: a hand, a face at the gap. Less is more, but zero is nothing.
4. **Silence before the hit, escalation in steps.** Scares land when tension peaks after quiet (P.T.). Build in clear steps, each worse than the last: sound far off, sound near, contact.
5. **A pursuer must be a body with intent.** The best chasers (Outlast's Chris Walker and Marta, Alien: Isolation's xenomorph, RE7's Jack) read through *how they move*. Fast and wrong. Weight in every footfall. Heads locked on you while the body thrashes. Sounds you can track. Moments where they nearly have you. A figure that glides while playing an idle pose is not a pursuer.
6. **A chase is a set piece of near misses on a readable route.** Outlast 2's chase levels are lit and dressed so the way out reads at a glance (light, open gaps, contrast), and the pursuer earns its keep through near misses. That means grabs that fall short, obstacles it smashes through instead of going around, lights dying in its wake, and a look back that shows it gaining. The player should come out feeling they barely made it, not that a timer ran down.
7. **Sound carries the threat.** The creature's footfalls, breath and static, heard before it is seen and readable for distance and side. Your own heartbeat and breath under it.
8. **Places are characters.** Dishonored's Karnaca and Dying Light 2's city feel real because every street has its own identity: what is sold there, who lived there, what happened. A modular kit can repeat walls, but a business on a street must never repeat, and each street needs a landmark you remember.

## P.1: the intro (rebuild)

The script stays word for word. What follows is staging only, within its directions: "a sound on the stairwell, slow and wet. Every TV in the apartment flickers at once"; "Hold still"; "The father's static stops. Silence. The mother screams Leah's name once. Then nothing."; "Young Leah's TV is the only sound left. It keeps hissing in her arms."

1. **The siege, not a sound.** The stairwell sound climbs: wet, heavy, step by step, stopping on their landing. Then the front door is *tried*. The handle turns, the chain bites, and the barricade jolts an inch and scrapes. Every TV flickers at once, and for a beat the room goes almost black. Then "Closet. Now."
2. **The run.** The front door takes blows behind her, the furniture shifts, and candles gutter out down the hall as she passes, so the dark follows her. She has the held TV and its battery and nothing else.
3. **Through the crack** (kept and tightened). The father's screen warps, and something tall moves behind him; the flare gives one clear look at its height and arms. His static stops. Silence. The mother screams Leah's name once. Then nothing.
4. **It comes to the closet (new climax).** In the silence: slow, wet steps toward the bedroom. The crack of light darkens as something stands outside. Long fingers curl round the edge of the door, and the door eases open an inch. Its blank head lowers to the gap, close enough to see the seam. Her TV flickers and its picture rolls. The rule is HOLD STILL: if she moves, the battery dies, the static goes, the door opens and the night restarts at the closet. If she stays still the TV comes back hissing loud, and the thing holds, tilts its head, and withdraws. Footsteps go away; the front door scrapes. Then nothing, and her TV still hissing. Cut to black. This beat is dread, not a jump scare: it is not one of the four.

## 2.7: the chase and the eater (rebuild)

1. **Locomotion with intent.** New takes: a run (`A_SoulEater_Run`: long loping strides, torso pitched forward, arms trailing and swinging wide, the head held level and locked on her while the body jerks under it) and a gallop on all fours for straightaways (`A_SoulEater_Gallop`). There is a missed swipe for close range (`A_SoulEater_Swipe`) and a shriek on sighting her (`A_SoulEater_Shriek`: the seam splits open mid-stride and closes). Take rate follows its ground speed so the feet never skate.
2. **The reveal.** It does not just walk out of the dark. It stands under the lamp at her street's mouth. The lamp blows, and in the next lamp's light it is already coming, on all fours.
3. **Near misses.** Inside lunge range it leaps at her back, and every miss has a cause she can see (the owner, Phase 8: "when the eater jumps at you your escape isn't obvious. Kinda seems like hes got you and all of a sudden your free"). It is a body with momentum (src/chase/lungeLogic.ts): it overshoots past her shoulder and crashes into a car, post, fence or wall ahead of her, near the middle of her view (2-4 m ahead, within ~30° of her line: never beside her, out of sight), or its feet go out from under it on the wet road and it skids broadside, or its claws snag her coat and tear it as she pulls free. It lies scrabbling, lit by the pale blue of its own seam (it wears no suit: the owner, "the eaters don't have the TVs on them"; a flare on the hit, then a low glow on it and what it hit: never a black shape in the dark), gets up and comes on from where it fell; the time that costs it is her gap. Her side: her look thrown toward where it strikes, a static flash, a shot of adrenaline. Every chase should have two or three "it nearly had me" moments before the scripted catch.
4. **It breaks things.** It goes through the cordon tape and knocks the barrier over, and smashes through the hoarding instead of going around (dynamic props on its path). Streetlights flicker and die as it passes, so a look back shows a wave of dark coming.
5. **Sound.** Heavy wet footfalls on its own gait (not Leah's), breath, a static roar that rises with closeness, the shriek, and her heartbeat and ragged breath under it.
6. **Readable route.** The light leads the way: the gap lamp, the floods. Keep it.

## The streets (rebuild)

1. **No business twice** in a set. The city kit gains distinct storefronts, each with its own fascia, window dressing and sign furniture: for example a noodle bar, barber, pharmacy, liquor store, check cashing, Halcyon suit fitting centre, video rental (closing down), phone repair, bakery, dry cleaner, storefront church, boarded bar and hardware store, plus the existing laundry and pawn. Tenements gain variety too: painted brick, stucco, bay windows, fire escapes and different heights.
2. **Every street has an identity and a landmark.**
   - Main Street: the commercial street.
   - Harlow: the scaffolding and the market side.
   - Cutler: the burned bus and the dead shops.
   - Her street: residential.
   2.2's daytime route and 1.1b's walk read the same rows, so the variety shows up everywhere.
3. Budgets stay: under 50k triangles drawn, under 100k in the graph.

## Made to be played on stream (owner, Phase 8)

The owner: "Horror games are made to be streamed these days so it needs to be fun and have scary moments that make great content for streamers ... leave the player scared with a great time had and a great story told. We have a great story. We just need to execute a great time had while playing as well." Named: SHE WAS 98, Skull Hotel, The Mortuary Assistant.

What those games share, and what the demo lacked:

1. **A job, and a place that will not behave while you do it.** The Mortuary Assistant's hauntings land because your hands are full. Give Leah a small task she wants to finish, then make the room wrong around it.
2. **It is not the same twice.** The Mortuary Assistant remembers what you have seen and shows you the rest. SHE WAS 98's players ask for exactly that. Haunts are drawn per playthrough (`ctx.haunts`, src/data/haunts.json).
3. **Chat sees it first.** Wrong things at the edge of the picture, never announced: no caption, no camera pull, no sting. The viewer shouts, the player turns, it has moved. The end card counts what was noticed.
4. **Rules the player can say out loud.** "It only moves when you don't look." One sentence, learned by being scared, then used against them.
5. **It answers the player.** Knock and something knocks back. What the player pokes at pokes back; doing something silly is rewarded.
6. **Tension, release, tension.** A joke, a warm room or a safe door between scares makes the next one land. Peter is the release.
7. **Fail fast, laugh, go again.** Being caught is quick, looks great and restarts close by.

Limits: the four jump scares stay four (haunts have no sting); not one new spoken line; what is wrong must be readable at stream quality (a shape, a silhouette, a light), and fair on a second look.

Sources: [Game Developer: chase level design in Outlast 2](https://gamedeveloper.com/audio/the-art-of-the-chase-level-design-and-player-orientation-in-i-outlast-2-i-), [Fear in unpredictability: Alien: Isolation](https://www.gamedeveloper.com/design/fear-in-unpredictability-i-alien-isolation-i-s-brand-of-survival-horror), [Creating horror through level design](https://gamedeveloper.com/design/creating-horror-through-level-design-tension-jump-scares-and-chase-sequences), [Eight tools for chilling horror (FAITH)](https://gamasutra.com/design/eight-tools-for-creating-chilling-horror-from-the-maker-of-i-faith-i-), [Kotaku: why the RE7 demo is so scary](https://kotaku.com/why-the-resident-evil-7-demo-is-so-scary-1782754319), [CGM: P.T. and short horror](https://www.cgmagonline.com/2021/07/13/p-t-brings-value-to-short-horror/), [80.lv: Dying Light 2's environments](https://80.lv/articles/the-development-process-behind-dying-light-2-s-environments/?amp=1), [Game Developer: space, place and deep levels](https://www.gamedeveloper.com/design/space-place-and-the-art-of-designing-deep-levels)., [The Mortuary Assistant's replayability](https://gametyrant.com/news/horror-game-the-mortuary-assistant-shows-how-to-add-replayability-properly), [its hauntings and routine tasks](https://bloody-disgusting.com/editorials/3935719/the-mortuary-assistant-scares-ahead-of-the-movie/), [SHE WAS 98 on Steam](https://store.steampowered.com/app/3916300), [Skull Hotel on Steam](https://store.steampowered.com/app/3739730/Skull_Hotel).
