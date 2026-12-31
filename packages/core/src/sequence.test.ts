import { describe, expect, it } from "bun:test";
import { FRAMES, IDENTITY_FRAME, SequenceTracker, applyMoves, formatAlg, parseAlg, solvedState, statesEqual, toFaceTurns, turnArrow } from "./index";

const S = solvedState();
const feed = (t: SequenceTracker, moves: string) => parseAlg(moves).map((m) => t.push(m)).at(-1)!;

describe("following a scramble", () => {
  it("counts moves, half turns done as quarters either way, and completes", () => {
    const t = new SequenceTracker("R U2 F'", S);
    expect(t.progress.tokens).toEqual(["current", "todo", "todo"]);
    let p = feed(t, "R U");
    expect(p.done).toBe(1);
    expect(p.partial).toBe(true);
    expect(p.tokens).toEqual(["done", "partial", "todo"]);
    p = feed(t, "U F'");
    expect(p.complete).toBe(true);
    const back = new SequenceTracker("R U2", S);
    expect(feed(back, "R U' U'").complete).toBe(true); // U2 as U' U'
  });

  it("opposite faces in the other order are fine", () => {
    const t = new SequenceTracker("R L' U", S);
    const p = feed(t, "L'");
    expect(p.undo).toEqual([]);
    expect(feed(t, "R U").complete).toBe(true);
  });

  it("moves on one axis in any order, interleaved: R2 L2 done as L R L R — no undo, both half done show partial, the arrows finish them", () => {
    const t = new SequenceTracker("F R2 L2 U", S);
    feed(t, "F");
    let p = feed(t, "L");
    expect(p.undo).toEqual([]);
    expect(p.tokens).toEqual(["done", "current", "partial", "todo"]);
    expect(t.nextTurn?.kind).toBe("finish");
    expect(t.nextTurn?.arrows).toEqual([turnArrow({ family: "L", amount: 1 })]);
    p = feed(t, "R");
    expect(p.undo).toEqual([]);
    expect(p.tokens).toEqual(["done", "partial", "partial", "todo"]);
    expect(t.nextTurn?.arrows.length).toBe(2); // the rest of both
    p = feed(t, "L");
    expect(p.tokens).toEqual(["done", "partial", "done", "todo"]);
    expect(t.nextTurn?.arrows).toEqual([turnArrow({ family: "R", amount: 1 })]);
    p = feed(t, "R");
    expect(p.tokens).toEqual(["done", "done", "done", "current"]);
    expect(p.done).toBe(3);
    expect(t.nextTurn?.kind).toBe("next");
    expect(feed(t, "U").complete).toBe(true);
    expect(t.nextTurn).toBeNull();
    // Either way round, and the second face first in full.
    const u = new SequenceTracker("R2 L2", S);
    expect(feed(u, "R' L2").tokens).toEqual(["partial", "done"]);
    expect(feed(u, "R'").complete).toBe(true);
    const v = new SequenceTracker("U D'", S);
    expect(feed(v, "D'").tokens).toEqual(["current", "done"]);
    expect(v.nextTurn?.kind).toBe("next");
  });

  it("another face in the middle of a half turn is a slip: undo it, then finish the half turn", () => {
    const t = new SequenceTracker("L2 U2", S);
    let p = feed(t, "L U");
    expect(formatAlg(p.undo)).toBe("U'");
    expect(p.wrongWay).toBe(false);
    expect(t.nextTurn?.kind).toBe("undo");
    p = feed(t, "U'");
    expect(p.undo).toEqual([]);
    expect(p.tokens).toEqual(["partial", "todo"]);
    expect(t.nextTurn?.kind).toBe("finish");
    expect(feed(t, "L U2").complete).toBe(true);
  });

  it("a face of the axis still to do, turned the wrong way, is no slip either", () => {
    const t = new SequenceTracker("R L", S);
    const p = feed(t, "L'");
    expect(p.wrongWay).toBe(true);
    expect(p.tokens).toEqual(["current", "wrong-way"]);
    expect(t.nextTurn?.kind).toBe("wrong-way");
    expect(feed(t, "L2 R").complete).toBe(true);
  });

  it("a slip gives the undo; fixing it puts the cube back on track", () => {
    const t = new SequenceTracker("R U F", S);
    feed(t, "R");
    let p = feed(t, "F");
    expect(formatAlg(p.undo)).toBe("F'");
    expect(p.done).toBe(1);
    p = feed(t, "U");
    expect(formatAlg(p.undo)).toBe("U' F'");
    p = feed(t, "U' F'");
    expect(p.undo).toEqual([]);
    expect(feed(t, "U F").complete).toBe(true);
  });

  it("a long slip asks for a reset", () => {
    const t = new SequenceTracker("R", S, { maxCorrection: 3 });
    expect(feed(t, "U F D B").needsReset).toBe(true);
  });

  it("algorithms with slices and rotations are followed as the face turns the cube reports", () => {
    const t = new SequenceTracker("M' U M", applyMoves(S, "R"));
    // M' = R' L + x: the cube reports R' and L (any order), then the U of the rotated grip, …
    const p = feed(t, "L R'");
    expect(p.tokens[0]).toBe("done");
    expect(t.steps.length).toBe(5);
  });

  it("starts from how the cube is held (after an algorithm with a net rotation)", () => {
    // After M' (net x) the holder's U is the cube's F: the next "U" is reported as F.
    const { frame } = toFaceTurns("M'");
    const t = new SequenceTracker("U R", S, { frame });
    expect(t.steps.map((s) => formatAlg([s.move]))).toEqual(["F", "R"]);
    expect(feed(t, "F R").complete).toBe(true);
  });

  it("the move due turned the wrong way is no slip: that move shows it, turning on (or back) fixes it", () => {
    const t = new SequenceTracker("R U F", S);
    feed(t, "R");
    let p = feed(t, "U'");
    expect(p.wrongWay).toBe(true);
    expect(p.tokens).toEqual(["done", "wrong-way", "todo"]);
    expect(t.nextTurn?.kind).toBe("wrong-way");
    // U' instead of U: two quarter turns the way U goes to where it should be.
    expect(t.nextTurn?.arrows[0].quarters).toBe(-2 * Math.sign(turnArrow({ family: "U", amount: -1 }).quarters));
    p = feed(t, "U U"); // on round the right way
    expect(p.wrongWay).toBe(false);
    expect(p.tokens).toEqual(["done", "done", "current"]);
    const other = new SequenceTracker("R U F", S);
    p = feed(other, "L");
    expect(p.wrongWay).toBe(false); // another face: a real slip
    expect(p.undo.length).toBe(1);
  });
});

