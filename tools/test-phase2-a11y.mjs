#!/usr/bin/env node
/**
 * Phase 2 accessibility test.
 *
 * Opens the rewritten Phase 2 page straight from disk (file://) and checks the
 * accessibility layer end to end without touching the original Phase 2 test:
 *   - static checks (semantics markup, settings module, live regions, dialog)
 *   - axe-core WCAG 2.0/2.1/2.2 A + AA + best-practice scans: title, options
 *     dialog, high-contrast + large-text mode, mobile title + mobile options
 *   - live-region announcements: start, camera, pause, crash (assertive),
 *     restart, milestones, road report, settings changes
 *   - toolbar buttons, focus restore, options dialog pausing/resuming the run
 *   - key remapping: new key, conflict swap, Escape cancel, modifier + F-key
 *     rejection, reset keys, aria-keyshortcuts
 *   - obstacle audio cues (jump / duck tones, panned by road, high pteros
 *     silent), road-report key
 *   - practice mode, gentle speed preset, toggle duck
 *   - reduced motion (no shake, tiny particle burst, instant camera),
 *     reduce flashing (no night cycle), high contrast + colour-blind palette,
 *     HUD text sizes, volume, on-screen button modes
 *   - auto-pause on window blur, staying paused vs auto-resume
 *   - persistence after reload + reset all settings
 *   - mobile layout: axe, fitting options dialog, touch toggle-duck
 * Saves screenshots to docs/screenshots/phase2-settings.png,
 * phase2-high-contrast.png and phase2-mobile-settings.png.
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
console.log("Phase 2 accessibility static checks");
const htmlText = fs.readFileSync(path.join(phase2, "index.html"), "utf8");
const cssText = fs.readFileSync(path.join(phase2, "style.css"), "utf8");
const bundleText = fs.readFileSync(path.join(phase2, "game.js"), "utf8");
const sources = fs.readdirSync(path.join(phase2, "src"));
check(sources.includes("settings.js"), "settings.js module exists");
check(bundleText.includes("dino-run3d-settings") && bundleText.includes("dino-run3d-high-score") && bundleText.includes("dino-run3d-muted"), "bundle keeps the old storage keys and adds dino-run3d-settings");
check(/<dialog[^>]*id="settings-dialog"/.test(htmlText) && /aria-labelledby="settings-title"/.test(htmlText), "native settings dialog with an accessible name");
check(htmlText.includes('id="sr-live"') && htmlText.includes('aria-live="polite"') && htmlText.includes('id="sr-alert"') && htmlText.includes('role="alert"'), "polite live region + assertive alert region");
check(htmlText.includes('id="skip-link"') && htmlText.includes("Skip to the game"), "skip-to-game control is the first focusable element");
check(/id="game-canvas"[\s\S]*?role="application"[\s\S]*?aria-roledescription="game"[\s\S]*?aria-describedby="game-instructions"[\s\S]*?aria-keyshortcuts=/.test(htmlText), "game canvas has application/game semantics, instructions and shortcuts");
check(htmlText.includes('id="game-instructions"') && htmlText.length > 0, "hidden instructions exist");
check(htmlText.includes('id="btn-options"') && htmlText.includes('aria-haspopup="dialog"') && htmlText.includes('aria-controls="settings-dialog"'), "Options button opens the dialog");
check(["set-speed", "set-duck", "set-practice", "set-autopause", "set-autoresume", "set-reduced-motion", "set-contrast", "set-colorblind", "set-reduce-flash", "set-text-size", "set-volume", "set-milestones", "set-cues", "set-buttons", "reset-keys", "reset-all"].every((id) => htmlText.includes(`id="${id}"`)), "all accessibility controls are present in the dialog");
check((htmlText.match(/data-remap="/g) || []).length === 9, "all 9 actions can be remapped");
check(cssText.includes("prefers-reduced-motion: reduce") && cssText.includes("forced-colors: active"), "CSS honours OS reduced-motion and forced-colors");
check(cssText.includes('html[data-contrast="high"]') && cssText.includes('html[data-text-size="xlarge"]'), "CSS drives contrast and text-size preferences");
check(htmlText.includes('href="../index.html"') && htmlText.includes('href="../phase1/index.html"'), "portal + 2D links stay relative");

/* ------------------------------------------------------------------ */
/* Browser helpers                                                     */
/* ------------------------------------------------------------------ */
const url = (query = "") => `${pathToFileURL(path.join(phase2, "index.html")).href}${query}`;
const browser = await chromium.launch({ executablePath, headless: true });
const axeSource = fs.readFileSync(path.join(root, "node_modules", "axe-core", "axe.min.js"), "utf8");
const allErrors = [];
let axeChecks = 0;

