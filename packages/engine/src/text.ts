/**
 * QA session 1a (QA1-05, QA1-14): text a person typed that other people read (names at a table, account names, Leader
 * and Steward names, chat lines, chat group names, deal notes). One cleaner for all of it, so a trick that's closed in
 * one place is closed in every place:
 * - normalised with NFKC (full-width "Ｎａｔｅ" reads "Nate", as it looks);
 * - C0 and C1 control characters removed (U+0000 to 001F, U+007F to 009F; a line break kept only where lines are allowed);
 * - the `\p{Cf}` "format" characters removed: zero-width spaces and joiners, direction overrides and isolates, which
 *   can make one name look like another or flip the rest of a chat line;
 * - for names, `<` and `>` removed too, and spaces squeezed to one;
 * - cut by code point, never in the middle of an emoji (a cut by UTF-16 unit could leave a broken "�").
 * Pure: no DOM, used by the engine, the room and the API alike.
 */

/** What kind of text it is: a name (one line, no angle brackets), one line, or several lines (chat). */
export interface TypedText {
  /** At most this many characters (code points). */
  max: number;
  /** A name: no `<` or `>`, every run of spaces one space. */
  name?: boolean;
  /** Line breaks are kept (at most one empty line in a row); otherwise each becomes a space. */
  lines?: boolean;
}

const C0_C1 = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g;
const FORMAT = /\p{Cf}/gu;

/** Text someone typed, cleaned as above and trimmed. Not a string: "". */
export function cleanTyped(v: unknown, rule: TypedText): string {
  if (typeof v !== "string") return "";
  let s = v.normalize("NFKC").replace(/\r\n?|[\u2028\u2029]/g, "\n").replace(C0_C1, "").replace(FORMAT, "");
  if (rule.name) s = s.replace(/[<>]/g, "");
  s = rule.lines ? s.replace(/\n{3,}/g, "\n\n") : s.replace(/\n/g, " ");
  if (rule.name) s = s.replace(/\s+/g, " ");
  s = s.trim();
  const points = Array.from(s);
  return points.length > rule.max ? points.slice(0, rule.max).join("").trim() : s;
}

/**
 * The form two names are compared in (QA1-05): cleaned, lower case, with no spaces at all. "Nate", "N\u200bate" (with a
 * zero-width space), "Ｎａｔｅ" and "n ate" all come out "nate", so nobody can sit at a table as someone already there.
 */
export function nameKey(v: unknown): string {
  return cleanTyped(v, { max: 1000, name: true }).toLowerCase().replace(/\s/g, "");
}
