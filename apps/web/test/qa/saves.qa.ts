import { readFileSync } from "node:fs";
import { captainBot } from "@conquerra/bots";
import { defaultRules } from "@conquerra/content";
import { maps } from "@conquerra/content/maps";
import { createGame, SAVE_PROBLEMS, type SaveFile } from "@conquerra/engine";
import { describe, expect, it } from "vitest";
import { HostCore } from "../../src/host/hostCore";
import { memorySaveStore } from "../../src/host/saves";
import { hostSeat, KIT, NATE, testRoom } from "../roomHelpers";

/** QA round 3, Part 2: saves, old and damaged; and P4's new layout as a real table is dealt it. */

const PLAIN = new Set<string>([...Object.values(SAVE_PROBLEMS), "This save's map isn't in this version of the game, so it can't be loaded.", "This save's map has changed since it was saved, so it can't be loaded."]);
const fixture = (f: string) => readFileSync(new URL(`../../../../packages/engine/test/fixtures/${f}`, import.meta.url), "utf8");
const host = () => new HostCore(memorySaveStore(), async (id) => maps[id]!, () => {}, () => 1_000_000);

/** Plays on: your orders are the Captain's, as the Suggest button gives. Every number you're shown stays a number. */
function playOn(core: HostCore, turns: number) {
  for (let i = 0; i < turns; i++) {
    const g = core.game!;
    if (g.over) return;
    const v = g.viewOf(g.peopleIds[0]!);
    if (v.players.find((p) => p.id === v.me.id)?.eliminatedTurn !== null) return;
    const u = core.lockIn(captainBot.plan(g.ctx, v), v.turn);
    if (!Number.isFinite(u.view.me.gold) || u.view.me.gold < 0) throw new Error(`gold is ${u.view.me.gold}`);
    for (const [id, t] of Object.entries(u.view.territories)) if (t.detail === "full" && !(Number.isInteger(t.troops) && t.troops >= 0)) throw new Error(`${id} has ${String(t.troops)} troops`);
  }
}

describe("S1. every old save in the repository", () => {
  it.each(["save-v2-session13.json", "save-v2-session14.json", "save-v2-session17.json"])("%s loads from a file and plays 5 turns", async (f) => {
    const core = host();
    const before = (await core.load({ file: fixture(f) })).view.turn;
    playOn(core, 5);
    expect(core.game!.turn > before || core.game!.over).toBe(true);
    await core.flush();
  });
});

describe("S2. a save edited by hand or damaged", () => {
  it("2,000 single changes to a real save: refused in a plain sentence, or it loads and plays 2 turns", async () => {
    const made = host();
    await made.start({ mapId: "embervale", bots: 3, botLevel: "captain", luck: 0.3, fog: true, mode: "classic", turnSeconds: null }, "qa3-saves");
    playOn(made, 6);
    const good = JSON.stringify(made.exportSave());
    let r = 7;
    const rnd = (n: number) => (r = (r * 48271) % 2147483647) % n;
    const junk: unknown[] = [null, -5, 1e308, 0.5, "", "nobody", "__proto__", [], {}, true];
    const tally: Record<string, number> = {};
    const eg: Record<string, string> = {};
    for (let i = 0; i < 2000; i++) {
      const save = JSON.parse(good) as Record<string, unknown>;
      // Walk down to a random place in the file (not the map history's orders: the page never plays them).
      let at: Record<string, unknown> = save, path = "";
      let key = ["state", "state", "state", "host", "you", "mapId", "summary", "history"][rnd(8)]!;
      for (;;) {
        path += `/${key}`;
        const next = at[key];
        const keys = typeof next === "object" && next !== null ? Object.keys(next) : [];
        if (!keys.length || rnd(6) === 0) break;
        at = next as Record<string, unknown>;
        key = keys[rnd(keys.length)]!;
      }
      const how = rnd(4) === 0 ? "gone" : JSON.stringify(junk[rnd(junk.length)]);
      if (how === "gone") delete at[key];
      else at[key] = JSON.parse(how) as unknown;
      const core = host();
      let what: string;
      try {
        await core.load({ file: JSON.stringify(save) });
        try {
          playOn(core, 2);
          what = "plays";
        } catch (e) {
          what = `loads, then breaks: ${(e as Error).message.replace(/[a-z]*\d+/g, "N").slice(0, 70)}`;
        }
      } catch (e) {
        const m = (e as Error).message;
        what = PLAIN.has(m) ? "refused plainly" : `refused with a raw error: ${m.replace(/[a-z]*\d+/g, "N").slice(0, 70)}`;
      }
      if (i % 50 === 0) await new Promise((ok) => setTimeout(ok, 0));
      tally[what] = (tally[what] ?? 0) + 1;
      eg[what] ??= `${path} = ${how}`;
    }
    const rows = Object.entries(tally).sort((a, b) => b[1] - a[1]);
    console.log(`[S2]\n${rows.map(([k, n]) => `  ${String(n).padStart(5)}  ${k}   e.g. ${eg[k]}`).join("\n")}`);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    const raw = rows.filter(([k]) => k.startsWith("refused with a raw")).reduce((a, [, n]) => a + n, 0);
    const broke = rows.filter(([k]) => k.startsWith("loads, then")).reduce((a, [, n]) => a + n, 0);
    console.log(`[S2] raw errors ${raw}, broke after loading ${broke}, of 2000`);
  }, 600_000);
});

describe("P4. layout version 4 as a real table is dealt it", () => {
  it.each([["rootholm", 12, "Brightfield"], ["rootholm", 20, "Brightfield"], ["krakenmere", 13, "Rookton"]] as const)("%s with %i: the room's own state has no head start at %s, twelve tables running, and no person sits there", async (mapId, n, spot) => {
    const id = maps[mapId]!.territories.find((t) => t.name === spot)!.id;
    for (let i = 0; i < 12; i++) {
      const t = testRoom();
      await t.room.createTable({ gameId: `p4-${mapId}-${n}-${i}`, code: "p4qa3tab4b", settings: { mapId, bots: n - 1, botLevel: "recruit", luck: 0.3, fog: true, mode: "classic", turnSeconds: 300 }, seed: `p4-qa3-${i}`, host: hostSeat(NATE, 0) });
      await t.act(KIT, { do: "sit", house: 3, leadersRun: true });
      await t.act(NATE, { do: "start", withBots: true });
      const s = t.room.table!.fullState;
      expect(s.players).toHaveLength(n);
      expect(s.players.map((p) => p.capital)).toContain(id);
      expect(s.territories[id]).toMatchObject({ troops: defaultRules.setup.startTroops, building: null, culture: 0 });
      for (const p of t.room.table!.peopleIds) expect(s.players.find((x) => x.id === p)!.capital).not.toBe(id);
    }
    // Someone else on that table still has one: only the three spots changed.
    const g = createGame({ map: maps[mapId]!, rules: defaultRules }, { gameId: "x", seed: "x", players: Array.from({ length: n }, (_, k) => ({ id: `p${k}`, name: `P${k}` })), startBonus: true, layouts: 4 });
    expect(g.players.some((p) => (g.territories[p.capital]!.troops ?? 0) > defaultRules.setup.startTroops)).toBe(true);
  }, 300_000);
});
export type { SaveFile };
