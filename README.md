# Dino Game — original 2D, accessible 2D & 3D remake

Chrome's offline T-Rex runner 🦖 🏃‍♂️🏃‍♂️‍➡️👟🎽, in three standalone static pages:

1. **Phase 1 — `phase1/`**: the original game ripped out of `original.html` into a normal, standalone 2D HTML page. Every embedded asset (sprite sheets, sounds) lives as a real file; no base64 blobs remain.
2. **Phase 1.5 — `phase1.5/`**: the same 2D game rebuilt around deep accessibility — remappable keys, screen-reader announcements, obstacle audio cues, reduced motion, high contrast, practice mode, adjustable speed, real on-screen buttons and a settings dialog.
3. **Phase 2 — `phase2/`**: a ground-up 3D remake of the same game built with **Three.js** — a voxel dino running down three desert roads seen from three over-the-shoulder cameras, with cacti and pterodactyls in the spirit of the original pixel art, plus a full accessibility layer of its own.

All three games are plain static pages and run straight from disk (`file://`), from any static server, or from **GitHub Pages** with no build step at deploy time.

## Quick start

```bash
npm install            # three, esbuild, playwright-core, prettier, axe-core (dev only)

# just play: open one of these in a browser
index.html             # portal linking all three versions
phase1/index.html      # original 2D Chrome dino
phase1.5/index.html    # accessible 2D runner
phase2/index.html      # 3D runner

npm run serve          # or: http://localhost:8080/ (PORT=3000 npm run serve)
npm test               # all headless Chrome suites (phase 1, 1.5, 2, 2-a11y, portal)
```

## Repository layout

```
original.html            saved copy of Chrome's offline "No internet" page (source for phase 1, never modified)
index.html               portal linking Phase 2, Phase 1.5 and Phase 1
.nojekyll                tells GitHub Pages to serve the files as-is (no Jekyll processing)
phase1/                  Phase 1 output: standalone 2D game
  index.html, css/style.css, js/page.js, js/game.js (generated)
  assets/                offline-sprite-1x.png, offline-sprite-2x.png, favicon.png
  assets/sounds/         button-press, hit, score-reached as .ogg + .mp3 + .m4a fallbacks
phase1.5/                Phase 1.5 output: accessible 2D game
  index.html, css/style.css, js/app.js (accessibility layer)
  js/game.js             generated from phase1/js/game.js by tools/build-phase1-5.mjs
  assets/                copied from phase1
phase2/                  Phase 2 output: 3D game
  index.html, style.css, game.js (built IIFE bundle, Three.js inline)
  assets/                favicon.png, sounds/* (ogg/mp3/m4a copied from phase 1)
  src/                   source modules (bundled into game.js by esbuild)
tools/
  rip-phase1.mjs         regenerates phase1/ from original.html
  build-phase1-5.mjs     regenerates phase1.5/js/game.js + copies assets from phase1
  build-phase2.mjs       bundles phase2/src -> phase2/game.js (+ copies assets); --watch
  test-phase1.mjs        Playwright checks + screenshots for phase 1
  test-phase1-5.mjs      Playwright + axe-core checks + screenshots for phase 1.5
  test-phase2.mjs        Playwright checks + screenshots for phase 2
  test-phase2-a11y.mjs   axe-core + accessibility behaviour checks for phase 2
  test-portal.mjs        portal + GitHub Pages sub-path simulation checks
  serve.mjs              tiny static server
docs/screenshots/        screenshots produced by the tests (also used as portal thumbnails)
```

---

## Phase 1 — standalone 2D game

`node tools/rip-phase1.mjs` (`npm run rip`) is deterministic: it reads `original.html`, extracts the assets and lifts the game classes into `phase1/js/game.js` (formatted with Prettier). Do not hand-edit `phase1/js/game.js`; patch `tools/rip-phase1.mjs` instead.

What the ripper does:

