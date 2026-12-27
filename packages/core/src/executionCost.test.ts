import { describe, expect, test } from "bun:test";
import { EXECUTION_WEIGHTS, executionCost } from "./executionCost";
import { formatAlg, mirrorLR, parseAlg } from "./notation";

/**
 * J Perm's own PLLs with his times for them, fastest first — the data behind
 * his formula ("How I Created the Algorithm Formula", the sheet linked there).
 * One cuber's times, so the model is held to their order, not their size.
 */
const TIMED: [name: string, alg: string, seconds: number][] = [
  ["Aa", "x R' U R' D2 R U' R' D2 R2", 0.54],
  ["Ub", "M2 U' M U2 M' U' M2", 0.54],
  ["Ua", "M2 U M U2 M' U M2", 0.55],
  ["Ab", "x R2 D2 R U R' D2 R U' R'", 0.57],
  ["Ja", "L' U' L F L' U' L U L F' L2 U L", 0.61],
  ["Jb", "x L2 F' L' F L' U2 l U' l' U2", 0.63],
  ["H", "M2 U' M2 U2 M2 U' M2", 0.70],
  ["Ra", "L2 F' L' U' L' U L F L' U2 L U2 L'", 0.76],
  ["T", "L' U' L U L F' L2 U L U L' U' L F", 0.77],
  ["E", "x' R U' R' D R U R' D' R U R' D R U' R' D'", 0.78],
  ["Gb", "L' U' L U D' L2 U L' U L U' L U' L2 D", 0.79],
  ["Z", "M' U' M2 U' M2 U' M' U2 M2", 0.82],
  ["Ga", "L2 U L' U L' U' L U' L2 U' D L' U L D'", 0.85],
  ["Rb", "L' U L U L' U' L' D' L U L' D L U2 L", 0.89],
  ["Gd", "L U L' U' D L2 U' L U' L' U L' U L2 D'", 0.91],
  ["Gc", "L2 U' L U' L U L' U L2 U D' L U' L' D", 0.91],
  ["Y", "F' L' U L U L' U' L F L' U' L U L F' L' F", 0.95],
  ["V", "L' U L' U' L D' L' D L' U D' L2 U' L2 D L2", 0.96],
  ["F", "L U F L' U' L U L F' L2 U L U L' U' L U' L'", 0.97],
  ["Na", "L' U' L U' L' U' L F L' U' L U L F' L2 U L U2 L' U L", 1.08],
  ["Nb", "L U' L' U L F U F' L' U' L F' L F L' U L'", 1.17],
];

const ranks = (v: number[]): number[] => {
  const sorted = v.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(v.length);
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j < sorted.length && sorted[j]![0] === sorted[i]![0]) j++;
    for (let k = i; k < j; k++) out[sorted[k]![1]] = (i + j - 1) / 2;
    i = j;
  }
  return out;
};
const correlation = (a: number[], b: number[]): number => {
  const mean = (v: number[]) => v.reduce((x, y) => x + y, 0) / v.length;
  const ma = mean(a), mb = mean(b);
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) {
    ab += (a[i]! - ma) * (b[i]! - mb);
    aa += (a[i]! - ma) ** 2;
    bb += (b[i]! - mb) ** 2;
  }
  return ab / Math.sqrt(aa * bb);
};

