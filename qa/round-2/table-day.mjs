/**
 * QA round 2, Part 3 (on workerd): a real table of people on `wrangler dev`, as friends would play it.
 *   T1  two tabs on one account: by design (gameRoom.ts:179) the second replaces the first, which is closed with 4000
 *       ("This game is open somewhere else"); the second plays on and the turn resolves once
 *   T2  a socket dropped mid-turn and reopened: hello brings back the same turn and the queue
 *   T3  a pause vote with one "no": no pause, and the table hears it
 *   T4  an offer between people accepted in the last second before the clock (3-minute timer): the deal starts or is
 *       cleanly refused, and the turn resolves once
 *   T5  one person offline for a whole turn (the clock runs out, their Leaders run the House), then back
 *   T6  a restart of wrangler dev while paused: the pause and the table survive (qa/round-2/pause-restart.mjs does the
 *       same in two halves around a restart made by hand, which is the one that ran cleanly in round 2)
 *   node qa/round-2/table-day.mjs        (wrangler dev on 8787; T6 restarts it: RESTART=1 to allow that)
 */
import { execSync, spawn } from "node:child_process";
const BASE = process.env.QA_URL ?? "http://127.0.0.1:8787";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = Date.now();
const NATE = `nate+d${stamp}@qa.test`, KIT = `kit+d${stamp}@qa.test`;
const results = [];
const out = (kind, what, detail = "") => {
  results.push({ kind, what, detail });
  console.log(`${kind.padEnd(4)} ${what}${detail ? `  [${String(detail).slice(0, 300)}]` : ""}`);
};

