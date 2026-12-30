#!/usr/bin/env node
/**
 * Phase 1.5 builder.
 *
 * Phase 1.5 is "phase 1 with deep accessibility fixes and rewrites". It keeps the
 * exact Chrome runner code, look and feel of phase 1 as its base, and layers an
 * accessibility application around it (phase1.5/index.html, css/style.css,
 * js/app.js). This script produces the generated pieces:
 *
 *   - phase1.5/js/game.js  patched copy of phase1/js/game.js:
 *       * key codes exposed (window.__dino15Keycodes) so they can be remapped
 *       * game keys never fire while a form control / button / dialog is focused
 *       * toggle-duck mode, in-air un-duck when jumping, clean pause/resume
 *       * reversible speed modes: normal / slow / gentle
 *       * practice mode (collision hook), obstacle cue hook, game event hooks
 *       * reduced-motion intro (no width animation needed to start)
 *       * sound volume / mute hook
 *       * auto-pause that never resumes a manually paused run
 *   - phase1.5/assets/     copy of phase1/assets (sprites + Ogg/MP3/M4A sounds)
 *
 * Source of truth for the runner logic stays phase1/js/game.js (which in turn is
 * generated from original.html by tools/rip-phase1.mjs). Run `npm run build:1.5`.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import prettier from "prettier";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const phase1 = path.join(root, "phase1");
const outDir = path.join(root, "phase1.5");

let code = fs.readFileSync(path.join(phase1, "js", "game.js"), "utf8");

function replaceOnce(source, search, replacement, label) {
  const parts = source.split(search);
  if (parts.length !== 2) {
    throw new Error(
      `Phase 1.5 patch "${label}" expected exactly one match, found ${parts.length - 1}. ` +
        `Did phase1/js/game.js change? Re-run \`npm run rip\` first.`
    );
  }
  return parts[0] + replacement + parts[1];
}

/* ------------------------------------------------------------------ */
/* 1. Header                                                           */
/* ------------------------------------------------------------------ */

const iifeStart = code.indexOf("(() => {");
if (iifeStart < 0) throw new Error("Could not find the IIFE start in phase1/js/game.js");
const header = `/**
 * Dino Runner - accessible edition (Phase 1.5)
 * ============================================
 * GENERATED FILE - do not edit by hand. Run \`npm run build:1.5\` to rebuild it.
 *
 * Built from phase1/js/game.js (the Chrome offline runner). Everything that
 * makes it a game - physics, obstacle generation, hit boxes, scoring, sprites,
 * the 700 point night cycle, the game over panel - is unchanged Chromium code.
 * The patches below only open hooks for the accessibility layer in js/app.js:
 *
 *   - window.__dino15Keycodes: the live key code table (key remapping)
 *   - window.__dino15: hooks for events, practice mode, obstacle cues, audio,
 *     toggle-duck, reduced motion and input blocking while UI controls are used
 *   - pause()/resume()/pressJump()/setDuckHeld()/resetRun()/setSpeedMode()
 *     methods for the on-screen buttons, the settings dialog and shortcuts
 *   - reversible slow / gentle speed modes
 *
 * Original game: Copyright 2014 The Chromium Authors, BSD-3-Clause.
 */
`;
code = header + code.slice(iifeStart);

/* ------------------------------------------------------------------ */
/* 2. Key codes + hooks                                                */
/* ------------------------------------------------------------------ */

code = replaceOnce(
  code,
  '  const runnerKeycodes = { jump: [38, 32], duck: [40], restart: [13] };',
  `  const runnerKeycodes = { jump: [38, 32], duck: [40], restart: [13], pause: [80] };
  // Phase 1.5: the accessibility layer (js/app.js) remaps these arrays at runtime.
  window.__dino15Keycodes = runnerKeycodes;`,
  "runnerKeycodes"
);

