import type { PlayerView } from "@conquerra/engine";

/** At most this many Houses' scores on the line (yours is always there). */
const SHOWN = 5;

/**
 * The end screen's line for a game that ended on points: why it stopped, and the scores it went by, highest first. Null
 * when one House was left standing (the title says it all).
 */
export function endingLine(view: Pick<PlayerView, "endReason" | "scores" | "turn" | "me" | "players">): string | null {
  if (!view.endReason || view.endReason === "lastStanding") return null;
  const why =
    view.endReason === "agreed"
      ? "Everyone still playing agreed to end it here, on points."
      : view.endReason === "turnLimit"
        ? `All ${view.turn} turns are played, so it went to points.`
        : `Turn ${view.turn} was the last this game could run to, so it went to points.`;
  const ranked = Object.entries(view.scores ?? {}).sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return why;
  const shown = ranked.filter(([id], i) => i < SHOWN || id === view.me.id);
  const name = (id: string) => (id === view.me.id ? "you" : (view.players.find((p) => p.id === id)?.name ?? id));
  const more = ranked.length - shown.length;
  return `${why} The scores: ${shown.map(([id, n]) => `${name(id)} ${n}`).join(", ")}${more ? `, and ${more} more` : ""}.`;
}
