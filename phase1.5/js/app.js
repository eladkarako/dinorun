/**
 * Dino Runner — Phase 1.5 accessibility layer.
 *
 * This script turns the patched Chrome runner (js/game.js) into an accessible
 * game without touching its physics, scoring or sprites:
 *
 *   - settings dialog (native <dialog>, saved to localStorage)
 *   - game speed modes (normal / slow / gentle), toggle-duck, practice mode
 *   - key remapping (with swap on conflicts) and a dynamic controls legend
 *   - spoken game events through polite + assertive live regions
 *   - optional audio cues for obstacles (WebAudio beeps)
 *   - reduced motion, high contrast, reduce-flashing and large text
 *   - sound on/off and volume for the extracted Ogg effects
 *   - real Pause / Restart / Jump / Duck buttons and click-to-jump
 *   - polite pause on window blur (no surprise auto-resume by default)
 *
 * The runner calls into window.__dino15 (installed below, before game.js
 * runs) for events, collision handling, key blocking, sound and motion.
 */
(() => {
  "use strict";

  /* ------------------------------------------------------------------ */
  /* Constants, defaults and storage                                     */
  /* ------------------------------------------------------------------ */

  const STORAGE_KEY = "dino15-settings";
  const ACTIONS = ["jump", "duck", "pause", "restart"];
  const ACTION_LABELS = { jump: "Jump", duck: "Duck", pause: "Pause", restart: "Restart" };
  const PURE_MODIFIER_CODES = new Set([
    "ShiftLeft",
    "ShiftRight",
    "ControlLeft",
    "ControlRight",
    "AltLeft",
    "AltRight",
    "MetaLeft",
    "MetaRight",
    "CapsLock",
    "OSLeft",
    "OSRight",
  ]);
  const REJECTED_CODES = new Set(["F5", "F11", "F12"]);

  function mediaMatches(query) {
    try {
      return !!(window.matchMedia && window.matchMedia(query).matches);
    } catch (error) {
      return false;
    }
  }

  function keyLabel(code, key) {
    switch (code) {
      case "Space":
        return "Space";
      case "ArrowUp":
        return "↑";
      case "ArrowDown":
        return "↓";
      case "ArrowLeft":
        return "←";
      case "ArrowRight":
        return "→";
      case "Enter":
      case "NumpadEnter":
        return "Enter";
      case "Escape":
        return "Esc";
      case "Tab":
        return "Tab";
      case "Backspace":
        return "Backspace";
      case "Delete":
        return "Delete";
      case "ShiftLeft":
      case "ShiftRight":
        return "Shift";
      case "ControlLeft":
      case "ControlRight":
        return "Ctrl";
      case "AltLeft":
      case "AltRight":
        return "Alt";
      case "MetaLeft":
      case "MetaRight":
        return "Meta";
      default:
        break;
    }
    if (/^Key[A-Z]$/.test(code)) return code.slice(3);
    if (/^Digit[0-9]$/.test(code)) return code.slice(5);
    if (/^Numpad[0-9]$/.test(code)) return "Num " + code.slice(6);
    if (key && key.length === 1) return key.toUpperCase();
    if (key) return key;
    return code;
  }

  function makeBinding(code, keyCode, key) {
    return { code, keyCode, label: keyLabel(code, key) };
  }

  function defaultKeys() {
    return {
      jump: [makeBinding("Space", 32), makeBinding("ArrowUp", 38)],
      duck: [makeBinding("ArrowDown", 40)],
      pause: [makeBinding("KeyP", 80)],
      restart: [makeBinding("Enter", 13)],
    };
  }

  function defaultSettings() {
    return {
      speed: "normal",
      duck: "hold",
      practice: false,
      autoResume: false,
      milestones: true,
      cues: false,
      reducedMotion: mediaMatches("(prefers-reduced-motion: reduce)"),
      contrast: mediaMatches("(prefers-contrast: more)"),
      reduceFlash: false,
      largeText: false,
      sound: true,
      volume: 70,
      buttons: "auto",
      keys: defaultKeys(),
    };
  }

  function loadSettings() {
    const base = defaultSettings();
    let stored = null;
    try {
      stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "null");
    } catch (error) {
      stored = null;
    }
    if (!stored || typeof stored !== "object") return base;

    if (["normal", "slow", "gentle"].includes(stored.speed)) base.speed = stored.speed;
    if (["hold", "toggle"].includes(stored.duck)) base.duck = stored.duck;
    if (["auto", "always", "off"].includes(stored.buttons)) base.buttons = stored.buttons;

    const booleans = [
      "practice",
      "autoResume",
      "milestones",
      "cues",
      "reducedMotion",
      "contrast",
      "reduceFlash",
      "largeText",
      "sound",
    ];
    for (const key of booleans) {
      if (typeof stored[key] === "boolean") base[key] = stored[key];
    }
    if (Number.isFinite(stored.volume)) {
      base.volume = Math.max(0, Math.min(100, Math.round(stored.volume)));
    }
    if (stored.keys && typeof stored.keys === "object") {
      for (const action of ACTIONS) {
        const list = stored.keys[action];
        if (!Array.isArray(list) || list.length === 0) continue;
        const clean = [];
        for (const item of list) {
          if (!item || typeof item.code !== "string") continue;
          if (!Number.isFinite(item.keyCode) || item.keyCode <= 0) continue;
          if (item.code === "Escape" || item.code === "Tab") continue;
          const label =
            typeof item.label === "string" && item.label ? item.label : keyLabel(item.code);
          clean.push({ code: item.code, keyCode: item.keyCode, label });
        }
        if (clean.length) base.keys[action] = clean;
      }
    }
    return base;
  }

  let settings = loadSettings();

  function saveSettings() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch (error) {
      /* storage can be blocked; the settings still apply for this session */
    }
  }

  /* ------------------------------------------------------------------ */
  /* Runtime state                                                       */
  /* ------------------------------------------------------------------ */

  const dom = {};
  let runner = null;
  let runnerHooked = false;
  let uiState = "";
  let focusPausedAnnounced = false;
  let captureAction = null;
  let settingsPausedGame = false;
  let audioCtx = null;
  let cuedObstacles = new WeakSet();
  let polling = false;

  window.__dino15CueLog = [];

  function labelsOf(action) {
    return settings.keys[action].map((binding) => binding.label);
  }

  function primaryLabel(action) {
    return labelsOf(action)[0] || "?";
  }

  function applyDocument() {
    const root = document.documentElement;
    root.dataset.contrast = settings.contrast ? "high" : "normal";
    root.dataset.reducedMotion = settings.reducedMotion ? "true" : "false";
    root.dataset.reduceFlash = settings.reduceFlash ? "true" : "false";
    root.dataset.largeText = settings.largeText ? "true" : "false";
    root.dataset.buttons = settings.buttons;
    root.dataset.duck = settings.duck;
    root.dataset.speed = settings.speed;
    root.dataset.practice = settings.practice ? "true" : "false";
  }

  // Apply preferences to the document before the page paints / games starts.
  applyDocument();

  /* ------------------------------------------------------------------ */
  /* Spoken announcements                                                */
  /* ------------------------------------------------------------------ */

  function announce(message, assertive = false) {
    const el = assertive ? dom.srAlert : dom.srLive;
    if (!el || !message) return;
    el.textContent = "";
    window.setTimeout(() => {
      el.textContent = message;
    }, 40);
  }

  function onGameEvent(type, detail) {
    detail = detail || {};
    switch (type) {
      case "start":
        announce(
          "Game started." +
            (detail.practice ? " Practice mode is on: obstacles cannot end the run." : "")
        );
        break;
      case "restart":
        cuedObstacles = new WeakSet();
        announce("New run started.");
        break;
      case "crash": {
        let message = "Game over. Score " + detail.score + ". Best " + detail.best + ".";
        if (detail.newRecord) message += " New best score!";
        message +=
          " Press " + primaryLabel("restart") + " to run again.";
        announce(message, true);
        break;
      }
      case "pause":
        announce("Game paused.");
        break;
      case "resume":
        focusPausedAnnounced = false;
        announce("Game resumed.");
        break;
      case "autoPause":
        announce("Game paused because this window lost focus.");
        break;
      case "autoResume":
        focusPausedAnnounced = false;
        announce("Game resumed.");
        break;
      case "focusPaused":
        if (!focusPausedAnnounced) {
          focusPausedAnnounced = true;
          announce(
            "Still paused. Press " +
              primaryLabel("pause") +
              " or " +
              primaryLabel("jump") +
              " to resume."
          );
        }
        break;
      case "milestone":
        if (settings.milestones) announce("Score " + detail.score + ".");
        break;
      case "night":
        announce("Night has fallen. The page colours reversed.");
        break;
      case "day":
        break;
      default:
        break;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Audio: sound effects hook + obstacle cues                           */
  /* ------------------------------------------------------------------ */

  function ensureAudio() {
    if (audioCtx) return audioCtx;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
    } catch (error) {
      audioCtx = null;
    }
    return audioCtx;
  }

  function unlockAudio() {
    const ctx = ensureAudio();
    if (ctx && ctx.state === "suspended") {
      try {
        const resumed = ctx.resume();
        if (resumed && typeof resumed.catch === "function") resumed.catch(() => {});
      } catch (error) {
        /* ignore */
      }
    }
  }

  /** Called by the patched runner for every game sound effect. */
  function playSound(sound) {
    if (!sound) return true;
    if (!settings.sound) return true;
    const volume = (settings.volume / 100) * 0.7;
    if (volume <= 0) return true;
    try {
      const node = sound.cloneNode();
      node.volume = Math.max(0, Math.min(1, volume));
      const played = node.play();
      if (played && typeof played.catch === "function") played.catch(() => {});
    } catch (error) {
      /* sound is best effort */
    }
    return true;
  }

  function playTone(freq, duration, gain) {
    if (!audioCtx) return;
    try {
      if (audioCtx.state === "suspended") {
        const resumed = audioCtx.resume();
        if (resumed && typeof resumed.catch === "function") resumed.catch(() => {});
      }
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const amp = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now);
      const peak = Math.max(0.0002, gain);
      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.exponentialRampToValueAtTime(peak, now + 0.012);
      amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(amp);
      amp.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.03);
    } catch (error) {
      /* audio cues are best effort */
    }
  }

  function onObstacle(r, obstacle) {
    if (!settings.cues || !obstacle || cuedObstacles.has(obstacle)) return;
    if (!r || !r.tRex || !r.tRex.config || !r.playing) return;
    const dinoFront = r.tRex.xPos + r.tRex.config.width;
    const distance = obstacle.xPos - dinoFront;
    if (distance <= 0 || distance > 260) return;
    cuedObstacles.add(obstacle);

    const kind = obstacle.typeConfig ? obstacle.typeConfig.type : "cactus";
    let cue = "jump";
    if (kind === "pterodactyl") {
      if (obstacle.yPos >= 90) cue = "jump";
      else if (obstacle.yPos >= 60) cue = "duck";
      else return; // high flyer: nothing to do
    }
    const volume = settings.volume / 100;
    if (volume <= 0) return;
    const ctx = ensureAudio();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      try {
        const resumed = ctx.resume();
        if (resumed && typeof resumed.catch === "function") resumed.catch(() => {});
      } catch (error) {
        /* ignore */
      }
    }
    if (cue === "jump") playTone(880, 0.085, 0.13 * volume);
    else playTone(277, 0.14, 0.15 * volume);
    window.__dino15CueLog.push({
      cue,
      kind,
      obstacleY: obstacle.yPos,
      time: performance.now(),
    });
  }

  /* ------------------------------------------------------------------ */
  /* Hooks consumed by phase1.5/js/game.js                               */
  /* ------------------------------------------------------------------ */

  window.__dino15 = {
    onGameEvent,
    onObstacle,
    playSound,
    isToggleDuck: () => settings.duck === "toggle",
    ignoreCollision: () => settings.practice,
    reducedMotion: () => settings.reducedMotion,
    autoResumeOnFocus: () => settings.autoResume,
    shouldIgnoreKey: () => !!captureAction || !!(dom.dialog && dom.dialog.open),
    getSettings: () => JSON.parse(JSON.stringify(settings)),
  };

  /* ------------------------------------------------------------------ */
  /* DOM helpers                                                         */
  /* ------------------------------------------------------------------ */

  function fillKeys(el, labels) {
    if (!el) return;
    el.textContent = "";
    for (const label of labels) {
      const kbd = document.createElement("kbd");
      kbd.textContent = label;
      el.appendChild(kbd);
    }
  }

  function syncControls() {
    if (!dom.speed) return;
    dom.speed.value = settings.speed;
    dom.duck.value = settings.duck;
    dom.practice.checked = settings.practice;
    dom.autoResume.checked = settings.autoResume;
    dom.milestones.checked = settings.milestones;
    dom.cues.checked = settings.cues;
    dom.reducedMotion.checked = settings.reducedMotion;
    dom.contrast.checked = settings.contrast;
    dom.reduceFlash.checked = settings.reduceFlash;
    dom.largeText.checked = settings.largeText;
    dom.sound.checked = settings.sound;
    dom.volume.value = String(settings.volume);
    dom.volumeOutput.textContent = settings.volume + "%";
    dom.buttons.value = settings.buttons;
  }

  function renderLegend() {
    for (const action of ACTIONS) {
      const labels = labelsOf(action);
      fillKeys(dom["legend" + action[0].toUpperCase() + action.slice(1)], labels);
      fillKeys(dom["binding" + action[0].toUpperCase() + action.slice(1)], labels);
    }
    if (dom.touchJumpKey) dom.touchJumpKey.textContent = primaryLabel("jump");
    if (dom.touchDuckKey) dom.touchDuckKey.textContent = primaryLabel("duck");

    for (const button of dom.remapButtons) {
      const action = button.dataset.remap;
      if (!ACTION_LABELS[action]) continue;
      const labels = labelsOf(action);
      const capturing = captureAction === action;
      button.textContent = capturing
        ? "Press a key… (Esc cancels)"
        : "Change " + action + " key";
      button.setAttribute(
        "aria-label",
        capturing
          ? "Waiting for a new " + action + " key. Press Escape to cancel."
          : "Change " +
              action +
              " key, currently " +
              labels.join(" or ")
      );
      button.classList.toggle("is-capturing", capturing);
    }
  }

  function appendPromptParts(parts) {
    const el = dom.statusText;
    if (!el) return;
    el.textContent = "";
    for (const part of parts) {
      if (typeof part === "string") {
        el.appendChild(document.createTextNode(part));
      } else if (part && part.kbd) {
        const kbd = document.createElement("kbd");
        kbd.textContent = part.kbd;
        el.appendChild(kbd);
      } else if (part && part.pulse) {
        const dot = document.createElement("span");
        dot.className = "pulse";
        dot.setAttribute("aria-hidden", "true");
        el.appendChild(dot);
      }
    }
  }

  function renderPrompt() {
    if (!dom.statusText) return;
    const jumpKey = primaryLabel("jump");
    const pauseKey = primaryLabel("pause");
    const restartKey = primaryLabel("restart");

    let parts;
    if (uiState === "running") {
      parts = [
        { pulse: true },
        "Running — watch out for cacti" + (settings.practice ? " (practice mode)" : ""),
      ];
    } else if (uiState === "paused") {
      parts = [
        "Paused — press ",
        { kbd: jumpKey },
        " or ",
        { kbd: pauseKey },
        " to resume",
      ];
    } else if (uiState === "crashed") {
      parts = ["Game over — press ", { kbd: restartKey }, " or Jump to run again"];
    } else {
      parts = ["Press ", { kbd: jumpKey }, " to play"];
    }
    appendPromptParts(parts);

    if (dom.card) dom.card.dataset.state = uiState || "idle";

    if (dom.pauseButton) {
      dom.pauseButton.disabled = !(uiState === "running" || uiState === "paused");
      dom.pauseButton.textContent = uiState === "paused" ? "Resume" : "Pause";
      dom.pauseButton.setAttribute(
        "aria-label",
        uiState === "paused" ? "Resume game" : "Pause game"
      );
    }
    if (dom.restartButton) {
      dom.restartButton.disabled = !uiState || uiState === "idle";
    }
  }

  function readState() {
    const r = window.dinoRunner;
    if (!r) return "idle";
    if (r.crashed) return "crashed";
    if (r.playing) return "running";
    if (r.paused && r.activated) return "paused";
    return "idle";
  }

  function startPolling() {
    if (polling) return;
    polling = true;
    const step = () => {
      const next = readState();
      if (next !== uiState) {
        uiState = next;
        if (next !== "paused" && next !== "crashed") focusPausedAnnounced = false;
        renderPrompt();
      }
      window.requestAnimationFrame(step);
    };
    uiState = readState();
    renderPrompt();
    window.requestAnimationFrame(step);
  }

  function focusGame() {
    if (runner && runner.containerEl && typeof runner.containerEl.focus === "function") {
      try {
        runner.containerEl.focus({ preventScroll: false });
      } catch (error) {
        runner.containerEl.focus();
      }
    }
  }

  function shortcutFor(binding) {
    const code = binding.code;
    if (code === "Space") return "Space";
    if (code.startsWith("Arrow")) return code;
    if (code === "Enter" || code === "NumpadEnter") return "Enter";
    if (code.startsWith("Key")) return code.slice(3).toLowerCase();
    if (code.startsWith("Digit")) return code.slice(5);
    if (code.startsWith("Numpad")) return "Numpad" + code.slice(6);
    return binding.label;
  }

  function updateGameAria() {
    if (!runner || !runner.containerEl) return;
    const container = runner.containerEl;
    container.setAttribute("aria-label", "Dino Runner game");
    container.setAttribute("aria-roledescription", "game");
    container.setAttribute("aria-describedby", "game-instructions");
    container.setAttribute(
      "aria-keyshortcuts",
      settings.keys.jump.map(shortcutFor).join(" ")
    );
    container.removeAttribute("title");
  }

  /* ------------------------------------------------------------------ */
  /* Applying settings                                                   */
  /* ------------------------------------------------------------------ */

  function applySettings(options) {
    const save = !!(options && options.save);
    applyDocument();

    if (runner && runner.tRex) {
      const codes = window.__dino15Keycodes;
      if (codes) {
        for (const action of ACTIONS) {
          codes[action] = settings.keys[action].map((binding) => binding.keyCode);
        }
      }
      runner.practiceMode = settings.practice;
      if (runner.speedMode !== settings.speed && typeof runner.setSpeedMode === "function") {
        runner.setSpeedMode(settings.speed);
      }
      updateGameAria();
    }

    syncControls();
    renderLegend();
    renderPrompt();
    if (save) saveSettings();
  }

  /* ------------------------------------------------------------------ */
  /* Runner hookup                                                       */
  /* ------------------------------------------------------------------ */

  function setupRunner() {
    if (runnerHooked) return true;
    const r = window.dinoRunner;
    if (!r || !r.containerEl || !r.tRex || !r.canvas) return false;
    runner = r;
    runnerHooked = true;

    const container = r.containerEl;
    container.id = "dino-game";
    if (dom.skipLink) dom.skipLink.setAttribute("href", "#dino-game");

    // Click / tap the canvas to start or jump (touch keeps using the runner's
    // own touch handling; the on-screen buttons cover it too).
    r.canvas.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "touch") return;
      if (event.button !== undefined && event.button !== 0) return;
      if (captureAction || (dom.dialog && dom.dialog.open)) return;
      const live = window.dinoRunner;
      if (!live || live.crashed || live.paused) return;
      event.preventDefault();
      live.pressJump();
      focusGame();
    });

    return true;
  }

  function waitForRunner() {
    if (setupRunner()) {
      applySettings();
      return;
    }
    window.setTimeout(waitForRunner, 40);
  }

  /* ------------------------------------------------------------------ */
  /* Key remapping                                                       */
  /* ------------------------------------------------------------------ */

  function startCapture(action) {
    if (captureAction) return;
    captureAction = action;
    renderLegend();
    announce(
      "Listening for a new " +
        ACTION_LABELS[action].toLowerCase() +
        " key. Press Escape to cancel."
    );
  }

  function cancelCapture(announceIt) {
    if (!captureAction) return;
    const action = captureAction;
    captureAction = null;
    renderLegend();
    if (announceIt) announce(ACTION_LABELS[action] + " key unchanged.");
  }

  function applyNewBinding(action, newBinding) {
    const oldList = settings.keys[action].slice();
    let displaced = null;
    for (const other of ACTIONS) {
      if (other === action) continue;
      const before = settings.keys[other];
      const filtered = before.filter(
        (binding) => binding.code !== newBinding.code && binding.keyCode !== newBinding.keyCode
      );
      if (filtered.length === 0 && before.length > 0) displaced = other;
      settings.keys[other] = filtered;
    }
    settings.keys[action] = [newBinding];
    if (displaced && oldList.length) {
      settings.keys[displaced] = [oldList[0]];
    }
    captureAction = null;
    applySettings({ save: true });
    let message = ACTION_LABELS[action] + " key set to " + newBinding.label + ".";
    if (displaced && oldList.length) {
      message += " " + ACTION_LABELS[displaced] + " key is now " + oldList[0].label + ".";
    }
    announce(message);
  }

  function onCaptureKeyDown(event) {
    if (!captureAction) return;
    const action = captureAction;
    const code = event.code || "";

    if (code === "Tab") {
      // Cancel and let focus move on normally.
      captureAction = null;
      renderLegend();
      announce(ACTION_LABELS[action] + " key unchanged.");
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    if (event.repeat) return;

    if (code === "Escape" || event.key === "Escape") {
      cancelCapture(true);
      return;
    }
    if (PURE_MODIFIER_CODES.has(code)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) {
      announce("Key combinations can't be used. Press a single key.");
      return;
    }
    if (REJECTED_CODES.has(code)) {
      announce(keyLabel(code, event.key) + " is reserved by the browser. Press another key.");
      return;
    }
    const keyCode = event.keyCode || 0;
    if (!code || !keyCode) {
      announce("That key isn't supported. Press another key.");
      return;
    }
    applyNewBinding(action, {
      code,
      keyCode,
      label: keyLabel(code, event.key),
    });
  }

  /* ------------------------------------------------------------------ */
  /* Settings dialog                                                     */
  /* ------------------------------------------------------------------ */

  function openSettings() {
    if (!dom.dialog || dom.dialog.open) return;
    settingsPausedGame = false;
    if (runner && runner.playing && !runner.paused && !runner.crashed) {
      settingsPausedGame = !!runner.pauseGame();
    }
    if (typeof dom.dialog.showModal === "function") dom.dialog.showModal();
    else dom.dialog.setAttribute("open", "");
    // Always land on the first setting (showModal()'s default focus target is
    // the dialog itself in some browsers, which is not useful).
    const first = dom.speed || dom.closeSettings;
    if (first) first.focus();
  }

  function onDialogClose() {
    if (captureAction) {
      captureAction = null;
      renderLegend();
    }
    const shouldResume =
      settingsPausedGame && runner && runner.paused && !runner.crashed;
    settingsPausedGame = false;
    focusGame();
    if (shouldResume) runner.resumeGame();
  }

  function resetAllSettings() {
    settings = defaultSettings();
    captureAction = null;
    applySettings({ save: true });
    announce("All settings reset to defaults.");
  }

  /* ------------------------------------------------------------------ */
  /* DOM setup and event wiring                                          */
  /* ------------------------------------------------------------------ */

  function isFormLikeTarget(target) {
    if (!target || target === document || target === window) return false;
    if (target.isContentEditable) return true;
    const tag = target.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || tag === "BUTTON" || tag === "A") {
      return true;
    }
    return !!(target.closest && target.closest("dialog"));
  }

  function eventMatches(event, action) {
    const code = event.code || "";
    const keyCode = event.keyCode || 0;
    return settings.keys[action].some(
      (binding) =>
        (code && binding.code === code) || (!code && keyCode && binding.keyCode === keyCode)
    );
  }

  function isDuckDown() {
    const r = window.dinoRunner;
    return !!(r && r.tRex && r.tRex.ducking);
  }

  /** Pause shortcut (P by default). Ignored while the settings dialog is open. */
  function onPauseShortcut(event) {
    if (captureAction) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (dom.dialog && dom.dialog.open) return;
    if (isFormLikeTarget(event.target)) return;
    if (!runner || !eventMatches(event, "pause")) return;
    if (event.repeat) return;
    event.preventDefault();
    runner.togglePause();
  }

  function handleJumpButton() {
    if (!runner) return;
    runner.pressJump();
    focusGame();
  }

  function handleDuckPointerDown(event) {
    if (!runner) return;
    if (event.button !== undefined && event.button !== 0) return;
    event.preventDefault();
    if (settings.duck === "toggle") {
      if (isDuckDown()) runner.setDuckHeld(false);
      else runner.setDuckHeld(true);
    } else {
      runner.setDuckHeld(true);
      if (dom.duckButton) dom.duckButton.classList.add("is-pressed");
    }
    focusGame();
  }

  function releaseDuckPointer() {
    if (!runner) return;
    if (dom.duckButton) dom.duckButton.classList.remove("is-pressed");
    if (settings.duck === "toggle") return;
    const r = window.dinoRunner;
    // Only release a held duck while the run is live; pause / crash handle the pose.
    if (r && r.tRex && r.playing) r.setDuckHeld(false);
  }

  /** Keyboard / assistive-tech activation of the Duck button (click with detail 0). */
  function handleDuckClick(event) {
    if (!runner || event.detail !== 0) return;
    if (isDuckDown()) runner.setDuckHeld(false);
    else runner.setDuckHeld(true);
    focusGame();
  }

  function setupDom() {
    dom.card = document.getElementById("game-card");
    dom.statusText = document.getElementById("status-text");
    dom.srLive = document.getElementById("sr-live");
    dom.srAlert = document.getElementById("sr-alert");
    dom.skipLink = document.querySelector(".skip-link");
    dom.dialog = document.getElementById("settings-dialog");
    dom.settingsForm = document.getElementById("settings-form");
    dom.pauseButton = document.getElementById("pause-button");
    dom.restartButton = document.getElementById("restart-button");
    dom.openSettings = document.getElementById("open-settings");
    dom.openSettings2 = document.getElementById("open-settings-2");
    dom.jumpButton = document.getElementById("touch-jump");
    dom.duckButton = document.getElementById("touch-duck");
    dom.touchJumpKey = document.getElementById("touch-jump-key");
    dom.touchDuckKey = document.getElementById("touch-duck-key");
    dom.resetKeys = document.getElementById("reset-keys");
    dom.resetAll = document.getElementById("reset-all");
    dom.closeSettings = document.getElementById("close-settings");
    dom.remapButtons = Array.from(document.querySelectorAll("[data-remap]"));

    dom.legendJump = document.getElementById("legend-jump");
    dom.legendDuck = document.getElementById("legend-duck");
    dom.legendPause = document.getElementById("legend-pause");
    dom.legendRestart = document.getElementById("legend-restart");
    dom.bindingJump = document.getElementById("binding-jump");
    dom.bindingDuck = document.getElementById("binding-duck");
    dom.bindingPause = document.getElementById("binding-pause");
    dom.bindingRestart = document.getElementById("binding-restart");

    dom.speed = document.getElementById("set-speed");
    dom.duck = document.getElementById("set-duck");
    dom.practice = document.getElementById("set-practice");
    dom.autoResume = document.getElementById("set-autoresume");
    dom.milestones = document.getElementById("set-milestones");
    dom.cues = document.getElementById("set-cues");
    dom.reducedMotion = document.getElementById("set-reduced-motion");
    dom.contrast = document.getElementById("set-contrast");
    dom.reduceFlash = document.getElementById("set-reduce-flash");
    dom.largeText = document.getElementById("set-large-text");
    dom.sound = document.getElementById("set-sound");
    dom.volume = document.getElementById("set-volume");
    dom.volumeOutput = document.getElementById("volume-output");
    dom.buttons = document.getElementById("set-buttons");

    /* ---------------- settings form controls ---------------- */

    if (dom.speed) {
      dom.speed.addEventListener("change", () => {
        settings.speed = dom.speed.value;
        applySettings({ save: true });
      });
    }
    if (dom.duck) {
      dom.duck.addEventListener("change", () => {
        settings.duck = dom.duck.value;
        applySettings({ save: true });
      });
    }
    if (dom.buttons) {
      dom.buttons.addEventListener("change", () => {
        settings.buttons = dom.buttons.value;
        applySettings({ save: true });
      });
    }

    const checkboxes = [
      ["practice", dom.practice],
      ["autoResume", dom.autoResume],
      ["milestones", dom.milestones],
      ["cues", dom.cues],
      ["reducedMotion", dom.reducedMotion],
      ["contrast", dom.contrast],
      ["reduceFlash", dom.reduceFlash],
      ["largeText", dom.largeText],
      ["sound", dom.sound],
    ];
    for (const [key, el] of checkboxes) {
      if (!el) continue;
      el.addEventListener("change", () => {
        settings[key] = el.checked;
        if (key === "cues" && el.checked) unlockAudio();
        applySettings({ save: true });
      });
    }
    if (dom.volume) {
      dom.volume.addEventListener("input", () => {
        settings.volume = Math.max(0, Math.min(100, Number(dom.volume.value) || 0));
        if (dom.volumeOutput) dom.volumeOutput.textContent = settings.volume + "%";
        saveSettings();
      });
    }

    for (const button of dom.remapButtons) {
      button.addEventListener("click", () => startCapture(button.dataset.remap));
    }
    if (dom.resetKeys) {
      dom.resetKeys.addEventListener("click", () => {
        settings.keys = defaultKeys();
        captureAction = null;
        applySettings({ save: true });
        announce("Keys reset to defaults.");
      });
    }
    if (dom.resetAll) dom.resetAll.addEventListener("click", resetAllSettings);

    if (dom.dialog) {
      dom.dialog.addEventListener("close", onDialogClose);
      // Clicking the backdrop (outside the dialog box) closes it like Escape.
      dom.dialog.addEventListener("click", (event) => {
        if (event.target === dom.dialog) dom.dialog.close();
      });
    }
    if (dom.openSettings) dom.openSettings.addEventListener("click", openSettings);
    if (dom.openSettings2) dom.openSettings2.addEventListener("click", openSettings);

    /* ---------------- game buttons ---------------- */

    if (dom.skipLink) {
      dom.skipLink.addEventListener("click", (event) => {
        if (!runner) return;
        event.preventDefault();
        focusGame();
      });
    }
    if (dom.pauseButton) {
      dom.pauseButton.addEventListener("click", () => {
        if (!runner) return;
        runner.togglePause();
        focusGame();
      });
    }
    if (dom.restartButton) {
      dom.restartButton.addEventListener("click", () => {
        if (!runner) return;
        runner.restartRun();
        focusGame();
      });
    }
    if (dom.jumpButton) {
      dom.jumpButton.addEventListener("pointerdown", (event) => {
        if (event.button !== undefined && event.button !== 0) return;
        event.preventDefault();
        handleJumpButton();
      });
      dom.jumpButton.addEventListener("click", (event) => {
        if (event.detail === 0) handleJumpButton();
      });
    }
    if (dom.duckButton) {
      dom.duckButton.addEventListener("pointerdown", handleDuckPointerDown);
      dom.duckButton.addEventListener("click", handleDuckClick);
    }
    window.addEventListener("pointerup", releaseDuckPointer);
    window.addEventListener("pointercancel", releaseDuckPointer);
    window.addEventListener("blur", () => {
      if (dom.duckButton) dom.duckButton.classList.remove("is-pressed");
    });

    /* ---------------- keyboard listeners ---------------- */

    window.addEventListener("keydown", onCaptureKeyDown, true);
    window.addEventListener("keydown", onPauseShortcut, false);
    window.addEventListener("pointerdown", unlockAudio, { passive: true });
    window.addEventListener("keydown", unlockAudio, false);

    applySettings();
    startPolling();
    waitForRunner();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", setupDom);
  } else {
    setupDom();
  }
})();
