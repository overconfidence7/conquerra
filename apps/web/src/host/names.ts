import { cleanTyped } from "@conquerra/engine/src/text";

/**
 * A display name someone typed (Settings, the table screen; session 27): trimmed, one space between words, no control
 * characters or angle brackets, 24 characters at most. Null: there's no letter in it.
 * QA session 1a (QA1-05, QA1-14): the shared cleaner (`cleanTyped`), so no invisible or direction-flipping characters,
 * full-width letters read as plain ones, and the cut never splits an emoji.
 */
export function cleanName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const name = cleanTyped(v, { max: 24, name: true });
  return /\p{L}/u.test(name) ? name : null;
}

/**
 * The bots' names, in seat order. Also caps how many bots a local game can have. Session 34: ten more, for tables of
 * up to 20 (19 bots and you).
 */
export const BOT_NAMES = ["Lady Morwen", "Baron Krell", "Queen Isolde", "Warlord Rusk", "Duke Varric", "Countess Ylva", "Lord Abern", "the Grey Margrave", "Thane Oskar", "Count Edrin", "Lady Seren", "Jarl Haakon", "the Old Prior", "Duchess Halla", "Lord Tevin", "Baroness Ilse", "the Iron Reeve", "Prince Corvin", "Earl Brannoch"];
