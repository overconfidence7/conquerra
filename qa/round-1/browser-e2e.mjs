/**
 * QA round 1, track E: the built game in headless Chrome, as different people would use it.
 *   E1  a whole single-player game on a phone, start to finish: console errors, memory every 5 turns, turn timings
 *   E2  a monkey: 250 random taps and clicks on whatever is on screen, watching for a blank page or a thrown error
 *   E3  reload in the middle of a turn and in the middle of the replay: does Continue bring the game back
 *   E4  what one visit keeps; then offline after one game on Embervale: does the game still open, and start another there
 *   E5  accessibility (axe-core) on the lobby, the game screen and Settings; every tap target under 40 px
 *   E6  the screens at sizes nobody has shot: 320x568, a phone on its side (915x412), 2560x1440, and 200% zoom
 *   E7  keyboard only: can the lobby start a game without a mouse
 *
 *   node qa/round-1/browser-e2e.mjs [E1,E2,...]   (needs the built game served: wrangler dev serves dist/ on 8787)
 * Writes qa/round-1/out/*.png and qa/round-1/out/e2e.json.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, "out");
mkdirSync(OUT, { recursive: true });
const URL = process.env.QA_URL ?? "http://127.0.0.1:8787/";
const CHROME = process.env.CHROME ?? "/usr/bin/google-chrome";
const AXE = process.env.AXE ?? "/home/claude/scratch/axe/node_modules/axe-core/axe.min.js";
const only = (process.argv[2] ?? "E1,E2,E3,E4,E5,E6,E7").split(",");
const PHONE = { width: 412, height: 915, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESKTOP = { width: 1440, height: 900, deviceScaleFactor: 1 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const report = {};
const log = (track, line) => {
  (report[track] ??= []).push(line);
  console.log(`[${track}] ${line}`);
};

const launch = () => puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 600_000, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox", "--js-flags=--expose-gc"] });

function watch(page, track) {
  const errs = [];
  page.on("pageerror", (e) => errs.push(`pageerror: ${String(e.message ?? e).slice(0, 200)}`));
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") errs.push(`console.${m.type()}: ${m.text().slice(0, 200)}`);
  });
  page.on("requestfailed", (r) => errs.push(`requestfailed: ${r.url().slice(0, 120)} ${r.failure()?.errorText}`));
  page.on("response", (r) => {
    if (r.status() >= 400 && !r.url().includes("/api/")) errs.push(`http ${r.status()}: ${r.url().slice(0, 120)}`);
  });
  return () => {
    const uniq = [...new Set(errs)];
    if (uniq.length) log(track, `errors and warnings (${errs.length}, ${uniq.length} distinct):\n    ${uniq.slice(0, 25).join("\n    ")}`);
    else log(track, "no console errors, warnings, failed requests or page errors");
    return uniq;
  };
}

const st = (page) =>
  page.evaluate(() => {
    const s = window.__conquerraStore?.getState?.();
    if (!s) return { screen: "none" };
    const me = s.view?.players?.find((p) => p.id === s.view.me.id);
    return { screen: s.screen, turn: s.view?.turn, replay: !!s.replay, winner: s.view?.winner ?? null, out: !!me && me.eliminatedTurn != null };
  });

async function startSingle(page, lobby = {}) {
  await page.goto(URL + "?debug&debug", { waitUntil: "networkidle0", timeout: 120000 });
  await page.waitForFunction(() => !!window.__conquerraStore, { timeout: 60000 });
  await page.evaluate((l) => window.__conquerraStore.getState().setLobby(l), lobby);
  // (QA session 1b: with a game saved from an earlier track the button reads "Start a new game".)
  await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^Start( a new game)?$/.test(x.textContent?.trim() ?? ""))?.click());
  await page.waitForFunction(() => window.__conquerraMap?.stats && window.__conquerraMap.stats().tilesBaked === window.__conquerraMap.stats().tileCount, { timeout: 180000, polling: 200 });
  await sleep(500);
  // (A fresh profile gets the guided first game; these tracks play past it.)
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Skip the guide/i.test(b.textContent ?? ""))?.click());
  await sleep(300);
}

async function planAndLock(page) {
  await page.evaluate(() => {
    window.__planned = false;
    void window.__conquerraStore.getState().autoPlan().then(() => (window.__planned = true));
  });
  await page.waitForFunction(() => window.__planned, { timeout: 60000, polling: 100 });
  const seal = await page.$(".seal");
  if (seal) await seal.click();
  else await page.evaluate(() => window.__conquerraStore.getState().lockIn?.());
}

async function finishReplay(page) {
  for (let i = 0; i < 400; i++) {
    const s = await st(page);
    if (!s.replay) return;
    const skipped = await page.evaluate(() => {
      const b = [...document.querySelectorAll("button")].find((x) => /^(Skip|Done|Close|Continue)$/i.test(x.textContent?.trim() ?? ""));
      if (b) b.click();
      return !!b;
    });
    await sleep(skipped ? 300 : 150);
  }
}

async function E1() {
  const browser = await launch();
  const page = await browser.newPage();
  await page.emulate({ viewport: PHONE, userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36" });
  const done = watch(page, "E1");
  const t0 = Date.now();
  await startSingle(page, { mapId: "wyrmland", bots: 5, botLevel: "marshal", turnSeconds: null });
  log("E1", `map ready on a phone in ${((Date.now() - t0) / 1000).toFixed(1)} s (headless, software GPU)`);
  const heap = [];
  const turnMs = [];
  for (let i = 0; i < 70; i++) {
    const s = await st(page);
    if (s.winner || s.out) {
      log("E1", `game ended on turn ${s.turn}: winner ${s.winner}, knocked out ${s.out}`);
      break;
    }
    const a = Date.now();
    await planAndLock(page);
    await page.waitForFunction((t) => window.__conquerraStore.getState().view?.turn !== t || window.__conquerraStore.getState().replay, { timeout: 120000, polling: 200 }, s.turn).catch(() => log("E1", `turn ${s.turn}: nothing happened 120 s after locking in`));
    await finishReplay(page);
    turnMs.push(Date.now() - a);
    if (i % 5 === 0) {
      const m = await page.evaluate(() => {
        if (window.gc) window.gc();
        return performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null;
      });
      heap.push(`t${s.turn}:${m}MB`);
    }
  }
  const s = await st(page);
  log("E1", `last turn ${s.turn}; turn round trips (lock to next turn, replay skipped) median ${turnMs.sort((a, b) => a - b)[Math.floor(turnMs.length / 2)]} ms, worst ${Math.max(...turnMs)} ms`);
  log("E1", `JS heap after GC: ${heap.join(" ")}`);
  await page.screenshot({ path: join(OUT, "e1-phone-end.png") });
  report.E1errors = done();
  await browser.close();
}

async function E2() {
  const browser = await launch();
  const page = await browser.newPage();
  await page.setViewport(DESKTOP);
  const done = watch(page, "E2");
  await startSingle(page, { mapId: "embervale", bots: 3, turnSeconds: null });
  let r = 12345;
  const rand = () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  let blank = 0;
  const clicked = {};
  page.on("dialog", (d) => (log("E2", `a browser dialog opened: ${d.message().slice(0, 80)}`), d.dismiss()));
  let stuck = 0;
  for (let i = 0; i < 150; i++) {
    const step = async () => {
    const targets = await page.$$eval("button:not([disabled]), [role=button], a[href], select, input", (els) =>
      els
        .filter((e) => {
          const b = e.getBoundingClientRect();
          return b.width > 0 && b.height > 0 && b.bottom > 0 && b.right > 0 && b.top < innerHeight && b.left < innerWidth;
        })
        .map((e, k) => ({ k, label: (e.textContent || e.getAttribute("aria-label") || e.tagName).trim().slice(0, 30), x: e.getBoundingClientRect().x + e.getBoundingClientRect().width / 2, y: e.getBoundingClientRect().y + e.getBoundingClientRect().height / 2 })),
    );
    const avoid = /Resign|Leave|Delete|Quit|Exit|Sign out|Report|Block/i;
    const pool = targets.filter((x) => !avoid.test(x.label));
    if (rand() < 0.35 || !pool.length) {
      await page.mouse.click(Math.floor(rand() * DESKTOP.width), Math.floor(rand() * DESKTOP.height));
    } else {
      const t = pool[Math.floor(rand() * pool.length)];
      clicked[t.label] = (clicked[t.label] ?? 0) + 1;
      await page.mouse.click(t.x, t.y).catch(() => {});
    }
    if (rand() < 0.1) await page.keyboard.press(["Escape", "Enter", "Tab", " ", "ArrowLeft"][Math.floor(rand() * 5)]);
    await sleep(120);
    const html = await page.evaluate(() => document.body.innerText.trim().length);
    if (html < 5) {
      blank++;
      await page.screenshot({ path: join(OUT, `e2-blank-${i}.png`) });
    }
    };
    const ok = await Promise.race([step().then(() => true), sleep(30000).then(() => false)]);
    if (!ok) {
      stuck++;
      const where = await Promise.race([page.evaluate(() => `${window.__conquerraStore?.getState?.().screen} ${document.body.innerText.slice(0, 120).replace(/\s+/g, " ")}`), sleep(10000).then(() => "page not answering")]);
      log("E2", `step ${i}: no answer from the page for 30 s (${where}); last clicks: ${Object.keys(clicked).slice(-3).join(", ")}`);
      await page.screenshot({ path: join(OUT, `e2-stuck-${i}.png`) }).catch(() => {});
      if (stuck >= 2) break;
    }
  }
  log("E2", `${150} random actions (${stuck} stuck); blank screens: ${blank}; most clicked: ${Object.entries(clicked).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k}×${v}`).join(", ")}`);
  await page.screenshot({ path: join(OUT, "e2-monkey-end.png") });
  report.E2errors = done();
  await browser.close();
}

async function E3() {
  const browser = await launch();
  const page = await browser.newPage();
  await page.setViewport(DESKTOP);
  const done = watch(page, "E3");
  await startSingle(page, { mapId: "embervale", bots: 3, turnSeconds: null });
  for (let i = 0; i < 3; i++) {
    await planAndLock(page);
    await sleep(1500);
    await finishReplay(page);
  }
  const before = await st(page);
  // Plan orders, don't lock, reload.
  await page.evaluate(() => {
    window.__planned = false;
    void window.__conquerraStore.getState().autoPlan().then(() => (window.__planned = true));
  });
  await page.waitForFunction(() => window.__planned, { timeout: 60000 });
  const queued = await page.evaluate(() => window.__conquerraStore.getState().orders?.length ?? window.__conquerraStore.getState().queue?.length ?? null);
  await sleep(2500);
  await page.reload({ waitUntil: "networkidle0" });
  await sleep(1500);
  const lobbyText = await page.evaluate(() => [...document.querySelectorAll("button")].map((b) => b.textContent.trim()).filter((t) => /Continue/i.test(t)));
  log("E3", `before reload: turn ${before.turn}, ${queued} orders queued; after reload the lobby offers: ${JSON.stringify(lobbyText)}`);
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Continue/i.test(b.textContent))?.click());
  await page.waitForFunction(() => window.__conquerraStore.getState().screen !== "lobby", { timeout: 60000 }).catch(() => {});
  await sleep(3000);
  const after = await st(page);
  const queuedAfter = await page.evaluate(() => window.__conquerraStore.getState().orders?.length ?? window.__conquerraStore.getState().queue?.length ?? null);
  log("E3", `after Continue: screen ${after.screen}, turn ${after.turn}, ${queuedAfter} orders queued (were ${queued})`);
  // Reload in the middle of a replay.
  await planAndLock(page);
  await page.waitForFunction(() => window.__conquerraStore.getState().replay, { timeout: 60000 }).catch(() => {});
  await sleep(1200);
  const mid = await st(page);
  await page.reload({ waitUntil: "networkidle0" });
  await sleep(1500);
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Continue/i.test(b.textContent))?.click());
  await sleep(5000);
  const after2 = await st(page);
  log("E3", `reload during turn ${mid.turn}'s replay (replay on: ${mid.replay}); after Continue: turn ${after2.turn}, replay ${after2.replay}, screen ${after2.screen}`);
  await page.screenshot({ path: join(OUT, "e3-after-reload.png") });
  report.E3errors = done();
  await browser.close();
}

async function E4() {
  const browser = await launch();
  const page = await browser.newPage();
  await page.setViewport(DESKTOP);
  const done = watch(page, "E4");
  await page.goto(URL + "?debug&debug", { waitUntil: "networkidle0" });
  // Let the service worker install and precache.
  const t0 = Date.now();
  const ready = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return "no service worker";
    const reg = await navigator.serviceWorker.ready;
    return reg.active ? "active" : "not active";
  });
  await sleep(20000);
  const cached = await page.evaluate(async () => {
    let n = 0;
    let bytes = 0;
    for (const k of await caches.keys()) {
      const c = await caches.open(k);
      const reqs = await c.keys();
      n += reqs.length;
      for (const r of reqs.slice(0, 400)) {
        const res = await c.match(r);
        bytes += res ? (await res.clone().blob()).size : 0;
      }
    }
    return { n, mb: +(bytes / 1e6).toFixed(1) };
  });
  log("E4", `service worker ${ready}; after ${((Date.now() - t0) / 1000).toFixed(0)} s it had cached ${cached.n} files, ${cached.mb} MB (what a phone downloads on its first visit)`);
  // (Loop F2: a map plays offline once it has been played once, so one game first.)
  await startSingle(page, { mapId: "embervale", bots: 3, turnSeconds: null });
  await sleep(8000);
  await page.evaluate(() => window.__conquerraStore.getState().lockIn?.());
  await sleep(4000);
  const kept = await page.evaluate(async () => {
    const out = {};
    for (const k of await caches.keys()) out[k.replace(/-http.*/, "")] = (await (await caches.open(k)).keys()).length;
    return out;
  });
  log("E4", `after one game on Embervale it keeps ${JSON.stringify(kept)}`);
  await page.setOfflineMode(true);
  await page.reload({ waitUntil: "domcontentloaded" }).catch((e) => log("E4", `offline reload: ${e.message}`));
  await sleep(4000);
  const text = await page.evaluate(() => document.body.innerText.slice(0, 80).replace(/\s+/g, " "));
  log("E4", `offline reload shows: "${text}"`);
  try {
    await page.evaluate(() => window.__conquerraStore.getState().setLobby({ mapId: "embervale", bots: 3 }));
    await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^Start( a new game)?$/.test(x.textContent?.trim() ?? ""))?.click());
    await page.waitForFunction(() => window.__conquerraMap?.stats && window.__conquerraMap.stats().tilesBaked === window.__conquerraMap.stats().tileCount, { timeout: 90000 });
    const art = await page.evaluate(() => window.__conquerraMap.stats().realArt.length);
    log("E4", `offline: a single-player game starts and the map draws (${art} painted pictures)`);
  } catch (e) {
    log("E4", `offline: a single-player game did NOT start (${e.message.slice(0, 100)})`);
  }
  await page.screenshot({ path: join(OUT, "e4-offline.png") });
  report.E4errors = done();
  await browser.close();
}

