/**
 * QA session 1b: the page-side fixes that have logic under them. The top bar's fit, the one-tap seal and keyboard play
 * are checked in headless Chrome (`qa/qa1b/*.mjs`); here, what a save keeps and what the page is told.
 */
import { maps } from "@conquerra/content/maps";
import { recruitBot } from "@conquerra/bots";
import { readSave, stateFingerprint } from "@conquerra/engine";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LocalGame } from "../src/host/localGame";
import type { LobbySettings } from "../src/host/protocol";
import { firstFocus, nextTerritory, spokenTerritory } from "../src/map/mapKeys";

const settings: LobbySettings = { mapId: "embervale", bots: 2, botLevel: "captain", luck: 0.3, fog: true, mode: "classic", turnSeconds: null };
const map = maps[settings.mapId]!;
const play = (g: LocalGame, turns: number) => {
  let u = g.update();
  for (let i = 0; i < turns && !u.view.winner; i++) u = g.lockIn(recruitBot.plan(g.ctx, u.view));
  return u;
};

describe("QA1-26: Continue after a reload in the middle of a replay", () => {
  it("a single-player save keeps the last turn's replay as you saw it, and Continue hands it to the page (not marked to play: the page knows if you saw it)", () => {
    const g = new LocalGame(map, settings, "qa1b-last");
    const u = play(g, 3);
    const read = readSave(JSON.parse(JSON.stringify(g.snapshot())));
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const back = LocalGame.restore(map, read.save).start();
    expect(back.replay).toBeDefined();
    expect(back.replay!.play).toBe(false);
    expect(back.replay!.report.turn).toBe(u.view.turn - 1);
    // The very report the turn produced, and the view you planned it from.
    expect(back.replay!.report).toEqual(u.report);
    expect(back.replay!.before.turn).toBe(u.view.turn - 1);
    expect(back.replay!.before.me.id).toBe(u.view.me.id);
  });

  it("a brand-new game has no replay to offer, and an older save without one carries on as before", () => {
    const g = new LocalGame(map, settings, "qa1b-new");
    expect(g.start().replay).toBeUndefined();
    play(g, 2);
    const save = JSON.parse(JSON.stringify(g.snapshot()));
    delete save.host.last;
    const read = readSave(save);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const back = LocalGame.restore(map, read.save);
    expect(back.start().replay).toBeUndefined();
    // And it plays on exactly as the game it came from.
    const a = play(back, 3);
    const b = play(g, 3);
    expect(a.view).toEqual(b.view);
    expect(stateFingerprint(back.snapshot().state)).toBe(stateFingerprint(g.snapshot().state));
  });
});

describe("QA1-20's markup and QA1-09's bar, in the source", () => {
  const src = (p: string) => readFileSync(join(__dirname, "../src", p), "utf8");
  it("the rolling number carries its value as hidden text, not an aria-label on a plain span", () => {
    expect(src("ui/Rolling.tsx")).not.toMatch(/className="rolling" aria-label/);
    expect(src("ui/Rolling.tsx")).toContain('className="sr-only"');
  });
  it("the round buttons are named by their own words (no aria-label that hides the count)", () => {
    expect(src("ui/ActionBar.tsx")).not.toMatch(/aria-label=\{count/);
  });
  it("one main landmark around the screens", () => {
    expect(src("main.tsx").match(/<main>/g)?.length).toBe(1);
  });
  it("on a phone, chat and Settings fold into one button below 380 px, and the bar's buttons never shrink", () => {
    const css = src("ui/topbar.css");
    expect(css).toMatch(/max-width: 379\.98px[\s\S]*\.settings-btn \{ display: none; \}[\s\S]*\.bar-menu-wrap \{ display: inline-flex; \}/);
    expect(css).toMatch(/\.topbar \.icon-btn, \.game\.phone \.topbar \.chat-btn \{ flex: none; \}/);
  });
});

describe("QA1-20: the map by keyboard (the logic under the arrow keys)", () => {
  const g = new LocalGame(maps.wyrmland!, { ...settings, mapId: "wyrmland", bots: 5 }, "qa1b-keys");
  const ctx = g.ctx;
  const view = g.update().view;
  const at = (id: string) => ctx.map.geometry!.territories.find((t) => t.id === id)!.label;
  const keys = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"] as const;

  it("each arrow moves to a territory that lies that way (or stays put at the map's edge), neighbours first", () => {
    let moved = 0;
    for (const t of ctx.map.territories) {
      const a = at(t.id);
      const near = new Set(ctx.map.borders.flatMap((b) => (b.a === t.id ? [b.b] : b.b === t.id ? [b.a] : [])));
      for (const k of keys) {
        const n = nextTerritory(ctx, view, t.id, k);
        if (n === t.id) continue;
        moved++;
        const b = at(n);
        const [dx, dy] = k === "ArrowUp" ? [0, -1] : k === "ArrowDown" ? [0, 1] : k === "ArrowLeft" ? [-1, 0] : [1, 0];
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        expect(((b.x - a.x) * dx + (b.y - a.y) * dy) / d).toBeGreaterThanOrEqual(0.5);
        // A neighbour that way is always preferred to a stranger.
        const neighbourThatWay = [...near].some((m) => {
          const c = at(m);
          const dm = Math.hypot(c.x - a.x, c.y - a.y);
          return ((c.x - a.x) * dx + (c.y - a.y) * dy) / dm >= 0.5;
        });
        if (neighbourThatWay) expect(near.has(n)).toBe(true);
      }
    }
    expect(moved).toBeGreaterThan(ctx.map.territories.length * 2);
  });

  it("every territory can be reached from your capital with the arrow keys alone", () => {
    const seen = new Set([firstFocus(ctx, view, null)]);
    const todo = [...seen];
    while (todo.length) {
      const t = todo.pop()!;
      for (const k of keys) {
        const n = nextTerritory(ctx, view, t, k);
        if (!seen.has(n)) seen.add(n), todo.push(n);
      }
    }
    expect(seen.size).toBe(ctx.map.territories.length);
  });

  it("the ring starts on the selection, else your capital", () => {
    expect(firstFocus(ctx, view, null)).toBe(view.me.capital);
    expect(firstFocus(ctx, view, ctx.map.territories[3]!.id)).toBe(ctx.map.territories[3]!.id);
  });

  it("a screen reader hears the name, who holds it and the troops, in the voice guide's plain words", () => {
    const line = spokenTerritory(ctx, view, view.me.capital);
    const name = ctx.map.territories.find((t) => t.id === view.me.capital)!.name;
    expect(line).toMatch(new RegExp(`^${name}\\. Yours\\. \\d+ troops?\\.$`));
    // Fogged land: what was last seen, and when (or "Unexplored").
    const fogged = ctx.map.territories.find((t) => view.territories[t.id]!.detail === "fogged")!;
    expect(spokenTerritory(ctx, view, fogged.id)).toMatch(/\.( Seen .*| Unexplored)\.$/);
    for (const t of ctx.map.territories) expect(spokenTerritory(ctx, view, t.id)).not.toMatch(/[;—–]| - /);
  });
});
