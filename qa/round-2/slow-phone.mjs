/**
 * QA round 2, Part 4: how the game feels on a slow phone. Headless Chrome on the phone profile (412x915, touch), the
 * CPU slowed 4x and the network at "Slow 4G" (150 ms round trip, 1.6 Mbit/s down, 750 kbit/s up) through the DevTools
 * protocol. One headless page at a time (round 1: two WebGL pages in one browser stall the map in software GL).
 *   F1  first visit with an empty profile: first paint, the Start button ready, bytes over the wire, and what the
 *       offline cache holds 30 s later; then the second visit's bytes and time
 *   F2  a map's time to draw after Start: Embervale and a random 400 (throttled)
 *   F3  the replay: frames counted over up to 20 s, and long tasks over 200 ms (throttled)
 *   F4  memory after garbage collection every 5 turns over a 40-turn game (not throttled, so it finishes): the JS heap,
 *       DOM nodes and listeners; anything that grows turn on turn is a leak
 *   node qa/round-2/slow-phone.mjs [F1,F2,F3,F4]      (wrangler dev serving dist/ on 8787)
 * Writes qa/round-2/out/slow-phone.json and prints one line a measure.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "out");
mkdirSync(OUT, { recursive: true });
const URL = process.env.QA_URL ?? "http://127.0.0.1:8787/";
const only = (process.argv[2] ?? "F1,F2,F3,F4").split(",");
const PHONE = { width: 412, height: 915, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const SLOW4G = { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const result = {};
const log = (k, line) => {
  (result[k] ??= []).push(line);
  console.log(`[${k}] ${line}`);
};
const launch = () => puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, protocolTimeout: 900_000, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox", "--js-flags=--expose-gc"] });

async function phonePage(browser, { throttle = true } = {}) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.emulate({ viewport: PHONE, userAgent: UA });
  const cdp = await page.createCDPSession();
  await cdp.send("Network.enable");
  if (throttle) {
    await cdp.send("Network.emulateNetworkConditions", SLOW4G);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  }
  let bytes = 0;
  let requests = 0;
  let fromSw = 0;
  cdp.on("Network.loadingFinished", (e) => {
    bytes += e.encodedDataLength;
    requests++;
  });
  cdp.on("Network.responseReceived", (e) => {
    if (e.response.fromServiceWorker) fromSw++;
  });
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e.message ?? e).slice(0, 160)));
  page.on("console", (m) => m.type() === "error" && errs.push(m.text().slice(0, 160)));
  return { ctx, page, cdp, net: () => ({ bytes, requests, fromSw }), reset: () => ((bytes = 0), (requests = 0), (fromSw = 0)), errs };
}

const mb = (n) => (n / 1024 / 1024).toFixed(2);

async function cacheSize(page) {
  return page.evaluate(async () => {
    let files = 0;
    let size = 0;
    for (const name of await caches.keys()) {
      const c = await caches.open(name);
      for (const req of await c.keys()) {
        files++;
        const r = await c.match(req);
        size += (await r.arrayBuffer()).byteLength;
      }
    }
    const est = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
    return { files, size, usage: est?.usage ?? null };
  });
}

async function openLobby(page) {
  const t0 = Date.now();
  await page.goto(URL + "?debug", { waitUntil: "load", timeout: 300_000 });
  const loaded = Date.now() - t0;
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => /^Start( a new game)?$/.test(b.textContent?.trim() ?? "")), { timeout: 300_000, polling: 100 });
  const ready = Date.now() - t0;
  const fcp = await page.evaluate(() => performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null);
  return { loaded, ready, fcp };
}

async function startGame(page, lobby) {
  await page.waitForFunction(() => !!window.__conquerraStore, { timeout: 120_000 });
  await page.evaluate((l) => window.__conquerraStore.getState().setLobby(l), lobby);
  const t0 = Date.now();
  await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^Start( a new game)?$/.test(x.textContent?.trim() ?? ""))?.click());
  await page.waitForFunction(() => window.__conquerraMap?.stats && window.__conquerraMap.stats().tilesBaked === window.__conquerraMap.stats().tileCount, { timeout: 900_000, polling: 500 });
  const ms = Date.now() - t0;
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Skip the guide/i.test(b.textContent ?? ""))?.click());
  await sleep(300);
  return ms;
}

async function planAndLock(page) {
  await page.evaluate(() => {
    window.__planned = false;
    void window.__conquerraStore.getState().autoPlan().then(() => (window.__planned = true));
  });
  await page.waitForFunction(() => window.__planned, { timeout: 300_000, polling: 200 });
  const seal = await page.$(".seal");
  if (seal) await seal.click();
  else await page.evaluate(() => window.__conquerraStore.getState().lockIn?.());
}

const state = (page) => page.evaluate(() => {
  const s = window.__conquerraStore?.getState?.();
  const me = s?.view?.players?.find((p) => p.id === s.view.me.id);
  return { turn: s?.view?.turn, replay: !!s?.replay, winner: s?.view?.winner ?? null, out: !!me && me.eliminatedTurn != null };
});

async function finishReplay(page) {
  for (let i = 0; i < 600; i++) {
    const s = await state(page);
    if (!s.replay) return;
    const clicked = await page.evaluate(() => {
      const b = [...document.querySelectorAll("button")].find((x) => /^(Skip|Done|Close|Continue)$/i.test(x.textContent?.trim() ?? ""));
      b?.click();
      return !!b;
    });
    await sleep(clicked ? 300 : 150);
  }
}

async function F1() {
  const browser = await launch();
  const p = await phonePage(browser);
  const first = await openLobby(p.page);
  log("F1", `first visit (empty profile, 4x CPU, Slow 4G): first paint ${first.fcp?.toFixed(0)} ms, page loaded ${first.loaded} ms, Start ready ${first.ready} ms; ${p.net().requests} requests, ${mb(p.net().bytes)} MB over the wire`);
  await sleep(30_000);
  const c = await cacheSize(p.page);
  log("F1", `30 s later: ${p.net().requests} requests, ${mb(p.net().bytes)} MB over the wire in all; the offline cache holds ${c.files} files, ${mb(c.size)} MB (storage in use ${c.usage === null ? "?" : mb(c.usage)} MB)`);
  p.reset();
  const t0 = Date.now();
  await p.page.reload({ waitUntil: "load", timeout: 300_000 });
  await p.page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => /^Start( a new game)?$/.test(b.textContent?.trim() ?? "")), { timeout: 300_000, polling: 100 });
  log("F1", `second visit: Start ready ${Date.now() - t0} ms; ${p.net().requests} requests (${p.net().fromSw} answered by the offline cache), ${mb(p.net().bytes)} MB over the wire`);
  result.F1errors = [...new Set(p.errs)];
  await browser.close();
}

async function F2() {
  for (const [name, lobby] of [
    ["Embervale, 3 bots", { mapId: "embervale", bots: 3, botLevel: "captain", turnSeconds: null }],
    ["random 400, 9 bots", { mapId: "random:400-inland-quiet-heron", bots: 9, botLevel: "captain", turnSeconds: null }],
  ]) {
    const browser = await launch();
    const p = await phonePage(browser);
    await openLobby(p.page);
    try {
      const ms = await startGame(p.page, lobby);
      log("F2", `${name}: Start to the map drawn ${(ms / 1000).toFixed(1)} s (4x CPU, Slow 4G, software GPU)`);
    } catch (e) {
      log("F2", `${name}: the map didn't finish drawing (${String(e.message).slice(0, 80)})`);
    }
    result[`F2errors ${name}`] = [...new Set(p.errs)];
    await browser.close();
  }
}

async function F3() {
  const browser = await launch();
  const p = await phonePage(browser);
  await openLobby(p.page);
  await startGame(p.page, { mapId: "embervale", bots: 3, botLevel: "captain", turnSeconds: null });
  for (let turn = 0; turn < 3; turn++) {
    await p.page.evaluate(() => {
      window.__frames = 0;
      window.__long = [];
      window.__counting = true;
      const tick = () => {
        if (!window.__counting) return;
        window.__frames++;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      if (!window.__lto) {
        window.__lto = new PerformanceObserver((l) => {
          for (const e of l.getEntries()) if (e.duration > 200) window.__long.push(Math.round(e.duration));
        });
        window.__lto.observe({ type: "longtask" });
      }
    });
    await planAndLock(p.page);
    await p.page.waitForFunction(() => window.__conquerraStore.getState().replay, { timeout: 300_000, polling: 100 }).catch(() => {});
    await p.page.evaluate(() => {
      window.__frames = 0;
      window.__long = [];
    });
    const t0 = Date.now();
    while (Date.now() - t0 < 20_000 && (await state(p.page)).replay) await sleep(250);
    const secs = (Date.now() - t0) / 1000;
    const r = await p.page.evaluate(() => {
      window.__counting = false;
      return { frames: window.__frames, long: window.__long };
    });
    log("F3", `replay ${turn + 1}: ${r.frames} frames in ${secs.toFixed(1)} s = ${(r.frames / secs).toFixed(1)} fps; long tasks over 200 ms: ${r.long.length} (${r.long.slice(0, 8).join(", ")} ms)`);
    await finishReplay(p.page);
  }
  result.F3errors = [...new Set(p.errs)];
  await browser.close();
}

async function F4() {
  const browser = await launch();
  const p = await phonePage(browser, { throttle: false });
  await openLobby(p.page);
  await startGame(p.page, { mapId: "wyrmland", bots: 5, botLevel: "captain", turnSeconds: null });
  await p.cdp.send("Performance.enable");
  const rows = [];
  for (let i = 0; i < 40; i++) {
    const s = await state(p.page);
    if (s.winner || s.out) {
      log("F4", `the game ended on turn ${s.turn} (winner ${s.winner}, knocked out ${s.out})`);
      break;
    }
    await planAndLock(p.page);
    await p.page.waitForFunction((t) => window.__conquerraStore.getState().view?.turn !== t || window.__conquerraStore.getState().replay, { timeout: 300_000, polling: 200 }, s.turn).catch(() => {});
    await finishReplay(p.page);
    if (i % 5 === 4) {
      await p.cdp.send("HeapProfiler.collectGarbage");
      await sleep(500);
      const m = Object.fromEntries((await p.cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
      const dom = await p.cdp.send("Memory.getDOMCounters");
      rows.push({ turn: s.turn + 1, heapMB: +mb(m.JSHeapUsedSize), nodes: dom.nodes, listeners: dom.jsEventListeners, docs: dom.documents });
      log("F4", `turn ${s.turn + 1}: JS heap ${mb(m.JSHeapUsedSize)} MB, DOM nodes ${dom.nodes}, listeners ${dom.jsEventListeners}`);
    }
  }
  result.F4rows = rows;
  result.F4errors = [...new Set(p.errs)];
  await browser.close();
}

for (const k of only) {
  try {
    await { F1, F2, F3, F4 }[k]();
  } catch (e) {
    log(k, `stopped: ${String(e.stack ?? e).slice(0, 300)}`);
  }
  writeFileSync(join(OUT, "slow-phone.json"), JSON.stringify(result, null, 1));
}
