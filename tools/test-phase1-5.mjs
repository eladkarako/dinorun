#!/usr/bin/env node
/**
 * Phase 1.5 smoke / behaviour test.
 *
 * Opens phase1.5/index.html straight from disk (file://) in headless Chrome and
 * checks the accessible edition end to end:
 *   - static checks (no base64 blobs, real assets, generated header, script order)
 *   - axe-core (WCAG 2.0/2.1/2.2 A + AA + best-practice) scans on the page, with
 *     the settings dialog open, in high-contrast/large-text mode and on mobile
 *   - keyboard play, live-region announcements, milestones, pause / resume
 *   - settings dialog: focus, Escape, Space blocked, focus returns to the game
 *   - speed modes (gentle), toggle-duck, practice mode, audio cues
 *   - key remapping, conflict swap, cancel, reset keys, reset all settings
 *   - crash flow, assertive alert, Enter restart, pause on blur, no auto-resume
 *   - reduce flashing (night never flips), high contrast, large text, reduced motion
 *   - persistence across reload
 *   - phone-sized touch layout with the on-screen Jump / Duck / Pause buttons
 * Saves screenshots to docs/screenshots/phase1.5-*.png.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const phase15 = path.join(root, "phase1.5");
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
const round = (n, digits = 1) => Number(n.toFixed(digits));

/* ------------------------------------------------------------------ */
/* Static checks                                                       */
/* ------------------------------------------------------------------ */
console.log("Phase 1.5 static checks");
const textFiles = ["index.html", "css/style.css", "js/app.js", "js/game.js"];
const DATA_URI = /data:[a-z]+\/[a-z0-9.+-]+;base64,[a-z0-9+/=]{40,}/i;
for (const rel of textFiles) {
  const text = fs.readFileSync(path.join(phase15, rel), "utf8");
  check(!DATA_URI.test(text), `${rel} contains no base64 data URIs`);
}
const htmlText = fs.readFileSync(path.join(phase15, "index.html"), "utf8");
const cssText = fs.readFileSync(path.join(phase15, "css/style.css"), "utf8");
const appText = fs.readFileSync(path.join(phase15, "js/app.js"), "utf8");
const gameText = fs.readFileSync(path.join(phase15, "js/game.js"), "utf8");

check(/<html[^>]*\blang="en"/.test(htmlText), "index.html declares a language");
check(/<meta[^>]*name="viewport"/.test(htmlText), "index.html has a responsive viewport");
check(/class="skip-link" href="#dino-game"/.test(htmlText) || /class="skip-link" href="#game"/.test(htmlText), "skip link is present");
check(htmlText.includes('aria-live="polite"') && htmlText.includes('role="alert"'), "polite + assertive live regions exist");
check(htmlText.includes("<dialog") && appText.includes("showModal"), "settings use a native dialog + showModal");
check(gameText.includes("Phase 1.5") && gameText.includes("dino15Hook"), "game.js is the generated Phase 1.5 build");
check(appText.includes("dino15-settings") && htmlText.indexOf("js/app.js") < htmlText.indexOf("js/game.js"), "app.js loads before game.js (hooks installed first)");
check(cssText.includes("prefers-reduced-motion: reduce"), "CSS honours the OS reduced-motion preference");
check(cssText.includes("forced-colors: active"), "CSS honours forced-colors (Windows High Contrast)");
check(!/\bdata-theme\b/.test(htmlText) && /html\[data-reduced-motion="true"\]/.test(cssText), "display preferences are driven by html data attributes");
check(!htmlText.includes("#9e9e9e"), "no failing low-contrast #9e9e9e text colour");

const refs = [...htmlText.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]).filter((ref) => !ref.startsWith("#"));
check(refs.length >= 5, `index.html references ${refs.length} local files`);
for (const ref of refs) {
  const target = path.resolve(phase15, ref);
  check(fs.existsSync(target) && !/^[a-z]+:/i.test(ref), `referenced file exists locally: ${ref}`);
}
const assets = ["offline-sprite-1x.png", "offline-sprite-2x.png", "favicon.png"];
for (const asset of assets) {
  const a = fs.readFileSync(path.join(phase15, "assets", asset));
  const b = fs.readFileSync(path.join(phase1, "assets", asset));
  check(a.equals(b), `assets/${asset} is a real byte-identical copy of the Phase 1 asset`);
}
const sounds = ["button-press", "hit", "score-reached"].flatMap((base) =>
  [".ogg", ".mp3", ".m4a"].map((ext) => base + ext)
);
for (const sound of sounds) {
  const a = fs.readFileSync(path.join(phase15, "assets", "sounds", sound));
  const b = fs.readFileSync(path.join(phase1, "assets", "sounds", sound));
  const head = a.subarray(0, 4).toString("latin1");
  const valid = sound.endsWith(".ogg")
    ? head === "OggS"
    : sound.endsWith(".mp3")
      ? head.startsWith("ID3") || (a[0] === 0xff && (a[1] & 0xe0) === 0xe0)
      : a.subarray(4, 8).toString("latin1") === "ftyp";
  check(valid && a.equals(b), `assets/sounds/${sound} is a real audio file copied from Phase 1`);
}
for (const base of ["button-press", "hit", "score-reached"]) {
  for (const ext of [".ogg", ".mp3", ".m4a"]) {
    check(gameText.includes(`assets/sounds/${base}${ext}`), `js/game.js lists assets/sounds/${base}${ext} as a source`);
  }
}

/* ------------------------------------------------------------------ */
/* Browser helpers                                                     */
/* ------------------------------------------------------------------ */
const browser = await chromium.launch({ executablePath, headless: true });
const axeSource = fs.readFileSync(path.join(root, "node_modules", "axe-core", "axe.min.js"), "utf8");
const pageErrors = [];
let axeChecks = 0;