code = replaceOnce(
  code,
  '  const HIGH_SCORE_STORAGE_KEY = "dino-runner-high-score";',
  `  /* ------------------------------------------------------------------ */
  /* Phase 1.5 accessibility hooks (installed by js/app.js)             */
  /* ------------------------------------------------------------------ */

  function dino15Hook() {
    return window.__dino15 || null;
  }

  function notifyGame(type, detail) {
    const hook = dino15Hook();
    if (hook && typeof hook.onGameEvent === "function") {
      try {
        hook.onGameEvent(type, detail || {});
      } catch (error) {
        // Accessibility hooks must never break the game.
      }
    }
  }

  function shouldIgnoreGameKey(event) {
    const hook = dino15Hook();
    if (hook && typeof hook.shouldIgnoreKey === "function") {
      try {
        if (hook.shouldIgnoreKey(event)) return true;
      } catch (error) {
        // Fall through to the built-in guard.
      }
    }
    const target = event && event.target;
    if (target && target !== document && target !== window) {
      const tagName = target.tagName;
      if (
        tagName === "INPUT" ||
        tagName === "SELECT" ||
        tagName === "TEXTAREA" ||
        tagName === "A" ||
        target.isContentEditable
      ) {
        return true;
      }
      // A focused button keeps its native Space / Enter activation; other game
      // keys (arrows, remapped keys) still reach the runner.
      if (tagName === "BUTTON" && (event.keyCode === 13 || event.keyCode === 32)) {
        return true;
      }
    }
    return false;
  }

  function isToggleDuck() {
    const hook = dino15Hook();
    return !!(hook && typeof hook.isToggleDuck === "function" && hook.isToggleDuck());
  }

  const HIGH_SCORE_STORAGE_KEY = "dino-runner-high-score";`,
  "hooks"
);

/* ------------------------------------------------------------------ */
/* 3. Speed modes (normal / slow / gentle)                             */
/* ------------------------------------------------------------------ */

code = replaceOnce(
  code,
  `  const slowModeConfig = {
    acceleration: 5e-4,
    audiocueProximityThreshold: 170,
    audiocueProximityThresholdMobileA11y: 220,
    gapCoefficient: 0.3,
    invertDistance: 350,
    maxSpeed: 9,
    mobileSpeedCoefficient: 1.5,
    speed: 4.2,
  };`,
  `  const slowModeConfig = {
    acceleration: 5e-4,
    audiocueProximityThreshold: 170,
    audiocueProximityThresholdMobileA11y: 220,
    gapCoefficient: 0.3,
    invertDistance: 350,
    maxSpeed: 9,
    mobileSpeedCoefficient: 1.5,
    speed: 4.2,
  };
  // Phase 1.5: an extra-gentle speed mode for new players and motor accessibility.
  const gentleModeConfig = {
    acceleration: 3e-4,
    audiocueProximityThreshold: 140,
    audiocueProximityThresholdMobileA11y: 190,
    // Effective gap coefficient is doubled while slowdown is on, so 0.45
    // gives obstacles 1.5x wider gaps than "slow" on top of the 1.5x minGap.
    gapCoefficient: 0.45,
    invertDistance: 350,
    maxSpeed: 7.5,
    mobileSpeedCoefficient: 1.6,
    speed: 3.6,
  };`,
  "slowModeConfig + gentleModeConfig"
);

/* ------------------------------------------------------------------ */
/* 4. Horizon: clone obstacle types, reversible slow-mode adjustment   */
/* ------------------------------------------------------------------ */

code = replaceOnce(
  code,
  `      this.cloudSpeed = this.config.BG_CLOUD_SPEED;
      this.obstacleTypes = spriteDefinitionByType.original.obstacles;
      this.addCloud();`,
  `      this.cloudSpeed = this.config.BG_CLOUD_SPEED;
      // Phase 1.5: clone the obstacle types so speed modes can be switched back and forth.
      this.obstacleTypes = spriteDefinitionByType.original.obstacles.map((type) =>
        Object.assign({}, type, { yPos: Array.isArray(type.yPos) ? type.yPos.slice() : type.yPos }),
      );
      this.addCloud();`,
  "Horizon clone obstacle types"
);

