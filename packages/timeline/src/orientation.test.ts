import { describe, expect, it } from "bun:test";
import { decodeOrientations, encodeOrientations, orientationAt } from "./orientation";

const yaw = (deg: number) => ({ x: 0, y: Math.sin((deg * Math.PI) / 360), z: 0, w: Math.cos((deg * Math.PI) / 360) });
const yawOf = (q: { y: number; w: number }) => (2 * Math.atan2(q.y, q.w) * 180) / Math.PI;

describe("gyro track", () => {
  it("between samples, slerped; outside, the end samples; none: null", () => {
    const s = [
      { t: -200, q: yaw(0) },
      { t: 0, q: yaw(0) },
      { t: 100, q: yaw(90) },
    ];
    expect(yawOf(orientationAt(s, 50)!)).toBeCloseTo(45, 6);
    expect(yawOf(orientationAt(s, -1000)!)).toBeCloseTo(0, 6);
    expect(yawOf(orientationAt(s, 1e6)!)).toBeCloseTo(90, 6);
    expect(orientationAt([], 0)).toBeNull();
  });

  it("the short way round when the second has the other sign", () => {
    const b = yaw(20);
    const s = [
      { t: 0, q: yaw(0) },
      { t: 10, q: { x: -b.x, y: -b.y, z: -b.z, w: -b.w } },
    ];
    expect(Math.abs(yawOf(orientationAt(s, 5)!))).toBeCloseTo(10, 4);
  });

  it("round-trips in 10 bytes a sample, to ~0.01°, a start before 0 included", () => {
    const s = Array.from({ length: 370 }, (_, i) => ({ t: -500 + i * 61, q: yaw(i * 1.3) }));
    const bytes = encodeOrientations(s);
    expect(bytes.byteLength).toBe(9 + 370 * 10);
    const back = decodeOrientations(bytes);
    expect(back.map((x) => x.t)).toEqual(s.map((x) => x.t));
    back.forEach((x, i) => expect(Math.abs(yawOf(x.q) - yawOf(s[i].q))).toBeLessThan(0.02));
    expect(() => decodeOrientations(bytes.slice(0, 20))).toThrow();
  });

  it("a gap over 65 s keeps the times after it", () => {
    const s = [
      { t: 0, q: yaw(0) },
      { t: 80_000, q: yaw(10) },
      { t: 80_100, q: yaw(20) },
    ];
    const back = decodeOrientations(encodeOrientations(s));
    expect(back.at(-2)!.t).toBe(80_000);
    expect(back.at(-1)!.t).toBe(80_100);
    expect(yawOf(orientationAt(back, 40_000)!)).toBeCloseTo(0, 1);
  });
});