describe("following an algorithm on a smart 2x2", () => {
  it("is followed in the turns the cube reports, each one a written move's", () => {
    const t = new SequenceTracker("R U' L' U R' U' L", S, { pocket: true });
    expect(formatAlg(t.steps.map((s) => s.move))).toBe("R U' R' F R' F' R");
    expect(t.steps.map((s) => s.token)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    let p = feed(t, "R U' R'"); // the L' is the cube's R'
    expect(p.undo).toEqual([]);
    expect(p.tokens).toEqual(["done", "done", "done", "current", "todo", "todo", "todo"]);
    p = feed(t, "U"); // the U as written — to the cube, as it now stands, not the turn due
    expect(p.undo.length).toBe(1);
    p = feed(t, "U' F R' F' R");
    expect(p.complete).toBe(true);
  });

  it("without the option the same turns are a slip", () => {
    const t = new SequenceTracker("R U' L' U R' U' L", S);
    expect(feed(t, "R U' R'").undo.length).toBe(1);
  });

  it("a rotation written first is where the cube's layers are from then on", () => {
    const t = new SequenceTracker("y2 L' U' L U' L' U2 L", S, { pocket: true });
    // (y2: the L is the cube's own R — as written from there.)
    expect(formatAlg(t.steps.map((s) => s.move))).toBe("R' U' R U' R' U2 R");
    expect(feed(t, "R' U' R U' R' U U R").complete).toBe(true);
    expect(t.progress.tokens[0]).toBe("done");
  });

  it("the next turn's arrow is on the layer written, where the cube's own faces then are", () => {
    const t = new SequenceTracker("L F", S, { pocket: true });
    expect(t.nextTurn?.arrows).toEqual([turnArrow({ family: "L", amount: 1 })]);
    feed(t, "R");
    // Held on as the L left it: the front is the cube's own top.
    expect(t.nextTurn?.arrows).toEqual([turnArrow({ family: "U", amount: 1 })]);
  });
});

describe("a slip on a smart 2x2", () => {
  it("is taken back by the layers as the algorithm is written from there, not as the cube calls them", () => {
    const t = new SequenceTracker("L U F", S, { pocket: true });
    feed(t, "R"); // the L
    const p = feed(t, "U"); // to the cube its U — in the hands, as the L left it, the front
    expect(formatAlg(p.undo)).toBe("U'");
    expect(formatAlg(p.undoHeld!)).toBe("F'");
    expect(feed(t, "U'").undoHeld).toEqual([]);
    expect(feed(t, "F").tokens).toEqual(["done", "done", "current"]); // the U as written: the cube's F
  });

  it("is in the cube's own letters before anything moved it", () => {
    expect(formatAlg(feed(new SequenceTracker("L U F", S, { pocket: true }), "F").undoHeld!)).toBe("F'");
  });

  it("after the last move: as the cube is then held", () => {
    const t = new SequenceTracker("L", S, { pocket: true });
    feed(t, "R");
    expect(formatAlg(feed(t, "F").undoHeld!)).toBe("D'");
  });
});

describe("one face turned by two moves in a row", () => {
  it("is followed quarter by quarter, never off the path (U2 y U2)", () => {
    const t = new SequenceTracker("U2 y U2 R", S);
    for (const m of ["U", "U", "U"]) expect(feed(t, m).undo).toEqual([]);
    const p = feed(t, "U");
    expect(p.undo).toEqual([]);
    expect(p.done).toBe(2);
    expect(feed(t, "B").complete).toBe(true); // (after the y the R written is the cube's B)
  });

  it("the other way round too, and a turn of another face is still a slip", () => {
    const t = new SequenceTracker("U2 y U R", S);
    expect(feed(t, "U'").undo).toEqual([]); // U2 U: one quarter back does it
    expect(t.progress.done).toBe(2);
    const off = new SequenceTracker("U2 y U R", S);
    feed(off, "U");
    expect(feed(off, "F").undo.length).toBe(1);
  });

  it("a 2x2's R2 L2 — to the cube its R all the way round", () => {
    const t = new SequenceTracker("F R2 L2 U", S, { pocket: true });
    feed(t, "F");
    for (const m of ["R", "R", "R"]) expect(feed(t, m).undo).toEqual([]);
    expect(feed(t, "R").done).toBe(3);
  });
});

describe("a face turned by two moves in a row: the arrow, and what is done", () => {
  const cw = (family: "R" | "U") => [turnArrow({ family, amount: 1 })];

  it("the rest of the move under way goes on the way it was started (a 2x2's R2 L2 at three quarters)", () => {
    const t = new SequenceTracker("F R2 L2 U", S, { pocket: true });
    const p = feed(t, "F R R R");
    expect(p.tokens).toEqual(["done", "done", "partial", "todo"]);
    expect(t.nextTurn).toMatchObject({ kind: "finish", arrows: cw("R"), token: 2 });
    expect(feed(t, "R").tokens).toEqual(["done", "done", "done", "current"]);
    expect(feed(t, "U").complete).toBe(true); // (turned over by the R2 L2: the U written is the cube's own bottom — its U to it)
  });

  it("U2 y U2 at three quarters: on, not back; U y U2 at two: on", () => {
    const t = new SequenceTracker("U2 y U2 R", S);
    feed(t, "U U U");
    expect(t.nextTurn).toMatchObject({ kind: "finish", arrows: cw("U"), token: 2 });
    const u = new SequenceTracker("U y U2 R", S);
    expect(feed(u, "U U").tokens).toEqual(["done", "done", "partial", "todo"]);
    expect(u.nextTurn).toMatchObject({ kind: "finish", arrows: cw("U"), token: 2 });
  });

  it("moves that leave the cube as it was are still to be made: nothing is done before its turn", () => {
    // (To a 2x2 an R2 L2 is no turn at all — but the hands have turned the cube over, and the moves after are written for that.)
    const t = new SequenceTracker("F R2 L2 U R", S, { pocket: true });
    expect(feed(t, "F")).toMatchObject({ done: 1, tokens: ["done", "current", "todo", "todo", "todo"] });
    const r = new SequenceTracker("U R L' F", S, { pocket: true });
    expect(feed(r, "U").done).toBe(1);
    expect(feed(r, "R").done).toBe(2);
    expect(feed(r, "R'").done).toBe(3);
    const c = new SequenceTracker("R U2 y U2 F", S);
    expect(feed(c, "R").done).toBe(1);
    expect(feed(c, "U U").done).toBe(2);
    expect(feed(c, "U U").done).toBe(3);
  });

  it("taken back, it is the last point before", () => {
    const t = new SequenceTracker("R U2 y U2 F", S);
    feed(t, "R U U U U");
    expect(feed(t, "U U").done).toBe(2);
  });

  it("a face's quarter turns are made in their turn: the first of them before another face's is no slip, a later one is", () => {
    const m = new SequenceTracker("M R' U", S); // to the cube: L' R, then R'
    expect(feed(m, "R").undo).toEqual([]); // the M's own R before its L'
    expect(feed(m, "L'").done).toBe(2);
    expect(feed(m, "R'").done).toBe(3);
    const d = new SequenceTracker("U D U' R", S);
    expect(formatAlg(feed(d, "D U'").undo)).toBe("U");
    expect(formatAlg(feed(new SequenceTracker("F U D U' R", S), "U'").undo)).toBe("U");
  });
});

describe("a face turned by several moves: past them, out of their order", () => {
  const arrow = (family: "U" | "D" | "R" | "F", amount: 1 | -1) => [turnArrow({ family, amount })];

  it("is not complete a quarter past its last turn — the arrow leads back", () => {
    const t = new SequenceTracker("R U2 y U2", S);
    expect(feed(t, "R U U U U").complete).toBe(true);
    let p = feed(t, "U");
    expect(p).toMatchObject({ complete: false, done: 2, tokens: ["done", "done", "done", "partial"] });
    expect(t.nextTurn).toMatchObject({ kind: "finish", arrows: arrow("U", -1) });
    expect(feed(t, "U'").complete).toBe(true);
    // Taken back a quarter: on again.
    p = feed(t, "U'");
    expect(p.complete).toBe(false);
    expect(t.nextTurn).toMatchObject({ kind: "finish", arrows: arrow("U", 1) });
    expect(feed(t, "U").complete).toBe(true);
  });

  it("the same on a 2x2 (R2 L2), and with a move after them", () => {
    const t = new SequenceTracker("F R2 L2", S, { pocket: true });
    expect(feed(t, "F R R R R").complete).toBe(true);
    expect(feed(t, "R'").complete).toBe(false);
    expect(feed(t, "R").complete).toBe(true);
    const u = new SequenceTracker("R U2 y U2 F", S);
    feed(u, "R U U U U");
    expect(feed(u, "U'").tokens).toEqual(["done", "done", "done", "partial", "todo"]);
    expect(u.nextTurn).toMatchObject({ kind: "finish", arrows: arrow("U", 1), token: 3 });
  });

  it("made before a move of another face on its axis: that move is the one due, not the face again", () => {
    const t = new SequenceTracker("D U2 y U2 R", S);
    const p = feed(t, "U U"); // the first U2, before the D
    expect(p.undo).toEqual([]);
    expect(p.tokens).toEqual(["current", "done", "todo", "todo", "todo"]);
    expect(t.nextTurn).toMatchObject({ kind: "next", arrows: arrow("D", 1), token: 0 });
    expect(feed(t, "D").done).toBe(2);
    const d = new SequenceTracker("D' U' D2 R", S);
    feed(d, "D' U' D D U"); // the U' taken back after the D2
    expect(d.nextTurn).toMatchObject({ kind: "next", arrows: arrow("U", -1), token: 1 });
  });

  it("which of its steps the face is on is kept from turn to turn: the nearest on from the steps made, not the last it could be", () => {
    // One quarter into the first U2 (not: one back from both made).
    const t = new SequenceTracker("D U2 y U2 R", S);
    expect(feed(t, "U").tokens).toEqual(["current", "partial", "todo", "todo", "todo"]);
    expect(t.nextTurn).toMatchObject({ kind: "finish", arrows: arrow("U", 1), token: 1 });
    // The first made, a quarter into the second — with the D before them still to do.
    expect(feed(t, "U U").tokens).toEqual(["current", "done", "todo", "partial", "todo"]);
    expect(t.nextTurn).toMatchObject({ kind: "finish", arrows: arrow("U", 1), token: 3 });
  });

  it("a turn that is neither the face's next step nor on its way is a slip to take back — never an arrow of no turn", () => {
    const t = new SequenceTracker("U' D' z2 U R", S); // to the cube: U' D' D, then L
    const p = feed(t, "D'"); // the D' before the U': made; and again: past it
    expect(p.undo).toEqual([]);
    const off = feed(t, "D'");
    expect(formatAlg(off.undo)).toBe("D");
    expect(t.nextTurn?.arrows.every((a) => a.quarters !== 0)).toBe(true);
  });
});

describe("a slip after slices, wide moves and rotations", () => {
  /** Follows `alg` for `done` written moves, then turns `slip` as held there. */
  const slipped = (alg: string, done: number, slip: string, frame = IDENTITY_FRAME) => {
    const t = new SequenceTracker(alg, S, { frame });
    const moves = parseAlg(alg).slice(0, done);
    const first = toFaceTurns(moves, frame);
    for (const m of [...first.moves, ...toFaceTurns(slip, first.frame).moves]) t.push(m);
    return t;
  };

  it("is in the letters of the hold, not of the centres", () => {
    const t = slipped("M' U M", 1, "F");
    expect(formatAlg(t.progress.undo)).not.toBe("F'");
    expect(formatAlg(t.progress.undoHeld)).toBe("F'");
    expect(formatAlg(slipped("r U R'", 1, "D").progress.undoHeld)).toBe("D'");
    expect(formatAlg(slipped("x U R'", 0, "x D").progress.undoHeld)).toBe("D'");
    expect(formatAlg(slipped("U R", 1, "F", FRAMES[7]).progress.undoHeld)).toBe("F'");
  });

  it("both outer layers turned as a slice does are the slice, where the sequence has it", () => {
    expect(formatAlg(slipped("U M' U2", 1, "M").progress.undoHeld)).toBe("M'");
    expect(formatAlg(slipped("U M' U2 M", 2, "M2").progress.undoHeld)).toBe("M2");
    expect(formatAlg(slipped("U R U2", 1, "M").progress.undoHeld)).toBe("R' L"); // no M in it
    expect(formatAlg(slipped("U M' U2", 1, "F S").progress.undoHeld)).toBe("B'"); // an M, but no S: F, then F' B
    expect(formatAlg(slipped("U S' U2", 1, "S").progress.undoHeld)).toBe("S'");
  });

  it("the moves before it back are lettered as it left the cube, and taking them back is the way back", () => {
    const t = slipped("U M' U2", 1, "M U R");
    expect(formatAlg(t.progress.undoHeld)).toBe("R' U' M'");
    expect(t.nextTurn).toEqual({ kind: "undo", arrows: [turnArrow(parseAlg("R'")[0], t.progress.held)], token: null });
    for (const m of toFaceTurns("R' U'", t.progress.held).moves) t.push(m);
    expect(formatAlg(t.progress.undoHeld)).toBe("M'");
    expect(t.nextTurn?.arrows[0].layers.map(Math.abs)).toEqual([0]);
    for (const m of toFaceTurns("M'", t.progress.held).moves) t.push(m);
    expect(t.progress.undo).toEqual([]);
    expect(t.progress.done).toBe(1);
  });

  it("half of a half-turn slice or wide move done: from how that left the cube", () => {
    for (const [alg, part] of [["M2 U M2 U2", "M'"], ["M2 U M2", "M"], ["r2 U", "r"], ["r2 U", "r'"], ["U E2 R", "U E'"]]) {
      const t = new SequenceTracker(alg, S);
      const { moves, frame } = toFaceTurns(part, IDENTITY_FRAME);
      for (const m of moves) t.push(m);
      expect(t.progress.undo).toEqual([]);
      expect(t.progress.held).toBe(frame);
      for (const m of toFaceTurns("F", frame).moves) t.push(m);
      expect([alg, part, formatAlg(t.progress.undoHeld)]).toEqual([alg, part, "F'"]);
    }
  });

  it("always leads back, whatever was turned", () => {
    let seed = 5;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const pick = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)];
    for (let n = 0; n < 1500; n++) {
      const words = ["U", "U'", "U2", "M", "M'", "M2", "R", "L'", "F", "r", "S'", "E", "x", "y'"];
      const alg = Array.from({ length: 6 }, () => pick(words)).join(" ");
      const slip = Array.from({ length: 1 + Math.floor(random() * 4) }, () => pick(words)).join(" ");
      const t = slipped(alg, Math.floor(random() * 6), slip, pick(FRAMES));
      const p = t.progress;
      if (!p.undo.length) continue;
      const back = applyMoves(t.state, toFaceTurns(p.undoHeld, p.held).moves);
      expect([alg, slip, statesEqual(back, applyMoves(t.state, p.undo))]).toEqual([alg, slip, true]);
    }
  });
});