- **Assets out of data URIs** — the 1× and 2× sprite sheets and the favicon are decoded to PNG files; the three sounds (Ogg Vorbis, even though Chrome labels them `audio/mpeg`) are written to `assets/sounds/`. The `<template>` of base64 audio is dropped.
- **Audio** — `loadSounds()` creates plain `HTMLAudioElement`s and probes each sound's sources with `canPlayType()`, preferring `.ogg` and falling back to `.mp3` / `.m4a` when Ogg Vorbis is unsupported; `playSound()` clones and plays them (best effort, never fatal). `decodeBase64ToArrayBuffer()` is removed. I generated the mp3/m4a with ffmpeg on my PC based on the original ogg files.
- **High score** — Chrome's `window.errorPageController` Easter-egg score is replaced by `localStorage` under `dino-runner-high-score`; the score is restored on boot and survives reloads.
- **Page glue** — the "no wifi" icon hiding is optional, and the generator page is replaced by `phase1/index.html` + `js/page.js` + `css/style.css`.
- **Day mode** — the game always starts in the light palette (Chrome inverted it via `prefers-color-scheme`); the in-game night cycle every 700 points is untouched.
- **Chrome-only accessibility flow removed** — the audio-cue / "start slower" toggle (driven by `errorPageController`) is dropped, along with its checkbox.
- **Intro animation** — the width keyframes are injected into a dedicated `<style id="runner-intro-keyframes">` element instead of `document.styleSheets[0]`, which `file://` may block.

Controls are the original ones: `Space` / `↑` jump (also start / restart), `↓` duck, `Enter` restart, and on touch: tap to jump, hold to duck.

## Phase 1.5 — accessible 2D edition

Phase 1.5 keeps Phase 1's look, physics and assets as its base, then rebuilds the page shell and patches the game engine for accessibility. `tools/build-phase1-5.mjs` (`npm run build:1.5`) takes the generated `phase1/js/game.js`, applies the accessibility patches and writes `phase1.5/js/game.js` (also generated — never hand-edit it), and copies the assets. The page layer lives in `phase1.5/index.html`, `phase1.5/css/style.css` and `phase1.5/js/app.js`.

What it adds:

- **Real page and real controls** — skip link, heading structure, status text, labelled game area, keyboard-accessible **Jump**, **Duck**, **Pause**, **Restart** and **Settings** buttons (also usable on touch), plus a native modal settings dialog with focus management and Escape support.
- **Screen-reader feedback** — polite live region for start, jump/duck cues, pause, resume, speed changes, settings and milestones; assertive alert for crashes and new best scores; hidden instructions describe the controls and current bindings.
- **Obstacle audio cues** — optional synthesised WebAudio tones (high beep = jump, low beep = duck) that play as obstacles approach, independent of the extracted Ogg sound effects; master volume slider and sound toggle.
- **Remappable keys** — jump, duck, pause and restart can be rebound in Settings, with conflict swapping, Escape to cancel and reset-to-defaults. Visible key legends, touch-button hints and `aria-keyshortcuts` update immediately.
- **Gameplay assists** — Normal or Slow speed, hold or toggle ducking, practice mode (obstacles are harmless, the run never ends), pause and restart buttons available any time, optional auto-resume after the tab loses focus, on-screen buttons Auto / Always / Hidden.
- **Display and motion** — reduced motion (no camera shake, bobbing, flashy transitions or particle bursts), reduce flashing (steady palette, no night flicker or blinking prompts), high-contrast theme, larger text, plus OS `prefers-reduced-motion` and forced-colours support.
- **Persistence** — settings and high score are kept in `localStorage`; corrupted or unavailable storage falls back to defaults without breaking the game.

The test suite runs five axe-core WCAG 2.0/2.1/2.2 A + AA + best-practice scans (title, settings, high contrast, paused, mobile) with zero violations and exercises the behaviours end to end.

## Phase 2 — Dino Run 3D (Three.js)

### Gameplay

The road comes at you. The dino runs forward on its own across **three parallel roads**; the camera sits over its shoulder. Obstacles scroll toward the dino, exactly like the original but in 3D:

| Obstacle | Lanes | How to pass |
| --- | --- | --- |
| Small cactus (clusters of 1–3) | 1 | Jump or switch road |
| Large cactus (clusters of 1–3) | 1 | Jump or switch road |
| Pterodactyl, **low** | 1 | Jump over it |
| Pterodactyl, **mid** | 1 | Duck under it |
| Pterodactyl, **high** | 1 | Harmless — just scenery |
| Small-cactus wall | all 3 | Jump (the wave director always leaves a free road in every other pattern) |

Waves are generated procedurally from a seeded RNG (`7` patterns: single, double, cluster, wall, ptero, mixed, slalom), gated by distance and ramping speed. The gap between waves scales with speed and difficulty so every wave is survivable — an autopilot (`src/bot.js`) proves it in the test suite. Normal speed starts at 9 m/s and ramps to 22 m/s.

- **Score** = metres run. Every 100 points flashes a milestone and plays the extracted `score-reached` sound.
- **Night** falls every 700 m for 12 s: the sky, sun/moon, stars, fog, ground, roads, scenery, dino, cacti and HUD all cross-fade to a moonlit palette (with animated moon phases).
- **Crash** throws voxel debris, shakes the camera, plays `hit.ogg`, then shows the game-over panel. The high score is stored in `localStorage` under `dino-run3d-high-score`.

### Controls (defaults)

Every action except the fixed camera digits can be remapped in **Options**; the title, pause, game-over and help panels always draw the current bindings.

| Action | Keyboard | Touch |
| --- | --- | --- |
| Start / restart | `Space`, `Enter` | tap |
| Jump | `Space`, `↑`, `W` | tap / swipe up |
| Duck (hold, or toggle in Options) / fast-fall in the air | `S`, `↓` | swipe down / hold `DUCK` |
| Change road | `A` / `←` and `D` / `→` | swipe left / right |
| Cycle camera | `C` (or `1` `2` `3` directly) | `CAM` button |
| Pause | `P` (while running), `Esc` | `II` button |
| Mute | `M` | `SND` button |
| Describe the road ahead | `V` | — |
| Settings / options | `Options` button, then remap keys inside | `Options` button |

### The three cameras

All three are over-the-shoulder views; switching glides the camera smoothly and works at any time (even on the title, pause and game-over screens):

1. **CLOSE** — very close, low and just behind the dino's shoulder; cacti loom large.
2. **CHASE** — medium view (default): the whole road width, good overview of incoming waves.
3. **HIGH** — very high and far, looking down the roads from above the dino.

### Accessibility options

The always-available toolbar (bottom-left, or above the touch pad on phones) has **Pause/Resume**, **Camera**, **Sound** and **Options** buttons. Options opens a native modal `<dialog>` with focus trapped by the platform, first focus on the first setting, Escape to close, focus returned to the game, and the run auto-paused (and resumed) if it was live. Every change applies immediately and is announced in the live region.