async function newPage(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
  const page = await context.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error") pageErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(`pageerror: ${err.message}`));
  page.on("requestfailed", (req) => pageErrors.push(`requestfailed: ${req.url()} (${req.failure()?.errorText})`));
  return { context, page };
}

async function openPage(page) {
  await page.goto(pathToFileURL(path.join(phase15, "index.html")).href, { waitUntil: "load" });
  await page.waitForFunction(() => !!(window.dinoRunner && window.dinoRunner.containerEl && window.__dino15));
  await sleep(120);
}

async function runAxe(page, label) {
  // preload:false avoids axe fetching stylesheets over XHR (blocked on file://).
  await page.evaluate(axeSource);
  const results = await page.evaluate(async () => {
    const opts = {
      preload: false,
      runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"],
    };
    const r = await window.axe.run(document, opts);
    return {
      violations: r.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.length,
        target: v.nodes[0] && v.nodes[0].target.join(" "),
        summary: (v.nodes[0]?.failureSummary || "").split("\n").slice(0, 2).join(" "),
      })),
      passes: r.passes.length,
      incomplete: r.incomplete.map((v) => `${v.id}:${v.nodes.length}`),
    };
  });
  axeChecks++;
  check(
    results.violations.length === 0,
    `axe (${label}): 0 violations (${results.passes} rules passed)`,
    JSON.stringify(results.violations)
  );
  if (results.incomplete.length) console.log(`        note: axe needs review for ${results.incomplete.join(", ")} (${label})`);
  return results;
}

const live = (page) => page.evaluate(() => document.getElementById("sr-live").textContent.trim());
const alertText = (page) => page.evaluate(() => document.getElementById("sr-alert").textContent.trim());
const runnerState = (page) =>
  page.evaluate(() => {
    const r = window.dinoRunner;
    return {
      playing: r.playing,
      paused: r.paused,
      crashed: r.crashed,
      activated: r.activated,
      playingIntro: r.playingIntro,
      jumping: r.tRex.jumping,
      ducking: r.tRex.ducking,
      score: r.distanceMeter.getActualDistance(Math.ceil(r.distanceRan)),
      card: document.getElementById("game-card").dataset.state,
      prompt: document.getElementById("status-text").textContent.replace(/\s+/g, " ").trim(),
    };
  });

/* ------------------------------------------------------------------ */
/* 1. Title, semantics, axe                                            */
/* ------------------------------------------------------------------ */
console.log("\nPhase 1.5 browser checks (file://)");
const main = await newPage();
const page = main.page;
await openPage(page);

const initial = await page.evaluate(() => {
  const r = window.dinoRunner;
  const c = r.containerEl;
  const skip = document.querySelector(".skip-link");
  return {
    canvas: !!document.querySelector("canvas.runner-canvas"),
    role: c.getAttribute("role"),
    roleDesc: c.getAttribute("aria-roledescription"),
    label: c.getAttribute("aria-label"),
    describedBy: c.getAttribute("aria-describedby"),
    keyshortcuts: c.getAttribute("aria-keyshortcuts"),
    tabindex: c.getAttribute("tabindex"),
    id: c.id,
    skipHref: skip.getAttribute("href"),
    skipTarget: skip.getAttribute("href") === "#" + c.id,
    liveRegion: r.a11yStatusEl.getAttribute("aria-hidden"),
    sprites: [r.imageSprite?.complete, r.imageSprite?.naturalWidth],
    card: document.getElementById("game-card").dataset.state,
    prompt: document.getElementById("status-text").textContent.replace(/\s+/g, " ").trim(),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    baselineObstacles: r.horizon.obstacleTypes.map((o) => ({
      minSpeed: o.minSpeed,
      multipleSpeed: o.multipleSpeed,
      minGap: o.minGap,
    })),
    baselineGap: r.horizon.gapCoefficient,
    hook: Object.keys(window.__dino15).sort().join(","),
    statusAriaLive: document.getElementById("status-text").getAttribute("aria-live"),
    settingsSummary: document.getElementById("open-settings").getAttribute("aria-haspopup"),
    instructions: document.getElementById("game-instructions").textContent.replace(/\s+/g, " ").trim().length,
  };
});
check(initial.canvas && initial.sprites[0] === true && initial.sprites[1] > 0, "runner canvas + sprite sheet mounted and loaded");
check(initial.role === "application" && initial.roleDesc === "game", "game surface keeps role=application + aria-roledescription=game");
check(initial.label === "Dino Runner game", `game surface has a clear label ("${initial.label}")`);
check(initial.describedBy === "game-instructions" && initial.instructions > 80, "game surface is described by hidden instructions");
check(initial.keyshortcuts === "Space ArrowUp", `aria-keyshortcuts lists the jump keys (${initial.keyshortcuts})`);
check(initial.tabindex === "0", "game surface is keyboard focusable");
check(initial.skipTarget, "skip link points at the game surface");
check(initial.liveRegion === "true", "runner's own live region is hidden so nothing is announced twice");
check(initial.statusAriaLive === null, "visual status line is not a live region (no double speech)");
check(initial.card === "idle" && /Press\s+Space\s+to play/.test(initial.prompt), `idle prompt: "${initial.prompt}"`);
check(initial.overflow <= 0, `no horizontal overflow on desktop (${initial.overflow}px)`);
check(initial.settingsSummary === "dialog", "Settings button advertises aria-haspopup=dialog");
check(
  initial.baselineObstacles.length >= 3 &&
    initial.baselineObstacles.every((o) => o.multipleSpeed > 0 && o.minGap > 0) &&
    initial.baselineObstacles.some((o) => o.minSpeed > 0),
  `baseline obstacle definitions recorded (${initial.baselineObstacles.map((o) => `${o.multipleSpeed}/${o.minSpeed}/${o.minGap}`).join(", ")})`
);
check(initial.baselineGap === 0.6, `normal mode uses the original gap coefficient (${initial.baselineGap})`);
await page.screenshot({ path: path.join(docs, "phase1.5-title.png") });
await runAxe(page, "title screen");

