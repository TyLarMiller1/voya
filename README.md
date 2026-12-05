# DISTORTED LIGHT: demo build

A first-person survival horror demo that runs in the browser and is meant to look like a lost
1998 PlayStation disc played on a CRT through a worn VHS deck. Leah, a grieving skeptic, loses her
best friend Peter to the soul eaters and starts to uncover the truth about the distortion suits.

It is built with Vite, TypeScript and Three.js. There is no game engine and no server: the build
is a folder of static files that GitHub Pages hosts for free.

**Where it is now: Phase 1, with much of Phase 2's plumbing.** The project, the PS1 look, a
first-person controller, menus, settings, saves and a small **test room** to try them in. The story
scenes arrive in later phases (see `CLAUDE.md`, "Phase status", for exactly what exists).

The rules every change follows (look and feel, controls, code rules) are in [`CLAUDE.md`](CLAUDE.md).
The dialogue comes word for word from [`script.md`](script.md).

---

## Play it

### On the web

Once GitHub Pages is turned on (below), every change merged into `main` is published at:

`https://<your-github-name>.github.io/<repository-name>/`

For this repository that is `https://tylarmiller1.github.io/voya/`.

### On your own computer

You need [Node.js](https://nodejs.org/) 22 or newer. In a terminal, in the project folder:

```bash
npm ci          # first time only: installs the tools (takes a minute)
npm run dev     # starts the game; open the address it prints, usually http://localhost:5173/
```

Click the title card to play. The mouse is captured for looking around; press **Esc** to pause and get it back,
and **Esc** again to carry on (if the browser does not hand the mouse back straight away, one click does).

Useful address endings (add them after the `/`):

| Add this | What it does |
| --- | --- |
| `?debug=1` | Shows the debug overlay (see "Debug keys" below) |
| `?scene=test_room` | Starts in a given scene (scene ids are in `src/data/scenes.json`) |
| `?debug=1&scene=test_room` | Both |
| `?autostart=1` | For automated tests: skips the title card, never captures the mouse and does not pause when the tab is hidden |

Opening the page (with or without `?scene=`) never touches your save: only walking into a new
scene (or a checkpoint) saves. With a save, the title card offers **Continue** and **New Game**.

### Controls

| Action | Keyboard and mouse | Gamepad |
| --- | --- | --- |
| Move | W A S D | Left stick |
| Look | Mouse | Right stick |
| Run | Shift | Left stick click |
| Crouch / hide | C | B / Circle |
| Interact | E | A / Cross |
| Phone (answer, redial) | F | Y / Triangle |
| Suit on/off (Act 2 only) | Q | X / Square |
| Pause | Esc | Start |
| Show objective | Tab | Select |

Menus work with the mouse, the keyboard (arrow keys, Enter, Esc) and a gamepad (d-pad or left
stick, A/Cross, B/Circle, Start). **Pause → Settings** has mouse and gamepad sensitivity, invert
Y, pad layout (Standard or Southpaw: sticks swapped), run (hold or toggle), crouch (toggle or
hold), camera motion (Off / Half / Full, for players who get motion sick), **reduce flashing**
(stops light flicker, static flashes and every blinking thing in the menus), subtitles on/off and
size, PS1 effect strength, brightness and the volumes; Left/Right changes a value and every change
is saved in the browser. **Settings → Controls** lists each action's key and gamepad button and
rebinds the keyboard keys: pick an action, press the new key (Esc cancels). A key another action
already had is **swapped** (that action gets your old key, and the card says so, e.g. "E WAS
INTERACT — SWAPPED, NOW S"), so no action is ever left without a key; **Default keys** puts them
all back. Esc / B always goes back one card.

### What to try in the test room

- Walk on the three floors (concrete, the wooden platform, the shallow water) and listen to the footsteps change.
- Crouch (**C**) to get into the low duct in the west wall.
- Walk to the dark end of the north corridor: an objective appears top-left and Leah's line plays as a subtitle.
- Press **Tab** to see the objective again.
- Walk into the walls: everything you bump into is something you can see.

---

## Turn on GitHub Pages (once)

1. On GitHub, open the repository and go to **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. That's it. The next push or merge to `main` runs the workflow in `.github/workflows/deploy.yml`.
   It runs the unit tests, builds the game (the build checks every data file and **stops if a JSON
   edit broke something**, so a mistake never goes live), plays the test room in headless Chrome
   (the smoke test), and only then publishes. Watch it under the **Actions** tab (a green tick
   means it is live; it takes a few minutes). If it fails, open the red run: the error says which
   file and what is wrong, and the smoke-test screenshots are attached as `test-results`. The
   address is shown on the Settings → Pages screen.

To republish without changing anything: **Actions → Deploy to GitHub Pages → Run workflow**.

---

## Swap in real assets

Every model, texture, sound, music track and image is listed in **one file**,
[`src/data/assets.json`](src/data/assets.json). Each entry has a `src` (the real file) and a
`placeholder` (what the game makes up while `src` is `null` or the file is missing). A missing or
broken file never crashes the game: it falls back to the placeholder and prints a warning in the
browser console.

To use a real file:

1. **Upload the file** into the right folder under `public/assets/` (on GitHub: open the folder,
   **Add file → Upload files**):

   | Kind | Folder | Formats |
   | --- | --- | --- |
   | 3D models | `public/assets/models/` | `.glb` (under 3,000 triangles for characters) |
   | Textures | `public/assets/textures/` | `.png` (64 to 256 px, small is the look) |
   | Voice lines | `public/assets/audio/voice/` | `.ogg` or `.mp3`, named after the line id, e.g. `1_3_010_peter.ogg`. No JSON edit needed (see below) |
   | Music | `public/assets/audio/music/` | `.ogg` or `.mp3` |
   | Sound effects | `public/assets/audio/sfx/` | `.ogg`, `.mp3` or `.wav` |
   | Logo and UI images | `public/assets/ui/` | `.png` |

   Use file names without spaces.

2. **Point the entry at it** in `src/data/assets.json`. Write the path **relative to
   `public/assets/`**, with no `/`, `public/` or `assets/` at the front:

   ```json
   "model.crate": { "type": "model", "src": "models/crate.glb", "placeholder": { "shape": "box", "size": [0.8, 0.8, 0.8], "color": "#6b5a40" } },
   "ui.logo":     { "type": "image", "src": "ui/logo.png",      "placeholder": { "text": "DISTORTED LIGHT" } }
   ```

   Keep the `placeholder` block: it is the safety net if the file ever goes missing.

3. Commit. The title screen, for example, shows your `ui/logo.png` instead of the typed-out
   placeholder logo as soon as `ui.logo` has a `src`.

**Voice lines are the exception: just upload them.** A file in `public/assets/audio/voice/` named
after a line id (`1_3_010_peter.ogg`) is found when the game is built and plays with that line,
on the voice volume, through the phone filter if the line is a phone call. The subtitle stays up
for as long as the recording. To use a different file for a line, give the line `"voice":
"<asset id>"` and add that asset to `assets.json`. (While `npm run dev` is running, restart it
after adding voice files.)

---

## Edit the words: dialogue, objectives, links

All the game's text lives in JSON files in [`src/data/`](src/data). You can edit them on GitHub
with the pencil icon; no code changes needed. JSON is picky: keep the quotes, commas and brackets
exactly as they are around your change.

| File | What is in it |
| --- | --- |
| `dialogue.json` | Speakers and every spoken line, grouped into sequences |
| `subtitles.json` | Subtitle sizes and captions for important sounds, e.g. `[Curfew sirens]` |
| `objectives.json` | The short objective lines shown top-left, and how long they stay |
| `scenes.json` | Scene order, spawn points, trigger volumes and what they do |
| `cutscenes.json` | Cutscene timelines (camera shots, lines, sounds) |
| `links.json` | End-screen buttons (Steam, Discord, updates) |
| `ui.json` | Every word of the menus and the HUD: title card, pause card, setting names and values, the Controls screen (headers, status lines, gamepad buttons), NO SIGNAL, the controls strip and the action names |
| `assets.json` | Every model, texture, sound and image (see above) |

### Dialogue (`dialogue.json`)

```json
"test_hello": {
  "scene": "test_room",
  "lines": [
    { "id": "test_010_leah", "speaker": "leah", "text": "End of the corridor. Nothing here but *fog*." },
    { "id": "test_020_sound", "type": "sound", "text": "[A low electrical hum]" }
  ]
}
```

- Lines come from `script.md` **word for word**. Keep `script.md` at the repository root (or in
  `src/data/`): `npm test` and `npm run build` fail if any line (outside `test_` sequences, and
  apart from `"type": "sound"` captions) is not found in it verbatim. Spacing, `*emphasis*` and
  curly vs straight quotes don't matter; wording and punctuation do.
- `*word*` shows the word emphasised in the subtitle.
- Line ids follow `<scene>_<number>_<speaker>`, numbered in tens: `1_3_010_peter`, `1_3_020_leah`.
  Voice files use the same name (`1_3_010_peter.ogg`).
- `"type": "sound"` makes a caption (no speaker) for an important sound.
- `speaker` must be one of the ids under `"speakers"` at the top of the file.

### Objectives (`objectives.json`)

```json
"1_3_get_home": { "text": "Get home before curfew" }
```

Keep them short: one line, under about 48 characters. `displaySeconds` sets how long they stay on screen.

### Links (`links.json`)

```json
"steam": { "label": "Wishlist on Steam", "url": "https://store.steampowered.com/app/..." }
```

A button with an empty `url` stays hidden, so you can fill these in whenever the pages exist.

### Did I break something?

The game checks all the data files against each other: unknown speakers, missing sounds,
duplicate ids, a trigger that names a dialogue that doesn't exist, a cutscene event after the
cutscene ends, asset paths written the wrong way, **misspelled keys** (`"waitfor"` instead of
`"waitFor"` is an error with a "did you mean" hint, not silently ignored), a menu text missing from
`ui.json` or using a `{placeholder}` it can't, and so on. Problems are listed:

- when the game is **built** (`npm run build`, and on GitHub before publishing): any error stops the
  build with a list of what to fix, so a broken edit never reaches the public page;
- in the terminal and the browser console when you run `npm run dev` (lines starting with `[data]`);
- by `npm test` and the smoke test (below).

**Errors** will break or silently skip content and must be fixed. **Warnings** (for example a
line id that doesn't follow the naming pattern) are worth fixing but the game still runs.

---

## Debug keys

Open the game with `?debug=1` at the end of the address. The overlay (top-right) shows:

- **fps** and the **worst** real frame time in the last quarter second (target: 60 fps)
- **calls** and **tris**: draw calls and triangles in the 3D scene; amber means over the budget
  (150 calls, 50,000 triangles per scene)
- **scene** and game **state** (menu, playing, paused, cutscene)
- **pos** (x, height, z in metres) and **hdg** (heading in degrees)
- **floor** surface under Leah (concrete, wood, water) and whether she is crouching or running
- **stam**: Leah's stamina (there is no bar in the game: her breathing tells you), and `winded`
- **ps1**: strength of the PS1 effects (grain, dither, scanlines)

| Key | Does |
| --- | --- |
| `` ` `` (backquote, left of 1) | Show / hide the overlay |
| `[` | PS1 effects weaker |
| `]` | PS1 effects stronger |

The overlay and its keys only exist with `?debug=1` (or under `npm run dev`); players of the
published game can't open it by accident. With `?debug=1` the browser console also has `__game`,
the whole game, for poking at things.

---

## Commands (for whoever works on the code)

| Command | Does |
| --- | --- |
| `npm run dev` | Development server with live reload |
| `npm run build` | Type-checks and builds the game into `dist/` |
| `npm run preview` | Serves the `dist/` build at http://localhost:4173/ |
| `npm test` | Unit tests (Vitest): the loop, pause / hidden tab / lost-context state machine, fades, scene loading and deferred scene changes, triggers, saves and checkpoints, settings and key swaps, caption priorities, data validation, dialogue timing, collision, asset fallbacks |
| `npm run smoke` | After a build: headless Chrome plays the test room and checks it (below) |
| `npm run check` | `build`, `test`, then `smoke` (what GitHub runs before publishing) |

### Smoke test

`npm run smoke` starts the built game in headless Chrome and checks: no errors in the console, the
data validates, the 320x240 render size, movement, crouch, walls, LOADING staying up until the
scene is ready, the title card (Enter starts, copy from `ui.json`), the pause card (Esc pauses, Esc
resumes, every time), the settings list (the keyboard changes a setting and it is still set after a
reload; the list scrolls), the Controls screen (rebind a key, Esc cancels, a conflict is shown, the
new key walks), that walking into the corridor trigger shows Leah's subtitle and the sound caption,
that sound captions are capped and stay in the bottom band, that the objective updates, that
`?scene=p1` (no scene file yet) and an unknown `?scene=` fall back to the test room, that a new
dialogue cuts off the one playing, that the debug overlay stays shut without `?debug`, and that a
browser without WebGL gets a clear message (in the game's own type, grain and scanlines) instead of
LOADING forever. It also loses the WebGL context mid-play and gets it back (the game pauses behind
NO SIGNAL, then carries on in the same place: nothing reloads), drives every menu with a fake
gamepad (A on the title, Start pauses, d-pad, A, B), checks that opening the page never overwrites
a save and that Continue restores it, and that all pixel type is drawn at whole-pixel sizes. It
prints `PASS`/`FAIL` per check and a summary, and saves screenshots to `test-results/` (title,
pause, settings and controls screens at 1280x960 and 1920x1080, subtitles over the bright bulb
and the dark corridor, capped and lifted captions, NO SIGNAL, room views, the no-WebGL message).

Playwright is a dev dependency (`npm ci` installs it). The first time on a new computer, also
download its Chromium once: `npx playwright install chromium`.

Use another port with `PORT=4184 npm run smoke` if 4173 is busy (the test stops with a clear
message rather than testing whatever else is on the port, and never stops a server it did not
start; the same goes for Vite's "Found another Vite preview process").


---

## Where things are

```
index.html               page shell (canvas + HUD layer)
src/main.ts              boot
src/core/                game loop, input, scenes, triggers, collision, settings, debug overlay
src/rendering/           the PS1 look: 320x240 render, vertex snapping, dither, grain, scanlines
src/assets/              loads everything in assets.json, with placeholders
src/audio/               sound buses, 3D sound, captions
src/player/              first-person controller
src/ui/                  HUD (subtitles, objective, prompt, phone) and the built-in pixel font
src/menus/               title, pause, settings and controls (rebinding) cards
src/dialogue, interaction, objectives, cutscenes, stealth, chase, save   one system each
src/scenes/              one file per scene (testRoom.ts for now), found automatically
src/data/                all the content, as JSON (see above)
public/assets/           real asset files go here
scripts/smoke.cjs        the smoke test
tests/                   unit tests (npm test)
```

The HUD font is drawn pixel by pixel in `src/ui/pixelFont.ts` and built when the game starts, so
the game never downloads fonts from the internet.
