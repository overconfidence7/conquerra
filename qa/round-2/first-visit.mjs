/**
 * QA2-01 (loop F2): what a first visit really downloads, counted at the server (the page and the service worker both), the
 * way Cloudflare serves the built game: text gzipped, `/assets` immutable, everything else revalidated by ETag.
 *   node qa/round-2/first-visit.mjs [dist folder]      (default apps/web/dist; give an older build's to compare)
 * Empty profile, phone size: 30 s in the lobby; then a game on Embervale; then offline, a reload and another game there,
 * and one on Wyrmland, which was never played (it must not start, and must say so rather than hang on a blank page).
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import puppeteer from "puppeteer-core";

const dist = resolve(process.argv[2] ?? "apps/web/dist");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2", ".woff": "font/woff", ".mp3": "audio/mpeg", ".webmanifest": "application/manifest+json" };
let bytes = 0, n = 0;
let down = false;
const kinds = {};
const server = createServer((req, res) => {
  if (down) return req.socket.destroy();
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (path.startsWith("/api/")) return res.writeHead(401).end();
  let file = join(dist, path);
  if (!existsSync(file) || statSync(file).isDirectory()) {
    if (path.startsWith("/assets/")) return res.writeHead(404).end();
    file = join(dist, "index.html");
  }
  const ext = extname(file);
  const raw = readFileSync(file);
  const etag = `"${createHash("sha256").update(raw).digest("hex").slice(0, 16)}"`;
  const head = { "content-type": TYPES[ext] ?? "application/octet-stream", etag, "cache-control": path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "public, max-age=0, must-revalidate" };
  n++;
  if (req.headers["if-none-match"] === etag) return res.writeHead(304, head).end();
  const text = [".html", ".js", ".css", ".json", ".webmanifest"].includes(ext);
  const body = text ? gzipSync(raw) : raw;
  bytes += body.length;
  const kind = path.startsWith("/art/") ? (path.includes(".hd.") ? "bigger pictures" : "pictures") : path.startsWith("/sound/") ? "sound" : ext.startsWith(".woff") ? "letters" : text ? "code and data" : "icons";
  kinds[kind] = (kinds[kind] ?? 0) + body.length;
  res.writeHead(200, { ...head, ...(text ? { "content-encoding": "gzip" } : {}) }).end(body);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (label) => {
  console.log(`${label}: ${n} requests, ${(bytes / 1e6).toFixed(2)} MB over the wire (${Object.entries(kinds).map(([k, b]) => `${k} ${(b / 1e6).toFixed(2)}`).join(", ")})`);
  n = bytes = 0;
  for (const k of Object.keys(kinds)) delete kinds[k];
};
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, protocolTimeout: 600_000, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"] });
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("  page error:", e.message));
await page.emulate({ viewport: { width: 412, height: 915, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile" });
const kept = () => page.evaluate(async () => {
  const out = {};
  for (const k of await caches.keys()) out[k.replace(/-http.*/, "")] = (await (await caches.open(k)).keys()).length;
  return JSON.stringify(out);
});
const start = async (mapId, ms = 120_000) => {
  await page.waitForFunction(() => !!window.__conquerraStore, { timeout: 30_000 });
  await page.evaluate((m) => window.__conquerraStore.getState().setLobby({ mapId: m, bots: 3, turnSeconds: null }), mapId);
  await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^Start( a new game)?$/.test(x.textContent?.trim() ?? ""))?.click());
  const t0 = Date.now();
  const ok = await page.waitForFunction(() => window.__conquerraMap?.stats && window.__conquerraMap.stats().tilesBaked === window.__conquerraMap.stats().tileCount, { timeout: ms }).then(() => true, () => false);
  return ok ? `the map is drawn in ${((Date.now() - t0) / 1000).toFixed(1)} s with ${await page.evaluate(() => window.__conquerraMap.stats().realArt.length)} painted pictures` : `it does NOT start; the page says "${await page.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(-160))}"`;
};
await page.goto(base + "?debug", { waitUntil: "load" });
await sleep(30_000);
say("30 s in the lobby");
console.log(`  kept: ${await kept()}`);
console.log(`Embervale: ${await start("embervale")}`);
await sleep(20_000);
say("a game on Embervale, 20 s in");
console.log(`  kept: ${await kept()}`);
down = true;
await page.reload({ waitUntil: "domcontentloaded" });
console.log(`offline, after a reload, Embervale: ${await start("embervale")}`);
await page.reload({ waitUntil: "domcontentloaded" });
console.log(`offline, after a reload, Wyrmland (never played): ${await start("wyrmland", 20_000)}`);
await browser.close();
server.close();
process.exit(0);
