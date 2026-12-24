import { describe, expect, it } from "bun:test";
import { applyMoves, formatAlg, isPocketSolved, pocketNormal, solvedState, statesEqual } from "@cubecore/core";
import { POCKET_MAX_MOVES, pocketScramble, pocketWay, randomPocketState, solvePocket } from "./pocket";
import { seededRandom } from "./protocol";

const same = (a: Uint8Array, b: Uint8Array) => statesEqual(pocketNormal(a), pocketNormal(b));

describe("2x2 solver", () => {
  it("solves in R U F, the shortest way", () => {
    expect(solvePocket(solvedState())).toEqual([]);
    expect(formatAlg(solvePocket(applyMoves(solvedState(), "R")))).toBe("R'");
    expect(solvePocket(applyMoves(solvedState(), "R U R' U'")).length).toBe(4);
  });

  it("solves random positions, none over 11 turns", () => {
    const random = seededRandom(7);
    let longest = 0;
    for (let n = 0; n < 300; n++) {
      const s = randomPocketState(random);
      const moves = solvePocket(s);
      expect(moves.every((m) => "RUF".includes(m.family))).toBe(true);
      expect(isPocketSolved(applyMoves(s, moves))).toBe(true);
      longest = Math.max(longest, moves.length);
    }
    expect(longest).toBeLessThanOrEqual(POCKET_MAX_MOVES);
    expect(longest).toBeGreaterThanOrEqual(9);
  });

  it("solves a cube turned with L, D and B, and one held another way", () => {
    for (const alg of ["L", "L D' B2 L' D", "x R U y F2", "z2 D L'"]) {
      const s = applyMoves(solvedState(), alg);
      expect(isPocketSolved(applyMoves(s, solvePocket(s))), alg).toBe(true);
    }
    expect(solvePocket(applyMoves(solvedState(), "L")).length).toBe(1);
  });

  it("finds the way between two positions", () => {
    const random = seededRandom(3);
    for (let n = 0; n < 50; n++) {
      const from = applyMoves(randomPocketState(random), "L D");
      const to = randomPocketState(random);
      expect(same(applyMoves(from, pocketWay(from, to)), to)).toBe(true);
    }
  });
});

describe("2x2 scrambles", () => {
  it("lead to their state, at least 4 turns from solved", () => {
    const random = seededRandom(11);
    for (let n = 0; n < 100; n++) {
      const { moves, state } = pocketScramble({ random });
      expect(moves.length).toBeGreaterThanOrEqual(4);
      expect(same(applyMoves(solvedState(), moves), state)).toBe(true);
    }
  });

  it("start from the cube as it is", () => {
    const from = applyMoves(solvedState(), "R U2 F' L");
    const { moves, state } = pocketScramble({ random: seededRandom(5), from });
    expect(same(applyMoves(from, moves), state)).toBe(true);
  });

  it("the same seed, the same scramble", () => {
    expect(formatAlg(pocketScramble({ random: seededRandom(42) }).moves)).toBe(formatAlg(pocketScramble({ random: seededRandom(42) }).moves));
  });
});
