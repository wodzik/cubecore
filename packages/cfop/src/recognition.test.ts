import { describe, expect, it } from "bun:test";
import { applyMoves, colorAt, invert, solvedState, toFaceTurns } from "@cubecore/core";
import { OLL_CASES, PLL_CASES, recognizePll } from "./cases";
import { ollLookalikes, pllFeatures, preAufs, topPattern } from "./recognition";

const AUFS = ["", "U", "U2", "U'"];
/** The last layer as `pre`, then `alg`, solves it (centres stay home: rotations become the grip). */
const caseState = (alg: string, pre = "", post = "") => applyMoves(solvedState(), invert(toFaceTurns(`${pre} ${alg} ${post}`).moves));
const byId = (id: string) => [...OLL_CASES, ...PLL_CASES].find((c) => c.id === id)!;

describe("top pattern", () => {
  it("is the same seen from any side, and whatever the permutation", () => {
    const kase = byId("OLL 33");
    const want = topPattern(caseState(kase.alg));
    for (const pre of AUFS) for (const post of AUFS) for (const pll of [PLL_CASES[0].alg, PLL_CASES[9].alg]) {
      expect(topPattern(caseState(`${kase.alg} ${post} ${pll}`, pre))).toBe(want);
    }
  });

  it("solved: every top sticker", () => {
    expect(topPattern(solvedState())).toBe("11111111");
  });
});

describe("OLL lookalikes (same top pattern)", () => {
  it("OCLL: no corners oriented (21, 22) and one (26, 27) are told apart only by the sides", () => {
    expect(ollLookalikes("OLL 21").map((c) => c.id)).toEqual(["OLL 21", "OLL 22"]);
    expect(ollLookalikes("OLL 26").map((c) => c.id)).toEqual(["OLL 26", "OLL 27"]);
  });

  it("split all 57 cases: each is among its own lookalikes, which all share its top pattern", () => {
    const seen = new Set<string>();
    for (const kase of OLL_CASES) {
      const family = ollLookalikes(kase.id);
      expect(family.map((c) => c.id)).toContain(kase.id);
      const pattern = topPattern(caseState(kase.alg));
      for (const other of family) expect(topPattern(caseState(other.alg))).toBe(pattern);
      seen.add(family.map((c) => c.id).join());
    }
    expect([...seen].reduce((n, f) => n + f.split(",").length, 0)).toBe(57);
  });

  it("an unknown id: none", () => {
    expect(ollLookalikes("T")).toEqual([]);
  });
});

describe("pre-AUFs", () => {
  it("every PLL, from every side: the turn it was set up with is among them, and so is the recogniser's", () => {
    for (const kase of PLL_CASES) {
      for (const pre of AUFS) for (const post of AUFS) {
        const s = caseState(kase.alg, pre, post);
        const got = preAufs(s, kase.alg);
        expect(got).toContain(pre);
        expect(got).toContain(recognizePll(s)!.preAuf);
      }
    }
  });

  it("an asymmetric case has one; Z and E two; H and the Ns any", () => {
    const count = (id: string) => preAufs(caseState(byId(id).alg, "U"), byId(id).alg).length;
    expect(count("Ja")).toBe(1);
    expect(count("T")).toBe(1);
    for (const id of ["Z", "E"]) expect(count(id)).toBe(2);
    for (const id of ["H", "Na", "Nb"]) expect(count(id)).toBe(4);
  });

  it("an algorithm that ends with the cube turned (Ja without its closing x'): still found", () => {
    const alg = "x R2 F R F' R U2 r' U r U2";
    expect(preAufs(caseState(byId("Ja").alg, "U2", "U"), alg)).toEqual(["U2"]); // a final U turn needed too
  });

  it("an algorithm that doesn't solve the case: none", () => {
    expect(preAufs(caseState(byId("Ja").alg), byId("T").alg)).toEqual([]);
  });

  it("in the order none, U, U2, U'", () => {
    expect(preAufs(caseState(byId("H").alg), byId("H").alg)).toEqual(AUFS);
  });
});

describe("PLL features (the side stickers that tell the case)", () => {
  const count = (id: string) => pllFeatures(caseState(byId(id).alg)).length;

  it("headlights, blocks and bars: Aa a block, headlights, a block (6); T the same", () => {
    expect(count("Aa")).toBe(6);
    expect(count("T")).toBe(6);
    expect(count("F")).toBe(3);
  });

  it("E (nothing alike on a side), H, Z and the U perms (headlights on three sides or more: the edges tell them): every side sticker", () => {
    for (const id of ["E", "H", "Z", "Ua", "Ub"]) expect(count(id)).toBe(12);
  });

  it("tell every case apart: no two cases' pictures alike (U perms show their edges)", () => {
    const seen = new Map<string, string>();
    for (const kase of PLL_CASES) {
      const s = caseState(kase.alg);
      const shown = new Set(pllFeatures(s));
      const key = [18, 19, 20, 9, 10, 11, 45, 46, 47, 36, 37, 38].map((f) => (shown.has(f) ? colorAt(s, f) : "_")).join("");
      expect(seen.get(key) ?? kase.id).toBe(kase.id);
      seen.set(key, kase.id);
    }
  });

  it("are side stickers of the top layer, the same seen from any side", () => {
    const sides = new Set([18, 19, 20, 9, 10, 11, 45, 46, 47, 36, 37, 38]);
    for (const kase of PLL_CASES) {
      const f = pllFeatures(caseState(kase.alg));
      expect(f.length).toBeGreaterThan(0);
      for (const x of f) expect(sides.has(x)).toBe(true);
      for (const pre of AUFS) expect(pllFeatures(caseState(kase.alg, pre)).length).toBe(f.length);
    }
  });
});