/* ------------------------------------------------------------------ */
/* 2. Keyboard play: start, jump, duck, live announcements             */
/* ------------------------------------------------------------------ */
console.log("\nKeyboard run + announcements");
await page.keyboard.down("Space");
await sleep(220);
let s = await runnerState(page);
check(s.playing === true && s.jumping === true && s.card === "running", "Space starts the run and jumps");
await page.keyboard.up("Space");
await page.waitForFunction(() => window.dinoRunner.activated && !window.dinoRunner.playingIntro, null, { timeout: 5000 });
await sleep(140);
s = await runnerState(page);
check(s.card === "running" && /^Running/.test(s.prompt), `running state reached: "${s.prompt}"`);
check((await live(page)).startsWith("Game started."), `polite live region announces the start ("${await live(page)}")`);

const pauseBtn = await page.evaluate(() => ({
  disabled: document.getElementById("pause-button").disabled,
  text: document.getElementById("pause-button").textContent,
}));
check(pauseBtn.disabled === false && pauseBtn.text === "Pause", "Pause button is enabled while running");

// Hold ArrowDown to duck, release to stand (default hold mode).
await page.keyboard.down("ArrowDown");
await sleep(180);
check((await runnerState(page)).ducking === true, "holding ArrowDown ducks");
await page.keyboard.up("ArrowDown");
await sleep(140);
check((await runnerState(page)).ducking === false, "releasing ArrowDown stands back up");

// Milestone announcement every 100 points.
await page.evaluate(() => {
  window.dinoRunner.distanceRan = 99.4 / 0.025;
});
await page.waitForFunction(() => document.getElementById("sr-live").textContent.includes("Score 100."), null, { timeout: 3000 });
check((await live(page)).includes("Score 100."), "milestone is announced in the polite live region");
await page.evaluate(() => {
  window.dinoRunner.distanceRan = 0;
});

// P pauses and resumes.
await page.keyboard.press("p");
await sleep(160);
s = await runnerState(page);
check(s.paused === true && s.playing === false && s.card === "paused", "P pauses the run");
check((await live(page)) === "Game paused.", `pause is announced ("${await live(page)}")`);
const pausedBtn = await page.evaluate(() => document.getElementById("pause-button").textContent);
check(pausedBtn === "Resume", "Pause button turns into Resume while paused");
await page.screenshot({ path: path.join(docs, "phase1.5-paused.png") });
await page.keyboard.press("p");
await sleep(160);
s = await runnerState(page);
check(s.paused === false && s.playing === true && (await live(page)) === "Game resumed.", "P resumes the run and announces it");

// Pause button → focus goes back to the game → Space resumes.
await page.click("#pause-button");
await sleep(160);
const afterPauseClick = await page.evaluate(() => ({
  paused: window.dinoRunner.paused,
  active: document.activeElement.id,
}));
check(afterPauseClick.paused === true && afterPauseClick.active === "dino-game", "Pause button pauses and moves focus to the game surface");
await page.keyboard.press("Space");
await sleep(200);
s = await runnerState(page);
check(s.paused === false && s.playing === true, "Space resumes a paused run");

/* ------------------------------------------------------------------ */
/* 3. Settings dialog while running                                    */
/* ------------------------------------------------------------------ */
console.log("\nSettings dialog");
await page.click("#open-settings");
await sleep(220);
const opened = await page.evaluate(() => ({
  open: document.getElementById("settings-dialog").open,
  active: document.activeElement.id,
  paused: window.dinoRunner.paused,
  modal: document.getElementById("settings-dialog").matches(":modal"),
}));
check(opened.open && opened.modal, "Settings opens a modal <dialog>");
check(opened.active === "set-speed", `focus lands on the first setting (${opened.active})`);
check(opened.paused === true, "opening Settings while running pauses the game");
await page.screenshot({ path: path.join(docs, "phase1.5-settings.png") });
await runAxe(page, "settings dialog open");

// Game keys are inert while the dialog is open.
await page.keyboard.press("Space");
await sleep(140);
check((await runnerState(page)).jumping === false && (await page.evaluate(() => window.dinoRunner.paused)) === true, "Space inside the dialog neither jumps nor resumes the game");

