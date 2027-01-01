import { maps } from "@conquerra/content/maps";
import { describe, expect, it } from "vitest";
import { BOTS_ONLY_TURNS, END_TEXT, END_VOTE_MS, LocalGame, PAUSE_TEXT } from "../src/host/localGame";
import type { EndView, HostUpdate, RoomMessage } from "../src/host/protocol";
import { RoomCore } from "../src/host/roomCore";
import { endingLine } from "../src/logic/ending";
import { END_UI, endVoteLine } from "../src/ui/pause/endVote";
import { hostSeat, KIT, memoryRoomStore, NATE, settings, testRoom, WREN } from "./roomHelpers";

/**
 * The loop's F1 (QA2-01, QA2-09; Nate, Dec 15): online games have no turn limit. They end when one House is left, or
 * when everyone still playing agrees to end it on points; with only bots left, the cap comes back.
 */

const endsOf = (msgs: RoomMessage[]): EndView[] => msgs.flatMap((m) => ("end" in m ? [m.end] : "start" in m && m.start.end ? [m.start.end] : []));
const pushesOf = (msgs: RoomMessage[]): HostUpdate[] => msgs.flatMap((m) => ("pushed" in m ? [m.pushed] : []));
const errorOf = (m: RoomMessage | null) => (m && !m.ok ? m.error : null);

/** Nate, Kit and Wren (or fewer) with a bot or two, in turn 2's planning window. */
async function table(people: 1 | 2 | 3 = 2, opts: { store?: ReturnType<typeof memoryRoomStore>; turn?: 1 | 2; turnSeconds?: number; notify?: boolean } = {}) {
  const t = testRoom(opts.store, undefined, { notify: opts.notify });
  await t.room.createTable({ gameId: "endvote", code: "endv0tet4b", settings: { ...settings, bots: 3, ...(opts.turnSeconds ? { turnSeconds: opts.turnSeconds } : {}) }, seed: "end-on-points", host: hostSeat(NATE, 0) });
  if (people > 1) await t.act(KIT, { do: "sit", house: 3, leadersRun: true });
  if (people > 2) await t.act(WREN, { do: "sit", house: 5, leadersRun: true });
  await t.act(NATE, { do: "start", withBots: true });
  const g = t.room.table!;
  const seats = g.peopleIds;
  const lockAll = async () => {
    for (const s of seats) if (!g.leftSeats[s] && !g.isOut(s)) await t.ask(s, { type: "lockIn", orders: [], turn: g.turn });
    if (g.windowOpensAt !== null && g.windowOpensAt > t.now()) t.advance(g.windowOpensAt - t.now());
  };
  if (opts.turn !== 1) await lockAll();
  t.clear();
  return { ...t, g, lockAll, end: (seat: string, act: "ask" | "yes" | "no", at: { turn?: number; by?: string; alone?: true } = {}) => t.ask(seat, { type: "end", act: act === "ask" ? { do: act, turn: at.turn ?? g.turn, ...(people === 1 || at.alone ? { alone: true } : {}) } : { do: act, turn: at.turn ?? g.turn, by: at.by ?? g.endInfo.vote?.by ?? "p1" } }) };
}

describe("no turn limit online", () => {
  it("a new online table has no cap; single player says nothing about one and keeps the rules' 60", async () => {
    const t = await table();
    expect(t.g.fullState.settings.turnCap).toBeNull();
    const single = new LocalGame(maps.embervale!, settings, "solo");
    expect("turnCap" in single.fullState.settings).toBe(false);
  });

  it("the last person leaving brings the cap back, 60 turns on, once; the bots then finish the game", async () => {
    const t = await table();
    await t.ask("p1", { type: "resign" });
    expect(t.g.fullState.settings.turnCap).toBeNull();
    await t.ask("p2", { type: "resign" });
    const turn = t.g.turn;
    expect(t.g.fullState.settings.turnCap).toBe(turn + BOTS_ONLY_TURNS);
    await t.ask("p1", { type: "watchNext" });
    expect(t.g.fullState.settings.turnCap).toBe(turn + BOTS_ONLY_TURNS);
    await t.ask("p1", { type: "finish" });
    expect(t.g.over).toBe(true);
    expect(t.g.turn).toBeLessThanOrEqual(turn + BOTS_ONLY_TURNS);
    // Any turn of it can still be watched again.
    const m = await t.ask("p1", { type: "turnReplay", turn: t.g.turn });
    expect(m && "turnReplay" in m && m.turnReplay.report.events.some((e) => e.type === "gameOver")).toBe(true);
  }, 120_000);

  it("a game made before this keeps its cap: loaded without the setting, it stays without it", async () => {
    const store = memoryRoomStore();
    const t = await table(2, { store });
    await t.room.flush();
    const save = JSON.parse(store.data.get("game")!) as { state: { turn: number; settings: { turnCap?: number | null } }; history: { setup: { settings: { turnCap?: number | null } } } };
    delete save.state.settings.turnCap;
    delete save.history.setup.settings.turnCap;
    store.data.set("game", JSON.stringify(save));
    const again = testRoom(store, t.now());
    const g = await again.room.ensureLoaded();
    for (const s of ["p1", "p2"]) await again.ask(s, { type: "resign" });
    expect("turnCap" in g.fullState.settings).toBe(false);
  });
});