- **Speed presets** — Gentle (6→12.5 m/s, wider gaps, longer clear time), Slow, Normal (original tuning) and Fast.
- **Duck mode** — hold to duck (default) or toggle: press once to duck, again to stand.
- **Practice mode** — obstacles are harmless; the run never ends. A `PRACTICE` badge shows on the HUD.
- **Auto-pause** — losing window focus or switching tabs pauses a live run automatically (on by default); optional **auto-resume** when focus returns.
- **Remappable keys** — jump, duck, left, right, camera, pause, restart, mute and describe. Remapping to a key another action owns swaps the old key into that action (no binding is silently lost); modifier combos and function keys are rejected; Escape/Tab cancels capture without closing the dialog; **Reset keys** restores defaults. `aria-keyshortcuts` on the game surface always reflects the current bindings.
- **Screen-reader support** — the game canvas is `role="application"` with `aria-roledescription="game"`, a label, hidden instructions and `aria-keyshortcuts`; a skip-to-game button is the first focusable element; a polite live region announces start/restart, camera changes, pause/resume, mute, milestones, settings changes and the road report; an assertive `role="alert"` region announces crashes, score and how to restart.
- **Road report (`V`)** — speaks the nearest obstacle on each road and whether to jump, duck or switch roads (high pterodactyls are reported harmless); works while paused too.
- **Obstacle audio cues** — optional WebAudio tones for dangerous obstacles only: a high tone means jump, a low tone means duck, panned left/centre/right by road so you can hear which road it is on. High, harmless pterodactyls stay silent. Independent of the extracted Ogg effects, which follow mute, and a 0–100 % master volume slider. Cues are off by default.
- **Reduced motion** — removes camera bob, glide, tilt and shake; camera switches cut instantly; footstep dust and milestone bursts are suppressed; crash debris drops from 46 to 10 particles. Defaults on when the OS requests reduced motion.
- **Reduce flashing** — steady daylight (night cycle disabled), no blinking prompts/badges and no milestone burst; defaults on when the OS requests reduced motion.
- **High contrast** — pure black/white 3D palette and HUD, thicker borders on controls and panels, higher-contrast DOM controls. Defaults on with `prefers-contrast: more`.
- **Colour-blind friendly palette** — blue/amber HUD accents instead of green/red, with a re-derived 3D palette.
- **Text size** — Normal / Large (1.25×) / Extra large (1.5×): scales the canvas HUD through a virtual layout that reflows into the compact layout instead of overflowing, and scales the DOM via the root font size.
- **On-screen buttons** — Auto (touch devices only), Always show (also on desktop), or Hidden.
- **Focus and keyboard** — mouse clicks on toolbar controls return focus to the game so game keys keep working; all DOM controls have visible `:focus-visible` outlines, 44 px minimum touch targets and forced-colours support; in-game buttons are reachable with Tab and prevented from double-firing game actions.
- **Persistence** — all options are stored under `dino-run3d-settings`; the original `dino-run3d-high-score` and `dino-run3d-muted` keys are unchanged. **Reset all settings** restores every preference including keys and the remembered camera.

`tools/test-phase2-a11y.mjs` covers this layer end to end: 7 axe-core scans (title, options dialog, high contrast + large text, colour-blind, mobile title and mobile dialog) with zero violations, plus live-region, remap, cue, practice, speed, motion, persistence, auto-pause and touch-toggle checks.

### Look & tech

- **Stack**: Three.js r188 (WebGL, GPU accelerated) bundled with esbuild into one classic-script IIFE (`phase2/game.js`), so the page needs no module loader and works from `file://`. No runtime dependencies besides the local bundle.
- **Models**: everything is procedural — voxel-style boxes (`BoxGeometry` merged per model/instance) built from a palette: a blocky T-Rex with running animation, jump tuck, duck and crash pose; three cactus shapes; a flapping pterodactyl; instanced pebbles, decor cacti, rocks, lane dashes, mesas and flat clouds.
- **World**: a sky-dome shader with a banded desert gradient, a sun disc, a moon with procedural phases, stars, matching fog, a shadow-casting sun light, three roads with dashed lane lines, and scrolling tile layers for scatter/decor.
- **Day/night**: every material registers with `palette.js` and lerps between its day and night colour; the HUD cross-fades ink/paper colors and the sky/lighting lerp simultaneously.
- **HUD**: a 2D canvas with a custom 5×7 bitmap pixel font (`pixelFont.js`), scoring, `HI` score, camera badge, milestone popups, toasts, title/pause/game-over panels — all drawn in the spirit of the original, with dynamic key labels, high-contrast/colour-blind themes, reduced-flash handling and virtual-coordinate text scaling.
- **Audio**: the three extracted sounds (`button-press`, `hit`, `score-reached`) with `.ogg`, `.mp3` and `.m4a` alternatives (`canPlayType()` picks a supported format, preferring Ogg), playable only after the first user gesture, mutable and persisted in `localStorage` (`dino-run3d-muted`), plus a WebAudio master gain and optional cue tones.
- **Fallback**: if WebGL is unavailable the page shows a message and links to the 2D versions.

