/**
 * QA session 1b, Part 3: the page under its Content-Security-Policy, in headless Chrome against `wrangler dev` (which
 * sends the real headers). Every CSP violation is caught (the `securitypolicyviolation` event and Chrome's "Refused
 * to ..." console lines), along with page errors.
 *   single  a whole single-player game on a phone, to its end, with Settings, the Chronicle, a save and Watch again
 *   online  an online table: the page's own account makes it, a second account joins and sits over the API and a
 *           WebSocket (as table-harness.mjs does), the page starts it and plays two turns
 *
 *   node qa/qa1b/csp-check.mjs [single,online]
 * Exits 1 on any violation or failed check.
 */
import puppeteer from "puppeteer-core";

const BASE = process.env.QA_BASE ?? "http://127.0.0.1:8787";
const CHROME = process.env.CHROME ?? "/usr/bin/google-chrome";
const only = (process.argv[2] ?? "single,online").split(",");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PHONE = { width: 412, height: 915, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
let failed = 0;
const check = (ok, line) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${line}`);
};
const launch = () => puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 600_000, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"] });

/** Catch every CSP violation and page error on this page (and in its workers' console lines). */
async function watch(page) {
  const seen = [];
  await page.evaluateOnNewDocument(() => {
    window.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`));
  });
  page.on("console", (m) => /Content Security Policy|Refused to/i.test(m.text()) && seen.push(`console: ${m.text().slice(0, 240)}`));
  page.on("pageerror", (e) => seen.push(`pageerror: ${String(e.message ?? e).slice(0, 240)}`));
  return async () => {
    const inPage = await page.evaluate(() => window.__csp ?? []).catch(() => []);
    return [...new Set([...seen, ...inPage])];
  };
}

const mapReady = (page) => page.waitForFunction(() => window.__conquerraMap?.stats && window.__conquerraMap.stats().tilesBaked === window.__conquerraMap.stats().tileCount, { timeout: 180_000, polling: 250 });
const st = (page) => page.evaluate(() => {
  const s = window.__conquerraStore.getState();
  const me = s.view?.players?.find((p) => p.id === s.view.me.id);
  return { screen: s.screen, turn: s.view?.turn, replay: !!s.replay, winner: s.view?.winner ?? null, out: !!me && me.eliminatedTurn != null, renderer: document.querySelector(".map-host")?.dataset.renderer ?? null };
});
async function plan(page) {
  await page.evaluate(() => {
    window.__planned = false;
    void window.__conquerraStore.getState().autoPlan().then(() => (window.__planned = true));
  });
  await page.waitForFunction(() => window.__planned, { timeout: 60_000, polling: 100 });
}
async function skip(page) {
  for (let i = 0; i < 300; i++) {
    if (!(await st(page)).replay) return;
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /^Skip\b/.test(b.textContent?.trim() ?? "") && !/guide/i.test(b.textContent))?.click());
    await sleep(200);
  }
}
const click = (page, re) => page.evaluate((src) => { const b = [...document.querySelectorAll("button")].find((x) => new RegExp(src).test((x.getAttribute("aria-label") ?? "") + " " + x.textContent)); b?.click(); return !!b; }, re.source);

async function single() {
  const browser = await launch();
  const page = await browser.newPage();
  await page.emulate({ viewport: PHONE, userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36" });
  const done = await watch(page);
  await page.goto(`${BASE}/?debug`, { waitUntil: "networkidle0", timeout: 120_000 });
  await page.evaluate(() => window.__conquerraStore.getState().setLobby({ mapId: "embervale", bots: 1, botLevel: "recruit", turnSeconds: null }));
  await click(page, /^\s*Start\s*$/);
  await mapReady(page);
  await click(page, /Skip the guide/);
  const r = await st(page);
  check(r.renderer === "illustrated", `the painted map runs under the policy (renderer: ${r.renderer}; "svg" would mean Pixi failed to start)`);
  let turns = 0;
  for (; turns < 80; turns++) {
    const s = await st(page);
    if (s.winner || s.out || s.screen === "over") break;
    await plan(page);
    await page.tap(".phonebar .seal");
    await page.waitForFunction((t) => { const g = window.__conquerraStore.getState(); return !!g.replay || g.view.turn !== t || g.screen === "over"; }, { timeout: 120_000, polling: 100 }, s.turn);
    if (turns === 1) {
      await sleep(1500); // a little of the replay itself, with its effects
    }
    await skip(page);
    if (turns === 2) {
      // Watch again, the Chronicle, Settings and a save to a slot.
      await click(page, /^Watch again$/);
      await sleep(1500);
      await skip(page);
      await page.evaluate(() => window.__conquerraStore.getState().setShowReport(false));
      await click(page, /^Settings$/);
      await sleep(500);
      await click(page, /^Save/);
      await sleep(800);
      await page.keyboard.press("Escape");
      await click(page, /^Close$/);
    }
    await page.evaluate(() => window.__conquerraStore.getState().setShowReport?.(false));
  }
  const end = await st(page);
  check(!!end.winner || end.out || end.screen === "over", `the game ran to its end in ${turns} turns (winner ${end.winner}, screen ${end.screen})`);
  await sleep(1500);
  const v = await done();
  check(v.length === 0, `single player: ${v.length} CSP violations or page errors${v.length ? `\n    ${v.slice(0, 12).join("\n    ")}` : ""}`);
  await browser.close();
}

/** The second account's WebSocket, as the harness's page() does. */
function seat(id, code) {
  const ws = new WebSocket(`${BASE.replace(/^http/, "ws")}/api/games/${id}/ws?code=${code}`, { headers: { "X-Dev-Email": "guest@qa1b.test" } });
  let next = 1;
  const waiting = new Map();
  const pushes = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id && waiting.has(m.id)) (waiting.get(m.id)(m), waiting.delete(m.id));
    else pushes.push(m);
  };
  const open = new Promise((res, rej) => ((ws.onopen = res), (ws.onerror = () => rej(new Error("the guest's socket didn't open")))));
  return {
    pushes,
    async ask(body) {
      await open;
      const n = next++;
      return new Promise((res) => (waiting.set(n, res), ws.send(JSON.stringify({ ...body, id: n }))));
    },
    close: () => ws.close(),
  };
}

