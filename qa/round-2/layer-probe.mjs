/**
 * QA2-02 (loop F2): which layer of the map keeps drawing data. A phone-profile game (Wyrmland, 5 bots); each turn, after a
 * forced collection: the JS heap, and for every drawing context Pixi still holds (not yet freed) its vertices, summed by the
 * layer its shape is on ("gone": its shape was taken down), with the biggest shapes named.
 *   node qa/round-2/layer-probe.mjs [turns] [captain|marshal] [skip]     (QA_URL as in heap-sampling.mjs)
 * `skip` skips each replay, as E1 does; otherwise it plays out.
 */
import puppeteer from "puppeteer-core";

const BASE = process.env.QA_URL ?? "http://127.0.0.1:8787/";
const TURNS = Number(process.argv[2] ?? 6);
const LEVEL = process.argv[3] ?? "marshal";
const SKIP = process.argv[4] === "skip";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, protocolTimeout: 900_000, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"] });
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
await page.emulate({ viewport: { width: 412, height: 915, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile" });
const cdp = await page.createCDPSession();
await page.goto(BASE + "?debug", { waitUntil: "networkidle0", timeout: 120_000 });
await page.evaluate((botLevel) => window.__conquerraStore.getState().setLobby({ mapId: "wyrmland", bots: 5, botLevel, turnSeconds: null }), LEVEL);
await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^Start( a new game)?$/.test(x.textContent?.trim() ?? ""))?.click());
await page.waitForFunction(() => window.__conquerraMap?.stats && window.__conquerraMap.stats().tilesBaked === window.__conquerraMap.stats().tileCount, { timeout: 300_000 });
await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Skip the guide/i.test(b.textContent ?? ""))?.click());
const measure = async (label) => {
  await cdp.send("HeapProfiler.collectGarbage");
  const use = await cdp.send("Runtime.getHeapUsage");
  const heap = use.usedSize;
  const m = await page.evaluate(() => {
    const map = window.__conquerraMap;
    const sys = map.app.renderer.graphicsContext;
    // Which named layer each context on the stage (or parked off it) belongs to.
    const where = new Map();
    const name = new Map();
    for (const part of ["world", "info", "markers", "replay", "living", "fx"]) {
      const o = map[part];
      if (!o) continue;
      for (const k of Object.keys(o)) if (o[k]?.children && o[k]?.position) name.set(o[k], `${part}.${k}`);
      if (o.realmLayer) for (const k of Object.keys(o.realmLayer)) if (o.realmLayer[k]?.children) name.set(o.realmLayer[k], `realms.${k}`);
    }
    const nodes = {};
    const walk = (c, at) => {
      const here = name.get(c) ?? at;
      nodes[here] = (nodes[here] ?? 0) + 1;
      if (c.context?.instructions) where.set(c.context, here);
      for (const ch of c.children ?? []) walk(ch, here);
    };
    walk(map.app.stage, "stage");
    for (const [c, n] of name) if (!c.parent) walk(c, n);
    const by = {};
    let held = 0;
    for (const c of Object.values(sys._managedContexts.items)) {
      if (!c) continue;
      held++;
      const g = c._gpuData?.[map.app.renderer.uid];
      const at = where.get(c) ?? "gone";
      const e = (by[at] ??= { n: 0, v: 0, i: 0, instr: 0 });
      e.n++;
      e.v += g?.geometryData?.vertices.length ?? 0;
      e.i += g?.geometryData?.indices.length ?? 0;
      e.instr += c.instructions?.length ?? 0;
    }
    // Buffers live outside the JS heap: what the page reports in all, and what Pixi's render data holds (in use, by layer).
    let inUse = 0, used = 0;
    for (const c of Object.values(sys._managedContexts.items)) {
      const b = c?._gpuData?.[map.app.renderer.uid]?.graphicsData?.batcher;
      if (!b) continue;
      used++;
      inUse += b.attributeBuffer.size + b.indexBuffer.byteLength;
    }
    return { held, by, nodes, all: performance.memory.usedJSHeapSize, inUse, used };
  });
  const top = Object.entries(m.by).sort((a, b) => b[1].v - a[1].v).slice(0, 8);
  console.log(`${label}: heap ${(heap / 1e6).toFixed(0)} MB, buffers ${((use.backingStorageSize ?? 0) / 1e6).toFixed(0)} MB, the page's own figure ${(m.all / 1e6).toFixed(0)} MB (Pixi's shapes in use: ${m.used} batchers, ${(m.inUse / 1e6).toFixed(0)} MB); contexts held ${m.held}; vertices (thousands) by layer: ${top.map(([k, e]) => `${k} ${(e.v / 1000).toFixed(0)}+${(e.i / 1000).toFixed(0)}i (${e.n} shapes, ${e.instr} strokes)`).join(" | ")}`);
  console.log(`    nodes: ${Object.entries(m.nodes).sort((a, b) => b[1] - a[1]).slice(0, 9).map(([k, n]) => `${k} ${n}`).join(", ")}`);
};
async function playTurn() {
  const turn = await page.evaluate(() => window.__conquerraStore.getState().view.turn);
  await page.evaluate(() => { window.__planned = false; void window.__conquerraStore.getState().autoPlan().then(() => (window.__planned = true)); });
  await page.waitForFunction(() => window.__planned, { timeout: 120_000 });
  await page.evaluate(() => window.__conquerraStore.getState().lockIn());
  await page.waitForFunction((t) => window.__conquerraStore.getState().view.turn !== t || window.__conquerraStore.getState().replay, { timeout: 300_000 }, turn);
  for (let i = 0; i < 2000 && (await page.evaluate(() => !!window.__conquerraStore.getState().replay)); i++) {
    if (SKIP) await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^(Skip|Done|Close|Continue)$/i.test(x.textContent?.trim() ?? ""))?.click());
    await sleep(300);
  }
  await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^(Close|Continue|Done)$/i.test(x.textContent?.trim() ?? ""))?.click());
  await sleep(300);
  return turn;
}
await measure("start");
for (let i = 0; i < TURNS; i++) {
  // Over, or knocked out (then there's nothing to lock in, and the whole map shows).
  const over = await page.evaluate(() => {
    const { view } = window.__conquerraStore.getState();
    return !!view.winner || view.players.find((p) => p.id === view.me.id)?.eliminatedTurn != null;
  });
  if (over) break;
  const t0 = Date.now();
  const t = await playTurn();
  await measure(`after turn ${t} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
if (process.env.IDLE) {
  await sleep(100_000);
  await measure("after 100 s idle");
}
await browser.close();
