import { describe, expect, it } from "bun:test";
import { type State, CORNER_FACELETS, FACES, FRAMES, applyMove, applyMoves, colorOf, fromCubies, isPocketSolved, parseAlg, pocketFacelets, solvedState, toCubies } from "@cubecore/core";
import { randomPocketState, solvePocket } from "./pocket";
import { type PocketColour, type PocketGoal, pocketGoalCase, pocketGoalCounts, pocketGoalDistance, pocketGoalDone, pocketGoalSolutions } from "./pocketGoals";
import { seededRandom } from "./protocol";

const TURNS = parseAlg("R R2 R' U U2 U' F F2 F'");
const COLOURS: PocketColour[] = [null, "U", "R", "F", "D", "L", "B"];
const GOALS: PocketGoal[] = ["face", "layer", "solved"];
/** The cube held another way, and turned on its other faces: the same position to a 2x2. */
const HELD = ["", "x", "y'", "z2 y", "x' z", "L", "B' D", "L2 x B"];

/** How many sequences of up to `most` turns, no face twice running, make the goal at their last turn and not before. */
function counted(state: State, goal: PocketGoal, colour: PocketColour, most: number): number {
  let n = 0;
  const go = (at: State, left: number, before: string): void => {
    if (pocketGoalDone(at, goal, colour)) {
      n++;
      return;
    }
    if (left === 0) return;
    for (const t of TURNS) if (t.family !== before) go(applyMove(at, t), left - 1, t.family);
  };
  go(state, most, "");
  return n;
}

/** The distance by trying every sequence of turns, shortest first. */
function searched(state: State, goal: PocketGoal, colour: PocketColour, limit: number): number {
  let layer = [state];
  const seen = new Set([pocketFacelets(state)]);
  for (let depth = 0; depth <= limit; depth++) {
    if (layer.some((s) => pocketGoalDone(s, goal, colour))) return depth;
    const next: State[] = [];
    for (const s of layer)
      for (const turn of TURNS) {
        const after = applyMove(s, turn);
        const k = pocketFacelets(after);
        if (!seen.has(k)) (seen.add(k), next.push(after));
      }
    layer = next;
  }
  return -1;
}

