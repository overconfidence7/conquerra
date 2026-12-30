/**
 * QA session 1a: the order cleaner never drops (or changes) an order the game itself writes. 50 bot games: every
 * order every seat played (Recruits, Captains, Marshals, their deals and deals broken, the Fallen's world events,
 * Spoils), and every order your own side writes (your Leaders' plans, a Captain's suggestion, "my leaders run my House"),
 * each through `cleanOrder`, which must give it back exactly as it was.
 */
import { describe, expect, it } from "vitest";
import { leadersRunHouse, freshMemory } from "@conquerra/bots";
import { maps } from "@conquerra/content/maps";
import { cleanOrder, type CleanContext, type Order } from "@conquerra/engine";
import { HUMAN_ID, LocalGame } from "../src/host/localGame";
import type { BotChoice, LobbySettings } from "../src/host/protocol";

const MAPS = ["embervale", "twin-realms", "moon-coast", "wyrmland", "crownlands"];
const LEVELS: BotChoice[] = ["mixed", "marshal", "captain", "recruit", "mixed"];
const GAMES = 50;
const MAX_TURNS = 30;

describe("50 bot games' orders through the cleaner", () => {
  it("not one is dropped or changed, of any kind", async () => {
    const kinds = new Map<string, number>();
    const problems: string[] = [];
    let checked = 0;
    const check = (ctx: CleanContext, o: Order, where: string) => {
      checked++;
      kinds.set(o.kind, (kinds.get(o.kind) ?? 0) + 1);
      const out = cleanOrder(o, ctx);
      if (JSON.stringify(out) !== JSON.stringify(JSON.parse(JSON.stringify(o)))) problems.push(`${where}: ${JSON.stringify(o).slice(0, 300)} -> ${JSON.stringify(out)?.slice(0, 300)}`);
    };
    for (let i = 0; i < GAMES; i++) {
      // (A breath between games: vitest gives up on a worker that says nothing for a minute.)
      await new Promise((r) => setTimeout(r, 0));
      const mapId = MAPS[i % MAPS.length]!;
      const settings: LobbySettings = { mapId, bots: Math.min(5, maps[mapId]!.maxPlayers - 1), botLevel: LEVELS[Math.floor(i / MAPS.length) % LEVELS.length]!, luck: 0.3, fog: true, mode: "classic", turnSeconds: null, diplomacy: true, fate: true };
      const g = new LocalGame(maps[mapId]!, settings, `clean-${i}`, () => 0, { council: false });
      const ctx: CleanContext = { ...g.ctx, players: g.fullState.players.map((p) => p.id) };
      let update = g.update();
      for (let turn = 0; turn < MAX_TURNS && !g.over; turn++) {
        if (g.isOut(HUMAN_ID)) {
          update = g.watchNext([]);
          continue;
        }
        // Your side: your Leaders' plan with a Captain's suggestion (as the page puts them in your queue), or (every
        // third game) your leaders running your House for you.
        const mine = i % 3 === 2 ? leadersRunHouse(g.ctx, g.viewOf(HUMAN_ID), freshMemory()).orders : [...update.generalOrders, ...g.suggest()];
        for (const o of mine) check(ctx, o, `game ${i} turn ${g.turn} you`);
        update = g.lockIn(mine);
      }
      // Every seat's orders, every turn, as the game recorded them.
      const turns = g.snapshot().history?.turns ?? [];
      turns.forEach((byPlayer, t) => {
        for (const [p, list] of Object.entries(byPlayer)) for (const o of list) check(ctx, o, `game ${i} turn ${t + 1} ${p}`);
      });
    }
    console.log(`[clean-bots] ${checked} orders checked: ${[...kinds].map(([k, n]) => `${k} ${n}`).join(", ")}`);
    expect(problems.slice(0, 10)).toEqual([]);
    // Every kind the bots and Leaders write came through it.
    for (const k of ["recruit", "move", "build", "invest", "hire", "hireSpy", "spy", "instruct", "budget", "worldEvent", "spoils", "propose", "answer"]) expect(kinds.get(k) ?? 0, k).toBeGreaterThan(0);
  }, 600_000);
});
