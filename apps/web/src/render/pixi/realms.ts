import type { Line } from "@conquerra/content";
import { Container, Graphics, Texture, TilingSprite } from "pixi.js";
import { landPattern, TILE, TILE_ON_SCREEN } from "../../art/landPattern";
import { destroyDeep } from "./destroy";
import { hexNum, type House } from "../../map/houses";
import { dashes } from "../../map/shapes";

/**
 * House borders (docs/06-art-direction.md, "Borders and ownership"):
 *  - each House's coloured band sits inside its own land (masked by its own fill), so where two Houses meet you
 *    see both colours side by side with a thin ink line between, and nothing spills onto water;
 *  - instead of a flat tint, a wash of the House colour fades inward from the border (about 15 map units): the world
 *    layer's display shader paints it (houseTint in shaders.ts), so the House's hue survives any ground;
 *  - selection is a pulsing gold double rule just outside the band;
 *  - with "Colour-blind friendly" on, the House's own pattern repeats over its land, the same size on screen at any zoom
 *    (and on the Tactical map, which has no bands);
 *  - remembered land (in the fog) gets a faint dashed line in the last-seen owner's colour.
 * Built only from territory outlines, so it works unchanged on any map.
 */

const INK = 0x1b1206, GOLD = 0xe3c77e, GOLD_LIGHT = 0xfff1c1;

type Rings = readonly Line[];
const ring = (g: Graphics, r: Line, close = true) => g.poly(r as number[], close);

export interface RealmInput {
  /** What the realm is (its owner and land): a realm whose key hasn't changed keeps its band and mask (session 21). */
  key: string;
  house: House;
  /** The realm's outline (borders with land of other owners, water, mountains). */
  outlines: Line[];
  /** Every territory the House holds (for the mask). */
  territories: Rings[];
}

interface Realm extends RealmInput {
  root: Container;
  band: Graphics;
  mask: Graphics;
  /** The House's pattern over its land (colour-blind friendly). */
  marks: TilingSprite | null;
  /** The zoom its band was last drawn for (0: not yet). */
  drawnPx: number;
}

export class RealmLayer {
  readonly root = new Container();
  private realms: Realm[] = [];
  private ink = new Graphics();
  private remembered = new Graphics();
  private rememberedInput: { house: House; rings: Rings }[] = [];
  private selection = new Container();
  private selRule = new Graphics();
  private selMask = new Graphics();
  private selected: Rings | null = null;

  private tiles = new Map<string, Texture>();
  private bands = true;
  private px = 1;

  constructor(private patterned = false) {
    this.selection.addChild(this.selRule, this.selMask);
    this.selection.setMask({ mask: this.selMask, inverse: true });
    // Its own render group (session 21): the pulse changes its alpha every frame, which would otherwise make Pixi
    // re-upload every sprite of the painted map's layer each frame.
    this.selection.enableRenderGroup();
    this.root.addChild(this.ink, this.remembered, this.selection);
  }

  setRealms(input: RealmInput[]) {
    // A capture changes two realms; the others keep their masks (every territory's outline, slow to rebuild) and bands.
    const keep = new Map(this.realms.map((r) => [r.key, r]));
    const wanted = new Set(input.map((r) => r.key));
    for (const r of this.realms) if (!wanted.has(r.key)) destroyDeep(r.root);
    this.realms = input.map((r) => {
      const old = keep.get(r.key);
      if (old) return { ...old, house: r.house, outlines: r.outlines };
      const root = new Container();
      const band = new Graphics(), mask = new Graphics();
      for (const t of r.territories) {
        ring(mask, t[0]!).fill(0xffffff);
        for (const hole of t.slice(1)) ring(mask, hole).cut();
      }
      const marks = this.marksFor(r);
      band.visible = this.bands;
      if (marks) root.addChild(marks);
      root.addChild(band, mask);
      root.mask = mask;
      return { ...r, root, band, mask, marks, drawnPx: 0 };
    });
    this.realms.forEach((r, i) => this.root.addChildAt(r.root, i));
  }

