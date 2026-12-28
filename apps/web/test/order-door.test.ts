/**
 * QA session 1a (QA1-23, QA1-24, QA1-01, QA1-06): one door for a page's orders, and a room that survives whatever
 * gets through anyway. QA round 1's C6 (propose-poison), C1 and C2 (room-abuse) now live here, with every order kind
 * sent with each of its fields missing, and a seat whose orders throw.
 */
import { describe, expect, it } from "vitest";
import type { Order } from "@conquerra/engine";
import { HELD_GROUND_TEXT } from "../src/host/localGame";
import type { RoomBody, RoomMessage } from "../src/host/protocol";
import { hostSeat, KIT, memoryRoomStore, NATE, settings, testRoom } from "./roomHelpers";

async function startedTable(store = memoryRoomStore()) {
  const t = testRoom(store);
  await t.room.createTable({ gameId: "door", code: "dodododood", settings: { ...settings, bots: 3, diplomacy: true }, seed: "door-seed", host: hostSeat(NATE, 0) });
  await t.act(KIT, { do: "sit", house: 3, leadersRun: false });
  await t.act(NATE, { do: "start", withBots: true });
  await t.askAs(NATE, { type: "hello" });
  await t.askAs(KIT, { type: "hello" });
  return t;
}
type Table = Awaited<ReturnType<typeof startedTable>>;
const g = (t: Table) => t.room.table!;
const mine = (t: Table, seat: string) => Object.keys(g(t).fullState.territories).filter((id) => g(t).fullState.territories[id]!.owner === seat);
const capitalOf = (t: Table, seat: string) => g(t).fullState.players.find((p) => p.id === seat)!.capital;
const updates = (t: Table, user: string) => t.inbox(user).filter((m) => ("update" in m && m.update) || ("pushed" in m && m.pushed));
const errors = (t: Table, user: string) => t.inbox(user).filter((m) => "ok" in m && !m.ok);
const notices = (t: Table, user: string) => t.inbox(user).flatMap((m) => ("notice" in m ? [m.notice] : []));
const reportOf = (m: RoomMessage) => ("update" in m && m.update ? m.update.report : "pushed" in m && m.pushed ? m.pushed.report : null);

describe("C6 (QA round 1). a 'propose' order with no offer", () => {
  it("one person's junk order: the turn resolves once, everyone hears about it, and the alarm doesn't throw", async () => {
    const t = await startedTable();
    const start = g(t).turn;
    t.clear();
    await t.askAs(KIT, { type: "lockIn", orders: [{ id: "a", kind: "propose" }], turn: start } as unknown as RoomBody);
    const nate = await t.askAs(NATE, { type: "lockIn", orders: [], turn: start } as RoomBody);
    expect(nate && "update" in nate && nate.update.view.turn).toBe(start + 1);
    const thrown: string[] = [];
    for (let i = 0; i < 3; i++) {
      t.advance(6 * 60_000);
      await t.tick().catch((e: Error) => thrown.push(e.message));
    }
    expect(thrown).toEqual([]);
    expect(updates(t, NATE.user).length).toBeGreaterThan(1);
    expect(updates(t, KIT.user).length).toBeGreaterThan(1);
    expect(errors(t, NATE.user)).toEqual([]);
    // And the game still opens for both (on workerd, QA1-23 left Nate's hello answering the error).
    for (const who of [NATE, KIT]) {
      const hello = await t.askAs(who, { type: "hello" });
      expect(hello && "start" in hello).toBe(true);
    }
  });
});

