import { afterEach, describe, expect, it } from "vitest";
import { MARKS, TILE } from "../src/art/landPattern";
import { FRIENDLY, friendlyHouse, useHouseLook } from "../src/map/houseLook";
import { houseOf, HOUSES, NEUTRAL_HOUSE } from "../src/map/houses";

/** P1 (QA2-04; Nate, Dec 29): "Colour-blind friendly" in Settings. The normal look never changes. */

const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c: number) => Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
// Machado, Oliveira and Fernandes (2009) at full strength, and Viénot, Brettel and Mollon (1999) for the two common kinds
// (the same as qa/round-2/house-colours.mjs, which found the problem).
const KINDS: Record<string, number[][] | null> = {
  normal: null,
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
  protanopiaV: [[0.11238, 0.88762, 0], [0.11238, 0.88762, 0], [0.00401, -0.00401, 1]],
  deuteranopiaV: [[0.29275, 0.70725, 0], [0.29275, 0.70725, 0], [-0.02234, 0.02234, 1]],
};
const lab = (hex: string, m: number[][] | null) => {
  const lin = [1, 3, 5].map((i) => toLin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const [r, g, b] = (m ? m.map((row) => row[0]! * lin[0]! + row[1]! * lin[1]! + row[2]! * lin[2]!) : lin).map((c) => toLin(toSrgb(Math.max(0, c)))) as [number, number, number];
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (841 / 108) * t + 4 / 29);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)] as const;
};
const de2000 = ([L1, a1, b1]: readonly [number, number, number], [L2, a2, b2]: readonly [number, number, number]) => {
  const rad = Math.PI / 180, Cb = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2, G = 0.5 * (1 - Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)));
  const a1p = a1 * (1 + G), a2p = a2 * (1 + G), C1 = Math.hypot(a1p, b1), C2 = Math.hypot(a2p, b2);
  const hue = (x: number, y: number) => ((Math.atan2(y, x) / rad) + 360) % 360;
  const h1 = hue(a1p, b1), h2 = hue(a2p, b2);
  let dh = h2 - h1;
  if (C1 * C2 === 0) dh = 0;
  else if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360;
  const dH = 2 * Math.sqrt(C1 * C2) * Math.sin((dh * rad) / 2), Lb = (L1 + L2) / 2, Cp = (C1 + C2) / 2;
  let hb = h1 + h2;
  if (C1 * C2 !== 0) hb = (Math.abs(h1 - h2) > 180 ? (hb < 360 ? hb + 360 : hb - 360) : hb) / 2;
  const T = 1 - 0.17 * Math.cos((hb - 30) * rad) + 0.24 * Math.cos(2 * hb * rad) + 0.32 * Math.cos((3 * hb + 6) * rad) - 0.2 * Math.cos((4 * hb - 63) * rad);
  const RC = 2 * Math.sqrt(Cp ** 7 / (Cp ** 7 + 25 ** 7)), SL = 1 + (0.015 * (Lb - 50) ** 2) / Math.sqrt(20 + (Lb - 50) ** 2), SC = 1 + 0.045 * Cp, SH = 1 + 0.015 * Cp * T;
  const RT = -Math.sin(2 * 30 * Math.exp(-(((hb - 275) / 25) ** 2)) * rad) * RC;
  return Math.sqrt(((L2 - L1) / SL) ** 2 + ((C2 - C1) / SC) ** 2 + (dH / SH) ** 2 + RT * ((C2 - C1) / SC) * (dH / SH));
};
const closest = (colours: readonly string[], kind: string) => {
  const labs = colours.map((c) => lab(c, KINDS[kind]!));
  return Math.min(...labs.flatMap((a, i) => labs.slice(i + 1).map((b) => de2000(a, b))));
};

describe("colour-blind friendly (P1)", () => {
  const before = HOUSES.map((h) => ({ ...h }));
  afterEach(() => useHouseLook.getState().set(false));

  it("the problem it answers: in the normal look two of the first five Houses are nearly one colour to the commonest kind", () => {
    expect(closest(before.slice(0, 10).map((h) => h.land), "deuteranopia")).toBeLessThan(3);
  });

  it.each(Object.keys(KINDS))("%s: the first ten are all at least 12.5 apart, all twenty at least 9", (kind) => {
    expect(closest(FRIENDLY.slice(0, 10), kind)).toBeGreaterThan(12.5);
    expect(closest(FRIENDLY, kind)).toBeGreaterThanOrEqual(9);
  });

  it("the switch: everything that draws a House gets the friendly one, and off is exactly the look Nate chose", () => {
    const view = { players: [{ id: "p1", house: 4 }] };
    expect(useHouseLook.getState().on).toBe(false);
    useHouseLook.getState().set(true);
    expect(houseOf(view, "p1")).toEqual(friendlyHouse(4));
    expect(houseOf(view, "p1")).toMatchObject({ name: "Purpure", pattern: "fess", color: FRIENDLY[4], land: FRIENDLY[4] });
    expect(HOUSES).toHaveLength(20);
    expect(houseOf(view, null)).toBe(NEUTRAL_HOUSE);
    useHouseLook.getState().set(true);
    useHouseLook.getState().set(false);
    expect(HOUSES).toEqual(before);
  });

  it("marks for every pattern but plain, each different, and each tile joins up with itself", () => {
    const drawn = HOUSES.map((h) => JSON.stringify(MARKS[h.pattern]));
    expect(new Set(drawn).size).toBe(20);
    for (const h of HOUSES) expect(MARKS[h.pattern].length > 0).toBe(h.pattern !== "plain");
    // A line that runs off one side is matched by the same line a tile further on: at the edge, both sides have it.
    const crossings = (lines: [number, number][][], axis: 0 | 1, at: number) =>
      lines
        .flatMap((l) => l.slice(1).flatMap((p, i) => {
          const q = l[i]!, a = q[axis]!, b = p[axis]!;
          if (a === b || (at - a) * (at - b) > 0) return [];
          return [Math.round(q[axis ? 0 : 1]! + ((at - a) / (b - a)) * (p[axis ? 0 : 1]! - q[axis ? 0 : 1]!))];
        }))
        .filter((v) => v >= 0 && v <= TILE)
        .sort((x, y) => x - y);
    for (const h of HOUSES) {
      const lines = MARKS[h.pattern].flatMap((m) => ("line" in m ? [m.line] : []));
      for (const axis of [0, 1] as const) expect(crossings(lines, axis, 0), `${h.pattern} ${axis}`).toEqual(crossings(lines, axis, TILE));
    }
  });
});