code = replaceOnce(
  code,
  `    adjustObstacleSpeed() {
      for (let i = 0; i < this.obstacleTypes.length; i++) {
        if (this.resourceProvider.hasSlowdown) {
          this.obstacleTypes[i].multipleSpeed = this.obstacleTypes[i].multipleSpeed / 2;
          this.obstacleTypes[i].minGap *= 1.5;
          this.obstacleTypes[i].minSpeed = this.obstacleTypes[i].minSpeed / 2;
          const obstacleYpos = this.obstacleTypes[i].yPos;
          if (Array.isArray(obstacleYpos) && obstacleYpos.length > 1) {
            this.obstacleTypes[i].yPos = obstacleYpos[0];
          }
        }
      }
    }`,
  `    adjustObstacleSpeed() {
      // Phase 1.5: always recompute from the pristine definitions, so switching
      // normal -> slow -> normal is lossless (Chrome's version divided in place).
      const baseTypes = spriteDefinitionByType.original.obstacles;
      for (let i = 0; i < this.obstacleTypes.length; i++) {
        const baseType = baseTypes[i];
        const type = this.obstacleTypes[i];
        if (!baseType) continue;
        type.multipleSpeed = baseType.multipleSpeed;
        type.minGap = baseType.minGap;
        type.minSpeed = baseType.minSpeed;
        type.yPos = Array.isArray(baseType.yPos) ? baseType.yPos.slice() : baseType.yPos;
        if (this.resourceProvider.hasSlowdown) {
          type.multipleSpeed = type.multipleSpeed / 2;
          type.minGap *= 1.5;
          type.minSpeed = type.minSpeed / 2;
          if (Array.isArray(type.yPos) && type.yPos.length > 1) {
            type.yPos = type.yPos[0];
          }
        }
      }
    }`,
  "Horizon.adjustObstacleSpeed"
);

/* ------------------------------------------------------------------ */
/* 5. Runner fields, init, reduced-motion intro, startGame notify      */
/* ------------------------------------------------------------------ */

code = replaceOnce(
  code,
  `    hasSlowdownInternal = false;
    hasAudioCuesInternal = false;`,
  `    hasSlowdownInternal = false;
    hasAudioCuesInternal = false;
    // Phase 1.5 state
    ignoredKeys = new Set();
    manualPause = false;
    autoPaused = false;
    speedMode = "normal";
    lastRunNewRecord = false;`,
  "Runner fields"
);

code = replaceOnce(
  code,
  `      this.a11yStatusEl.setAttribute("aria-live", "assertive");
      this.a11yStatusEl.textContent = "";`,
  `      this.a11yStatusEl.setAttribute("aria-live", "assertive");
      // Phase 1.5: the page's own live regions announce events instead.
      this.a11yStatusEl.setAttribute("aria-hidden", "true");
      this.a11yStatusEl.textContent = "";`,
  "a11yStatusEl hidden"
);

