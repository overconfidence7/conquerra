/**
 * QA round 3, Part 1 (on workerd): P2, the vote to end a game on points on 8-hour turns, with real accounts.
 *   V1  turn 1: too soon; turn 2: Nate asks with Kit's page closed: the vote is open until the clock runs out, and the
 *       server sends Kit the "vote waiting" notice (the server's log, WLOG=)
 *   V2  junk acts on the vote change nothing
 *   V3  (RESTART=1) the server restarts with the vote open: it's still open, the same clock, and Kit's yes ends the game
 *   V4  a second table: Kit has locked in, Nate asks and locks in: the turn is held; Kit's "Play on" lets it go at once
 *   V5  Nate takes his own vote back once both have locked in: the turn goes at once; he can't ask twice a turn
 *   V6  a pause vote during it is refused; Kit resigning with the vote open settles it
 *   V7  a 3-minute table keeps its one minute
 *   node qa/round-3/long-vote.mjs            (wrangler dev on 8787)
 */
import { execSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
const BASE = process.env.QA_URL ?? "http://127.0.0.1:8787";
const WLOG = process.env.WLOG ?? "qa/round-3/out/wrangler.log";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = Date.now();
let fails = 0;
const out = (ok, what, detail = "") => {
  if (ok === false) fails++;
  console.log(`${ok === null ? "NOTE" : ok ? "PASS" : "FAIL"} ${what}${detail === "" ? "" : `  [${(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 400)}]`}`);
};
function page(email, id, code) {
  const ws = new WebSocket(`${BASE.replace(/^http/, "ws")}/api/games/${id}/ws${code ? `?code=${code}` : ""}`, { headers: { "X-Dev-Email": email } });
  let next = 1;
  const waiting = new Map(), pushes = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id && waiting.has(m.id)) (waiting.get(m.id)(m), waiting.delete(m.id));
    else pushes.push(m);
  };
  const open = new Promise((ok, bad) => ((ws.onopen = ok), (ws.onerror = bad)));
  const ask = (b, ms = 15000) => Promise.race([new Promise((ok) => { const i = next++; waiting.set(i, ok); ws.send(JSON.stringify({ ...b, id: i })); }), sleep(ms).then(() => ({ timeout: true }))]);
  return { ws, open, pushes, ask, hello: async () => (await ask({ type: "hello" })).start, close: () => ws.close() };
}
const api = async (email, path, init = {}) => {
  const r = await fetch(`${BASE}${path}`, { ...init, headers: { "content-type": "application/json", "X-Dev-Email": email } });
  return { status: r.status, body: await r.json().catch(() => null) };
};
async function table(tag, turnSeconds) {
  const NATE = `nate+${tag}${stamp}@qa.test`, KIT = `kit+${tag}${stamp}@qa.test`;
  const made = await api(NATE, "/api/games", { method: "POST", body: JSON.stringify({ settings: { mapId: "embervale", bots: 2, botLevel: "recruit", luck: 0.3, fog: true, mode: "classic", turnSeconds }, leadersRun: true }) });
  if (made.status !== 200) throw new Error(`no table: ${JSON.stringify(made)}`);
  const { id, code } = made.body;
  const n = page(NATE, id), k = page(KIT, id, code);
  await Promise.all([n.open, k.open]);
  await n.ask({ type: "hello" });
  await k.ask({ type: "hello" });
  const sat = await k.ask({ type: "table", act: { do: "sit", house: 3, leadersRun: true } });
  const go = await n.ask({ type: "table", act: { do: "start", withBots: true } });
  if (!sat.ok || go.ok === false) throw new Error(JSON.stringify([sat, go]).slice(0, 300));
  await sleep(1000);
  return { id, n, k, NATE, KIT, me: (await n.hello()).view.me.id, kit: (await k.hello()).view.me.id };
}
/** Both lock in, then wait for the next turn's window (the replay's time first). */
async function nextTurn(t) {
  const turn = (await t.n.hello()).view.turn;
  await t.n.ask({ type: "lockIn", orders: [], turn });
  await t.k.ask({ type: "lockIn", orders: [], turn });
  for (let i = 0; i < 90; i++) {
    const h = await t.n.hello();
    if (h.view.turn > turn && h.clock.endsAt - h.clock.turnMs <= Date.now()) return h;
    await sleep(1000);
  }
  throw new Error("the turn never came");
}
const endAsk = (p, turn) => p.ask({ type: "end", act: { do: "ask", turn } });
const answer = (p, yes, turn, by) => p.ask({ type: "end", act: { do: yes ? "yes" : "no", turn, by } });

