import { describe, expect, it } from "bun:test";
import { FRAMES, IDENTITY_FRAME, MoveCollapser, OrientationTracker, applyMoves, pocketEqual, pocketNormal, pocketState, collapseMoves, formatAlg, parseAlg, solvedState, statesEqual, toFaceTurns, view } from "./index";

const S = solvedState();

describe("face turns a smart cube reports", () => {
  it("wide moves, slices and rotations become face turns plus a change of grip", () => {
    expect(formatAlg(toFaceTurns("r U").moves)).toBe("L F");
    expect(formatAlg(toFaceTurns("R U R'").moves)).toBe("R U R'");
    expect(formatAlg(toFaceTurns("x U").moves)).toBe("F");
    expect(toFaceTurns("M").moves.map((m) => m.family).sort()).toEqual(["L", "R"]);
    expect(formatAlg(toFaceTurns("M2 U2 M2").moves)).toBe("L2 R2 D2 L2 R2");
    expect(toFaceTurns("y y' x x'").frame).toBe(IDENTITY_FRAME);
  });

  it("face turns seen through the final grip are exactly the algorithm's result — for any algorithm", () => {
    const algs = ["r U R' U' M", "x' R2 D2 R' U' R D2 R' U R'", "M' U M U2 M' U M", "f R U R' U' f' y2 u' R", "S E M' z y' b d l", "Rw U Rw' U' L' U2 x"];
    for (const text of algs) {
      const alg = parseAlg(text);
      const { moves, frame } = toFaceTurns(alg);
      expect(`${text}: ${statesEqual(view(applyMoves(S, moves), frame), applyMoves(S, alg))}`).toBe(`${text}: true`);
    }
  });

  it("the tracker knows where the centres are after an algorithm with slices (Roux LSE)", () => {
    const t = new OrientationTracker();
    t.push("M' U M");
    expect(t.centers.U).toBe("U"); // M' then M: back where it was
    t.push("M");
    expect(t.centers.U).toBe("B"); // M brings B up
    expect(t.centers.F).toBe("U");
    expect(FRAMES).toContain(t.frame);
  });
});

describe("move log (smart cube → written moves)", () => {
  const run = (text: string, gaps = 50, options?: ConstructorParameters<typeof MoveCollapser>[0]) => {
    const log = new MoveCollapser(options);
    parseAlg(text).forEach((m, i) => log.push(m, i * gaps));
    return formatAlg(log.moves.map((m) => m.move));
  };

  it("doubles become half turns; nothing that happened is cancelled", () => {
    expect(run("R R")).toBe("R2");
    expect(run("R R R")).toBe("R2 R");
    expect(run("R R R'")).toBe("R2 R'");
    expect(run("R R'")).toBe("R R'");
    expect(run("U' U' F F F F")).toBe("U2 F2 F2");
  });

  it("opposite faces turned together the same way are a slice, in either order", () => {
    expect(run("R L'")).toBe("M");
    expect(run("L' R")).toBe("M");
    expect(run("R' L")).toBe("M'");
    expect(run("U D'")).toBe("E");
    expect(run("F' B")).toBe("S");
    expect(run("R L")).toBe("R L"); // same direction of each face = not a slice
    expect(run("R L' R L'")).toBe("M2");
    expect(run("R2 L2")).toBe("M2");
  });

  it("a double slice is recognised whatever order the cube reports its four quarter turns in", () => {
    const orders: Record<string, string[]> = {
      M2: ["R R L' L'", "R L' R L'", "R L' L' R", "L' R R L'", "L' L' R R", "L' R L' R"],
      "M2'": ["R' R' L L", "R' L R' L", "L R' R' L"], // the same half turn: written M2
      E2: ["U U D' D'", "U D' D' U", "D' U U D'"],
      S2: ["F' F' B B", "F' B B F'", "B F' F' B"],
    };
    for (const [expected, list] of Object.entries(orders)) {
      for (const order of list) expect(`${order} → ${run(order)}`).toBe(`${order} → ${expected.replace("'", "")}`);
    }
  });

  it("slices only when the two turns come together; windows are adjustable", () => {
    expect(run("R L'", 1000)).toBe("R L'");
    expect(run("R L'", 1000, { sliceWindowMs: Infinity })).toBe("M");
    expect(run("R R", 1000, { repeatWindowMs: 300 })).toBe("R R");
  });

  it("changes are reported as 'drop n from the end, append these' — and match the log", () => {
    const log = new MoveCollapser();
    const shown: string[] = [];
    parseAlg("R U U L' R L'").forEach((m, i) => {
      const { removed, added } = log.push(m, i * 50);
      shown.splice(shown.length - removed, removed, ...added.map((a) => formatAlg([a.move])));
    });
    expect(shown.join(" ")).toBe(formatAlg(log.moves.map((m) => m.move)));
    expect(shown.join(" ")).toBe("R U2 M L'");
    // Without times everything counts as together; with times R2 … L2 a second apart stay two moves.
    expect(formatAlg(collapseMoves(parseAlg("R R L' L'")))).toBe("M2");
    expect(formatAlg(collapseMoves(parseAlg("R R L' L'"), [0, 50, 1000, 1050]))).toBe("R2 L2");
  });
});