describe("ending by agreement", () => {
  it("yes and yes: it's over on points, everyone gets the finished game, and it's saved so", async () => {
    const store = memoryRoomStore();
    const t = await table(2, { store });
    const played = t.g.turn - 1;
    // Kit has locked in and is waiting: Kit still votes, and Kit's waiting answer comes with the end.
    void t.ask("p2", { type: "lockIn", orders: [], turn: t.g.turn });
    await t.room.flush();
    const asked = await t.end("p1", "ask");
    expect(asked && "end" in asked && asked.end).toMatchObject({ vote: { by: "p1", yes: ["p1"], waiting: ["p2"], endsAt: t.now() + END_VOTE_MS }, asked: true });
    expect(endsOf(t.inbox(KIT.user)).at(-1)).toMatchObject({ vote: { by: "p1" }, news: { kind: "asked" } });
    expect(endsOf(t.inbox(KIT.user)).at(-1)!.asked).toBeUndefined();
    expect(t.alarm()).toBe(t.now() + END_VOTE_MS);
    await t.end("p2", "yes");
    expect(t.g.over).toBe(true);
    expect(t.g.fullState).toMatchObject({ endReason: "agreed", turn: played });
    for (const who of [NATE, KIT]) {
      const u = pushesOf(t.inbox(who.user)).at(-1)!;
      expect(u.view).toMatchObject({ endReason: "agreed", winner: t.g.winner, turn: played });
      expect(u.fair?.seed).toBe("end-on-points");
      expect(u.report).toBeNull();
      expect(u.clock).toBeNull();
      expect(endingLine(u.view)).toMatch(/^Everyone still playing agreed to end it here, on points\. The scores: .*you \d+/);
    }
    expect(t.inbox(KIT.user).filter((m) => m.id !== 0 && "update" in m)).toHaveLength(1);
    expect(t.alarm()).toBeNull();
    expect(t.listed()).toMatchObject({ status: "over", turn: played, winner: t.g.winner, deadline: null, waitingOn: [] });
    // Nothing more happens to it, and the last turn played can be watched again (the one being planned never was).
    await t.ask("p1", { type: "lockIn", orders: [], turn: played + 1 });
    expect(t.g.turn).toBe(played);
    const again = await t.ask("p1", { type: "turnReplay", turn: played });
    expect(again?.ok).toBe(true);
    // A room that wakes finds it over.
    const woke = testRoom(store, t.now());
    expect((await woke.hello("p2")).view).toMatchObject({ endReason: "agreed", turn: played });
    expect(woke.alarm()).toBeNull();
  });

  it("a No, or silence, and the game goes on: everyone hears who; one ask a person a turn", async () => {
    const t = await table(3);
    await t.end("p1", "ask");
    await t.end("p2", "yes");
    expect(endsOf(t.inbox(WREN.user)).at(-1)).toMatchObject({ vote: { yes: ["p1", "p2"], waiting: ["p3"] } });
    await t.end("p3", "no");
    expect(t.g.over).toBe(false);
    const heard = endsOf(t.inbox(KIT.user)).at(-1)!;
    expect(heard).toEqual({ news: { kind: "failed", why: "no", who: ["p3"] } });
    expect(endVoteLine(heard, t.g.viewOf("p2"))).toBe(END_UI.no("Wren"));
    expect(endVoteLine(heard, t.g.viewOf("p3"))).toBe(END_UI.youNo);
    expect(errorOf(await t.end("p1", "ask"))).toBe(END_TEXT.asked);
    // Someone else may ask. Nobody answers: the minute runs out.
    await t.end("p2", "ask");
    expect(errorOf(await t.end("p3", "ask"))).toBe(END_TEXT.busy);
    t.advance(END_VOTE_MS);
    await t.tick();
    expect(t.g.over).toBe(false);
    const late = endsOf(t.inbox(NATE.user)).at(-1)!;
    expect(late).toEqual({ asked: true, news: { kind: "failed", why: "time", who: ["p1", "p3"] } });
    expect(endVoteLine(late, t.g.viewOf("p1"))).toBe("You and Wren didn't answer the vote in time, so the game goes on.");
    expect(errorOf(await t.end("p1", "yes"))).toBe(END_TEXT.noVote);
    // Next turn everyone may ask again.
    await t.lockAll();
    expect(errorOf(await t.end("p1", "ask"))).toBeNull();
  });

  it("a yes that comes after the minute, before the alarm, doesn't end it", async () => {
    const t = await table();
    await t.end("p1", "ask");
    t.advance(END_VOTE_MS);
    await t.end("p2", "yes");
    expect(t.g.over).toBe(false);
    expect(endsOf(t.inbox(NATE.user)).at(-1)!.news).toMatchObject({ kind: "failed", why: "time" });
  });

  it("alone with bots, asking ends it (bots don't vote); not on turn 1, and not while the replay plays", async () => {
    const first = await table(1, { turn: 1 });
    expect(errorOf(await first.end("p1", "ask"))).toBe(END_TEXT.tooSoon);
    await first.ask("p1", { type: "lockIn", orders: [], turn: 1 });
    expect(errorOf(await first.end("p1", "ask"))).toBe(END_TEXT.notNow);
    const t = await table(1);
    const m = await t.end("p1", "ask");
    expect(m && "end" in m && m.end.news).toEqual({ kind: "ended" });
    expect(t.g.fullState.endReason).toBe("agreed");
  });

  it("only the people still playing are asked: not one who's knocked out, nor one who left", async () => {
    const t = await table(3);
    t.g.fullState.players.find((p) => p.id === "p3")!.eliminatedTurn = 1;
    expect(errorOf(await t.end("p3", "ask"))).toBe(END_TEXT.notNow);
    await t.end("p1", "ask");
    expect(endsOf(t.inbox(WREN.user)).at(-1)!.vote!.waiting).toEqual(["p2"]);
    expect(errorOf(await t.end("p3", "no"))).toBe(END_TEXT.noVote);
    // Kit resigns instead of answering: everyone still playing (Nate) has agreed.
    await t.ask("p2", { type: "resign" });
    expect(t.g.fullState.endReason).toBe("agreed");
    expect(pushesOf(t.inbox(KIT.user)).at(-1)!.view.endReason).toBe("agreed");
  });

  it("someone who leaves mid-vote is no longer waited on, and the others' cards say so", async () => {
    const t = await table(3);
    await t.end("p1", "ask");
    t.clear();
    await t.ask("p3", { type: "resign" });
    expect(t.g.over).toBe(false);
    expect(endsOf(t.inbox(KIT.user)).at(-1)!.vote).toMatchObject({ yes: ["p1"], waiting: ["p2"] });
  });

  it("one vote at a time: not during a pause or its vote, nor a pause during this one", async () => {
    const t = await table();
    await t.end("p1", "ask");
    expect(errorOf(await t.ask("p2", { type: "pause", act: "ask" }))).toBe(PAUSE_TEXT.voting);
    await t.end("p2", "no");
    await t.ask("p2", { type: "pause", act: "ask" });
    expect(errorOf(await t.end("p2", "ask"))).toBe(END_TEXT.busy);
    await t.ask("p1", { type: "pause", act: "yes" });
    expect(errorOf(await t.end("p2", "ask"))).toBe(END_TEXT.busy);
  });

  it("a turn everyone has locked in for waits for the vote, then resolves (or the game ends); the vote never outlasts the clock", async () => {
    const t = await table();
    await t.ask("p2", { type: "lockIn", orders: [], turn: 2 });
    await t.end("p1", "ask");
    await t.ask("p1", { type: "lockIn", orders: [], turn: 2 });
    expect(t.g.turn).toBe(2);
    await t.end("p2", "no");
    expect(t.g.turn).toBe(3);
    // Both waiting lock-ins got their answer: the turn, with its report.
    for (const who of [NATE, KIT]) expect(t.inbox(who.user).filter((m) => "update" in m && m.update.report?.turn === 2)).toHaveLength(1);
    // Silence: it resolves when the minute is up.
    t.advance(t.g.windowOpensAt! - t.now());
    await t.end("p1", "ask");
    await t.lockAll();
    expect(t.g.turn).toBe(3);
    t.advance(END_VOTE_MS);
    await t.tick();
    expect(t.g.turn).toBe(4);
    // Asked with 20 s left on the clock, the vote has those 20 s, not a minute.
    const due = t.g.nextDeadline!;
    t.advance(due - 20_000 - t.now());
    await t.end("p1", "ask");
    expect(t.g.endInfo.vote!.endsAt).toBe(due);
    t.advance(20_000);
    await t.tick();
    expect(t.g.turn).toBe(5);
    expect(t.g.endInfo).toEqual({ asked: [] });
  });

  it("someone resigning completes the vote even when everyone else has locked in", async () => {
    const t = await table();
    await t.end("p1", "ask");
    await t.ask("p1", { type: "lockIn", orders: [], turn: 2 });
    await t.ask("p2", { type: "resign" });
    expect(t.g.fullState).toMatchObject({ endReason: "agreed", turn: 1 });
  });

  it("a late answer or ask (a page back from a lost connection) never counts in another vote or turn", async () => {
    const t = await table();
    await t.end("p1", "ask");
    await t.end("p2", "no");
    await t.lockAll();
    await t.end("p1", "ask");
    expect(errorOf(await t.end("p2", "yes", { turn: 2, by: "p1" }))).toBe(END_TEXT.noVote);
    expect(errorOf(await t.end("p2", "yes", { by: "p2" }))).toBe(END_TEXT.noVote);
    expect(errorOf(await t.ask("p2", { type: "end", act: "yes" as never }))).toBeTruthy();
    expect(t.g.over).toBe(false);
    await t.end("p2", "no");
    expect(errorOf(await t.end("p2", "ask", { turn: 2 }))).toBe(END_TEXT.movedOn);
    // Kit left while Nate's question to the table was on its way: it doesn't end the game by itself.
    const n = await table();
    await n.ask("p2", { type: "resign" });
    expect(errorOf(await n.end("p1", "ask"))).toBe(END_TEXT.alone);
    expect(n.g.over).toBe(false);
    await n.end("p1", "ask", { alone: true });
    expect(n.g.over).toBe(true);
  });

  it("a pause vote still open when the turn resolves: its card goes", async () => {
    const t = await table();
    await t.ask("p1", { type: "pause", act: "ask" });
    t.clear();
    await t.lockAll();
    expect(t.g.turn).toBe(3);
    const pauses = t.inbox(KIT.user).flatMap((m) => ("pause" in m ? [m.pause] : []));
    expect(pauses).toHaveLength(1);
    expect(pauses[0]!.vote).toBeUndefined();
  });

  it("the vote survives the room sleeping: it wakes with the vote open, its alarm set, and it can still pass", async () => {
    const store = memoryRoomStore();
    const t = await table(2, { store });
    await t.end("p1", "ask");
    await t.room.flush();
    const woke = testRoom(store, t.now() + 10_000);
    const back = await woke.hello("p2");
    expect(back.end).toMatchObject({ vote: { by: "p1", waiting: ["p2"] } });
    expect(woke.alarm()).toBe(t.now() + END_VOTE_MS);
    await woke.ask("p2", { type: "end", act: { do: "yes", turn: 2, by: "p1" } });
    expect(woke.room.table!.fullState.endReason).toBe("agreed");
  });
});

