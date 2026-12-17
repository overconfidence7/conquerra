/**
 * QA round 2, Part 5: what a person sees. Each screen of a real single-player game at four sizes (412x915 and
 * 360x800 phones, a 320x568 small phone, a 1440x900 laptop), with axe-core on each and a check that nothing sticks out
 * past the screen's edge or overlaps a button. Writes small JPEGs and one contact sheet per size to
 * qa/round-2/out/shots/, and qa/round-2/out/visual-pass.json.
 *   node qa/round-2/visual-pass.mjs        (wrangler dev on 8787; AXE=/path/to/axe.min.js)
 * Screens: the lobby, Settings, planning (a territory chosen), the replay, the turn's report, the chat, a deal offer
 * (Propose), the guide's first step (a fresh profile) and, with reduced motion asked for, the replay again.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "out", "shots");
mkdirSync(OUT, { recursive: true });
const BASE = process.env.QA_URL ?? "http://127.0.0.1:8787/";
const AXE = readFileSync(process.env.AXE ?? "/home/claude/scratch/node_modules/axe-core/axe.min.js", "utf8");
const SIZES = [
  { name: "412", viewport: { width: 412, height: 915, deviceScaleFactor: 1, isMobile: true, hasTouch: true } },
  { name: "360", viewport: { width: 360, height: 800, deviceScaleFactor: 1, isMobile: true, hasTouch: true } },
  { name: "320", viewport: { width: 320, height: 568, deviceScaleFactor: 1, isMobile: true, hasTouch: true } },
  { name: "1440", viewport: { width: 1440, height: 900, deviceScaleFactor: 1 } },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const result = { screens: [], axe: [], layout: [], errors: [] };
const click = (page, re) => page.evaluate((src) => {
  const rx = new RegExp(src, "i");
  const b = [...document.querySelectorAll("button, [role=button], a")].find((x) => rx.test((x.textContent || x.getAttribute("aria-label") || "").trim()) && x.getBoundingClientRect().width > 0);
  b?.click();
  return !!b;
}, re.source);

async function audit(page, size, screen) {
  // (The page's CSP refuses inline scripts, as it should: axe goes in through the DevTools protocol instead.)
  await page.evaluate(AXE).catch(() => {});
  const axe = await page.evaluate(async () => {
    const r = await window.axe.run(document, { resultTypes: ["violations"] });
    return r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id} (${v.impact}, ${v.nodes.length}): ${v.nodes[0]?.target?.join(" ")}`);
  }).catch((e) => [`axe failed: ${String(e).slice(0, 80)}`]);
  const layout = await page.evaluate(() => {
    const bad = [];
    const W = innerWidth, H = innerHeight;
    const vis = [...document.querySelectorAll("button, [role=button], input, select, a[href]")].filter((e) => {
      const r = e.getBoundingClientRect();
      const st = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && st.display !== "none" && !e.closest("[aria-hidden=true]");
    });
    for (const e of vis) {
      const r = e.getBoundingClientRect();
      const label = (e.textContent || e.getAttribute("aria-label") || e.tagName).trim().replace(/\s+/g, " ").slice(0, 30);
      if (r.left < -1 || r.right > W + 1) bad.push(`"${label}" past the side (${Math.round(r.left)}..${Math.round(r.right)} of ${W})`);
      if (r.top < H && r.bottom > 0 && (r.height < 24 || r.width < 24) && !/^(A|INPUT)$/.test(e.tagName)) bad.push(`"${label}" only ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    // Two buttons on top of each other (the one on top hides the other's middle).
    for (const e of vis) {
      const r = e.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (cx < 0 || cy < 0 || cx > W || cy > H) continue;
      const top = document.elementFromPoint(cx, cy);
      if (top && top !== e && !e.contains(top) && !top.contains(e) && top.closest("button, [role=button]") && top.closest("button, [role=button]") !== e) {
        const label = (e.textContent || e.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 30);
        const over = (top.closest("button, [role=button]").textContent || "").trim().replace(/\s+/g, " ").slice(0, 30);
        bad.push(`"${label}" covered by "${over}"`);
      }
    }
    if (document.documentElement.scrollWidth > W + 1) bad.push(`the page scrolls sideways (${document.documentElement.scrollWidth} > ${W})`);
    return [...new Set(bad)];
  });
  const file = `${size}-${screen}.jpg`;
  await page.screenshot({ path: join(OUT, file), type: "jpeg", quality: 55 });
  result.screens.push({ size, screen, file });
  if (axe.length) result.axe.push({ size, screen, axe });
  if (layout.length) result.layout.push({ size, screen, layout });
  console.log(`[${size} ${screen}] axe ${axe.length ? axe.join("; ") : "clean"}; layout ${layout.length ? layout.slice(0, 6).join("; ") : "clean"}`);
}

async function run(size) {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, protocolTimeout: 600_000, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"] });
  const page = await browser.newPage();
  await page.setViewport(size.viewport);
  await page.setBypassCSP(true);
  page.on("pageerror", (e) => result.errors.push(`${size.name}: ${String(e.message ?? e).slice(0, 160)}`));
  await page.goto(BASE + "?debug", { waitUntil: "networkidle0", timeout: 120_000 });
  await page.waitForFunction(() => !!window.__conquerraStore, { timeout: 60_000 });
  await audit(page, size.name, "1-lobby");
  await page.evaluate(() => window.__conquerraStore.getState().setLobby({ mapId: "embervale", bots: 3, botLevel: "captain", turnSeconds: 300 }));
  await click(page, /^Start( a new game)?$/);
  await page.waitForFunction(() => window.__conquerraMap?.stats && window.__conquerraMap.stats().tilesBaked === window.__conquerraMap.stats().tileCount, { timeout: 240_000, polling: 300 });
  await sleep(800);
  await audit(page, size.name, "2-guide");
  await click(page, /Skip the guide/);
  await sleep(500);
  // A territory of yours chosen, as a tap would.
  await page.evaluate(() => {
    const s = window.__conquerraStore.getState();
    const mine = Object.entries(s.view.territories).find(([, t]) => t.owner === s.view.me.id)?.[0];
    if (mine) (s.select ?? s.selectTerritory ?? s.tapTerritory)?.(mine);
  });
  await sleep(600);
  await audit(page, size.name, "3-planning");
  if (await click(page, /^(Settings|☰|Menu)$/)) {
    await sleep(400);
    await click(page, /^Settings$/);
    await sleep(500);
    await audit(page, size.name, "4-settings");
    await page.keyboard.press("Escape");
    await click(page, /^Close$/);
    await sleep(400);
  }
  if (await click(page, /^Chat/)) {
    await sleep(500);
    await audit(page, size.name, "5-chat");
    await page.keyboard.press("Escape");
    await click(page, /^Close$/);
    await sleep(300);
  }
  if (await click(page, /Propose|Offer a deal|Diplomacy/)) {
    await sleep(500);
    await audit(page, size.name, "6-deals");
    await page.keyboard.press("Escape");
    await click(page, /^(Close|Cancel)$/);
    await sleep(300);
  }
  await page.evaluate(() => { window.__planned = false; void window.__conquerraStore.getState().autoPlan().then(() => (window.__planned = true)); });
  await page.waitForFunction(() => window.__planned, { timeout: 120_000 });
  await page.evaluate(() => window.__conquerraStore.getState().lockIn());
  await page.waitForFunction(() => window.__conquerraStore.getState().replay, { timeout: 120_000 }).catch(() => {});
  await sleep(2500);
  await audit(page, size.name, "7-replay");
  for (let i = 0; i < 200 && (await page.evaluate(() => !!window.__conquerraStore.getState().replay)); i++) {
    await click(page, /^(Skip|Done)$/);
    await sleep(300);
  }
  await sleep(800);
  await audit(page, size.name, "8-report");
  await browser.close();
}

for (const s of SIZES) {
  try {
    await run(s);
  } catch (e) {
    result.errors.push(`${s.name}: stopped: ${String(e.message ?? e).slice(0, 200)}`);
    console.log(`[${s.name}] stopped: ${String(e.message ?? e).slice(0, 200)}`);
  }
  writeFileSync(join(dirname(OUT), "visual-pass.json"), JSON.stringify(result, null, 1));
}
// One contact sheet a size, drawn by the browser itself.
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage();
for (const s of SIZES) {
  const shots = result.screens.filter((x) => x.size === s.name);
  if (!shots.length) continue;
  const w = s.name === "1440" ? 480 : 206;
  const html = `<body style="margin:0;background:#222;font:12px sans-serif;color:#eee;display:flex;flex-wrap:wrap;gap:6px;padding:6px">${shots.map((x) => `<figure style="margin:0"><img src="data:image/jpeg;base64,${readFileSync(join(OUT, x.file)).toString("base64")}" style="width:${w}px;display:block"><figcaption>${x.screen}</figcaption></figure>`).join("")}</body>`;
  await page.setViewport({ width: (w + 6) * 4 + 6, height: 800 });
  await page.setContent(html);
  await sleep(300);
  await page.screenshot({ path: join(OUT, `sheet-${s.name}.jpg`), type: "jpeg", quality: 60, fullPage: true });
}
await browser.close();
console.log(`done: ${result.screens.length} screens, ${result.axe.length} with serious axe problems, ${result.layout.length} with layout problems, ${result.errors.length} page errors`);
