/**
 * QA round 1, track C: the game room against a seated player who sends whatever they like.
 * Earlier reviews planted leaks to prove the room never shows too much. This turns it round: can one person at the
 * table stall the game, corrupt it, act for someone else, or cost the room more than it has?
 */
import { describe, expect, it } from "vitest";
import type { Order } from "@conquerra/engine";
import type { RoomBody } from "../../src/host/protocol";
import { hostSeat, KIT, NATE, settings, testRoom } from "../roomHelpers";

async function startedTable(over: Partial<typeof settings> = {}) {
  const t = testRoom();
  await t.room.createTable({ gameId: "qa1", code: "qaqaqaqaqa", settings: { ...settings, bots: 3, ...over }, seed: "qa-seed", host: hostSeat(NATE, 0) });
  await t.act(KIT, { do: "sit", house: 3, leadersRun: false });
  await t.act(NATE, { do: "start", withBots: true });
  await t.askAs(NATE, { type: "hello" });
  await t.askAs(KIT, { type: "hello" });
  return t;
}

const turnOf = (t: Awaited<ReturnType<typeof startedTable>>) => t.room.table!.turn;
const mineOf = (t: Awaited<ReturnType<typeof startedTable>>, seat: string) => {
  const s = t.room.table!.fullState;
  return Object.keys(s.territories).filter((id) => s.territories[id]!.owner === seat);
};

function chain(depth: number, from: string): Order {
  // As small as an order can be, so the deepest chain fits the room's 256 KB message.
  let o: Record<string, unknown> = { id: "", kind: "x" };
  for (let i = 0; i < depth; i++) o = { id: "", kind: "retreat", from, fallback: o };
  return o as unknown as Order;
}

describe("C1. a queue the engine can't play", () => {
  it("a 4,000-deep fallback chain (204 KB, under the 256 KB cap) saved as Kit's queue: the turn still resolves and the room can still store the game", async () => {
    // Storage that copies values the way a Durable Object's does (V8's structured clone), not through JSON.
    const { memoryRoomStore } = await import("../roomHelpers");
    const base = memoryRoomStore();
    const failures: string[] = [];
    const store = { ...base, put: async (k: string, v: unknown) => { try { structuredClone(v); } catch (e) { failures.push(`${k}: ${(e as Error).message}`); throw e; } return base.put(k, v); } };
    const t = testRoom(store as typeof base);
    await t.room.createTable({ gameId: "qa1", code: "qaqaqaqaqa", settings: { ...settings, bots: 3 }, seed: "qa-seed", host: hostSeat(NATE, 0) });
    await t.act(KIT, { do: "sit", house: 3, leadersRun: false });
    await t.act(NATE, { do: "start", withBots: true });
    await t.askAs(NATE, { type: "hello" });
    await t.askAs(KIT, { type: "hello" });
    const from = mineOf(t, "p2")[0]!;
    const msg = JSON.stringify({ id: 1, type: "saveOrders", orders: [chain(4000, from)], turn: 1 });
    console.log(`[C1] message ${msg.length} bytes (cap 262144)`);
    await t.askAs(KIT, JSON.parse(msg) as RoomBody);
    const start = turnOf(t);
    await t.askAs(NATE, { type: "lockIn", orders: [], turn: start } as RoomBody);
    let err = "";
    for (let i = 0; i < 2; i++) {
      t.advance(6 * 60_000);
      try { await t.tick(); } catch (e) { err = `${(e as Error).name}: ${(e as Error).message}`.slice(0, 120); }
    }
    await new Promise((r) => setTimeout(r, 2000));
    console.log(`[C1] alarm error: ${err || "none"}; turn ${start} -> ${turnOf(t)}; storage writes refused: ${failures.length} (${[...new Set(failures.map((f) => f.split(":")[0]))].join(", ")})`);
    expect(turnOf(t)).toBeGreaterThan(start);
    expect(failures).toEqual([]);
  });

  it("the same chain sent as a lock-in is answered with an error, and the turn still resolves", async () => {
    const t = await startedTable();
    const from = mineOf(t, "p2")[0]!;
    const start = turnOf(t);
    const ans = await t.askAs(KIT, { type: "lockIn", orders: [chain(8000, from)], turn: start } as RoomBody).catch((e) => ({ thrown: String(e) }));
    console.log(`[C1b] answer: ${JSON.stringify(ans).slice(0, 200)}`);
    await t.askAs(NATE, { type: "lockIn", orders: [], turn: start } as RoomBody);
    t.advance(6 * 60_000);
    await t.tick().catch(() => undefined);
    expect(turnOf(t)).toBeGreaterThan(start);
  });
});

