import { describe, expect, it, vi } from "vitest";
import { attachInput, type CameraController } from "../src/render/controls";

/**
 * Playtest 1: on a phone, a tap on the lower half of the map opened the sheet, and the browser's own click, a moment
 * later at the same spot, pressed whatever the sheet had put under the finger (Command, Cancel, a tab).
 */
describe("a finger's tap on the map", () => {
  it("is the map's alone: no click follows it, a touch the browser has already taken is left as it is, and it's all taken away after", () => {
    const listeners = new Map<string, (e: unknown) => void>();
    const el = {
      addEventListener: (k: string, f: (e: unknown) => void) => listeners.set(k, f),
      removeEventListener: (k: string, f: unknown) => listeners.get(k) === f && listeners.delete(k),
      setPointerCapture: () => {},
      getBoundingClientRect: () => ({ left: 0, top: 0 }),
    };
    const tap = vi.fn();
    const detach = attachInput(el as unknown as HTMLElement, {} as CameraController, { tap, hold: () => {}, hover: () => {}, doubleTap: () => {} });
    const finger = { pointerId: 1, pointerType: "touch", clientX: 200, clientY: 620 };
    listeners.get("pointerdown")!({ type: "pointerdown", ...finger });
    listeners.get("pointerup")!({ type: "pointerup", ...finger });
    expect(tap).toHaveBeenCalledWith(200, 620);
    const preventDefault = vi.fn();
    listeners.get("touchend")!({ cancelable: true, preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(1);
    listeners.get("touchend")!({ cancelable: false, preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(1);
    detach();
    expect(listeners.size).toBe(0);
  });
});
