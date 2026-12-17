/**
 * QA round 2, Part 4 (after the second check): is the growing memory Pixi contexts nobody frees, or shapes still on
 * screen that keep growing? Each turn of a phone-profile game: the JS heap after GC, the contexts Pixi's
 * GraphicsContextSystem holds (`_managedContexts.items`, freed by its GC after 60 s unused), the Graphics on the stage
 * and their drawing instructions, and the biggest Graphics by instructions (with its parents' labels).
 *   node qa/round-2/pixi-probe.mjs [turns]     (QA_URL as in heap-sampling.mjs)
 */
import { writeFileSync } from "node:fs";
import puppeteer from "puppeteer-core";

const BASE = process.env.QA_URL ?? "http://127.0.0.1:8787/";
const TURNS = Number(process.argv[2] ?? 6);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, protocolTimeout: 900_000, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"] });
const page = await browser.newPage();
await page.emulate({ viewport: { width: 412, height: 915, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile" });
const cdp = await page.createCDPSession();
await page.goto(BASE + "?debug", { waitUntil: "networkidle0", timeout: 120_000 });
await page.evaluate(() => window.__conquerraStore.getState().setLobby({ mapId: "wyrmland", bots: 5, botLevel: "captain", turnSeconds: null }));
await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^Start( a new game)?$/.test(x.textContent?.trim() ?? ""))?.click());
await page.waitForFunction(() => window.__conquerraMap?.stats && window.__conquerraMap.stats().tilesBaked === window.__conquerraMap.stats().tileCount, { timeout: 300_000 });
await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Skip the guide/i.test(b.textContent ?? ""))?.click());
const lines = [];
const say = (l) => (lines.push(l), console.log(l));
const measure = async (label) => {
  await cdp.send("HeapProfiler.collectGarbage");
  const heap = (await cdp.send("Runtime.getHeapUsage")).usedSize;
  const m = await page.evaluate(() => {
    const app = window.__conquerraMap.app;
    const sys = app.renderer.graphicsContext;
    const managed = Object.keys(sys._managedContexts?.items ?? {}).length;
    let graphics = 0, instr = 0, nodes = 0;
    const big = [];
    const walk = (c, path) => {
      nodes++;
      if (c.context?.instructions) {
        graphics++;
        const n = c.context.instructions.length;
        instr += n;
        big.push([n, `${path}/${c.label ?? c.constructor?.name ?? "?"}`]);
      }
      for (const ch of c.children ?? []) walk(ch, `${path}/${c.label ?? ""}`.slice(-80));
    };
    walk(app.stage, "");
    big.sort((a, b) => b[0] - a[0]);
    const gc = app.renderer.gc ? { active: app.renderer.gc.enabled ?? app.renderer.gc._active ?? "?", } : null;
    return { managed, graphics, instr, nodes, big: big.slice(0, 4), gc };
  });
  say(`${label}: heap ${(heap / 1e6).toFixed(0)} MB; contexts Pixi holds ${m.managed}; Graphics on stage ${m.graphics} (${m.instr} instructions), stage nodes ${m.nodes}; biggest ${m.big.map(([n, p]) => `${n} ${p}`).join(" | ")}; gc ${JSON.stringify(m.gc)}`);
};
async function playTurn() {
  const turn = await page.evaluate(() => window.__conquerraStore.getState().view.turn);
  await page.evaluate(() => { window.__planned = false; void window.__conquerraStore.getState().autoPlan().then(() => (window.__planned = true)); });
  await page.waitForFunction(() => window.__planned, { timeout: 120_000 });
  await page.evaluate(() => window.__conquerraStore.getState().lockIn());
  await page.waitForFunction((t) => window.__conquerraStore.getState().view.turn !== t, { timeout: 300_000 }, turn);
  await page.waitForFunction(() => !window.__conquerraStore.getState().replay, { timeout: 300_000, polling: 500 }).catch(() => {});
  await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^(Close|Continue|Done)$/i.test(x.textContent?.trim() ?? ""))?.click());
  await sleep(300);
  return turn;
}
await measure("start");
for (let i = 0; i < TURNS; i++) {
  const t = await playTurn();
  await measure(`after turn ${t}`);
}
say("…90 s with nothing happening (Pixi's GC frees contexts unused for 60 s):");
await sleep(90_000);
await measure("after 90 s idle");
writeFileSync(new URL("./out/p4-pixi-probe.txt", import.meta.url), lines.join("\n") + "\n");
await browser.close();
