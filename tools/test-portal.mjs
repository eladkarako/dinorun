#!/usr/bin/env node
/**
 * Portal + static-hosting test.
 *
 * Checks the root index.html that links all three phases:
 *   - static: three cards in order (phase 2, phase 1.5, phase 1), relative-only
 *     references, every referenced file exists, .nojekyll present, no base64
 *   - file://: open from disk, axe scan (desktop + mobile), keyboard focus ring,
 *     screenshots docs/screenshots/portal.png and portal-mobile.png
 *   - GitHub Pages simulation: serve the repo unchanged under a /dino-pages/
 *     sub-path and click through every card, checking the sub-path survives
 *     navigation and every request stays under it with no 404s.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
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

/* ------------------------------------------------------------------ */
/* Static checks                                                       */
/* ------------------------------------------------------------------ */
console.log("Portal static checks");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
check(!/data:[\w/+.-]+;base64,/i.test(html), "index.html contains no base64 data URIs");
check(fs.existsSync(path.join(root, ".nojekyll")), ".nojekyll exists at the repository root (GitHub Pages uploads files as-is)");

const cardHrefs = [...html.matchAll(/<a\b[^>]*class="card"[^>]*href="([^"]+)"/g)].map((m) => m[1]);
check(cardHrefs.length === 3, `portal has 3 phase cards (${cardHrefs.length})`);
check(
  cardHrefs.join(" | ") === "phase2/index.html | phase1.5/index.html | phase1/index.html",
  `cards are ordered 3D -> accessible 2D -> original 2D (${cardHrefs.join(", ")})`
);

const refs = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
const external = refs.filter((r) => /^[a-z][a-z0-9+.-]*:/i.test(r) || r.startsWith("//"));
const rootAbsolute = refs.filter((r) => r.startsWith("/"));
check(external.length === 0 && rootAbsolute.length === 0, `every href/src is relative (${refs.length} refs; no absolute or root-relative URLs)`);
const missingRefs = refs.filter((r) => !fs.existsSync(path.join(root, r.split("#")[0].split("?")[0])));
check(missingRefs.length === 0, "every referenced file exists on disk", missingRefs.join(", "));

const bundlePath = path.join(root, "phase2", "game.js");
const bundle = fs.readFileSync(bundlePath, "utf8");
check(bundle.length > 300 * 1024 && bundle.includes("Three.js"), "built phase2/game.js bundle is committed (Three.js inline, > 300 kB)");
for (const page of ["phase1", "phase1.5", "phase2"]) {
  check(fs.existsSync(path.join(root, page, "index.html")), `${page}/index.html exists`);
}
check(/<html[^>]*\blang="en"/.test(html) && /<meta[^>]*name="viewport"/.test(html), "portal declares language and a responsive viewport");
check((html.match(/<h1\b/g) || []).length === 1 && (html.match(/<h2\b/g) || []).length === 3, "portal has one h1 and three card h2 headings");
check(/<ul class="cards">/.test(html) && (html.match(/<li>/g) || []).length === 3, "cards are marked up as a 3-item list");

/* ------------------------------------------------------------------ */
/* Browser helpers                                                     */
/* ------------------------------------------------------------------ */
const axeSource = fs.readFileSync(path.join(root, "node_modules", "axe-core", "axe.min.js"), "utf8");
const browser = await chromium.launch({ executablePath, headless: true });
const allErrors = [];
let axeChecks = 0;

