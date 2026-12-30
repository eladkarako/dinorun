import * as THREE from "three";
import { CFG } from "./config.js";
import { createRng } from "./rng.js";
import { Palette } from "./palette.js";
import { World } from "./world.js";
import { Player } from "./player.js";
import { Obstacles } from "./obstacles.js";
import { WaveSpawner } from "./waveSpawner.js";
import { CameraRig } from "./cameraRig.js";
import { Effects } from "./fx.js";
import { Hud } from "./hud.js";
import { Input } from "./input.js";
import { AudioKit } from "./audio.js";
import { updateBot } from "./bot.js";
import {
  KEY_ACTIONS,
  DEFAULT_KEYS,
  SPEED_PRESETS,
  CAMERA_NAMES,
  cloneKeys,
  defaultSettings,
  loadSettings,
  saveSettings,
  detectEnvironment,
  codeLabel,
  codeDisplay,
  ariaKeyToken,
} from "./settings.js";

const HIGH_SCORE_KEY = "dino-run3d-high-score";
const MUTED_KEY = "dino-run3d-muted";
const ATTRACT_SPEED = 3.6; // slow scroll behind the title screen

const ACTION_LABELS = Object.fromEntries(KEY_ACTIONS.map((a) => [a.id, a.label]));
const ACTION_WORDS = {
  jump: "jump",
  duck: "duck",
  left: "left",
  right: "right",
  camera: "camera",
  pause: "pause",
  restart: "restart",
  mute: "mute",
  describe: "describe",
};
const MODIFIER_CODES = new Set([
  "ShiftLeft",
  "ShiftRight",
  "ControlLeft",
  "ControlRight",
  "AltLeft",
  "AltRight",
  "MetaLeft",
  "MetaRight",
  "CapsLock",
  "NumLock",
  "ScrollLock",
  "ContextMenu",
  "OSLeft",
  "OSRight",
]);

function readNumber(key, fallback = 0) {
  try {
    const raw = window.localStorage.getItem(key);
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    /* private mode / file:// quirks: the game still works without storage */
  }
}

class Game {
  constructor() {
    this.params = new URLSearchParams(window.location.search);
    this.appEl = document.getElementById("app");
    this.canvas = document.getElementById("game-canvas");
    this.hudCanvas = document.getElementById("hud-canvas");
    this.htmlEl = document.documentElement;

    const seedParam = Number(this.params.get("seed"));
    const seed = Number.isFinite(seedParam) && seedParam > 0 ? seedParam : (Date.now() ^ 0x5f3759df) >>> 0;
    this.seed = seed;
    this.rng = createRng(seed);

    /* ---------------- accessibility settings ---------------- */
    const env = detectEnvironment();
    this.settings = loadSettings(env);
    this.preset = SPEED_PRESETS[this.settings.speed] || SPEED_PRESETS.normal;
    this.dialogOpen = false;
    this.captureAction = null;
    this.pausedByDialog = false;
    this.autoPaused = false;
    this.touchDuck = false;
    this.cueLog = [];
    this.cuedIds = new Set();
    this.lastAnnouncement = "";
    this.lastDescription = "";

    /* ---------------- renderer ---------------- */
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(this.dpr);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CFG.fov, 1, 0.2, 1200);

    /* ---------------- game systems ---------------- */
    this.palette = new Palette();
    this.world = new World(this);
    this.player = new Player(this.scene, this.palette);
    this.obstacles = new Obstacles(this.scene, this.palette);
    this.spawner = new WaveSpawner(this.obstacles, this.rng);
    this.spawner.setTuning(this.preset);
    this.cameraRig = new CameraRig(this.camera);
    this.fx = new Effects(this.scene, this.palette);
    this.audio = new AudioKit();
    this.hud = new Hud(this.hudCanvas, this);

    // Stored camera view is restored unless ?cam=1..3 overrides it.
    this.cameraRig.set(this.settings.cameraView);
    const camParam = Number(this.params.get("cam"));
    if (camParam >= 1 && camParam <= CFG.views.length) this.cameraRig.set(camParam - 1);

    /* ---------------- persistent state ---------------- */
    this.highScore = readNumber(HIGH_SCORE_KEY, 0);
    const muted = readNumber(MUTED_KEY, 0) === 1;
    this.audio.setMuted(muted);

    /* ---------------- run state ---------------- */
    this.state = "title";
    this.distance = 0;
    this.speed = this.preset.startSpeed;
    this.score = 0;
    this.runTime = 0;
    this.crashTime = 0;
    this.finalScore = 0;
    this.finalDistance = 0;
    this.newRecord = false;
    this.nightMix = 0;
    this.nightUntil = -1;
    this.nextNightAt = CFG.nightEvery;
    this.nextMilestone = CFG.scoreEvery;
    this.forceNight = null;
    this.botEnabled = false;
    this.time = 0;
    this.lastObstacle = null;
    if (this.params.get("night") === "1") this.forceNight = 1;
    if (this.params.get("night") === "0") this.forceNight = 0;
    if (this.params.get("bot") === "1") this.botEnabled = true;

    /* ---------------- DOM (live regions, dialog, toolbar) ---------------- */
    this.bindDom();