describe("C2. a gold value that isn't a number", () => {
  it("handBack.keep as text: the player's gold stays a number, and the room's memory matches its storage", async () => {
    const t = await startedTable();
    const start = turnOf(t);
    await t.askAs(KIT, { type: "lockIn", orders: [{ id: "b", kind: "budget", general: "p2", handBack: { keep: "lots" } }], turn: start } as unknown as RoomBody);
    await t.askAs(NATE, { type: "lockIn", orders: [], turn: start } as RoomBody);
    const kit = t.room.table!.fullState.players.find((p) => p.id === "p2")!;
    console.log(`[C2] Kit's gold after the turn: ${kit.gold}`);
    await new Promise((r) => setTimeout(r, 2000));
    const stored = [...t.store.data.values()].join("");
    const nulls = (stored.match(/"gold":null/g) ?? []).length;
    console.log(`[C2] "gold":null in storage: ${nulls} (memory says NaN, storage says null: a reload gives a different game)`);
    expect(Number.isFinite(kit.gold)).toBe(true);
    expect(nulls).toBe(0);
  });
});

describe("C3. junk of every shape from a seated player", () => {
  const junkBodies: unknown[] = [
    { type: "lockIn", orders: "all", turn: 1 },
    { type: "lockIn", orders: [null], turn: 1 },
    { type: "lockIn", orders: [], turn: "1" },
    { type: "lockIn", orders: [], turn: 1e15 },
    { type: "saveOrders", orders: [{ id: 1, kind: 2 }], turn: 1 },
    { type: "saveOrders", orders: [], turn: 1, paused: ["p1", "p3", "__proto__"] },
    { type: "planGenerals", instructions: { __proto__: { kind: "attack" }, p1: { kind: "attack", target: "x" } }, purses: { p1: 1e12, p2: -5 } },
    { type: "planGenerals", instructions: null, purses: "x" },
    { type: "propose", offer: null },
    { type: "propose", offer: { to: "p1", kind: "trade", gold: -1e9 } },
    { type: "propose", offer: { to: "p2", kind: "truce" } },
    { type: "propose", offer: { to: "__proto__", kind: "truce" } },
    { type: "answer", from: "p1", offer: "nope", accept: true },
    { type: "answer", from: "p3", offer: "1", accept: true },
    { type: "withdraw", offer: "anything" },
    { type: "pause", act: "yes" },
    { type: "pause", act: "ready" },
    { type: "pause", act: "explode" },
    { type: "turnReplay", turn: -1 },
    { type: "chat", act: null },
    { type: "chat", act: { do: "say", to: "table", text: "x".repeat(100_000) } },
    { type: "chat", act: { do: "report", line: "__proto__" } },
    { type: "chat", act: { do: "block", seat: "p1" } },
    { type: "table", act: { do: "start" } },
    { type: "table", act: { do: "remove", seat: 0 } },
    { type: "resign" },
    { type: "finish" },
    { type: "watchNext" },
    { type: "suggest" },
    { type: "load", source: { kind: "file", file: "{}" } },
    { type: "start", settings, seed: "mine" },
    { type: "exportSave" },
    { type: "randomMap", mapId: "random:400-pangaea-a-b" },
    { type: "nope" },
  ];
  it("the room never throws out of receive, answers every request with an id, and the game goes on for Nate", async () => {
    const t = await startedTable();
    const start = turnOf(t);
    const thrown: string[] = [];
    let n = 0;
    for (const b of junkBodies) {
      if ((b as { type: string }).type === "resign") continue; // (C5 covers it)
      try {
        await t.askAs(KIT, b as RoomBody);
      } catch (e) {
        thrown.push(`${(b as { type: string }).type}: ${(e as Error).message}`.slice(0, 120));
      }
      if (++n % 25 === 0) t.advance(11_000); // (stay under the 30-in-10-s cap)
    }
    const kitMsgs = t.inbox(KIT.user).filter((m) => "id" in m);
    console.log(`[C3] ${junkBodies.length} junk requests, ${kitMsgs.length} answers, thrown: ${thrown.length}`);
    await t.askAs(KIT, { type: "lockIn", orders: [], turn: start } as RoomBody);
    await t.askAs(NATE, { type: "lockIn", orders: [], turn: start } as RoomBody);
    expect(thrown).toEqual([]);
    expect(turnOf(t)).toBe(start + 1);
  });

  it("an offer to a bot or person with negative or huge gold is refused, not carried out", async () => {
    const t = await startedTable({ diplomacy: true });
    const before = t.room.table!.fullState.players.map((p) => [p.id, p.gold]);
    const r1 = await t.askAs(KIT, { type: "propose", offer: { to: "p1", kind: "trade", give: { gold: -500 }, get: { gold: 0 } } } as unknown as RoomBody);
    const r2 = await t.askAs(KIT, { type: "propose", offer: { to: "p3", kind: "trade", give: { gold: 1e9 }, get: {} } } as unknown as RoomBody);
    console.log(`[C3b] ${JSON.stringify(r1).slice(0, 160)} | ${JSON.stringify(r2).slice(0, 160)}`);
    const start = turnOf(t);
    await t.askAs(KIT, { type: "lockIn", orders: [], turn: start } as RoomBody);
    await t.askAs(NATE, { type: "lockIn", orders: [], turn: start } as RoomBody);
    const after = t.room.table!.fullState.players;
    for (const p of after) expect(Number.isFinite(p.gold) && p.gold >= 0, `${p.id} gold ${p.gold}`).toBe(true);
    void before;
  });
});

