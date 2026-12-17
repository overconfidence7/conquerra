/**
 * QA round 2, Part 4: where the page's growing memory comes from. A single-player game on the phone profile
 * (Wyrmland, 5 Captains, replays played out as a player would), with V8's sampling heap profiler on from turn 2: after
 * a forced garbage collection at the end, the profile holds only what is still alive, so the call stacks that
 * allocated it say what is being kept. Prints the JS heap every turn and the top 25 functions by memory still held.
 *   node qa/round-2/heap-sampling.mjs [turns]      (wrangler dev serving dist/ on 8787)
 */
import { writeFileSync } from "node:fs";
import puppeteer from "puppeteer-core";

const BASE = process.env.QA_URL ?? "http://127.0.0.1:8787/";
const TURNS = Number(process.argv[2] ?? 8);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, protocolTimeout: 900_000, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox", "--js-flags=--expose-gc"] });
const page = await browser.newPage();
await page.emulate({ viewport: { width: 412, height: 915, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile" });
const cdp = await page.createCDPSession();
await page.goto(BASE + "?debug", { waitUntil: "networkidle0", timeout: 120_000 });
await page.evaluate(() => window.__conquerraStore.getState().setLobby({ mapId: "wyrmland", bots: 5, botLevel: "captain", turnSeconds: null }));
await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^Start( a new game)?$/.test(x.textContent?.trim() ?? ""))?.click());
await page.waitForFunction(() => window.__conquerraMap?.stats && window.__conquerraMap.stats().tilesBaked === window.__conquerraMap.stats().tileCount, { timeout: 300_000 });
await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Skip the guide/i.test(b.textContent ?? ""))?.click());
const heap = async () => {
  await cdp.send("HeapProfiler.collectGarbage");
  return page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1e6));
};
async function playTurn() {
  const turn = await page.evaluate(() => window.__conquerraStore.getState().view.turn);
  await page.evaluate(() => { window.__planned = false; void window.__conquerraStore.getState().autoPlan().then(() => (window.__planned = true)); });
  await page.waitForFunction(() => window.__planned, { timeout: 120_000 });
  await page.evaluate(() => window.__conquerraStore.getState().lockIn());
  await page.waitForFunction((t) => window.__conquerraStore.getState().view.turn !== t, { timeout: 300_000 }, turn);
  await page.waitForFunction(() => !window.__conquerraStore.getState().replay, { timeout: 300_000, polling: 500 }).catch(async () => {
    for (let i = 0; i < 200 && (await page.evaluate(() => !!window.__conquerraStore.getState().replay)); i++) {
      await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^(Skip|Done|Close|Continue)$/i.test(x.textContent?.trim() ?? ""))?.click());
      await sleep(300);
    }
  });
  // The report sheet, closed as a player would.
  await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^(Close|Continue|Done)$/i.test(x.textContent?.trim() ?? ""))?.click());
  await sleep(300);
  return turn;
}
const lines = [];
const say = (l) => (lines.push(l), console.log(l));
await playTurn();
say(`after turn 1: ${await heap()} MB`);
await cdp.send("HeapProfiler.enable");
await cdp.send("HeapProfiler.startSampling", { samplingInterval: 65536 });
for (let i = 0; i < TURNS; i++) {
  const t = await playTurn();
  say(`after turn ${t}: ${await heap()} MB`);
}
await cdp.send("HeapProfiler.collectGarbage");
const { profile } = await cdp.send("HeapProfiler.stopSampling");
// Sum the live bytes by the function that allocated them, and by the top three frames.
const bySelf = new Map();
const byStack = new Map();
const walk = (node, stack) => {
  const f = node.callFrame;
  const name = `${f.functionName || "(anonymous)"} ${f.url.replace(/^.*\/assets\//, "")}:${f.lineNumber + 1}:${f.columnNumber + 1}`;
  const s = [...stack, name];
  if (node.selfSize) {
    bySelf.set(name, (bySelf.get(name) ?? 0) + node.selfSize);
    const key = s.slice(-12).reverse().join("  <  ");
    byStack.set(key, (byStack.get(key) ?? 0) + node.selfSize);
  }
  for (const c of node.children) walk(c, s);
};
walk(profile.head, []);
const total = [...bySelf.values()].reduce((a, b) => a + b, 0);
say(`still alive at the end, sampled: ${(total / 1e6).toFixed(0)} MB`);
say("top functions by memory they allocated that is still held:");
for (const [k, v] of [...bySelf].sort((a, b) => b[1] - a[1]).slice(0, 25)) say(`  ${(v / 1e6).toFixed(1).padStart(7)} MB  ${k}`);
say("top call stacks (allocator < caller < ...):");
for (const [k, v] of [...byStack].sort((a, b) => b[1] - a[1]).slice(0, 8)) say(`  ${(v / 1e6).toFixed(1).padStart(7)} MB  ${k}`);
writeFileSync(new URL("./out/p4-heap-sampling.txt", import.meta.url), lines.join("\n") + "\n");
await browser.close();
