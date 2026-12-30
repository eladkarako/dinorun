#!/usr/bin/env node
/**
 * Phase 2 smoke / behaviour test.
 *
 * Opens phase2/index.html straight from disk (file://) in headless Chrome with
 * real GPU rendering and checks the 3D runner end to end:
 *   - static checks (local assets only, no base64, IIFE bundle, sounds copied)
 *   - title screen, camera cycling (C / 1 / 2 / 3)
 *   - running: jump (Space/Up/W), duck + fast-fall (S), lane changes (A/D, arrows)
 *   - score milestones, automatic day/night cycle, pause, mute
 *   - crash, game-over panel, Enter restart, high score in localStorage + reload
 *   - an autopilot run (?bot=1) that proves the procedural waves are survivable
 *   - touch controls on a phone-sized viewport
 * Saves screenshots to docs/screenshots/phase2-*.png.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const phase2 = path.join(root, "phase2");
const docs = path.join(root, "docs", "screenshots");
fs.mkdirSync(docs, { recursive: true });

const CHROME_PATHS = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean);
const executablePath = CHROME_PATHS.find((p) => fs.existsSync(p));
if (!executablePath) throw new Error("No Chrome/Edge binary found. Set CHROME_PATH.");

let failures = 0;
function check(condition, label, detail = "") {
  if (condition) {
    console.log(`  PASS  ${label}`);
  } else {
    failures++;
    console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ""}`);
  }
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const round = (v, digits = 2) => Number(Number(v).toFixed(digits));

/* ------------------------------------------------------------------ */
/* Static checks                                                       */
/* ------------------------------------------------------------------ */
console.log("Phase 2 static checks");
const canContainBase64 = /data:[a-z]+\/[a-z0-9.+-]+;base64,[a-z0-9+/=]{40,}/i;
const textFiles = ["index.html", "style.css", "game.js"];
for (const rel of textFiles) {
  const text = fs.readFileSync(path.join(phase2, rel), "utf8");
  check(!canContainBase64.test(text), `${rel} contains no base64 data URIs`);
}
const srcDir = path.join(phase2, "src");
const srcFiles = [];
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith(".js")) srcFiles.push(full);
  }
})(srcDir);
check(srcFiles.length >= 14, `phase2/src holds ${srcFiles.length} source modules`);
let srcBase64 = 0;
for (const file of srcFiles) if (canContainBase64.test(fs.readFileSync(file, "utf8"))) srcBase64++;
check(srcBase64 === 0, "no base64 data URIs anywhere in phase2/src");