// Change settings: gentle speed, toggle duck, practice, reduced motion, buttons, cues, volume.
await page.selectOption("#set-speed", "gentle");
await page.check("#set-practice");
await page.check("#set-reduced-motion");
await page.selectOption("#set-duck", "toggle");
await page.selectOption("#set-buttons", "always");
await page.check("#set-cues");
await page.locator("#set-volume").fill("40");
await page.check("#set-autoresume");
await page.uncheck("#set-autoresume");
await sleep(120);
const changed = await page.evaluate(() => {
  const r = window.dinoRunner;
  return {
    settings: window.__dino15.getSettings(),
    speedMode: r.speedMode,
    speed: r.config.speed,
    maxSpeed: r.config.maxSpeed,
    practiceMode: r.practiceMode,
    gap: r.horizon.gapCoefficient,
    obstacles: r.horizon.obstacleTypes.map((o) => ({ minSpeed: o.minSpeed, multipleSpeed: o.multipleSpeed, minGap: o.minGap })),
    html: { ...document.documentElement.dataset },
    volumeOut: document.getElementById("volume-output").textContent,
    touch: getComputedStyle(document.getElementById("touch-controls")).display,
    saved: JSON.parse(localStorage.getItem("dino15-settings")),
  };
});
check(changed.speedMode === "gentle" && changed.speed === 3.6 && changed.maxSpeed === 7.5, `gentle mode applies a slower speed (${changed.speed} → max ${changed.maxSpeed})`);
check(Math.abs(changed.gap - 0.45) < 1e-9, `gentle mode uses a wider gap coefficient (${changed.gap} → effective ${changed.gap * 2} vs ${initial.baselineGap})`);
check(
  changed.obstacles.every((o, i) => {
    const base = initial.baselineObstacles[i];
    return (
      Math.abs(o.minSpeed - base.minSpeed / 2) < 1e-9 &&
      Math.abs(o.multipleSpeed - base.multipleSpeed / 2) < 1e-9 &&
      Math.abs(o.minGap - base.minGap * 1.5) < 1e-9
    );
  }),
  `gentle mode halves obstacle speeds and widens gaps by 1.5x (${changed.obstacles.map((o) => `${o.multipleSpeed}/${o.minSpeed}/${o.minGap}`).join(", ")})`
);
check(changed.practiceMode === true && changed.html.practice === "true", "practice mode applies to the runner immediately");
check(changed.html.reducedMotion === "true" && changed.html.duck === "toggle" && changed.html.buttons === "always", "display preferences are reflected on <html>");
check(changed.touch === "flex", "on-screen Jump/Duck buttons become visible with 'Always show'");
check(changed.volumeOut === "40%" && changed.settings.volume === 40 && changed.settings.sound === true, "volume slider is reflected in output, settings and storage");
check(changed.settings.cues === true && changed.settings.practice === true && changed.settings.reducedMotion === true && changed.settings.duck === "toggle", "all toggled settings are stored in memory");
check(changed.saved && changed.saved.speed === "gentle" && changed.saved.practice === true, "settings persist to localStorage immediately");
check(changed.settings.autoResume === false, "auto-resume stays off by default");

await page.screenshot({ path: path.join(docs, "phase1.5-settings-open-options.png") });

// Done closes the dialog, returns focus to the game and resumes the run.
await page.click("#close-settings");
await sleep(240);
const closed = await page.evaluate(() => ({
  open: document.getElementById("settings-dialog").open,
  active: document.activeElement.id,
  paused: window.dinoRunner.paused,
  playing: window.dinoRunner.playing,
  live: document.getElementById("sr-live").textContent.trim(),
}));
check(closed.open === false, "Done closes the settings dialog");
check(closed.active === "dino-game", "focus returns to the game surface after closing");
check(closed.paused === false && closed.playing === true, "the run resumes after the dialog closes");
check(closed.live === "Game resumed.", `resume after the dialog is announced ("${closed.live}")`);

/* ------------------------------------------------------------------ */
/* 4. Toggle duck, practice mode, audio cues                           */
/* ------------------------------------------------------------------ */
console.log("\nToggle duck, practice mode, audio cues");
await page.evaluate(() => {
  const h = window.__dino15;
  const orig = h.ignoreCollision;
  window.__ignoredCollisions = 0;
  h.ignoreCollision = (r, o) => {
    const result = orig(r, o);
    if (result) window.__ignoredCollisions++;
    return result;
  };
});

// Toggle duck: press once to duck, press again to stand.
await page.keyboard.press("ArrowDown");
await sleep(140);
check((await runnerState(page)).ducking === true, "toggle duck: ArrowDown ducks");
await sleep(80);
check((await runnerState(page)).ducking === true, "toggle duck: stays ducked after the key is released");
await page.keyboard.press("ArrowDown");
await sleep(140);
check((await runnerState(page)).ducking === false, "toggle duck: second press stands back up");

// Cues + practice mode: wait until the first obstacle has passed through the dino.
let cueSeen = false;
try {
  await page.waitForFunction(() => window.__dino15CueLog.length > 0, null, { timeout: 15000 });
  cueSeen = true;
} catch (error) {
  cueSeen = false;
}
const cueLog = await page.evaluate(() => window.__dino15CueLog);
check(cueSeen && cueLog.length > 0, `obstacle audio cue fired (${cueLog.length} so far)`);
check(cueLog.every((c) => c.cue === "jump" || c.cue === "duck"), `cues are jump / duck instructions (${[...new Set(cueLog.map((c) => `${c.cue}:${c.kind}`))].join(", ")})`);
check(cueLog.some((c) => c.kind.startsWith("cactus")), "ground obstacles cue a jump");
await page.screenshot({ path: path.join(docs, "phase1.5-running.png") });

await page.waitForFunction(() => window.__ignoredCollisions > 0, null, { timeout: 15000 });
const afterPass = await page.evaluate(() => ({
  ignored: window.__ignoredCollisions,
  crashed: window.dinoRunner.crashed,
  playing: window.dinoRunner.playing,
  score: window.dinoRunner.distanceMeter.getActualDistance(Math.ceil(window.dinoRunner.distanceRan)),
  prompt: document.getElementById("status-text").textContent.replace(/\s+/g, " ").trim(),
}));
check(afterPass.ignored > 0 && afterPass.crashed === false && afterPass.playing === true, `practice mode lets obstacles pass through (${afterPass.ignored} collisions ignored, score ${afterPass.score})`);
check(/practice mode/.test(afterPass.prompt), "practice mode is called out in the status line");

