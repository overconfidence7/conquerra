import { describe, expect, it } from "vitest";
import { createGame, endByAgreement, hardCap, makeSave, readSave, replaySavedGame, resolveTurn, scoreFor, stateFingerprint, viewFor, withTurnCap, type GameState, type NewGameOptions, type OrdersByPlayer } from "../src";
import { board, ctxWith, lineGame, mv } from "./helpers";

/** The loop's F1 (QA2-01, Nate's call of Dec 15): no hard cap online, and a game that ends by agreement, on points. */

const play = (ctx: ReturnType<typeof ctxWith>, s: GameState, turns: number) => {
  for (let i = 0; i < turns && !s.winner; i++) s = resolveTurn(ctx, s, {}).state;
  return s;
};

describe("the turn cap as a game setting", () => {
  it("not set, a game follows the rules' cap (60) and its settings say nothing about it", () => {
    const ctx = ctxWith();
    const s = lineGame(ctx);
    expect("turnCap" in s.settings).toBe(false);
    expect(hardCap(ctx.rules, s.settings)).toBe(60);
    const end = play(ctx, s, 100);
    expect(end).toMatchObject({ turn: 60, endReason: "turnCap" });
  });

  it("null, a game runs past turn 60 with no end; a number, it stops there", () => {
    const ctx = ctxWith();
    const free = play(ctx, lineGame(ctx, { turnCap: null }), 75);
    expect(free.winner).toBeNull();
    expect(free.turn).toBe(76);
    expect(play(ctx, lineGame(ctx, { turnCap: 7 }), 100)).toMatchObject({ turn: 7, endReason: "turnCap" });
    expect(() => lineGame(ctx, { turnCap: 0 })).toThrow();
    expect(() => lineGame(ctx, { turnCap: 2.5 })).toThrow();
  });

  it("the cap changes nothing else: the same game, turn by turn, with or without one", () => {
    const ctx = ctxWith();
    let a = lineGame(ctx, { luck: 0.3 }), b = lineGame(ctx, { luck: 0.3, turnCap: null });
    for (let i = 0; i < 20; i++) {
      const orders = { p1: [mv(a.players[0]!.capital, a.players[0]!.capital === "a" ? "b" : "d", 1)] };
      a = resolveTurn(ctx, a, orders).state;
      b = resolveTurn(ctx, b, orders).state;
      expect({ ...b, settings: a.settings }).toEqual(a);
    }
  });

  it("set while a game goes on (only bots left online), it stops there; a Conquest's own limit still comes first", () => {
    const ctx = ctxWith();
    const s = play(ctx, lineGame(ctx, { turnCap: null }), 64);
    expect(play(ctx, withTurnCap(s, s.turn + 5), 100)).toMatchObject({ turn: 70, endReason: "turnCap" });
    expect(play(ctx, lineGame(ctx, { mode: "conquest", turnCap: null }), 100)).toMatchObject({ turn: 20, endReason: "turnLimit" });
  });
});

describe("ending by agreement", () => {
  it("ends on score as the board stands, on the last turn played; a tie is a draw; a finished game stays as it is", () => {
    const ctx = ctxWith();
    const s = play(ctx, lineGame(ctx), 4);
    board(s, { a: ["p1", 3], b: ["p1", 1], c: ["p1", 1], e: ["p2", 30] });
    for (const p of s.players) p.gold = 0;
    const before = JSON.stringify(s);
    const end = endByAgreement(ctx, s);
    expect(JSON.stringify(s)).toBe(before);
    expect(end).toMatchObject({ winner: "p1", endReason: "agreed", turn: 4 });
    expect(endByAgreement(ctx, end)).toBe(end);
    // Everyone sees how it ended and the scores it went by; nobody does while it goes on.
    const view = viewFor(ctx, end, "p2");
    expect(view.endReason).toBe("agreed");
    expect(view.scores).toEqual({ p1: scoreFor(ctx, s, "p1"), p2: scoreFor(ctx, s, "p2") });
    expect(view.scores!.p1).toBeGreaterThan(view.scores!.p2!);
    const during = viewFor(ctx, s, "p2");
    expect("endReason" in during || "scores" in during).toBe(false);
    board(s, { a: ["p1", 3], e: ["p2", 30] });
    expect(endByAgreement(ctx, s).winner).toBe("draw");
  });

  it("a House knocked out can't win it, whatever its gold", () => {
    const ctx = ctxWith();
    const s = lineGame(ctx);
    board(s, { a: ["p1", 3] });
    s.players.find((p) => p.id === "p2")!.eliminatedTurn = 1;
    s.players.find((p) => p.id === "p2")!.gold = 9999;
    const end = endByAgreement(ctx, s);
    expect(end.winner).toBe("p1");
    expect(viewFor(ctx, end, "p1").scores).not.toHaveProperty("p2");
  });

  it("a save plays back to the same end: agreed, or stopped by a cap that came back", () => {
    const ctx = ctxWith();
    const setup: NewGameOptions = { gameId: "g", seed: "back", players: [{ id: "p1", name: "One" }, { id: "p2", name: "Two" }], settings: { turnCap: null, luck: 0.3 } };
    const run = (turns: number, capAt?: number) => {
      let s = createGame(ctx, setup);
      const played: OrdersByPlayer[] = [];
      let capped: { turn: number; cap: number } | undefined;
      while (!s.winner && played.length < turns) {
        const orders = { p1: [mv(s.players[0]!.capital, "c", 1)] };
        s = resolveTurn(ctx, s, orders).state;
        played.push(orders);
        if (s.turn === capAt) (capped = { turn: s.turn, cap: s.turn + 3 }), (s = withTurnCap(s, capped.cap));
      }
      return { s, history: { setup, rules: ctx.rules, turns: played, ...(capped ? { capped } : {}) } };
    };
    const a = run(6);
    const end = endByAgreement(ctx, a.s);
    const read = readSave(JSON.parse(JSON.stringify(makeSave(ctx, end, "p1", 0, { history: { ...a.history, agreed: true } }))));
    if (!read.ok) throw new Error(read.why);
    expect(replaySavedGame(ctx, read.save.history!, stateFingerprint(end))).toMatchObject({ matches: true, state: { endReason: "agreed", turn: 6 } });
    const b = run(99, 5);
    expect(b.s).toMatchObject({ endReason: "turnCap", turn: 8 });
    expect(replaySavedGame(ctx, b.history, stateFingerprint(b.s)).matches).toBe(true);
    // (Capped as planning began, saved before another turn was played.)
    const c = run(4, 5);
    expect(replaySavedGame(ctx, c.history, stateFingerprint(c.s)).matches).toBe(true);
  });
});
