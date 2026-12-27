import { describe, expect, test } from "bun:test";
import { applyMoves, formatAlg, invert, isPocketSolved, parseAlg, solvedState } from "@cubecore/core";
import { pocketScramble } from "./pocket";
import { pocketGoalDone, pocketGoalSolutions } from "./pocketGoals";
import { pocketOriented, pocketOrientedBy, pocketSolvedBy, pocketSteps } from "./pocketSteps";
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
  });

  test("oriented by: the algorithm that makes the top one colour over a side of one colour, and no other", () => {
    // Sune's case with the top's corners out of place as well: Sune orients it, and doesn't solve it.
    const state = applyMoves(before(`${SUNE} U ${SWAP}`), "z y'");
    expect(pocketOrientedBy(state, SUNE)).toBe(true);
    expect(pocketSolvedBy(state, SUNE)).toBe(false);
    expect(pocketOrientedBy(state, ANTISUNE)).toBe(false);
    // No side of one colour to hold down: nothing orients it.
    expect(pocketOrientedBy(applyMoves(solvedState(), "R U F R' U2 F'"), SUNE)).toBe(false);
  });
});
