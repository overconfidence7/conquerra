import type { Container } from "pixi.js";

/**
 * Take a container and everything in it down, with the drawing data its shapes own (QA2-02).
 *
 * Pixi's `Graphics.destroy(options)` frees the shape's own drawing data only when it's called with no options at all, so
 * `destroy({ children: true })` leaves it behind until Pixi's collector finds it a minute or more later. The Houses'
 * borders are traced again with every capture, and a big realm's is several megabytes: over a long game the page held
 * most of a gigabyte. Textures are left alone (they're the art book's and shared); a shape here never shares its context.
 */
export function destroyDeep(c: Container): void {
  c.destroy({ children: true, context: true, texture: false });
}