    /* ---------------- input ---------------- */
    this.input = new Input(
      this.appEl,
      {
        onJump: () => this.handleJumpOrStart(false),
        onRestart: () => this.handleJumpOrStart(true),
        onTap: () => this.handleJumpOrStart(false),
        onDuck: (held) => {
          if (this.state === "running") this.player.setDuck(held);
        },
        onDuckTap: () => {
          if (this.state === "running") this.input.quickDuck(0.46);
        },
        onLeft: () => this.moveLane(-1),
        onRight: () => this.moveLane(1),
        onCamera: (dir) => this.cycleCamera(dir),
        onCameraSet: (index) => this.setCamera(index),
        onPause: () => this.togglePause(),
        onMute: () => this.toggleMute(),
        onDescribe: () => this.describeRoad(),
      },
      {
        keys: this.settings.keys,
        duckMode: this.settings.duckMode,
        shouldIgnoreKey: (event) => this.shouldIgnoreKey(event),
      }
    );

    // Apply every preference (DOM data attributes, palette, HUD scale, motion).
    this.applySettings({ persist: false });
    this.syncSettingsControls();
    this.syncKeyUi();

    this.resize();
    window.addEventListener("resize", () => this.resize());
    window.addEventListener("orientationchange", () => this.resize());

    // Focus / visibility handling for auto-pause and optional auto-resume.
    window.addEventListener("blur", () => {
      if (this.settings.autoPause && this.state === "running" && !this.dialogOpen) {
        this.pauseGame({ auto: true });
      }
    });
    window.addEventListener("focus", () => {
      if (
        this.settings.autoResume &&
        this.autoPaused &&
        this.state === "paused" &&
        !this.dialogOpen &&
        !this.pausedByDialog
      ) {
        this.resumeGame({ auto: true });
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.settings.autoPause && this.state === "running" && !this.dialogOpen) {
        this.pauseGame({ auto: true });
      }
    });

