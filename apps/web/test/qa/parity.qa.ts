/**
 * QA round 2, Part 2: do the two ways of running a game agree?
 * Single player (`LocalGame` as the page's worker runs it) and an online table (`RoomCore` in-process, one person and
 * the same bots) on the same seed, the same game id (the Captains roll their dice on it), the same settings and the same orders each turn: the engine's state must be the
 * same turn after turn, once the parts that differ on purpose are set aside (the person's id, "you" against "p1"; the
 * name; the game's id; the timer the engine only stores).
 */
import { describe, expect, it } from "vitest";
import { maps } from "@conquerra/content/maps";
import { indexMap, stateFingerprint, type GameState, type Order } from "@conquerra/engine";
import { LocalGame } from "../../src/host/localGame";
import type { LobbySettings, RoomBody } from "../../src/host/protocol";
import { hostSeat, NATE, testRoom } from "../roomHelpers";

/** The state with what differs on purpose put the same way on both sides. */
function norm(s: GameState, personId: string): string {
  // (An online table has no turn cap since the loop's F1; everything else is the same.)
  const txt = JSON.stringify({ ...s, gameId: "g", settings: { ...s.settings, turnTimerSeconds: 0, turnCap: undefined } }).split(`"${personId}"`).join('"P"');
  const o = JSON.parse(txt) as GameState;
  for (const p of o.players) if (p.id === "P") (p as { name: string }).name = "person";
  return JSON.stringify(o);
}

/** The first field where two JSON texts differ, for the log. */
function firstDiff(a: string, b: string): string {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return `at ${i}: …${a.slice(Math.max(0, i - 120), i + 80)}…\n   vs …${b.slice(Math.max(0, i - 120), i + 80)}…`;
}

const cases: { name: string; lobby: LobbySettings; turns: number; orders: "none" | "attack" }[] = [
  { name: "Embervale, 3 Marshals, fog, no orders from the person", lobby: { mapId: "embervale", bots: 3, botLevel: "marshal", luck: 0.3, fog: true, mode: "classic", turnSeconds: 300, house: 0, leaderName: "Lord Ash" }, turns: 12, orders: "none" },
  { name: "Wyrmland, 4 Captains, blackout, the person attacks", lobby: { mapId: "wyrmland", bots: 4, botLevel: "captain", luck: 0.3, fog: "blackout", mode: "classic", turnSeconds: 300, house: 0, leaderName: "Lord Ash" }, turns: 12, orders: "attack" },
  { name: "Rootholm, 9 mixed bots, no fog, the person attacks, 25 turns", lobby: { mapId: "rootholm", bots: 9, botLevel: "mixed", luck: 0.5, fog: false, mode: "classic", turnSeconds: 300, house: 0, leaderName: "Lord Ash" }, turns: 25, orders: "attack" },
];

describe("P2a. single player against the room", () => {
  for (const c of cases)
    it(c.name, async () => {
      const seed = `parity-${c.lobby.mapId}`;
      let now = 1_000_000;
      const single = new LocalGame(maps[c.lobby.mapId]!, c.lobby, seed, () => now, { council: false });
      const t = testRoom();
      await t.room.createTable({ gameId: `local-${seed.slice(0, 8)}`, code: "parparparp", settings: c.lobby, seed, host: { ...hostSeat(NATE, 0) } });
      await t.act(NATE, { do: "start", withBots: true });
      await t.askAs(NATE, { type: "hello" });
      const room = () => t.room.table!.fullState;
      // (The person is the seat that isn't a bot: bots are bot1, bot2… in both hosts.)
      const pid = room().players.find((p) => !p.id.startsWith("bot"))!.id;
      const diffs: string[] = [];
      let compared = 0;
      const a0 = norm(single.fullState, "you"), b0 = norm(room(), pid);
      if (a0 !== b0) diffs.push(`the start: ${firstDiff(a0, b0)}`);
      for (let turn = 1; turn <= c.turns && !single.over && !diffs.length; turn++) {
        // The same orders for the person on both sides: none, or every army of 3+ attacks its weakest neighbour.
        const s = single.fullState;
        const orders: Order[] = [];
        if (c.orders === "attack") {
          const map = maps[c.lobby.mapId]!;
          const idx = indexMap(map);
          for (const tr of map.territories) {
            const here = s.territories[tr.id]!;
            if (here.owner !== "you" || here.troops < 3) continue;
            const to = (idx.neighbors.get(tr.id) ?? []).filter((n) => s.territories[n]!.owner !== "you").sort((a, b) => s.territories[a]!.troops - s.territories[b]!.troops)[0];
            if (to) orders.push({ id: `a${turn}-${tr.id}`, kind: "move", from: tr.id, to, troops: "all" } as Order);
          }
        }
        if (single.isOut("you")) break;
        single.lockIn(orders, turn);
        await t.askAs(NATE, { type: "lockIn", orders, turn } as RoomBody);
        compared = turn;
        now += 1000;
        const a = norm(single.fullState, "you");
        const b = norm(room(), pid);
        if (a !== b) {
          diffs.push(`turn ${turn}: ${firstDiff(a, b)}`);
          // Whose orders differed that turn (each side's history of the orders the engine played).
          const hs = (single as unknown as { history: { turns: Record<string, Order[]>[] } }).history.turns.at(-1)!;
          const hr = (t.room as unknown as { game: { history: { turns: Record<string, Order[]>[] } } }).game.history.turns.at(-1)!;
          for (const k of new Set([...Object.keys(hs), ...Object.keys(hr)])) {
            const x = JSON.stringify(hs[k === pid ? "you" : k] ?? null).split('"you"').join('"P"');
            const y = JSON.stringify(hr[k] ?? null).split(`"${pid}"`).join('"P"');
            if (x !== y) console.log(`[P2a] turn ${turn} orders differ for ${k}:\n  single ${x.slice(0, 1500)}\n  room   ${y.slice(0, 1500)}`);
          }
          break;
        }
      }
      console.log(`[P2a] ${c.name}: ${compared} turns compared; ${diffs.length ? `DIFFERENT ${diffs[0]}` : `the same (fingerprint ${stateFingerprint(single.fullState)})`}`);
      expect(diffs).toEqual([]);
    });
});
