import type { GameContext, PlayerView, TerritoryId } from "@conquerra/engine";
import { territoryCard } from "./card";
import { isUnknown } from "./status";

/**
 * QA session 1b (QA1-20): playing the map from a keyboard. Arrow keys move a focus ring between territories, Enter
 * picks the one in the ring (the same as a tap), Escape clears. Pure, so a test can walk a whole map with it.
 */
export type Arrow = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";
const DIR: Record<Arrow, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
export const isArrow = (k: string): k is Arrow => k in DIR;

const centre = (ctx: GameContext, id: TerritoryId) => ctx.map.geometry?.territories.find((t) => t.id === id)?.label;

/**
 * The territory an arrow key moves to from `from`: the nearest neighbour (by border or sea lane) whose centre lies
 * that way (within 60° of it), else the nearest territory of any kind that way, else none (`from` stays). Land the
 * player has never seen (blackout's cloud) is skipped, as a tap skips it.
 */
export function nextTerritory(ctx: GameContext, view: PlayerView, from: TerritoryId, key: Arrow): TerritoryId {
  const a = centre(ctx, from);
  if (!a) return from;
  const [dx, dy] = DIR[key];
  const score = (id: TerritoryId) => {
    if (id === from || isUnknown(view, id)) return Infinity;
    const b = centre(ctx, id);
    if (!b) return Infinity;
    const vx = b.x - a.x, vy = b.y - a.y;
    const dist = Math.hypot(vx, vy);
    const along = (vx * dx + vy * dy) / (dist || 1);
    // Within 60° of the arrow; straighter ahead counts as nearer.
    if (along < 0.5) return Infinity;
    return dist * (2 - along);
  };
  const best = (ids: Iterable<TerritoryId>) => {
    let pick: TerritoryId | null = null;
    let low = Infinity;
    for (const id of ids) {
      const s = score(id);
      if (s < low || (s === low && pick !== null && id < pick)) (low = s), (pick = id);
    }
    return pick;
  };
  const near = new Set<TerritoryId>();
  for (const b of ctx.map.borders) {
    if (b.a === from) near.add(b.b);
    else if (b.b === from) near.add(b.a);
  }
  return best(near) ?? best(ctx.map.territories.map((t) => t.id)) ?? from;
}

/** Where the ring starts when the map takes the keyboard: the selected territory, else your capital, else the first one. */
export function firstFocus(ctx: GameContext, view: PlayerView, selected: TerritoryId | null): TerritoryId {
  return selected ?? view.me.capital ?? ctx.map.territories.find((t) => !isUnknown(view, t.id))?.id ?? ctx.map.territories[0]!.id;
}

/** What a screen reader hears as the ring lands: the name, who holds it and the troops ("Ashfell. Held by Kit. 12 troops."). */
export function spokenTerritory(ctx: GameContext, view: PlayerView, id: TerritoryId): string {
  const card = territoryCard(ctx, view, id);
  const value = (label: string) => card.lines.find((l) => l.label === label)?.value.replace(/\?$/, "");
  const parts = [card.title, value("Owner"), value("Troops")].filter(Boolean);
  if (card.intel) parts.push(card.intel);
  return parts.map((p) => (/[.!]$/.test(p!) ? p : `${p}.`)).join(" ");
}
