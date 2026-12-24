import { describe, expect, it } from "bun:test";
import { applyMoves, isPocketSolved, pocketEqual, pocketFacelets, pocketFromFacelets, pocketNormal, solvedState, statesEqual } from "./index";

const SOLVED = "UUUURRRRFFFFDDDDLLLLBBBB";

describe("pocket cube", () => {
  it("solved: the string, and back", () => {
    expect(pocketFacelets(solvedState())).toBe(SOLVED);
    expect(statesEqual(pocketFromFacelets(SOLVED)!, solvedState())).toBe(true);
  });

  it("a facelet string survives the round trip after any moves", () => {
    for (const alg of ["R", "R U R' U'", "F2 U' R F' U2 R2 U F", "L D B' L2 D' B"]) {
      const s = applyMoves(solvedState(), alg);
      const back = pocketFromFacelets(pocketFacelets(s))!;
      expect(pocketEqual(back, s), alg).toBe(true);
    }
  });

  it("solved however it is turned, and after an edge-only algorithm of the 3x3", () => {
    for (const alg of ["x", "y z'", "x2 y", "M2 U M2 U2 M2 U M2", "R L' F B' U D'"]) expect(isPocketSolved(applyMoves(solvedState(), alg)), alg).toBe(true);
    expect(isPocketSolved(applyMoves(solvedState(), "R U"))).toBe(false);
  });

  it("L is R with the cube rolled over: one normal form", () => {
    const pairs = [["L", "R"], ["D", "U"], ["B", "F"], ["L' U2 B", "R' F2 U"]];
    for (const [a, b] of pairs) expect(statesEqual(pocketNormal(applyMoves(solvedState(), a)), pocketNormal(applyMoves(solvedState(), b))), `${a} = ${b}`).toBe(true);
    const s = applyMoves(solvedState(), "R U' F2 R");
    expect(statesEqual(pocketNormal(applyMoves(s, "x y'")), pocketNormal(s))).toBe(true);
    expect(pocketEqual(pocketNormal(s), s)).toBe(true);
  });

  it("refuses what isn't a 2x2: a twisted corner, a piece twice, a wrong length", () => {
    expect(pocketFromFacelets(SOLVED.slice(1))).toBeNull();
    // URF twisted in place: U3 ↔ R0 ↔ F1 cycled.
    const t = [...SOLVED];
    [t[3], t[4], t[9]] = [t[4], t[9], t[3]];
    expect(pocketFromFacelets(t.join(""))).toBeNull();
    expect(pocketFromFacelets("UUUURRRRFFFFDDDDLLLLBBBU")).toBeNull();
  });

  it("any corner permutation is a 2x2, one swap too", () => {
    // U perm of two corners doesn't exist on a 3x3; on a 2x2: R U' R' U' F2 U' R U R' U F2 (adjacent swap).
    const s = applyMoves(solvedState(), "R U' R' U' F2 U' R U R' U F2");
    expect(pocketFromFacelets(pocketFacelets(s))).not.toBeNull();
    expect(isPocketSolved(s)).toBe(false);
  });
});