describe("long turns (P2; Nate, Dec 29): the vote stays open until the turn's clock runs out", () => {
  const HOUR = 3_600_000;

  it("an hour later the answer still counts; a 10-minute turn keeps the minute", async () => {
    const t = await table(2, { turnSeconds: 8 * 3600 });
    const due = t.g.nextDeadline!;
    await t.end("p1", "ask");
    expect(t.g.endInfo.vote!.endsAt).toBe(due);
    expect(t.alarm()).toBe(due);
    t.advance(HOUR);
    await t.tick();
    expect(endsOf(t.inbox(KIT.user)).at(-1)!.vote).toMatchObject({ by: "p1", waiting: ["p2"], endsAt: due });
    await t.end("p2", "yes");
    expect(t.g.fullState.endReason).toBe("agreed");
    const short = await table(2, { turnSeconds: 600 });
    await short.end("p1", "ask");
    expect(short.g.endInfo.vote!.endsAt).toBe(short.now() + END_VOTE_MS);
  });

  it("locked in, the turn waits for it: a Play on lets it go at once; silence ends with the clock", async () => {
    const t = await table(2, { turnSeconds: 3600 });
    await t.end("p1", "ask");
    await t.lockAll();
    t.advance(HOUR / 4);
    await t.tick();
    expect(t.g.turn).toBe(2);
    await t.end("p2", "no");
    expect(t.g.turn).toBe(3);
    t.advance(t.g.windowOpensAt! - t.now());
    await t.end("p1", "ask");
    await t.lockAll();
    t.advance(t.g.nextDeadline! - t.now());
    await t.tick();
    expect(t.g.turn).toBe(4);
    expect(t.g.over).toBe(false);
    expect(t.g.endInfo).toEqual({ asked: [] });
  });

  it("whoever is away and still to answer is told once a turn, locked in or not; on short turns nobody is", async () => {
    const t = await table(3, { turnSeconds: 24 * 3600, notify: true });
    await t.ask("p2", { type: "lockIn", orders: [], turn: 2 });
    t.leave(KIT);
    t.notices.length = 0;
    await t.end("p1", "ask");
    expect(t.notices).toEqual([{ gameId: "endvote", turn: 2, map: "Embervale", users: [KIT.user], turnSeconds: 24 * 3600, vote: true }]);
    await t.end("p3", "no");
    await t.end("p3", "ask");
    expect(t.notices).toHaveLength(1);
    // Someone who was here when it was asked and left since, locked in or not, is told once: one notice, not two.
    for (const locked of [true, false]) {
      const l = await table(3, { turnSeconds: 24 * 3600, notify: true });
      if (locked) await l.ask("p2", { type: "lockIn", orders: [], turn: 2 });
      await l.end("p1", "ask");
      l.leave(KIT);
      l.notices.length = 0;
      await l.ask("p1", { type: "lockIn", orders: [], turn: 2 });
      await l.ask("p3", { type: "lockIn", orders: [], turn: 2 });
      expect(l.notices.map((n) => [n.users, n.vote])).toEqual([[[KIT.user], true]]);
    }
    // And someone away who has had no "your turn" yet gets the two as one.
    const away = await table(3, { turnSeconds: 24 * 3600, notify: true });
    away.leave(KIT);
    away.notices.length = 0;
    await away.end("p1", "ask");
    expect(away.notices.map((n) => [n.users, n.vote])).toEqual([[[KIT.user], true]]);
    // The asker can take it back: the turn goes on.
    await away.lockAll();
    expect(away.g.turn).toBe(2);
    await away.end("p1", "no");
    expect(away.g.turn).toBe(3);
    const short = await table(3, { notify: true });
    short.leave(KIT);
    short.notices.length = 0;
    await short.end("p1", "ask");
    expect(short.notices.filter((n) => n.vote)).toEqual([]);
  });
});

