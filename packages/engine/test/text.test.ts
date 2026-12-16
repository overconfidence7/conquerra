/**
 * QA session 1a (QA1-05, QA1-14): the shared cleaner for text a person types. Each trick from QA round 1's C4, and the
 * name rule's comparison.
 */
import { describe, expect, it } from "vitest";
import { defaultRules } from "@conquerra/content";
import { cleanName, cleanTyped, nameKey } from "../src";

const NAME = { max: 24, name: true } as const;

describe("cleanTyped (QA session 1a)", () => {
  it("takes out zero-width characters, direction overrides and isolates (the Cf category)", () => {
    expect(cleanTyped("N\u200bate", NAME)).toBe("Nate");
    expect(cleanTyped("Nate\u202eetan", NAME)).toBe("Nateetan");
    expect(cleanTyped("\u2066Nate\u2069", NAME)).toBe("Nate");
    expect(cleanTyped("Na\u200dte\ufeff", NAME)).toBe("Nate");
    expect(cleanTyped("\u00adNate", NAME)).toBe("Nate");
  });

  it("takes out C0 and C1 control characters, and angle brackets in a name", () => {
    expect(cleanTyped("Nate\u0000", NAME)).toBe("Nate");
    expect(cleanTyped("Na\u0085te\u009f", NAME)).toBe("Nate");
    expect(cleanTyped("<img src=x onerror=alert(1)>", { max: 40, name: true })).toBe("img src=x onerror=alert(1)");
    // (Chat keeps angle brackets: it's shown as text, and people write "<3".)
    expect(cleanTyped("I <3 this map", { max: 300, lines: true })).toBe("I <3 this map");
  });

  it("normalises with NFKC: full-width letters read as the plain ones they look like", () => {
    expect(cleanTyped("Ｎａｔｅ", NAME)).toBe("Nate");
  });

  it("a name is one line with single spaces; chat keeps its lines, at most one empty one in a row", () => {
    expect(cleanTyped("  Lord \n\n  Ash  ", NAME)).toBe("Lord Ash");
    expect(cleanTyped("one\r\ntwo\n\n\n\nthree\u2028four", { max: 300, lines: true })).toBe("one\ntwo\n\nthree\nfour");
  });

  it("cuts by code point, never in the middle of an emoji (QA1-14)", () => {
    const smiles = "\u{1F600}".repeat(200);
    const cut = cleanTyped(smiles, NAME);
    expect(Array.from(cut)).toHaveLength(24);
    expect(cut).toBe("\u{1F600}".repeat(24));
    expect(cut).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/);
    expect(cleanTyped("x" + smiles, { max: 300, lines: true }).length).toBe(1 + 2 * 200);
    expect(Array.from(cleanTyped("a".repeat(23) + "\u{1F600}\u{1F600}", NAME))).toHaveLength(24);
  });

  it("anything that isn't a string is empty", () => {
    for (const v of [undefined, null, 5, {}, ["Nate"]]) expect(cleanTyped(v, NAME)).toBe("");
  });

  it("nameKey: the same name, whatever its case, spaces or disguise", () => {
    const key = nameKey("Nate");
    for (const v of ["nate", "N\u200bate", "Ｎａｔｅ", " n a t e ", "\u2066NATE\u2069"]) expect(nameKey(v)).toBe(key);
    expect(nameKey("Kit")).not.toBe(key);
  });

  it("the engine's Leader and Steward names go through it too", () => {
    expect(cleanName(defaultRules, "Lord\u200b Ash\u202e")).toBe("Lord Ash");
    expect(cleanName(defaultRules, "<b>Ash</b>")).toBe("bAsh/b");
    expect(cleanName(defaultRules, "\u200b\u200b")).toBeNull();
    expect(cleanName(defaultRules, "  Lord Ash  ")).toBe("Lord Ash");
  });
});