code = replaceOnce(
  code,
  `    playIntro() {
      if (!this.activated && !this.crashed) {
        assert(this.tRex);
        assert(this.containerEl);
        this.playingIntro = true;
        this.tRex.playingIntro = true;
        const keyframes =
          "@-webkit-keyframes intro { " +
          "from { width:" +
          this.tRex.config.width +
          "px }" +
          "to { width: " +
          this.dimensions.width +
          "px }" +
          "}";
        let introStyleElement = document.getElementById("runner-intro-keyframes");
        if (!introStyleElement) {
          introStyleElement = document.createElement("style");
          introStyleElement.id = "runner-intro-keyframes";
          document.head.appendChild(introStyleElement);
        }
        introStyleElement.textContent = keyframes;
        this.containerEl.addEventListener(RunnerEvents.ANIM_END, this.startGame.bind(this));
        this.containerEl.style.webkitAnimation = "intro .4s ease-out 1 both";
        this.containerEl.style.width = this.dimensions.width + "px";
        this.setPlayStatus(true);
        this.activated = true;
      } else if (this.crashed) {
        this.restart();
      }
    }`,
  `    playIntro() {
      if (!this.activated && !this.crashed) {
        assert(this.tRex);
        assert(this.containerEl);
        this.playingIntro = true;
        this.tRex.playingIntro = true;
        const reducedMotion = !!(
          dino15Hook() &&
          typeof dino15Hook().reducedMotion === "function" &&
          dino15Hook().reducedMotion()
        );
        if (!reducedMotion) {
          const keyframes =
            "@-webkit-keyframes intro { " +
            "from { width:" +
            this.tRex.config.width +
            "px }" +
            "to { width: " +
            this.dimensions.width +
            "px }" +
            "}";
          let introStyleElement = document.getElementById("runner-intro-keyframes");
          if (!introStyleElement) {
            introStyleElement = document.createElement("style");
            introStyleElement.id = "runner-intro-keyframes";
            document.head.appendChild(introStyleElement);
          }
          introStyleElement.textContent = keyframes;
          this.containerEl.addEventListener(RunnerEvents.ANIM_END, this.startGame.bind(this));
          this.containerEl.style.webkitAnimation = "intro .4s ease-out 1 both";
        }
        this.containerEl.style.width = this.dimensions.width + "px";
        this.setPlayStatus(true);
        this.activated = true;
        // Phase 1.5: with reduced motion the intro width animation is skipped
        // entirely (no animationend event would fire), so start immediately.
        if (reducedMotion) {
          this.tRex.xPos = this.tRex.xInitialPos = this.tRex.config.startXPos;
          this.startGame();
        }
      } else if (this.crashed) {
        this.restart();
      }
    }`,
  "playIntro reduced motion"
);

code = replaceOnce(
  code,
  `      this.containerEl.style.webkitAnimation = "";
      this.playCount++;`,
  `      this.containerEl.style.webkitAnimation = "";
      this.playCount++;
      notifyGame("start", { speedMode: this.speedMode, practice: !!this.practiceMode });`,
  "startGame notify"
);

/* ------------------------------------------------------------------ */
/* 6. update(): obstacle hook, practice mode, milestone, night         */
/* ------------------------------------------------------------------ */

code = replaceOnce(
  code,
  `        const firstObstacle = this.horizon.obstacles[0];
        let collision =
          hasObstacles && firstObstacle && this.checkForCollision(firstObstacle, this.tRex);`,
  `        const firstObstacle = this.horizon.obstacles[0];
        if (hasObstacles && firstObstacle && firstObstacle.xPos < this.dimensions.width) {
          const hook = dino15Hook();
          if (hook && typeof hook.onObstacle === "function") {
            try {
              hook.onObstacle(this, firstObstacle);
            } catch (error) {
              // Accessibility hooks must never break the game.
            }
          }
        }
        let collision =
          hasObstacles && firstObstacle && this.checkForCollision(firstObstacle, this.tRex);
        if (collision) {
          // Phase 1.5 practice mode: obstacles never end the run.
          const hook = dino15Hook();
          if (hook && typeof hook.ignoreCollision === "function") {
            try {
              if (hook.ignoreCollision(this, firstObstacle)) collision = false;
            } catch (error) {
              // Accessibility hooks must never break the game.
            }
          }
        }`,
  "update collision + obstacle hook"
);

code = replaceOnce(
  code,
  `        if (!this.hasAudioCuesInternal && playAchievementSound) {
          this.playSound(this.soundFx.SCORE);
        }`,
  `        if (!this.hasAudioCuesInternal && playAchievementSound) {
          this.playSound(this.soundFx.SCORE);
          notifyGame("milestone", {
            score: this.distanceMeter.getActualDistance(Math.ceil(this.distanceRan)),
          });
        }`,
  "milestone notify"
);

