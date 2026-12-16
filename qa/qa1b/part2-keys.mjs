/**
 * QA session 1b, Part 2 in headless Chrome: a turn played with the keyboard alone (QA1-20). From the lobby: Tab to
 * Start and Enter; Tab to the map; arrow keys to a rival's or neutral neighbour of your capital, Enter (the attack box
 * opens), Enter again (it's queued as shown); Tab to Recruit and Enter, Esc closes its panel; Tab to Lock in and
 * Enter; the replay plays. No mouse, no touch, no store calls (the store is only read, to check).
 *
 *   node qa/qa1b/part2-keys.mjs   (the built game served on 8787)
 * Exits 1 if any check fails. Screenshots: docs/art/screens/qa1b-keys-*.png.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const here = dirname(fileURLToPath(import.meta.url));
const SHOTS = join(here, "../../docs/art/screens");
const URL = (process.env.QA_URL ?? "http://127.0.0.1:8787/") + "?debug";
const CHROME = process.env.CHROME ?? "/usr/bin/google-chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (ok, line) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${line}`);
};

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 600_000, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e.message ?? e).slice(0, 200)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 200)));
const g = (f) => page.evaluate(f);
const focused = () => g(() => ({ label: (document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent || document.activeElement?.tagName || "").trim().slice(0, 40), cls: document.activeElement?.className ?? "" }));
/** Tab (forward) until `test` passes on the focused element, at most `n` presses. */
async function tabTo(test, n = 80) {
  for (let i = 0; i < n; i++) {
    await page.keyboard.press("Tab");
    const f = await focused();
    if (test(f)) return f;
  }
  return null;
}
const live = () => g(() => document.querySelector(".map-host [aria-live]")?.textContent ?? "");

await page.goto(URL, { waitUntil: "networkidle0", timeout: 120_000 });
await sleep(800);
const start = await tabTo((f) => f.label === "Start");
check(!!start, "Tab reaches Start in the lobby");
await page.keyboard.press("Enter");
await page.waitForFunction(() => window.__conquerraMap?.stats && window.__conquerraMap.stats().tilesBaked === window.__conquerraMap.stats().tileCount, { timeout: 180_000, polling: 250 });
await sleep(1000);
// The guided first game: its Skip is a button like any other.
const skip = await tabTo((f) => /Skip the guide/.test(f.label), 40);
if (skip) await page.keyboard.press("Enter");
await sleep(400);

// The map.
const map = await tabTo((f) => /map-host/.test(f.cls), 80);
check(!!map, `Tab reaches the map (${map?.label ?? "never"})`);
await sleep(300);
const first = await live();
const capital = await g(() => window.__conquerraStore.getState().view.me.capital);
check(/Yours\./.test(first), `the ring starts on your capital, and a screen reader hears: "${first}"`);
await page.screenshot({ path: join(SHOTS, "qa1b-keys-ring-desktop.png") });

// Enter on your capital selects it (the guided game starts with nothing selected). Then arrow to a neighbour that
// isn't yours and Enter: the attack box.
const capName = first.split(".")[0];
await page.keyboard.press("Enter");
await sleep(300);
check((await g(() => window.__conquerraStore.getState().selected)) === capital, "Enter on the ring selects your capital");
const back = { ArrowRight: "ArrowLeft", ArrowDown: "ArrowUp", ArrowLeft: "ArrowRight", ArrowUp: "ArrowDown" };
let drafted = null;
for (const k of ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"]) {
  await page.keyboard.press(k);
  await sleep(250);
  const heard = await live();
  if (!/Yours\./.test(heard) && !/Unexplored/.test(heard)) {
    await page.keyboard.press("Enter");
    await sleep(400);
    drafted = await g(() => window.__conquerraStore.getState().draft);
    console.log(`     ${k}: "${heard}" then Enter: ${drafted ? `attack box from ${drafted.from} to ${drafted.to}` : "no attack box"}`);
    if (drafted) break;
  }
  // Back to the capital and select it again.
  await page.keyboard.press(back[k]);
  await sleep(250);
  if ((await live()).startsWith(capName) && (await g(() => window.__conquerraStore.getState().selected)) !== capital) await page.keyboard.press("Enter");
  await sleep(200);
}
check(!!drafted, "Enter on a rival's or neutral neighbour opens the attack box");
await page.screenshot({ path: join(SHOTS, "qa1b-keys-attack-desktop.png") });
// Enter again (the ring is on the target, or focus went to the box): the attack is queued as shown.
await page.keyboard.press("Enter");
await sleep(500);
const q1 = await g(() => window.__conquerraStore.getState().queue.map((o) => o.kind));
check(q1.includes("move") && !(await g(() => window.__conquerraStore.getState().draft)), `Enter again queues it (orders: ${q1.join(", ")})`);

// Recruit: Tab to the round Recruit button, Enter; Esc closes its panel.
const rec = await tabTo((f) => /^Recruit/.test(f.label), 60);
check(!!rec, `Tab reaches Recruit (${rec?.label ?? "never"})`);
if (rec) await page.keyboard.press("Enter");
await sleep(500);
const q2 = await g(() => window.__conquerraStore.getState().queue.map((o) => o.kind));
check(q2.includes("recruit"), `Enter on Recruit queues a recruit (orders: ${q2.join(", ")})`);
await page.keyboard.press("Escape");
await sleep(300);
check(!(await g(() => window.__conquerraStore.getState().recruit)), "Esc closes the Recruit panel");

// Lock in.
const seal = await tabTo((f) => /^Lock in/.test(f.label), 80);
check(!!seal, `Tab reaches the seal (${seal?.label ?? "never"})`);
const turn = await g(() => window.__conquerraStore.getState().view.turn);
if (seal) await page.keyboard.press("Enter");
const replay = await page
  .waitForFunction(() => !!window.__conquerraStore.getState().replay, { timeout: 60_000, polling: 100 })
  .then(() => true)
  .catch(() => false);
check(replay, `Enter on the seal locks in and the replay plays (turn ${turn})`);
await sleep(2500);
await page.screenshot({ path: join(SHOTS, "qa1b-keys-replay-desktop.png") });
check(errors.length === 0, `no page errors (${errors.length}${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""})`);
await browser.close();
console.log(failed ? `${failed} check(s) failed` : "all checks passed");
process.exit(failed ? 1 : 0);
