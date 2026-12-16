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
