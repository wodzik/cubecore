import { describe, expect, test } from "bun:test";
import { applyMoves, formatAlg, invert, isPocketSolved, parseAlg, solvedState, pocketFacelets } from "@cubecore/core";
import { pocketScramble } from "./pocket";
import { pocketGoalDone, pocketGoalSolutions } from "./pocketGoals";
import { pocketKey, pocketOrientWith, pocketOriented, pocketOrientedBy, pocketSolvedBy, pocketSolveWith, pocketSolvedPositions, pocketSteps } from "./pocketSteps";
import { seededRandom } from "./protocol";

const SUNE = "R U R' U R U2 R'";
const ANTISUNE = "R U2 R' U' R U' R'";
const SWAP = "R U R' U' R' F R2 U' R' U' R U R' F'"; // two corners of the top, the bottom as it was
const DIAGONAL = "F R U' R' U' R U R' F' R U R' U' R' F R F'";

/** A solve of these parts one after another, from the position they solve. */
function solve(...parts: string[]) {
  const moves = parseAlg(parts.join(" "));
  const start = applyMoves(solvedState(), invert(moves));
  const lengths = parts.map((p) => parseAlg(p).length);
  return { start, moves, lengths, got: pocketSteps(start, moves) };
}
const shape = (got: ReturnType<typeof pocketSteps>) => got.steps.map((s) => `${s.id} ${s.from}-${s.to}`).join(", ");

describe("pocketSteps", () => {
  test("a layer, the top one colour, the corners home: three steps", () => {
    const { got, start } = solve("F' U F R2", SUNE, "U", SWAP);
    expect(got.solved).toBe(true);
    expect(got.side).toBe("layer");
    expect(shape(got)).toBe("side 0-4, orient 4-11, permute 11-26");
    expect(got.steps[0]!.state).toEqual(start);
    expect(pocketGoalDone(got.steps[1]!.state, "layer")).toBe(true);
    expect(pocketOriented(got.steps[2]!.state)).toBe(true);
  });

  test("a layer and one algorithm for the rest: two steps, though the algorithm's middle shows two other sides whole", () => {
    const { got } = solve("F' U F R2", "U2", SUNE);
    expect(got.side).toBe("layer");
    expect(shape(got)).toBe("side 0-4, last 4-12");
  });

  test("an algorithm that ends on a turn of the top is one go: that turn is no step of its own", () => {
    expect(shape(solve("F' U F R2", SUNE, "U'").got)).toBe("side 0-4, last 4-12");
    expect(shape(solve("F' U F R2", "U", ANTISUNE, "U2").got)).toBe("side 0-4, last 4-13");
  });

  test("two other sides whole in an algorithm's middle is no top made one colour", () => {
    // (Before its last four turns the first side is open, and two sides beside it are whole.)
    const { got } = solve("y2 R' U R U' R2 F R F' R U R' U' R U");
    expect(got.steps.some((s) => s.id === "orient")).toBe(false);
  });

  test("solved on the way, and turned on: the steps end where it was solved", () => {
    const got = pocketSteps(applyMoves(solvedState(), "R U R' U' R"), parseAlg("R' U R U' R' U R"));
    expect(got.solved).toBe(true);
    expect(got.steps[got.steps.length - 1]!.to).toBe(5);
  });

  test("two sides whole when the first is made: the one the top comes one colour over is the first", () => {
    // (Pi and PBL Opp over a layer, a turn of the top first: with the layer made, a side beside it is whole too.)
    const { start, got } = solve("F' U F R2", "U F R U R' U' R U R' U' F'", "R U' R' U' F2 U' R U R' U F2");
    expect(shape(got)).toBe("side 0-4, orient 4-15, permute 15-26");
    const at = pocketFacelets(applyMoves(start, "F' U F R2"));
    expect([0, 1, 2, 3, 4, 5].filter((f) => new Set(at.slice(f * 4, f * 4 + 4)).size === 1).length).toBe(2);
    expect(got.colours).toEqual(["D"]);
    // The top one colour over another side as the layer is made: the layer's colour is kept.
    const three = solve("F' U F R2", "U R U R' U' R' F R F'", "y R U R' F' R U R' U' R' F R2 U' R' U2").got;
    expect(three.steps.map((s) => s.id)).toEqual(["side", "permute"]);
    expect(three.colours).toContain("D");
  });

  test("the top one colour already when the side is made: no step to orient", () => {
    const { got } = solve("F' U F R2", DIAGONAL, "U'");
    expect(shape(got)).toBe("side 0-4, permute 4-22");
  });

  test("a face that is no layer is a face; a solve that isn't finished has its steps so far", () => {
    // A layer with two of its corners swapped: a face, its sides not agreeing.
    const face = applyMoves(solvedState(), `x2 ${SWAP} x2 ${ANTISUNE}`);
    expect(pocketGoalDone(face, "face")).toBe(true);
    expect(pocketGoalDone(face, "layer")).toBe(false);
    const got = pocketSteps(face, parseAlg(SUNE));
    expect(got.side).toBe("face");
    expect(got.solved).toBe(false);
    expect(shape(got)).toBe("side 0-0, orient 0-7");
    expect(pocketSteps(applyMoves(solvedState(), "R U F"), parseAlg("U U'"))).toMatchObject({ side: null, solved: false });
  });

  test("every solve through a face has its steps in order, from first move to last", () => {
    const random = seededRandom(7);
    for (let n = 0; n < 200; n++) {
      const { state } = pocketScramble({ random });
      const first = pocketGoalSolutions(state, "face")[0]!;
      const after = applyMoves(state, first);
      const rest = pocketGoalSolutions(after, "solved")[0]!;
      const got = pocketSteps(state, [...first, ...rest]);
      expect(got.solved).toBe(true);
      expect(got.steps[0]).toMatchObject({ id: "side", from: 0 });
      // (A face can't come sooner than the shortest way to one.)
      expect(got.steps[0]!.to).toBe(first.length);
      for (let k = 1; k < got.steps.length; k++) expect(got.steps[k]!.from).toBe(got.steps[k - 1]!.to);
      expect(got.steps[got.steps.length - 1]!.to).toBe(first.length + rest.length);
      expect(isPocketSolved(applyMoves(state, [...first, ...rest]))).toBe(true);
    }
  });
});

