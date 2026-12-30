/**
 * Phase 2 accessibility settings: defaults, validation and localStorage.
 *
 * Everything here is DOM-free on purpose so the input layer and the tests can
 * import it without touching the page. Existing Phase 2 storage keys
 * (`dino-run3d-high-score`, `dino-run3d-muted`) are untouched; the new options
 * live under `dino-run3d-settings`.
 */

export const SETTINGS_KEY = "dino-run3d-settings";

/** Remappable actions, in the order they appear in the settings dialog. */
export const KEY_ACTIONS = [
  { id: "jump", label: "Jump / start" },
  { id: "duck", label: "Duck / fast-fall" },
  { id: "left", label: "Move one road left" },
  { id: "right", label: "Move one road right" },
  { id: "camera", label: "Change camera view" },
  { id: "pause", label: "Pause / resume" },
  { id: "restart", label: "Start / restart" },
  { id: "mute", label: "Mute / unmute sound" },
  { id: "describe", label: "Describe the road ahead" },
];

/**
 * Default key bindings (physical KeyboardEvent.code values, layout independent).
 * The first entries match the original Phase 2 defaults exactly.
 */
export const DEFAULT_KEYS = {
  jump: ["Space", "ArrowUp", "KeyW"],
  duck: ["KeyS", "ArrowDown"],
  left: ["KeyA", "ArrowLeft"],
  right: ["KeyD", "ArrowRight"],
  camera: ["KeyC"],
  pause: ["KeyP", "Escape"],
  restart: ["Enter", "NumpadEnter"],
  mute: ["KeyM"],
  describe: ["KeyV"],
};

/** Fixed direct-camera shortcuts (1 / 2 / 3). Not remappable, always on. */
export const DIGIT_CAMERA = {
  Digit1: 0,
  Digit2: 1,
  Digit3: 2,
  Numpad1: 0,
  Numpad2: 1,
  Numpad3: 2,
};

/**
 * Difficulty / speed presets. "normal" is the original Phase 2 tuning.
 * gapScale widens (or tightens) the distance between procedural waves.
 */
export const SPEED_PRESETS = {
  gentle: {
    label: "Gentle",
    startSpeed: 6,
    maxSpeed: 12.5,
    accel: 0.04,
    clearTime: 3.4,
    gapScale: 1.6,
  },
  slow: {
    label: "Slow",
    startSpeed: 7.5,
    maxSpeed: 16.5,
    accel: 0.055,
    clearTime: 3,
    gapScale: 1.25,
  },
  normal: {
    label: "Normal",
    startSpeed: 9,
    maxSpeed: 22,
    accel: 0.075,
    clearTime: 2.6,
    gapScale: 1,
  },
  fast: {
    label: "Fast",
    startSpeed: 11,
    maxSpeed: 26,
    accel: 0.095,
    clearTime: 2.2,
    gapScale: 0.88,
  },
};

export const TEXT_SIZES = {
  normal: { label: "Normal", scale: 1 },
  large: { label: "Large", scale: 1.25 },
  xlarge: { label: "Extra large", scale: 1.5 },
};

export const CAMERA_NAMES = ["Close", "Chase", "High"];

export function cloneKeys(keys) {
  const out = {};
  for (const action of Object.keys(DEFAULT_KEYS)) {
    out[action] = Array.isArray(keys && keys[action]) ? keys[action].slice() : DEFAULT_KEYS[action].slice();
  }
  return out;
}

/**
 * Fresh defaults. `env` may be `{ reducedMotion: boolean, contrast: boolean }`
 * detected from the operating system preferences.
 */
export function defaultSettings(env = {}) {
  return {
    speed: "normal",
    duckMode: "hold",
    practice: false,
    autoPause: true,
    autoResume: false,
    announceMilestones: true,
    cues: false,
    volume: 70,
    reducedMotion: !!env.reducedMotion,
    contrast: env.contrast ? "high" : "normal",
    colorblind: false,
    reduceFlash: false,
    textSize: "normal",
    buttons: "auto",
    cameraView: 1, // remembered camera preset (0-based)
    keys: cloneKeys(DEFAULT_KEYS),
  };
}

function pickEnum(value, allowed, fallback) {
  return typeof value === "string" && allowed.includes(value) ? value : fallback;
}

function pickBool(value, fallback) {
  return typeof value === "boolean" ? value : fallback;
}