const H8 = 28800;
{
  const t = await table("a", H8);
  const early = await endAsk(t.n, 1);
  out(early.ok === false, "V1 on turn 1 it's too soon to ask", early.error ?? early);
  const h = await nextTurn(t);
  t.k.close();
  await sleep(800);
  const r = await endAsk(t.n, h.view.turn);
  const endsAt = r.end?.vote?.endsAt, clock = h.clock;
  out(!!endsAt && endsAt - Date.now() > 7.5 * 3600e3, "V1 the vote is open for the rest of the 8-hour turn", { endsInHours: ((endsAt - Date.now()) / 3600e3).toFixed(2), clock, end: r.end, err: r.error });
  await sleep(1500);
  const log = readFileSync(WLOG, "utf8").split("\n").filter((l) => l.includes(t.id) && l.includes("vote waiting"));
  out(log.length === 1, "V1 the server sends one 'vote waiting' notice, to the one person away", log.join(" | "));
  // V2: junk.
  const junk = [{ do: "yes" }, { do: "yes", turn: "2", by: t.me }, { do: "yes", turn: 2, by: "p9" }, { do: "yes", turn: 1, by: t.me }, { do: "constructor", turn: 2 }, null, 7, "yes", [], { do: ["yes"], turn: 2, by: t.me }, { do: "ask", turn: 2, alone: true }];
  const bad = [];
  for (const act of junk) bad.push((await t.n.ask({ type: "end", act }, 5000)).ok);
  const still = (await t.n.hello()).end;
  out(bad.every((x) => x === false) && still?.vote?.endsAt === endsAt && still.vote.yes.length === 1, "V2 eleven junk answers are all refused and the vote is as it was", { bad, still });
  const pz = await t.n.ask({ type: "pause", act: "ask" });
  out(pz.ok === false, "V6 no pause vote while this one is open", pz.error ?? pz);
  await t.n.ask({ type: "lockIn", orders: [], turn: h.view.turn });
  if (process.env.RESTART === "1") {
    try { execSync(`pkill -f "[w]rangler.js dev"; pkill -f "[w]rangler-dist/cli.js dev"; sleep 3; pkill -9 -f "[w]orkerd serve"; sleep 1`, { shell: "/bin/bash" }); } catch {}
    const env = { ...process.env, WRANGLER_SEND_METRICS: "false" };
    for (const k of ["HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy"]) delete env[k];
    spawn("bash", ["-c", `setsid nohup npx wrangler dev --config apps/web/wrangler.jsonc --local --port 8787 >> ${WLOG} 2>&1 < /dev/null &`], { env, stdio: "ignore", detached: true });
    for (let i = 0; i < 60; i++) { if (await fetch(BASE).then((x) => x.ok, () => false)) break; await sleep(1500); }
    t.n = page(t.NATE, t.id);
    await t.n.open;
    const back = await t.n.hello();
    out(back.end?.vote?.endsAt === endsAt && back.end.vote.yes[0] === t.me, "V3 after a restart the vote is still open, with the same clock", back.end);
  }
  const k = page(t.KIT, t.id);
  await k.open;
  const kh = await k.hello();
  out(kh.end?.vote?.waiting?.includes(t.kit) && !kh.end.asked, "V3 Kit opens the game hours later: the vote is waiting for him", kh.end);
  const done = await answer(k, true, kh.view.turn, t.me);
  await sleep(1000);
  const over = (await k.hello()).view;
  const nh = (await t.n.hello()).view;
  out(over.endReason === "agreed" && nh.winner === over.winner, "V3 Kit's yes ends it on points for both", { winner: over.winner, reason: over.endReason, done: done.end ?? done.error });
  const late = await answer(k, false, kh.view.turn, t.me);
  out(late.ok === false, "V3 a No after it's over is refused", late.error ?? late);
  k.close(), t.n.close();
}
{
  const t = await table("b", H8);
  const h = await nextTurn(t), turn = h.view.turn;
  await t.k.ask({ type: "lockIn", orders: [], turn });
  await endAsk(t.n, turn);
  await t.n.ask({ type: "lockIn", orders: [], turn });
  await sleep(2500);
  out((await t.n.hello()).view.turn === turn, "V4 both locked in with the vote open: the turn waits");
  const t0 = Date.now();
  await answer(t.k, false, turn, t.me);
  await sleep(1200);
  const v = (await t.n.hello()).view.turn;
  out(v === turn + 1, "V4 Kit's Play on lets the turn go at once", `turn ${turn} to ${v}, ${Date.now() - t0} ms`);
  // V5
  for (let i = 0; i < 90; i++) { const x = await t.n.hello(); if (x.clock.endsAt - x.clock.turnMs <= Date.now()) break; await sleep(1000); }
  const turn2 = (await t.n.hello()).view.turn;
  await t.k.ask({ type: "lockIn", orders: [], turn: turn2 });
  const a = await endAsk(t.n, turn2);
  out(!!a.end?.vote, "V5 a new turn: Nate can ask again", a.error ?? "");
  const back = await answer(t.n, false, turn2, t.me);
  out(back.end && !back.end.vote && back.end.asked === true, "V5 he takes it back", back.end ?? back);
  const again = await endAsk(t.n, turn2);
  out(again.ok === false, "V5 and can't ask twice in one turn", again.error ?? again);
  const kv = await endAsk(t.k, turn2);
  out(!!kv.end?.vote, "V6 Kit (locked in) asks after Nate took his back", kv.error ?? "");
  const yesless = await t.n.ask({ type: "resign" });
  await sleep(1000);
  const e = (await t.k.hello()).view;
  out(e.endReason === "agreed", "V6 Nate resigns with Kit's vote open: only Kit is left and he had asked, so it ends", { reason: e.endReason, winner: e.winner, resign: yesless.ok });
  t.n.close(), t.k.close();
}
{
  const t = await table("c", 180);
  const h = await nextTurn(t);
  const r = await endAsk(t.n, h.view.turn);
  const s = (r.end?.vote?.endsAt - Date.now()) / 1000;
  out(s > 50 && s <= 60.5, "V7 on 3-minute turns the vote still has one minute", `${s.toFixed(1)} s`);
  await sleep(62000);
  const e = (await t.k.hello());
  out(!e.end?.vote && !e.view.winner && t.k.pushes.some((m) => m.end?.news?.why === "time"), "V7 silence for a minute: the game goes on and Kit hears why", e.end ?? "none");
  t.n.close(), t.k.close();
}
console.log(fails ? `${fails} FAILED` : "all passed");
process.exit(fails ? 1 : 0);
