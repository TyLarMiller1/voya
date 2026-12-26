# Soaker Derby

The carnival water-gun race, in 3D, in the browser. Hold your stream on the bullseye and your horse runs. Five lanes, always full: friends take seats and bots fill the rest. Works on phones and computers.

This folder is a game of its own. It shares nothing with the horror demo in the rest of the repository.

## Play

- **Computer:** mouse to aim, hold the button (or Space) to spray, right click or E to use a prize. Arrow keys or WASD also aim. Esc pauses.
- **Phone:** drag anywhere to aim and spray, tap the round button to use a prize.
- Pop balloons for prizes: Sugar Rush, Soak Bomb, Deep Freeze, Big Bullseye, Overpressure, Umbrella.
- Finish in the top three to open the next booth. Tickets buy water guns and hats.

There are 25 booths in four chapters, each with a rule of its own, three stars to win and its own racers. Finishing in the top three opens the next two.

| Chapter | Booths |
| --- | --- |
| The Midway | Water Derby (follow the lamp), Opening Night (the classic), Duck Pond (spare the goose), Milk Can Alley (topple the stack), Stormy Pier (wind), Birthday Blowout (trick candles), Gopher Gulch (pop-up gophers, never the skunk) |
| Off the Beaten Path | Lights Out (dark windows and ghosts), Sleeping Bear (stop spraying when it wakes), Windmill Links (shoot between the sails), Frostbite Falls (crack the ice), Balloon Fiesta (only the called colour), Monkey Business (the bullseye swings) |
| Far from Home | Low Orbit (floating blobs), Broadside Bay (a rolling deck and cannonballs), Midnight Express (fill the wagons), Scales of the Pharaoh (keep them level), Pufferfish Reef (it leaks), Mount Funnel (put out fires) |
| The Deep End | Clockwork Tower (a ticking hand), Cosmic Cornfield (hold the cow down), Neon Arcade (repeat the lights), Three-Mirror Monte (shell game), Event Horizon (a black hole), The Grand Soak-Off (last one out, every 13 seconds) |

**New booths over time.** Every Monday (00:00 UTC) a new travelling booth joins the map and stays. The game puts it together from the week's number: one booth's place, another booth's rule and a twist (wind, darkness, no gravity, double speed, smaller targets, a rocking counter). Everybody gets the same one, it is always open, and it keeps its own stars. The tests play the first two years of them. Nothing has to be updated for them to appear.

## Run it

```
npm install
npm start          # http://localhost:8080, set PORT to change it
```

`npm start` also runs the relay for playing with friends. On the same Wi-Fi, friends open `http://<your computer's address>:8080` and type the booth code. Put it on any Node host to play over the internet.

When the game is published as a Claude artifact it uses Claude's own live rooms instead, and the relay isn't needed.

## Change it

- `web/js/levels.js`: the chapters and their order, and the first eleven booths, one entry each (goal, tip, star challenge, gravity, wind, targets). `booths.js` has the other fourteen, written the same way, with the rules for the pieces they invent.
- `web/js/weekly.js`: the travelling booths and their twists.
- `web/js/data.js`: water guns, prizes, hats, prices, difficulty.
- `web/js/sim.js` is the water and scoring, `match.js` the race, `motion.js` how racers run, `net.js` the connection.
- `web/js/looks.js`: how each booth looks (bullseye, lights, weather, the track slots) and how each racer moves. `photoview.js` draws the booth, `props.js` the pieces on its wall, `art.js` holds the pictures and the materials that bend them, `view.js` the camera and confetti.

**To add a booth to the ladder:** write its entry in `booths.js` and put its id in a chapter in `levels.js`; give it a line in `looks.js` (and a drawing in `props.js` if it has a new kind of piece); add `booth-<id>.webp` and `sign-<id>.webp` to `web/photo` (see The pictures); run `npm test`, `npm run balance <id>` and `node test/art.cjs <id>` for its poster. Players keep everything they had opened. To let the travelling booths use it as well, add a line to `MIX` in `weekly.js` with a later first week; never edit a line already there.

After changing numbers, run `npm run balance` to see how each gun does on each booth.

## Tests

```
npm test                                  # rules, balance limits, multiplayer agreement
PORT=8099 npm start                       # in another terminal, then:
node test/play.cjs solo                   # a full game through the real screens
node test/play.cjs friends                # a phone against a computer over the relay
node test/play.cjs booth                  # then the prize booth, a second race, and the host leaving
node test/run.cjs fair orbit              # checks every racer's motion on every frame of a race
node test/photo.cjs 1600x900 brass 3 wide orbit  # a picture of one booth, water running
node test/strides.cjs                     # film strips of every racer's stride
node test/look.cjs phone home fair orbit  # screenshots into shots/
node test/art.cjs                         # redraw the booth posters
```

The browser ones need Playwright. three.js (MIT, `web/vendor/three.LICENSE.txt`) is included.

## The pictures

Every booth is one photograph-like picture (`web/photo/booth-*.webp`), with the sign, racers, water guns, bullseyes and wall pieces cut out as their own pictures. `photo-art/` holds the scripts that made them. The model files come from Hugging Face.

1. Water Derby comes from a picture supplied by the owner: `lama.py` (fills in behind the horses, jet and hands; LaMa, Apache-2.0), `up2.py` + `join.py` (4x sharpening; Real-ESRGAN, BSD-3), `matte.py` (cut-outs; BiRefNet lite, MIT), `art.py` (retouching and colour masks).
2. The next ten booths are edits of that booth, so the track, wall and counter stay in the same places: `jobs.py` / `jobs2.py` / `jobs3.py` (what to draw), `signs.py` + `tint.py` (signs whose words are drawn first, in Rye, SIL Open Font License), `gen.py` (FLUX.2 klein 4B, Apache-2.0, on the processor), `up.py` (sharpening), `cut.py` (cut-outs), `finish.py` (sizes, colour masks, export). `slots.py` measures the dark slots the racers' posts ride in; the numbers go into `looks.js`.
3. The last fourteen are made the same way: `jobs4.py` (what to draw), `signs2.py` (their signs, painted over the first one), then `up.py`, `cut.py` and `finish.py` with `SLOTS=1`, which saws in any slot the picture forgot.
4. The animals are drawn from words alone, each with its own body (`jobs6.py`, then `touch.py`, `cut.py`, `racers.py`); `RACER` in `web/js/looks.js` says where each one bends. `racers.py` puts every one on the same post, and prints where its number and hat go.
5. The five prize soakers are the photographed red gun with its paint changed (`guns.py`) and new parts built in Blender (`guns3d.py`, `pip install bpy`) through the photograph's own camera, which `fit.py` works out.

The music is `web/js/music.js` (tunes, grooves and which band plays each booth) played by the instruments in `web/js/sound.js`. `node test/tune.cjs 30 derby` writes a recording to `shots/`.
