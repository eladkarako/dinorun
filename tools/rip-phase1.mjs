#!/usr/bin/env node
/**
 * Phase 1 ripper.
 *
 * Reads `original.html` (a saved copy of Chrome's "No internet" page with the
 * offline Dino runner embedded) and produces a standalone, dependency-free
 * game under `phase1/`:
 *
 *   - every runtime asset that the game needs (sprite sheets + sounds) is
 *     decoded out of its data: URI and written to `phase1/assets/`
 *   - the game classes are lifted out of the page bundle, patched so they no
 *     longer depend on Chrome internals (loadTimeData, errorPageController,
 *     the <template> of base64 sounds, ...) and written to `phase1/js/game.js`
 *
 * The script is deterministic: re-running it regenerates the same files.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import prettier from "prettier";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const originalPath = path.join(root, "original.html");
const outDir = path.join(root, "phase1");
const html = fs.readFileSync(originalPath, "utf8");
const lines = html.split(/\r?\n/);

/** 1-based line access into original.html (the page is not pretty-printed). */
function line(n) {
  const value = lines[n - 1];
  if (value === undefined) throw new Error(`original.html has no line ${n}`);
  return value;
}

function write(rel, data) {
  const target = path.join(outDir, rel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, data);
  return target;
}

function replaceOnce(source, search, replacement, label) {
  const parts = source.split(search);
  if (parts.length !== 2) {
    throw new Error(
      `Patch "${label}" expected exactly one match, found ${parts.length - 1}. ` +
        `Is original.html the file this script was written for?`
    );
  }
  return parts[0] + replacement + parts[1];
}

/* ------------------------------------------------------------------ */
/* 1. Assets: pull the sprite sheets and sounds out of their data URIs */
/* ------------------------------------------------------------------ */

const assets = [];
const soundNameMap = {
  "offline-sound-press": "button-press.ogg",
  "offline-sound-hit": "hit.ogg",
  "offline-sound-reached": "score-reached.ogg",
};

for (const match of html.matchAll(
  /<img id="offline-resources-(\d)x" src="data:image\/png;base64,([^"]+)"/g
)) {
  const scale = match[1];
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") {
    throw new Error(`offline-resources-${scale}x is not a PNG`);
  }
  const rel = `assets/offline-sprite-${scale}x.png`;
  write(rel, bytes);
  assets.push({ rel, kind: "sprite sheet", bytes: bytes.length, from: `offline-resources-${scale}x` });
}

for (const match of html.matchAll(
  /<audio id="(offline-sound-[a-z]+)" src="data:audio\/mpeg;base64,([^"]+)"/g
)) {
  const id = match[1];
  const bytes = Buffer.from(match[2], "base64");
  // Chrome labels these as audio/mpeg, but the payload is Ogg Vorbis ("OggS").
  if (bytes.subarray(0, 4).toString("latin1") !== "OggS") {
    throw new Error(`${id} is not an Ogg stream`);
  }
  const rel = `assets/sounds/${soundNameMap[id]}`;
  write(rel, bytes);
  assets.push({ rel, kind: "ogg vorbis sound", bytes: bytes.length, from: id });
}

if (assets.length !== 5) {
  throw new Error(`Expected 5 game assets, extracted ${assets.length}`);
}

/* ------------------------------------------------------------------ */
/* 2. Data that used to come from Chrome (strings / a11y labels)      */
/* ------------------------------------------------------------------ */

const rawDataLine = line(1556);
const rawJsonMatch = rawDataLine.match(/var loadTimeDataRaw = (\{.*\});<\/script>/);
if (!rawJsonMatch) throw new Error("Could not find loadTimeDataRaw");
const rawData = JSON.parse(rawJsonMatch[1]);
const standaloneData = {};
for (const [key, value] of Object.entries(rawData)) {
  if (key.startsWith("dinoGame")) standaloneData[key] = value;
}

/* ------------------------------------------------------------------ */
/* 3. Lift the game code out of original.html                         */
/* ------------------------------------------------------------------ */

// The game lives in the second <script> of the page, spread over these lines.
// (Line 1398 is a single huge line holding A11yStrings + Runner + helpers.)
const gameLines = [
  1310, 1314, 1318, 1342, 1346, 1350, 1354, 1358, 1362, 1366, 1370, 1374, 1378, 1382, 1386, 1390,
  1394, 1398,
];
let code = gameLines.map(line).join("\n");

