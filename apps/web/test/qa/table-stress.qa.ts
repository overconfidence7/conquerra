/**
 * QA round 2, Part 3 (in-process half): a table of people under stress, through `RoomCore` with a fake clock.
 *   S1  the deadline race: Kit's lock-in 50 ms before, at, and 50 ms after the deadline, 20 times each (at the
 *       deadline both ways round: the message first, then the alarm, and the alarm first): every turn resolves
 *       exactly once, and a late lock-in is answered, never played into the next turn by mistake.
 *   S2  the cost of a big table: one person and 19 bots on a random 400 to turn 60 (or the end): the room's time a
 *       turn, the biggest message a page gets, the stored game's size, and "watch turn N again" at the end (QA1-21).
 */
import { describe, expect, it } from "vitest";
import type { RoomBody, RoomMessage } from "../../src/host/protocol";
import { hostSeat, KIT, NATE, settings, testRoom } from "../roomHelpers";

async function twoPeople(over: Partial<typeof settings> = {}) {
  const t = testRoom();
  await t.room.createTable({ gameId: "qs1", code: "qsqsqsqsqs", settings: { ...settings, mapId: "rootholm", bots: 0, turnSeconds: 180, ...over }, seed: "qa2-race", host: { ...hostSeat(NATE, 0), leadersRun: false } });
  // (No bots, and nobody's Leaders run their House: two people who only lock in, so 60 turns can be raced.)
  await t.act(KIT, { do: "sit", house: 3, leadersRun: false });
  await t.act(NATE, { do: "start", withBots: true });
  await t.askAs(NATE, { type: "hello" });
  await t.askAs(KIT, { type: "hello" });
  return t;
}

describe("S1. the deadline race", () => {
  it("lock-ins 50 ms before, at and 50 ms after the deadline, 20 times each: one resolution a turn, every time", async () => {
    const t = await twoPeople();
    const plan: { offset: number; alarmFirst: boolean }[] = [];
    for (let i = 0; i < 20; i++) plan.push({ offset: -50, alarmFirst: false }, { offset: 0, alarmFirst: i % 2 === 1 }, { offset: 50, alarmFirst: true });
    const outcomes: Record<string, Record<string, number>> = {};
    const problems: string[] = [];
    let done = 0;
    for (const step of plan) {
      const g = t.room.table!;
      if (g.over || g.isOut("p1") || g.isOut("p2")) break;
      const turn = t.room.table!.turn;
      const nateAns = await t.askAs(NATE, { type: "lockIn", orders: [], turn } as RoomBody);
      const due = t.alarm();
      if (due === null) {
        problems.push(`turn ${turn}: no alarm set`);
        break;
      }
      t.advance(due + step.offset - t.now());
      const before = t.inbox(KIT.user).length;
      let answer: RoomMessage | null = null;
      if (step.alarmFirst) {
        await t.tick();
        answer = await t.askAs(KIT, { type: "lockIn", orders: [], turn } as RoomBody);
      } else {
        answer = await t.askAs(KIT, { type: "lockIn", orders: [], turn } as RoomBody);
        await t.tick();
      }
      // Anything else due (a second alarm for the same turn would show here).
      t.advance(1000);
      await t.tick();
      const after = t.room.table!.turn;
      const updates = t.inbox(KIT.user).slice(before).filter((m) => "update" in m || "pushed" in m).length;
      const key = `${step.offset >= 0 ? "+" : ""}${step.offset} ms${step.offset === 0 ? (step.alarmFirst ? " (alarm first)" : " (message first)") : ""}`;
      const how = answer && "ok" in answer ? (answer.ok ? "ok" : `refused: ${(answer as { error?: string }).error}`) : "no answer";
      (outcomes[key] ??= {})[how] = (outcomes[key]![how] ?? 0) + 1;
      // (Since the loop's F1 an online table has no turn cap: the race runs its turns unless a House wins.)
      if (t.room.table!.over) problems.push(...(t.room.table!.fullState.endReason === "lastStanding" ? [] : [`turn ${turn}: the game ended early: ${t.room.table!.fullState.endReason}`]));
      else if (after !== turn + 1) problems.push(`${key}: turn ${turn} -> ${after} (Nate's lock-in ${JSON.stringify(nateAns).slice(0, 160)}; Kit's ${JSON.stringify(answer).slice(0, 160)}; waiting on ${JSON.stringify(t.room.table!.waitingOn)}; paused ${t.room.table!.isPausedOnline})`);
      if (updates > 2) problems.push(`${key}: Kit got ${updates} updates for one turn`);
      done++;
    }
    console.log(`[S1] ${done} turns raced; outcomes of Kit's lock-in: ${JSON.stringify(outcomes)}`);
    console.log(`[S1] problems: ${problems.length ? problems.slice(0, 10).join(" | ") : "none"}`);
    expect(problems).toEqual([]);
  });
});