/* ------------------------------------------------------------------ */
/* 5. Key remapping                                                    */
/* ------------------------------------------------------------------ */
console.log("\nKey remapping");
await page.click("#open-settings");
await sleep(200);
check(await page.evaluate(() => window.dinoRunner.paused), "re-opening settings pauses the game again");

// Jump → K.
await page.click('[data-remap="jump"]');
await sleep(120);
check((await page.locator('[data-remap="jump"]').textContent()).includes("Press a key"), "remap button switches into capture mode");
check((await live(page)).startsWith("Listening for a new jump key"), `capture is announced ("${await live(page)}")`);
await page.keyboard.press("k");
await sleep(160);
let keys = await page.evaluate(() => ({
  keycodes: window.__dino15Keycodes,
  legend: document.getElementById("legend-jump").textContent,
  binding: document.getElementById("binding-jump").textContent,
  touch: document.getElementById("touch-jump-key").textContent,
  live: document.getElementById("sr-live").textContent,
  command: document.querySelector('[data-remap="jump"]').textContent,
  stored: JSON.parse(localStorage.getItem("dino15-settings")).keys.jump,
}));
check(keys.keycodes.jump.join(",") === "75", `jump is remapped to K in the runner (${keys.keycodes.jump.join(", ")})`);
check(keys.legend === "K" && keys.binding === "K" && keys.touch === "K", `legend, dialog and touch button show K (${keys.legend}/${keys.binding}/${keys.touch})`);
check(keys.live === "Jump key set to K.", `remap is announced ("${keys.live}")`);
check(keys.command === "Change jump key", "remap button returns to its normal label");
check(keys.stored.length === 1 && keys.stored[0].code === "KeyK", "new binding is persisted");

// Pause → K swaps Jump and Pause.
await page.click('[data-remap="pause"]');
await page.keyboard.press("k");
await sleep(160);
keys = await page.evaluate(() => ({
  keycodes: window.__dino15Keycodes,
  legendJump: document.getElementById("legend-jump").textContent,
  legendPause: document.getElementById("legend-pause").textContent,
  live: document.getElementById("sr-live").textContent,
  stored: JSON.parse(localStorage.getItem("dino15-settings")).keys,
}));
check(keys.keycodes.pause.join(",") === "75" && keys.keycodes.jump.join(",") === "80", `conflict on K swaps keys (jump ${keys.keycodes.jump.join("/")} pause ${keys.keycodes.pause.join("/")})`);
check(keys.legendJump === "P" && keys.legendPause === "K", `legend reflects the swap (jump ${keys.legendJump}, pause ${keys.legendPause})`);
check(keys.live === "Pause key set to K. Jump key is now P.", `swap is explained ("${keys.live}")`);
check(keys.stored.jump[0].code === "KeyP" && keys.stored.pause[0].code === "KeyK", "swapped bindings are persisted");

// Escape cancels capture and keeps the old key.
await page.click('[data-remap="duck"]');
await page.keyboard.press("Escape");
await sleep(160);
keys = await page.evaluate(() => ({
  keycodes: window.__dino15Keycodes,
  live: document.getElementById("sr-live").textContent,
  open: document.getElementById("settings-dialog").open,
  command: document.querySelector('[data-remap="duck"]').textContent,
}));
check(keys.keycodes.duck.join(",") === "40" && keys.live === "Duck key unchanged." && keys.open === true, `Escape cancels capture without closing the dialog ("${keys.live}")`);
check(keys.command === "Change duck key", "cancelled capture restores the button label");

// Modifier-only and modifier-combo presses never become bindings.
await page.click('[data-remap="restart"]');
await page.keyboard.down("Shift");
await sleep(80);
check((await page.evaluate(() => window.__dino15Keycodes.restart.join(","))) === "13", "a bare modifier key is ignored during capture");
await page.keyboard.up("Shift");
await page.keyboard.press("Control+a");
await sleep(120);
check((await live(page)).includes("Key combinations can't be used"), `key combos are rejected with an explanation ("${await live(page)}")`);
await page.keyboard.press("r");
await sleep(160);
keys = await page.evaluate(() => ({
  keycodes: window.__dino15Keycodes,
  legend: document.getElementById("legend-restart").textContent,
  live: document.getElementById("sr-live").textContent,
}));
check(keys.keycodes.restart.join(",") === "82" && keys.legend === "R" && keys.live === "Restart key set to R.", "restart key is remapped to R");

// Close the dialog and try the new keys in the live game.
// Clear obstacles first so a random cactus that scrolled up during the remap
// checks cannot crash the dino in the few frames after the run resumes.
await page.evaluate(() => {
  window.dinoRunner.horizon.obstacles.length = 0;
});
await page.keyboard.press("Escape");
await sleep(200);
check((await page.evaluate(() => !window.dinoRunner.paused && document.activeElement.id === "dino-game")), "Escape closes the dialog, resumes and focuses the game");
await page.keyboard.press("Space");
await sleep(160);
check((await runnerState(page)).jumping === false, "old jump key (Space) no longer jumps after remapping");
await page.keyboard.press("p");
await sleep(160);
check((await runnerState(page)).jumping === true, "new jump key (P) jumps in the live game");
await sleep(750);
await page.keyboard.press("k");
await sleep(180);
s = await runnerState(page);
check(s.paused === true && (await live(page)) === "Game paused.", "new pause key (K) pauses the game");
await page.keyboard.press("k");
await sleep(180);
check((await runnerState(page)).paused === false, "new pause key (K) resumes the game");