describe("C4. chat and names a person types", () => {
  it("text that could fool a reader is cleaned: bidi overrides, zero-width, control characters, a very long line", async () => {
    const t = await startedTable();
    const tricky = ["Nate‮etan", "N​ate", "Nate\u0000", "<img src=x onerror=alert(1)>", "  ", "\u{1F600}".repeat(200), "Ｎａｔｅ"];
    const named: string[] = [];
    for (const name of tricky) {
      const t2 = testRoom();
      await t2.room.createTable({ gameId: "qa2", code: "qbqbqbqbqb", settings: { ...settings, bots: 3 }, seed: "s", host: hostSeat(NATE, 0) });
      const r = await t2.act(KIT, { do: "sit", house: 3, leadersRun: true, name });
      const shown = r && "table" in r ? (r.table.seats[1]?.name ?? "(refused)") : "(refused)";
      named.push(`${JSON.stringify(name).slice(0, 30)} -> ${JSON.stringify(shown).slice(0, 40)}`);
    }
    for (const text of tricky) await t.askAs(KIT, { type: "chat", act: { do: "say", to: "table", text } } as unknown as RoomBody);
    const lines = t
      .inbox(NATE.user)
      .flatMap((m) => ("chat" in m ? ((m as { chat: { lines?: { text?: string }[] } }).chat.lines ?? []) : []))
      .map((l) => JSON.stringify(l.text ?? "").slice(0, 40));
    console.log(`[C4] names:\n  ${named.join("\n  ")}\n[C4] chat lines Nate got:\n  ${lines.join("\n  ")}`);
    const bad = named.filter((x) => /\\u202e|\\u200b|\\u0000|Ｎ/i.test(x.split("->")[1] ?? ""));
    expect(bad).toEqual([]);
  });
});

describe("C5. cost of asking for old turns", () => {
  it("a finished long game: 'watch turn N again' replays the whole game every time; time a late turn", async () => {
    const t = await startedTable({ mapId: "wyrmland", bots: 5 });
    // Both people resign so the bots finish it.
    await t.askAs(KIT, { type: "resign" } as RoomBody);
    await t.askAs(NATE, { type: "resign" } as RoomBody);
    const g = t.room.table!;
    const t0 = performance.now();
    try {
      g.playOnline(80);
    } catch {
      /* people still in */
    }
    const turns = g.turn;
    console.log(`[C5] game at turn ${turns}, over ${g.over}, played in ${(performance.now() - t0).toFixed(0)} ms`);
    if (!g.over) return;
    const t1 = performance.now();
    g.turnReplay("p1", turns - 1);
    console.log(`[C5] one late-turn replay: ${(performance.now() - t1).toFixed(0)} ms (30 such requests fit in 10 s)`);
  });
});
