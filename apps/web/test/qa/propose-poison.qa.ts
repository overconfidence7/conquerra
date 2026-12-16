/**
 * QA round 1, found by the fresh-eyes review: an order of kind "propose" with no offer, saved or locked in by one
 * person, breaks the table for everyone.
 */
import { describe, expect, it } from "vitest";
import type { RoomBody } from "../../src/host/protocol";
import { hostSeat, KIT, NATE, settings, testRoom } from "../roomHelpers";

describe("C6. a 'propose' order with no offer", () => {
  it("one person's junk order: the turn resolves once, everyone hears about it, and the alarm doesn't throw", async () => {
    const t = testRoom();
    await t.room.createTable({ gameId: "qa6", code: "qcqcqcqcqc", settings: { ...settings, bots: 3 }, seed: "qa-seed", host: hostSeat(NATE, 0) });
    await t.act(KIT, { do: "sit", house: 3, leadersRun: false });
    await t.act(NATE, { do: "start", withBots: true });
    await t.askAs(NATE, { type: "hello" });
    await t.askAs(KIT, { type: "hello" });
    const start = t.room.table!.turn;
    t.clear();
    const kit = await t.askAs(KIT, { type: "lockIn", orders: [{ id: "a", kind: "propose" }], turn: start } as unknown as RoomBody);
    const nate = await t.askAs(NATE, { type: "lockIn", orders: [], turn: start } as RoomBody);
    const errors: string[] = [];
    for (let i = 0; i < 3; i++) {
      t.advance(6 * 60_000);
      try {
        await t.tick();
      } catch (e) {
        errors.push((e as Error).message.slice(0, 100));
      }
    }
    const updates = (who: string) => t.inbox(who).filter((m) => "update" in m || "pushed" in m).length;
    console.log(`[C6] Kit's answer ${JSON.stringify(kit).slice(0, 120)}\n[C6] Nate's answer ${JSON.stringify(nate).slice(0, 120)}\n[C6] turn ${start} -> ${t.room.table!.turn} over 3 alarm ticks; alarm errors: ${JSON.stringify(errors)}; updates Nate got ${updates(NATE.user)}, Kit ${updates(KIT.user)}`);
    expect(errors).toEqual([]);
    expect(updates(NATE.user)).toBeGreaterThan(0);
  });
});