  /** The pattern over one realm: a repeating picture over its bounds (the realm's mask keeps it on the land). */
  private marksFor(r: RealmInput): TilingSprite | null {
    if (!this.patterned || r.house.pattern === "plain") return null;
    let tile = this.tiles.get(r.house.name);
    if (!tile) this.tiles.set(r.house.name, (tile = Texture.from(landPattern(r.house.pattern, r.house.glow))));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const t of r.territories) {
      const l = t[0]!;
      for (let i = 0; i < l.length; i += 2) {
        x0 = Math.min(x0, l[i]!), x1 = Math.max(x1, l[i]!);
        y0 = Math.min(y0, l[i + 1]!), y1 = Math.max(y1, l[i + 1]!);
      }
    }
    const marks = new TilingSprite({ texture: tile, width: x1 - x0, height: y1 - y0, alpha: 0.6 });
    marks.position.set(x0, y0);
    // (Counted from the map's corner, so the marks stay put when a capture changes the realm's bounds.)
    marks.tilePosition.set(-x0, -y0);
    marks.tileScale.set((TILE_ON_SCREEN * this.px) / TILE);
    return marks;
  }

  /** The zoom changed: the marks keep their size on screen. */
  scaleMarks(px: number) {
    this.px = px;
    for (const r of this.realms) r.marks?.tileScale.set((TILE_ON_SCREEN * px) / TILE);
  }

  setRemembered(list: { house: House; rings: Rings }[]) {
    this.rememberedInput = list;
  }

  setSelected(rings: Rings | null) {
    this.selected = rings;
  }

  /** Redraw the parts measured in screen pixels. `px` = one screen pixel in map units. */
  draw(px: number) {
    for (const r of this.realms) {
      if (r.drawnPx === px) continue;
      r.drawnPx = px;
      const col = hexNum(r.house.color), glow = hexNum(r.house.glow);
      const b = r.band;
      b.clear();
      for (const l of r.outlines) {
        // Centred strokes; the mask keeps the inner half. So: a soft glow 7px in, a solid band 4px in.
        ring(b, l, false).stroke({ width: 14 * px, color: glow, alpha: 0.3, join: "round", cap: "round" });
        ring(b, l, false).stroke({ width: 8 * px, color: col, alpha: 0.95, join: "round", cap: "round" });
        ring(b, l, false).stroke({ width: 3 * px, color: glow, alpha: 0.85, join: "round", cap: "round" });
      }
    }
    // A thin ink line on every realm edge: between two Houses it separates the colours.
    const k = this.ink;
    k.clear();
    for (const r of this.realms) for (const l of r.outlines) ring(k, l, false).stroke({ width: 1.3 * px, color: INK, alpha: 0.8, join: "round", cap: "round" });

    const m = this.remembered;
    m.clear();
    for (const { house, rings } of this.rememberedInput)
      for (const r of rings)
        for (const d of dashes(r as number[], 7 * px, 5 * px, true)) m.poly(d, false).stroke({ width: 1.8 * px, color: hexNum(house.glow), alpha: 0.75, cap: "round" });

    const s = this.selRule, sm = this.selMask;
    s.clear();
    sm.clear();
    if (this.selected) {
      for (const r of this.selected) {
        ring(sm, r).fill(0xffffff);
        // Centred strokes with the inside masked away: gold 0-2px out, a dark gap, gold again 4-6px out.
        ring(s, r).stroke({ width: 12 * px, color: GOLD, alpha: 1, join: "round" });
        ring(s, r).stroke({ width: 8 * px, color: INK, alpha: 0.85, join: "round" });
        ring(s, r).stroke({ width: 4 * px, color: GOLD_LIGHT, alpha: 1, join: "round" });
      }
    }
  }

  /** The selection pulses gently. */
  tick(seconds: number) {
    this.selection.alpha = 0.72 + 0.28 * Math.sin(seconds * 3.4);
  }

  /** The Tactical map draws its own flat land and borders: only the marks stay. */
  set visible(v: boolean) {
    this.bands = v;
    this.ink.visible = this.remembered.visible = this.selection.visible = v;
    for (const r of this.realms) r.band.visible = v;
    this.root.visible = v || this.patterned;
  }

  destroy() {
    destroyDeep(this.root);
    for (const t of this.tiles.values()) t.destroy(true);
  }
}