// Reset keys, then reset everything.
await page.click("#open-settings");
await sleep(180);
await page.click("#reset-keys");
await sleep(150);
keys = await page.evaluate(() => ({
  keycodes: window.__dino15Keycodes,
  legendJump: document.getElementById("legend-jump").textContent,
  legendPause: document.getElementById("legend-pause").textContent,
  legendDuck: document.getElementById("legend-duck").textContent,
  legendRestart: document.getElementById("legend-restart").textContent,
  live: document.getElementById("sr-live").textContent,
  attrs: window.dinoRunner.containerEl.getAttribute("aria-keyshortcuts"),
}));
check(keys.keycodes.jump.join(",") === "32,38" && keys.keycodes.duck.join(",") === "40" && keys.keycodes.pause.join(",") === "80" && keys.keycodes.restart.join(",") === "13", "Reset keys restores all default bindings");
check(keys.legendJump === "Space↑" && keys.legendDuck === "↓" && keys.legendPause === "P" && keys.legendRestart === "Enter", "legend shows the restored default keys");
check(keys.attrs === "Space ArrowUp", "aria-keyshortcuts is refreshed after resetting keys");
check((await live(page)).includes("Keys reset to defaults."), "key reset is announced");

await page.click("#reset-all");
await sleep(200);
const reset = await page.evaluate(() => ({
  settings: window.__dino15.getSettings(),
  speedMode: window.dinoRunner.speedMode,
  speed: window.dinoRunner.config.speed,
  practiceMode: window.dinoRunner.practiceMode,
  gap: window.dinoRunner.horizon.gapCoefficient,
  obstacles: window.dinoRunner.horizon.obstacleTypes.map((o) => ({ minSpeed: o.minSpeed, multipleSpeed: o.multipleSpeed, minGap: o.minGap })),
  html: { ...document.documentElement.dataset },
  live: document.getElementById("sr-live").textContent,
  controlled: document.getElementById("set-speed").value,
  practiceBox: document.getElementById("set-practice").checked,
  volume: document.getElementById("volume-output").textContent,
  touch: getComputedStyle(document.getElementById("touch-controls")).display,
}));
check(
  reset.settings.speed === "normal" && reset.settings.duck === "hold" && reset.settings.practice === false && reset.settings.reducedMotion === false && reset.settings.cues === false,
  "Reset all settings restores every default"
);
check(reset.speedMode === "normal" && reset.speed === 6 && reset.practiceMode === false, `runner returns to normal mode (${reset.speed} px/frame)`);
check(
  reset.gap === initial.baselineGap &&
    reset.obstacles.every((o, i) => {
      const base = initial.baselineObstacles[i];
      return o.minSpeed === base.minSpeed && o.multipleSpeed === base.multipleSpeed && o.minGap === base.minGap;
    }),
  "switching gentle → normal restores the pristine obstacle definitions exactly"
);
check(reset.html.buttons === "auto" && reset.html.largeText === "false" && reset.html.contrast === "normal" && reset.html.reduceFlash === "false", "display data attributes return to defaults");
check(reset.live === "All settings reset to defaults.", "reset all is announced");
check(reset.controlled === "normal" && reset.practiceBox === false && reset.volume === "70%", "form controls reflect the defaults again");
check(reset.touch === "none", "on-screen controls hide again on desktop with 'Auto'");

// Escape closes the dialog; run resumes in normal mode.
// Clear obstacles so this resume check cannot race a random crash.
await page.evaluate(() => {
  window.dinoRunner.horizon.obstacles.length = 0;
});
await page.keyboard.press("Escape");
await sleep(220);
check((await page.evaluate(() => !window.dinoRunner.paused && window.dinoRunner.playing)), "closing the dialog resumes the game");

/* ------------------------------------------------------------------ */
/* 6. Crash, alert, restart, pause on blur                             */
/* ------------------------------------------------------------------ */
console.log("\nCrash flow, blur pause, restart");
await page.waitForFunction(() => window.dinoRunner.crashed === true, null, { timeout: 30000 });
await sleep(420);
const crashed = await page.evaluate(() => ({
  card: document.getElementById("game-card").dataset.state,
  prompt: document.getElementById("status-text").textContent.replace(/\s+/g, " ").trim(),
  alert: document.getElementById("sr-alert").textContent.trim(),
  polite: document.getElementById("sr-live").textContent.trim(),
  restartDisabled: document.getElementById("restart-button").disabled,
  pauseDisabled: document.getElementById("pause-button").disabled,
  newRecord: window.dinoRunner.lastRunNewRecord,
  highScoreShown: window.dinoRunner.distanceMeter.highScore,
}));
check(crashed.card === "crashed" && /^Game over — press Enter/.test(crashed.prompt), `crash state shown: "${crashed.prompt}"`);
check(/^Game over\. Score \d+\. Best \d+\./.test(crashed.alert), `assertive alert announces the crash ("${crashed.alert}")`);
check(crashed.alert.includes("Press Enter to run again."), "alert explains how to restart with the current key");
if (crashed.newRecord) check(crashed.alert.includes("New best score!"), "new best score is included in the alert");
check(crashed.restartDisabled === false && crashed.pauseDisabled === true, "Restart becomes available and Pause is disabled after a crash");
await page.screenshot({ path: path.join(docs, "phase1.5-gameover.png") });

await page.keyboard.press("Enter");
await sleep(260);
s = await runnerState(page);
check(s.crashed === false && s.playing === true && s.score < 30, `Enter restarts the run (score back to ${s.score})`);
check((await live(page)) === "New run started.", `restart is announced ("${await live(page)}")`);
check((await alertText(page)).startsWith("Game over."), "the old alert text stays for screen reader history");