/* ------------------------------------------------------------------ */
/* 7. Keyboard handling                                                */
/* ------------------------------------------------------------------ */

code = replaceOnce(
  code,
  `    onKeyDown(e) {
      if (IS_MOBILE && this.playing) {
        e.preventDefault();
      }`,
  `    onKeyDown(e) {
      if (e instanceof KeyboardEvent) {
        if (shouldIgnoreGameKey(e)) {
          this.ignoredKeys.add(e.keyCode);
          return;
        }
        this.ignoredKeys.delete(e.keyCode);
      } else if (
        e.target &&
        e.target.closest &&
        e.target.closest("button, a, input, select, textarea, label, dialog")
      ) {
        // Phase 1.5: pointer presses on page controls are never game input
        // (and must not be preventDefault()ed, or mobile taps on Pause /
        // Settings could stop producing click events).
        return;
      }
      if (IS_MOBILE && this.playing) {
        e.preventDefault();
      }`,
  "onKeyDown guard"
);

code = replaceOnce(
  code,
  `            if (!this.tRex.jumping && !this.tRex.ducking) {
              if (this.hasAudioCuesInternal) {
                this.getGeneratedSoundFx().cancelFootSteps();
              } else {
                this.playSound(this.soundFx.BUTTON_PRESS);
              }
              this.tRex.startJump(this.currentSpeed);
            }
          } else if (
            this.playing &&
            e instanceof KeyboardEvent &&
            runnerKeycodes.duck.includes(e.keyCode)
          ) {
            e.preventDefault();
            if (this.tRex.jumping) {
              this.tRex.setSpeedDrop();
            } else if (!this.tRex.jumping && !this.tRex.ducking) {
              this.tRex.setDuck(true);
            }
          }`,
  `            // Phase 1.5: jumping while ducking stands up first (with toggle duck
            // this lets a player leave the duck pose with the jump key).
            if (this.tRex.ducking) {
              this.tRex.setDuck(false);
            }
            if (!this.tRex.jumping && !this.tRex.ducking) {
              if (this.hasAudioCuesInternal) {
                this.getGeneratedSoundFx().cancelFootSteps();
              } else {
                this.playSound(this.soundFx.BUTTON_PRESS);
              }
              this.tRex.startJump(this.currentSpeed);
            }
          } else if (
            this.playing &&
            e instanceof KeyboardEvent &&
            runnerKeycodes.duck.includes(e.keyCode)
          ) {
            e.preventDefault();
            if (e.repeat) return;
            if (isToggleDuck()) {
              // Phase 1.5 "toggle duck": press once to duck, again to stand.
              if (this.tRex.ducking) {
                this.tRex.setDuck(false);
              } else if (this.tRex.jumping) {
                this.tRex.setSpeedDrop();
              } else {
                this.tRex.setDuck(true);
              }
            } else if (this.tRex.jumping) {
              this.tRex.setSpeedDrop();
            } else if (!this.tRex.jumping && !this.tRex.ducking) {
              this.tRex.setDuck(true);
            }
          }`,
  "onKeyDown jump/duck"
);

code = replaceOnce(
  code,
  `    onKeyUp(e) {
      assert(this.tRex);
      const keyCode = "keyCode" in e ? e.keyCode : 0;`,
  `    onKeyUp(e) {
      assert(this.tRex);
      const keyCode = "keyCode" in e ? e.keyCode : 0;
      if (e instanceof KeyboardEvent && this.ignoredKeys.has(keyCode)) {
        this.ignoredKeys.delete(keyCode);
        return;
      }
      if (e instanceof KeyboardEvent && shouldIgnoreGameKey(e)) {
        // Phase 1.5: key releases while the settings dialog / remap capture /
        // a form control has focus must never end a jump or resume a paused run.
        return;
      }`,
  "onKeyUp guard"
);