const html = fs.readFileSync(path.join(phase2, "index.html"), "utf8");
const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
check(refs.length >= 4, `index.html references ${refs.length} assets`);
for (const ref of refs) {
  check(!/^https?:|\/\//.test(ref) && fs.existsSync(path.join(phase2, ref)), `local reference exists: ${ref}`);
}
check(!/type=["']module["']/.test(html), 'index.html loads game.js as a classic script (works from file://)');
const bundle = fs.readFileSync(path.join(phase2, "game.js"), "utf8");
check(bundle.length > 300000 && /Three\.js/i.test(bundle.slice(0, 400)), "game.js is the bundled build (Three.js inline, banner present)");
check(/window\.__dino3d/.test(bundle), "bundle exposes window.__dino3d for tests");
for (const sound of ["button-press.ogg", "hit.ogg", "score-reached.ogg"]) {
  const file = path.join(phase2, "assets", "sounds", sound);
  const ok = fs.existsSync(file) && fs.readFileSync(file).subarray(0, 4).toString("latin1") === "OggS";
  check(ok, `assets/sounds/${sound} is a real Ogg file`);
}
for (const p of ["dinoModel.js", "cactusModel.js", "pteroModel.js", "player.js", "world.js", "obstacles.js", "waveSpawner.js", "cameraRig.js", "fx.js", "hud.js", "input.js", "audio.js", "bot.js"]) {
  const candidates = [path.join(srcDir, p), path.join(srcDir, "models", p)];
  check(candidates.some((c) => fs.existsSync(c)), `source module present: ${p}`);
}

/* ------------------------------------------------------------------ */
/* Browser helpers                                                     */
/* ------------------------------------------------------------------ */
const url = (query = "") => `${pathToFileURL(path.join(phase2, "index.html")).href}${query}`;
const AUDIO_SPY = `(() => {
  window.__audioPlays = [];
  const orig = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    try { window.__audioPlays.push(String(this.src).split("/").pop()); } catch (e) {}
    try { const p = orig.apply(this, arguments); if (p && p.catch) p.catch(() => {}); } catch (e) {}
    return Promise.resolve();
  };
})();`;

const browser = await chromium.launch({ executablePath, headless: true });

function watch(page, errors) {
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console: ${msg.text().slice(0, 240)}`);
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("requestfailed", (req) => errors.push(`requestfailed: ${req.url()} (${req.failure()?.errorText})`));
}

/* Long autopilot run in the background while the scripted tests run. */
const botContext = await browser.newContext({ viewport: { width: 640, height: 400 } });
const botPage = await botContext.newPage();
const botErrors = [];
watch(botPage, botErrors);
await botPage.goto(url("?bot=1&seed=5"));
const botStartedAt = Date.now();

const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await context.addInitScript(AUDIO_SPY);
const page = await context.newPage();
const errors = [];
watch(page, errors);

const state = () =>
  page.evaluate(() => {
    const g = window.__dino3d;
    return {
      state: g.state,
      distance: g.distance,
      speed: g.speed,
      score: g.score,
      runTime: g.runTime,
      crashTime: g.crashTime,
      finalScore: g.finalScore,
      finalDistance: g.finalDistance,
      newRecord: g.newRecord,
      highScore: g.highScore,
      stored: Number(localStorage.getItem("dino-run3d-high-score") || 0),
      muted: g.audio.muted,
      storedMuted: localStorage.getItem("dino-run3d-muted"),
      nightMix: g.nightMix,
      nightUntil: g.nightUntil,
      nextNightAt: g.nextNightAt,
      milestone: g.hud.milestone.text,
      milestoneAge: g.hud.time - g.hud.milestone.time,
      cam: g.cameraRig.index,
      camLabel: g.cameraRig.label,
      lane: g.player.lane,
      x: g.player.x,
      y: g.player.y,
      vy: g.player.vy,
      grounded: g.player.grounded,
      ducking: g.player.ducking,
      hitbox: g.player.hitbox(),
      dayNight: document.getElementById("app").dataset.night,
      stars: g.world.starSmall.opacity,
      moon: g.world.moonMaterial.opacity,
      sun: g.world.sun.material.opacity,
      obstacles: g.obstacles.list.length,
      particles: g.fx.particles.length,
      shake: g.cameraRig.shakeAmount,
      audioPlays: (window.__audioPlays || []).slice(),
    };
  });

/* ------------------------------------------------------------------ */
/* Title screen                                                        */
/* ------------------------------------------------------------------ */
console.log("\nPhase 2 title screen (1280x800, file://)");
await page.goto(url("?seed=7"));
await page.waitForFunction(() => !!window.__dino3d, null, { timeout: 10000 });
await page.waitForFunction(() => window.__dino3d._frames > 5, null, { timeout: 10000 });
await page.waitForFunction(() => !document.getElementById("loading"), null, { timeout: 4000 });
await sleep(500);

const perf = await page.evaluate(() => {
  const g = window.__dino3d;
  const gl = g.renderer.getContext();
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  return {
    frames: g._frames,
    calls: g.renderer.info.render.calls,
    triangles: g.renderer.info.render.triangles,
    renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE),
  };
});
let s = await state();
console.log(`  info  GPU: ${perf.renderer}`);
check(s.state === "title", "game boots into the title screen");
check(s.cam === 1 && s.camLabel === "CHASE", `default camera is the medium chase view (${s.cam + 1}/3 ${s.camLabel})`);
check(perf.calls > 20 && perf.calls < 500, `draw calls are modest (${perf.calls} calls, ${perf.triangles} triangles)`);
check(perf.triangles > 3000 && perf.triangles < 250000, `triangle count is modest (${perf.triangles})`);
check(perf.frames > 20, `render loop is running (${perf.frames} frames)`);
check(s.dayNight === "0" && s.nightMix === 0, "starts in daylight");
const backHidden = await page.evaluate(() => getComputedStyle(document.getElementById("back-link")).display === "none");
check(backHidden, 'link to the 2D version is hidden on the title screen');

// Camera cycling keys work even on the title screen.
await page.keyboard.press("c");
await sleep(120);
s = await state();
check(s.cam === 2, "C cycles to the next camera (HIGH)");
await page.keyboard.press("1");
await sleep(100);
s = await state();
check(s.cam === 0 && s.camLabel === "CLOSE", "1 selects the close camera");
await page.keyboard.press("3");
await sleep(100);
s = await state();
check(s.cam === 2, "3 selects the high camera");
await page.keyboard.press("2");
await sleep(100);
s = await state();
check(s.cam === 1, "2 selects the chase camera");
await sleep(1100);
await page.screenshot({ path: path.join(docs, "phase2-title.png") });

// The three views really put the camera in different places.
const camPositions = {};
for (const key of ["1", "2", "3"]) {
  await page.keyboard.press(key);
  await sleep(1300);
  camPositions[key] = await page.evaluate(() => {
    const g = window.__dino3d;
    const p = g.camera.position;
    return { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) };
  });
}
check(
  camPositions["1"].z < camPositions["2"].z && camPositions["3"].y > camPositions["2"].y && camPositions["3"].y > camPositions["1"].y,
  "camera presets: close is nearest, high is highest/farthest",
  JSON.stringify(camPositions)
);
await page.keyboard.press("2");
await sleep(900);

/* ------------------------------------------------------------------ */
/* Running + keyboard controls                                         */
/* ------------------------------------------------------------------ */
console.log("\nPhase 2 controls");
await page.keyboard.press("Space");
await sleep(300);
s = await state();
check(s.state === "running", "Space starts the run");
check(s.distance > 1 && s.speed > 9, `dino runs forward (distance ${round(s.distance, 1)} m, speed ${round(s.speed, 1)} m/s)`);
check(s.audioPlays.includes("button-press.ogg"), "start plays the extracted button-press sound", s.audioPlays.join(","));

// Freeze the obstacle director for the pure control tests (waves are tested by the bot).
const freeze = () =>
  page.evaluate(() => {
    const g = window.__dino3d;
    g.spawner.update = () => {};
    g.obstacles.reset();
    g.nextNightAt = 1e9;
    g.nextMilestone = 1e9;
  });
await freeze();
await page.keyboard.press("2"); // make sure we are on the chase view again
await sleep(900);

// --- jump with ArrowUp ---
await page.keyboard.press("ArrowUp");
await sleep(200);
s = await state();
check(!s.grounded && s.y > 0.3, `ArrowUp jumps (y ${round(s.y, 2)} m in the air)`);
const jumpPlays = s.audioPlays.filter((n) => n === "button-press.ogg").length;
check(jumpPlays >= 2, "jumping plays the jump sound");
await sleep(780);
s = await state();
check(s.grounded && s.y === 0, "the dino lands again after ~0.73 s");
const maxJump = await page.evaluate(async () => {
  const g = window.__dino3d;
  g.player.jump();
  let top = 0;
  const t0 = performance.now();
  while (performance.now() - t0 < 500) {
    top = Math.max(top, g.player.y);
    await new Promise((r) => requestAnimationFrame(r));
  }
  return top;
});
check(maxJump > 2.0 && maxJump < 2.5, `jump apex ~2.26 m clears the large cactus (${round(maxJump, 2)} m)`);
await sleep(450);

// --- jump with W, fast-fall / duck with S ---
await page.keyboard.press("w");
await sleep(160);
s = await state();
check(!s.grounded && s.y > 0.3, `W also jumps (y ${round(s.y, 2)} m)`);
const beforeFall = s.y;
await page.keyboard.down("s");
await sleep(120);
s = await state();
check(s.grounded || s.y < beforeFall - 0.25, "holding S in the air fast-falls / drops the dino quickly");
await sleep(260);
s = await state();
check(s.grounded && s.ducking === true, "holding S on the road ducks");
check(s.hitbox.hy < 0.32, `ducking lowers the hitbox (half height ${round(s.hitbox.hy, 2)} m vs 0.61 standing)`);
await page.keyboard.up("s");
await sleep(350);
s = await state();
check(s.ducking === false && s.hitbox.hy > 0.55, "releasing S stands back up");

// --- lane changes: A / D and arrow keys ---
await page.keyboard.press("a");
await sleep(380);
s = await state();
check(s.lane === 0 && Math.abs(s.x + 2.4) < 0.05, `A moves one road left (lane ${s.lane}, x ${round(s.x, 2)})`);
await page.keyboard.press("a");
await sleep(150);
s = await state();
check(s.lane === 0 && Math.abs(s.x + 2.4) < 0.05, "A at the leftmost road stays there");
await page.keyboard.press("d");
await sleep(380);
s = await state();
check(s.lane === 1 && Math.abs(s.x) < 0.05, "D moves back to the middle road");
await page.keyboard.press("d");
await sleep(380);
s = await state();
check(s.lane === 2 && Math.abs(s.x - 2.4) < 0.05, "D moves to the right road");
await page.keyboard.press("ArrowRight");
await sleep(150);
s = await state();
check(s.lane === 2, "ArrowRight at the rightmost road is clamped");
await page.keyboard.press("ArrowLeft");
await sleep(380);
s = await state();
check(s.lane === 1, "ArrowLeft moves one road left");
// jumping while changing lanes is allowed
await page.keyboard.press("a");
await page.keyboard.press("Space");
await sleep(220);
s = await state();
check(!s.grounded && s.lane === 0, "the dino can jump and change road at the same time");
await sleep(800);
await page.keyboard.press("d");
await sleep(350);

/* ------------------------------------------------------------------ */
/* Score milestone, day/night cycle, pause, mute                       */
/* ------------------------------------------------------------------ */
console.log("\nPhase 2 score, night cycle, pause, mute");
const mile = await page.evaluate(() => {
  const g = window.__dino3d;
  const next = Math.floor(g.distance) + 5;
  g.nextMilestone = next;
  return next;
});
await sleep(700);
s = await state();
check(s.milestone === String(mile) && s.milestoneAge < 1.1, `passing ${mile} points flashes the milestone (${s.milestone})`);
check(s.audioPlays.includes("score-reached.ogg"), "milestone plays the extracted score sound");

await page.evaluate(() => {
  const g = window.__dino3d;
  g.distance = 699.5;
  g.nextNightAt = 700;
  g.nextMilestone = 1e9;
});
await sleep(400);
s = await state();
check(s.distance > 700 && s.nightUntil > 0, `700 m triggers nightfall automatically (nightUntil ${round(s.nightUntil, 1)} s)`);
check(s.nextNightAt === 1400, "the next night is scheduled 700 m later");
await sleep(2200);
s = await state();
check(s.nightMix > 0.95 && s.dayNight === "1", `night fades in (mix ${round(s.nightMix, 2)})`);
check(s.moon > 0.9 && s.stars > 0.6 && s.sun < 0.05, "at night the moon and stars are out and the sun is gone");
await page.evaluate(() => {
  window.__dino3d.nightUntil = 0;
});
await sleep(2200);
s = await state();
check(s.nightMix < 0.05 && s.dayNight === "0" && s.sun > 0.9, "daylight returns when the night ends");
await page.evaluate(() => {
  const g = window.__dino3d;
  g.obstacles.reset();
  g.nextNightAt = 1e9;
  g.nextMilestone = 1e9;
});

// --- pause / resume ---
await page.keyboard.press("p");
await sleep(150);
const pausedA = await state();
await sleep(550);
const pausedB = await state();
check(pausedA.state === "paused" && pausedB.distance === pausedA.distance, "P pauses the simulation (distance frozen)");
await sleep(250);
await page.waitForFunction(() => {
  const g = window.__dino3d;
  return (g.hud.time % 1.2) / 1.2 < 0.5;
});
await page.screenshot({ path: path.join(docs, "phase2-pause.png") });
await page.keyboard.press("p");
await sleep(300);
s = await state();
check(s.state === "running" && s.distance > pausedB.distance, "P resumes the run");

// --- mute ---
const playsBefore = (await state()).audioPlays.length;
await page.keyboard.press("m");
await sleep(120);
s = await state();
check(s.muted === true && s.storedMuted === "1", "M mutes (saved in localStorage)");
await page.keyboard.press("Space"); // jump while muted: must not play
await sleep(250);
await page.evaluate(() => window.__dino3d.player.jump);
const playsWhileMuted = (await state()).audioPlays.length;
check(playsWhileMuted === playsBefore, "no sound is played while muted");
await sleep(650);
await page.keyboard.press("m");
await sleep(120);
s = await state();
check(s.muted === false && s.storedMuted === "0", "M unmutes again");

/* ------------------------------------------------------------------ */
/* Crash, game over, restart, high score                               */
/* ------------------------------------------------------------------ */
console.log("\nPhase 2 crash / game over / high score");
await sleep(400);
await page.evaluate(() => {
  const g = window.__dino3d;
  g.obstacles.reset();
  g.player.duckHeld = false;
  g.player.ducking = false;
  g.obstacles.addCactus(g.player.lane, "large", 1, 0, -2.6);
});
await page.waitForFunction(() => window.__dino3d.state === "crashed", null, { timeout: 5000 });
s = await state();
check(s.state === "crashed", "running into a large cactus crashes the dino");
check(s.finalScore > 0 && s.finalScore === Math.floor(s.finalDistance), `final score frozen at ${s.finalScore} points`);
check(s.newRecord === true && s.highScore === s.finalScore && s.stored === s.finalScore, `new high score saved to localStorage (${s.stored})`);
check(s.particles > 15, `crash throws voxel debris (${s.particles} particles)`);
check(s.shake > 0.3, `crash shakes the camera (shake ${round(s.shake, 2)})`);
check(s.audioPlays.includes("hit.ogg"), "crash plays the extracted hit sound");

// Enter is ignored for a moment, then restarts.
await page.keyboard.press("Enter");
await sleep(80);
s = await state();
check(s.state === "crashed", "Enter does not skip the crash animation immediately");
await sleep(260);
await page.waitForFunction(() => window.__dino3d.crashTime >= 0.8, null, { timeout: 4000 });
await page.waitForFunction(() => (window.__dino3d.hud.time % 1.15) / 1.15 < 0.5);
await page.screenshot({ path: path.join(docs, "phase2-gameover.png") });
const highBeforeRestart = s.highScore;
await page.keyboard.press("Enter");
await sleep(350);
s = await state();
check(s.state === "running" && s.distance < 4, `Enter restarts the run (distance ${round(s.distance, 1)} m)`);
check(s.newRecord === false && s.highScore === highBeforeRestart, `high score survives the restart (${s.highScore})`);
await freeze();

// Pause screen must not leave the dino ducking after resuming.
await page.keyboard.down("s");
await sleep(200);
await page.keyboard.press("p");
await sleep(150);
await page.keyboard.up("s");
await sleep(120);
await page.keyboard.press("p");
await sleep(350);
s = await state();
check(s.state === "running" && s.ducking === false, "ducking does not stick after pause/resume");
await freeze();

// Reload: high score is restored from localStorage.
await page.reload({ waitUntil: "load" });
await page.waitForFunction(() => !!window.__dino3d && window.__dino3d._frames > 5, null, { timeout: 10000 });
await sleep(300);
s = await state();
check(s.state === "title" && s.highScore === highBeforeRestart && s.stored === highBeforeRestart, `high score restored after reload (${s.highScore})`);
check(errors.length === 0, "no console errors, page errors or failed requests", errors.slice(0, 4).join(" | "));
await context.close();

/* ------------------------------------------------------------------ */
/* Autopilot run + gameplay screenshots                                */
/* ------------------------------------------------------------------ */
console.log("\nPhase 2 autopilot run + camera screenshots");
const botCtx2 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const botView = await botCtx2.newPage();
const botViewErrors = [];
watch(botView, botViewErrors);
await botView.goto(url("?bot=1&seed=11"));
await botView.waitForFunction(() => window.__dino3d && window.__dino3d.state === "running", null, { timeout: 10000 });
await botView.waitForFunction(() => window.__dino3d.distance > 68, null, { timeout: 25000 });
const botSnap = () =>
  botView.evaluate(() => {
    const g = window.__dino3d;
    return { state: g.state, distance: g.distance, lane: g.player.lane, obstacles: g.obstacles.list.length, waves: g.spawner.waveCount, cam: g.cameraRig.index, nightMix: g.nightMix, nightUntil: g.nightUntil };
  });
let b = await botSnap();
check(b.state === "running" && b.distance > 68, `autopilot is still alive at ${round(b.distance, 0)} m (${b.waves} waves spawned)`);
check(b.obstacles > 4, `obstacles are present on the road (${b.obstacles} live)`);

await botView.keyboard.press("1");
await sleep(1200);
await botView.screenshot({ path: path.join(docs, "phase2-camera-close.png") });
await botView.keyboard.press("2");
await sleep(1100);
await botView.screenshot({ path: path.join(docs, "phase2-camera-chase.png") });
await botView.keyboard.press("3");
await sleep(1200);
await botView.screenshot({ path: path.join(docs, "phase2-camera-high.png") });
await botView.keyboard.press("2");
await sleep(1000);
b = await botSnap();
check(b.state === "running" && b.cam === 1, "autopilot keeps running while cameras are switched");

// Night-time camera screenshot (forced dusk for the picture).
await botView.evaluate(() => {
  window.__dino3d.forceNight = 1;
});
await botView.waitForFunction(() => window.__dino3d.nightMix > 0.97, null, { timeout: 4000 });
await sleep(400);
await botView.screenshot({ path: path.join(docs, "phase2-night.png") });
b = await botSnap();
check(b.nightMix > 0.97, "forced night turns the whole scene into the night palette");

// Pterodactyl showcase: low (jump), mid (duck) and high (harmless) in the three roads.
const grouped = await botView.evaluate(() => {
  const g = window.__dino3d;
  g.botEnabled = false;
  g.forceNight = 0;
  g.cameraRig.set(1);
  g.startRun();
  g.spawner.update = () => {};
  g.obstacles.reset();
  g.obstacles.addPtero(0, "low", -16);
  g.obstacles.addPtero(1, "mid", -20);
  g.obstacles.addPtero(2, "high", -13);
  g.obstacles.addCactus(0, "large", 1, 1, -24);
  g.obstacles.addCactus(2, "small", 3, 2, -25);
  return g.obstacles.list.map((o) => `${o.kind}:${o.level || o.size}`);
});
check(grouped.length === 5 && grouped.includes("ptero:low") && grouped.includes("ptero:mid") && grouped.includes("ptero:high"), `ptero levels + cactus clusters spawn (${grouped.join(", ")})`);
await sleep(1370);
await botView.screenshot({ path: path.join(docs, "phase2-pteros.png") });
b = await botSnap();
check(b.state === "running", "pterodactyl showcase renders without crashing the game");
// Verify the three ptero levels are where they should be: low can be jumped, mid needs a duck, high is harmless.
const pteroSpec = await botView.evaluate(() => {
  const g = window.__dino3d;
  const list = g.obstacles.list.filter((o) => o.kind === "ptero").map((o) => ({ level: o.level, yMin: +o.yMin.toFixed(2), yMax: +o.yMax.toFixed(2) }));
  return { list, duckTop: 0.58, standTop: 1.22 };
});
const low = pteroSpec.list.find((p) => p.level === "low");
const mid = pteroSpec.list.find((p) => p.level === "mid");
const high = pteroSpec.list.find((p) => p.level === "high");
check(low.yMin < 1.0 && low.yMax > pteroSpec.duckTop, "low ptero hits a ducking dino, so it must be jumped");
check(mid.yMin < pteroSpec.standTop && mid.yMin > pteroSpec.duckTop, "mid ptero hits a standing dino but clears a ducking one");
check(high.yMin > 2.6, "high ptero flies harmlessly overhead");
check(botViewErrors.length === 0, "no errors during the autopilot / showcase page", botViewErrors.slice(0, 4).join(" | "));
await botCtx2.close();

/* ------------------------------------------------------------------ */
/* Autopilot long run (started at the top of the test)                 */
/* ------------------------------------------------------------------ */
console.log("\nPhase 2 autopilot endurance");
const botAge = Date.now() - botStartedAt;
if (botAge < 21000) await sleep(21000 - botAge);
const botFinal = await botPage.evaluate(() => {
  const g = window.__dino3d;
  return { state: g.state, distance: g.distance, speed: g.speed, waves: g.spawner.waveCount, runTime: g.runTime, lane: g.player.lane, nightSeen: g.highScore !== undefined };
});
check(botFinal.state === "running", `autopilot survives a long run (${round(botFinal.runTime, 0)} s, ${round(botFinal.distance, 0)} m, ${botFinal.waves} waves)`);
check(botFinal.distance > 200 && botFinal.waves > 14 && botFinal.speed > 10.5, `speed and difficulty ramp up (${round(botFinal.speed, 1)} m/s after ${round(botFinal.distance, 0)} m)`);
check(botErrors.length === 0, "no errors in the long autopilot run", botErrors.slice(0, 4).join(" | "));
await botContext.close();

/* ------------------------------------------------------------------ */
/* Touch / mobile                                                      */
/* ------------------------------------------------------------------ */
console.log("\nPhase 2 touch controls (390x760, touch enabled)");
const mobileCtx = await browser.newContext({
  viewport: { width: 390, height: 760 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
await mobileCtx.addInitScript(AUDIO_SPY);
const mobile = await mobileCtx.newPage();
const mobileErrors = [];
watch(mobile, mobileErrors);
await mobile.goto(url("?seed=7"));
await mobile.waitForFunction(() => !!window.__dino3d && window.__dino3d._frames > 5, null, { timeout: 10000 });
await sleep(900);
const mstate = () =>
  mobile.evaluate(() => {
    const g = window.__dino3d;
    return {
      state: g.state,
      lane: g.player.lane,
      y: g.player.y,
      grounded: g.player.grounded,
      cam: g.cameraRig.index,
      muted: g.audio.muted,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      isTouch: document.body.classList.contains("is-touch"),
      controlsDisplay: getComputedStyle(document.getElementById("touch-controls")).display,
      canvas: [document.getElementById("game-canvas").width, document.getElementById("game-canvas").height],
      dpr: g.dpr,
    };
  });
let m = await mstate();
check(m.isTouch && m.controlsDisplay === "flex", "coarse pointer shows the on-screen touch buttons");
check(m.overflow <= 0, `no horizontal overflow on a 390 px screen (${m.overflow}px)`);
check(m.canvas[0] === Math.round(390 * 2) && m.canvas[1] === Math.round(760 * 2), `WebGL canvas renders at device resolution (${m.canvas.join("x")})`);
await mobile.screenshot({ path: path.join(docs, "phase2-mobile-title.png") });

await mobile.touchscreen.tap(195, 420);
await sleep(350);
m = await mstate();
check(m.state === "running", "tapping the screen starts the run");
await mobile.evaluate(() => {
  const g = window.__dino3d;
  g.spawner.update = () => {};
  g.obstacles.reset();
  g.nextNightAt = 1e9;
});
await sleep(200);
await mobile.touchscreen.tap(195, 420);
await sleep(200);
m = await mstate();
check(!m.grounded && m.y > 0.25, `tapping jumps (y ${round(m.y, 2)} m)`);
await sleep(800);

// Synthetic swipes (pointer events) drive the same Input code path as real touches.
const swipe = (x0, y0, x1, y1) =>
  mobile.evaluate(
    ([ax, ay, bx, by]) => {
      const app = document.getElementById("app");
      const fire = (type, x, y) =>
        app.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: "touch", clientX: x, clientY: y, bubbles: true }));
      fire("pointerdown", ax, ay);
      fire("pointermove", (ax + bx) / 2, (ay + by) / 2);
      fire("pointermove", bx, by);
      fire("pointerup", bx, by);
    },
    [x0, y0, x1, y1]
  );
await swipe(230, 400, 130, 404);
await sleep(380);
m = await mstate();
check(m.lane === 0, "swiping left moves one road left");
await swipe(150, 400, 250, 398);
await sleep(380);
m = await mstate();
check(m.lane === 1, "swiping right moves back to the middle road");
// swipe up = jump
await swipe(195, 460, 196, 380);
await sleep(200);
m = await mstate();
check(!m.grounded && m.y > 0.25, "swiping up jumps");
await sleep(800);

await mobile.locator('[data-action="camera"]').tap();
await sleep(150);
m = await mstate();
check(m.cam === 2, "CAM touch button cycles the camera");
await mobile.locator('[data-action="pause"]').tap();
await sleep(150);
m = await mstate();
check(m.state === "paused", "II touch button pauses");
await mobile.locator('[data-action="pause"]').tap();
await sleep(200);
m = await mstate();
check(m.state === "running", "II touch button resumes");
await mobile.locator('[data-action="camera"]').tap();
await sleep(700);
await mobile.locator('[data-action="mute"]').tap();
await sleep(120);
m = await mstate();
check(m.muted === true, "SND touch button mutes");
await mobile.locator('[data-action="mute"]').tap();
await sleep(300);
await mobile.screenshot({ path: path.join(docs, "phase2-mobile-run.png") });
check(mobileErrors.length === 0, "no errors on the mobile page", mobileErrors.slice(0, 4).join(" | "));
await mobileCtx.close();

await browser.close();
console.log(failures === 0 ? "\nPhase 2: all checks passed." : `\nPhase 2: ${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