// Blur → auto-pause; focus → stays paused (default), with a hint.
await page.evaluate(() => window.dispatchEvent(new Event("blur")));
await sleep(200);
s = await runnerState(page);
check(s.paused === true && (await live(page)) === "Game paused because this window lost focus.", "losing window focus pauses the run and announces it");
await page.evaluate(() => window.dispatchEvent(new Event("focus")));
await sleep(220);
s = await runnerState(page);
check(s.paused === true && s.playing === false, "regaining focus does NOT auto-resume with the default setting");
check((await live(page)).includes("Still paused. Press P or Space to resume."), `staying paused is explained ("${await live(page)}")`);
await page.keyboard.press("Space");
await sleep(200);
s = await runnerState(page);
check(s.paused === false && s.playing === true && (await live(page)) === "Game resumed.", "Space resumes after a focus pause");

/* ------------------------------------------------------------------ */
/* 7. High contrast, large text, reduce flashing, reduced motion       */
/* ------------------------------------------------------------------ */
console.log("\nDisplay & motion options");
await page.click("#open-settings");
await sleep(200);
await page.check("#set-contrast");
await page.check("#set-reduce-flash");
await page.check("#set-large-text");
await page.check("#set-reduced-motion");
await sleep(140);
await page.click("#close-settings");
await sleep(180);

const display = await page.evaluate(() => {
  const root = document.documentElement;
  const cs = getComputedStyle(root);
  const card = getComputedStyle(document.getElementById("game-card"));
  const body = getComputedStyle(document.body);
  return {
    html: { ...root.dataset },
    ink: cs.getPropertyValue("--ink").trim(),
    cardBorder: card.borderTopColor,
    bodyFont: body.fontSize,
    legendFont: getComputedStyle(document.querySelector(".legend")).fontSize,
  };
});
check(display.html.contrast === "high" && display.html.largeText === "true" && display.html.reduceFlash === "true" && display.html.reducedMotion === "true", "display preferences are set on <html>");
check(display.ink === "#101010" && display.cardBorder === "rgb(107, 107, 107)", `high contrast darkens ink and borders (${display.ink}, ${display.cardBorder})`);
check(display.bodyFont === "19px" && display.legendFont === "16px", `large text scales body + legend type (${display.bodyFont} / ${display.legendFont})`);

// Night cycle with Reduce flashing: class still flips, colours do not.
await page.evaluate(() => {
  const r = window.dinoRunner;
  r.invertTrigger = true;
  r.invert(false);
});
await sleep(180);
const night = await page.evaluate(() => ({
  inverted: document.documentElement.classList.contains("inverted"),
  filter: getComputedStyle(document.documentElement).filter,
  live: document.getElementById("sr-live").textContent.trim(),
}));
check(night.inverted === true, "the game still enters night mode");
check(night.filter === "none", `Reduce flashing keeps the page light despite .inverted (filter: ${night.filter})`);
check(night.live.includes("Night has fallen."), `night is announced and tells the player colours were reversed ("${night.live}")`);
await page.screenshot({ path: path.join(docs, "phase1.5-night-safe.png") });
await page.evaluate(() => window.dinoRunner.invert(true));
await sleep(120);

await page.click("#pause-button");
await sleep(160);
await page.screenshot({ path: path.join(docs, "phase1.5-high-contrast.png") });
await runAxe(page, "high contrast + large text");

