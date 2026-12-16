/**
 * QA session 1b: the screenshots for the review (docs/art/screens/qa1b-*): the lobby and a game at 1440x900, a
 * phone at 412x915 and 320x568 (planning, the shared menu open, the report over the bar), and the keyboard ring.
 *   node qa/qa1b/shots.mjs
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const SHOTS = join(dirname(fileURLToPath(import.meta.url)), "../../docs/art/screens");
const URL = (process.env.QA_URL ?? "http://127.0.0.1:8787/") + "?debug";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36";
const launch = () => puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, protocolTimeout: 600_000, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"] });

async function game(page, lobby) {
  await page.goto(URL, { waitUntil: "networkidle0", timeout: 120_000 });
  await page.evaluate((l) => window.__conquerraStore.getState().setLobby(l), lobby);
  await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^Start( a new game)?$/.test(x.textContent?.trim() ?? ""))?.click());
  await page.waitForFunction(() => window.__conquerraMap?.stats && window.__conquerraMap.stats().tilesBaked === window.__conquerraMap.stats().tileCount, { timeout: 180_000, polling: 250 });
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Skip the guide/i.test(b.textContent ?? ""))?.click());
  await sleep(800);
}
async function plan(page) {
  await page.evaluate(() => { window.__p = false; void window.__conquerraStore.getState().autoPlan().then(() => (window.__p = true)); });
  await page.waitForFunction(() => window.__p, { timeout: 60_000 });
  await sleep(500);
}
async function playOne(page) {
  const t = await page.evaluate(() => window.__conquerraStore.getState().view.turn);
  await page.evaluate(() => window.__conquerraStore.getState().lockIn());
  await page.waitForFunction((n) => window.__conquerraStore.getState().view.turn !== n, { timeout: 120_000 }, t);
  for (let i = 0; i < 200 && (await page.evaluate(() => !!window.__conquerraStore.getState().replay)); i++) {
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /^Skip\b/.test(b.textContent?.trim() ?? "") && !/guide/i.test(b.textContent))?.click());
    await sleep(250);
  }
  await sleep(800);
}

const browser = await launch();
// Desktop.
const d = await browser.newPage();
await d.setViewport({ width: 1440, height: 900 });
await d.goto(URL, { waitUntil: "networkidle0" });
await sleep(800);
await d.screenshot({ path: join(SHOTS, "qa1b-desktop-lobby.png") });
await game(d, { mapId: "wyrmland", bots: 5, botLevel: "marshal", turnSeconds: 300 });
await plan(d);
await d.screenshot({ path: join(SHOTS, "qa1b-desktop-game.png") });
await d.close();
await browser.close();

for (const [w, h] of [[412, 915], [320, 568]]) {
  const b = await launch();
  const p = await b.newPage();
  await p.emulate({ viewport: { width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: UA });
  await p.goto(URL, { waitUntil: "networkidle0" });
  await sleep(800);
  await p.screenshot({ path: join(SHOTS, `qa1b-phone-${w}-lobby.png`) });
  await game(p, { mapId: "wyrmland", bots: 5, botLevel: "marshal", turnSeconds: 300 });
  await plan(p);
  await p.screenshot({ path: join(SHOTS, `qa1b-phone-${w}-game.png`) });
  await playOne(p);
  // The report open over the map, the bottom bar (and the seal) still live below it.
  await p.waitForFunction(() => window.__conquerraStore.getState().showReport, { timeout: 30_000 }).catch(() => {});
  await sleep(1500);
  await p.screenshot({ path: join(SHOTS, `qa1b-phone-${w}-report.png`) });
  await p.evaluate(() => window.__conquerraStore.getState().setShowReport(false));
  await plan(p);
  await sleep(300);
  if (w < 380) {
    await p.click(".bar-menu");
    await sleep(400);
    await p.screenshot({ path: join(SHOTS, `qa1b-phone-${w}-menu.png`) });
  }
  await b.close();
}
console.log("shots written");