code = replaceOnce(
  code,
  `      const isjumpKey =
        runnerKeycodes.jump.includes(keyCode) ||
        e.type === RunnerEvents.TOUCHEND ||
        e.type === RunnerEvents.POINTERUP;`,
  `      // Phase 1.5: only pointer releases on the game surface count as jump
      // releases. Clicking a button or the settings dialog must never end a jump
      // or resume a paused run behind the UI's back.
      const isPointerEndOnCanvas =
        e.type === RunnerEvents.POINTERUP &&
        (e.target === this.canvas || e.target === this.touchController);
      const isjumpKey =
        runnerKeycodes.jump.includes(keyCode) ||
        e.type === RunnerEvents.TOUCHEND ||
        isPointerEndOnCanvas;`,
  "onKeyUp pointer target"
);

code = replaceOnce(
  code,
  `      } else if (runnerKeycodes.duck.includes(keyCode)) {
        this.tRex.speedDrop = false;
        this.tRex.setDuck(false);
      } else if (this.crashed) {`,
  `      } else if (runnerKeycodes.duck.includes(keyCode)) {
        this.tRex.speedDrop = false;
        // In toggle-duck mode releasing the key must not stand the dino up.
        if (!isToggleDuck()) {
          this.tRex.setDuck(false);
        }
      } else if (this.crashed) {`,
  "onKeyUp duck release"
);

code = replaceOnce(
  code,
  `      } else if (this.paused && isjumpKey) {
        this.tRex.reset();
        this.play();
      }`,
  `      } else if (this.paused && isjumpKey) {
        // Phase 1.5: go through resumeGame() so pause bookkeeping and the
        // "resume" event stay in sync (the page UI and live region rely on it).
        this.resumeGame();
      }`,
  "onKeyUp paused resume"
);

/* ------------------------------------------------------------------ */
/* 8. gameOver / restart / visibility / sound / invert                 */
/* ------------------------------------------------------------------ */

code = replaceOnce(
  code,
  `      if (this.distanceRan > this.highestScore) {
        this.saveHighScore(this.distanceRan);
      }`,
  `      this.lastRunNewRecord = this.distanceRan > this.highestScore;
      if (this.lastRunNewRecord) {
        this.saveHighScore(this.distanceRan);
      }`,
  "gameOver new record flag"
);

code = replaceOnce(
  code,
  `      this.showSpeedToggle();
      this.disableSpeedToggle(false);
    }
    stop() {`,
  `      this.showSpeedToggle();
      this.disableSpeedToggle(false);
      // Phase 1.5 event for the live region / status bar.
      this.manualPause = false;
      this.autoPaused = false;
      const finalScore = this.distanceMeter.getActualDistance(Math.ceil(this.distanceRan));
      const bestScore = this.distanceMeter.getActualDistance(this.highestScore);
      notifyGame("crash", {
        score: finalScore,
        best: bestScore,
        newRecord: !!this.lastRunNewRecord,
        distancePx: this.distanceRan,
      });
    }
    stop() {`,
  "gameOver notify"
);

code = replaceOnce(
  code,
  `        this.setPlayStatus(true);
        this.toggleSpeed();
        this.paused = false;
        this.crashed = false;`,
  `        this.setPlayStatus(true);
        this.toggleSpeed();
        this.manualPause = false;
        this.autoPaused = false;
        this.ignoredKeys.clear();
        this.lastRunNewRecord = false;
        this.paused = false;
        this.crashed = false;`,
  "restart reset flags"
);

