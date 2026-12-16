/**
 * QA session 1b, Part 1 in headless Chrome, in real games (not staged screens):
 *   bar     every top-bar button whole and inside the screen at 320, 360, 384 and 412 px: planning with a running
 *           clock, during the replay, with gold in purses, with No timer (QA1-09)
 *   seal    on a phone, one tap on the wax seal locks in while the turn's report is open (QA1-25)
 *   reload  a reload in the middle of a replay: Continue plays it, then opens its report (QA1-26)
 *
 *   node qa/qa1b/part1.mjs [bar,seal,reload]   (the built game served on 8787: `wrangler dev`, see the session prompt)
 * Exits 1 if any check fails. Screenshots: docs/art/screens/qa1b-bar-*.png.
 */
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const here = dirname(fileURLToPath(import.meta.url));
const SHOTS = join(here, "../../docs/art/screens");
mkdirSync(SHOTS, { recursive: true });
const URL = (process.env.QA_URL ?? "http://127.0.0.1:8787/") + "?debug";
const CHROME = process.env.CHROME ?? "/usr/bin/google-chrome";
const only = (process.argv[2] ?? "bar,seal,reload").split(",");
const WIDTHS = [320, 360, 384, 412];
const UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36";
const phone = (width, height = 915) => ({ width, height, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (ok, line) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${line}`);
};

const launch = () => puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 600_000, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"] });

async function start(page, lobby) {
  await page.goto(URL, { waitUntil: "networkidle0", timeout: 120_000 });
  await page.waitForFunction(() => !!window.__conquerraStore, { timeout: 60_000 });
  await page.evaluate((l) => window.__conquerraStore.getState().setLobby(l), lobby);
  await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent?.trim() === "Start")?.click());
  await mapReady(page);
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Skip the guide/i.test(b.textContent ?? ""))?.click());
  await sleep(300);
}
const mapReady = (page) => page.waitForFunction(() => window.__conquerraMap?.stats && window.__conquerraMap.stats().tilesBaked === window.__conquerraMap.stats().tileCount, { timeout: 180_000, polling: 250 });
const state = (page) =>
  page.evaluate(() => {
    const s = window.__conquerraStore.getState();
    return { screen: s.screen, turn: s.view?.turn, replay: !!s.replay, report: !!s.showReport, busy: !!s.busy, queue: s.queue.length };
  });
async function plan(page) {
  await page.evaluate(() => {
    window.__planned = false;
    void window.__conquerraStore.getState().autoPlan().then(() => (window.__planned = true));
  });
  await page.waitForFunction(() => window.__planned, { timeout: 60_000, polling: 100 });
}
const waitReplay = (page, turn) => page.waitForFunction((t) => !!window.__conquerraStore.getState().replay || window.__conquerraStore.getState().view.turn !== t, { timeout: 120_000, polling: 100 }, turn);
async function skipReplay(page) {
  for (let i = 0; i < 200; i++) {
    if (!(await state(page)).replay) return;
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /^Skip\b/.test(b.textContent?.trim() ?? "") && !/guide/i.test(b.textContent))?.click());
    await sleep(250);
  }
}

/** Every top-bar button: drawn, whole, inside the screen; Settings and chat each reachable (alone or through the menu). */
const measure = (page) =>
  page.evaluate(() => {
    const W = innerWidth;
    const bar = document.querySelector(".topbar");
    const shown = (e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden";
    };
    const name = (b) => (b.getAttribute("aria-label") || b.textContent || "").trim().slice(0, 28);
    const buttons = [...bar.querySelectorAll("button")].filter(shown);
    const outside = buttons.filter((b) => {
      const r = b.getBoundingClientRect();
      return r.left < -0.5 || r.right > W + 0.5 || r.top < -0.5;
    });
    // Nothing in the bar drawn over anything else in it (text over a button, or two buttons).
    const parts = [...bar.querySelectorAll(".stat, .turn > *, button")].filter(shown).filter((e) => !e.closest(".bar-menu-list"));
    const overlaps = [];
    for (let i = 0; i < parts.length; i++)
      for (let j = i + 1; j < parts.length; j++) {
        if (parts[i].contains(parts[j]) || parts[j].contains(parts[i])) continue;
        const a = parts[i].getBoundingClientRect(), b = parts[j].getBoundingClientRect();
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) overlaps.push(`${name(parts[i]) || parts[i].className} / ${name(parts[j]) || parts[j].className}`);
      }
    const has = (re) => buttons.some((b) => re.test(name(b)));
    return {
      W,
      buttons: buttons.map((b) => `${name(b)}[${Math.round(b.getBoundingClientRect().left)},${Math.round(b.getBoundingClientRect().right)}]`),
      outside: outside.map(name),
      overlaps,
      settings: has(/Settings/),
      chat: has(/^Chat/),
      timer: !!bar.querySelector(".timer") && shown(bar.querySelector(".timer")),
      purses: !!bar.querySelector(".purses"),
      gold: bar.querySelector(".stat")?.getAttribute("title") ?? "",
    };
  });

async function barAt(page, label) {
  for (const w of WIDTHS) {
    await page.setViewport(phone(w));
    await sleep(500);
    const m = await measure(page);
    check(m.outside.length === 0 && m.overlaps.length === 0 && m.settings && m.chat, `bar ${label} @${w}: ${m.buttons.join(" ")}${m.outside.length ? ` OUTSIDE: ${m.outside}` : ""}${m.overlaps.length ? ` OVERLAP: ${m.overlaps.join("; ")}` : ""}${m.settings ? "" : " NO SETTINGS"}${m.chat ? "" : " NO CHAT"}`);
    await page.screenshot({ path: join(SHOTS, `qa1b-bar-${label.replace(/\W+/g, "-")}-${w}.png`), clip: { x: 0, y: 0, width: w, height: 64 } });
    if (w < 380) {
      // The shared button: both entries inside the screen, and Settings opens from it with its Close inside too.
      await page.click(".bar-menu");
      await sleep(300);
      const list = await page.evaluate(() =>
        [...document.querySelectorAll(".bar-menu-list button")].map((b) => {
          const r = b.getBoundingClientRect();
          return { t: b.textContent.trim(), in: r.left >= 0 && r.right <= innerWidth && r.height >= 40 };
        }),
      );
      check(list.length === 2 && list.every((x) => x.in), `bar ${label} @${w}: the shared menu shows ${list.map((x) => `${x.t}${x.in ? "" : " (OUT or small)"}`).join(", ")}`);
      await page.evaluate(() => [...document.querySelectorAll(".bar-menu-list button")].find((b) => /Settings/.test(b.textContent))?.click());
      await sleep(400);
      const set = await page.evaluate(() => {
        const close = [...document.querySelectorAll(".popover button")].find((b) => b.textContent.trim() === "Close");
        const r = close?.getBoundingClientRect();
        return close ? { in: r.right <= innerWidth && r.left >= 0, h: Math.round(r.height) } : null;
      });
      check(!!set && set.in && set.h >= 40, `bar ${label} @${w}: Settings opens from the menu; its Close ${set ? `inside ${set.in}, ${set.h} px tall` : "missing"}`);
      if (label === "planning-clock") await page.screenshot({ path: join(SHOTS, `qa1b-phone-settings-${w}.png`) });
      await page.evaluate(() => [...document.querySelectorAll(".popover button")].find((b) => b.textContent.trim() === "Close")?.click());
      await sleep(200);
    }
  }
  await page.setViewport(phone(412));
  await sleep(300);
}

async function bar() {
  const browser = await launch();
  const page = await browser.newPage();
  await page.emulate({ viewport: phone(412), userAgent: UA });
  await start(page, { mapId: "wyrmland", bots: 5, botLevel: "marshal", turnSeconds: 300 });
  await barAt(page, "planning-clock");
  // Play on until gold sits in your leaders' purses, measuring once during a replay on the way.
  let replayDone = false;
  for (let i = 0; i < 6; i++) {
    const s = await state(page);
    if ((await measure(page)).purses) break;
    await plan(page);
    await page.click(".seal");
    await waitReplay(page, s.turn);
    if (!replayDone && (await state(page)).replay) {
      await page.evaluate(() => window.__conquerraStore.getState().replay && document.querySelector(".replay-bar"));
      await barAt(page, "replay");
      replayDone = true;
    }
    await skipReplay(page);
    await page.evaluate(() => window.__conquerraStore.getState().setShowReport(false));
    await sleep(300);
  }
  check(replayDone, "a replay was measured");
  const m = await measure(page);
  check(m.purses, `gold in purses by turn ${(await state(page)).turn} (the gold's tooltip: "${m.gold}")`);
  if (m.purses) {
    await plan(page);
    await barAt(page, "purses-clock");
  }
  // Paused (single player's own pause button).
  await page.evaluate(() => [...document.querySelectorAll(".topbar button")].find((b) => /Pause the timer/.test(b.getAttribute("aria-label") ?? ""))?.click());
  await sleep(400);
  await barAt(page, "paused");
  await browser.close();

  // (A fresh browser: the first game's autosave would put a question in front of Start.)
  const browser2 = await launch();
  const page2 = await browser2.newPage();
  await page2.emulate({ viewport: phone(412), userAgent: UA });
  await start(page2, { mapId: "wyrmland", bots: 5, botLevel: "marshal", turnSeconds: null });
  await plan(page2);
  await barAt(page2, "no-timer");
  await browser2.close();
}

async function seal() {
  const browser = await launch();
  const page = await browser.newPage();
  await page.emulate({ viewport: phone(412), userAgent: UA });
  await start(page, { mapId: "wyrmland", bots: 5, botLevel: "marshal", turnSeconds: null });
  for (let t = 0; t < 3; t++) {
    const s0 = await state(page);
    await plan(page);
    await page.tap(".seal");
    await waitReplay(page, s0.turn);
    await skipReplay(page);
    await sleep(500);
    const s1 = await state(page);
    if (!s1.report) {
      check(false, `turn ${s1.turn}: the report didn't open after the replay`);
      continue;
    }
    // The report is open. Plan, then one tap on the seal.
    await plan(page);
    const seen = await page.evaluate(() => {
      const r = document.querySelector(".phonebar .seal").getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { onTop: !!top?.closest(".seal") };
    });
    await page.tap(".phonebar .seal");
    const locked = await page
      .waitForFunction((t) => { const g = window.__conquerraStore.getState(); return g.busy || !!g.replay || g.view.turn !== t; }, { timeout: 15_000, polling: 50 }, s1.turn)
      .then(() => true)
      .catch(() => false);
    check(locked && seen.onTop, `turn ${s1.turn}, report open: the seal is on top (${seen.onTop}) and one tap locked in (${locked})`);
    if (t === 0) await page.screenshot({ path: join(SHOTS, "qa1b-phone-report-seal-412.png") }).catch(() => {});
    await waitReplay(page, s1.turn);
  }
  await browser.close();
}

async function reload() {
  const browser = await launch();
  const page = await browser.newPage();
  await page.emulate({ viewport: phone(412), userAgent: UA });
  await start(page, { mapId: "embervale", bots: 3, turnSeconds: null });
  for (let i = 0; i < 2; i++) {
    const s = await state(page);
    await plan(page);
    await page.tap(".seal");
    await waitReplay(page, s.turn);
    await skipReplay(page);
    await page.evaluate(() => window.__conquerraStore.getState().setShowReport(false));
  }
  // Lock in, and reload while the replay plays.
  const s = await state(page);
  await plan(page);
  await page.tap(".seal");
  await page.waitForFunction(() => !!window.__conquerraStore.getState().replay, { timeout: 60_000, polling: 50 });
  await sleep(800);
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => /Continue/i.test(b.textContent)), { timeout: 60_000 });
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Continue/i.test(b.textContent))?.click());
  await page.waitForFunction(() => window.__conquerraStore.getState().screen === "game", { timeout: 60_000 });
  await mapReady(page);
  const back = await state(page);
  check(back.replay && back.turn === s.turn + 1, `reload during turn ${s.turn}'s replay: after Continue, turn ${back.turn}, the replay plays again (${back.replay})`);
  await skipReplay(page);
  await sleep(400);
  const after = await state(page);
  check(after.report, `then its report opens (${after.report})`);
  // A second reload once it's been seen: no replay this time.
  await page.evaluate(() => window.__conquerraStore.getState().setShowReport(false));
  await sleep(2500);
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => /Continue/i.test(b.textContent)), { timeout: 60_000 });
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Continue/i.test(b.textContent))?.click());
  await page.waitForFunction(() => window.__conquerraStore.getState().screen === "game", { timeout: 60_000 });
  await sleep(1500);
  const again = await state(page);
  check(!again.replay && !again.report, `reload once it's been seen: Continue opens on planning (replay ${again.replay}, report ${again.report})`);
  await browser.close();
}

const tracks = { bar, seal, reload };
for (const k of only) {
  try {
    await tracks[k]();
  } catch (e) {
    check(false, `${k} crashed: ${e.message?.slice(0, 300)}`);
  }
}
console.log(failed ? `${failed} check(s) failed` : "all checks passed");
process.exit(failed ? 1 : 0);