async function axe(page, label) {
  // (QA session 1b: axe-core goes in as an inline script, which the page's CSP rightly refuses; E5 sets
  // page.setBypassCSP(true) before loading the page, for axe's sake only.)
  await page.addScriptTag({ content: readFileSync(AXE, "utf8") });
  const res = await page.evaluate(async () => {
    const r = await window.axe.run(document, { resultTypes: ["violations"] });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, help: v.help, eg: v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ").slice(0, 120) }));
  });
  log("E5", `${label}: ${res.length} kinds of accessibility problem\n    ${res.map((v) => `${v.impact} ${v.id} ×${v.n}: ${v.help} (e.g. ${v.eg})`).join("\n    ")}`);
  const small = await page.evaluate(() =>
    [...document.querySelectorAll("button, [role=button], a[href], select, input")]
      .filter((e) => {
        const b = e.getBoundingClientRect();
        return b.width > 0 && b.height > 0 && (b.width < 40 || b.height < 40) && b.top < innerHeight && b.bottom > 0;
      })
      .map((e) => `${(e.textContent || e.getAttribute("aria-label") || e.className || e.tagName).trim().slice(0, 24)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`),
  );
  log("E5", `${label}: ${small.length} tap targets under 40 px: ${small.slice(0, 15).join("; ")}`);
}

