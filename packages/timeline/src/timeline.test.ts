import { describe, expect, it } from "bun:test";
import { formatAlg, formatMove, invert, parseAlg } from "@cubecore/core";
import { CFOP } from "@cubecore/cfop";
import { type ClockHost, ReplayClock, decodeRecording, decodeShare, encodeRecording, encodeShare, moveWindows, positionAt, recording, stageTimings } from "./index";

const SOLUTION = "F2 R' D L2 R U R' L' U' L R' U' R L U L' R U R' U R U2 R' R U R' U' R' F R2 U' R' U' R U R' F' U";
function solve(): ReturnType<typeof recording> {
  const moves = parseAlg(SOLUTION);
  // quarter-turn-ish rhythm with a 900 ms look before each stage start
  const stageStarts = new Set([0, 4, 7, 10, 13, 16, 23, 37]);
  let t = 0;
  const timed = moves.map((m, i) => {
    t += stageStarts.has(i) ? 900 : 120;
    return [formatMove(m), t] as [string, number];
  });
  return recording(formatAlg(invert(moves)), timed, t + 50);
}

describe("recording", () => {
  it("builds from strings and rejects time going backwards", () => {
    const r = recording("R U", [["R", 100], ["U'", 250]], 300);
    expect(r.moves.map((m) => [formatMove(m.move), m.t])).toEqual([["R", 100], ["U'", 250]]);
    expect(() => recording("", [["R", 200], ["U", 100]])).toThrow();
    expect(() => recording("", [["R U", 1]])).toThrow();
  });
});

describe("codec", () => {
  it("round-trips every move family, the scramble, times to 10 ms and the total", () => {
    const r = recording("R U2 F' x M' r2 E S' y2 z b", [["M", 95], ["r'", 204], ["x2", 204], ["U", 1234], ["d", 4001]], 4100);
    const back = decodeRecording(encodeRecording(r))!;
    expect(formatAlg(back.scramble)).toBe(formatAlg(r.scramble));
    expect(back.moves.map((m) => formatMove(m.move))).toEqual(r.moves.map((m) => formatMove(m.move)));
    back.moves.forEach((m, i) => expect(Math.abs(m.t - r.moves[i].t)).toBeLessThanOrEqual(5));
    expect(back.totalMs).toBe(4100);
  });

  it("is compact and URL-safe: 38 timed moves + a 38-move scramble fit in ~135 characters", () => {
    const enc = encodeRecording(solve());
    expect(enc).toMatch(/^[A-Za-z0-9_-]+$/);
    // 76 moves × 6 bits + one varint per time delta.
    expect(enc.length).toBeLessThan(150);
  });

  it("rejects garbage, every truncation and trailing bytes", () => {
    const enc = encodeRecording(solve());
    for (const bad of ["", "!", "A", "AAAA", "not a recording"]) expect(decodeRecording(bad)).toBeNull();
    for (let i = 0; i < enc.length - 1; i++) expect(decodeRecording(enc.slice(0, i))).toBeNull();
    expect(decodeRecording(enc + "AA")).toBeNull();
  });
});

describe("replay position", () => {
  const r = recording("", [["R", 1000], ["U", 1050], ["R'", 2000]], 2100);

  it("each move ends at its recorded time, lasts at most maxAnimMs and never overlaps the previous one", () => {
    expect(moveWindows(r, { maxAnimMs: 150 })).toEqual([[850, 1000], [1000, 1050], [1850, 2000]]);
  });

  it("reports applied moves and the one animating", () => {
    expect(positionAt(r, 0)).toEqual({ applied: 0 });
    expect(positionAt(r, 925)).toEqual({ applied: 0, active: { index: 0, progress: 0.5 } });
    expect(positionAt(r, 1000)).toEqual({ applied: 1 });
    expect(positionAt(r, 1025)).toEqual({ applied: 1, active: { index: 1, progress: 0.5 } });
    expect(positionAt(r, 1500)).toEqual({ applied: 2 });
    expect(positionAt(r, 9999)).toEqual({ applied: 3 });
  });
});

describe("ReplayClock", () => {
  function fakeHost() {
    let now = 0;
    let pending: (() => void) | null = null;
    const host: ClockHost = { now: () => now, frame: (cb) => ((pending = cb), () => (pending = null)) };
    const advance = (ms: number) => {
      now += ms;
      const cb = pending;
      pending = null;
      cb?.();
    };
    return { host, advance };
  }
  const r = recording("", [["R", 1000], ["U", 2000]], 3000);

  it("plays in real time, honours rate, pauses and seeks", () => {
    const { host, advance } = fakeHost();
    const clock = new ReplayClock(r, {}, host);
    const seen: number[] = [];
    clock.onChange((_, pos) => seen.push(pos.applied));
    clock.play();
    advance(1000);
    expect(clock.currentTime).toBe(1000);
    expect(seen.at(-1)).toBe(1);
    clock.rate = 2;
    advance(500); // 1000 ms of recording
    expect(clock.currentTime).toBe(2000);
    clock.pause();
    advance(5000);
    expect(clock.currentTime).toBe(2000);
    clock.seekToMove(0);
    expect(clock.currentTime).toBe(1000);
    clock.seek(99999);
    expect(clock.currentTime).toBe(3000);
  });

  it("stops at the end and restarts from 0 on play", () => {
    const { host, advance } = fakeHost();
    const clock = new ReplayClock(r, {}, host);
    clock.play();
    advance(10000);
    expect(clock.currentTime).toBe(3000);
    expect(clock.isPlaying).toBe(false);
    clock.play();
    expect(clock.currentTime).toBe(0);
  });
});