/** Merge arbitrary stored data into a valid settings object. */
export function sanitizeSettings(raw, env = {}) {
  const d = defaultSettings(env);
  if (!raw || typeof raw !== "object") return d;

  const out = { ...d };
  out.speed = pickEnum(raw.speed, Object.keys(SPEED_PRESETS), d.speed);
  out.duckMode = pickEnum(raw.duckMode, ["hold", "toggle"], d.duckMode);
  out.practice = pickBool(raw.practice, d.practice);
  out.autoPause = pickBool(raw.autoPause, d.autoPause);
  out.autoResume = pickBool(raw.autoResume, d.autoResume);
  out.announceMilestones = pickBool(raw.announceMilestones, d.announceMilestones);
  out.cues = pickBool(raw.cues, d.cues);
  out.reducedMotion = pickBool(raw.reducedMotion, d.reducedMotion);
  out.contrast = pickEnum(raw.contrast, ["normal", "high"], d.contrast);
  out.colorblind = pickBool(raw.colorblind, d.colorblind);
  out.reduceFlash = pickBool(raw.reduceFlash, d.reduceFlash);
  out.textSize = pickEnum(raw.textSize, Object.keys(TEXT_SIZES), d.textSize);
  out.buttons = pickEnum(raw.buttons, ["auto", "always", "off"], d.buttons);

  if (typeof raw.volume === "number" && Number.isFinite(raw.volume)) {
    out.volume = Math.max(0, Math.min(100, Math.round(raw.volume)));
  }
  if (typeof raw.cameraView === "number" && Number.isInteger(raw.cameraView) && raw.cameraView >= 0 && raw.cameraView <= 2) {
    out.cameraView = raw.cameraView;
  }

  if (raw.keys && typeof raw.keys === "object") {
    for (const action of Object.keys(DEFAULT_KEYS)) {
      const list = raw.keys[action];
      if (
        Array.isArray(list) &&
        list.length > 0 &&
        list.every((code) => typeof code === "string" && code.length > 0 && code.length <= 32)
      ) {
        out.keys[action] = [...new Set(list)].slice(0, 4);
      }
    }
  }
  return out;
}

export function loadSettings(env = {}) {
  let raw = null;
  try {
    const text = window.localStorage.getItem(SETTINGS_KEY);
    if (text) raw = JSON.parse(text);
  } catch {
    /* private mode / corrupted JSON: fall back to defaults */
  }
  return sanitizeSettings(raw, env);
}

export function saveSettings(settings) {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* storage unavailable: settings still work for this session */
  }
}

/** Detect OS-level preferences used as defaults for the motion / contrast options. */
export function detectEnvironment() {
  const media = (query) => {
    try {
      return typeof window.matchMedia === "function" && window.matchMedia(query).matches;
    } catch {
      return false;
    }
  };
  return {
    reducedMotion: media("(prefers-reduced-motion: reduce)"),
    contrast: media("(prefers-contrast: more)"),
  };
}

/* ------------------------------------------------------------------ */
/* Key labels                                                          */
/* ------------------------------------------------------------------ */

/** Short uppercase labels for the pixel-font HUD (ASCII glyphs only). */
const HUD_LABELS = {
  Space: "SPACE",
  ArrowUp: "UP",
  ArrowDown: "DOWN",
  ArrowLeft: "LEFT",
  ArrowRight: "RIGHT",
  Enter: "ENTER",
  NumpadEnter: "ENTER",
  Escape: "ESC",
  Tab: "TAB",
  Backspace: "BKSP",
  Delete: "DEL",
  Insert: "INS",
  Home: "HOME",
  End: "END",
  PageUp: "PGUP",
  PageDown: "PGDN",
  ShiftLeft: "LSHIFT",
  ShiftRight: "RSHIFT",
  ControlLeft: "LCTRL",
  ControlRight: "RCTRL",
  AltLeft: "LALT",
  AltRight: "RALT",
  MetaLeft: "META",
  MetaRight: "META",
  CapsLock: "CAPS",
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backquote: "`",
};

export function codeLabel(code) {
  if (!code) return "?";
  if (HUD_LABELS[code]) return HUD_LABELS[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad[0-9]$/.test(code)) return "NUM" + code.slice(6);
  const cleaned = String(code).toUpperCase().replace(/[^A-Z0-9]/g, "");
  return cleaned.slice(0, 6) || "?";
}

/** Friendly labels for the DOM dialog / instructions. */
const DISPLAY_LABELS = {
  Space: "Space",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Enter: "Enter",
  NumpadEnter: "Num Enter",
  Escape: "Esc",
  Tab: "Tab",
  Backspace: "Backspace",
  Delete: "Delete",
  Insert: "Insert",
  Home: "Home",
  End: "End",
  PageUp: "Page Up",
  PageDown: "Page Down",
  ShiftLeft: "Left Shift",
  ShiftRight: "Right Shift",
  ControlLeft: "Left Ctrl",
  ControlRight: "Right Ctrl",
  AltLeft: "Left Alt",
  AltRight: "Right Alt",
  MetaLeft: "Meta",
  MetaRight: "Meta",
  CapsLock: "Caps Lock",
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backquote: "`",
};

export function codeDisplay(code) {
  if (!code) return "?";
  if (DISPLAY_LABELS[code]) return DISPLAY_LABELS[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad[0-9]$/.test(code)) return "Num " + code.slice(6);
  return String(code);
}

/** Token suitable for the aria-keyshortcuts attribute. */
export function ariaKeyToken(code) {
  if (!code) return "";
  if (code === "Space") return "Space";
  if (code === "Enter" || code === "NumpadEnter") return "Enter";
  if (code === "Escape") return "Escape";
  if (code === "Tab") return "Tab";
  if (/^Arrow(Up|Down|Left|Right)$/.test(code)) return code;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad[0-9]$/.test(code)) return code.slice(6);
  if (code === "Minus") return "-";
  if (code === "Equal") return "=";
  return "";
}