describe("executionCost", () => {
  test("orders timed algorithms as their times do, better than their length does", () => {
    const times = TIMED.map(([, , s]) => s);
    const costs = TIMED.map(([, alg]) => executionCost(alg)!);
    const lengths = TIMED.map(([, alg]) => parseAlg(alg).filter((m) => !"xyz".includes(m.family)).length);
    const byCost = correlation(ranks(costs), ranks(times));
    expect(byCost).toBeGreaterThan(0.9);
    expect(byCost).toBeGreaterThan(correlation(ranks(lengths), ranks(times)));
  });

  test("the costs it gives (a change here changes every stored cost)", () => {
    expect(executionCost("R U R' U'")).toBe(3.4);
    expect(executionCost("R U R' U' R' F R2 U' R' U' R U R' F'")).toBe(14.4);
    expect(executionCost("F R U R' U' F'")).toBe(7.4);
    expect(executionCost("r U R' U' r' F R F'")).toBe(11);
    expect(executionCost("M2 U M2 U2 M2 U M2")).toBe(14.6);
    expect(executionCost("x R' U R' D2 R U' R' D2 R2")).toBe(12.6);
  });

  test("awkward turns cost more than easy ones of the same length", () => {
    expect(executionCost("B B B B")!).toBeGreaterThan(executionCost("R U R' U'")! * 2);
    expect(executionCost("R y R U R'")!).toBeGreaterThan(executionCost("R R U R'")! + 2);
    expect(executionCost("R2 U2 R2")!).toBeGreaterThan(executionCost("R U R")!);
  });

  test("the left hand's cost is the mirrored algorithm's", () => {
    for (const [, alg] of TIMED) {
      expect(executionCost(alg, { hand: "left" })).toBe(executionCost(formatAlg(mirrorLR(parseAlg(alg)))));
    }
    expect(executionCost("F R U R' U' F'", { hand: "left" })).toBe(8.4);
    expect(executionCost("R U R' U'", { hand: "left" })).toBe(3.5);
    expect(executionCost("L' U' L U", { hand: "left" })).toBe(executionCost("R U R' U'"));
  });

  test("where it parts from Trangium's: M, the first grip, the other hand, S and E", () => {
    // An M leaves the index finger free: the U after it is a flick, not a regrip.
    expect(executionCost("r U R' U' M U R U' R'")).toBe(9.9);
    // The algorithm most use for a case isn't dearer than a rare one with S turns (it was, by half).
    expect(executionCost("r U R' U' M U R U' R'")!).toBeLessThan(executionCost("R' F R S R' F' R S'")!);
    // The grip an algorithm starts in is free, whichever of R, r, L and l comes first.
    expect(executionCost("r U r'")).toBe(executionCost("R U R'"));
    // The other hand's wrist is the dearer one, by `offHand`.
    expect(executionCost("L' U' L U")!).toBeGreaterThan(executionCost("R U R' U'")!);
    expect(executionCost("L' U' L U", { weights: { offHand: 1 } })).toBe(executionCost("R U R' U'"));
  });

  test("what cubers find easy or awkward: triggers, two kinds of turn, wide u, B", () => {
    const plain = { trigger: 0, twoGen: 1, wide: 0, back: 0 };
    // (Both off unless asked for: they follow what's popular, and cost agreement with the timed algorithms.)
    expect(EXECUTION_WEIGHTS).toMatchObject({ trigger: 0, twoGen: 1 });
    // A trigger inside an algorithm comes off; an algorithm of R and U alone is cheaper all through.
    expect(executionCost("F R U R' U' F'", { weights: { ...plain, trigger: 0.5 } })).toBe(executionCost("F R U R' U' F'", { weights: plain })! - 0.5);
    expect(executionCost("R U R' U R U2 R'", { weights: { ...plain, twoGen: 0.9 } })!).toBeLessThan(executionCost("R U R' U R U2 R'", { weights: plain })!);
    expect(executionCost("F R U R' U' F'", { weights: { ...plain, twoGen: 0.5 } })).toBe(executionCost("F R U R' U' F'", { weights: plain }));
    // A wide u is dearer than a U, and a B than what its fingering alone makes of it.
    expect(executionCost("R u R'")!).toBeGreaterThan(executionCost("R U R'")!);
    expect(executionCost("R u R'")).toBe(4.4);
    expect(executionCost("R B R'")).toBe(3.7);
    // An F' before any R is the right thumb's, as it was.
    expect(executionCost("D F' D'")).toBe(4.9);
    // Triggers: mirrors and inverses too; one that ends on the AUF isn't turned whole.
    for (const t of ["L' U' L U", "U' R' U R", "U L U' L'", "r U r' U'", "L F' L' F"]) expect(executionCost(`F ${t} F`, { weights: { ...plain, trigger: 0.5 } })).toBe(executionCost(`F ${t} F`, { weights: plain })! - 0.5);
    expect(executionCost("F R U R' U'", { weights: { ...plain, trigger: 0.5 } })).toBe(executionCost("F R U R' U'", { weights: plain }));
    expect(executionCost("R B R'", { weights: { ...plain, back: 1 } })).toBe(executionCost("R B R'", { weights: plain })! + 1);
  });

  test("an AUF is left out unless asked for", () => {
    expect(executionCost("U R U R' U'")).toBe(executionCost("R U R'"));
    expect(executionCost("U R U R' U'", { countAuf: true })!).toBeGreaterThan(executionCost("R U R'")!);
    expect(executionCost("U2")).toBe(0);
    // A y before the first turn is an AUF too; a rotation after the last is never turned.
    expect(executionCost("y R U2 R' U' R U' R' y'")).toBe(executionCost("R U2 R' U' R U' R'"));
    expect(executionCost("y U R U R' U' y'")).toBe(executionCost("R U R'"));
    expect(executionCost("y2")).toBe(0);
    expect(executionCost("R U R' x", { countAuf: true })).toBe(executionCost("R U R'", { countAuf: true }));
    expect(executionCost("y R U R'", { countAuf: true })!).toBeGreaterThan(executionCost("R U R'", { countAuf: true })! + 2);
    expect(executionCost("R U y R U R'")!).toBeGreaterThan(executionCost("R U R U R'")!);
    // However the AUF is written: several U turns, rotations among them.
    expect(executionCost("U U R U R'")).toBe(executionCost("R U R'"));
    expect(executionCost("U y U R U R'")).toBe(executionCost("R U R'"));
    expect(executionCost("R U R' y U")).toBe(executionCost("R U R'"));
    expect(executionCost("U z' R U R' F z U")).toBe(executionCost("z' R U R' F"));
    expect(executionCost("y U")).toBe(0);
    // Only a U: a u or a d is the algorithm's; and a y behind another rotation is no AUF.
    expect(executionCost("u R U R'")!).toBeGreaterThan(executionCost("R U R'")!);
    expect(executionCost("x y R U R'")!).toBeGreaterThan(executionCost("x R U R'")!);
    expect(executionCost("U U R U R'", { countAuf: true })!).toBeGreaterThan(executionCost("U R U R'")!);
    expect(executionCost("R U R' U'", { countAuf: true })!).toBeGreaterThan(executionCost("R U R' U'")!);
  });

  test("moves or text, and null for what isn't an algorithm", () => {
    expect(executionCost(parseAlg("R U R' U'"))).toBe(executionCost("R U R' U'"));
    expect(executionCost("Rw U Rw'")).toBe(executionCost("r U r'"));
    expect(executionCost("R Q")).toBeNull();
    expect(executionCost("")).toBe(0);
  });

  test("weights are the caller's to change", () => {
    expect(executionCost("R2 U2 R2", { weights: { double: 3 } })!).toBeGreaterThan(executionCost("R2 U2 R2")!);
    expect(executionCost("R U R'", { weights: EXECUTION_WEIGHTS })).toBe(executionCost("R U R'"));
    // A weight that isn't one is the default.
    for (const double of [undefined, NaN, -1, Infinity]) expect(executionCost("R2 U2 R2", { weights: { double } })).toBe(executionCost("R2 U2 R2"));
    expect(Object.isFrozen(EXECUTION_WEIGHTS)).toBe(true);
  });
});
