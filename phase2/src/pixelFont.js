/**
 * A tiny 5x7 pixel font + pixel-art drawing helpers for the HUD canvas.
 *
 * The HUD is drawn on a 2D canvas over the WebGL view with this hand-made
 * bitmap font, so the UI looks like crisp 8-bit lettering at any window size
 * without shipping (or loading) any font files.
 */

const RAW_GLYPHS = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00010", "00100", "00000", "00100"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "/": ["00001", "00001", "00010", "00100", "01000", "10000", "10000"],
  "\\": ["10000", "10000", "01000", "00100", "00010", "00001", "00001"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "<": ["00001", "00010", "00100", "01000", "00100", "00010", "00001"],
  ">": ["10000", "01000", "00100", "00010", "00100", "01000", "10000"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  "*": ["00000", "10101", "01110", "11111", "01110", "10101", "00000"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  "#": ["01010", "01010", "11111", "01010", "11111", "01010", "01010"],
  "[": ["01110", "01000", "01000", "01000", "01000", "01000", "01110"],
  "]": ["01110", "00010", "00010", "00010", "00010", "00010", "01110"],
  "^": ["00100", "01110", "10101", "00100", "00100", "00100", "00100"],
  "_": ["00000", "00000", "00000", "00000", "00000", "00000", "11111"],
};

export const GLYPH_W = 5;
export const GLYPH_H = 7;
const SPACING = 1; // in font pixels

/** char -> Uint8Array(7) of row bitmasks (bit 4 = leftmost pixel). */
const GLYPHS = new Map();
for (const [char, rows] of Object.entries(RAW_GLYPHS)) {
  const masks = new Uint8Array(GLYPH_H);
  for (let r = 0; r < GLYPH_H; r++) {
    let mask = 0;
    for (let c = 0; c < GLYPH_W; c++) {
      if (rows[r][c] === "1") mask |= 1 << (GLYPH_W - 1 - c);
    }
    masks[r] = mask;
  }
  GLYPHS.set(char, masks);
}
const FALLBACK = GLYPHS.get("?");

/** Width of `text` in CSS pixels at the given integer scale (pixel size). */
export function measureText(text, scale) {
  if (!text.length) return 0;
  return (text.length * (GLYPH_W + SPACING) - SPACING) * scale;
}

/** Height of one text line in CSS pixels. */
export function textHeight(scale) {
  return GLYPH_H * scale;
}

/**
 * Draw uppercase bitmap text.
 * (x, y) is the top-left (align "left"), top-centre ("center") or top-right
 * ("right") corner of the text block. All coordinates are CSS pixels.
 */
export function drawText(ctx, text, x, y, options = {}) {
  const {
    scale = 3,
    color = "#535353",
    align = "left",
    alpha = 1,
    shadow = null, // { color, dx, dy } in CSS pixels
    baseline = "top",
  } = options;
  const value = String(text).toUpperCase();
  const width = measureText(value, scale);
  const height = textHeight(scale);
  let originX = x;
  if (align === "center") originX = Math.round(x - width / 2);
  else if (align === "right") originX = Math.round(x - width);
  let originY = y;
  if (baseline === "middle") originY = Math.round(y - height / 2);
  else if (baseline === "bottom") originY = Math.round(y - height);

  const prevAlpha = ctx.globalAlpha;
  ctx.globalAlpha = prevAlpha * alpha;

  const paint = (offsetX, offsetY, fill) => {
    ctx.fillStyle = fill;
    for (let i = 0; i < value.length; i++) {
      const glyph = GLYPHS.get(value[i]) || FALLBACK;
      const glyphX = originX + offsetX + i * (GLYPH_W + SPACING) * scale;
      for (let row = 0; row < GLYPH_H; row++) {
        const mask = glyph[row];
        if (!mask) continue;
        // Merge horizontal runs of pixels into one fillRect per run.
        let col = 0;
        while (col < GLYPH_W) {
          if (mask & (1 << (GLYPH_W - 1 - col))) {
            let end = col + 1;
            while (end < GLYPH_W && mask & (1 << (GLYPH_W - 1 - end))) end++;
            ctx.fillRect(
              glyphX + col * scale,
              originY + offsetY + row * scale,
              (end - col) * scale,
              scale
            );
            col = end;
          } else {
            col++;
          }
        }
      }
    }
  };

  if (shadow) {
    paint(Math.round(shadow.dx || 0), Math.round(shadow.dy || 0), shadow.color || "rgba(0,0,0,0.25)");
  }
  paint(0, 0, color);
  ctx.globalAlpha = prevAlpha;
  return width;
}

/** Pixel-art rectangle with chopped (stepped) corners. */
export function pixelRect(ctx, x, y, w, h, fill, cut = 0) {
  ctx.fillStyle = fill;
  if (cut <= 0) {
    ctx.fillRect(x, y, w, h);
    return;
  }
  ctx.fillRect(x + cut, y, w - cut * 2, h);
  ctx.fillRect(x, y + cut, cut, h - cut * 2);
  ctx.fillRect(x + w - cut, y + cut, cut, h - cut * 2);
}

/** Pixel-art panel: chopped-corner fill plus optional stepped border. */
export function pixelPanel(ctx, x, y, w, h, options = {}) {
  const { fill = "rgba(255,255,255,0.92)", border = null, borderWidth = 0, cut = 6, shadow = null } = options;
  const bx = Math.round(x);
  const by = Math.round(y);
  const bw = Math.round(w);
  const bh = Math.round(h);
  if (shadow) {
    pixelRect(ctx, bx + shadow.dx, by + shadow.dy, bw, bh, shadow.color, cut + (borderWidth || 0));
  }
  if (border && borderWidth > 0) {
    pixelRect(ctx, bx, by, bw, bh, border, cut + borderWidth);
    const b = borderWidth;
    pixelRect(ctx, bx + b, by + b, bw - b * 2, bh - b * 2, fill, Math.max(0, cut + b - 2 * b + 1));
  } else {
    pixelRect(ctx, bx, by, bw, bh, fill, cut);
  }
}

/** Small key-cap drawn with the pixel font, returns its width. */
export function drawKey(ctx, label, x, y, scale, colors) {
  const padX = Math.round(scale * 1.1);
  const padY = Math.round(scale * 0.8);
  const textW = measureText(label, scale);
  const w = textW + padX * 2;
  const h = GLYPH_H * scale + padY * 2;
  pixelRect(ctx, x, y, w, h, colors.keyFill, Math.max(2, scale));
  // stepped border
  const b = Math.max(1, Math.round(scale / 2));
  ctx.fillStyle = colors.keyBorder;
  ctx.fillRect(x + b * 2, y, w - b * 4, b);
  ctx.fillRect(x + b * 2, y + h - b * 2, w - b * 4, b * 2);
  ctx.fillRect(x, y + b * 2, b, h - b * 4);
  ctx.fillRect(x + w - b, y + b * 2, b, h - b * 4);
  drawText(ctx, label, x + padX, y + padY, { scale, color: colors.keyText });
  return w;
}
