/**
 * Keyboard + touch/pointer input.
 *
 * Keyboard defaults (physical key codes, layout independent; all remappable in
 * Options except the 1 / 2 / 3 direct camera shortcuts):
 *   Space / ArrowUp / W ............ jump  (start / restart too)
 *   A / ArrowLeft .................. road left
 *   D / ArrowRight ................. road right
 *   S / ArrowDown .................. duck (hold or toggle) / fast-fall in the air
 *   C .............................. cycle camera view
 *   1 / 2 / 3 ...................... pick camera view directly (fixed)
 *   P / Escape ..................... pause / resume
 *   Enter .......................... start / instant restart
 *   M .............................. mute / unmute
 *   V .............................. describe the road ahead (screen reader cue)
 *
 * Touch / mouse on the game canvas:
 *   tap ............................ jump / start / restart
 *   swipe left / right ............. change road
 *   swipe up ....................... jump
 *   swipe down ..................... duck / fast-fall
 *
 * Keys typed into form controls, the settings dialog or the key-remap capture
 * are ignored through the `shouldIgnoreKey` option.
 */
import { DEFAULT_KEYS, DIGIT_CAMERA } from "./settings.js";

const SWIPE_DISTANCE = 30;
const INTERACTIVE = "button, a, input, select, textarea, label, dialog, [contenteditable='true'], [role='button']";

export class Input {
  constructor(surface, handlers, options = {}) {
    this.surface = surface;
    this.handlers = handlers;
    this.options = options || {};
    this.duckKeys = new Set();
    this.duckHeld = false;
    this.duckToggle = false;
    this.duckMode = options.duckMode === "toggle" ? "toggle" : "hold";
    this.duckReleaseTimer = null;
    this.pointers = new Map();
    this.codeMap = new Map();

    this.onKeyDown = this.onKeyDown.bind(this);
    this.onKeyUp = this.onKeyUp.bind(this);
    this.onBlur = this.onBlur.bind(this);
    this.onPointerDown = this.onPointerDown.bind(this);
    this.onPointerMove = this.onPointerMove.bind(this);
    this.onPointerUp = this.onPointerUp.bind(this);
    this.onPointerCancel = this.onPointerCancel.bind(this);

    this.setBindings(options.keys || DEFAULT_KEYS);

    window.addEventListener("keydown", this.onKeyDown, { passive: false });
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    surface.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointermove", this.onPointerMove, { passive: false });
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.onPointerCancel);
    surface.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  /* ----------------------------- bindings ----------------------------- */

  /** Replace the key bindings (object: action -> array of KeyboardEvent.code). */
  setBindings(keys) {
    this.codeMap = new Map();
    const source = keys || DEFAULT_KEYS;
    for (const [action, list] of Object.entries(source)) {
      if (!Array.isArray(list)) continue;
      for (const code of list) {
        if (typeof code === "string" && code && !this.codeMap.has(code)) this.codeMap.set(code, action);
      }
    }
    this.clearDuck();
  }

  setDuckMode(mode) {
    this.duckMode = mode === "toggle" ? "toggle" : "hold";
    this.clearDuck();
  }

  shouldIgnore(event) {
    const fn = this.options.shouldIgnoreKey;
    if (typeof fn === "function") {
      try {
        if (fn(event)) return true;
      } catch {
        /* never let an ignore hook break input */
      }
    }
    return false;
  }

  /* ----------------------------- keyboard ----------------------------- */

  onKeyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (this.shouldIgnore(event)) return;
    const code = event.code;
    const action = this.codeMap.get(code);