code = replaceOnce(
  code,
  `        this.announcePhrase(getA11yString(A11yStrings.STARTED));
      }
    }
    setPlayStatus(isPlaying) {`,
  `        this.announcePhrase(getA11yString(A11yStrings.STARTED));
        notifyGame("restart", {});
      }
    }

    /* ------------------------------------------------------------------ */
    /* Phase 1.5 accessibility API (used by js/app.js)                    */
    /* ------------------------------------------------------------------ */

    /** Pause a live run. Returns true when the game was running. */
    pauseGame() {
      if (!this.playing || this.crashed || this.paused) return false;
      this.manualPause = true;
      this.autoPaused = false;
      this.stop();
      notifyGame("pause", {});
      return true;
    }

    /** Resume a paused run (manual or automatic). */
    resumeGame() {
      if (!this.paused || this.crashed) return false;
      this.manualPause = false;
      this.autoPaused = false;
      assert(this.tRex);
      this.tRex.reset();
      this.play();
      notifyGame("resume", {});
      return true;
    }

    /** Pause toggle for the P key, the Pause button and the settings dialog. */
    togglePause() {
      if (this.crashed) return false;
      if (this.paused) {
        if (!this.activated && !this.playing) return false;
        return this.resumeGame();
      }
      return this.pauseGame();
    }

    /** Jump / start / restart trigger for the on-screen Jump button and tests. */
    pressJump() {
      if (this.crashed) {
        this.restart();
        return;
      }
      if (this.paused) {
        if (this.activated) this.resumeGame();
        return;
      }
      assert(this.tRex);
      if (!this.playing) {
        this.loadSounds();
        this.setPlayStatus(true);
        this.update();
      }
      if (this.tRex.ducking) this.tRex.setDuck(false);
      if (!this.tRex.jumping && !this.tRex.ducking) {
        this.playSound(this.soundFx.BUTTON_PRESS);
        this.tRex.startJump(this.currentSpeed);
      }
    }

    /** Hold (true) / release (false) duck from a pointer button. */
    setDuckHeld(held) {
      assert(this.tRex);
      if (held) {
        if (!this.playing || this.crashed || this.paused) return;
        if (this.tRex.jumping) {
          this.tRex.setSpeedDrop();
        } else if (!this.tRex.ducking) {
          this.tRex.setDuck(true);
        }
      } else {
        this.tRex.speedDrop = false;
        this.tRex.setDuck(false);
      }
    }

    /** Restart button: runs again after a crash, or restarts a live run. */
    restartRun() {
      if (this.crashed) {
        this.restart();
        return true;
      }
      if (!this.activated) return false;
      this.resetRun();
      return true;
    }

    /** Restart a live or paused run without showing the game over panel. */
    resetRun() {
      assert(this.tRex);
      assert(this.horizon);
      assert(this.distanceMeter);
      this.manualPause = false;
      this.autoPaused = false;
      this.ignoredKeys.clear();
      this.runningTime = 0;
      this.setPlayStatus(true);
      this.paused = false;
      this.crashed = false;
      this.distanceRan = 0;
      this.setSpeed(this.config.speed);
      this.time = getTimeStamp();
      if (this.containerEl) this.containerEl.classList.remove(RunnerClasses.CRASHED);
      this.clearCanvas();
      this.distanceMeter.reset();
      this.horizon.reset();
      this.tRex.reset();
      this.invert(true);
      if (this.gameOverPanel) this.gameOverPanel.reset();
      this.playSound(this.soundFx.BUTTON_PRESS);
      this.update();
      notifyGame("restart", {});
    }

    /** Speed mode: "normal" (original), "slow" (Chrome's slow mode) or "gentle". */
    setSpeedMode(mode) {
      const modes = { normal: normalModeConfig, slow: slowModeConfig, gentle: gentleModeConfig };
      const nextMode = mode in modes ? mode : "normal";
      const base = modes[nextMode];
      this.speedMode = nextMode;
      this.hasSlowdownInternal = nextMode !== "normal";
      this.config = Object.assign({}, defaultBaseConfig, base);
      if (this.tRex) {
        assert(this.horizon);
        this.horizon.gapCoefficient = base.gapCoefficient;
        this.horizon.adjustObstacleSpeed();
        this.tRex.enableSlowConfig();
      }
      this.currentSpeed = base.speed;
      this.setSpeed(base.speed);
      if (this.currentSpeed > base.maxSpeed) this.currentSpeed = base.maxSpeed;
    }

    setPlayStatus(isPlaying) {`,
  "Runner accessibility API"
);

