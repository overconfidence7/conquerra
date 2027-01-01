import type { Pattern } from "../map/houses";
import { canvas } from "./paint";

/**
 * The colour-blind friendly look (P1; Nate, Dec 29): each House's own pattern, the one on its shield, as a small tile
 * that repeats over its land. Every tile joins up with itself on all four sides. Azure's shield is plain, and so is its
 * land: it's the one without marks.
 */
export const TILE = 64;
/** How wide one tile is on screen (px), at any zoom. */
export const TILE_ON_SCREEN = 26;

type Stroke = { line: [number, number][]; w?: number } | { fill: [number, number][] } | { dot: [number, number, number] };
const box = (x: number, y: number, w: number, h: number): [number, number][] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const S = TILE;

/** What each pattern draws, in a 64 by 64 tile (a line that leaves one side comes back in on the other). */
export const MARKS: Record<Pattern, readonly Stroke[]> = {
  plain: [],
  chevron: [{ line: [[10, 42], [32, 20], [54, 42]] }],
  pale: [{ line: [[32, -8], [32, 72]] }],
  bend: [{ line: [[-16, -16], [80, 80]] }, { line: [[-16, 48], [16, 80]] }, { line: [[48, -16], [80, 16]] }],
  fess: [{ line: [[-8, 32], [72, 32]] }],
  saltire: [{ line: [[18, 18], [46, 46]] }, { line: [[46, 18], [18, 46]] }],
  cross: [{ line: [[32, 14], [32, 50]] }, { line: [[14, 32], [50, 32]] }],
  // (A chief is a band across the top: short bars, staggered like bricks.)
  chief: [{ line: [[4, 16], [30, 16]] }, { line: [[36, 48], [60, 48]] }],
  bordure: [{ line: [[14, 14], [50, 14], [50, 50], [14, 50], [14, 14]] }],
  quarterly: [{ fill: box(0, 0, 32, 32) }, { fill: box(32, 32, 32, 32) }],
  perPale: [{ line: [[22, -8], [22, 72]], w: 6 }, { line: [[40, -8], [40, 72]], w: 6 }],
  perFess: [{ line: [[-8, 22], [72, 22]], w: 6 }, { line: [[-8, 40], [72, 40]], w: 6 }],
  perBend: [{ line: [[80, -16], [-16, 80]] }, { line: [[16, -16], [-16, 16]] }, { line: [[80, 48], [48, 80]] }],
  chequy: [0, 1, 2, 3].flatMap((r) => [0, 1, 2, 3].filter((c) => (r + c) % 2 === 0).map((c) => ({ fill: box(c * 16, r * 16, 16, 16) }))),
  barry: [0, 1, 2].map((i) => ({ line: [[-8, 11 + i * (S / 3)], [72, 11 + i * (S / 3)]] as [number, number][], w: 5 })),
  paly: [0, 1, 2].map((i) => ({ line: [[11 + i * (S / 3), -8], [11 + i * (S / 3), 72]] as [number, number][], w: 5 })),
  lozenge: [{ fill: [[32, 10], [50, 32], [32, 54], [14, 32]] }],
  pile: [{ fill: [[12, 14], [52, 14], [32, 52]] }],
  gyronny: [{ line: [[32, 12], [32, 52]], w: 5 }, { line: [[15, 22], [49, 42]], w: 5 }, { line: [[49, 22], [15, 42]], w: 5 }],
  orle: [{ dot: [32, 32, 15] }],
};

/** The tile: light marks with a dark edge, so they show on any ground and on any House's colour. */
export function landPattern(pattern: Pattern, light: string): HTMLCanvasElement {
  const [c, ctx] = canvas(TILE);
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";
  const pass = (style: string, grow: number) => {
    ctx.strokeStyle = ctx.fillStyle = style;
    for (const m of MARKS[pattern]) {
      ctx.beginPath();
      const pts = "line" in m ? m.line : "fill" in m ? m.fill : null;
      if (pts) pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      else if ("dot" in m) ctx.arc(m.dot[0], m.dot[1], m.dot[2], 0, Math.PI * 2);
      if ("fill" in m) {
        // (Filled marks keep their size: only their edge is darker.)
        ctx.closePath();
        if (grow) (ctx.lineWidth = grow), ctx.stroke();
        else ctx.fill();
      } else {
        ctx.lineWidth = ("line" in m ? (m.w ?? 8) : 7) + grow;
        ctx.stroke();
      }
    }
  };
  pass("rgba(10,16,26,0.75)", 5);
  pass(light, 0);
  return c;
}
