import { BigPool, type Container, GraphicsContextRenderData } from "pixi.js";

/**
 * Take a container and everything in it down, with the drawing data its shapes own (QA2-02).
 *
 * Pixi's `Graphics.destroy(options)` frees the shape's own drawing data only when it's called with no options at all, so
 * `destroy({ children: true })` leaves it behind until Pixi's collector finds it a minute or more later. The Houses'
 * borders are traced again with every capture, and a big realm's is several megabytes: over a long game the page held
 * most of a gigabyte. Textures are left alone (they're the art book's and shared); a shape here never shares its context.
 */
export function destroyDeep(c: Container): void {
  if (!c.destroyed) c.destroy({ children: true, context: true, texture: false });
}

/** A shape's drawing buffers above this size aren't kept for the next shape (bytes; about 10,000 corners). */
export const KEEP_BUFFERS = 256 * 1024;

/**
 * Pixi keeps the drawing buffers of a shape it's done with and hands them to the next one, whatever its size, and a buffer
 * only ever grows. So the buffers that held a big realm's border went to a troop pill, the next border made another small
 * one big, and turn by turn they all swelled (QA2-02's other half: 25 MB needed, 110 held by turn 9, still growing). Big
 * ones are now let go instead; small ones, which the replay changes every frame, are reused as before. Once per page is
 * enough; calling it again changes nothing.
 */
export function letBigBuffersGo(): void {
  const pool = BigPool.getPool(GraphicsContextRenderData);
  if (Object.hasOwn(pool, "return")) return;
  const keep = pool.return.bind(pool);
  pool.return = (item) => {
    const { batcher } = item as GraphicsContextRenderData;
    if (batcher.attributeBuffer.size + batcher.indexBuffer.byteLength > KEEP_BUFFERS) (item as GraphicsContextRenderData).destroy();
    else keep(item);
  };
}