describe("the turns a smart 2x2 reports", () => {
  const pocket = { pocket: true };
  const reported = (alg: string) => formatAlg(toFaceTurns(alg, IDENTITY_FRAME, pocket).moves);

  it("reports L, D and B as R, U and F the same way, and the turns after as the cube then stands", () => {
    expect(reported("L")).toBe("R");
    expect(reported("D'")).toBe("U'");
    expect(reported("B2")).toBe("F2");
    expect(reported("R U' L' U R' U' L")).toBe("R U' R' F R' F' R");
    expect(reported("B U B'")).toBe("F R F'");
    // R, U and F alone: as written.
    expect(reported("R U R' U' R' F R2 U' R' U' R U R' F'")).toBe("R U R' U' R' F R2 U' R' U' R U R' F'");
  });

  it("takes rotations and wide turns as any smart cube does, then its own layers", () => {
    expect(reported("x L")).toBe("R"); // x: nothing to report; the L after it is the cube's own L still
    expect(reported("y R U R'")).toBe("F R F'");
    expect(reported("r")).toBe("R"); // both layers at once are the whole cube turned on a 2x2 and R back… the one layer it reads
    expect(toFaceTurns("r", IDENTITY_FRAME, pocket).frame).toBe(IDENTITY_FRAME);
  });

  it("is the same position as the turns written, whichever way that leaves the cube — one turn reported for each", () => {
    let seed = 7;
    const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const pick = <T,>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)]!;
    for (let n = 0; n < 300; n++) {
      const alg = Array.from({ length: 1 + Math.floor(random() * 14) }, () => pick(["R", "U", "F", "L", "D", "B", "x", "y", "z", "r", "u", "f", "l", "d", "b"]) + pick(["", "'", "2"])).join(" ");
      const start = FRAMES[Math.floor(random() * FRAMES.length)]!;
      const from = applyMoves(solvedState(), "R U2 F' R2 U' F R' U F2");
      const written = toFaceTurns(alg, start).moves;
      const told = toFaceTurns(alg, start, pocket);
      expect(told.moves.length).toBe(written.length);
      expect(told.moves.map((m) => m.amount)).toEqual(written.map((m) => m.amount));
      expect(told.moves.every((m) => "RUF".includes(m.family))).toBe(true);
      // The corner the cube reads from never moves to it: its position needs no turning to compare.
      expect(pocketEqual(pocketNormal(applyMoves(from, written)), pocketState(applyMoves(from, told.moves)))).toBe(true);
    }
  });

  it("follows move by move, holding on as each L, D or B leaves the cube", () => {
    const t = new OrientationTracker(IDENTITY_FRAME, pocket);
    expect(formatAlg(t.push("L"))).toBe("R");
    expect(t.frame.face.F).toBe("U"); // the cube's own top is now in front
    expect(formatAlg(t.push("F"))).toBe("U");
    expect(formatAlg(t.push("L'"))).toBe("R'");
    expect(t.frame).toBe(IDENTITY_FRAME);
  });
});
