/**
 * QA round 3, Part 2: games under way when a new build goes out. Run in a worktree of the build that's live, then again
 * at the tip: the tip must carry every game on exactly as the live build would have.
 *   git worktree add /tmp/live live && (cd /tmp/live && pnpm install --frozen-lockfile --offline)
 *   cp qa/round-3/old-games.ts /tmp/live/apps/web/test/ && (cd /tmp/live && npx tsx apps/web/test/old-games.ts make /tmp/old)
 *   cp qa/round-3/old-games.ts apps/web/test/ && npx tsx apps/web/test/old-games.ts carry /tmp/old; rm apps/web/test/old-games.ts
 * `make` plays 5 turns, stores the game as the page or the room stores it, and plays 5 more, noting each turn's state.
 * `carry` loads what was stored and plays the same 5, comparing.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { maps } from "@conquerra/content/maps";
import { captainBot } from "@conquerra/bots";
import { stateFingerprint } from "@conquerra/engine";
import { HostCore } from "../src/host/hostCore";
import { memorySaveStore } from "../src/host/saves";
import { hostSeat, KIT, memoryRoomStore, NATE, testRoom } from "./roomHelpers";

const [mode, dir] = process.argv.slice(2) as ["make" | "carry", string];
const base = { luck: 0.3, mode: "classic" as const, fog: true as true | "blackout", botLevel: "marshal" as const };
const SOLO = [
  { name: "solo-embervale-4", s: { ...base, mapId: "embervale", bots: 3, turnSeconds: null } },
  { name: "solo-rootholm-10-blackout", s: { ...base, fog: "blackout" as const, mapId: "rootholm", bots: 9, turnSeconds: 300 } },
  { name: "solo-moon-coast-4-conquest", s: { ...base, mode: "conquest" as const, mapId: "moon-coast", bots: 3, turnSeconds: null } },
];
const TABLES = [
  { name: "table-embervale", s: { ...base, mapId: "embervale", bots: 2, turnSeconds: 300 } },
  { name: "table-rootholm-12-8h", s: { ...base, mapId: "rootholm", bots: 11, turnSeconds: 28800 }, vote: true },
  { name: "table-krakenmere-13", s: { ...base, mapId: "krakenmere", bots: 12, turnSeconds: 180 } },
];
let bad = 0;
const check = (name: string, was: string[], now: string[], more = "") => {
  const ok = JSON.stringify(was) === JSON.stringify(now);
  if (!ok) bad++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}: ${now.length} turns carried on ${ok ? "exactly as the live build plays them" : `differ from turn ${was.findIndex((x, i) => x !== now[i]) + 1} on`}${more}`);
};
const file = (n: string) => `${dir}/${n}.json`;

for (const { name, s } of SOLO) {
  const store = memorySaveStore();
  const core = new HostCore(store, async (id) => maps[id]!, (m) => console.log("notice", m), () => 1_000_000);
  const play = async (n: number) => {
    const prints: string[] = [];
    for (let i = 0; i < n; i++) {
      const g = core.game!;
      const v = g.viewOf(g.peopleIds[0]!);
      core.lockIn(captainBot.plan(g.ctx, v), v.turn);
      prints.push(stateFingerprint(g.fullState));
      if (g.over) break;
    }
    await core.flush();
    return prints;
  };
  if (mode === "make") {
    await core.start(s as never, name);
    await play(5);
    const save = await store.get("auto");
    const prints = await play(5);
    writeFileSync(file(name), JSON.stringify({ save, prints }));
    console.log("made", name, prints.length);
  } else {
    const o = JSON.parse(readFileSync(file(name), "utf8")) as { save: never; prints: string[] };
    await store.put("auto", o.save);
    const start = await core.load({ slot: "auto" });
    check(name, o.prints, await play(5), `; loaded on turn ${start.view.turn}`);
  }
}
for (const { name, s, vote } of TABLES as { name: string; s: object; vote?: boolean }[]) {
  const store = memoryRoomStore();
  const o = mode === "carry" ? (JSON.parse(readFileSync(file(name), "utf8")) as { data: [string, string][]; now: number; prints: string[]; end: unknown }) : null;
  if (o) for (const [k, v] of o.data) store.data.set(k, v);
  const t = testRoom(store, o?.now);
  const play = async (n: number) => {
    const prints: string[] = [];
    for (let i = 0; i < n; i++) {
      const g = t.room.table!;
      if (g.windowOpensAt !== null && g.windowOpensAt > t.now()) t.advance(g.windowOpensAt - t.now());
      if (g.over) break;
      const turn = g.turn;
      for (const p of g.peopleIds) if (!g.isOut(p)) await t.ask(p, { type: "lockIn", orders: captainBot.plan(g.ctx, g.viewOf(p)), turn });
      prints.push(`${g.turn} ${stateFingerprint(g.fullState)}`);
    }
    return prints;
  };
  if (mode === "make") {
    await t.room.createTable({ gameId: name, code: "0ldgames4b", settings: s as never, seed: name, host: hostSeat(NATE, 0) });
    await t.act(KIT, { do: "sit", house: 3, leadersRun: true });
    await t.act(NATE, { do: "start", withBots: true });
    await play(5);
    const g = t.room.table!;
    if (g.windowOpensAt !== null && g.windowOpensAt > t.now()) t.advance(g.windowOpensAt - t.now());
    if (vote) await t.ask("p1", { type: "end", act: { do: "ask", turn: g.turn } });
    await t.room.flush();
    const data = [...store.data], now = t.now(), end = g.endInfo;
    if (vote) await t.ask("p2", { type: "end", act: { do: "no", turn: g.turn, by: "p1" } });
    const prints = await play(5);
    writeFileSync(file(name), JSON.stringify({ data, now, prints, end }));
    console.log("made", name, prints.length);
  } else {
    await t.hello("p1");
    await t.hello("p2");
    const g = t.room.table!;
    let more = `; woke on turn ${g.turn}`;
    if (vote) {
      const same = JSON.stringify(g.endInfo) === JSON.stringify(o!.end);
      if (!same) bad++;
      more += `; the vote asked before the deploy is ${same ? "still open, as it was" : `changed: ${JSON.stringify([o!.end, g.endInfo])}`}`;
      await t.ask("p2", { type: "end", act: { do: "no", turn: g.turn, by: "p1" } });
    }
    check(name, o!.prints, await play(5), more);
  }
}
process.exit(bad ? 1 : 0);