code = replaceOnce(
  code,
  `    onVisibilityChange(e) {
      if (document.hidden || e.type === "blur" || document.visibilityState !== "visible") {
        this.stop();
      } else if (!this.crashed) {
        assert(this.tRex);
        this.tRex.reset();
        this.play();
      }
    }
    playSound(sound) {
      if (!sound) return;
      try {`,
  `    onVisibilityChange(e) {
      if (document.hidden || e.type === "blur" || document.visibilityState !== "visible") {
        // Phase 1.5: remember that we paused automatically (and never override a manual pause).
        if (this.playing && !this.manualPause) {
          this.autoPaused = true;
          this.stop();
          notifyGame("autoPause", {});
        }
      } else if (!this.crashed && this.autoPaused && !this.manualPause) {
        // Phase 1.5: only resume by itself when the player asked for that.
        // By default the game stays paused after focus returns and waits for
        // a deliberate resume, so nothing crashes while the player is away.
        const hook = dino15Hook();
        const autoResume =
          !hook ||
          typeof hook.autoResumeOnFocus !== "function" ||
          hook.autoResumeOnFocus();
        if (autoResume) {
          assert(this.tRex);
          this.autoPaused = false;
          this.tRex.reset();
          this.play();
          notifyGame("autoResume", {});
        } else {
          notifyGame("focusPaused", {});
        }
      }
    }
    playSound(sound) {
      if (!sound) return;
      // Phase 1.5: honour the sound toggle and volume slider from the settings.
      const hook = dino15Hook();
      if (hook && typeof hook.playSound === "function") {
        let handled = false;
        try {
          handled = hook.playSound(sound) === true;
        } catch (error) {
          handled = false;
        }
        if (handled) return;
      }
      try {`,
  "onVisibilityChange + playSound"
);

code = replaceOnce(
  code,
  `      if (reset) {
        htmlEl.classList.toggle(RunnerClasses.INVERTED, false);
        this.invertTimer = 0;
        this.inverted = false;
      } else {
        this.inverted = htmlEl.classList.toggle(RunnerClasses.INVERTED, this.invertTrigger);
      }`,
  `      if (reset) {
        const wasInverted = this.inverted;
        htmlEl.classList.toggle(RunnerClasses.INVERTED, false);
        this.invertTimer = 0;
        this.inverted = false;
        if (wasInverted) notifyGame("day", {});
      } else {
        const wasInverted = this.inverted;
        this.inverted = htmlEl.classList.toggle(RunnerClasses.INVERTED, this.invertTrigger);
        if (this.inverted !== wasInverted) {
          notifyGame(this.inverted ? "night" : "day", {});
        }
      }`,
  "invert notify"
);

/* ------------------------------------------------------------------ */
/* 9. Write + copy assets                                              */
/* ------------------------------------------------------------------ */

const formatted = await prettier.format(code, { parser: "babel", printWidth: 100 });
fs.mkdirSync(path.join(outDir, "js"), { recursive: true });
fs.writeFileSync(path.join(outDir, "js", "game.js"), formatted);

fs.rmSync(path.join(outDir, "assets"), { recursive: true, force: true });
fs.cpSync(path.join(phase1, "assets"), path.join(outDir, "assets"), { recursive: true });

const bytes = fs.statSync(path.join(outDir, "js", "game.js")).size;
console.log(`Built phase1.5/js/game.js (${(bytes / 1024).toFixed(1)} kB) and copied phase1.5/assets/`);