function watch(page, errors) {
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console: ${msg.text().slice(0, 240)}`);
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("requestfailed", (req) => errors.push(`requestfailed: ${req.url()} (${req.failure()?.errorText})`));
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
    };
  });
  axeChecks++;
  check(results.violations.length === 0, `axe (${label}): 0 violations (${results.passes} rules passed)`, JSON.stringify(results.violations));
}

/* ------------------------------------------------------------------ */
/* A. file:// portal                                                   */
/* ------------------------------------------------------------------ */
console.log("\nA. Portal from disk (file://, 1280x900 desktop + 390x760 mobile)");
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  watch(page, errors);
  allErrors.push(errors);
  await page.goto(pathToFileURL(path.join(root, "index.html")).href, { waitUntil: "load" });
  await sleep(250);

  const desktop = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll("a.card"));
    return {
      cards: cards.map((a) => ({
        href: a.getAttribute("href"),
        tag: a.querySelector(".tag").textContent.trim(),
        title: a.querySelector("h2").textContent.trim(),
        cta: a.querySelector(".cta").textContent.trim(),
        width: Math.round(a.getBoundingClientRect().width),
        height: Math.round(a.getBoundingClientRect().height),
        top: Math.round(a.getBoundingClientRect().top),
        imageOk: a.querySelector("img").complete && a.querySelector("img").naturalWidth > 0,
      })),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      bodyBg: getComputedStyle(document.body).backgroundColor,
    };
  });
  check(desktop.cards.length === 3 && desktop.cards.every((c) => c.imageOk), "all 3 cards render with their screenshots");
  check(desktop.cards.map((c) => c.title).join(" | ") === "Dino Run 3D | Dino Runner: Accessible Edition | Chrome Dino (2D)", `card titles: ${desktop.cards.map((c) => c.title).join(" | ")}`);
  check(desktop.cards.map((c) => c.tag).join(" | ") === "PHASE 2 - THREE.JS | PHASE 1.5 - ACCESSIBLE 2D | PHASE 1 - ORIGINAL", `card tags: ${desktop.cards.map((c) => c.tag).join(" | ")}`);
  check(new Set(desktop.cards.map((c) => c.top)).size === 1 && desktop.cards.every((c) => c.width > 280), "on desktop the 3 cards sit side by side at equal width");
  check(desktop.overflow <= 0, `desktop portal has no horizontal overflow (${desktop.overflow}px)`);
  await runAxe(page, "portal desktop");
  await page.screenshot({ path: path.join(docs, "portal.png") });

  await page.keyboard.press("Tab");
  const focus = await page.evaluate(() => {
    const el = document.activeElement;
    const css = getComputedStyle(el);
    return { className: el.className, href: el.getAttribute("href"), outlineStyle: css.outlineStyle, outlineWidth: css.outlineWidth };
  });
  check(focus.className === "card" && focus.href === "phase2/index.html", "first Tab focuses the first phase card");
  check(focus.outlineStyle !== "none" && parseFloat(focus.outlineWidth) >= 3, `keyboard focus shows a visible outline (${focus.outlineStyle} ${focus.outlineWidth})`);
  check(errors.length === 0, "no console/page/request errors on the desktop portal", errors.slice(0, 4).join(" | "));
  await context.close();

  const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const mobile = await mobileCtx.newPage();
  const mErrors = [];
  watch(mobile, mErrors);
  allErrors.push(mErrors);
  await mobile.goto(pathToFileURL(path.join(root, "index.html")).href, { waitUntil: "load" });
  await sleep(250);
  const md = await mobile.evaluate(() => {
    const cards = Array.from(document.querySelectorAll("a.card")).map((a) => {
      const r = a.getBoundingClientRect();
      return { left: r.left, right: r.right, top: Math.round(r.top), width: Math.round(r.width), imageOk: a.querySelector("img").naturalWidth > 0 };
    });
    return {
      cards,
      vw: window.innerWidth,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  check(md.cards.length === 3 && md.cards.every((c) => c.imageOk), "mobile portal renders all 3 cards with their screenshots");
  check(md.cards.every((c) => c.left >= 0 && c.right <= md.vw), "mobile cards stay inside the viewport");
  check(new Set(md.cards.map((c) => c.top)).size === 3, "mobile cards stack in a single column");
  check(md.overflow <= 0, `mobile portal has no horizontal overflow (${md.overflow}px)`);
  await runAxe(mobile, "portal mobile");
  await mobile.screenshot({ path: path.join(docs, "portal-mobile.png"), fullPage: true });
  check(mErrors.length === 0, "no console/page/request errors on the mobile portal", mErrors.slice(0, 4).join(" | "));
  await mobileCtx.close();
}

/* ------------------------------------------------------------------ */
/* B. GitHub Pages simulation: static upload under a sub-path          */
/* ------------------------------------------------------------------ */
console.log("\nB. GitHub Pages simulation (repo served unchanged under /dino-pages/)");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};
const BASE = "/dino-pages/";
const requests = [];
const server = http.createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    res.writeHead(400).end("bad request");
    return;
  }
  requests.push(pathname);
  if (!pathname.startsWith(BASE)) {
    res.writeHead(404).end("outside the published sub-path");
    return;
  }
  let rel = pathname.slice(BASE.length);
  if (rel === "" || rel.endsWith("/")) rel += "index.html";
  const file = path.normalize(path.join(root, rel));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404).end("not found");
    return;
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const siteBase = `http://127.0.0.1:${port}${BASE}`;
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  const badResponses = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console: ${msg.text().slice(0, 240)}`);
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("requestfailed", (req) => errors.push(`requestfailed: ${req.url()} (${req.failure()?.errorText})`));
  page.on("response", (res) => {
    if (res.status() >= 400) badResponses.push(`${res.status()} ${res.url()}`);
  });

  await page.goto(`${siteBase}index.html`, { waitUntil: "load" });
  await sleep(250);
  const served = await page.evaluate(() => ({
    cards: Array.from(document.querySelectorAll("a.card")).map((a) => a.getAttribute("href")),
    imagesOk: Array.from(document.querySelectorAll("a.card img")).every((img) => img.complete && img.naturalWidth > 0),
  }));
  check(served.cards.length === 3 && served.imagesOk, "portal + screenshots load from the /dino-pages/ sub-path");
  check(served.cards.every((h) => !h.startsWith("/") && !/^[a-z]+:/i.test(h)), "cards keep relative hrefs when served from a sub-path");

  // Click through each card exactly as a visitor would.
  const visits = [
    { href: "phase1.5/index.html", marker: () => !!document.getElementById("game") || !!window.__dinoRunner, title: /Dino Runner/i },
    { href: "phase2/index.html", marker: () => !!window.__dino3d && window.__dino3d._frames > 2, title: /Dino Run 3D/i },
    { href: "phase1/index.html", marker: () => !!document.getElementById("runner") || document.title.length > 0, title: /Dino/i },
  ];
  for (const visit of visits) {
    await page.goto(`${siteBase}index.html`, { waitUntil: "load" });
    await page.locator(`a.card[href="${visit.href}"]`).click();
    await page.waitForURL((u) => u.pathname === `${BASE}${visit.href}`, { timeout: 10000 });
    await page.waitForFunction(visit.marker, null, { timeout: 15000 });
    await page.waitForLoadState("load");
    const info = await page.evaluate(() => ({
      title: document.title,
      url: location.href,
      badRefs: Array.from(document.querySelectorAll("[href], [src]"))
        .map((el) => el.getAttribute("href") || el.getAttribute("src"))
        .filter((v) => v && (v.startsWith("/") || /^https?:/i.test(v))),
    }));
    check(info.url.startsWith(siteBase) && visit.title.test(info.title), `clicking ${visit.href} loads it under the sub-path ("${info.title}")`);
    check(info.badRefs.length === 0, `${visit.href} uses no root-absolute or external URLs`, info.badRefs.join(", "));
  }

  const strayRequests = requests.filter((p) => !p.startsWith(BASE));
  check(strayRequests.length === 0, `every request stays inside ${BASE} (${requests.length} requests)`, strayRequests.slice(0, 5).join(", "));
  check(badResponses.length === 0, "no 4xx/5xx responses while browsing all pages from the sub-path", badResponses.slice(0, 5).join(" | "));
  check(errors.length === 0, "no console/page/request errors in the sub-path simulation", errors.slice(0, 4).join(" | "));
  await context.close();
}
await new Promise((resolve) => server.close(resolve));
await browser.close();

const errorCount = allErrors.reduce((n, list) => n + list.length, 0);
console.log(`\nPortal: ${axeChecks} axe scans, ${errorCount} page error(s), ${requests.length} HTTP requests served.`);
console.log(failures === 0 ? "Portal: all checks passed." : `Portal: ${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