/** One order of every kind, written for Kit's seat (p2) on the table as it stands. */
function everyKind(t: Table): Order[] {
  const land = mine(t, "p2");
  const home = capitalOf(t, "p2");
  const s = g(t).fullState;
  const next = Object.keys(s.territories).find((id) => id !== home && t.room.table!.ctx.map.borders.some((b) => (b.a === home && b.b === id) || (b.b === home && b.a === id)))!;
  const province = t.room.table!.ctx.map.territories.find((x) => x.id === home)!.province;
  return [
    { id: "k1", kind: "recruit", territory: home, count: 1 },
    { id: "k2", kind: "hire", territory: home, specialist: "scouts" },
    { id: "k3", kind: "hireSpy", territory: home },
    { id: "k4", kind: "spy", spy: "p2-spy-1", to: province },
    { id: "k5", kind: "build", territory: land[0]!, building: "fort" },
    { id: "k6", kind: "invest", territory: home },
    { id: "k7", kind: "move", from: home, to: next, troops: 1 },
    { id: "k8", kind: "retreat", from: home },
    { id: "k9", kind: "advance", from: home },
    { id: "k10", kind: "instruct", general: "p2", instruction: { kind: "hold" } },
    { id: "k11", kind: "budget", general: "p2", budget: { share: 0.1 }, takeBack: 1, handBack: { keep: 2 } },
    { id: "k12", kind: "release", general: "bot1" },
    { id: "k13", kind: "worldEvent", event: "plague", target: home, influence: 1 },
    { id: "k14", kind: "spoils", set: "mixed", territory: home, building: "fort" },
    { id: "k15", kind: "propose", offer: { id: "x1", from: "p2", to: "bot1", terms: { kind: "truce", scope: { kind: "all" }, turns: 3 }, bond: "handshake" } },
    { id: "k16", kind: "answer", from: "bot1", offer: "nothing", accept: true },
    { id: "k17", kind: "break", deal: "d0" },
  ];
}

describe("every order kind, each field missing in turn, through a two-person table", () => {
  it("whole, every kind passes the door as it was sent", async () => {
    const t = await startedTable();
    const sent = everyKind(t);
    await t.askAs(KIT, { type: "saveOrders", orders: sent, turn: g(t).turn } as unknown as RoomBody);
    const kept = g(t).queuedFor("p2")?.orders ?? [];
    expect(sent.filter((o) => !kept.some((k) => k.id === o.id))).toEqual([]);
    expect(kept).toEqual(sent);
  });

  it("each with a field missing: the door drops them, the other person's turn plays, and both their updates arrive", async () => {
    const t = await startedTable();
    const nateHome = capitalOf(t, "p1");
    const turn = g(t).turn;
    const variants: unknown[] = [];
    for (const order of everyKind(t)) {
      for (const key of Object.keys(order)) variants.push((({ [key]: _gone, ...rest }) => rest)(order as unknown as Record<string, unknown>));
      // (Plus the offer's own fields, one at a time, and terms with a part missing, for the deal kinds.)
      if (order.kind === "propose") {
        for (const key of Object.keys(order.offer)) variants.push({ ...order, offer: (({ [key]: _gone, ...rest }) => rest)(order.offer as unknown as Record<string, unknown>) });
        for (const terms of [{ kind: "truce", turns: 3 }, { kind: "trade", give: { gold: 5 } }, { kind: "war", turns: 3 }]) variants.push({ ...order, offer: { ...order.offer, terms } });
      }
    }
    t.clear();
    const kit = await t.askAs(KIT, { type: "lockIn", orders: variants, turn } as unknown as RoomBody);
    // (No answer yet: Kit waits for Nate. A refusal would answer at once.)
    expect(kit).toBeNull();
    // (Only the ones whose missing field was optional: a budget without its budget, takeBack or handBack; a Spoils
    // turn-in without its territory or building.)
    expect(g(t).queuedFor("p2")?.orders.map((o) => o.id)).toEqual(["k11", "k11", "k11", "k14", "k14"]);
    const nate = await t.askAs(NATE, { type: "lockIn", orders: [{ id: "n1", kind: "recruit", territory: nateHome, count: 1 }], turn } as unknown as RoomBody);
    expect(g(t).turn).toBe(turn + 1);
    const report = nate && "update" in nate ? nate.update.report : null;
    expect(report?.turn).toBe(turn);
    expect(report?.events.some((e) => e.type === "recruited" && e.player === "p1")).toBe(true);
    expect(updates(t, KIT.user).length).toBe(1);
    expect([...errors(t, NATE.user), ...errors(t, KIT.user)]).toEqual([]);
    expect(notices(t, KIT.user)).toEqual([]);
  });
});