async function E5() {
  const browser = await launch();
  const page = await browser.newPage();
  await page.emulate({ viewport: PHONE, userAgent: "Mozilla/5.0 (Linux; Android 14) Mobile" });
  await page.setBypassCSP(true);
  const done = watch(page, "E5");
  await page.goto(URL + "?debug&debug", { waitUntil: "networkidle0" });
  await sleep(1000);
  await axe(page, "lobby (phone)");
  await startSingle(page, { mapId: "embervale", bots: 3, turnSeconds: null });
  await axe(page, "game screen (phone)");
  const opened = await page.evaluate(() => {
    const b = [...document.querySelectorAll("button")].find((x) => /settings|menu|☰/i.test(x.getAttribute("aria-label") ?? x.textContent ?? ""));
    b?.click();
    return b ? (b.getAttribute("aria-label") ?? b.textContent) : null;
  });
  await sleep(800);
  if (opened) await axe(page, `after "${opened}" (phone)`);
  report.E5errors = done();
  await browser.close();
}

async function E6() {
  const browser = await launch();
  const sizes = [
    ["320x568 small phone", { width: 320, height: 568, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
    ["915x412 phone on its side", { width: 915, height: 412, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
    ["2560x1440", { width: 2560, height: 1440, deviceScaleFactor: 1 }],
    ["1280x720 at 200% zoom", { width: 640, height: 360, deviceScaleFactor: 2 }],
  ];
  for (const [label, vp] of sizes) {
    const page = await browser.newPage();
    await page.setViewport(vp);
    const done = watch(page, "E6");
    for (const where of ["lobby", "game"]) {
      if (where === "lobby") {
        await page.goto(URL + "?debug&debug", { waitUntil: "networkidle0" });
        await sleep(800);
      } else await startSingle(page, { mapId: "embervale", bots: 3, turnSeconds: null });
      const lay = await page.evaluate(() => {
        const W = innerWidth, H = innerHeight;
        const hscroll = document.documentElement.scrollWidth > W + 1;
        const cut = [...document.querySelectorAll("button, h1, h2, [role=button]")]
          .filter((e) => {
            const b = e.getBoundingClientRect();
            const cs = getComputedStyle(e);
            return b.width > 0 && cs.visibility !== "hidden" && (b.right > W + 1 || b.left < -1);
          })
          .map((e) => (e.textContent || e.getAttribute("aria-label") || "").trim().slice(0, 20));
        const overlap = [];
        const btns = [...document.querySelectorAll("button")].filter((e) => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().top < H);
        for (let i = 0; i < btns.length; i++)
          for (let j = i + 1; j < btns.length; j++) {
            const a = btns[i].getBoundingClientRect(), b = btns[j].getBoundingClientRect();
            const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (ox > 6 && oy > 6 && !btns[i].contains(btns[j]) && !btns[j].contains(btns[i])) overlap.push(`${btns[i].textContent.trim().slice(0, 14)} / ${btns[j].textContent.trim().slice(0, 14)}`);
          }
        return { hscroll, cut, overlap: overlap.slice(0, 8) };
      });
      log("E6", `${label}, ${where}: sideways scroll ${lay.hscroll}; cut off: ${JSON.stringify(lay.cut.slice(0, 8))}; buttons on top of each other: ${JSON.stringify(lay.overlap)}`);
      await page.screenshot({ path: join(OUT, `e6-${label.split(" ")[0]}-${where}.png`) });
    }
    report[`E6errors-${label}`] = done();
    await page.close();
  }
  await browser.close();
}

async function E7() {
  const browser = await launch();
  const page = await browser.newPage();
  await page.setViewport(DESKTOP);
  const done = watch(page, "E7");
  await page.goto(URL + "?debug&debug", { waitUntil: "networkidle0" });
  await sleep(800);
  const seen = [];
  let reachedStart = false;
  let focusVisible = 0;
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    const f = await page.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return null;
      const cs = getComputedStyle(e);
      const ring = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0 ? "outline" : cs.boxShadow !== "none" ? "shadow" : "";
      return { label: (e.textContent || e.getAttribute("aria-label") || e.tagName).trim().slice(0, 24), ring };
    });
    if (!f) continue;
    seen.push(f.label);
    if (f.ring) focusVisible++;
    if (f.label === "Start") {
      reachedStart = true;
      break;
    }
  }
  log("E7", `Tab reached ${seen.length} controls${reachedStart ? ", Start among them" : ", never Start"}; ${focusVisible} showed a focus ring; order: ${seen.slice(0, 20).join(" › ")}`);
  if (reachedStart) {
    await page.keyboard.press("Enter");
    const ok = await page.waitForFunction(() => window.__conquerraStore.getState().screen !== "lobby", { timeout: 60000 }).then(() => true).catch(() => false);
    log("E7", `Enter on Start: game ${ok ? "started" : "did not start"}`);
    if (ok) {
      await sleep(4000);
      const tabsInGame = [];
      for (let i = 0; i < 15; i++) {
        await page.keyboard.press("Tab");
        tabsInGame.push(await page.evaluate(() => (document.activeElement?.textContent || document.activeElement?.getAttribute("aria-label") || document.activeElement?.tagName || "").trim().slice(0, 18)));
      }
      log("E7", `in the game, Tab goes: ${tabsInGame.join(" › ")} (can a territory be picked or an order given by keyboard?)`);
    }
  }
  report.E7errors = done();
  await browser.close();
}

const tracks = { E1, E2, E3, E4, E5, E6, E7 };
for (const k of only) {
  try {
    await tracks[k]();
  } catch (e) {
    log(k, `TRACK CRASHED: ${e.message?.slice(0, 300)}`);
  }
  writeFileSync(join(OUT, "e2e.json"), JSON.stringify(report, null, 2));
}