/* ------------------------------------------------------------------ */
/* 4. Patch Chrome-specific bits                                      */
/* ------------------------------------------------------------------ */

// 4a. Sounds: decode base64 Ogg data out of a <template> with WebAudio ->
//     load the extracted .ogg/.mp3/.m4a files with plain HTMLAudioElements,
//     picking the first format the browser reports it can play.
code = replaceOnce(
  code,
  'loadSounds(){if(IS_IOS){return}this.audioContext=new AudioContext;const resourceTemplateElement=document.querySelector(`#${this.config.resourceTemplateId}`);assert(resourceTemplateElement);const resourceTemplate=resourceTemplateElement.content;for(const sound in RunnerSounds){const audioElement=resourceTemplate.querySelector(`#${RunnerSounds[sound]}`);assert(audioElement);let soundSrc=audioElement.src;soundSrc=soundSrc.substr(soundSrc.indexOf(",")+1);const buffer=decodeBase64ToArrayBuffer(soundSrc);this.audioContext.decodeAudioData(buffer,(audioBuffer=>{this.soundFx={...this.soundFx,[sound]:audioBuffer}}))}}',
  `loadSounds() {
    if (this.soundsLoaded || IS_IOS) return;
    this.soundsLoaded = true;
    for (const sound in RunnerSounds) {
      const audio = new Audio(pickSoundSource(SOUND_FILES[RunnerSounds[sound]]));
      audio.preload = "auto";
      this.soundFx[sound] = audio;
    }
  }`,
  "loadSounds"
);

code = replaceOnce(
  code,
  'playSound(soundBuffer){if(soundBuffer){assert(this.audioContext);const sourceNode=this.audioContext.createBufferSource();sourceNode.buffer=soundBuffer;sourceNode.connect(this.audioContext.destination);sourceNode.start(0)}}',
  `playSound(sound) {
    if (!sound) return;
    try {
      const node = sound.cloneNode();
      node.volume = 0.7;
      const played = node.play();
      if (played && typeof played.catch === "function") played.catch(() => {});
    } catch (error) {
      // Audio is best effort: a blocked or missing sound must never break the game.
    }
  }`,
  "playSound"
);

// The base64 decoder is no longer needed once sounds come from files.
code = replaceOnce(
  code,
  'function decodeBase64ToArrayBuffer(base64String){const len=base64String.length/4*3;const str=atob(base64String);const arrayBuffer=new ArrayBuffer(len);const bytes=new Uint8Array(arrayBuffer);for(let i=0;i<len;i++){bytes[i]=str.charCodeAt(i)}return bytes.buffer}',
  "/* decodeBase64ToArrayBuffer() removed: sounds are loaded from assets/sounds/*.{ogg,mp3,m4a} */",
  "decodeBase64ToArrayBuffer"
);

// 4b. High score: Chrome's errorPageController + localStorage -> localStorage only.
code = replaceOnce(
  code,
  "this.distanceMeter=new DistanceMeter(this.canvas,this.spriteDef.textSprite,this.dimensions.width,this);",
  "this.distanceMeter=new DistanceMeter(this.canvas,this.spriteDef.textSprite,this.dimensions.width,this);this.restoreHighScore();",
  "restore high score hook"
);
code = replaceOnce(
  code,
  'saveHighScore(distanceRan,resetScore){assert(this.distanceMeter);this.highestScore=Math.ceil(distanceRan);this.distanceMeter.setHighScore(this.highestScore);if(this.syncHighestScore&&window.errorPageController){if(resetScore){window.errorPageController.resetEasterEggHighScore()}else{window.errorPageController.updateEasterEggHighScore(this.highestScore)}}}',
  `restoreHighScore() {
    let stored = 0;
    try {
      stored = Number(window.localStorage.getItem(HIGH_SCORE_STORAGE_KEY)) || 0;
    } catch (error) {
      // Storage can be unavailable (private mode, file:// quirks, ...): play on.
    }
    this.syncHighestScore = true;
    if (stored > 0) this.initializeHighScore(stored);
  }
  saveHighScore(distanceRan, resetScore) {
    assert(this.distanceMeter);
    this.highestScore = resetScore ? 0 : Math.ceil(distanceRan);
    this.distanceMeter.setHighScore(this.highestScore);
    if (this.syncHighestScore) {
      try {
        window.localStorage.setItem(HIGH_SCORE_STORAGE_KEY, String(this.highestScore));
      } catch (error) {
        // Ignore storage failures, the in-memory high score still works.
      }
    }
  }`,
  "saveHighScore"
);

