import { BigPool, Container, Graphics, GraphicsContextRenderData, Sprite, Texture, type GraphicsContext } from "pixi.js";
import { describe, expect, it } from "vitest";
import { NEUTRAL_HOUSE } from "../src/map/houses";
import { destroyDeep, KEEP_BUFFERS, letBigBuffersGo } from "../src/render/pixi/destroy";
import { RealmLayer, type RealmInput } from "../src/render/pixi/realms";

/** Every shape's drawing context in a container, however deep. */
function contexts(c: Container): GraphicsContext[] {
  return [...(c instanceof Graphics ? [c.context] : []), ...c.children.flatMap((k) => contexts(k as Container))];
}

const square = (x: number): number[] => [x, 0, x + 10, 0, x + 10, 10, x, 10];
const realm = (owner: string, xs: number[]): RealmInput => ({ key: `${owner}:${xs.join(",")}`, house: NEUTRAL_HOUSE, outlines: xs.map(square), territories: xs.map((x) => [square(x)]) });

describe("the map gives back the memory of what it takes down (QA2-02)", () => {
  it("frees every shape's drawing data, at any depth, and leaves shared textures alone", () => {
    const texture = new Texture({ source: Texture.WHITE.source });
    const root = new Container(), inner = new Container();
    root.addChild(new Graphics().rect(0, 0, 5, 5).fill(0xffffff), inner);
    inner.addChild(new Graphics().circle(0, 0, 5).stroke({ width: 2, color: 0 }), new Sprite(texture));
    const held = contexts(root);
    expect(held).toHaveLength(2);
    destroyDeep(root);
    expect(held.every((c) => c.destroyed)).toBe(true);
    expect(texture.destroyed).toBeFalsy();
    // Taking something down twice is harmless (a throw would stop the rest of the map's teardown).
    const g = new Graphics();
    destroyDeep(g);
    expect(() => destroyDeep(g)).not.toThrow();
  });

  it("a capture frees the two Houses' old borders and masks, and keeps everyone else's", () => {
    const layer = new RealmLayer();
    layer.setRealms([realm("a", [0, 10]), realm("b", [20, 30]), realm("c", [40])]);
    layer.draw(1);
    const before = contexts(layer.root);
    // House a takes a territory from b.
    layer.setRealms([realm("a", [0, 10, 20]), realm("b", [30]), realm("c", [40])]);
    layer.draw(1);
    // Two shapes each: the band and the mask.
    expect(before.filter((c) => c.destroyed)).toHaveLength(4);
    const now = contexts(layer.root);
    expect(now).toHaveLength(before.length);
    expect(now.some((c) => c.destroyed)).toBe(false);
  });

  it("the buffers of a big shape aren't handed on to small ones; small ones are reused", () => {
    letBigBuffersGo();
    letBigBuffersGo();
    const pool = BigPool.getPool(GraphicsContextRenderData);
    // (A stand-in: a real one needs a browser's canvas to make its shader.)
    const data = (bytes: number) => {
      const d = { letGo: false, batcher: { attributeBuffer: { size: bytes }, indexBuffer: { byteLength: 12 } }, init() {}, destroy: () => void (d.letGo = true) };
      return d;
    };
    const small = data(1000), big = data(KEEP_BUFFERS);
    const free = pool.totalFree;
    pool.return(big as never);
    expect(big.letGo).toBe(true);
    expect(pool.totalFree).toBe(free);
    pool.return(small as never);
    expect(small.letGo).toBe(false);
    expect(pool.get({ maxTextures: 16 })).toBe(small);
  });
});
