# DISTORTED LIGHT: demo build

A first-person survival horror demo that runs in the browser and is meant to look like a lost
1998 PlayStation disc played on a CRT through a worn VHS deck. Leah, a grieving skeptic, loses her
best friend Peter to the soul eaters and starts to uncover the truth about the distortion suits.

It is built with Vite, TypeScript and Three.js. There is no game engine and no server: the build
is a folder of static files that GitHub Pages hosts for free.

**Where it is now: Phase 1.** The project, the PS1 look, a first-person controller and a small
**test room** to try them in. The story scenes arrive in later phases (see `CLAUDE.md`, "Phase status").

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

Click the title card to play. The mouse is captured for looking around; press **Esc** to pause and get it back.

Useful address endings (add them after the `/`):

| Add this | What it does |
| --- | --- |
| `?debug=1` | Shows the debug overlay (see "Debug keys" below) |
| `?scene=test_room` | Starts in a given scene (scene ids are in `src/data/scenes.json`) |
| `?debug=1&scene=test_room` | Both |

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

Menus work with the mouse, the keyboard (arrow keys, Enter) and a gamepad (d-pad, A/Cross, Start).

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
3. That's it. The next push or merge to `main` runs the workflow in `.github/workflows/deploy.yml`,
   which builds the game and publishes it. Watch it under the **Actions** tab (a green tick means
   it is live; it takes about a minute). The address is shown on the Settings → Pages screen.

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
   | Voice lines | `public/assets/audio/voice/` | `.ogg` or `.mp3`, named after the line id, e.g. `1_3_010_peter.ogg` |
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

- Lines come from `script.md` **word for word**.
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
cutscene ends, asset paths written the wrong way, and so on. Problems are listed:

- in the browser console when you run `npm run dev` (lines starting with `[data]`);
- by the smoke test (below), which fails if there is an error.

**Errors** will break or silently skip content and must be fixed. **Warnings** (for example a
line id that doesn't follow the naming pattern) are worth fixing but the game still runs.

---

## Debug keys

Open the game with `?debug=1` at the end of the address. The overlay (top-right) shows:

- **fps** and the **worst** frame time in the last quarter second (target: 60 fps)
- **calls** and **tris**: draw calls and triangles in the 3D scene; amber means over the budget
  (150 calls, 50,000 triangles per scene)
- **scene** and game **state** (menu, playing, paused, cutscene)
- **pos** (x, height, z in metres) and **hdg** (heading in degrees)
- **floor** surface under Leah (concrete, wood, water) and whether she is crouching or running
- **ps1**: strength of the PS1 effects (grain, dither, scanlines)

| Key | Does |
| --- | --- |
| `` ` `` (backquote, left of 1) | Show / hide the overlay |
| `[` | PS1 effects weaker |
| `]` | PS1 effects stronger |

With `?debug=1` the browser console also has `__game`, the whole game, for poking at things.

---

## Commands (for whoever works on the code)

| Command | Does |
| --- | --- |
| `npm run dev` | Development server with live reload |
| `npm run build` | Type-checks and builds the game into `dist/` |
| `npm run preview` | Serves the `dist/` build at http://localhost:4173/ |
| `npm run smoke` | After a build: headless Chrome plays the test room and checks it (below) |
| `npm run check` | `build` then `smoke` |

### Smoke test

`npm run smoke` starts the built game in headless Chrome and checks: no errors in the console, the
data validates, the 320x240 render size, movement, crouch, walls, the title card (Enter starts),
the pause card (Esc pauses, Resume resumes), that walking into the corridor trigger shows Leah's
subtitle and the sound caption, and that the objective updates. It prints `PASS`/`FAIL` per check
and a summary, and saves screenshots to `test-results/` (title screen, pause screen, subtitles
over the bright bulb and the dark corridor, room views).

It needs Playwright with Chromium. If `npm run smoke` says it cannot find `playwright`:

```bash
npm install --no-save playwright
npx playwright install chromium
```

Use another port with `PORT=4184 npm run smoke` if 4173 is busy.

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
src/menus/               title and pause cards
src/dialogue, interaction, objectives, cutscenes, stealth, chase, save   one system each
src/scenes/              one file per scene (testRoom.ts for now)
src/data/                all the content, as JSON (see above)
public/assets/           real asset files go here
scripts/smoke.cjs        the smoke test
```

The HUD font is drawn pixel by pixel in `src/ui/pixelFont.ts` and built when the game starts, so
the game never downloads fonts from the internet.