// 4c. The offline page hides its "no wifi" icon when the game boots. Optional now.
code = replaceOnce(
  code,
  'const iconElement=document.querySelector("."+RunnerClasses.ICON);assert(iconElement);iconElement.style.visibility="hidden";if(this.isArcadeMode())',
  'const iconElement=document.querySelector("."+RunnerClasses.ICON);if(iconElement){iconElement.style.visibility="hidden"}if(this.isArcadeMode())',
  "icon hiding"
);

// 4d. Dark mode: Chrome picked the initial sprite palette from prefers-color-scheme
//     and inverted the page with CSS. Standalone always starts in day mode; the
//     night cycle (every 700 m) still works exactly like in Chrome on a light OS.
code = replaceOnce(
  code,
  'const darkModeMediaQuery=window.matchMedia("(prefers-color-scheme: dark)");this.isDarkMode=darkModeMediaQuery&&darkModeMediaQuery.matches;darkModeMediaQuery.addListener((e=>{this.isDarkMode=e.matches}))',
  "this.isDarkMode=false;",
  "prefers-color-scheme"
);

// 4e. Drop Chrome's "audio cue" / "start slower" mode (it announced obstacles
//     with beeps through window.errorPageController-driven a11y flow).
code = replaceOnce(
  code,
  'handleCanvasKeyPress(e){if(!this.activated&&!this.hasAudioCuesInternal){this.toggleSpeed();this.hasAudioCuesInternal=true;this.generatedSoundFx=new GeneratedSoundFx;this.config.clearTime*=1.2}else if(e instanceof KeyboardEvent&&runnerKeycodes.jump.includes(e.keyCode)){this.onKeyDown(e)}}',
  'handleCanvasKeyPress(e){if(e instanceof KeyboardEvent&&runnerKeycodes.jump.includes(e.keyCode)){this.onKeyDown(e)}}',
  "handleCanvasKeyPress"
);
code = replaceOnce(
  code,
  'showSpeedToggle(e){const isFocusEvent=e&&e.type==="focus";if(this.hasAudioCuesInternal||isFocusEvent){assert(this.slowSpeedCheckboxLabel);this.slowSpeedCheckboxLabel.classList.toggle(HIDDEN_CLASS,isFocusEvent?false:!this.crashed)}}',
  "showSpeedToggle(e){}",
  "showSpeedToggle"
);
code = replaceOnce(
  code,
  'disableSpeedToggle(disable){assert(this.slowSpeedCheckbox);if(disable){this.slowSpeedCheckbox.setAttribute("disabled","disabled")}else{this.slowSpeedCheckbox.removeAttribute("disabled")}}',
  "disableSpeedToggle(disable){}",
  "disableSpeedToggle"
);
code = replaceOnce(
  code,
  "this.outerContainerEl.appendChild(this.slowSpeedCheckboxLabel);",
  "",
  "slow-speed label append"
);

// 4f. The intro width animation injected a rule into document.styleSheets[0].
//     On file:// Chrome may refuse cssRules access for linked stylesheets, so
//     inject a dedicated <style> element instead.
code = replaceOnce(
  code,
  'const styleSheet=document.styleSheets[0];assert(styleSheet);styleSheet.insertRule(keyframes,0);this.containerEl.addEventListener(RunnerEvents.ANIM_END,this.startGame.bind(this));',
  `let introStyleElement=document.getElementById("runner-intro-keyframes");if(!introStyleElement){introStyleElement=document.createElement("style");introStyleElement.id="runner-intro-keyframes";document.head.appendChild(introStyleElement)}introStyleElement.textContent=keyframes;this.containerEl.addEventListener(RunnerEvents.ANIM_END,this.startGame.bind(this));`,
  "intro keyframes"
);

/* ------------------------------------------------------------------ */
/* 5. Wrap everything into one readable, strict-mode IIFE             */
/* ------------------------------------------------------------------ */