async function online() {
  const browser = await launch();
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const done = await watch(page);
  await page.goto(`${BASE}/?debug`, { waitUntil: "networkidle0", timeout: 120_000 });
  // The page's own account (wrangler dev's DEV_EMAIL) makes a table, as the lobby's online block does.
  const made = await page.evaluate(async () => {
    const settings = { mapId: "embervale", bots: 2, botLevel: "captain", luck: 0.3, fog: true, mode: "classic", turnSeconds: 300, house: 0 };
    const r = await fetch("/api/games", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ settings, leadersRun: true }) });
    return { status: r.status, body: await r.json() };
  });
  check(made.status === 200 && !!made.body.id, `the page's account makes a table (${made.status})`);
  const { id, code } = made.body;
  const j = await fetch(`${BASE}/api/join/${code}`, { headers: { "X-Dev-Email": "guest@qa1b.test" } });
  check(j.ok, `a second account joins from the link (${j.status})`);
  const guest = seat(id, code);
  await guest.ask({ type: "hello" });
  const sat = await guest.ask({ type: "table", act: { do: "sit", house: 3, leadersRun: true, name: "Kit" } });
  check(sat.ok, "and sits");
  // The page opens the table (its WebSocket, under connect-src), and starts it.
  await page.goto(`${BASE}/?debug&game=${id}`, { waitUntil: "networkidle0", timeout: 120_000 });
  await page.waitForFunction(() => window.__conquerraStore?.getState().screen === "table", { timeout: 60_000 }).catch(() => {});
  await sleep(1500);
  const started = await click(page, /^\s*Start/);
  check(started, "the page's Start button");
  await page.waitForFunction(() => window.__conquerraStore.getState().screen === "game", { timeout: 90_000 });
  await mapReady(page);
  await click(page, /Skip the guide/);
  let start = guest.pushes.find((m) => m.start)?.start;
  for (let i = 0; i < 50 && !start; i++) (await sleep(200), (start = guest.pushes.find((m) => m.start)?.start));
  check(!!start, "the guest's page hears the start");
  let gv = start;
  for (let t = 0; t < 2; t++) {
    const s = await st(page);
    // The planning window opens after the replay plus 10 s online.
    await page.waitForFunction(() => { const c = window.__conquerraStore.getState().clock; return !c || !c.opensAt || Date.now() >= c.opensAt; }, { timeout: 60_000 }).catch(() => {});
    await plan(page);
    await click(page, /^Lock in/);
    const u = await guest.ask({ type: "lockIn", orders: gv.generalOrders ?? [], turn: gv.view.turn });
    check(u.ok, `turn ${s.turn}: the guest locks in (${u.ok ? "ok" : u.error})`);
    if (u.ok) gv = u.update;
    const moved = await page.waitForFunction((n) => { const g = window.__conquerraStore.getState(); return !!g.replay || g.view.turn !== n; }, { timeout: 90_000, polling: 200 }, s.turn).then(() => true).catch(() => false);
    check(moved, `turn ${s.turn}: the table plays it and the page's replay starts`);
    await sleep(1500);
    await skip(page);
  }
  guest.close();
  await sleep(1000);
  const v = await done();
  check(v.length === 0, `online: ${v.length} CSP violations or page errors${v.length ? `\n    ${v.slice(0, 12).join("\n    ")}` : ""}`);
  await browser.close();
}

const tracks = { single, online };
for (const k of only) {
  try {
    await tracks[k]();
  } catch (e) {
    check(false, `${k} crashed: ${e.message?.slice(0, 300)}`);
  }
}
console.log(failed ? `${failed} check(s) failed` : "all checks passed");
process.exit(failed ? 1 : 0);
