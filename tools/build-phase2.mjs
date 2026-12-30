#!/usr/bin/env node
/**
 * Phase 2 bundler.
 *
 * Bundles `phase2/src/main.js` (Three.js + our game code) into a plain classic
 * script next to `phase2/index.html`, so the page works straight from file://
 * (no ES modules, no fetch):
 *
 *   phase2/game.js            (IIFE bundle, minified)
 *   phase2/assets/sounds/*    (copied from the files ripped in phase 1)
 *   phase2/assets/favicon.png (copied from phase 1)
 *
 * Usage: node tools/build-phase2.mjs [--watch]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const phase1 = path.join(root, "phase1");
const phase2 = path.join(root, "phase2");
const watch = process.argv.includes("--watch");

/* Static assets: the sounds extracted in phase 1 (plus their MP3 / M4A
   fallbacks) are reused as-is. */
fs.mkdirSync(path.join(phase2, "assets", "sounds"), { recursive: true });
for (const base of ["button-press", "hit", "score-reached"]) {
  for (const ext of [".ogg", ".mp3", ".m4a"]) {
    const file = base + ext;
    fs.copyFileSync(path.join(phase1, "assets", "sounds", file), path.join(phase2, "assets", "sounds", file));
  }
}
fs.copyFileSync(path.join(phase1, "assets", "favicon.png"), path.join(phase2, "assets", "favicon.png"));

const options = {
  entryPoints: [path.join(phase2, "src", "main.js")],
  outfile: path.join(phase2, "game.js"),
  bundle: true,
  format: "iife",
  target: ["es2020"],
  minify: true,
  legalComments: "eof",
  logLevel: "info",
  banner: {
    js: "/* Dino Run 3D - Phase 2. Built from phase2/src with Three.js (MIT). */",
  },
};

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  console.log("Watching phase2/src ... (reload the page after each rebuild)");
} else {
  const started = Date.now();
  await esbuild.build(options);
  const size = fs.statSync(path.join(phase2, "game.js")).size;
  console.log(`Built phase2/game.js (${(size / 1024).toFixed(0)} kB) in ${Date.now() - started} ms`);
}