describe("the room's alarm (QA2-09)", () => {
  it("fails before the game is loaded: it's set again, a minute on, and the turn then resolves", async () => {
    const store = memoryRoomStore();
    const t = await table(2, { store });
    await t.room.flush();
    const due = t.g.nextDeadline!;
    let fail = true;
    const flaky = { get: async (k: string) => (k === "game" && fail ? ((fail = false), Promise.reject(new Error("storage hiccup"))) : store.get(k)), put: store.put };
    let now = due, alarm: number | null = null;
    const logs: string[] = [];
    const woke = new RoomCore(flaky, async (id) => maps[id]!, { send: () => true, sendUser: () => true, users: () => [], tableChanged: () => {}, wakeAt: (at) => void (alarm = at), listed: () => {}, log: (l) => void logs.push(l) }, () => now);
    await woke.alarm();
    expect(alarm).toBe(due + 60_000);
    expect(logs.join("\n")).toMatch(/storage hiccup[\s\S]*tries again in a minute/);
    now = due + 60_000;
    await woke.alarm();
    expect(woke.table!.turn).toBe(3);
  });

  it("a room with no game in it isn't woken again and again", async () => {
    let alarm: number | null = null;
    const empty = new RoomCore(memoryRoomStore(), async (id) => maps[id]!, { send: () => true, sendUser: () => true, users: () => [], tableChanged: () => {}, wakeAt: (at) => void (alarm = at), listed: () => {}, log: () => {} }, () => 5);
    await empty.alarm();
    expect(alarm).toBeNull();
  });
});
