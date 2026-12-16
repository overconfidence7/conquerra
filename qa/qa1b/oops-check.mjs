/**
 * QA session 1b, Part 4: a real crash in the page's own code, twice (the game screen handed a view with nothing in
 * it, through the ?debug hook), under `wrangler dev`; the Worker's log (the file wrangler dev's output goes to) should
 * gain exactly one `oops` line, with the message, the stack's first lines, the build and the screen. (An error thrown
 * by a script the test injects arrives only as the browser's muted "Script error.", which the page doesn't send.)
 *
 *   node qa/qa1b/oops-check.mjs <wrangler-dev-log-file>
 */
import { readFileSync } from "node:fs";
import puppeteer from "puppeteer-core";

const LOG = process.argv[2];
const BASE = process.env.QA_BASE ?? "http://127.0.0.1:8787";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const count = () => readFileSync(LOG, "utf8").match(/oops \{[^\n]*reading 'id'[^\n]*/g) ?? [];
const before = count().length;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage();
await page.goto(`${BASE}/?debug`, { waitUntil: "networkidle0" });
const crash = () => page.evaluate(() => window.__conquerraStore.setState({ screen: "game", view: { turn: 1 }, ctx: { map: {}, rules: {} } }));
await crash();
await sleep(800);
await page.evaluate(() => window.__conquerraStore.setState({ screen: "lobby", view: null, ctx: null }));
await sleep(300);
await crash();
await sleep(2500);
await browser.close();
const lines = count().slice(before);
console.log(lines.map((l) => l.slice(0, 260)).join("\n"));
const ok = lines.length === 1 && /"stack":\["TypeError/.test(lines[0]) && /"screen":"game"/.test(lines[0]) && /"build":"0\.1\.0/.test(lines[0]);
console.log(ok ? "ok   one line in the Worker's log, with its stack, build and screen (the repeat wasn't sent)" : `FAIL ${lines.length} lines`);
process.exit(ok ? 0 : 1);
