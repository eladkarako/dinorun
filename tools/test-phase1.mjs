#!/usr/bin/env node
/**
 * Phase 1 smoke / behaviour test.
 *
 * Opens phase1/index.html straight from disk (file://) in headless Chrome and
 * checks that the ripped runner still behaves like the Chrome original:
 * title screen, jump, duck, crash, game over panel, restart, high score in
 * localStorage and the extracted assets. Saves a few screenshots to docs/.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const phase1 = path.join(root, "phase1");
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

/* ------------------------------------------------------------------ */
/* Static checks: no embedded data left, every asset is a real file    */
/* ------------------------------------------------------------------ */
console.log("Phase 1 static checks");
const textFiles = ["index.html", "css/style.css", "js/game.js", "js/page.js"];
const DATA_URI = /data:[a-z]+\/[a-z0-9.+-]+;base64,[a-z0-9+/=]{40,}/i;
for (const rel of textFiles) {
  const text = fs.readFileSync(path.join(phase1, rel), "utf8");
  check(!DATA_URI.test(text), `${rel} contains no base64 data URIs`);
}
const htmlText = fs.readFileSync(path.join(phase1, "index.html"), "utf8");
const refs = [...htmlText.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
check(refs.length >= 5, `index.html references ${refs.length} local files`);
for (const ref of refs) {
  const target = path.resolve(phase1, ref);
  check(fs.existsSync(target) && !ref.startsWith("http"), `referenced file exists locally: ${ref}`);
}
const soundBases = ["button-press", "hit", "score-reached"];
const soundExts = [".ogg", ".mp3", ".m4a"];
const expectedSounds = soundBases.flatMap((base) => soundExts.map((ext) => base + ext)).sort();
const sounds = fs.readdirSync(path.join(phase1, "assets", "sounds")).sort();
check(sounds.join(",") === expectedSounds.join(","), `extracted sounds + fallbacks: ${sounds.join(", ")}`);
const phase1GameText = fs.readFileSync(path.join(phase1, "js", "game.js"), "utf8");
for (const base of soundBases) {
  for (const ext of soundExts) {
    const sound = base + ext;
    const bytes = fs.readFileSync(path.join(phase1, "assets", "sounds", sound));
    const ok =
      ext === ".ogg"
        ? bytes.subarray(0, 4).toString("latin1") === "OggS"
        : ext === ".mp3"
          ? bytes.subarray(0, 3).toString("latin1") === "ID3" || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
          : bytes.subarray(4, 8).toString("latin1") === "ftyp";
    check(ok, `assets/sounds/${sound} is a real ${ext.slice(1).toUpperCase()} file`);
    check(phase1GameText.includes(`assets/sounds/${sound}`), `js/game.js lists assets/sounds/${sound} as a source`);
  }
}

/* ------------------------------------------------------------------ */
/* Browser checks                                                      */
/* ------------------------------------------------------------------ */
const browser = await chromium.launch({ executablePath, headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await context.newPage();
const consoleErrors = [];
const failedRequests = [];
page.on("console", (msg) => {
  if (msg.type() === "error") consoleErrors.push(msg.text());
});
page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));
page.on("requestfailed", (req) => failedRequests.push(`${req.url()} (${req.failure()?.errorText})`));

const url = pathToFileURL(path.join(phase1, "index.html")).href;
await page.goto(url, { waitUntil: "load" });
await page.waitForTimeout(500);

console.log("\nPhase 1 browser checks (file://)");
const initial = await page.evaluate(() => {
  const r = window.dinoRunner;
  return {
    runner: !!r,
    playing: r?.playing,
    crashed: r?.crashed,
    prompt: document.getElementById("status-text")?.textContent.replace(/\s+/g, " ").trim(),
    card: document.getElementById("game-card")?.dataset.state,
    canvas: !!document.querySelector("canvas.runner-canvas"),
    spritesLoaded: r ? [r.imageSprite?.complete, r.imageSprite?.naturalWidth] : null,
  };
});
check(initial.runner, "window.dinoRunner exists");
check(initial.canvas, "runner canvas was mounted");
check(initial.spritesLoaded?.[0] === true && initial.spritesLoaded?.[1] > 0, "sprite sheet image loaded", JSON.stringify(initial.spritesLoaded));
check(initial.card === "idle" && /Press\s+Space\s+to play/.test(initial.prompt), `idle prompt: "${initial.prompt}"`);
await page.screenshot({ path: path.join(docs, "phase1-title.png") });

// Press and hold Space: starts the game, jumps, intro animation ends.
await page.keyboard.down("Space");
await page.waitForTimeout(280);
const midJump = await page.evaluate(() => {
  const r = window.dinoRunner;
  return { playing: r.playing, jumping: r.tRex.jumping, y: r.tRex.yPos, ground: r.tRex.groundYPos };
});
check(midJump.playing === true, "Space starts the run");
check(midJump.jumping === true && midJump.y < midJump.ground, `Space jumps (y ${midJump.y.toFixed(1)} < ground ${midJump.ground})`);
await page.waitForTimeout(500);
await page.keyboard.up("Space");
await page.waitForTimeout(900);
const running = await page.evaluate(() => {
  const r = window.dinoRunner;
  return {
    introDone: r.playingIntro === false,
    activated: r.activated,
    width: r.containerEl?.style.width,
    distance: r.distanceRan,
    score: r.distanceMeter.getActualDistance(Math.ceil(r.distanceRan)),
    sounds: Object.keys(r.soundFx),
    card: document.getElementById("game-card")?.dataset.state,
    prompt: document.getElementById("status-text")?.textContent.replace(/\s+/g, " ").trim(),
  };
});
check(running.introDone, "intro width animation finished (startGame fired)");
check(running.distance > 0 && running.score >= 0, `distance is ticking (${running.distance.toFixed(1)} px, score ${running.score})`);
check(running.sounds.length === 3, `three sounds registered: ${running.sounds.join(", ")}`);
check(running.card === "running", `prompt switched to running: "${running.prompt}"`);
await page.screenshot({ path: path.join(docs, "phase1-running.png") });

// Ducking with ArrowDown.
await page.keyboard.down("ArrowDown");
await page.waitForTimeout(180);
const ducking = await page.evaluate(() => ({ ducking: window.dinoRunner.tRex.ducking, status: window.dinoRunner.tRex.status }));
check(ducking.ducking === true && ducking.status === 1, "ArrowDown ducks (status DUCKING)");
await page.keyboard.up("ArrowDown");
await page.waitForTimeout(120);
const stoodUp = await page.evaluate(() => window.dinoRunner.tRex.status);
check(stoodUp === 3, "releasing ArrowDown stands back up (status RUNNING)");

// Stop jumping: first cactus must arrive and end the run.
await page.waitForFunction(() => window.dinoRunner.crashed === true, null, { timeout: 20000 });
await page.waitForFunction(
  () => document.getElementById("game-card")?.dataset.state === "crashed",
  null,
  { timeout: 2000 }
);
const crashed = await page.evaluate(() => {
  const r = window.dinoRunner;
  return {
    card: document.getElementById("game-card")?.dataset.state,
    prompt: document.getElementById("status-text")?.textContent.replace(/\s+/g, " ").trim(),
    highScore: r.highestScore, // runner-internal distance units
    highScoreShown: Math.round(r.highestScore * 0.025),
    stored: Number(window.localStorage.getItem("dino-runner-high-score")),
    panel: !!r.gameOverPanel,
    obstacles: r.horizon.obstacles.length,
  };
});
const hiLabel = `HI ${String(crashed.highScoreShown).padStart(5, "0")}`;
check(crashed.card === "crashed", `crash detected, prompt: "${crashed.prompt}"`);
check(crashed.panel, "game over panel exists");
check(crashed.highScore > 0 && crashed.stored === crashed.highScore, `high score saved to localStorage (${crashed.stored} units = ${crashed.highScoreShown} pts)`);
await page.waitForTimeout(450);
await page.screenshot({ path: path.join(docs, "phase1-gameover.png") });

// Enter restarts immediately.
await page.keyboard.press("Enter");
await page.waitForTimeout(600);
const restarted = await page.evaluate(() => {
  const r = window.dinoRunner;
  return {
    crashed: r.crashed,
    playing: r.playing,
    score: r.distanceMeter.getActualDistance(Math.ceil(r.distanceRan)),
    hi: r.distanceMeter.highScore,
    gameOverPanelReset: r.gameOverPanel.currentFrame === 0,
  };
});
check(restarted.crashed === false && restarted.playing === true, "Enter restarts the run");
check(restarted.score > 0 && restarted.score < 20, `score restarted from zero (now ${restarted.score})`);
check(restarted.hi === hiLabel, `HI score still shown (${restarted.hi})`);

// Reload: the high score must come back from localStorage.
await page.reload({ waitUntil: "load" });
await page.waitForTimeout(500);
const reloaded = await page.evaluate(() => ({
  hi: window.dinoRunner.distanceMeter.highScore,
  highest: window.dinoRunner.highestScore,
  stored: Number(window.localStorage.getItem("dino-runner-high-score")),
}));
check(reloaded.highest === crashed.highScore && reloaded.hi === hiLabel, `high score restored after reload (${reloaded.hi})`);
check(reloaded.stored === crashed.highScore, "localStorage keeps the high score across reloads");

check(consoleErrors.length === 0, "no console errors", consoleErrors.join(" | "));
check(failedRequests.length === 0, "no failed requests", failedRequests.join(" | "));

// Small screen sanity: no horizontal overflow.
await page.setViewportSize({ width: 390, height: 760 });
await page.reload({ waitUntil: "load" });
await page.waitForTimeout(400);
const mobile = await page.evaluate(() => ({
  overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  canvasWidth: document.querySelector("canvas.runner-canvas")?.width,
}));
check(mobile.overflow <= 0, `no horizontal overflow at 390px (overflow ${mobile.overflow}px, canvas ${mobile.canvasWidth}px)`);
await page.screenshot({ path: path.join(docs, "phase1-mobile.png") });

await browser.close();

console.log(failures === 0 ? "\nPhase 1: all checks passed." : `\nPhase 1: ${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