function watch(page, errors) {
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console: ${msg.text().slice(0, 240)}`);
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("requestfailed", (req) => errors.push(`requestfailed: ${req.url()} (${req.failure()?.errorText})`));
}

async function openFresh(query = "?seed=7", options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options });
  const page = await context.newPage();
  const errors = [];
  watch(page, errors);
  allErrors.push(errors);
  await page.goto(url(query));
  await page.waitForFunction(() => !!window.__dino3d && window.__dino3d._frames > 5, null, { timeout: 10000 });
  await page.waitForFunction(() => !document.getElementById("loading"), null, { timeout: 4000 });
  await sleep(160);
  return { context, page, errors };
}

async function openOptions(page) {
  await page.locator("#btn-options").click();
  await page.waitForFunction(() => document.getElementById("settings-dialog").open && window.__dino3d.dialogOpen);
  await sleep(120);
}

async function closeOptions(page, how = "done") {
  if (how === "escape") await page.keyboard.press("Escape");
  else await page.locator("#close-settings").click();
  await page.waitForFunction(() => !document.getElementById("settings-dialog").open && !window.__dino3d.dialogOpen, null, { timeout: 3000 });
  await sleep(100);
}

async function runAxe(page, label) {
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
  check(results.violations.length === 0, `axe (${label}): 0 violations (${results.passes} rules passed)`, JSON.stringify(results.violations));
  if (results.incomplete.length) console.log(`        note: axe needs review for ${results.incomplete.join(", ")} (${label})`);
  return results;
}

const gs = (page) =>
  page.evaluate(() => {
    const g = window.__dino3d;
    const active = document.activeElement;
    return {
      state: g.state,
      speed: g.speed,
      maxSpeed: g.preset.maxSpeed,
      accel: g.preset.accel,
      presetLabel: g.preset.label,
      gapScale: g.spawner.gapScale,
      clearTime: g.spawner.clearTime,
      spawnerStart: g.spawner.startSpeed,
      distance: g.distance,
      runTime: g.runTime,
      crashTime: g.crashTime,
      lane: g.player.lane,
      x: g.player.x,
      y: g.player.y,
      grounded: g.player.grounded,
      duckHeld: g.player.duckHeld,
      ducking: g.player.ducking,
      cam: g.cameraRig.index,
      camLabel: g.cameraRig.label,
      muted: g.audio.muted,
      volume: g.audio.volume,
      storedMuted: localStorage.getItem("dino-run3d-muted"),
      settings: JSON.parse(JSON.stringify(g.settings)),
      storedSettings: (() => {
        try {
          return JSON.parse(localStorage.getItem("dino-run3d-settings") || "null");
        } catch {
          return null;
        }
      })(),
      pauseDisabled: document.getElementById("btn-pause").disabled,
      pauseText: document.getElementById("btn-pause").textContent.trim(),
      pauseAria: document.getElementById("btn-pause").getAttribute("aria-label"),
      dialogOpen: g.dialogOpen,
      pausedByDialog: g.pausedByDialog,
      autoPaused: g.autoPaused,
      captureAction: g.captureAction,
      activeTag: active ? active.tagName : "",
      activeId: active ? active.id : "",
      inDialog: !!(active && active.closest && active.closest("#settings-dialog")),
      live: document.getElementById("sr-live").textContent.trim(),
      alert: document.getElementById("sr-alert").textContent.trim(),
      lastAnnouncement: g.lastAnnouncement,
      lastDescription: g.lastDescription,
      cueLog: g.cueLog.map((c) => ({ ...c })),
      cueCount: g.audio.cueCount,
      cameraReduced: g.cameraRig.reducedMotion,
      fxReduced: g.fx.reducedMotion,
      uiScale: g.hud.uiScale,
      hudReduceFlash: g.hud.reduceFlash,
      hudVw: g.hud.vw,
      shake: g.cameraRig.shakeAmount,
      particles: g.fx.particles.length,
      nightMix: g.nightMix,
      nightUntil: g.nightUntil,
      nextNightAt: g.nextNightAt,
      paletteMode: { ...g.palette.mode },
      worldMode: { ...g.world.mode },
      themeInk: g.hud.theme().ink,
      themeAccent: g.hud.theme().accent,
      hasWorldColorChange: g.world.colors.ground.day.getHexString() !== g.world.baseColors.ground.day.getHexString(),
      dataset: { ...document.documentElement.dataset },
      appDataset: { ...document.getElementById("app").dataset },
      shortcuts: document.getElementById("game-canvas").getAttribute("aria-keyshortcuts"),
      htmlFontSize: getComputedStyle(document.documentElement).fontSize,
      touchDisplay: getComputedStyle(document.getElementById("touch-controls")).display,
      backDisplay: getComputedStyle(document.getElementById("back-link")).display,
      portalDisplay: getComputedStyle(document.getElementById("portal-link")).display,
      canvasBox: [document.getElementById("game-canvas").width, document.getElementById("game-canvas").height],
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

async function freezeRun(page) {
  await page.evaluate(() => {
    const g = window.__dino3d;
    g.spawner.update = () => {};
    g.obstacles.reset();
    g.nextNightAt = 1e9;
    g.nextMilestone = 1e9;
  });
}

/* ================================================================== */
/* A. Semantics, axe, toolbar, dialog, focus, announcements, remap     */
/* ================================================================== */
console.log("\nA. Semantics, axe, dialog, focus and remapping (1280x800, file://)");
{
  const { context, page, errors } = await openFresh("?seed=7");
  let s = await gs(page);

  const sem = await page.evaluate(() => {
    const c = document.getElementById("game-canvas");
    const skip = document.getElementById("skip-link");
    const first = document.body.querySelector("button, a, input, select, textarea, [tabindex]");
    const toolbar = document.getElementById("game-toolbar");
    return {
      canvasRole: c.getAttribute("role"),
      canvasRoleDesc: c.getAttribute("aria-roledescription"),
      canvasLabel: c.getAttribute("aria-label"),
      canvasDescribed: c.getAttribute("aria-describedby"),
      canvasTab: c.getAttribute("tabindex"),
      shortcuts: c.getAttribute("aria-keyshortcuts"),
      skipText: skip.textContent.trim(),
      skipIsFirst: first === skip,
      instructions: document.getElementById("game-instructions").textContent.replace(/\s+/g, " ").trim().length,
      liveRole: document.getElementById("sr-live").getAttribute("aria-live"),
      alertRole: document.getElementById("sr-alert").getAttribute("role"),
      toolbarLabel: toolbar.getAttribute("aria-label"),
      toolbarButtons: Array.from(toolbar.querySelectorAll("button")).map((b) => `${b.id}:${b.textContent.trim()}`),
      portalHref: document.getElementById("portal-link").getAttribute("href"),
      portalText: document.getElementById("portal-link").textContent.trim(),
      dialogRole: document.getElementById("settings-dialog").tagName,
      instructionsHtml: document.getElementById("game-instructions").textContent,
    };
  });
  check(sem.canvasRole === "application" && sem.canvasRoleDesc === "game", "game canvas: role=application, aria-roledescription=game");
  check(sem.canvasLabel === "Dino Run 3D game" && sem.canvasDescribed === "game-instructions" && sem.instructions > 300, "canvas is labelled and described by detailed hidden instructions");
  check(sem.canvasTab === "0" && sem.skipIsFirst && sem.skipText === "Skip to the game", "skip-to-game control is first in tab order and canvas is focusable");
  check(sem.shortcuts.includes("Space") && sem.shortcuts.includes("ArrowUp") && / 1 2 3$/.test(sem.shortcuts), `aria-keyshortcuts lists the default controls (${sem.shortcuts})`);
  check(sem.liveRole === "polite" && sem.alertRole === "alert", "polite live region + assertive alert region exist");
  check(sem.toolbarLabel === "Game menu" && sem.toolbarButtons.length === 4, `toolbar exposes 4 labelled buttons (${sem.toolbarButtons.join(", ")})`);
  check(sem.portalHref === "../index.html" && sem.portalText === "ALL PHASES", "ALL PHASES link points back to the portal");
  check(s.backDisplay === "none" && s.pauseDisabled && s.portalDisplay !== "none", "on title: pause disabled, 2D link hidden, ALL PHASES link visible");

  await runAxe(page, "title, normal");

  // Start -> announcements + freeze the world for deterministic checks.
  await page.keyboard.press("Space");
  await sleep(150);
  s = await gs(page);
  check(s.state === "running", "Space starts the run (canvas/body focus, not a form control)");
  check(s.live.includes("Run started") && s.live.includes("Normal speed"), `start is announced in the polite live region ("${s.live}")`);
  check(!s.pauseDisabled && s.pauseText === "Pause" && s.pauseAria === "Pause game", "toolbar Pause button enables while running");
  await freezeRun(page);

  // Camera + pause announcements.
  await page.keyboard.press("c");
  await sleep(110);
  s = await gs(page);
  check(s.cam === 2 && s.live.includes("Camera 3 of 3: High"), `camera changes are announced ("${s.live}")`);
  await page.keyboard.press("2");
  await sleep(110);
  s = await gs(page);
  check(s.cam === 1 && s.live.includes("Camera 2 of 3: Chase"), "direct camera keys are announced too");

  // Toolbar pause button + mouse focus moves to the game, so P works next.
  await page.locator("#btn-pause").click();
  await sleep(110);
  s = await gs(page);
  check(s.state === "paused" && s.pauseText === "Resume" && s.pauseAria === "Resume game", "toolbar Pause button pauses and relabels to Resume");
  check(s.activeId === "game-canvas" && s.live.includes("Paused."), "mouse click on toolbar returns focus to the game and announces Paused");
  await page.locator("#btn-pause").click();
  await sleep(130);
  s = await gs(page);
  check(s.state === "running" && s.pauseText === "Pause", "toolbar Resume resumes the run");

  // Open options while running: pauses, focus moves inside, axe scan, screenshot.
  await openOptions(page);
  s = await gs(page);
  check(s.state === "paused" && s.pausedByDialog && s.inDialog, "opening Options pauses a live run and moves focus into the dialog");
  const focusTarget = await page.evaluate(() => document.activeElement.id || document.activeElement.tagName);
  check(focusTarget === "set-speed", `first focus in the dialog lands on the first setting (${focusTarget})`);
  await runAxe(page, "options dialog, normal");
  await page.screenshot({ path: path.join(docs, "phase2-settings.png") });

  // Escape closes (native dialog), focus returns to the game, run resumes.
  await closeOptions(page, "escape");
  s = await gs(page);
  check(s.state === "running" && s.activeId === "game-canvas", "Escape closes Options, restores focus to the canvas and resumes the run");
  check(s.live.includes("Options closed. Resumed."), `closing Options while paused by it announces the resume ("${s.live}")`);

  // Manual pause + Options: stays paused after closing.
  await page.keyboard.press("p");
  await sleep(90);
  await openOptions(page);
  s = await gs(page);
  check(s.state === "paused" && !s.pausedByDialog, "opening Options while already paused does not mark it as dialog-paused");
  await closeOptions(page);
  s = await gs(page);
  check(s.state === "paused" && !s.live.includes("Resumed."), "closing Options after a manual pause leaves the game paused");
  await page.keyboard.press("p");
  await sleep(110);
  s = await gs(page);
  check(s.state === "running", "P resumes the manually paused run");

  // --- key remapping ---
  await openOptions(page);
  // Escape cancels a capture and must NOT close the dialog.
  await page.locator('[data-remap="camera"]').click();
  await sleep(80);
  s = await gs(page);
  check(s.captureAction === "camera" && s.live.includes("Press the new key for Change camera view"), "clicking Change captures the next key and announces the prompt");
  await page.keyboard.press("Escape");
  await sleep(110);
  s = await gs(page);
  const dialogStillOpen = await page.evaluate(() => document.getElementById("settings-dialog").open);
  check(dialogStillOpen && s.captureAction === null && s.settings.keys.camera[0] === "KeyC", "Escape cancels remap capture without closing the dialog or rebinding");
  check(s.live.includes("Key change cancelled"), "remap cancel is announced");

  // Remap jump -> K.
  await page.locator('[data-remap="jump"]').click();
  await page.keyboard.press("k");
  await sleep(110);
  s = await gs(page);
  const jumpBindingText = await page.locator("#binding-jump").textContent();
  check(s.captureAction === null && s.settings.keys.jump[0] === "KeyK" && s.settings.keys.jump.length === 1, "jump is remapped to K");
  check(jumpBindingText.trim() === "K", `binding list shows the new key (${jumpBindingText.trim()})`);
  check(s.shortcuts.includes("K") && !/\bSpace\b/.test(s.shortcuts), "aria-keyshortcuts updates after remapping");
  check(s.live.includes("Jump / start key changed to K"), `remap is announced ("${s.live}")`);
  check(s.storedSettings && s.storedSettings.keys.jump[0] === "KeyK", "remapped key is saved immediately");

  // Conflict: remap pause -> K; jump must receive pause's old key (P).
  await page.locator('[data-remap="pause"]').click();
  await page.keyboard.press("k");
  await sleep(110);
  s = await gs(page);
  check(s.settings.keys.pause[0] === "KeyK" && s.settings.keys.jump[0] === "KeyP", "conflict swaps keys: pause gets K, jump gets P");
  check(s.live.includes("Pause / resume key changed to K") && s.live.includes("Jump / start now uses P"), `swap is explained ("${s.live}")`);

  // Reject modifier combos and function keys; capture stays active.
  await page.locator('[data-remap="mute"]').click();
  await page.keyboard.press("Control+k");
  await sleep(100);
  s = await gs(page);
  check(s.captureAction === "mute" && s.settings.keys.mute[0] === "KeyM" && s.live.includes("without Ctrl"), "Ctrl+key combos are rejected without ending capture");
  await page.keyboard.press("F5");
  await sleep(100);
  s = await gs(page);
  check(s.captureAction === "mute" && s.settings.keys.mute[0] === "KeyM" && s.live.includes("Function keys"), "F-keys are rejected (and F5 does not reload the page)");
  await page.keyboard.press("u");
  await sleep(110);
  s = await gs(page);
  check(s.settings.keys.mute[0] === "KeyU" && s.captureAction === null, "a plain key is accepted after rejected keys");
  await closeOptions(page);
  s = await gs(page);
  check(s.state === "running", "dialog closes and resumes the run after remapping");

  // Test the remapped keys in play.
  await page.keyboard.press("k");
  await sleep(110);
  s = await gs(page);
  check(s.state === "paused", "remapped pause key K pauses the run");
  await page.keyboard.press("k");
  await sleep(130);
  s = await gs(page);
  check(s.state === "running", "remapped pause key K resumes the run");
  await page.keyboard.press("p");
  await sleep(160);
  s = await gs(page);
  check(!s.grounded && s.y > 0.3, `displaced jump key P jumps (y ${round(s.y, 2)} m)`);
  await sleep(800);
  await page.keyboard.press("u");
  await sleep(120);
  s = await gs(page);
  check(s.muted === true && s.storedMuted === "1" && s.live.includes("Sound muted"), "remapped mute key U mutes and announces it");
  await page.keyboard.press("u");
  await sleep(120);
  s = await gs(page);
  check(s.muted === false && s.live.includes("Sound on"), "remapped mute key U unmutes");

  // Reset keys.
  await openOptions(page);
  await page.locator("#reset-keys").click();
  await sleep(110);
  s = await gs(page);
  check(
    s.settings.keys.jump.join(",") === "Space,ArrowUp,KeyW" &&
      s.settings.keys.pause.join(",") === "KeyP,Escape" &&
      s.settings.keys.camera[0] === "KeyC" &&
      s.settings.keys.mute[0] === "KeyM",
    "Reset keys restores every default binding"
  );
  check(s.live.includes("Keys reset to defaults"), "key reset is announced");
  await closeOptions(page);
  check(errors.length === 0, "no console/page/request errors in section A", errors.slice(0, 4).join(" | "));
  await context.close();
}

/* ================================================================== */
/* B. Announcements, road report, cues, practice, gentle, toggle duck  */
/* ================================================================== */
console.log("\nB. Milestones, road report, audio cues, practice, gentle speed, toggle duck");
{
  const { context, page, errors } = await openFresh("?seed=7");
  await page.keyboard.press("Space");
  await sleep(150);
  await freezeRun(page);
  let s = await gs(page);
  check(s.state === "running", "run started for gameplay accessibility checks");
  check(s.cueLog.length === 0, "cues are off by default (no cue log)");

  // Milestone announcement (default on).
  const mile = await page.evaluate(() => {
    const g = window.__dino3d;
    const next = Math.floor(g.distance) + 5;
    g.nextMilestone = next;
    return next;
  });
  await sleep(750);
  s = await gs(page);
  check(s.lastAnnouncement === `${mile} points.` && s.live === `${mile} points.`, `passing ${mile} points is announced ("${s.live}")`);
  check((await page.evaluate(() => window.__dino3d.hud.milestone.text)) === String(mile), "the visual milestone still fires");

  // Road report (V).
  await page.evaluate(() => {
    const g = window.__dino3d;
    g.nextMilestone = 1e9;
    g.obstacles.reset();
    g.obstacles.addCactus(0, "large", 1, 0, -12);
    g.obstacles.addPtero(1, "mid", -14);
  });
  await page.keyboard.press("v");
  await sleep(110);
  s = await gs(page);
  check(
    s.lastDescription.startsWith("Road report.") &&
      s.live.includes("Left road: large cactus, jump or change road") &&
      s.live.includes("Middle road: pterodactyl, duck or change road") &&
      s.live.includes("Right road: clear"),
    `V announces the road report ("${s.live}")`
  );
  await page.evaluate(() => window.__dino3d.obstacles.reset());

  // Obstacle audio cues through the dialog.
  await openOptions(page);
  await page.locator("#set-cues").check();
  await sleep(110);
  s = await gs(page);
  check(s.settings.cues === true && s.live.includes("Obstacle audio cues on"), "audio cues can be enabled and are announced");
  await closeOptions(page);
  await page.evaluate(() => {
    const g = window.__dino3d;
    g.obstacles.reset();
    g.obstacles.addCactus(0, "large", 1, 0, -11);
    g.obstacles.addPtero(1, "mid", -11);
    g.obstacles.addPtero(2, "low", -11);
    g.obstacles.addPtero(0, "high", -11);
  });
  await sleep(130);
  s = await gs(page);
  await page.evaluate(() => window.__dino3d.obstacles.reset());
  const cactusCue = s.cueLog.find((c) => c.obstacle === "cactus");
  const midCue = s.cueLog.find((c) => c.obstacle === "ptero" && c.level === "mid");
  const lowCue = s.cueLog.find((c) => c.obstacle === "ptero" && c.level === "low");
  const highCue = s.cueLog.find((c) => c.level === "high");
  check(s.cueLog.length === 3 && !highCue, `one cue per dangerous obstacle; the high pterodactyl stays silent (${s.cueLog.length} cues)`);
  check(cactusCue && cactusCue.kind === "jump" && cactusCue.lane === 0 && round(cactusCue.pan) === -0.7, "left-road cactus cues JUMP panned left");
  check(midCue && midCue.kind === "duck" && midCue.lane === 1 && round(midCue.pan) === 0, "middle-road mid pterodactyl cues DUCK centred");
  check(lowCue && lowCue.kind === "jump" && lowCue.lane === 2 && round(lowCue.pan) === 0.7, "right-road low pterodactyl cues JUMP panned right");
  check(s.cueLog.every((c) => c.played === true) && s.cueCount >= 3, `cues play through WebAudio (${s.cueCount} tones created)`);

  // Cues respect mute.
  const cueCountBefore = s.cueLog.length;
  await page.keyboard.press("m");
  await sleep(90);
  await page.evaluate(() => {
    const g = window.__dino3d;
    g.obstacles.reset();
    g.obstacles.addCactus(2, "small", 1, 0, -11);
  });
  await sleep(130);
  await page.evaluate(() => window.__dino3d.obstacles.reset());
  s = await gs(page);
  check(s.cueLog.length === cueCountBefore + 1 && s.cueLog[s.cueLog.length - 1].played === false, "muted cues are not played");
  await page.keyboard.press("m");
  await sleep(90);

  // Practice mode.
  await openOptions(page);
  await page.locator("#set-practice").check();
  await sleep(100);
  s = await gs(page);
  check(s.settings.practice && s.live.includes("Practice mode on"), "practice mode can be enabled and is announced");
  await closeOptions(page);
  await page.evaluate(() => {
    const g = window.__dino3d;
    g.obstacles.reset();
    g.obstacles.addCactus(g.player.lane, "large", 1, 0, -2.6);
  });
  await sleep(750);
  s = await gs(page);
  check(s.state === "running", "in practice mode running through a large cactus does not crash");
  check((await page.evaluate(() => window.__dino3d.lastObstacle)) === null, "practice mode never records a crash obstacle");

  // Turn practice off -> a cactus crashes and the alert region speaks.
  await page.evaluate(() => window.__dino3d.obstacles.reset());
  await openOptions(page);
  await page.locator("#set-practice").uncheck();
  await sleep(100);
  await closeOptions(page);
  await page.evaluate(() => {
    const g = window.__dino3d;
    g.obstacles.reset();
    g.obstacles.addCactus(g.player.lane, "large", 1, 0, -2.6);
  });
  await page.waitForFunction(() => window.__dino3d.state === "crashed", null, { timeout: 4000 });
  await sleep(110);
  s = await gs(page);
  check(s.alert.includes("Crashed at") && s.alert.includes("Press Enter or jump to run again"), `crash is announced assertively in the alert region ("${s.alert}")`);
  check(s.alert.includes("New best score!") && s.pauseDisabled, "crash alert mentions the new best score and disables Pause");
  await page.waitForFunction(() => window.__dino3d.crashTime >= 0.8, null, { timeout: 3000 });

  // Enter restarts; gentle speed + toggle duck.
  await page.keyboard.press("Enter");
  await sleep(130);
  s = await gs(page);
  check(s.state === "running" && s.live.includes("Run restarted"), `Enter restarts and announces it ("${s.live}")`);
  check(s.alert === "", "restart clears the previous assertive alert");

  await freezeRun(page);
  await openOptions(page);
  await page.locator("#set-speed").selectOption("gentle");
  await sleep(110);
  s = await gs(page);
  check(s.presetLabel === "Gentle" && s.gapScale === 1.6 && s.clearTime === 3.4 && s.spawnerStart === 6 && s.maxSpeed === 12.5, "gentle preset configures slower speed, wider gaps and faster clear time");
  check(s.live.includes("Speed set to Gentle"), `speed change is announced ("${s.live}")`);
  await page.locator("#set-duck").selectOption("toggle");
  await sleep(110);
  s = await gs(page);
  check(s.settings.duckMode === "toggle" && s.live.includes("Duck keys now toggle"), `duck mode change is announced ("${s.live}")`);
  await closeOptions(page);
  // Restart through a crash so the new preset's start speed is applied.
  await page.evaluate(() => {
    const g = window.__dino3d;
    g.obstacles.reset();
    g.obstacles.addCactus(g.player.lane, "large", 1, 0, -2.2);
  });
  await page.waitForFunction(() => window.__dino3d.state === "crashed", null, { timeout: 4000 });
  await page.waitForFunction(() => window.__dino3d.crashTime >= 0.8, null, { timeout: 3000 });
  await page.keyboard.press("Enter");
  await sleep(280);
  s = await gs(page);
  check(s.presetLabel === "Gentle" && s.speed >= 6 && s.speed < 7, `gentle run starts at 6 m/s (${round(s.speed, 2)} m/s after ${round(s.runTime, 2)} s)`);
  check(s.clearTime === 3.4 && s.gapScale === 1.6, "spawner keeps the gentle clear time and gap scale after restart");
  await freezeRun(page);
  const capped = await page.evaluate(async () => {
    const g = window.__dino3d;
    g.speed = 40;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return g.speed;
  });
  check(capped <= 12.5 && capped > 6, `gentle run speed is capped at 12.5 m/s (${round(capped, 2)})`);

  // Toggle duck: one press ducks and stays down after keyup, the next stands up.
  await page.keyboard.press("s");
  await sleep(320);
  s = await gs(page);
  const duckedAfterFirst = s.ducking === true && s.grounded;
  await sleep(250);
  s = await gs(page);
  const stayedDucked = s.ducking === true;
  await page.keyboard.press("s");
  await sleep(380);
  s = await gs(page);
  check(duckedAfterFirst && stayedDucked, "toggle duck: pressing S once keeps the dino ducking after release");
  check(s.ducking === false, "toggle duck: pressing S again stands the dino up");

  // Reset all settings from inside the dialog.
  await openOptions(page);
  await page.locator("#reset-all").click();
  await sleep(120);
  s = await gs(page);
  check(
    s.settings.speed === "normal" &&
      s.settings.duckMode === "hold" &&
      s.settings.practice === false &&
      s.settings.cues === false &&
      s.settings.announceMilestones === true &&
      s.settings.volume === 70 &&
      s.settings.keys.jump.join(",") === "Space,ArrowUp,KeyW",
    "Reset all settings restores the defaults"
  );
  check(s.live.includes("All settings reset to defaults"), "reset all is announced");
  await closeOptions(page);
  check(errors.length === 0, "no console/page/request errors in section B", errors.slice(0, 4).join(" | "));
  await context.close();
}

/* ================================================================== */
/* C. Display, motion, reduced flashing, palette, persistence          */
/* ================================================================== */
console.log("\nC. Reduced motion, reduce flashing, high contrast, colour-blind palette, text size, persistence");
{
  const { context, page, errors } = await openFresh("?seed=7");
  let s = await gs(page);

  await openOptions(page);
  await page.locator("#set-contrast").check();
  await page.locator("#set-reduced-motion").check();
  await page.locator("#set-reduce-flash").check();
  await page.locator("#set-text-size").selectOption("large");
  await page.locator("#set-buttons").selectOption("always");
  await page.locator("#set-autoresume").check();
  await page.locator("#set-milestones").uncheck();
  await page.locator("#set-volume").evaluate((el) => {
    el.value = "35";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await sleep(130);
  s = await gs(page);
  check(s.live === "Milestone announcements off." && s.storedSettings.volume === 35, `display option changes are announced and the volume slider saves (${s.live})`);
  check(
    s.dataset.contrast === "high" &&
      s.dataset.reducedMotion === "true" &&
      s.dataset.reduceFlash === "true" &&
      s.dataset.textSize === "large" &&
      s.dataset.buttons === "always" &&
      s.appDataset.contrast === "high",
    "preferences are exposed as data attributes on <html> and #app"
  );
  check(s.cameraReduced && s.fxReduced, "reduced motion reaches the camera rig and particle effects");
  check(s.uiScale === 1.25 && s.htmlFontSize === "18px", `large text scales the HUD (${s.uiScale}) and DOM root (${s.htmlFontSize})`);
  check(s.paletteMode.contrast === true && s.worldMode.contrast === true && s.hasWorldColorChange, "high contrast re-derives the 3D palette and world colours");
  check(s.themeInk === "rgb(0,0,0)" && s.volume === 0.35, `high-contrast HUD ink is pure black and volume is 35% (${s.themeInk}, ${round(s.volume, 2)})`);
  check(s.touchDisplay === "flex" && s.settings.volume === 35 && s.settings.autoResume === true && s.settings.announceMilestones === false, "on-screen buttons always show on desktop; volume/milestones/auto-resume applied");

  await runAxe(page, "options dialog, high contrast + large text");
  await closeOptions(page);
  await runAxe(page, "title, high contrast + large text");
  s = await gs(page);
  check(s.hudReduceFlash === true && s.live.includes("Options closed"), "HUD reduce-flashing follows the setting after closing the dialog");
  await sleep(200);
  await page.screenshot({ path: path.join(docs, "phase2-high-contrast.png") });

  // Colour-blind palette (adds blue/amber HUD accents and transforms 3D colours).
  await openOptions(page);
  await page.locator("#set-colorblind").check();
  await sleep(120);
  s = await gs(page);
  check(s.dataset.colorblind === "true" && s.paletteMode.colorblind === true && s.worldMode.colorblind === true, "colour-blind palette applies to the 3D palette and world");
  check(s.themeAccent === "rgb(11,87,208)", `colour-blind HUD accent switches to blue (${s.themeAccent})`);
  await runAxe(page, "options dialog, high contrast + colour-blind + large text");
  await closeOptions(page);

  // Reduced motion in play: start, instant camera cut, crash without shake/shards.
  await page.keyboard.press("Space");
  await sleep(170);
  await freezeRun(page);
  s = await gs(page);
  check(s.state === "running", "run starts with reduced motion enabled");
  await sleep(350);
  await page.keyboard.press("3");
  await sleep(80);
  const camGap = await page.evaluate(() => {
    const g = window.__dino3d;
    return g.camera.position.distanceTo(g.cameraRig.targetPos);
  });
  s = await gs(page);
  check(s.cam === 2 && camGap < 0.08, `reduced motion cuts to the High camera instantly (gap ${round(camGap, 3)} m)`);
  await page.keyboard.press("2");
  await sleep(80);

  // Reduce flashing: distance passes 700 m but no night is scheduled.
  await page.evaluate(() => {
    const g = window.__dino3d;
    g.distance = 699.5;
    g.nextNightAt = 700;
    g.nextMilestone = 1e9;
  });
  await sleep(650);
  s = await gs(page);
  check(s.distance > 700 && s.nextNightAt === 700 && s.nightUntil === -1 && s.nightMix === 0, "reduce flashing skips the night cycle even past 700 m");
  check(s.appDataset.night === "0", "page stays in the day theme");

  // Crash under reduced motion: no shake, small debris burst.
  await page.evaluate(() => {
    const g = window.__dino3d;
    g.obstacles.reset();
    g.obstacles.addCactus(g.player.lane, "large", 1, 0, -2.4);
  });
  await page.waitForFunction(() => window.__dino3d.state === "crashed", null, { timeout: 4000 });
  await sleep(80);
  s = await gs(page);
  check(s.shake === 0, "reduced motion suppresses the crash camera shake");
  check(s.particles > 0 && s.particles <= 12, `reduced motion limits crash debris (${s.particles} particles instead of 44)`);
  await sleep(700);

  // Persistence across reload.
  await page.reload({ waitUntil: "load" });
  await page.waitForFunction(() => !!window.__dino3d && window.__dino3d._frames > 5, null, { timeout: 10000 });
  await sleep(300);
  s = await gs(page);
  check(
    s.settings.contrast === "high" &&
      s.settings.colorblind === true &&
      s.settings.reducedMotion === true &&
      s.settings.reduceFlash === true &&
      s.settings.textSize === "large" &&
      s.settings.buttons === "always" &&
      s.settings.volume === 35 &&
      s.settings.autoResume === true &&
      s.settings.announceMilestones === false,
    "all accessibility settings survive a reload"
  );
  check(
    s.dataset.contrast === "high" &&
      s.cameraReduced &&
      s.fxReduced &&
      s.uiScale === 1.25 &&
      round(s.volume, 2) === 0.35 &&
      s.touchDisplay === "flex" &&
      s.paletteMode.colorblind === true,
    "persisted settings are re-applied to DOM, HUD, audio, palette and motion systems on boot"
  );
  await sleep(120);

  // Reset all settings clears the stored preferences too.
  await openOptions(page);
  await page.locator("#reset-all").click();
  await sleep(120);
  await closeOptions(page);
  s = await gs(page);
  check(
    s.settings.contrast === "normal" &&
      s.settings.colorblind === false &&
      s.settings.reducedMotion === false &&
      s.settings.reduceFlash === false &&
      s.settings.textSize === "normal" &&
      s.settings.buttons === "auto" &&
      s.settings.volume === 70 &&
      s.settings.announceMilestones === true &&
      s.settings.autoResume === false &&
      s.settings.keys.jump.join(",") === "Space,ArrowUp,KeyW",
    "Reset all settings clears every preference"
  );
  check(
    s.dataset.contrast === "normal" && s.uiScale === 1 && s.touchDisplay === "none" && s.paletteMode.contrast === false && s.storedSettings.contrast === "normal" && s.storedSettings.colorblind === false,
    "reset state is applied and saved (DOM, HUD, palette, storage)"
  );
  check(errors.length === 0, "no console/page/request errors in section C", errors.slice(0, 4).join(" | "));
  await context.close();
}

/* ================================================================== */
/* D. Auto-pause / auto-resume                                         */
/* ================================================================== */
console.log("\nD. Auto-pause on blur and optional auto-resume");
{
  const { context, page, errors } = await openFresh("?seed=7");
  await page.keyboard.press("Space");
  await sleep(150);
  await freezeRun(page);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await sleep(120);
  let s = await gs(page);
  check(s.state === "paused" && s.autoPaused === true, "losing window focus pauses a live run automatically");
  check(s.live.includes("Paused because the window lost focus"), `auto-pause is announced ("${s.live}")`);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await sleep(140);
  s = await gs(page);
  check(s.state === "paused", "by default the game stays paused when focus returns");

  // Enable auto-resume while paused; closing Options must leave it paused.
  await openOptions(page);
  await page.locator("#set-autoresume").check();
  await sleep(100);
  check((await gs(page)).live.includes("Auto-resume on"), "auto-resume toggle is announced");
  await closeOptions(page);
  s = await gs(page);
  check(s.state === "paused" && s.autoPaused === true, "closing Options after enabling auto-resume does not resume an auto-paused run by itself");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await sleep(130);
  s = await gs(page);
  check(s.state === "running" && s.live.includes("Resumed."), "with auto-resume on, returning focus resumes the run and announces it");
  await freezeRun(page);

  // Full cycle: blur pauses, focus resumes.
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await sleep(110);
  const pausedAgain = (await gs(page)).state === "paused";
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await sleep(130);
  s = await gs(page);
  check(pausedAgain && s.state === "running", "auto-pause + auto-resume work repeatedly");

  // Disabling auto-pause leaves the run alone on blur.
  await openOptions(page);
  await page.locator("#set-autopause").uncheck();
  await sleep(90);
  await closeOptions(page);
  await freezeRun(page);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await sleep(130);
  s = await gs(page);
  check(s.state === "running" && s.autoPaused === false, "with auto-pause off, losing focus leaves the run going");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  check(errors.length === 0, "no console/page/request errors in section D", errors.slice(0, 4).join(" | "));
  await context.close();
}

/* ================================================================== */
/* E. Mobile: axe, fitting dialog, touch toggle duck                   */
/* ================================================================== */
console.log("\nE. Mobile accessibility (390x760, touch enabled)");
{
  const mobileCtx = await browser.newContext({
    viewport: { width: 390, height: 760 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await mobileCtx.newPage();
  const errors = [];
  watch(page, errors);
  allErrors.push(errors);
  await page.goto(url("?seed=7"));
  await page.waitForFunction(() => !!window.__dino3d && window.__dino3d._frames > 5, null, { timeout: 10000 });
  await page.waitForFunction(() => !document.getElementById("loading"), null, { timeout: 4000 });
  await sleep(300);
  let s = await gs(page);
  check(s.overflow <= 0 && s.touchDisplay === "flex", "mobile title has no horizontal overflow and shows touch controls");
  check(s.backDisplay === "none" && s.portalDisplay === "none", "mobile hides the desktop-only corner links");
  await runAxe(page, "mobile title");
  await page.screenshot({ path: path.join(docs, "phase2-mobile-title-a11y.png") });

  await page.locator("#btn-options").tap();
  await page.waitForFunction(() => document.getElementById("settings-dialog").open && window.__dino3d.dialogOpen);
  await sleep(150);
  const box = await page.evaluate(() => {
    const d = document.getElementById("settings-dialog");
    const r = d.getBoundingClientRect();
    const body = d.querySelector(".settings-body");
    return {
      left: r.left,
      right: r.right,
      top: r.top,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
      bodyScrollable: body.scrollHeight > body.clientHeight,
      overflowX: body.scrollWidth - body.clientWidth,
      vw: window.innerWidth,
      vh: window.innerHeight,
    };
  });
  check(box.left >= 0 && box.right <= box.vw && box.top >= 0 && box.bottom <= box.vh, `options dialog fits the 390x760 viewport (${Math.round(box.width)}x${Math.round(box.height)})`);
  check(box.bodyScrollable && box.overflowX <= 0, "options dialog scrolls vertically inside the viewport without sideways overflow");
  await runAxe(page, "mobile options dialog");
  await page.screenshot({ path: path.join(docs, "phase2-mobile-settings.png") });

  // Touch toggle-duck.
  await page.locator("#set-duck").selectOption("toggle");
  await sleep(80);
  await page.locator("#close-settings").tap();
  await page.waitForFunction(() => !document.getElementById("settings-dialog").open && !window.__dino3d.dialogOpen, null, { timeout: 3000 });
  await sleep(140);
  await page.touchscreen.tap(195, 420);
  await sleep(300);
  await page.evaluate(() => {
    const g = window.__dino3d;
    g.spawner.update = () => {};
    g.obstacles.reset();
    g.nextNightAt = 1e9;
  });
  await page.locator('[data-action="duck"]').tap();
  await sleep(320);
  s = await gs(page);
  const ducked = s.state === "running" && s.grounded && s.ducking === true;
  await sleep(250);
  const stillDucked = (await gs(page)).ducking === true;
  await page.locator('[data-action="duck"]').tap();
  await sleep(380);
  s = await gs(page);
  check(ducked && stillDucked, "touch DUCK button toggles ducking on and it stays down after the finger lifts");
  check(s.ducking === false, "tapping touch DUCK again stands the dino up");
  check(errors.length === 0, "no console/page/request errors on mobile", errors.slice(0, 4).join(" | "));
  await mobileCtx.close();
}

await browser.close();
const errorCount = allErrors.reduce((n, list) => n + list.length, 0);
console.log(`\nPhase 2 accessibility: ${axeChecks} axe scans, ${errorCount} page error(s).`);
console.log(failures === 0 ? "Phase 2 accessibility: all checks passed." : `Phase 2 accessibility: ${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