describe("2x2 goals", () => {
  it("knows a face and a layer wherever they are made", () => {
    const solved = solvedState();
    for (const hold of HELD.filter((h) => !/[LBD]/.test(h))) {
      const s = applyMoves(solved, hold);
      for (const goal of GOALS) for (const colour of COLOURS) expect(pocketGoalDone(s, goal, colour), `${hold} ${goal} ${colour}`).toBe(true);
    }
    // R2 F2 R2: the faces stay whole, their layers do not.
    const bars = applyMoves(solved, "R2 F2 R2");
    expect(pocketGoalDone(bars, "face", "D")).toBe(true);
    expect(pocketGoalDone(bars, "layer", "D")).toBe(false);
    expect(pocketGoalDone(bars, "solved")).toBe(false);
    // A turn of the top: both layers still made, the cube not solved.
    const turned = applyMoves(solved, "U");
    expect(pocketGoalDone(turned, "layer", "U")).toBe(true);
    expect(pocketGoalDone(turned, "layer", "D")).toBe(true);
    expect(pocketGoalDone(turned, "layer", "F")).toBe(false);
    expect(pocketGoalDone(turned, "face", "F")).toBe(false);
    expect(pocketGoalDone(turned, "solved")).toBe(false);
    // Sune: the bottom layer only.
    const sune = applyMoves(solved, "R U R' U R U2 R'");
    expect(pocketGoalDone(sune, "layer")).toBe(true);
    expect(pocketGoalDone(sune, "layer", "U")).toBe(false);
    expect(pocketGoalDone(sune, "face", "U")).toBe(false);
  });

  it("counts every position once, the whole cube as it is known to be", () => {
    expect(pocketGoalCounts("solved")).toEqual([1, 9, 54, 321, 1847, 9992, 50136, 227536, 870072, 1887748, 623800, 2644]);
    for (const goal of ["face", "layer"] as const)
      for (const colour of COLOURS) {
        const counts = pocketGoalCounts(goal, colour);
        expect(counts.reduce((a, b) => a + b, 0), `${goal} ${colour}`).toBe(3674160);
        // Every colour is as hard as another.
        if (colour) expect(counts).toEqual(pocketGoalCounts(goal, "U"));
      }
    expect(pocketGoalCounts("face").length - 1).toBe(5);
    expect(pocketGoalCounts("face", "U").length - 1).toBe(5);
    expect(pocketGoalCounts("layer").length - 1).toBe(7);
    expect(pocketGoalCounts("layer", "U").length - 1).toBe(7);
  }, 60_000);

  // A table at a time: only a few are kept, and each takes a moment to make.
  it("measures as trying every sequence does, the cube held any way", () => {
    const random = seededRandom(11);
    const states = Array.from({ length: 8 }, (_, n) => applyMoves(randomPocketState(random), HELD[n % HELD.length]));
    for (const goal of ["face", "layer"] as const)
      for (const colour of [null, "U", "L", "F"] as const)
        for (const s of states) {
          const d = pocketGoalDistance(s, goal, colour);
          expect(d, `${goal} ${colour}`).toBe(searched(s, goal, colour, 7));
          expect(d === 0).toBe(pocketGoalDone(s, goal, colour));
        }
    for (const s of states) expect(pocketGoalDistance(s, "solved")).toBe(solvePocket(s).length);
  }, 120_000);

  it("any colour is the nearest colour", () => {
    const random = seededRandom(5);
    const states = Array.from({ length: 200 }, () => randomPocketState(random));
    for (const goal of ["face", "layer"] as const) {
      const nearest = states.map(() => 99);
      for (const colour of COLOURS.slice(1)) states.forEach((s, n) => (nearest[n] = Math.min(nearest[n], pocketGoalDistance(s, goal, colour))));
      expect(states.map((s) => pocketGoalDistance(s, goal))).toEqual(nearest);
    }
  }, 60_000);

  it("gives the shortest ways, each one different, on the cube as it is held", () => {
    const random = seededRandom(23);
    for (const goal of GOALS)
      for (const colour of [null, "D", "R"] as const)
        for (let n = 0; n < 10; n++) {
          const s = applyMoves(randomPocketState(random), HELD[n % HELD.length]);
          const d = pocketGoalDistance(s, goal, colour);
          const ways = pocketGoalSolutions(s, goal, colour, 5);
          expect(ways.length).toBeGreaterThan(0);
          expect(new Set(ways.map((w) => w.map((m) => `${m.family}${m.amount}`).join(" "))).size).toBe(ways.length);
          for (const way of ways) {
            expect(way.length).toBe(d);
            expect(way.every((m) => "RUF".includes(m.family))).toBe(true);
            expect(pocketGoalDone(applyMoves(s, way), goal, colour)).toBe(true);
          }
        }
    expect(pocketGoalSolutions(solvedState(), "layer", "D", 3)).toEqual([[]]);
  }, 60_000);

  it("gives the ways a few turns longer too: every one of them, shortest first, each making the goal at its last turn only", () => {
    const random = seededRandom(9);
    const key = (w: readonly { family: string; amount: number }[]) => w.map((m) => `${m.family}${m.amount}`).join(" ");
    for (const goal of ["face", "layer"] as const)
      for (const colour of ["U", "L", null] as const)
        for (let n = 0; n < 4; n++) {
          const s = applyMoves(randomPocketState(random), HELD[n % HELD.length]);
          const d = pocketGoalDistance(s, goal, colour);
          const ways = pocketGoalSolutions(s, goal, colour, 100000, 2);
          expect(new Set(ways.map(key)).size).toBe(ways.length);
          expect(pocketGoalSolutions(s, goal, colour, 3, 2).map(key)).toEqual(ways.slice(0, 3).map(key)); // no more than asked for
          expect(ways.map((w) => w.length)).toEqual([...ways.map((w) => w.length)].sort((a, b) => a - b));
          // The shortest among them are the ones given without `extra`.
          expect(ways.filter((w) => w.length === d).map(key)).toEqual(pocketGoalSolutions(s, goal, colour, 100000).map(key));
          for (const way of ways) {
            expect(way.length).toBeGreaterThanOrEqual(d);
            expect(way.length).toBeLessThanOrEqual(d + 2);
            expect(way.every((m, i) => "RUF".includes(m.family) && way[i - 1]?.family !== m.family)).toBe(true);
            let at = s;
            for (const [i, m] of way.entries()) {
              expect(pocketGoalDone(at, goal, colour)).toBe(false);
              at = applyMove(at, m);
              if (i === way.length - 1) expect(pocketGoalDone(at, goal, colour)).toBe(true);
            }
          }
          // Every such way: counted by trying all sequences (for the positions near enough to try).
          if (d + 2 <= 5) expect(ways.length).toBe(counted(s, goal, colour, d + 2));
        }
    expect(pocketGoalSolutions(solvedState(), "layer", "D", 10, 2)).toEqual([[]]);
    // (One turn off a layer: back is the only way within three — any other makes it before its last turn.)
    expect(pocketGoalSolutions(applyMoves(solvedState(), "R"), "layer", "D", 3, 2).map(key)).toEqual(["R-1"]);
  }, 60_000);

  it("draws a case of the length asked for, or none", () => {
    const random = seededRandom(2);
    for (const goal of GOALS)
      for (const colour of [null, "U", "L"] as const) {
        const far = pocketGoalCounts(goal, colour).length - 1;
        for (let length = 0; length <= far; length++) {
          const s = pocketGoalCase(goal, colour, length, random)!;
          expect(pocketGoalDistance(s, goal, colour), `${goal} ${colour} ${length}`).toBe(length);
        }
        expect(pocketGoalCase(goal, colour, far + 1, random)).toBeNull();
      }
    expect(isPocketSolved(pocketGoalCase("solved", null, 0)!)).toBe(true);
    // Different cases come out.
    const drawn = new Set(Array.from({ length: 20 }, () => pocketFacelets(pocketGoalCase("layer", "U", 5, random)!)));
    expect(drawn.size).toBeGreaterThan(15);
  }, 60_000);

  it("has no answer for a cube with a corner twisted in place", () => {
    const identity = Array.from({ length: 12 }, (_, i) => i);
    for (const twisted of [0, 7]) {
      const co = [0, 0, 0, 0, 0, 0, 0, 0];
      co[twisted] = 1;
      const bad = fromCubies({ frame: FRAMES[0], cp: [0, 1, 2, 3, 4, 5, 6, 7], co, ep: identity, eo: new Array<number>(12).fill(0) });
      expect(() => pocketGoalDistance(bad, "solved")).toThrow();
      expect(() => pocketGoalSolutions(bad, "layer", "U")).toThrow();
    }
  });

  it("needs no table made twice, the cube turned on every face and held every way", () => {
    // Thirteen tables are all there are, and all are kept; a distance asked again and again is read, not worked out.
    let s = solvedState();
    const turns = parseAlg("R L U B F L' R' B' L B L' B' x U z R x' z' D F2 y L");
    for (const turn of turns) {
      s = applyMove(s, turn);
      for (const colour of [null, "U", "R", "F", "D", "L", "B"] as const) for (const goal of ["face", "layer", "solved", "twisted", "short"] as const) pocketGoalDistance(s, goal, colour);
    }
    const start = performance.now();
    for (const turn of turns) {
      s = applyMove(s, turn);
      for (const colour of [null, "U", "R", "F", "D", "L", "B"] as const) for (const goal of ["face", "layer", "solved", "twisted", "short"] as const) pocketGoalDistance(s, goal, colour);
    }
    expect(performance.now() - start).toBeLessThan(150);
  }, 60_000);

  describe("a layer with a corner twisted", () => {
    /** By the definition: some corner turned a third in its place gives a layer of the colour, that corner one of its four. */
    function untwisted(state: State, colour: PocketColour): boolean {
      const c = toCubies(state)!;
      for (let corner = 0; corner < 8; corner++)
        for (const turn of [1, 2]) {
          const s = fromCubies({ ...c, co: c.co.map((t, i) => (i === corner ? (t + turn) % 3 : t)) });
          for (const of of colour ? [colour] : FACES)
            if (pocketGoalDone(s, "layer", of) && CORNER_FACELETS[corner].some((i) => FACES[colorOf(s[i])] === of)) return true;
        }
      return false;
    }

    it("is known wherever it is made, in the colour of its three corners that are right", () => {
      // What a TCLL algorithm solves: the bottom layer but for a corner (Hammer 1 of TCLL+, of TCLL−).
      for (const alg of ["R' F R F' R' F R F'", "F R' F' R F R' F' R"]) {
        const at = applyMoves(solvedState(), parseAlg(alg).reverse().map((m) => ({ ...m, amount: -m.amount as typeof m.amount })));
        for (const hold of HELD.filter((h) => !/[LBD]/.test(h))) {
          const s = applyMoves(at, hold);
          expect(pocketGoalDone(s, "twisted"), hold).toBe(true);
          expect(pocketGoalDone(s, "twisted", "D"), hold).toBe(true);
          // (These two leave the corner's other layers one corner short as well: what is twisted in other colours is the definition's to say, below.)
          expect(pocketGoalDone(s, "twisted", "U"), hold).toBe(false);
          expect(pocketGoalDone(s, "layer"), hold).toBe(false);
          expect(pocketGoalDistance(s, "twisted", "D")).toBe(0);
        }
      }
      // A layer whole is not one twisted; nor is a face with its layer not made.
      for (const alg of ["", "U", "R U R' U R U2 R'", "R2 F2 R2"]) expect(pocketGoalDone(applyMoves(solvedState(), alg), "twisted"), alg).toBe(false);
    });

    it("is what the definition says, on positions near one and far", () => {
      const random = seededRandom(31);
      let made = 0;
      for (let n = 0; n < 400; n++) {
        // (Near: a twisted layer and a few turns of it — random positions hardly ever have one.)
        const from = n % 2 ? randomPocketState(random) : applyMoves(pocketGoalCase("twisted", null, 0, random)!, TURNS.slice(0, n % 3).map(() => TURNS[Math.floor(random() * 9)]));
        for (const colour of COLOURS) {
          const is = pocketGoalDone(from, "twisted", colour);
          expect(is, `${pocketFacelets(from)} ${colour}`).toBe(untwisted(from, colour));
          if (is) made++;
        }
      }
      expect(made).toBeGreaterThan(200);
    }, 60_000);

    it("counts every position once: 5184 with it made in a colour, every colour as hard as another", () => {
      for (const colour of COLOURS) {
        const counts = pocketGoalCounts("twisted", colour);
        expect(counts.reduce((a, b) => a + b, 0), `${colour}`).toBe(3674160);
        // 4 corners × 2 twists × the other layer's 24 arrangements × 27 twists.
        if (colour) expect(counts[0]).toBe(5184);
        if (colour) expect(counts).toEqual(pocketGoalCounts("twisted", "U"));
      }
    }, 60_000);

    it("measures as trying every sequence does, any colour the nearest, and gives the ways to it", () => {
      const random = seededRandom(17);
      const states = Array.from({ length: 8 }, (_, n) => applyMoves(randomPocketState(random), HELD[n % HELD.length]));
      const key = (w: readonly { family: string; amount: number }[]) => w.map((m) => `${m.family}${m.amount}`).join(" ");
      for (const s of states) {
        let nearest = 99;
        for (const colour of [null, "U", "L", "F", "D", "R", "B"] as const) {
          const d = pocketGoalDistance(s, "twisted", colour);
          if (colour) nearest = Math.min(nearest, d);
          if (colour === null || colour === "U" || colour === "L") expect(d, `${colour}`).toBe(searched(s, "twisted", colour, 7));
          const ways = pocketGoalSolutions(s, "twisted", colour, Infinity, 1);
          expect(ways.length).toBe(counted(s, "twisted", colour, d + 1));
          expect(new Set(ways.map(key)).size).toBe(ways.length);
          for (const way of ways) {
            expect(way.length === d || way.length === d + 1).toBe(true);
            expect(pocketGoalDone(applyMoves(s, way), "twisted", colour)).toBe(true);
            expect(way.slice(0, -1).some((_, k) => pocketGoalDone(applyMoves(s, way.slice(0, k + 1)), "twisted", colour))).toBe(false);
          }
        }
        expect(pocketGoalDistance(s, "twisted")).toBe(nearest);
      }
    }, 120_000);
  });

  describe("a layer a corner short", () => {
    /** By the definition, read off each corner's stickers: three of a face's places hold pieces with the colour there that are in one arrangement of a made layer, the fourth a piece without the colour. */
    function shortBy(state: State, colour: PocketColour): boolean {
      const sticker = (i: number) => FACES[colorOf(state[i])];
      for (const of of colour ? [colour] : FACES)
        for (let face = 0; face < 6; face++) {
          const corners = CORNER_FACELETS.filter((c) => c.some((i) => Math.floor(i / 9) === face));
          for (const out of corners) {
            if (out.some((i) => sticker(i) === of)) continue;
            const rest = corners.filter((c) => c !== out);
            if (!rest.every((c) => sticker(c.find((i) => Math.floor(i / 9) === face)!) === of)) continue;
            // Around the sides: two corners that share a side show one colour on it.
            let agree = true;
            for (const a of rest)
              for (const b of rest)
                for (const i of a) for (const j of b) if (a !== b && Math.floor(i / 9) === Math.floor(j / 9) && Math.floor(i / 9) !== face && sticker(i) !== sticker(j)) agree = false;
            if (agree) return true;
          }
        }
      return false;
    }

    it("is known wherever it is made: what an LS algorithm solves, not a layer whole or twisted", () => {
      // (LS-1's first cases: the bottom layer but for a corner, which is on top.)
      for (const alg of ["F2 R2 U' R' F R' F2 R U' R'", "R U' R' U R U2 R'"]) {
        const at = applyMoves(solvedState(), parseAlg(alg).reverse().map((m) => ({ ...m, amount: (m.amount === 2 ? 2 : -m.amount) as typeof m.amount })));
        for (const hold of HELD.filter((h) => !/[LBD]/.test(h))) {
          const s = applyMoves(at, hold);
          expect(pocketGoalDone(s, "short", "D"), `${alg} ${hold}`).toBe(true);
          expect(pocketGoalDone(s, "short"), hold).toBe(true);
          expect(pocketGoalDone(s, "layer", "D"), hold).toBe(false);
          expect(pocketGoalDone(s, "twisted", "D"), hold).toBe(false);
          expect(pocketGoalDistance(s, "short", "D")).toBe(0);
        }
      }
      for (const alg of ["", "U", "R U R' U R U2 R'", "R' F R F' R' F R F'"]) expect(pocketGoalDone(applyMoves(solvedState(), alg), "short", "D"), alg).toBe(false);
    });

    it("is what the definition says, on positions near one and far; and never a layer twisted in the same colour", () => {
      const random = seededRandom(41);
      let made = 0;
      for (let n = 0; n < 400; n++) {
        const from = n % 2 ? randomPocketState(random) : applyMoves(pocketGoalCase("short", null, 0, random)!, TURNS.slice(0, n % 3).map(() => TURNS[Math.floor(random() * 9)]));
        for (const colour of COLOURS) {
          const is = pocketGoalDone(from, "short", colour);
          expect(is, `${pocketFacelets(from)} ${colour}`).toBe(shortBy(from, colour));
          if (is && colour) expect(pocketGoalDone(from, "twisted", colour) || pocketGoalDone(from, "layer", colour)).toBe(false);
          if (is) made++;
        }
      }
      expect(made).toBeGreaterThan(200);
    }, 60_000);

    it("counts every position once: 31104 with it made in a colour, every colour as hard as another", () => {
      for (const colour of COLOURS) {
        const counts = pocketGoalCounts("short", colour);
        expect(counts.reduce((a, b) => a + b, 0), `${colour}`).toBe(3674160);
        // 4 places for the corner that is out × the other five corners' 96 arrangements with it not there × 81 twists.
        if (colour) expect(counts[0]).toBe(31104);
        if (colour) expect(counts).toEqual(pocketGoalCounts("short", "U"));
      }
    }, 60_000);

    it("measures as trying every sequence does, any colour the nearest, and gives the ways to it", () => {
      const random = seededRandom(19);
      const states = Array.from({ length: 8 }, (_, n) => applyMoves(randomPocketState(random), HELD[n % HELD.length]));
      const key = (w: readonly { family: string; amount: number }[]) => w.map((m) => `${m.family}${m.amount}`).join(" ");
      for (const s of states) {
        let nearest = 99;
        for (const colour of [null, "U", "L", "F", "D", "R", "B"] as const) {
          const d = pocketGoalDistance(s, "short", colour);
          if (colour) nearest = Math.min(nearest, d);
          if (colour === null || colour === "U" || colour === "L") expect(d, `${colour}`).toBe(searched(s, "short", colour, 7));
          const ways = pocketGoalSolutions(s, "short", colour, Infinity, 1);
          expect(ways.length).toBe(counted(s, "short", colour, d + 1));
          expect(new Set(ways.map(key)).size).toBe(ways.length);
          for (const way of ways) {
            expect(pocketGoalDone(applyMoves(s, way), "short", colour)).toBe(true);
            expect(way.slice(0, -1).some((_, k) => pocketGoalDone(applyMoves(s, way.slice(0, k + 1)), "short", colour))).toBe(false);
          }
        }
        expect(pocketGoalDistance(s, "short")).toBe(nearest);
      }
    }, 120_000);
  });
});