// Default mode: night really flips the page (no regression).
await page.click("#open-settings");
await sleep(150);
await page.uncheck("#set-reduce-flash");
await sleep(100);
await page.click("#close-settings");
await sleep(150);
await page.evaluate(() => {
  const r = window.dinoRunner;
  r.invertTrigger = true;
  r.invert(false);
});
await sleep(300);
const nightDefault = await page.evaluate(() => ({
  inverted: document.documentElement.classList.contains("inverted"),
  filter: getComputedStyle(document.documentElement).filter,
}));
check(nightDefault.inverted && /^invert\(/.test(nightDefault.filter), `without Reduce flashing the page still inverts (filter: ${nightDefault.filter})`);
await page.evaluate(() => window.dinoRunner.invert(true));
await sleep(120);

/* ------------------------------------------------------------------ */
/* 8. Persistence + reduced-motion start after reload                  */
/* ------------------------------------------------------------------ */
console.log("\nReload: settings persist, reduced motion skips the intro animation");
await page.click("#open-settings");
await sleep(150);
await page.check("#set-reduce-flash");
await sleep(100);
await page.click("#close-settings");
await sleep(150);
await page.reload({ waitUntil: "load" });
await page.waitForFunction(() => !!(window.dinoRunner && window.dinoRunner.containerEl && window.__dino15));
await sleep(150);
const persisted = await page.evaluate(() => ({
  html: { ...document.documentElement.dataset },
  contrast: document.getElementById("set-contrast").checked,
  largeText: document.getElementById("set-large-text").checked,
  reduceFlash: document.getElementById("set-reduce-flash").checked,
  reducedMotion: document.getElementById("set-reduced-motion").checked,
  speedMode: window.dinoRunner.speedMode,
  overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
}));
check(persisted.html.contrast === "high" && persisted.html.largeText === "true" && persisted.html.reduceFlash === "true" && persisted.html.reducedMotion === "true", "display settings are restored from localStorage after a reload");
check(persisted.contrast && persisted.largeText && persisted.reduceFlash && persisted.reducedMotion, "the settings dialog reflects the stored values");
check(persisted.speedMode === "normal", "gameplay mode is restored to normal after the earlier reset");
check(persisted.overflow <= 0, `large text does not overflow horizontally (${persisted.overflow}px)`);

await page.keyboard.down("Space");
await sleep(60);
await page.keyboard.up("Space");
let sawIntroAnimation = false;
const startPoll = setInterval(async () => {
  try {
    if (await page.evaluate(() => window.dinoRunner.playingIntro)) sawIntroAnimation = true;
  } catch (error) {
    /* page busy */
  }
}, 25);
await page.waitForFunction(() => window.dinoRunner.activated === true, null, { timeout: 4000 });
clearInterval(startPoll);
await sleep(120);
const reducedStart = await page.evaluate(() => ({
  activated: window.dinoRunner.activated,
  playingIntro: window.dinoRunner.playingIntro,
  animation: window.dinoRunner.containerEl.style.webkitAnimation,
  introStyle: !!document.getElementById("runner-intro-keyframes"),
  playing: window.dinoRunner.playing,
  live: document.getElementById("sr-live").textContent.trim(),
  prompt: document.getElementById("status-text").textContent.replace(/\s+/g, " ").trim(),
}));
check(reducedStart.activated && reducedStart.playing && reducedStart.playingIntro === false && !sawIntroAnimation, "Reduce motion skips the width intro animation and starts at once");
check(reducedStart.animation === "" && reducedStart.introStyle === false, "no intro keyframes / animation are injected in reduced-motion mode");
check(reducedStart.live.startsWith("Game started."), `reduced-motion run announces the start ("${reducedStart.live}")`);
check(/^Running/.test(reducedStart.prompt), "run is live after the reduced-motion start");
await page.screenshot({ path: path.join(docs, "phase1.5-accessible-display.png") });
await runAxe(page, "reloaded high contrast + large text + reduced motion");
check(pageErrors.length === 0, "no console errors, page errors or failed requests (file:// session)", pageErrors.join(" | "));
await main.context.close();

/* ------------------------------------------------------------------ */
/* 9. Phone-sized touch layout                                         */
/* ------------------------------------------------------------------ */
console.log("\nMobile touch controls");
const mobile = await newPage({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const mp = mobile.page;
await openPage(mp);
// A fresh context starts with default settings.
const layout = await mp.evaluate(() => {
  const jb = document.getElementById("touch-jump").getBoundingClientRect();
  const db = document.getElementById("touch-duck").getBoundingClientRect();
  return {
    controls: getComputedStyle(document.getElementById("touch-controls")).display,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    canvasWidth: document.querySelector("canvas.runner-canvas").width,
    jumpSize: [jb.width, jb.height],
    duckSize: [db.width, db.height],
    settingsVisible: (() => {
      const r = document.getElementById("open-settings").getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    })(),
  };
});
check(layout.controls === "flex", "Jump/Duck buttons show automatically on a phone-sized screen");
check(layout.overflow <= 0, `no horizontal overflow at 390px (${layout.overflow}px, canvas ${layout.canvasWidth}px)`);
check(layout.jumpSize[1] >= 48 && layout.duckSize[1] >= 48 && layout.jumpSize[0] > 120, `touch targets are large (${Math.round(layout.jumpSize[0])}×${Math.round(layout.jumpSize[1])} / ${Math.round(layout.duckSize[0])}×${Math.round(layout.duckSize[1])})`);
check(layout.settingsVisible, "Settings button is reachable on mobile");
await mp.screenshot({ path: path.join(docs, "phase1.5-mobile.png") });

await mp.tap("#touch-jump");
await sleep(260);
s = await runnerState(mp);
check(s.playing && s.jumping, "tapping Jump starts the run and jumps");
check((await mp.evaluate(() => document.activeElement.id)) === "dino-game", "focus moves to the game after tapping Jump");
await mp.waitForFunction(() => window.dinoRunner.activated && !window.dinoRunner.playingIntro, null, { timeout: 5000 });
await sleep(150);

// Hold Duck with a real touch sequence.
const duckBox = await mp.locator("#touch-duck").boundingBox();
const cdp = await mobile.context.newCDPSession(mp);
await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: duckBox.x + duckBox.width / 2, y: duckBox.y + duckBox.height / 2 }] });
await sleep(220);
const held = await mp.evaluate(() => ({
  ducking: window.dinoRunner.tRex.ducking,
  pressed: document.getElementById("touch-duck").classList.contains("is-pressed"),
}));
check(held.ducking === true && held.pressed === true, "holding the Duck button ducks the dino and shows pressed state");
await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
await sleep(220);
check((await runnerState(mp)).ducking === false, "releasing the Duck button stands the dino up (hold mode)");

await mp.tap("#pause-button");
await sleep(200);
let mm = await mp.evaluate(() => ({
  paused: window.dinoRunner.paused,
  text: document.getElementById("pause-button").textContent,
  live: document.getElementById("sr-live").textContent.trim(),
  active: document.activeElement.id,
}));
check(mm.paused === true && mm.text === "Resume" && mm.live === "Game paused." && mm.active === "dino-game", "tapping Pause pauses the run, updates the label, announces it and focuses the game");
await mp.screenshot({ path: path.join(docs, "phase1.5-mobile-paused.png") });
await mp.tap("#pause-button");
await sleep(220);
mm = await mp.evaluate(() => ({ paused: window.dinoRunner.paused, live: document.getElementById("sr-live").textContent.trim() }));
check(mm.paused === false && mm.live === "Game resumed.", "tapping Resume continues the run");
await runAxe(mp, "mobile layout");
await mobile.context.close();
check(pageErrors.length === 0, "no console errors, page errors or failed requests (incl. mobile)", pageErrors.join(" | "));

await browser.close();

console.log(failures === 0 ? `\nPhase 1.5: all checks passed (${axeChecks} axe scans, 0 violations).` : `\nPhase 1.5: ${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
