import { CFG } from "./config.js";
import { TEXT_SIZES } from "./settings.js";
import { drawText, measureText, textHeight, pixelPanel, pixelRect, drawKey, GLYPH_H } from "./pixelFont.js";

/* ----------------------------- colour utils ----------------------------- */

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Blend two "#rrggbb" colours and return "rgb(r,g,b)". */
export function mixHex(dayHex, nightHex, t) {
  const a = hexToRgb(dayHex);
  const b = hexToRgb(nightHex);
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `rgb(${r},${g},${bl})`;
}

function mixHexAlpha(dayHex, nightHex, t, alpha) {
  const a = hexToRgb(dayHex);
  const b = hexToRgb(nightHex);
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `rgba(${r},${g},${bl},${alpha})`;
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const pad5 = (n) => String(Math.max(0, Math.floor(n))).padStart(5, "0");

/**
 * All in-game UI is painted on a 2D canvas over the WebGL view with a custom
 * pixel font: score, HI score, camera badge, milestone popups, title screen,
 * pause screen and the game-over panel.
 */
export class Hud {
  constructor(canvas, game) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.game = game;
    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this.time = 0;
    this.touch = false;
    try {
      this.touch = window.matchMedia("(pointer: coarse)").matches;
    } catch {
      this.touch = false;
    }
    this.milestone = { text: "", time: -99 };
    this.cameraFlash = -99;
    this.muteFlash = -99;
    this.toast = { text: "", time: -99 };
    this.uiScale = 1; // accessibility: large / extra-large HUD text
    this.reduceFlash = false;
    this.vw = 1; // virtual (scaled) HUD size used for layout
    this.vh = 1;
  }

  /** Apply the accessibility display options (HUD scale, reduced flashing). */
  applySettings(settings = {}) {
    const size = TEXT_SIZES[settings.textSize] || TEXT_SIZES.normal;
    this.uiScale = size.scale;
    this.reduceFlash = !!(settings.reduceFlash || settings.reducedMotion);
  }

  keyLabel(game, action, fallback) {
    return typeof game.keyLabel === "function" ? game.keyLabel(action) : fallback;
  }

  keyPair(game, action, fallback) {
    return typeof game.keyPair === "function" ? game.keyPair(action) : fallback;
  }

  resize(width, height, dpr) {
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(width * dpr));
    this.canvas.height = Math.max(1, Math.round(height * dpr));
  }

  get compact() {
    // Layout decisions use the virtual (scaled) HUD size, so large-text mode
    // reflows into the compact layout instead of overflowing.
    return this.vw < 680 || this.vh < 470;
  }

  flashMilestone(value) {
    this.milestone = { text: String(value), time: this.time };
  }

  flashCamera() {
    this.cameraFlash = this.time;
  }

  flashMute(muted) {
    this.muteFlash = this.time;
    this.toast = { text: muted ? "SOUND OFF" : "SOUND ON", time: this.time };
  }

  flashToast(text) {
    this.toast = { text, time: this.time };
  }

  update(dt) {
    this.time += dt;
  }

  /* ----------------------------- palette ----------------------------- */

  theme() {
    const mix = typeof this.game.visualNightMix === "function" ? this.game.visualNightMix() : this.game.nightMix;
    const day = mix < 0.5;
    const s = this.game.settings || {};
    if (s.colorblind) {
      // Blue / amber palette: safe for red-green and blue-yellow colour vision deficiencies.
      return {
        mix,
        ink: mixHex("#1a1a1a", "#f5f7fb", mix),
        dim: mixHex("#3d3d3d", "#c3cde3", mix),
        accent: mixHex("#0b57d0", "#ffb000", mix),
        panelFill: mixHexAlpha("#fbfaf6", "#0b1220", mix, 0.97),
        panelBorder: mixHex("#1a1a1a", "#f5f7fb", mix),
        keyFill: day ? "#ffffff" : "#101a2c",
        keyBorder: mixHex("#1a1a1a", "#c3cde3", mix),
        keyText: mixHex("#1a1a1a", "#f5f7fb", mix),
        shadow: day ? "rgba(20,20,20,0.28)" : "rgba(0,0,0,0.55)",
        shadowSoft: day ? "rgba(20,20,20,0.2)" : "rgba(0,0,0,0.45)",
        veil: day ? "rgba(244,242,236," : "rgba(4,7,15,",
        border: mixHex("#b9b5ab", "#2c3750", mix),
      };
    }
    if (s.contrast === "high") {
      // Maximum legibility: pure black / white with deeper borders.
      return {
        mix,
        ink: mixHex("#000000", "#ffffff", mix),
        dim: mixHex("#1f1f1f", "#e6ecff", mix),
        accent: mixHex("#7a3e00", "#ffdf66", mix),
        panelFill: mixHexAlpha("#ffffff", "#000000", mix, 1),
        panelBorder: mixHex("#000000", "#ffffff", mix),
        keyFill: day ? "#ffffff" : "#000000",
        keyBorder: mixHex("#000000", "#ffffff", mix),
        keyText: mixHex("#000000", "#ffffff", mix),
        shadow: day ? "rgba(0,0,0,0.35)" : "rgba(0,0,0,0.7)",
        shadowSoft: day ? "rgba(0,0,0,0.25)" : "rgba(0,0,0,0.6)",
        veil: day ? "rgba(255,255,255," : "rgba(0,0,0,",
        border: mixHex("#6b6b6b", "#8fa0c4", mix),
      };
    }
    return {
      mix,
      ink: mixHex("#535353", "#f2f2f2", mix),
      dim: mixHex("#8d8b86", "#9aa7c4", mix),
      accent: mixHex("#d4931a", "#ffd166", mix),
      panelFill: mixHexAlpha("#fbfaf6", "#111827", mix, 0.95),
      panelBorder: mixHex("#535353", "#e8e8e8", mix),
      keyFill: day ? "#ffffff" : "#1e2839",
      keyBorder: mixHex("#535353", "#c9d2e6", mix),
      keyText: mixHex("#535353", "#f2f2f2", mix),
      shadow: day ? "rgba(70,70,70,0.30)" : "rgba(0,0,0,0.55)",
      shadowSoft: day ? "rgba(70,70,70,0.22)" : "rgba(0,0,0,0.45)",
      veil: day ? "rgba(244,242,236," : "rgba(4,7,15,",
      border: mixHex("#d9d5cb", "#2c3750", mix),
    };
  }

  /* ------------------------------- frame ------------------------------ */

  render(game) {
    const ctx = this.ctx;
    const ui = this.uiScale || 1;
    // Draw in a virtual coordinate space scaled by uiScale, so large text
    // layouts still fit the same screen (and reflow using the virtual size).
    this.vw = this.width / ui;
    this.vh = this.height / ui;
    this.reduceFlash = !!(game.settings && (game.settings.reduceFlash || game.settings.reducedMotion));
    ctx.setTransform(this.dpr * ui, 0, 0, this.dpr * ui, 0, 0);
    ctx.clearRect(0, 0, this.vw, this.vh);
    ctx.imageSmoothingEnabled = false;

    const theme = this.theme();
    const state = game.state;

    if (state === "title") {
      this.drawTitle(ctx, game, theme);
    } else if (state === "running") {
      // nothing extra during normal play
    } else if (state === "paused") {
      this.drawPause(ctx, game, theme);
    } else if (state === "crashed") {
      this.drawGameOver(ctx, game, theme);
    }

    // score, camera badge and milestone popups are drawn on every screen
    // (the title screen shows the HI score in the corner just like the 2D game)
    this.drawScore(ctx, game, theme);
    this.drawCameraBadge(ctx, game, theme);
    this.drawMilestone(ctx, game, theme);

    // small toast ("SOUND OFF") in the corner during play
    if (state === "running") this.drawToast(ctx, theme);
  }

  drawScore(ctx, game, theme) {
    const w = this.vw;
    const compact = this.compact;
    const scale = compact ? 2 : 3;
    const margin = compact ? 12 : 26;
    const top = compact ? 12 : 20;
    const score = Math.floor(game.score);
    const hi = Math.max(game.highScore, score);
    const flashing = !this.reduceFlash && this.time - this.milestone.time < 1.0;
    const text = `HI ${pad5(hi)}  ${pad5(score)}`;
    drawText(ctx, text, w - margin, top, {
      scale,
      align: "right",
      color: flashing ? theme.accent : theme.ink,
      shadow: { color: theme.shadowSoft, dx: Math.max(1, scale * 0.6), dy: Math.max(1, scale * 0.6) },
    });
  }

  drawCameraBadge(ctx, game, theme) {
    const compact = this.compact;
    const left = compact ? 12 : 24;
    const top = compact ? 12 : 20;
    const scale = 2;
    const views = CFG.views;
    const camKey = this.keyLabel(game, "camera", "C");
    const label = `${game.cameraRig.index + 1}/${views.length} ${game.cameraRig.label}`;
    const text = compact ? `CAM ${label}` : `[${camKey}] CAM ${label}`;
    const flashing = !this.reduceFlash && this.time - this.cameraFlash < 0.6;
    drawText(ctx, text, left, top, {
      scale,
      color: flashing ? theme.accent : theme.dim,
      shadow: { color: theme.shadowSoft, dx: 1, dy: 1 },
    });
    let extraY = top + textHeight(scale) + 8;
    if (game.audio.muted) {
      drawText(ctx, "MUTED", left, extraY, {
        scale: 2,
        color: !this.reduceFlash && this.time - this.muteFlash < 0.8 ? theme.accent : theme.dim,
        shadow: { color: theme.shadowSoft, dx: 1, dy: 1 },
      });
      extraY += textHeight(2) + 8;
    }
    if (game.settings && game.settings.practice) {
      drawText(ctx, "PRACTICE", left, extraY, {
        scale: 2,
        color: theme.accent,
        shadow: { color: theme.shadowSoft, dx: 1, dy: 1 },
      });
    }
  }

  drawMilestone(ctx, game, theme) {
    const age = this.time - this.milestone.time;
    if (age > 1.05) return;
    const t = age / 1.05;
    const reduce = this.reduceFlash;
    const alpha = reduce ? (t < 0.78 ? 1 : 1 - smooth(0.78, 1, t)) : t < 0.12 ? t / 0.12 : 1 - smooth(0.55, 1, t);
    const w = this.vw;
    const h = this.vh;
    const scale = this.compact ? 5 : 7;
    const y = reduce ? h * 0.2 : h * 0.2 - t * 26;
    const pop = reduce ? 1 : t < 0.14 ? 1 + (1 - t / 0.14) * 0.25 : 1;
    drawText(ctx, this.milestone.text, w / 2, y, {
      scale: Math.max(1, Math.round(scale * pop)),
      align: "center",
      color: theme.accent,
      alpha,
      shadow: { color: theme.shadow, dx: 3, dy: 3 },
    });
    drawText(ctx, "POINTS", w / 2, y + textHeight(scale) + 6, {
      scale: 2,
      align: "center",
      color: theme.ink,
      alpha: alpha * 0.9,
      shadow: { color: theme.shadowSoft, dx: 1, dy: 1 },
    });
  }

  drawToast(ctx, theme) {
    const age = this.time - this.toast.time;
    if (age > 1.3 || !this.toast.text) return;
    const reduce = this.reduceFlash;
    const alpha = reduce ? (age < 0.9 ? 1 : 1 - smooth(0.9, 1.3, age)) : age < 0.15 ? age / 0.15 : 1 - smooth(0.9, 1.3, age);
    const w = this.vw;
    const h = this.vh;
    drawText(ctx, this.toast.text, w / 2, reduce ? h * 0.64 : h * 0.64 - age * 14, {
      scale: this.compact ? 3 : 4,
      align: "center",
      color: theme.ink,
      alpha: alpha * 0.92,
      shadow: { color: theme.shadowSoft, dx: 2, dy: 2 },
    });
  }

  /* ------------------------------ title ------------------------------- */

  drawTitle(ctx, game, theme) {
    const w = this.vw;
    const h = this.vh;
    const compact = this.compact;
    const short = h < 560;

    // soft gradient at the bottom so the controls panel reads well
    const grad = ctx.createLinearGradient(0, h * 0.45, 0, h);
    grad.addColorStop(0, `${theme.veil}0)`);
    grad.addColorStop(1, `${theme.veil}${theme.mix < 0.5 ? 0.55 : 0.7})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, h * 0.45, w, h * 0.55);

    // ---- title ----
    let titleScale = Math.max(3, Math.min(8, Math.floor(Math.min(w / 130, h / 62))));
    const titleY = Math.round(h * (compact ? 0.22 : 0.24));
    const partA = "DINO RUN ";
    const partB = "3D";
    const totalW = measureText(partA + partB, titleScale);
    const startX = Math.round(w / 2 - totalW / 2);
    const titleShadow = { color: theme.shadow, dx: Math.round(titleScale * 0.55), dy: Math.round(titleScale * 0.55) };
    drawText(ctx, partA, startX, titleY, { scale: titleScale, color: theme.ink, shadow: titleShadow });
    drawText(ctx, partB, startX + measureText(partA, titleScale), titleY, {
      scale: titleScale,
      color: theme.accent,
      shadow: titleShadow,
    });

    // little pixel rex "running" underline: a row of stepped blocks
    const lineY = titleY + textHeight(titleScale) + Math.round(titleScale * 0.9);
    const seg = compact ? 6 : 10;
    const blocks = compact ? 9 : 13;
    const lineW = blocks * seg * 2 - seg;
    const lineX = Math.round(w / 2 - lineW / 2);
    for (let i = 0; i < blocks; i++) {
      const pulse = this.reduceFlash ? 1 : 0.55 + 0.45 * Math.sin(this.time * 5 - i * 0.55);
      ctx.globalAlpha = clamp01(pulse);
      ctx.fillStyle = i % 2 === 0 ? theme.ink : theme.accent;
      ctx.fillRect(lineX + i * seg * 2, lineY, seg, Math.max(3, Math.round(seg * 0.45)));
    }
    ctx.globalAlpha = 1;

    // ---- subtitle ----
    const sub = compact ? "CHROME DINO - NOW IN 3D" : "THE CHROME OFFLINE DINO, NOW IN 3D";
    const subScale = compact ? 2 : 2;
    const subY = lineY + (compact ? 16 : 24);
    drawText(ctx, sub, w / 2, subY, {
      scale: subScale,
      align: "center",
      color: theme.dim,
      shadow: { color: theme.shadowSoft, dx: 1, dy: 1 },
    });

    // ---- blinking start prompt ----
    const promptText = this.touch ? "TAP TO RUN" : `PRESS ${this.keyLabel(game, "jump", "SPACE")} TO RUN`;
    const promptScale = compact ? 2 : 3;
    const promptY = subY + textHeight(subScale) + (compact ? 22 : 44);
    const blinkOn = this.reduceFlash || (this.time % 1.15) / 1.15 < 0.72;
    if (blinkOn) {
      drawText(ctx, promptText, w / 2, promptY, {
        scale: promptScale,
        align: "center",
        color: theme.ink,
        shadow: { color: theme.shadow, dx: 2, dy: 2 },
      });
      // pixel arrows on both sides of the prompt (pulse inwards)
      const pw = measureText(promptText, promptScale);
      const gapPx = compact ? 12 : 18;
      const s = compact ? 3 : 4;
      const arrowW = 4 * s;
      const arrowH = 7 * s;
      const top = Math.round(promptY + (textHeight(promptScale) - arrowH) / 2);
      const nudge = this.reduceFlash ? 0 : Math.round((Math.sin(this.time * 5.2) * 0.5 + 0.5) * s * 0.8);
      const leftTip = Math.round(w / 2 - pw / 2 - gapPx - arrowW) + nudge;
      const rightTip = Math.round(w / 2 + pw / 2 + gapPx + arrowW) - nudge;
      ctx.fillStyle = theme.accent;
      for (let r = 0; r < 7; r++) {
        const half = 4 - Math.abs(3 - r); // 1,2,3,4,3,2,1
        const ww = half * s;
        // left-pointing arrow: tip on the left
        ctx.fillRect(leftTip + (4 - half) * s, top + r * s, ww, s);
        // right-pointing arrow: tip on the right
        ctx.fillRect(rightTip - (4 - half) * s - ww, top + r * s, ww, s);
      }
    }

    // ---- controls panel (always reflects the current key bindings) ----
    const k = (action, fallback) => this.keyLabel(game, action, fallback);
    const kp = (action, fallback) => this.keyPair(game, action, fallback);
    const rows = this.touch
      ? [
          ["TAP", "JUMP"],
          ["SWIPE L / R", "SWITCH ROAD"],
          ["SWIPE DOWN", "DUCK / DIVE"],
          ["BUTTONS", "SEE BELOW"],
        ]
      : compact
      ? [
          [k("jump", "SPACE"), "JUMP"],
          [`${k("left", "A")} / ${k("right", "D")}`, "SWITCH ROAD"],
          [k("duck", "S"), "DUCK / DIVE"],
          [k("camera", "C"), "CAMERA"],
          [k("pause", "P"), "PAUSE"],
        ]
      : [
          [kp("jump", "SPACE / UP"), "JUMP"],
          [`${k("left", "A")} / ${k("right", "D")}`, "SWITCH ROAD"],
          [kp("duck", "S / DOWN"), "DUCK + FAST FALL"],
          [k("camera", "C"), "CAMERA VIEW"],
          [k("pause", "P"), "PAUSE"],
          [k("mute", "M"), "MUTE"],
        ];

    const keyScale = compact ? 2 : 2;
    const labelScale = compact ? 2 : 2;
    const rowH = textHeight(keyScale) + (compact ? 8 : 11);
    const padX = compact ? 14 : 22;
    const padY = compact ? 12 : 18;
    const colGap = compact ? 14 : 22;

    // measure columns
    let keyColW = 0;
    let labelColW = 0;
    const keyPadX = Math.round(keyScale * 1.1);
    for (const [key, label] of rows) {
      keyColW = Math.max(keyColW, measureText(key, keyScale) + keyPadX * 2);
      labelColW = Math.max(labelColW, measureText(label, labelScale));
    }
    const panelW = Math.min(w - 20, keyColW + colGap + labelColW + padX * 2);
    const panelH = rows.length * rowH - (compact ? 8 : 11) + padY * 2;
    const panelX = Math.round(w / 2 - panelW / 2);
    // Keep the panel clear of the DOM controls: touch devices stack the touch
    // pad and the toolbar (two rows) at the bottom, desktops show one row at most.
    const touchInset = this.touch ? 132 : game.settings && game.settings.buttons === "always" ? 58 : 0;
    const panelY = Math.round(h - panelH - (compact ? 12 : 26) - touchInset);
    const showPanel = panelY > promptY + textHeight(promptScale) + 8;

    if (showPanel) {
      pixelPanel(ctx, panelX, panelY, panelW, panelH, {
        fill: theme.panelFill,
        border: theme.panelBorder,
        borderWidth: 2,
        cut: 8,
        shadow: { dx: 5, dy: 5, color: theme.shadowSoft },
      });
      const keyColors = { keyFill: theme.keyFill, keyBorder: theme.keyBorder, keyText: theme.keyText };
      // columns are laid out inside the panel, centred as a block
      const contentW = keyColW + colGap + labelColW;
      const blockX = Math.round(panelX + (panelW - contentW) / 2) + 2;
      const keyPadY = Math.round(keyScale * 0.8);
      rows.forEach(([key, label], i) => {
        const rowTop = panelY + padY + i * rowH;
        const keyW = measureText(key, keyScale) + keyPadX * 2;
        const keyX = Math.round(blockX + (keyColW - keyW) / 2);
        drawKey(ctx, key, keyX, rowTop + 1, keyScale, keyColors);
        // hover bump: keys pop a little when their action fires
        drawText(ctx, label, blockX + keyColW + colGap, rowTop + keyPadY + 1, {
          scale: labelScale,
          color: theme.ink,
        });
      });
      // notch pixels for a pixel-art panel feel
      ctx.fillStyle = theme.panelBorder;
      ctx.fillRect(panelX + 14, panelY + panelH - 2, 18, 2);
      ctx.fillRect(panelX + panelW - 32, panelY + panelH - 2, 18, 2);
    }

    // best score on the title screen
    if (game.highScore > 0 && showPanel) {
      drawText(ctx, `BEST ${pad5(game.highScore)}`, w / 2, panelY - (compact ? 22 : 30), {
        scale: 2,
        align: "center",
        color: theme.accent,
        shadow: { color: theme.shadowSoft, dx: 1, dy: 1 },
      });
    }
  }

  /* ------------------------------ pause ------------------------------- */

  drawPause(ctx, game, theme) {
    const w = this.vw;
    const h = this.vh;
    ctx.fillStyle = `rgba(0,0,0,${theme.mix < 0.5 ? 0.3 : 0.46})`;
    ctx.fillRect(0, 0, w, h);
    const compact = this.compact;
    const panelW = Math.min(w - 28, compact ? 330 : 460);
    const panelH = compact ? 150 : 186;
    const px = Math.round(w / 2 - panelW / 2);
    const py = Math.round(h / 2 - panelH / 2);
    pixelPanel(ctx, px, py, panelW, panelH, {
      fill: theme.panelFill,
      border: theme.panelBorder,
      borderWidth: 3,
      cut: 10,
      shadow: { dx: 6, dy: 6, color: theme.shadow },
    });
    const titleScale = compact ? 5 : 6;
    drawText(ctx, "PAUSED", w / 2, py + (compact ? 26 : 34), {
      scale: titleScale,
      align: "center",
      color: theme.ink,
    });
    const blink = this.reduceFlash || (this.time % 1.2) / 1.2 < 0.78;
    const pauseKey = this.keyLabel(game, "pause", "P");
    const camKey = this.keyLabel(game, "camera", "C");
    if (blink) {
      drawText(ctx, this.touch ? "TAP PAUSE TO RESUME" : `PRESS ${pauseKey} TO RESUME`, w / 2, py + panelH - (compact ? 48 : 58), {
        scale: compact ? 1.5 : 2,
        align: "center",
        color: theme.accent,
      });
    }
    drawText(ctx, `${camKey} CHANGES THE CAMERA ANY TIME`, w / 2, py + panelH - (compact ? 26 : 32), {
      scale: compact ? 1.5 : 2,
      align: "center",
      color: theme.dim,
    });
  }

  /* ---------------------------- game over ----------------------------- */

  drawGameOver(ctx, game, theme) {
    if (game.crashTime < 0.32) return;
    const appear = smooth(0.32, 0.72, game.crashTime);
    const w = this.vw;
    const h = this.vh;
    const compact = this.compact;

    ctx.save();
    ctx.globalAlpha = appear;
    ctx.fillStyle = `rgba(0,0,0,${(theme.mix < 0.5 ? 0.18 : 0.34) * appear})`;
    ctx.fillRect(0, 0, w, h);

    const panelW = Math.min(w - 24, compact ? 350 : 580);
    const rowH = compact ? 36 : 46;
    const panelH = compact ? 280 : 360;
    const px = Math.round(w / 2 - panelW / 2);
    const py = Math.round(h / 2 - panelH / 2 - (compact ? 6 : 14) + (1 - appear) * 18);

    pixelPanel(ctx, px, py, panelW, panelH, {
      fill: theme.panelFill,
      border: theme.panelBorder,
      borderWidth: 3,
      cut: 12,
      shadow: { dx: 7, dy: 7, color: theme.shadow },
    });

    const cx = w / 2;
    const titleScale = compact ? 4 : 5;
    drawText(ctx, "GAME OVER", cx, py + (compact ? 22 : 28), {
      scale: titleScale,
      align: "center",
      color: theme.ink,
    });

    // dashed pixel divider
    const divY = py + (compact ? 22 : 28) + textHeight(titleScale) + (compact ? 12 : 16);
    ctx.fillStyle = theme.panelBorder;
    for (let x = px + 26; x < px + panelW - 26; x += 14) {
      ctx.fillRect(x, divY, 8, 2);
    }

    // score rows
    const innerPad = compact ? 30 : 48;
    const labelScale = compact ? 2 : 3;
    const valueScale = compact ? 3 : 4;
    const row1 = divY + (compact ? 18 : 22);
    drawText(ctx, "SCORE", px + innerPad, row1 + (codeHeight(valueScale) - textHeight(labelScale)) / 2, {
      scale: labelScale,
      color: theme.dim,
    });
    drawText(ctx, pad5(game.finalScore), px + panelW - innerPad, row1, {
      scale: valueScale,
      align: "right",
      color: theme.ink,
    });
    const row2 = row1 + rowH + (compact ? 8 : 10);
    drawText(ctx, "BEST", px + innerPad, row2 + (codeHeight(valueScale) - textHeight(labelScale)) / 2, {
      scale: labelScale,
      color: theme.dim,
    });
    drawText(ctx, pad5(game.highScore), px + panelW - innerPad, row2, {
      scale: valueScale,
      align: "right",
      color: game.newRecord ? theme.accent : theme.ink,
    });

    // NEW BEST tag
    const tagY = row2 + textHeight(valueScale) + (compact ? 10 : 14);
    if (game.newRecord) {
      const pulse = this.reduceFlash || Math.sin(this.time * 8) > -0.35;
      drawText(ctx, "* NEW BEST! *", cx, tagY - (compact ? 2 : 4), {
        scale: compact ? 2 : 3,
        align: "center",
        color: theme.accent,
        alpha: pulse ? 1 : 0.55,
      });
    } else {
      drawText(ctx, `DISTANCE ${Math.floor(game.finalDistance)} M`, cx, tagY + (compact ? 0 : 4), {
        scale: compact ? 1.5 : 2,
        align: "center",
        color: theme.dim,
      });
    }

    // restart prompt
    const promptY = py + panelH - (compact ? 64 : 84);
    const blink = this.reduceFlash || (this.time % 1.15) / 1.15 < 0.84;
    const restartKey = this.keyLabel(game, "restart", "ENTER");
    const jumpKey = this.keyLabel(game, "jump", "SPACE");
    const camKey = this.keyLabel(game, "camera", "C");
    if (blink) {
      drawText(ctx, this.touch ? "TAP TO RUN AGAIN" : `PRESS ${restartKey} TO RUN AGAIN`, cx, promptY, {
        scale: compact ? 2 : 3,
        align: "center",
        color: theme.accent,
      });
    }
    drawText(ctx, this.touch ? `OR PRESS ${jumpKey}` : `${jumpKey} OR TAP ALSO RESTARTS  -  ${camKey}: CAMERA`, cx, py + panelH - (compact ? 28 : 34), {
      scale: compact ? 1.4 : 2,
      align: "center",
      color: theme.dim,
    });

    ctx.restore();
  }
}

/** Round the label baseline to the nearest value-scale row for tidy alignment. */
function codeHeight(scale) {
  return GLYPH_H * scale;
}

void pixelRect;