describe("a seat whose orders throw anyway (QA1-23, QA1-24)", () => {
  /** An order that throws the moment the engine reads its kind: past the door, as an engine bug would be. */
  const bomb = () => ({ id: "boom", get kind(): string { throw new RangeError("the engine broke"); } }) as unknown as Order;

  it("the turn is played without just that seat's orders, that person is told, and the clock never throws", async () => {
    const t = await startedTable();
    const turn = g(t).turn;
    const nateHome = capitalOf(t, "p1");
    // Kit's queue as it would be if a junk order had got in (by a bug in the door, or a save from before it).
    await t.askAs(KIT, { type: "saveOrders", orders: [], turn } as RoomBody);
    (g(t) as unknown as { people: Map<string, { saved: Order[] }> }).people.get("p2")!.saved = [bomb()];
    await t.askAs(NATE, { type: "lockIn", orders: [{ id: "n1", kind: "recruit", territory: nateHome, count: 1 }], turn } as unknown as RoomBody);
    t.clear();
    t.advance(6 * 60_000);
    await t.tick();
    expect(g(t).turn).toBe(turn + 1);
    // Nate's own orders played.
    const nateReport = updates(t, NATE.user).map(reportOf).find((r) => r && r.turn === turn);
    expect(nateReport?.events.some((e) => e.type === "recruited" && e.player === "p1")).toBe(true);
    expect(notices(t, KIT.user)).toEqual([HELD_GROUND_TEXT]);
    expect(notices(t, NATE.user)).toEqual([]);
    expect(updates(t, KIT.user).length).toBe(1);
    expect(t.logs.some((l) => l.includes("played without the orders of p2"))).toBe(true);
  });

  it("an alarm whose turn can't be played at all is logged and tried again in a minute, never thrown", async () => {
    const t = await startedTable();
    const turn = g(t).turn;
    const game = g(t) as unknown as { leaderOrders: (...a: unknown[]) => unknown };
    game.leaderOrders = () => {
      throw new RangeError("planning broke");
    };
    t.advance(6 * 60_000);
    await expect(t.tick()).resolves.toBeUndefined();
    expect(t.logs.some((l) => l.includes("the alarm failed"))).toBe(true);
    expect(t.alarm()).toBe(t.now() + 60_000);
    expect(g(t).turn).toBe(turn);
  });
});

describe("C1 and C2 (QA round 1)", () => {
  function chain(depth: number, from: string): Order {
    let o: Record<string, unknown> = { id: "", kind: "x" };
    for (let i = 0; i < depth; i++) o = { id: "", kind: "retreat", from, fallback: o };
    return o as unknown as Order;
  }

  it("C1: a 4,000-deep fallback chain saved as Kit's queue: the turn resolves and every storage write is one a Durable Object takes", async () => {
    const base = memoryRoomStore();
    const refused: string[] = [];
    const store = { ...base, put: async (k: string, v: unknown) => { try { structuredClone(v); } catch (e) { refused.push(`${k}: ${(e as Error).message}`); throw e; } return base.put(k, v); } };
    const t = await startedTable(store as typeof base);
    const start = g(t).turn;
    // Handed over as it is (like C1b): a JSON round trip here overflowed the test's own stack on Windows.
    await t.askAs(KIT, { type: "saveOrders", orders: [chain(4000, mine(t, "p2")[0]!)], turn: start } as RoomBody);
    await t.askAs(NATE, { type: "lockIn", orders: [], turn: start } as RoomBody);
    for (let i = 0; i < 2; i++) {
      t.advance(6 * 60_000);
      await t.tick();
    }
    await new Promise((r) => setTimeout(r, 1600));
    expect(g(t).turn).toBeGreaterThan(start);
    expect(refused).toEqual([]);
  });

  it("C1b: the same chain 8,000 deep as a lock-in: the turn still resolves", async () => {
    const t = await startedTable();
    const start = g(t).turn;
    await t.askAs(KIT, { type: "lockIn", orders: [chain(8000, mine(t, "p2")[0]!)], turn: start } as RoomBody);
    await t.askAs(NATE, { type: "lockIn", orders: [], turn: start } as RoomBody);
    expect(g(t).turn).toBe(start + 1);
  });

  it("C2: handBack.keep as text: Kit's gold stays a number, and the room's memory matches its storage", async () => {
    const t = await startedTable();
    const start = g(t).turn;
    await t.askAs(KIT, { type: "lockIn", orders: [{ id: "b", kind: "budget", general: "p2", handBack: { keep: "lots" } }], turn: start } as unknown as RoomBody);
    await t.askAs(NATE, { type: "lockIn", orders: [], turn: start } as RoomBody);
    expect(g(t).turn).toBe(start + 1);
    for (const p of g(t).fullState.players) {
      expect(Number.isFinite(p.gold), `${p.id} gold`).toBe(true);
      for (const l of p.leaders ?? []) expect(Number.isFinite(l.purse), `${p.id} purse`).toBe(true);
    }
    await new Promise((r) => setTimeout(r, 1600));
    expect([...t.store.data.values()].join("")).not.toMatch(/"(gold|purse)":null/);
  });
});