    this._lastFrame = performance.now();
    this._frames = 0;
    this._frame = this._frame.bind(this);
    // Expose for tests / the console.
    window.__dino3d = this;
    requestAnimationFrame(this._frame);
  }

  /* ------------------------------------------------------------------ */
  /* DOM glue: live regions, toolbar, settings dialog, touch buttons     */
  /* ------------------------------------------------------------------ */
  bindDom() {
    this.liveEl = document.getElementById("sr-live");
    this.alertEl = document.getElementById("sr-alert");
    this.dialog = document.getElementById("settings-dialog");
    this.touchControls = document.getElementById("touch-controls");
    this.loadingEl = document.getElementById("loading");

    this.toolPause = document.getElementById("btn-pause");
    this.toolCamera = document.getElementById("btn-camera");
    this.toolMute = document.getElementById("btn-mute");
    this.toolOptions = document.getElementById("btn-options");
    this.skipLink = document.getElementById("skip-link");
    this.skipLink?.addEventListener("click", () => {
      this.focusGame();
      const action = this.state === "title" ? "start the run" : this.state === "crashed" ? "run again" : "jump";
      this.announce(`Game area focused. Press ${this.keyLabel("jump", "SPACE")} to ${action}.`);
    });

    // --- settings dialog fields ---
    this.speedSel = document.getElementById("set-speed");
    this.duckSel = document.getElementById("set-duck");
    this.practiceInput = document.getElementById("set-practice");
    this.autoPauseInput = document.getElementById("set-autopause");
    this.autoResumeInput = document.getElementById("set-autoresume");
    this.reducedMotionInput = document.getElementById("set-reduced-motion");
    this.contrastInput = document.getElementById("set-contrast");
    this.colorblindInput = document.getElementById("set-colorblind");
    this.reduceFlashInput = document.getElementById("set-reduce-flash");
    this.textSizeSel = document.getElementById("set-text-size");
    this.volumeInput = document.getElementById("set-volume");
    this.volumeOutput = document.getElementById("volume-output");
    this.milestonesInput = document.getElementById("set-milestones");
    this.cuesInput = document.getElementById("set-cues");
    this.buttonsSel = document.getElementById("set-buttons");
    this.resetKeysBtn = document.getElementById("reset-keys");
    this.resetAllBtn = document.getElementById("reset-all");
    this.remapButtons = Array.from(document.querySelectorAll("button[data-remap]"));
    this.bindingEls = {};
    for (const action of Object.keys(DEFAULT_KEYS)) {
      this.bindingEls[action] = document.getElementById(`binding-${action}`);
    }

    const isTouch = (() => {
      try {
        return window.matchMedia("(pointer: coarse)").matches;
      } catch {
        return false;
      }
    })();
    document.body.classList.toggle("is-touch", isTouch);

    // --- toolbar ---
    this.toolPause?.addEventListener("click", (event) => {
      this.togglePause();
      this.focusCanvasAfterPointer(event);
    });
    this.toolCamera?.addEventListener("click", (event) => {
      this.cycleCamera(1);
      this.focusCanvasAfterPointer(event);
    });
    this.toolMute?.addEventListener("click", (event) => {
      this.toggleMute();
      this.focusCanvasAfterPointer(event);
    });
    this.toolOptions?.addEventListener("click", () => this.openSettings());

    // Clicking the canvas with a mouse or pen focuses the game surface.
    this.appEl.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "touch") return;
      const target = event.target;
      if (target && typeof target.closest === "function" && target.closest("button, a, input, select, textarea, dialog, label")) {
        return;
      }
      this.canvas.focus({ preventScroll: true });
    });

    // --- touch buttons (pointerdown plus keyboard click activation) ---
    if (this.touchControls) {
      this.touchControls.addEventListener("pointerdown", (event) => {
        const button = event.target.closest("button[data-action]");
        if (!button) return;
        event.preventDefault();
        event.stopPropagation();
        this.handleTouchAction(button, button.dataset.action, false);
      });
      this.touchControls.addEventListener("click", (event) => {
        const button = event.target.closest("button[data-action]");
        if (!button || event.detail !== 0) return; // pointer presses were handled on pointerdown
        event.preventDefault();
        this.handleTouchAction(button, button.dataset.action, true);
      });
    }

    // --- settings dialog ---
    this.bindSettingsDom();
    this.dialog?.addEventListener("close", () => this.onDialogClosed());
    // Key-remap capture runs in the capture phase so game input never sees it.
    this._onCaptureKeyDown = (event) => this.handleCaptureKeyDown(event);
    window.addEventListener("keydown", this._onCaptureKeyDown, true);
  }

  focusCanvasAfterPointer(event) {
    if (event && event.detail > 0) this.canvas.focus({ preventScroll: true });
  }

  focusGame() {
    this.canvas.focus({ preventScroll: true });
  }

  resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.hud.resize(w, h, this.dpr);
  }

  handleTouchAction(button, action, fromKeyboard) {
    if (action === "camera") {
      this.cycleCamera(1);
    } else if (action === "pause") {
      this.togglePause();
    } else if (action === "mute") {
      this.toggleMute();
    } else if (action === "options") {
      this.openSettings();
    } else if (action === "duck") {
      if (this.settings.duckMode === "toggle") {
        if (this.state === "running") {
          this.touchDuck = !this.touchDuck;
          if (this.touchDuck) this.input.clearDuck(); // drop any stale keyboard duck so the toggle owns the state
          this.player.setDuck(this.touchDuck);
        }
      } else if (fromKeyboard) {
        // Enter / Space on the focused DUCK button: a short duck pulse.
        if (this.state === "running") this.input.quickDuck(0.6);
      } else {
        // Hold the button to duck; releasing stands back up.
        if (this.state === "running") {
          this.touchDuck = true;
          this.player.setDuck(true);
        }
        const release = () => {
          if (this.state === "running" && this.touchDuck) {
            this.touchDuck = false;
            this.player.setDuck(false);
          }
          button.removeEventListener("pointerup", release);
          button.removeEventListener("pointerleave", release);
          button.removeEventListener("pointercancel", release);
        };
        button.addEventListener("pointerup", release);
        button.addEventListener("pointerleave", release);
        button.addEventListener("pointercancel", release);
      }
    }
  }

  bindSettingsDom() {
    const on = (el, type, fn) => el && el.addEventListener(type, fn);

    on(this.speedSel, "change", () => {
      this.settings.speed = this.speedSel.value;
      this.applySettings();
      this.announce(
        `Speed set to ${this.preset.label}.` +
          (this.settings.speed === "gentle" ? " Obstacles are slower and further apart." : "")
      );
    });
    on(this.duckSel, "change", () => {
      this.settings.duckMode = this.duckSel.value;
      this.applySettings();
      this.announce(
        this.settings.duckMode === "toggle"
          ? "Duck keys now toggle: press once to duck, press again to stand."
          : "Duck keys now hold: keep the key down to duck."
      );
    });
    on(this.practiceInput, "change", () => {
      this.settings.practice = this.practiceInput.checked;
      this.applySettings();
      if (this.state === "running" || this.state === "paused") {
        this.announce(
          this.settings.practice
            ? "Practice mode on. Obstacles are harmless."
            : "Practice mode off. Obstacles are dangerous again."
        );
      }
    });
    on(this.autoPauseInput, "change", () => {
      this.settings.autoPause = this.autoPauseInput.checked;
      this.applySettings();
      this.announce(this.settings.autoPause ? "Auto-pause on." : "Auto-pause off.");
    });
    on(this.autoResumeInput, "change", () => {
      this.settings.autoResume = this.autoResumeInput.checked;
      this.applySettings();
      this.announce(
        this.settings.autoResume ? "Auto-resume on." : "Auto-resume off. The game stays paused until you resume."
      );
    });
    on(this.reducedMotionInput, "change", () => {
      this.settings.reducedMotion = this.reducedMotionInput.checked;
      this.applySettings();
      this.announce(
        this.settings.reducedMotion
          ? "Reduced motion on. Camera bob, glide and shake are off."
          : "Reduced motion off."
      );
    });
    on(this.contrastInput, "change", () => {
      this.settings.contrast = this.contrastInput.checked ? "high" : "normal";
      this.applySettings();
      this.announce(this.settings.contrast === "high" ? "High contrast on." : "High contrast off.");
    });
    on(this.colorblindInput, "change", () => {
      this.settings.colorblind = this.colorblindInput.checked;
      this.applySettings();
      this.announce(this.settings.colorblind ? "Colour-blind friendly palette on." : "Colour-blind friendly palette off.");
    });
    on(this.reduceFlashInput, "change", () => {
      this.settings.reduceFlash = this.reduceFlashInput.checked;
      this.applySettings();
      this.announce(this.settings.reduceFlash ? "Reduce flashing on. Night cycle disabled." : "Reduce flashing off.");
    });
    on(this.textSizeSel, "change", () => {
      this.settings.textSize = this.textSizeSel.value;
      this.applySettings();
      const names = { normal: "Normal", large: "Large", xlarge: "Extra large" };
      this.announce(`HUD text size: ${names[this.settings.textSize] || "Normal"}.`);
    });
    on(this.milestonesInput, "change", () => {
      this.settings.announceMilestones = this.milestonesInput.checked;
      this.applySettings();
      this.announce(this.settings.announceMilestones ? "Milestone announcements on." : "Milestone announcements off.");
    });
    on(this.cuesInput, "change", () => {
      this.settings.cues = this.cuesInput.checked;
      this.applySettings();
      this.announce(
        this.settings.cues
          ? "Obstacle audio cues on. High tone: jump. Low tone: duck."
          : "Obstacle audio cues off."
      );
    });
    on(this.buttonsSel, "change", () => {
      this.settings.buttons = this.buttonsSel.value;
      this.applySettings();
      const names = { auto: "Auto", always: "Always show", off: "Hidden" };
      this.announce(`On-screen buttons: ${names[this.settings.buttons] || "Auto"}.`);
    });
    on(this.volumeInput, "input", () => {
      this.settings.volume = Number(this.volumeInput.value);
      this.volumeOutput.textContent = `${this.settings.volume}%`;
      this.audio.setVolume(this.settings.volume / 100);
      saveSettings(this.settings);
    });

    for (const button of this.remapButtons) {
      button.addEventListener("click", () => this.beginCapture(button.dataset.remap));
    }
    on(this.resetKeysBtn, "click", () => {
      this.captureAction = null;
      this.settings.keys = cloneKeys(DEFAULT_KEYS);
      this.applySettings();
      this.syncKeyUi();
      this.announce("Keys reset to defaults.");
    });
    on(this.resetAllBtn, "click", () => {
      this.captureAction = null;
      this.settings = defaultSettings(detectEnvironment());
      this.preset = SPEED_PRESETS[this.settings.speed] || SPEED_PRESETS.normal;
      this.cameraRig.set(this.settings.cameraView);
      this.applySettings();
      this.syncSettingsControls();
      this.syncKeyUi();
      this.syncCameraDom();
      this.announce("All settings reset to defaults.");
    });
  }

  syncSettingsControls() {
    const s = this.settings;
    if (this.speedSel) this.speedSel.value = s.speed;
    if (this.duckSel) this.duckSel.value = s.duckMode;
    if (this.practiceInput) this.practiceInput.checked = !!s.practice;
    if (this.autoPauseInput) this.autoPauseInput.checked = !!s.autoPause;
    if (this.autoResumeInput) this.autoResumeInput.checked = !!s.autoResume;
    if (this.reducedMotionInput) this.reducedMotionInput.checked = !!s.reducedMotion;
    if (this.contrastInput) this.contrastInput.checked = s.contrast === "high";
    if (this.colorblindInput) this.colorblindInput.checked = !!s.colorblind;
    if (this.reduceFlashInput) this.reduceFlashInput.checked = !!s.reduceFlash;
    if (this.textSizeSel) this.textSizeSel.value = s.textSize;
    if (this.volumeInput) this.volumeInput.value = String(s.volume);
    if (this.volumeOutput) this.volumeOutput.textContent = `${s.volume}%`;
    if (this.milestonesInput) this.milestonesInput.checked = !!s.announceMilestones;
    if (this.cuesInput) this.cuesInput.checked = !!s.cues;
    if (this.buttonsSel) this.buttonsSel.value = s.buttons;
  }

  syncKeyUi() {
    const keys = this.settings.keys;
    for (const [action, el] of Object.entries(this.bindingEls)) {
      if (!el) continue;
      el.textContent = "";
      const list = keys[action] || [];
      for (const code of list) {
        const kbd = document.createElement("kbd");
        kbd.textContent = codeDisplay(code);
        el.appendChild(kbd);
      }
    }
    for (const button of this.remapButtons) {
      const action = button.dataset.remap;
      const capturing = this.captureAction === action;
      button.classList.toggle("is-capturing", capturing);
      button.textContent = capturing
        ? "Press a key… (Esc cancels)"
        : `Change ${ACTION_WORDS[action] || action} key`;
      if (capturing) button.setAttribute("aria-label", `Waiting for a new key for ${ACTION_LABELS[action]}. Press Escape to cancel.`);
      else button.removeAttribute("aria-label");
    }
  }

  syncCameraDom() {
    if (!this.toolCamera) return;
    const n = this.cameraRig.index + 1;
    const name = CAMERA_NAMES[this.cameraRig.index] || this.cameraRig.label;
    const label = `Change camera view. Current view: ${n} of 3, ${name}`;
    this.toolCamera.setAttribute("aria-label", label);
    this.toolCamera.title = label;
  }

  syncAriaShortcuts() {
    const codes = [];
    for (const action of Object.keys(DEFAULT_KEYS)) {
      for (const code of this.settings.keys[action] || []) {
        const token = ariaKeyToken(code);
        if (token && !codes.includes(token)) codes.push(token);
      }
    }
    for (const token of ["1", "2", "3"]) if (!codes.includes(token)) codes.push(token);
    this.canvas.setAttribute("aria-keyshortcuts", codes.join(" "));
  }

  _syncStateDom() {
    this.appEl.dataset.state = this.state;
    const paused = this.state === "paused";
    if (this.toolPause) {
      this.toolPause.disabled = this.state === "title" || this.state === "crashed";
      this.toolPause.textContent = paused ? "Resume" : "Pause";
      this.toolPause.setAttribute("aria-label", paused ? "Resume game" : "Pause game");
    }
    if (this.touchControls) {
      const pauseBtn = this.touchControls.querySelector('[data-action="pause"]');
      if (pauseBtn) {
        pauseBtn.setAttribute("aria-label", paused ? "II: resume" : "II: pause");
        pauseBtn.setAttribute("aria-pressed", String(paused));
      }
    }
  }

  _syncMuteButtons() {
    const buttons = document.querySelectorAll('[data-action="mute"], [data-tool="mute"], #btn-mute');
    for (const button of buttons) {
      button.classList.toggle("is-muted", this.audio.muted);
      button.setAttribute("aria-pressed", String(this.audio.muted));
      const touch = button.hasAttribute("data-action");
      const label = touch
        ? `SND: ${this.audio.muted ? "unmute sound" : "mute sound"}`
        : this.audio.muted
          ? "Unmute sound"
          : "Mute sound";
      button.setAttribute("aria-label", label);
      button.title = label;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Accessibility plumbing                                              */
  /* ------------------------------------------------------------------ */

  shouldIgnoreKey(event) {
    if (this.dialogOpen || this.captureAction) return true;
    const target = event.target;
    if (target && typeof target.closest === "function") {
      if (target.closest("input, select, textarea, [contenteditable='true'], dialog")) return true;
      const control = target.closest("button, a, [role='button']");
      if (control && (event.code === "Space" || event.code === "Enter" || event.code === "NumpadEnter")) return true;
    }
    return false;
  }

  announce(text, assertive = false) {
    if (!text) return;
    this.lastAnnouncement = text;
    const region = assertive ? this.alertEl : this.liveEl;
    if (!region) return;
    const timerKey = assertive ? "_alertTimer" : "_liveTimer";
    if (this[timerKey]) clearTimeout(this[timerKey]);
    region.textContent = "";
    this[timerKey] = setTimeout(() => {
      region.textContent = text;
      this[timerKey] = null;
    }, 40);
  }

  clearAlert() {
    if (this._alertTimer) {
      clearTimeout(this._alertTimer);
      this._alertTimer = null;
    }
    if (this.alertEl) this.alertEl.textContent = "";
  }

  keyLabel(action, fallback = "") {
    const list = this.settings.keys[action] || [];
    return codeLabel(list[0]) || fallback;
  }

  /** Spoken-friendly display label for the primary key of an action. */
  keyDisplay(action, fallback = "") {
    const list = this.settings.keys[action] || [];
    return codeDisplay(list[0]) || fallback;
  }

  keyPair(action, fallback = "") {
    const list = this.settings.keys[action] || [];
    const labels = [];
    for (const code of list) {
      const label = codeLabel(code);
      if (label && !labels.includes(label)) labels.push(label);
      if (labels.length === 2) break;
    }
    return labels.join(" / ") || fallback;
  }

  /** Apply every accessibility setting to the game systems and DOM. */
  applySettings({ persist = true } = {}) {
    const s = this.settings;
    this.preset = SPEED_PRESETS[s.speed] || SPEED_PRESETS.normal;
    this.spawner.setTuning(this.preset);
    this.input.setDuckMode(s.duckMode);
    this.input.setBindings(s.keys);
    this.audio.setVolume(s.volume / 100);
    this.cameraRig.setReducedMotion(s.reducedMotion);
    this.fx.setReducedMotion(s.reducedMotion);
    this.hud.applySettings(s);
    const highContrast = s.contrast === "high";
    this.palette.setAccessibility({ contrast: highContrast, colorblind: !!s.colorblind });
    this.world.setAccessibility({ contrast: highContrast, colorblind: !!s.colorblind });

    const data = {
      contrast: s.contrast,
      colorblind: String(!!s.colorblind),
      reducedMotion: String(!!s.reducedMotion),
      reduceFlash: String(!!s.reduceFlash),
      textSize: s.textSize,
      buttons: s.buttons,
      duck: s.duckMode,
      speed: s.speed,
      practice: String(!!s.practice),
    };
    for (const [key, value] of Object.entries(data)) {
      this.htmlEl.dataset[key] = value;
      this.appEl.dataset[key] = value;
    }
    if (this.touchControls) {
      const duckBtn = this.touchControls.querySelector('[data-action="duck"]');
      if (duckBtn) duckBtn.setAttribute("aria-label", s.duckMode === "toggle" ? "DUCK: duck (toggle)" : "DUCK: duck (hold)");
    }
    if (s.duckMode === "hold") this.touchDuck = false;
    this.syncAriaShortcuts();
    this._syncStateDom();
    this.syncCameraDom();
    this._syncMuteButtons();
    if (persist) saveSettings(s);
  }

  /* ------------------------------------------------------------------ */
  /* Settings dialog + key remapping                                     */
  /* ------------------------------------------------------------------ */

  openSettings() {
    if (this.dialogOpen || !this.dialog) return;
    this.dialogOpen = true;
    this.captureAction = null;
    this.syncSettingsControls();
    this.syncKeyUi();
    if (this.state === "running") {
      this.pausedByDialog = true;
      this.pauseGame({ silent: true });
    } else {
      this.pausedByDialog = false;
    }
    if (typeof this.dialog.showModal === "function") {
      if (!this.dialog.open) this.dialog.showModal();
    } else {
      this.dialog.setAttribute("open", "");
    }
    // Move focus past the scrollable settings body onto the first real control.
    this.speedSel?.focus({ preventScroll: true });
  }

  onDialogClosed() {
    const resumedFromDialog = this.pausedByDialog;
    this.pausedByDialog = false;
    this.dialogOpen = false;
    this.captureAction = null;
    this.syncKeyUi();
    this.canvas.focus({ preventScroll: true });
    if (resumedFromDialog && this.state === "paused") {
      this.resumeGame({ silent: true });
      this.announce("Options closed. Resumed.");
    } else {
      this.announce("Options closed.");
    }
  }

  beginCapture(action) {
    if (!action || !ACTION_LABELS[action]) return;
    if (this.captureAction === action) {
      this.cancelCapture();
      return;
    }
    this.captureAction = action;
    this.syncKeyUi();
    this.announce(`Press the new key for ${ACTION_LABELS[action]}. Press Escape to cancel.`);
  }

  cancelCapture(announceIt = true) {
    if (!this.captureAction) return;
    this.captureAction = null;
    this.syncKeyUi();
    if (announceIt) this.announce("Key change cancelled.");
  }

  handleCaptureKeyDown(event) {
    if (!this.captureAction) return;
    const action = this.captureAction;
    const code = event.code;
    const mod = event.ctrlKey || event.metaKey || event.altKey;

    // Escape or Tab cancels the capture (and never closes the dialog).
    if (code === "Escape" || code === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      this.cancelCapture();
      return;
    }

    // A bare modifier / lock key is not a binding: keep waiting.
    if (!code || MODIFIER_CODES.has(code)) {
      if (mod) {
        event.preventDefault();
        event.stopPropagation();
        this.announce("Use a key without Ctrl, Alt or Meta.");
      }
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    if (mod) {
      this.announce("Use a key without Ctrl, Alt or Meta.");
      return;
    }
    if (/^F\d+$/.test(code)) {
      this.announce("Function keys cannot be used. Try another key.");
      return;
    }

    const keys = cloneKeys(this.settings.keys);
    const oldPrimary = keys[action][0];
    if (oldPrimary === code) {
      this.captureAction = null;
      this.syncKeyUi();
      this.announce(`${ACTION_LABELS[action]} already uses ${codeDisplay(code)}.`);
      return;
    }

    // Conflict: the displaced action receives this action's old primary key.
    let swapped = null;
    for (const other of Object.keys(keys)) {
      if (other === action) continue;
      const index = keys[other].indexOf(code);
      if (index !== -1) {
        swapped = other;
        if (oldPrimary) keys[other][index] = oldPrimary;
        else keys[other].splice(index, 1);
        break;
      }
    }
    keys[action] = [code];
    this.settings.keys = keys;
    this.captureAction = null;
    this.applySettings();
    this.syncKeyUi();

    let message = `${ACTION_LABELS[action]} key changed to ${codeDisplay(code)}.`;
    if (swapped) message += ` ${ACTION_LABELS[swapped]} now uses ${codeDisplay(oldPrimary)}.`;
    this.announce(message);
  }

  /* ------------------------------------------------------------------ */
  /* Actions                                                             */
  /* ------------------------------------------------------------------ */
  startRun() {
    const preset = SPEED_PRESETS[this.settings.speed] || SPEED_PRESETS.normal;
    this.preset = preset;
    this.spawner.setTuning(preset);
    const wasCrashed = this.state === "crashed";

    this.state = "running";
    this.distance = 0;
    this.speed = preset.startSpeed;
    this.score = 0;
    this.runTime = 0;
    this.crashTime = 0;
    this.finalScore = 0;
    this.finalDistance = 0;
    this.newRecord = false;
    this.nextNightAt = CFG.nightEvery;
    this.nightUntil = -1;
    this.nextMilestone = CFG.scoreEvery;
    this.autoPaused = false;
    this.cuedIds = new Set();
    this.cueLog = [];
    this.hud.milestone.time = -99; // drop any milestone flash left over from the last run
    this.input.onBlur(); // forget keys held during the title / crash screen
    this.input.clearDuck();
    this.touchDuck = false;
    this.player.reset();
    this.obstacles.reset();
    this.fx.clear();
    this.spawner.reset(0);
    this.spawner.prefill(0);
    this.audio.play("jump", 0.5);
    this.hud.flashToast("GO!");
    this.clearAlert();
    this._syncStateDom();

    const practice = this.settings.practice ? " Practice mode: obstacles are harmless." : "";
    this.announce(`${wasCrashed ? "Run restarted" : "Run started"}. ${preset.label} speed.${practice}`);
  }

  /** Space / Enter / tap depending on state. */
  handleJumpOrStart(isEnter) {
    if (this.state === "title") {
      this.startRun();
      return;
    }
    if (this.state === "running") {
      if (this.player.jump()) this.audio.play("jump", 0.5);
      return;
    }
    if (this.state === "crashed") {
      const lock = isEnter ? 0.32 : 0.6;
      if (this.crashTime > lock) this.startRun();
    }
  }

  moveLane(direction) {
    if (this.state !== "running") return;
    if (this.player.changeLane(direction)) {
      this.audio.play("jump", 0.22);
    }
  }

  cycleCamera(direction = 1) {
    this.cameraRig.cycle(direction);
    this.afterCameraChange();
  }

  setCamera(index) {
    const before = this.cameraRig.index;
    this.cameraRig.set(index);
    if (this.cameraRig.index !== before) this.afterCameraChange();
  }

  afterCameraChange() {
    this.hud.flashCamera();
    this.audio.play("jump", 0.3);
    this.settings.cameraView = this.cameraRig.index;
    saveSettings(this.settings);
    this.syncCameraDom();
    const n = this.cameraRig.index + 1;
    const name = CAMERA_NAMES[this.cameraRig.index] || this.cameraRig.label;
    this.announce(`Camera ${n} of 3: ${name}.`);
  }

  pauseGame({ auto = false, silent = false } = {}) {
    if (this.state !== "running") return false;
    this.state = "paused";
    this.autoPaused = auto;
    this.touchDuck = false;
    this.input.onBlur();
    this.player.setDuck(false); // a duck key held while pausing must not stick after resume
    this._syncStateDom();
    if (!silent) this.announce(auto ? "Paused because the window lost focus." : "Paused.");
    return true;
  }

  resumeGame({ auto = false, silent = false } = {}) {
    if (this.state !== "paused") return false;
    this.state = "running";
    this.autoPaused = false;
    this._lastFrame = performance.now();
    this._syncStateDom();
    if (!silent) this.announce("Resumed.");
    return true;
  }

  togglePause() {
    if (this.state === "running") this.pauseGame();
    else if (this.state === "paused") this.resumeGame();
  }

  toggleMute() {
    this.audio.setMuted(!this.audio.muted);
    writeStorage(MUTED_KEY, this.audio.muted ? 1 : 0);
    this._syncMuteButtons();
    this.hud.flashMute(this.audio.muted);
    this.announce(this.audio.muted ? "Sound muted." : "Sound on.");
  }

  describeRoad() {
    if (this.state !== "running" && this.state !== "paused") {
      this.announce("Start a run to hear what is on the road ahead.");
      return;
    }
    const lanes = ["Left road", "Middle road", "Right road"];
    const parts = [];
    for (let lane = 0; lane < CFG.lanes; lane++) {
      let nearest = null;
      for (const o of this.obstacles.list) {
        if (o.lane !== lane) continue;
        if (o.z > 2.5 || o.z < -90) continue;
        if (!nearest || o.z > nearest.z) nearest = o;
      }
      if (!nearest) {
        parts.push(`${lanes[lane]}: clear`);
      } else if (nearest.kind === "cactus") {
        parts.push(`${lanes[lane]}: ${nearest.size} cactus, jump or change road`);
      } else if (nearest.yMin < 0.6) {
        parts.push(`${lanes[lane]}: low pterodactyl, jump or change road`);
      } else if (nearest.yMin < 1.25) {
        parts.push(`${lanes[lane]}: pterodactyl, duck or change road`);
      } else {
        parts.push(`${lanes[lane]}: high pterodactyl, harmless`);
      }
    }
    const text = `Road report. ${parts.join(". ")}.`;
    this.lastDescription = text;
    this.announce(text);
    if (this.settings.cues) this.audio.cue("describe", 0, 1);
  }

  /** Obstacle audio cues: short panned tones, one per dangerous obstacle. */
  updateCues() {
    if (!this.settings.cues) return;
    for (const o of this.obstacles.list) {
      if (this.cuedIds.has(o.id)) continue;
      if (o.z > 4 || o.z < -45) continue;
      const t = -o.z / Math.max(1, this.speed);
      if (t < 0.95 || t > 2.1) continue;
      let kind = null;
      if (o.kind === "cactus") kind = "jump";
      else if (o.yMin < 0.6) kind = "jump";
      else if (o.yMin < 1.25) kind = "duck";
      this.cuedIds.add(o.id);
      if (!kind) continue; // high pterodactyls are harmless: stay silent
      const pan = Math.max(-1, Math.min(1, (o.lane - 1) * 0.7));
      const played = this.audio.cue(kind, pan, 1);
      this.cueLog.push({
        kind,
        lane: o.lane,
        pan,
        obstacle: o.kind,
        level: o.level || o.size || null,
        time: this.runTime,
        played,
      });
      if (this.cueLog.length > 200) this.cueLog.shift();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Simulation                                                          */
  /* ------------------------------------------------------------------ */
  updateNight(dt) {
    let target;
    if (this.forceNight === 1) target = 1;
    else if (this.forceNight === 0) target = 0;
    else if (this.settings.reduceFlash) {
      // Reduce flashing: steady daylight, no night cycle.
      target = 0;
      this.nightUntil = -1;
    } else {
      if (this.state === "running" && this.distance >= this.nextNightAt) {
        this.nextNightAt += CFG.nightEvery;
        this.nightUntil = this.runTime + CFG.nightDuration;
      }
      target = this.runTime < this.nightUntil ? 1 : 0;
    }
    const rate = 1 / 1.6; // full day <-> night fade in about 1.6 s
    const diff = target - this.nightMix;
    const step = rate * dt;
    this.nightMix = Math.abs(diff) <= step ? target : this.nightMix + Math.sign(diff) * step;
  }

  /** Check the player's (single) box against every obstacle box. */
  checkCollisions() {
    if (this.settings.practice) return; // practice mode: obstacles are harmless
    const box = this.player.hitbox();
    const pBottom = box.y - box.hy;
    const pTop = box.y + box.hy;
    const list = this.obstacles.list;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      const reachZ = o.halfDepth + box.hz;
      if (o.z + reachZ < box.z) continue; // already behind the dino
      if (o.z - reachZ > box.z) continue; // still ahead
      if (Math.abs(o.x - box.x) > o.halfWidth + box.hx) continue;
      if (pBottom >= o.yMax || pTop <= o.yMin) continue;
      this.crash(o);
      return;
    }
  }

  crash(obstacle) {
    if (this.state !== "running") return;
    this.state = "crashed";
    this.crashTime = 0;
    this.autoPaused = false;
    this.touchDuck = false;
    this.finalScore = Math.floor(this.distance);
    this.finalDistance = this.distance;
    this.player.crash();
    this.cameraRig.shake(0.62);
    this.fx.crash(this.player.x, 0.4 + this.player.y, 0.1);
    this.audio.play("hit", 0.9);
    this.newRecord = this.finalScore > this.highScore;
    if (this.newRecord) {
      this.highScore = this.finalScore;
      writeStorage(HIGH_SCORE_KEY, this.highScore);
    }
    this.lastObstacle = obstacle || null;
    this._syncStateDom();
    const record = this.newRecord ? " New best score!" : "";
    this.announce(
      `Crashed at ${this.finalScore} points.${record} Press ${this.keyDisplay("restart", "Enter")} or jump to run again.`,
      true
    );
  }

  tick(dt) {
    this.time += dt;
    if (this.appEl.dataset.state !== this.state) this.appEl.dataset.state = this.state;
    const nightFlag = this.nightMix > 0.5 ? "1" : "0";
    if (this.appEl.dataset.night !== nightFlag) {
      this.appEl.dataset.night = nightFlag;
      this.htmlEl.dataset.night = nightFlag;
    }
    this.hud.update(dt);
    if (this.botEnabled) updateBot(this, dt);

    switch (this.state) {
      case "title": {
        this.updateNight(dt);
        this.player.update(dt, ATTRACT_SPEED, true);
        this.world.update(dt, ATTRACT_SPEED * dt, this.nightMix, this.camera, this.player.x);
        this.fx.update(dt);
        this.cameraRig.update(dt, this.player, true, true);
        break;
      }
      case "running": {
        this.runTime += dt;
        const preset = this.preset || SPEED_PRESETS.normal;
        this.speed = Math.min(preset.maxSpeed, this.speed + preset.accel * dt);
        this.distance += this.speed * dt;
        this.score = Math.floor(this.distance);

        while (this.distance >= this.nextMilestone) {
          const value = this.nextMilestone;
          this.hud.flashMilestone(value);
          this.audio.play("score", 0.7);
          if (!this.settings.reduceFlash) this.fx.milestone(this.player.x, this.player.y, -1.4);
          if (this.settings.announceMilestones) this.announce(`${value} points.`);
          this.nextMilestone += CFG.scoreEvery;
        }
        this.updateNight(dt);
        this.world.setMoonPhase(Math.floor(this.distance / 160) % 5);

        const phaseBefore = this.player.phase;
        this.player.update(dt, this.speed, true);
        // footstep dust whenever the stride cycle crosses a half-turn
        if (this.player.grounded && Math.floor(phaseBefore / Math.PI) !== Math.floor(this.player.phase / Math.PI)) {
          this.fx.footstep(this.player.x, this.speed);
        }

        this.obstacles.update(dt, this.speed);
        this.spawner.update(this.distance);
        this.updateCues();
        this.checkCollisions();
        if (this.state !== "running") break; // crashed this frame

        this.world.update(dt, this.speed * dt, this.nightMix, this.camera, this.player.x);
        this.fx.update(dt);
        this.cameraRig.update(dt, this.player, true);
        break;
      }
      case "crashed": {
        this.crashTime += dt;
        this.updateNight(dt);
        this.player.update(dt, 0, false);
        this.world.update(dt, 0, this.nightMix, this.camera, this.player.x);
        this.fx.update(dt);
        this.cameraRig.update(dt, this.player, false);
        break;
      }
      case "paused":
      default:
        break;
    }
  }

  _frame(now) {
    requestAnimationFrame(this._frame);
    const rawDt = (now - this._lastFrame) / 1000;
    this._lastFrame = now;
    const dt = Math.max(0, Math.min(0.05, rawDt));
    this.tick(dt);
    this.renderer.render(this.scene, this.camera);
    this.hud.render(this);

    this._frames++;
    if (this._frames === 2 && this.loadingEl) {
      this.loadingEl.classList.add("hidden");
      const el = this.loadingEl;
      setTimeout(() => el.remove(), 700);
    }
  }
}

/* ------------------------------ bootstrap ------------------------------ */
function boot() {
  const fallback = document.getElementById("webgl-error");
  let probe;
  try {
    probe = document.createElement("canvas");
    const gl = probe.getContext("webgl2") || probe.getContext("webgl");
    if (!gl) throw new Error("WebGL unavailable");
  } catch (error) {
    document.getElementById("loading")?.remove();
    if (fallback) fallback.hidden = false;
    console.error("Dino Run 3D needs WebGL:", error);
    return;
  }
  try {
    new Game();
  } catch (error) {
    document.getElementById("loading")?.remove();
    if (fallback) {
      fallback.hidden = false;
      const detail = fallback.querySelector("[data-detail]");
      if (detail) detail.textContent = String(error && error.message ? error.message : error);
    }
    throw error;
  }
}

if (document.readyState === "loading") window.addEventListener("DOMContentLoaded", boot);
else boot();
