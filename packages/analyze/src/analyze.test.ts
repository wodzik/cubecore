import { describe, expect, it } from "bun:test";
import { applyMoves, relativeState, reframe, solvedState, statesEqual } from "@cubecore/core";
import { analyzeCross, analyzeScramble, followsThrough } from "./index";

const SCRAMBLE = "D2 R2 F2 U' B2 U L2 D' F2 U2 R' B L' D' B2 U' F' R2 B' U";
const state = applyMoves(solvedState(), SCRAMBLE);

describe("scramble analysis", () => {
  it("the rotation holds the cube with the cross face on the bottom (matches the frame the steps are written in)", () => {
    for (const face of ["D", "U", "F", "B", "L", "R"] as const) {
      const a = analyzeCross(state, face, { crosses: [face] });
      expect(a.frame.face.D).toBe(face);
      // Rotating the cube and reading it as held = the renamed state the steps are for.
      const turned = applyMoves(state, a.rotation);
      const rot = applyMoves(solvedState(), a.rotation);
      expect(statesEqual(relativeState(turned, rot), reframe(state, a.frame))).toBe(true);
    }
  }, 120_000); // the first analysis builds the F2L tables

  it("optimal F2L: every cross colour solves through; best pair order; last layer cases", () => {
    const a = analyzeScramble(SCRAMBLE);
    expect(a.byCross).toHaveLength(6);
    for (const c of a.byCross) expect(followsThrough(state, c)).toBe(true);
    const best = a.best;
    expect(best.steps[0].step).toBe("cross");
    expect(best.pairOrder).toHaveLength(4);
    expect(best.steps.some((s) => s.step === "oll")).toBe(true);
    expect(best.length).toBe(Math.min(...a.byCross.map((c) => c.length)));
  });

  it("by algorithms, from XCross, with the known cases marked", () => {
    const a = analyzeScramble(SCRAMBLE, { f2l: "algorithms", start: "xcross", crosses: ["D", "U"], known: ["OLL 27", "T", "F2L 1"] });
    for (const c of a.byCross) {
      expect(followsThrough(state, c)).toBe(true);
      expect(c.steps[0].step === "cross" && c.steps[0].slots?.length).toBe(1);
      expect(c.pairOrder).toHaveLength(3);
      for (const st of c.steps) if (st.step === "oll" && st.case !== "OLL skip") expect(typeof st.known).toBe("boolean");
    }
  });

  it("face turns only — ready for a smart cube", () => {
    const c = analyzeScramble(SCRAMBLE, { crosses: ["D"], f2l: "algorithms" }).best;
    for (const st of c.steps) expect(st.moves.every((m) => "URFDLB".includes(m.family))).toBe(true);
  });

  const USER = "U L B2 D2 F L2 F' R2 U2 R2 D2 F' L2 F' R' B R F D U2 B";
  const userState = applyMoves(solvedState(), USER);

  it("a wider search: the solve as a whole the shortest — never longer than the first shortest cross's, and it solves through", () => {
    for (const f2l of ["optimal", "algorithms"] as const) {
      const narrow = analyzeCross(userState, "U", { f2l });
      const wide = analyzeCross(userState, "U", { f2l, search: 1 });
      expect(followsThrough(userState, wide)).toBe(true);
      expect(wide.length).toBeLessThan(narrow.length);
      expect(narrow.covered).toEqual({ crosses: 1, f2l: 1 });
      // Four crosses as short, each with several ways through the pairs.
      expect(wide.covered!.crosses).toBe(4);
      expect(wide.covered!.f2l).toBeGreaterThan(4);
    }
    // The cross that leads to the short one isn't the first found.
    expect(analyzeCross(userState, "U").length).toBe(56);
    expect(analyzeCross(userState, "U", { search: 1 }).length).toBe(44);
  }, 120_000);

  it("deeper still: crosses a move longer too", () => {
    const wide = analyzeCross(userState, "U", { f2l: "algorithms", search: 1 });
    const deep = analyzeCross(userState, "U", { f2l: "algorithms", search: 2 });
    expect(followsThrough(userState, deep)).toBe(true);
    expect(deep.length).toBeLessThanOrEqual(wide.length);
    expect(deep.covered!.crosses).toBeGreaterThan(wide.covered!.crosses);
    expect(deep.length).toBe(38);
  }, 120_000);

  it("multislotting: the pairs two at a time, each two in the fewest moves", () => {
    const a = analyzeCross(userState, "U", { f2l: "multislot" });
    expect(followsThrough(userState, a)).toBe(true);
    const pairs = a.steps.filter((s) => s.step === "pairs");
    expect(pairs).toHaveLength(2);
    expect([...a.pairOrder].sort()).toEqual(["BL", "BR", "FL", "FR"]);
    // No longer than one at a time from the same cross.
    expect(a.length).toBeLessThanOrEqual(analyzeCross(userState, "U").length);
    // An odd pair (from an XCross) goes in by itself.
    const x = analyzeCross(userState, "U", { f2l: "multislot", start: "xcross" });
    expect(followsThrough(userState, x)).toBe(true);
    expect(x.steps.filter((s) => s.step === "pairs")).toHaveLength(1);
    expect(x.steps.filter((s) => s.step === "pair")).toHaveLength(1);
  }, 240_000);

  it("the last layer by the shortest of the algorithms given for its cases", () => {
    const plain = analyzeCross(userState, "U");
    const oll = plain.steps.find((s) => s.step === "oll")!;
    const pll = plain.steps.find((s) => s.step === "pll")!;
    expect([oll.step === "oll" && oll.case, pll.step === "pll" && pll.case]).toEqual(["OLL 38", "Gb"]);
    // A shorter one of the PLL's (12 turns against 16 with the turn of the top), one that isn't its, and no algorithm at all.
    const shorter = "R2 F2 U R2 D' R2 D B2 U' B2 F2 R2";
    const a = analyzeCross(userState, "U", { lastLayerAlgs: { Gb: ["R U R' U'", "nothing", shorter], "OLL 38": ["R U R'"] } });
    expect(followsThrough(userState, a)).toBe(true);
    expect(a.steps.find((s) => s.step === "pll")).toMatchObject({ case: "Gb", alg: expect.stringContaining(shorter) });
    expect(a.steps.find((s) => s.step === "oll")).toEqual(oll);
    expect(plain.length - a.length).toBeGreaterThanOrEqual(3);
    // One as long as the case's own isn't taken for it.
    expect(analyzeCross(userState, "U", { lastLayerAlgs: { Gb: ["R' U' R U D' R2 U R' U R U' R U' R2 D"] } }).steps).toEqual(plain.steps);
    // Another OLL algorithm leaves another PLL: taken where both together are shorter, never where longer.
    const olls = ["F R U' R' S U' R U R' f'", "r U R' U' r' F R U R U' R' F'", "R' U' R2 B U B' U' R2 U2 R", "R U R' U F' U F U2 R U' R'"];
    const b = analyzeCross(userState, "U", { lastLayerAlgs: { "OLL 38": olls } });
    expect(followsThrough(userState, b)).toBe(true);
    expect(b.length).toBeLessThanOrEqual(plain.length);
    expect(analyzeCross(userState, "U", { lastLayerAlgs: {} }).steps).toEqual(plain.steps);
  }, 120_000);

  it("a search width that isn't one: as the narrowest; what isn't a list of algorithms: passed over", () => {
    const plain = analyzeCross(userState, "U", { f2l: "algorithms" });
    expect(analyzeCross(userState, "U", { f2l: "algorithms", search: 7 as never }).steps).toEqual(plain.steps);
    expect(analyzeCross(userState, "U", { f2l: "algorithms", lastLayerAlgs: { Gb: "R U" as never, "OLL 38": [null as never, "", "x"] } }).steps).toEqual(plain.steps);
  }, 120_000);

  it("the steps' moves are the caller's own: changing them leaves the next analysis as it was", () => {
    const algs = { Gb: ["R2 F2 U R2 D' R2 D B2 U' B2 F2 R2"], "OLL 38": ["F R U' R' S U' R U R' f'"] };
    const first = analyzeCross(userState, "U", { lastLayerAlgs: algs });
    const steps = JSON.stringify(first.steps);
    for (const st of first.steps) st.moves.reverse();
    const again = analyzeCross(userState, "U", { lastLayerAlgs: algs });
    expect(JSON.stringify(again.steps)).toBe(steps);
    expect(followsThrough(userState, again)).toBe(true);
  }, 120_000);
});