describe("stage timings", () => {
  it("splits a CFOP solve into stages with recognition and execution", () => {
    const t = stageTimings(CFOP, solve());
    expect(t.stages.map((s) => [s.stage, s.moveCount])).toEqual([
      ["cross", 4], ["f2l-1", 3], ["f2l-2", 3], ["f2l-3", 3], ["f2l-4", 3], ["oll", 7], ["pll", 14], ["auf", 1],
    ]);
    // Each stage starts with a 900 ms look; the first move itself is ~120 ms of it.
    for (const s of t.stages.filter((s) => s.stage !== "auf")) expect(s.recognitionMs).toBe(780);
    // AUF is just a U turn: nothing to recognise.
    expect(t.stages.at(-1)!.recognitionMs).toBe(0);
    for (const s of t.stages) expect(s.recognitionMs + s.executionMs).toBe(s.totalMs);
    expect(t.stages.at(-1)!.endMs).toBe(solve().moves.at(-1)!.t);
    expect(t.fluency!).toBeGreaterThan(0);
    expect(t.fluency!).toBeLessThan(1);
    expect(t.bottomFace).toBe("D");
  });
});

describe("share links", () => {
  const rec = recording("R U R' U'", [["U", 400], ["R", 700], ["U'", 900], ["R'", 1100]], 1300);

  it("round-trip: recording, method, flags and a start state", async () => {
    const { applyMoves, solvedState, statesEqual } = await import("@cubecore/core");
    const start = applyMoves(solvedState(), "F2 R' D L2 M x");
    const back = decodeShare(encodeShare({ recording: rec, method: "cfop", dnf: true, hideTimes: true, start }))!;
    expect(back.method).toBe("cfop");
    expect(back.dnf && back.hideTimes).toBe(true);
    expect(statesEqual(back.start!, start)).toBe(true);
    expect(formatAlg(back.recording.moves.map((m) => m.move))).toBe("U R U' R'");
    expect(back.recording.moves.map((m) => m.t)).toEqual([400, 700, 900, 1100]);
    const plain = decodeShare(encodeShare({ recording: rec }))!;
    expect(plain).toEqual({ recording: plain.recording });
  });

  it("strict decoding", () => {
    const code = encodeShare({ recording: rec, method: "roux" });
    expect(decodeShare(code.slice(0, -3))).toBeNull();
    expect(decodeShare(`${code}AA`)).toBeNull();
    expect(decodeShare("")).toBeNull();
  });
});

describe("segments", async () => {
  const { stageSegments, segmentAt, segmentPlayed } = await import("./index");
  it("a solve's stages as segments: contiguous, labelled, with recognition splits", () => {
    const segs = stageSegments(CFOP, solve());
    expect(segs.length).toBeGreaterThanOrEqual(5);
    expect(segs[0]).toMatchObject({ id: "cross", label: "Cross", start: 0 });
    for (let i = 1; i < segs.length; i++) expect(segs[i].start).toBe(segs[i - 1].end);
    for (const s of segs) if (s.split !== undefined) expect(s.split >= s.start && s.split <= s.end).toBe(true);
    expect(segs.some((s) => s.detail)).toBe(true); // F2L slots
  });

  it("finds the segment at a time and how much of it has played", () => {
    const segs = [{ start: 0, end: 100, label: "a" }, { start: 100, end: 300, label: "b" }];
    expect([segmentAt(segs, 0), segmentAt(segs, 99), segmentAt(segs, 100), segmentAt(segs, 300), segmentAt(segs, 400)]).toEqual([0, 0, 1, 1, -1]);
    expect(segmentPlayed(segs[1], 200)).toBe(0.5);
  });
});

describe("compressPauses", async () => {
  const { compressPauses } = await import("./index");
  it("caps every gap (and the tail) at the limit, keeping shorter ones", () => {
    const rec = recording("", [["R", 3000], ["U", 3200], ["F", 9000]], 12000);
    const c = compressPauses(rec, 1000);
    expect(c.moves.map((m) => m.t)).toEqual([1000, 1200, 2200]);
    expect(c.totalMs).toBe(3200);
  });

  it("a gyro track keeps time with the moves (squeezed inside a long pause)", () => {
    const q = { x: 0, y: 0, z: 0, w: 1 };
    const rec = { ...recording("", [["R", 3000], ["U", 3200], ["F", 9000]], 12000), orientations: [-200, 0, 1500, 3000, 3100, 6100, 9000, 10000].map((t) => ({ t, q })) };
    const c = compressPauses(rec, 1000);
    // R at 3000 → 1000, U 3200 → 1200, F 9000 → 2200; the pause before F (5800 ms) squeezed to 1000.
    expect(c.orientations!.map((o) => Math.round(o.t))).toEqual([-200, 0, 500, 1000, 1100, 1200 + Math.round((2900 * 1000) / 5800), 2200, 2200 + Math.round((1000 * 1000) / 3000)]);
  });
});