const header = `/**
 * Dino Runner - standalone edition (Phase 1)
 * ==========================================
 * GENERATED FILE - do not edit by hand. Run \`npm run rip\` to rebuild it.
 *
 * The game logic below is lifted verbatim from Chrome's offline "No internet"
 * page (original.html, the second inline <script>), then lightly patched so it
 * runs outside of chrome://network-error:
 *
 *   - sprites are real files: assets/offline-sprite-1x.png / -2x.png
 *   - sounds are real files: assets/sounds/*.{ogg,mp3,m4a} (Ogg Vorbis preferred,
 *     MP3 / M4A fallbacks, loaded via <audio>)
 *   - a11y strings come from a small local table instead of loadTimeData
 *   - the high score is stored in localStorage instead of Chrome's error page
 *   - Chrome-only "audio cue / start slower" mode and OS dark-mode detection
 *     are removed
 *
 * Everything else - physics, obstacle generation, hit boxes, scoring, the
 * 700 m night cycle, the 100 point flash, the game over panel, keyboard and
 * touch handling - is the original Chromium runner code, untouched.
 *
 * Original game: Copyright 2014 The Chromium Authors, BSD-3-Clause.
 */
`;

const footer = `
/* ------------------------------------------------------------------ */
/* Standalone bootstrap (not part of the original bundle)             */
/* ------------------------------------------------------------------ */

function initializeDinoRunner() {
  if (loadTimeData.isInitialized()) return;
  loadTimeData.data = STANDALONE_DATA;
  window.dinoRunner = Runner.initializeInstance(".interstitial-wrapper");
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeDinoRunner);
} else {
  initializeDinoRunner();
}
})();
`;

code = `${header}(() => {
"use strict";
${code}

const HIGH_SCORE_STORAGE_KEY = "dino-runner-high-score";

// Sound file table: RunnerSounds id -> candidate sources (relative to index.html),
// in preference order. Ogg Vorbis is tried first; browsers without Ogg support
// fall back to MP3 and then M4A (AAC).
const SOUND_FILES = {
  "offline-sound-press": [
    ["assets/sounds/button-press.ogg", 'audio/ogg; codecs="vorbis"'],
    ["assets/sounds/button-press.mp3", "audio/mpeg"],
    ["assets/sounds/button-press.m4a", "audio/mp4"],
  ],
  "offline-sound-hit": [
    ["assets/sounds/hit.ogg", 'audio/ogg; codecs="vorbis"'],
    ["assets/sounds/hit.mp3", "audio/mpeg"],
    ["assets/sounds/hit.m4a", "audio/mp4"],
  ],
  "offline-sound-reached": [
    ["assets/sounds/score-reached.ogg", 'audio/ogg; codecs="vorbis"'],
    ["assets/sounds/score-reached.mp3", "audio/mpeg"],
    ["assets/sounds/score-reached.m4a", "audio/mp4"],
  ],
};

// Pick the first candidate the browser says it can play. If the browser cannot
// answer (or reports no support at all), prefer MP3, which has the widest
// support, and otherwise fall back to the first source.
function pickSoundSource(candidates) {
  if (!candidates || !candidates.length) return "";
  let probe = null;
  try {
    if (typeof document !== "undefined") probe = document.createElement("audio");
  } catch (error) {
    probe = null;
  }
  if (probe && typeof probe.canPlayType === "function") {
    for (const [src, type] of candidates) {
      let support = "";
      try {
        support = probe.canPlayType(type);
      } catch (error) {
        support = "";
      }
      if (support === "probably" || support === "maybe") return src;
    }
  }
  const mp3 = candidates.find(([src]) => /\.mp3$/i.test(src));
  return (mp3 || candidates[0])[0];
}

// Only the game strings are needed; the error page copy is dropped.
const STANDALONE_DATA = ${JSON.stringify(standaloneData, null, 2)};
${footer}`;

const formatted = await prettier.format(code, { parser: "babel", printWidth: 100 });
write("js/game.js", formatted);

/* ------------------------------------------------------------------ */
/* 6. Report                                                          */
/* ------------------------------------------------------------------ */

console.log("Phase 1 extracted from original.html:");
for (const asset of assets) {
  console.log(`  ${asset.rel.padEnd(40)} ${String(asset.bytes).padStart(6)} bytes  <- ${asset.from} (${asset.kind})`);
}
console.log(`  js/game.js${" ".repeat(31)}${String(Buffer.byteLength(formatted)).padStart(6)} bytes  (formatted with prettier)`);