    let handled = true;
    if (action === "jump") {
      event.preventDefault();
      if (!event.repeat) this.emit("onJump");
    } else if (action === "duck") {
      event.preventDefault();
      if (this.duckMode === "toggle") {
        if (!event.repeat) {
          this.duckToggle = !this.duckToggle;
          this.syncDuck();
        }
      } else {
        this.duckKeys.add(code);
        this.syncDuck();
      }
    } else if (action === "left") {
      event.preventDefault();
      if (!event.repeat) this.emit("onLeft");
    } else if (action === "right") {
      event.preventDefault();
      if (!event.repeat) this.emit("onRight");
    } else if (action === "camera") {
      event.preventDefault();
      if (!event.repeat) this.emit("onCamera", 1);
    } else if (action === "pause") {
      event.preventDefault();
      if (!event.repeat) this.emit("onPause");
    } else if (action === "restart") {
      event.preventDefault();
      if (!event.repeat) this.emit("onRestart");
    } else if (action === "mute") {
      event.preventDefault();
      if (!event.repeat) this.emit("onMute");
    } else if (action === "describe") {
      event.preventDefault();
      if (!event.repeat) this.emit("onDescribe");
    } else if (code in DIGIT_CAMERA) {
      if (!event.repeat) this.emit("onCameraSet", DIGIT_CAMERA[code]);
    } else {
      handled = false;
    }
    if (handled) this.emit("onActivity");
  }

  onKeyUp(event) {
    const action = this.codeMap.get(event.code);
    if (action === "duck" && this.duckMode === "hold") {
      if (this.duckKeys.delete(event.code)) this.syncDuck();
    }
  }

  onBlur() {
    this.duckKeys.clear();
    this.duckToggle = false;
    if (this.duckReleaseTimer !== null) {
      clearTimeout(this.duckReleaseTimer);
      this.duckReleaseTimer = null;
    }
    this.syncDuck();
    this.pointers.clear();
  }

  computeDuck() {
    return (
      this.duckKeys.size > 0 ||
      this.duckReleaseTimer !== null ||
      (this.duckMode === "toggle" && this.duckToggle)
    );
  }

  syncDuck() {
    const held = this.computeDuck();
    if (held !== this.duckHeld) {
      this.duckHeld = held;
      this.emit("onDuck", held);
    }
  }

  /** Forget every held / toggled duck input (pause, crash, start, mode change). */
  clearDuck() {
    this.duckKeys.clear();
    this.duckToggle = false;
    if (this.duckReleaseTimer !== null) {
      clearTimeout(this.duckReleaseTimer);
      this.duckReleaseTimer = null;
    }
    this.syncDuck();
  }

  /** Momentary duck (used by swipe down and the on-screen duck button). */
  quickDuck(duration = 0.5) {
    if (this.duckMode === "hold" && this.duckKeys.size > 0) return; // a key already holds duck
    if (this.duckReleaseTimer !== null) clearTimeout(this.duckReleaseTimer);
    this.duckReleaseTimer = setTimeout(() => {
      this.duckReleaseTimer = null;
      this.syncDuck();
    }, duration * 1000);
    this.syncDuck();
  }

  /* ----------------------------- pointer ------------------------------ */

  onPointerDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    const target = event.target;
    if (target && typeof target.closest === "function" && target.closest(INTERACTIVE)) return;
    this.emit("onActivity");
    this.emit("onSurfacePointer", event);
    const point = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      startTime: performance.now(),
      swiped: false,
    };
    this.pointers.set(event.pointerId, point);
    try {
      target.setPointerCapture?.(event.pointerId);
    } catch {
      /* ignore */
    }
  }

  onPointerMove(event) {
    const p = this.pointers.get(event.pointerId);
    if (!p || p.swiped) return;
    const dx = event.clientX - p.startX;
    const dy = event.clientY - p.startY;
    if (Math.hypot(dx, dy) < SWIPE_DISTANCE) return;
    p.swiped = true;
    if (Math.abs(dx) > Math.abs(dy) * 1.1) {
      this.emit(dx > 0 ? "onRight" : "onLeft");
    } else if (dy < 0) {
      this.emit("onJump");
    } else {
      this.emit("onDuckTap");
    }
  }

  onPointerUp(event) {
    const p = this.pointers.get(event.pointerId);
    if (!p) return;
    this.pointers.delete(event.pointerId);
    if (p.swiped) return;
    const moved = Math.hypot(event.clientX - p.startX, event.clientY - p.startY);
    const elapsed = performance.now() - p.startTime;
    if (moved < 14 && elapsed < 450) this.emit("onTap");
  }

  onPointerCancel(event) {
    this.pointers.delete(event.pointerId);
  }

  emit(name, ...args) {
    const fn = this.handlers[name];
    if (typeof fn === "function") fn(...args);
  }
}