### URL parameters (testing / debugging)

| Param | Effect |
| --- | --- |
| `?seed=N` | deterministic RNG seed for waves and decor |
| `?cam=1..3` | starting camera |
| `?night=1` / `?night=0` | force permanent night / day |
| `?bot=1` | autopilot plays (and starts) the run — used by the test suite |

`window.__dino3d` exposes the game instance for scripts.

## GitHub Pages / static hosting

The repository root is a ready-to-serve static site — no deploy-time build or server code:

- `index.html` is the portal; it links `phase1/`, `phase1.5/` and `phase2/` with **relative paths only**, so it works from a user/organisation root (`https://name.github.io/`) or a project sub-path (`https://name.github.io/repo/`).
- `.nojekyll` is included so GitHub Pages serves every file as-is.
- `phase2/game.js` is the **built, committed** bundle (Three.js inline, classic script), and `phase1.5/js/game.js` is committed, so nothing has to be compiled after upload.
- `tools/test-portal.mjs` simulates GitHub Pages by serving the repo unchanged under `/dino-pages/` and clicks through all three cards, checking every request stays under the sub-path with no missing files.

To publish, push this folder to a GitHub repository and either:

1. **Deploy from a branch** — repository **Settings → Pages → Build and deployment → Source: Deploy from a branch**, pick `main` and the `/ (root)` folder, save.
2. **Or use GitHub Actions** — upload the folder as a Pages artifact (`actions/upload-pages-artifact` with `path: .`), no build step needed.

For a manual upload, the runtime files are `index.html`, `.nojekyll`, `docs/screenshots/`, `phase1/`, `phase1.5/` and `phase2/` (the `phase2/src/` and `tools/` folders and `node_modules/` are only needed for development).

## Development

```bash
npm run rip            # regenerate phase1/ from original.html
npm run build          # bundle phase2/src -> phase2/game.js
npm run build:1.5      # regenerate phase1.5/js/game.js + assets from phase1
npm run build:all      # build:1.5 + build
npm run watch          # rebuild phase 2 on change
npm run serve          # static server on http://localhost:8080
npm test               # all suites: phase 1, phase 1.5, phase 2, phase 2 a11y, portal
npm run test:portal    # portal + GitHub Pages simulation only
node tools/test-phase2.mjs        # phase 2 only (longer; includes a ~30 s autopilot run)
node tools/test-phase2-a11y.mjs   # phase 2 accessibility only
```

The tests use `playwright-core` with the locally installed Chrome/Edge (set `CHROME_PATH` to override) and `axe-core` for accessibility scans. They check static constraints (local references only, no base64 data URIs anywhere in the outputs, real Ogg files, classic script bundle), exercise controls with real keyboard/pointer/touch input, verify `localStorage` persistence, run the autopilot for survivability, run axe-core WCAG 2.0/2.1/2.2 A + AA + best-practice scans, and save fresh screenshots to `docs/screenshots/` (`phase1-*.png`, `phase1.5-*.png`, `phase2-*.png`, `portal*.png`).

## Credits

- Original 2D game, art and sounds: Chrome's offline T-Rex runner (Google / Chromium authors), extracted from `original.html`.
- 3D remake: [Three.js](https://threejs.org/) (MIT) and [esbuild](https://esbuild.github.io/) (MIT).
- Music: none. Sound effects are the three original Ogg Vorbis clips, with MP3 and M4A alternatives for browsers without Ogg support.

<hr/>

<img src="docs/screenshots/portal.png" />

<hr/>

<img src="docs/screenshots/phase1-gameover.png" />

<hr/>

<img src="docs/screenshots/phase1.5-accessible-display.png" />

<hr/>

<img src="docs/screenshots/phase2-high-contrast.png" />
<img src="docs/screenshots/phase2-pteros.png" />

