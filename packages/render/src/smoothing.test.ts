import { describe, expect, it } from "bun:test";
import { MAX_FRAME_MS, smoothingStep } from "./smoothing";

describe("gyro smoothing step", () => {
  it("τ 0: the whole way at once", () => {
    expect(smoothingStep(16, 0)).toBe(1);
  });

  it("the same easing per second at any frame rate", () => {
    const left = (fps: number) => {
      let rest = 1;
      for (let i = 0; i < fps / 10; i++) rest *= 1 - smoothingStep(1000 / fps, 70);
      return rest; // after 100 ms
    };
    expect(left(60)).toBeCloseTo(Math.exp(-100 / 70), 6);
    expect(left(120)).toBeCloseTo(left(60), 6);
    expect(left(30)).toBeCloseTo(left(60), 6);
  });

  it("a long frame (tab came back) is capped, a negative one is nothing", () => {
    expect(smoothingStep(5000, 70)).toBe(smoothingStep(MAX_FRAME_MS, 70));
    expect(smoothingStep(-5, 70)).toBe(0);
  });
});
