# Soaker Derby

The carnival water-gun race, in 3D, in the browser. Hold your stream on the bullseye and your horse runs. Five lanes, always full: friends take seats and bots fill the rest. Works on phones and computers.

This folder is a game of its own. It shares nothing with the horror demo in the rest of the repository.

## Play

- **Computer:** mouse to aim, hold the button (or Space) to spray, right click or E to use a prize. Arrow keys or WASD also aim. Esc pauses.
- **Phone:** drag anywhere to aim and spray, tap the round button to use a prize.
- Pop balloons for prizes: Sugar Rush, Soak Bomb, Deep Freeze, Big Bullseye, Overpressure, Umbrella.
- Finish in the top three to open the next booth. Tickets buy water guns and hats.

| Booth | What changes |
| --- | --- |
| Opening Night | The classic race |
| Duck Pond | Knock down ducks, spare the goose |
| Stormy Pier | Wind pushes the water |
| Lights Out | A dark window board, with ghosts |
| Low Orbit | Water floats in slow blobs |
| Mount Funnel | Put out fires or slow down |
| The others | A black hole that bends the stream, a sinking reef, a mirror shell game, and a knock-out final |

## Run it

```
npm install
npm start          # http://localhost:8080, set PORT to change it
```

`npm start` also runs the relay for playing with friends. On the same Wi-Fi, friends open `http://<your computer's address>:8080` and type the booth code. Put it on any Node host to play over the internet.

When the game is published as a Claude artifact it uses Claude's own live rooms instead, and the relay isn't needed.

## Change it

- `web/js/levels.js`: one entry per booth (goal, tip, star challenge, gravity, wind, targets).
- `web/js/data.js`: water guns, prizes, hats, prices, difficulty.
- `web/js/sim.js` is the water and scoring, `match.js` the race, `motion.js` how racers run, `net.js` the connection, `photoview.js` the photographic booth, `view.js` / `models.js` / `paint.js` the picture.

After changing numbers, run `npm run balance` to see how each gun does on each booth.

## Tests

```
npm test                                  # rules, balance limits, multiplayer agreement
PORT=8099 npm start                       # in another terminal, then:
node test/play.cjs solo                   # a full game through the real screens
node test/play.cjs friends                # a phone against a computer over the relay
node test/play.cjs booth                  # then the prize booth, a second race, and the host leaving
node test/run.cjs fair orbit              # checks every racer's motion on every frame of a race
node test/photo.cjs 1600x900 brass 3 wide  # a picture of the photographic booth, water running
node test/strides.cjs                     # film strips of every racer's stride
node test/look.cjs phone home fair orbit  # screenshots into shots/
node test/art.cjs                         # redraw the booth posters and prize pictures
```

The browser ones need Playwright. three.js (MIT, `web/vendor/three.LICENSE.txt`) is included.

## The photographic booth

Water Derby is drawn from pieces of one picture supplied by the owner, in `web/photo/`. `photo-art/` holds the scripts that made them, in order: `lama.py` (fills in behind the horses, jet and hands; LaMa, Apache-2.0), `up2.py` + `join.py` (4x sharpening; Real-ESRGAN, BSD-3), `matte.py` (cut-outs; BiRefNet lite, MIT), `art.py` (retouching, colour masks, export). They expect the picture at `out/src.jpg` and the ONNX models from Hugging Face under `models/`.
