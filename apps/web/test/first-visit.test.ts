import { ASSET_BY_NAME } from "@conquerra/art";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ArtBook } from "../src/art/book";
import { loadGameMap, MAP_NOT_FETCHED, plainMapError } from "../src/host/gameMaps";
import { missing } from "../src/offline";

const manifest = readFileSync(new URL("../public/art/manifest.json", import.meta.url), "utf8");

/** Answer the art's addresses, and remember which were asked for. */
function serveArt() {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    return new Response(url.endsWith("manifest.json") ? manifest : "x");
  });
  return asked;
}
afterEach(() => vi.unstubAllGlobals());

describe("the first visit downloads only what it needs (QA2-01)", () => {
  it("the menus' art book fetches the list and no pictures", async () => {
    const asked = serveArt();
    const book = await ArtBook.forMenus("/");
    expect(asked).toEqual(["/art/manifest.json"]);
    expect(book.urlOf("emblem")).toBe("/art/emblem.webp");
    expect(book.realNames).toEqual([]);
  });

  it("ten shields asking for the same picture at once fetch it once", async () => {
    const asked = serveArt();
    vi.stubGlobal("createImageBitmap", async () => ({ width: 1, height: 1 }));
    const book = await ArtBook.forMenus("/");
    await Promise.all(Array.from({ length: 10 }, () => book.ensure(["shield-base"], "/")));
    expect(asked.filter((u) => u === "/art/shield-base.webp")).toHaveLength(1);
    expect(book.get("shield-base")?.tintMask).toBeTruthy();
  });

  it("what the lobby fetches ahead for the map has no portraits, scenes, effects or bigger copies", async () => {
    const asked = serveArt();
    await (await ArtBook.forMenus("/")).fetchForMap("/");
    const pictures = asked.slice(1);
    expect(pictures.length).toBeGreaterThan(50);
    expect(pictures.filter((u) => u.includes(".hd."))).toEqual([]);
    const kinds = new Set(pictures.map((u) => ASSET_BY_NAME.get(u.replace(/^\/art\//, "").replace(/(\.tint)?\.webp$/, ""))?.kind));
    for (const k of ["portrait", "vista", "keyart", "fx"]) expect(kinds.has(k as never), k).toBe(false);
  });

  it("nothing is fetched ahead on a slow connection or with the data saver on", async () => {
    const asked = serveArt();
    const book = await ArtBook.forMenus("/");
    for (const connection of [{ saveData: true, effectiveType: "4g" }, { saveData: false, effectiveType: "3g" }]) {
      vi.stubGlobal("navigator", { connection });
      await book.fetchForMap("/");
    }
    expect(asked).toHaveLength(1);
  });

  it("after a game, only what isn't kept yet is asked for again, once", async () => {
    const kept = new Set(["/art/a.webp?v=1"]);
    expect(await missing(["/art/a.webp?v=1", "/art/b.webp?v=1", "/assets/embervale-x.js", "/art/b.webp?v=1"], async (u) => kept.has(u))).toEqual(["/art/b.webp?v=1", "/assets/embervale-x.js"]);
  });

  it("a map that can't be fetched says so in plain words, in every browser's phrasing", async () => {
    for (const said of [
      "Failed to fetch dynamically imported module: https://x.test/assets/wyrmland-YihecCDp.js",
      "error loading dynamically imported module: https://x.test/assets/wyrmland-YihecCDp.js",
      "Importing a module script failed.",
      "Load failed",
      "NetworkError when attempting to fetch resource.",
    ])
      expect(plainMapError(new TypeError(said))).toBe(MAP_NOT_FETCHED);
    await expect(loadGameMap("no-such-map")).rejects.toThrow("Unknown map no-such-map");
  });
});
