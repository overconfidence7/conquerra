/**
 * QA session 1b: the page's JS heap over a single-player game on a phone, replays played out in full (as
 * browser-e2e.mjs E1 does), measured after a forced GC every few turns. For comparing two builds.
 *
 *   node qa/qa1b/heap-probe.mjs <url> [turns]
 */
import puppeteer from "puppeteer-core";

const URL = process.argv[2] ?? "http://127.0.0.1:8787/";
const TURNS = Number(process.argv[3] ?? 11);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, protocolTimeout: 600_000, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox", "--js-flags=--expose-gc"] });
const page = await browser.newPage();
await page.emulate({ viewport: { width: 412, height: 915, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile" });
await page.goto(URL + "?debug", { waitUntil: "networkidle0", timeout: 120_000 });
await page.evaluate(() => window.__conquerraStore.getState().setLobby({ mapId: "wyrmland", bots: 5, botLevel: "marshal", turnSeconds: null }));
await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent?.trim() === "Start")?.click());
await page.waitForFunction(() => window.__conquerraMap?.stats && window.__conquerraMap.stats().tilesBaked === window.__conquerraMap.stats().tileCount, { timeout: 180_000 });
await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Skip the guide/i.test(b.textContent ?? ""))?.click());
const heap = () => page.evaluate(() => (window.gc?.(), Math.round(performance.memory.usedJSHeapSize / 1e6)));
const out = [];
for (let i = 0; i < TURNS; i++) {
  const turn = await page.evaluate(() => window.__conquerraStore.getState().view.turn);
  if (i % 5 === 0) out.push(`t${turn}:${await heap()}MB`);
  await page.evaluate(() => { window.__planned = false; void window.__conquerraStore.getState().autoPlan().then(() => (window.__planned = true)); });
  await page.waitForFunction(() => window.__planned, { timeout: 60_000 });
  await page.evaluate(() => window.__conquerraStore.getState().lockIn());
  await page.waitForFunction((t) => window.__conquerraStore.getState().view.turn !== t, { timeout: 120_000 }, turn);
  // The replay, played out.
  await page.waitForFunction(() => !window.__conquerraStore.getState().replay, { timeout: 180_000, polling: 500 });
  await page.evaluate(() => window.__conquerraStore.getState().setShowReport(false));
  await sleep(300);
}
out.push(`t${await page.evaluate(() => window.__conquerraStore.getState().view.turn)}:${await heap()}MB`);
console.log(`${URL} heap after GC: ${out.join(" ")}`);
await browser.close();