describe("S2. the cost of a big table", () => {
  it("one person and 19 bots on a random 400, to turn 60 or the end", async () => {
    const t = testRoom();
    const t0 = performance.now();
    await t.room.createTable({ gameId: "qs2", code: "qs2qs2qs2q", settings: { ...settings, mapId: "random:400-pangaea-quiet-heron".replace("pangaea", "inland"), bots: 19, botLevel: "marshal", fog: "blackout", turnSeconds: 180 }, seed: "qa2-cost", host: hostSeat(NATE, 0) });
    await t.act(NATE, { do: "start", withBots: true });
    const made = performance.now() - t0;
    await t.askAs(NATE, { type: "hello" });
    const times: number[] = [];
    let biggest = 0;
    let turn = t.room.table!.turn;
    while (turn <= 60 && !t.room.table!.over) {
      const before = t.inbox(NATE.user).length;
      const a = performance.now();
      if (!t.room.table!.isOut("p1")) await t.askAs(NATE, { type: "lockIn", orders: [], turn } as RoomBody);
      else {
        // Knocked out: the bots play on, on the clock.
        t.advance((t.alarm() ?? t.now()) - t.now());
        await t.tick();
      }
      times.push(performance.now() - a);
      for (const m of t.inbox(NATE.user).slice(before)) biggest = Math.max(biggest, JSON.stringify(m).length);
      t.clear();
      if (t.room.table!.turn === turn) break;
      turn = t.room.table!.turn;
    }
    await t.room.flush();
    const stored = [...(t.store as unknown as { data: Map<string, string> }).data].map(([k, v]) => [k, v.length] as const).sort((a, b) => b[1] - a[1]);
    const total = stored.reduce((a, [, n]) => a + n, 0);
    const late = Math.max(1, turn - 2);
    const r0 = performance.now();
    const replay = await t.askAs(NATE, { type: "turnReplay", turn: late } as unknown as RoomBody);
    const replayMs = performance.now() - r0;
    const sorted = [...times].sort((a, b) => a - b);
    console.log(`[S2] table made in ${(made / 1000).toFixed(1)} s; ${times.length} turns; a turn (lock-in to the next turn) median ${sorted[sorted.length >> 1]?.toFixed(0)} ms, worst ${sorted.at(-1)?.toFixed(0)} ms`);
    console.log(`[S2] biggest message to the person ${(biggest / 1024).toFixed(0)} KB; stored ${(total / 1024).toFixed(0)} KB (${stored.slice(0, 4).map(([k, n]) => `${k} ${(n / 1024).toFixed(0)} KB`).join(", ")})`);
    console.log(`[S2] watch turn ${late} again: ${replayMs.toFixed(0)} ms (${replay && "ok" in replay ? (replay.ok ? "ok" : "refused") : "no answer"}); game over ${t.room.table!.over}, turn ${turn}`);
    expect(times.length).toBeGreaterThan(5);
  });
});