describe("a case by the algorithm that does it", () => {
  const before = (alg: string, lead = "") => applyMoves(solvedState(), `${lead} ${formatAlg(invert(parseAlg(alg)))}`);

  test("solved by: from any hold, after any turn of the top, but for a last one", () => {
    for (const hold of ["", "x", "z2 y", "x' y2"]) for (const top of ["", "U", "U2"]) {
      const state = applyMoves(before(SUNE, "U'"), `${top} ${hold}`);
      expect(pocketSolvedBy(state, SUNE)).toBe(true);
      expect(pocketSolvedBy(state, ANTISUNE)).toBe(false);
      expect(pocketSolvedBy(state, SWAP)).toBe(false);
    }
    expect(pocketSolvedBy(solvedState(), SUNE)).toBe(false);
    // The last turn of the top is needed, and no other side's will do.
    expect(pocketSolvedBy(before(`${SUNE} U`), SUNE)).toBe(true);
    expect(pocketSolvedBy(before(`${SUNE} R`), SUNE)).toBe(false);
    // A turn of the top before it, where that is no turn of the whole cube (both layers are open), and a hold about the top.
    const both = "R2 U' B2 U2 R2 U' R2";
    expect(pocketSolvedBy(before(`U ${both}`), both)).toBe(true);
    expect(pocketSolvedBy(applyMoves(before(both), "y"), both)).toBe(true);
    // An orientation has to leave the side held down whole.
    expect(pocketOrientedBy(before("R U R' U' R' F R F'"), "F R2 U' R2")).toBe(false);
    // Holds turned about the top too.
    expect(pocketSolvedBy(applyMoves(before(SUNE), "y"), SUNE)).toBe(true);
  });

  test("how an algorithm is done: the hold, the turn of the top, and what is left", () => {
    const all = (u: { hold: unknown[]; top: unknown[]; alg: unknown[]; last: unknown[] }) => [...u.hold, ...u.top, ...u.alg, ...u.last] as ReturnType<typeof parseAlg>;
    for (const hold of ["", "x", "z y2"]) for (const top of ["", "U", "U2"]) for (const last of ["", "U'"]) {
      const state = applyMoves(before(`${top} ${SUNE} ${last}`), hold);
      const use = pocketSolveWith(state, SUNE)!;
      expect(isPocketSolved(applyMoves(state, all(use)))).toBe(true);
      // No more turns of the top than it was made with.
      expect(use.top.length + use.last.length).toBeLessThanOrEqual((top ? 1 : 0) + (last ? 1 : 0));
    }
    expect(pocketSolveWith(before(SUNE), SUNE)).toEqual({ hold: [], top: [], alg: parseAlg(SUNE), last: [] });
    expect(pocketSolveWith(before(ANTISUNE), SUNE)).toBeNull();
    // Held with the side asked for down, or not at all.
    expect(pocketSolveWith(before(SUNE), SUNE, ["D"])).not.toBeNull();
    expect(pocketSolveWith(before(SUNE), SUNE, ["U"])).toBeNull();
    // An algorithm that turns the cube: it is turned back before the last turn of the top.
    const tilted = "y R B R' U' R' U R F' z";
    const state = before(`${tilted} z' U`);
    expect(isPocketSolved(applyMoves(state, all(pocketSolveWith(state, tilted)!)))).toBe(true);
    // An orientation.
    const mixed = applyMoves(before(`U2 ${SUNE} U ${SWAP}`), "x'");
    const use = pocketOrientWith(mixed, SUNE)!;
    expect(use.last).toEqual([]);
    expect(pocketOriented(applyMoves(mixed, all(use)))).toBe(true);
    expect(pocketOrientWith(mixed, ANTISUNE)).toBeNull();
    // An orientation written from a tilted hold: the cube is turned back after it, the first side under it again.
    const tiltedOll = "x L U R' U' L' U R U'";
    const from = before(`${tiltedOll} x' U ${SWAP}`);
    const tiltedUse = pocketOrientWith(from, tiltedOll, ["D"])!;
    expect(tiltedUse.last).toEqual(parseAlg("x'"));
    expect(pocketFacelets(applyMoves(from, all(tiltedUse))).slice(12, 16)).toBe("DDDD");
    // Of two holds that do, the one that turns the cube less: none, here.
    expect(pocketOrientWith(before(`${SUNE} ${SWAP}`), SUNE)!.hold).toEqual([]);
    expect(pocketSolveWith(applyMoves(before(SUNE), "y"), SUNE)!.hold.length).toBe(1);
    expect(pocketOrientWith(before(`${SUNE} U ${SWAP}`), SUNE, ["D"])).toEqual({ hold: [], top: [], alg: parseAlg(SUNE), last: [] });
    expect(pocketOrientWith(before(`${SUNE} U ${SWAP}`), SUNE, ["R"])).toBeNull();
  });

  test("the positions an algorithm solves, for an index: the same answer as trying it", () => {
    const index = (alg: string) => new Map(pocketSolvedPositions(alg).map((p) => [p.key, p.down]));
    const sune = index(SUNE);
    expect(sune.has(pocketKey(before(SUNE)))).toBe(true);
    expect(sune.has(pocketKey(applyMoves(before(`U ${SUNE} U2`), "x y")))).toBe(true);
    expect(sune.has(pocketKey(before(ANTISUNE)))).toBe(false);
    // On a cube of other colours up too, and the side that is down is told.
    const turned = applyMoves(applyMoves(solvedState(), "z"), invert(parseAlg(SUNE)));
    expect(sune.has(pocketKey(turned))).toBe(true);
    expect(pocketSolvedPositions(SUNE).find((p) => p.key === pocketKey(before(SUNE)))!.down).toBe("D");
    // Random positions: in the index exactly when the algorithm solves them.
    let state = solvedState();
    let hits = 0;
    for (let i = 0; i < 400; i++) {
      state = i % 40 === 0 ? applyMoves(before(`${["", "U", "U2", "U'"][(i / 40) % 4]} ${SUNE}`), ["", "x", "z y", "x2"][(i / 40) % 4]!) : applyMoves(state, ["R", "U", "F", "U2", "R'"][(i * 7) % 5]!);
      const by = pocketSolvedBy(state, SUNE);
      if (by) hits++;
      expect(sune.has(pocketKey(state))).toBe(by);
    }
    expect(hits).toBeGreaterThanOrEqual(10);
  });

  test("an algorithm that turns the whole cube is the same algorithm: the last turn is of the top as it was held", () => {
    const tilted = `x L U R' U' L' U R U'`; // (an OLL written from a tilted hold)
    const level = `${tilted} x'`;
    for (const tail of ["", "U", "U2"]) {
      const state = before(`${level} ${tail}`);
      expect(pocketSolvedBy(state, tilted)).toBe(pocketSolvedBy(state, level));
      expect(pocketOrientedBy(applyMoves(state, invert(parseAlg(SWAP))), tilted)).toBe(pocketOrientedBy(applyMoves(state, invert(parseAlg(SWAP))), level));
    }
    // (A CLL written to end tilted: its own case, a last turn of the top needed.)
    const ends = "y R B R' U' R' U R F' z";
    expect(pocketSolvedBy(before(`${ends} z' U`), ends)).toBe(true);
    const mixed = before(`${level} U ${SWAP}`);
    expect(pocketOrientedBy(mixed, tilted)).toBe(true);
    expect(pocketOrientedBy(before(`${ANTISUNE} U2 ${SWAP}`), tilted)).toBe(false);
  });

  test("oriented by: the algorithm that makes the top one colour over a side of one colour, and no other", () => {
    // Sune's case with the top's corners out of place as well: Sune orients it, and doesn't solve it.
    const state = applyMoves(before(`${SUNE} U ${SWAP}`), "z y'");
    expect(pocketOrientedBy(state, SUNE)).toBe(true);
    expect(pocketSolvedBy(state, SUNE)).toBe(false);
    expect(pocketOrientedBy(state, ANTISUNE)).toBe(false);
    // No side of one colour to hold down: nothing orients it.
    expect(pocketOrientedBy(applyMoves(solvedState(), "R U F R' U2 F'"), SUNE)).toBe(false);
    // Which side is down, said: the first side's colour, and no other.
    const { colours } = pocketSteps(state, []);
    expect(colours.length).toBe(1);
    expect(pocketOrientedBy(state, SUNE, colours)).toBe(true);
    expect(pocketOrientedBy(state, SUNE, ["FRUDLB".split("").find((c) => !colours.includes(c))!])).toBe(false);
    // The side held down has to stay whole.
    expect(pocketOrientedBy(state, `${SUNE} R`)).toBe(false);
  });
});