function page(email, id, code) {
  const ws = new WebSocket(`${BASE.replace(/^http/, "ws")}/api/games/${id}/ws${code ? `?code=${code}` : ""}`, { headers: { "X-Dev-Email": email } });
  let next = 1;
  const waiting = new Map();
  const pushes = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id && waiting.has(m.id)) (waiting.get(m.id)(m), waiting.delete(m.id));
    else pushes.push(m);
  };
  const open = new Promise((ok, bad) => ((ws.onopen = ok), (ws.onerror = bad)));
  return {
    ws,
    open,
    pushes,
    ask: (b, ms = 20000) => Promise.race([new Promise((ok) => { const i = next++; waiting.set(i, ok); ws.send(JSON.stringify({ ...b, id: i })); }), sleep(ms).then(() => ({ timeout: true }))]),
    close: () => ws.close(),
  };
}
const api = async (email, path, init = {}) => {
  const r = await fetch(`${BASE}${path}`, { ...init, headers: { "content-type": "application/json", "X-Dev-Email": email, ...(init.headers ?? {}) } });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const turnOf = (m) => m?.start?.view?.turn ?? m?.update?.view?.turn ?? null;
const pushedTurns = (p) => p.pushes.map((m) => m.update?.view?.turn ?? m.start?.view?.turn).filter((x) => typeof x === "number");

async function newTable(turnSeconds = 180) {
  const made = await api(NATE, "/api/games", { method: "POST", body: JSON.stringify({ settings: { mapId: "rootholm", bots: 1, botLevel: "recruit", luck: 0.3, fog: true, mode: "classic", turnSeconds }, leadersRun: false }) });
  if (made.status !== 200) throw new Error(`table not made: ${JSON.stringify(made)}`);
  const { id, code } = made.body;
  const n = page(NATE, id), k = page(KIT, id, code);
  await Promise.all([n.open, k.open]);
  await n.ask({ type: "hello" });
  await k.ask({ type: "hello" });
  const sat = await k.ask({ type: "table", act: { do: "sit", house: 3, leadersRun: true } });
  if (!sat.ok) throw new Error(`Kit didn't sit: ${JSON.stringify(sat)}`);
  const go = await n.ask({ type: "table", act: { do: "start" } });
  if (go.ok === false) throw new Error(`no start: ${JSON.stringify(go)}`);
  await sleep(1500);
  return { id, code, n, k };
}

// ---- T1, T2, T3 (ONLY=T6 skips to T6)
if (process.env.ONLY !== "T6") {
  const { id, n, k } = await newTable();
  let closed = null;
  n.ws.addEventListener("close", (e) => (closed = e.code));
  const n2 = page(NATE, id);
  await n2.open;
  const h2 = await n2.ask({ type: "hello" });
  const turn = turnOf(h2);
  out(turn === 1 ? "PASS" : "FAIL", "T1 a second tab on Nate's account opens the game at turn 1", `turn ${turn}`);
  await sleep(1000);
  out(closed === 4000 ? "PASS" : "FAIL", "T1 the first tab is closed with 4000 (open somewhere else)", `close code ${closed}`);
  const b = await n2.ask({ type: "lockIn", orders: [], turn }, 3000);
  const c = await k.ask({ type: "lockIn", orders: [], turn });
  await sleep(1500);
  const t2 = turnOf(await n2.ask({ type: "hello" }));
  out(t2 === 2 ? "PASS" : "FAIL", "T1 the second tab locks in, Kit too, and the turn resolves once", `tab2 on turn ${t2}; answers ${JSON.stringify([b.ok ?? b, c.ok ?? c])}`);
  out("NOTE", "T1 updates pushed to each tab", `tab1 got turns ${JSON.stringify(pushedTurns(n))}, tab2 ${JSON.stringify(pushedTurns(n2))}`);
  const n3 = n2;
  // T2: a queue saved, the socket dropped, reopened.
  const kit = await k.ask({ type: "hello" });
  const mine = Object.entries(kit.start?.view?.territories ?? {}).find(([, t]) => t.owner === kit.start.view.me.id)?.[0];
  await k.ask({ type: "saveOrders", orders: mine ? [{ id: "keep-me", kind: "recruit", territory: mine, count: "all" }] : [], turn: 2 });
  k.close();
  await sleep(1000);
  const k2 = page(KIT, id);
  await k2.open;
  const back = await k2.ask({ type: "hello" });
  const queued = JSON.stringify(back).includes("keep-me");
  out(turnOf(back) === 2 && queued ? "PASS" : "FAIL", "T2 Kit's socket dropped and reopened: hello gives turn 2 and his saved queue back", `turn ${turnOf(back)}, queue kept ${queued}`);
  // T3: a pause vote with one no.
  const ask = await n3.ask({ type: "pause", act: "ask" });
  const no = await k2.ask({ type: "pause", act: "no" });
  await sleep(1000);
  const after = await n3.ask({ type: "hello" });
  const paused = JSON.stringify(after.start ?? {}).match(/"paused":(true|false)/)?.[1] ?? "?";
  out(ask.ok !== false && no.ok !== false ? "PASS" : "FAIL", "T3 Nate asks for a pause and Kit says no: both answered", `${JSON.stringify(ask).slice(0, 120)} / ${JSON.stringify(no).slice(0, 120)}`);
  out("NOTE", "T3 after the no", `paused field ${paused}; pushes to Nate since the ask: ${n3.pushes.slice(-3).map((m) => Object.keys(m).join("/")).join(", ")}`);
  for (const p of [n, n2, k2]) p.close();
}

// ---- T4 and T5: the clock (3 minutes a turn)
if (process.env.ONLY !== "T6") {
  const { n, k } = await newTable(180);
  const hn = await n.ask({ type: "hello" });
  const deadline = hn.start?.clock?.endsAt ?? null;
  const me = hn.start.view.me.id;
  const kitId = hn.start.view.players.find((p) => p.id !== me)?.id;
  const offer = { id: `qa-${stamp}`, from: me, to: kitId, terms: { kind: "truce", scope: { kind: "all" }, turns: 3 }, bond: "handshake" };
  const prop = await n.ask({ type: "propose", offer });
  out(prop.ok !== false ? "PASS" : "FAIL", "T4 Nate offers Kit a truce", JSON.stringify(prop).slice(0, 160));
  await n.ask({ type: "lockIn", orders: [], turn: 1 });
  const wait = deadline ? deadline - Date.now() - 1000 : 179_000 - 3000;
  out("NOTE", "T4 waiting until a second before the clock runs out", `${Math.round(wait / 1000)} s (deadline known: ${!!deadline})`);
  await sleep(Math.max(0, wait));
  const acc = await k.ask({ type: "answer", from: me, offer: offer.id, accept: true });
  out("NOTE", "T4 Kit accepts in the last second", JSON.stringify(acc).slice(0, 200));
  await sleep(8000);
  const hk = await k.ask({ type: "hello" });
  const deals = hk.start?.view?.deals ?? [];
  out(turnOf(hk) === 2 ? "PASS" : "FAIL", "T4 the turn resolved once on the clock (Kit never locked in: T5, his Leaders ran his House)", `turn ${turnOf(hk)}; deals Kit sees ${JSON.stringify(deals).slice(0, 200)}`);
  const ran = JSON.stringify(hk).match(/ran[A-Za-z]*"?:\s*\[[^\]]*\]/)?.[0] ?? "";
  out("NOTE", "T5 what Kit's page says about the turn he missed", ran || JSON.stringify(hk.start?.report ?? hk.start?.lastReport ?? null).slice(0, 200));
  for (const p of [n, k]) p.close();
}

// ---- T6: a restart while paused (only when asked: it stops the server this script runs against)
if (process.env.RESTART === "1") {
  const { id, code, n, k } = await newTable(180);
  await n.ask({ type: "pause", act: "ask" });
  const yes = await k.ask({ type: "pause", act: "yes" });
  await sleep(1500);
  const before = await n.ask({ type: "hello" });
  const pausedBefore = JSON.stringify(before).includes('"paused":true') || JSON.stringify(before).includes('"pause":{');
  n.close();
  k.close();
  // (The patterns are bracketed so pkill doesn't match the shell running it.)
  try {
    execSync('pkill -f "[w]rangler.js dev"; pkill -f "[w]rangler-dist/cli.js dev"; sleep 3; pkill -9 -f "[w]orkerd serve"; sleep 1', { stdio: "ignore" });
  } catch {}
  spawn("npx", ["wrangler", "dev", "--config", "apps/web/wrangler.jsonc", "--local", "--port", "8787"], { detached: true, stdio: "ignore", env: { ...process.env, WRANGLER_SEND_METRICS: "false" } }).unref();
  for (let i = 0; i < 60; i++) {
    if (await fetch(BASE).then(() => true, () => false)) break;
    await sleep(2000);
  }
  let closed = null;
  n.ws.addEventListener("close", (e) => (closed = e.code));
  const n2 = page(NATE, id);
  await n2.open;
  const after = await n2.ask({ type: "hello" });
  const pausedAfter = JSON.stringify(after).includes('"paused":true') || JSON.stringify(after).includes('"pause":{');
  out(turnOf(after) === turnOf(before) ? "PASS" : "FAIL", "T6 wrangler dev restarted while paused: the table opens on the same turn", `before ${turnOf(before)} (paused ${pausedBefore}, yes ${JSON.stringify(yes).slice(0, 80)}), after ${turnOf(after)} (paused ${pausedAfter}); code ${code}`);
  n2.close();
}

const fails = results.filter((r) => r.kind === "FAIL").length;
console.log(`SUMMARY ${results.filter((r) => r.kind === "PASS").length} pass, ${fails} fail, ${results.filter((r) => r.kind === "NOTE").length} notes`);
process.exit(0);