describe("how an algorithm is done on a position, looked up", () => {
  test("is the same on a cube of any colours up: the hold differs, the turns done do not", () => {
    const holds = ["", "x", "x2", "x'", "z", "z'"].flatMap((a) => ["", "y", "y2", "y'"].map((b) => `${a} ${b}`.trim()));
    for (const alg of [SUNE, "x R2 U' B2 U2 R2 U' R2", "y R U2 R' z U R' U'", "R2 F2 R2"]) {
      // The position the algorithm solves after a U, on the cube turned over each way first: other colours up, the same case.
      const uses = holds.map((hold) => pocketSolveWith(applyMoves(applyMoves(solvedState(), hold), `${formatAlg(invert(parseAlg(alg)))} U'`), alg));
      expect(uses.every((use) => use !== null)).toBe(true);
      const turns = (use: NonNullable<(typeof uses)[number]>) => formatAlg([...use.top, ...use.alg, ...use.last]);
      expect(new Set(uses.map((use) => turns(use!))).size).toBe(1);
      holds.forEach((hold, i) => {
        const use = uses[i]!;
        expect(isPocketSolved(applyMoves(applyMoves(applyMoves(solvedState(), hold), `${formatAlg(invert(parseAlg(alg)))} U'`), [...use.hold, ...use.top, ...use.alg, ...use.last]))).toBe(true);
      });
    }
  });

  const HOLDS = ["", "x", "x2", "x'", "z", "z'"].flatMap((a) => ["", "y", "y2", "y'"].map((b) => parseAlg(`${a} ${b}`.trim())));
  const TOPS = ["", "U", "U2", "U'"].map((t) => parseAlg(t));
  const rotation = (m: { family: string }) => "xyz".includes(m.family);
  /** Every hold, turn of the top and last turn tried in turn: what the lookup must give. */
  function tried(state: ReturnType<typeof solvedState>, alg: string, down?: readonly string[]) {
    const moves = parseAlg(alg);
    const level = invert(moves.filter(rotation));
    const count = (u: { top: unknown[]; last: { family: string }[] }) => u.top.length + u.last.filter((m) => !rotation(m)).length;
    let best: { hold: unknown[]; top: unknown[]; alg: unknown[]; last: { family: string }[] } | null = null;
    for (const hold of HOLDS) {
      const held = applyMoves(state, hold);
      const f = pocketFacelets(held);
      const under = f.slice(12, 16) === f[12]!.repeat(4) ? f[12]! : "";
      if (down && !down.includes(under)) continue;
      for (const top of TOPS) {
        const after = applyMoves(applyMoves(applyMoves(held, top), moves), level);
        for (const last of TOPS) {
          if (!isPocketSolved(applyMoves(after, last))) continue;
          const use = { hold: [...hold], top: [...top], alg: [...moves], last: [...level, ...last] };
          if (!best || count(use) < count(best) || (count(use) === count(best) && use.hold.length < best.hold.length)) best = use;
        }
      }
    }
    return best;
  }

  test("is what trying every hold and turn of the top gives: the same use, or none — algorithms that turn the cube too", () => {
    const algs = [SUNE, ANTISUNE, "R U R' U' R' F R2 U' R' U' R U R' F'", "x R2 U' B2 U2 R2 U' R2", "y R U2 R' z U R' U'", "R2 F2 R2", "F R U R' U' F'", "z' U' R U L' U2 R' U' x"];
    let seed = 99;
    const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const pick = <T,>(a: readonly T[]) => a[Math.floor(random() * a.length)]!;
    let found = 0;
    for (let i = 0; i < 600; i++) {
      const alg = pick(algs);
      // A position the algorithm solves, held some way with turns of the top around it — or, a time in four, one it doesn't.
      const from = formatAlg(invert(parseAlg(alg)));
      const noise = random() < 0.25 ? pick(["R", "F'", "R U"]) : "";
      const state = applyMoves(solvedState(), `${pick(["", "x", "z2", "y'", "x' y"])} ${pick(["", "U", "U2", "U'"])} ${noise} ${from} ${pick(["", "U", "U2", "U'"])} ${pick(["", "y", "x2", "z'", "x", "z"])}`);
      const down = random() < 0.4 ? [pick(["U", "D", "F", "B", "R", "L"]), pick(["U", "D", "F", "B", "R", "L"])] : undefined;
      const use = pocketSolveWith(state, alg, down);
      expect(use).toEqual(tried(state, alg, down) as typeof use);
      if (use) found++;
    }
    expect(found).toBeGreaterThan(150);
  });
});
