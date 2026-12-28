/**
 * Scramble analysis for CFOP (in the spirit of speedcubedb.com/analyze):
 * for each cross colour, a good way through — the cross (or XCross…), the
 * F2L pairs in the best order, the last layer with its cases — so an app
 * can show the optimal cross, the recommended first pair, the pair order,
 * which cases come up, and how much of it the solver's own algorithms
 * cover.
 *
 *   const a = analyzeScramble("R U2 F' …", { f2l: "optimal", start: "cross" });
 *   a.best                 // the shortest analysis over the six cross colours
 *   a.byCross[0].steps     // [{ step: "cross", moves }, { step: "pair", slot: "FL", moves, case? }, … { step: "oll", case } …]
 *   a.byCross[0].rotation  // "x2" — hold like this (cross on the bottom), then do the moves as written
 *
 * F2L modes:
 *   "optimal"     each pair the fewest moves that keep the cross and the pairs
 *                 already in (StageSolver), over all 24 pair orders;
 *   "algorithms"  each pair its F2L case's algorithm (pre-AUF + alg), over all
 *                 orders; a pair not in one of the 41 cases (a piece stuck in
 *                 another slot) falls back to the fewest-moves insertion.
 *   "multislot"   the pairs two at a time, each two the fewest moves together.
 * The last layer always goes by OLL + PLL algorithms (+ AUF) — the shortest of
 * those given for a case (`lastLayerAlgs`), where some are.
 *
 * `search` widens what is compared, the solve as a whole the shortest: every
 * shortest cross (1), crosses a move longer too (2), and with each several
 * ways through the pairs — one F2L as short as another leaves another last
 * layer. Off (0), the first shortest cross and the shortest F2L are taken,
 * whatever last layer they lead to.
 */

import {
  FRAMES,
  type Face,
  type Frame,
  type Move,
  PIECE,
  type Piece,
  type StageDef,
  type State,
  applyMoves,
  applyPermutation,
  checks,
  isSolved,
  moveCount,
  parseAlg,
  reframe,
  simplify,
  solvedState,
  toFaceTurns,
} from "@cubecore/core";
import { type F2LSlot, recognizeF2L, recognizeOll, recognizePll } from "@cubecore/cfop";
import { stageSolver } from "@cubecore/solve";
import { rotationFor } from "./rotations";

export * from "./roux";
export * from "./zz";
export { rotationFor } from "./rotations";

export type AnalysisStart = "cross" | "xcross" | "xxcross" | "xxxcross";

export interface AnalyzeOptions {
  /** Physical faces to put the cross on (default: all six — colour neutral). */
  crosses?: readonly Face[];
  /** Begin with the cross, or cross + 1 / 2 / 3 pairs solved optimally together ("Cross+1…3"). Default "cross". */
  start?: AnalysisStart;
  /** How the pairs are solved. Default "optimal". */
  f2l?: "optimal" | "algorithms" | "multislot";
  /**
   * How far to look for a shorter solve as a whole (the last layer counted in).
   * 0 (default): the first shortest cross, then the shortest F2L. 1: every
   * shortest cross, several ways through the pairs and into the last one.
   * 2: crosses a move longer too, and more of each — many times slower.
   */
  search?: 0 | 1 | 2;
  /** More algorithms of last-layer cases, by case id ("OLL 27", "T"): the shortest that does the case is taken. */
  lastLayerAlgs?: Readonly<Record<string, readonly string[]>>;
  /** Case ids the solver knows ("F2L 7", "OLL 27", "T"…) — steps are marked `known`. */
  known?: Iterable<string>;
}

export type AnalysisStep =
  | { step: "cross"; moves: Move[]; slots?: F2LSlot[] }
  | {
      step: "pair";
      slot: F2LSlot;
      moves: Move[];
      /** F2L case the pair was in ("solved" when it came in by itself). */
      case?: string;
      alg?: string;
      /** "algorithm": the case's algorithm; "optimal": fewest moves (optimal mode, or a pair outside the 41 cases). */
      how: "algorithm" | "optimal";
      known?: boolean;
    }
  /** Two pairs put in together (multislotting), in the fewest moves. */
  | { step: "pairs"; slots: F2LSlot[]; moves: Move[]; how: "optimal" }
  | { step: "oll"; moves: Move[]; case: string; alg?: string; known?: boolean }
  | { step: "pll"; moves: Move[]; case: string; alg?: string; known?: boolean }
  | { step: "auf"; moves: Move[] }
  /** ZZ: the EOLine (every edge oriented, DF + DB), and a block built with R U L after it. */
  | { step: "eoline"; moves: Move[] }
  | { step: "block"; side: "left" | "right"; moves: Move[] };

export interface CrossAnalysis {
  /** Physical face the cross goes on. */
  face: Face;
  /** The rotation to hold the cube with the cross on the bottom; the steps' moves are written for that grip. */
  rotation: string;
  frame: Frame;
  steps: AnalysisStep[];
  /** Face turns in all (HTM). */
  length: number;
  /** Order the pairs go in (after any solved with the cross). */
  pairOrder: F2LSlot[];
  /** What was looked at to choose this one: crosses, and ways through the F2L (each with its last layer). */
  covered?: { crosses: number; f2l: number };
}

export interface Analysis {
  byCross: CrossAnalysis[];
  /** The shortest. */
  best: CrossAnalysis;
}

const SLOTS: F2LSlot[] = ["FR", "FL", "BL", "BR"];
const CROSS: Piece[] = [PIECE.DR, PIECE.DF, PIECE.DL, PIECE.DB];
const SLOT_PIECES: Record<F2LSlot, [Piece, Piece]> = { FR: [PIECE.FR, PIECE.DFR], FL: [PIECE.FL, PIECE.DLF], BL: [PIECE.BL, PIECE.DBL], BR: [PIECE.BR, PIECE.DRB] };

/** Cross plus the given pairs solved — one stage (tables: cross + each piece); `moves` limits the faces turned (ZZ: R U L). */
export function f2lStage(slots: readonly F2LSlot[], moves?: StageDef["moves"]): StageDef {
  const pieces = [...CROSS, ...slots.flatMap((s) => SLOT_PIECES[s])];
  const groups = slots.flatMap((_, i) => [[0, 1, 2, 3, 4 + 2 * i], [0, 1, 2, 3, 5 + 2 * i]]);
  return { name: `cross+${[...slots].sort().join("+")}`, pieces, groups: groups.length ? groups : [[0, 1, 2, 3]], ...(moves ? { moves } : {}) };
}

const combos = <T>(items: readonly T[], k: number): T[][] =>
  k === 0 ? [[]] : items.flatMap((x, i) => combos(items.slice(i + 1), k - 1).map((c) => [x, ...c]));

export interface F2LPlan {
  steps: AnalysisStep[];
  length: number;
  order: F2LSlot[];
  state: State;
}

/** The best way through the remaining pairs (all orders). */
export function planPairs(state: State, done: F2LSlot[], mode: "optimal" | "algorithms", known: Set<string> | null, moves?: StageDef["moves"]): F2LPlan {
  const left = SLOTS.filter((s) => !done.includes(s));
  if (!left.length) return { steps: [], length: 0, order: [], state };
  let best: F2LPlan | null = null;
  for (const slot of left) {
    const step = pairStep(state, done, slot, mode, known, moves);
    if (!step) continue;
    const after = applyMoves(state, step.moves);
    const rest = planPairs(after, [...done, slot], mode, known, moves);
    const length = step.moves.length + rest.length;
    if (!best || length < best.length) best = { steps: [step, ...rest.steps], length, order: [slot, ...rest.order], state: rest.state };
  }
  return best!;
}

function pairStep(state: State, done: F2LSlot[], slot: F2LSlot, mode: "optimal" | "algorithms", known: Set<string> | null, moves?: StageDef["moves"]): AnalysisStep | null {
  if (mode === "algorithms") {
    const r = recognizeF2L(state, slot);
    if (r === "solved") return { step: "pair", slot, moves: [], case: "solved", how: "algorithm" };
    if (r) {
      const moves = simplify(parseAlg(`${r.preAuf} ${r.alg}`));
      // The case's algorithm must leave the cross and the pairs already in untouched.
      if (stageSolver(f2lStage([...done, slot])).distance(applyMoves(state, moves), { maxDepth: 0 }) === 0) {
        const alg = `${r.preAuf} ${r.alg}`.trim();
        return { step: "pair", slot, moves: simplify(toFaceTurns(moves).moves), case: r.id, alg, how: "algorithm", ...(known ? { known: known.has(r.id) } : {}) };
      }
    }
  }
  const sol = stageSolver(f2lStage([...done, slot], moves)).solve(state, { maxDepth: 16 })[0];
  if (!sol) return null;
  const r = recognizeF2L(state, slot);
  return { step: "pair", slot, moves: sol, ...(r ? { case: r === "solved" ? "solved" : r.id } : {}), how: "optimal" };
}

const TOP_TURNS = ["", "U", "U2", "U'"] as const;
/** `net`: what the moves do, as one permutation (applied in one step — a last layer tries hundreds). */
type Written = { alg: string; moves: Move[]; net?: State; turns?: number };
const UNTURNED: State = Uint8Array.from({ length: 54 }, (_, i) => i);
const does = (state: State, w: Written): State => applyPermutation(state, (w.net ??= applyMoves(UNTURNED, w.moves)));
/** An algorithm after each turn of the top, as face turns — worked out once (null: not an algorithm). */
const written = new Map<string, Written[] | null>();
function afterTopTurns(alg: string): Written[] | null {
  let ways = written.get(alg);
  if (ways === undefined) {
    try {
      ways = typeof alg === "string" && alg.trim() ? TOP_TURNS.map((auf) => ({ alg: `${auf} ${alg}`.trim(), moves: simplify(toFaceTurns(`${auf} ${alg}`).moves) })) : null;
    } catch {
      ways = null;
    }
    if (written.size > 20_000) written.clear();
    written.set(alg, ways);
  }
  return ways;
}
/** The other ways to do a last-layer case that may be worth it: each of `algs` of fewer than `under` turns, after each turn of the top — where it does what `done` asks. */
function otherWays(state: State, algs: readonly string[] | undefined, under: () => number, done: (after: State) => boolean): { way: Written; after: State }[] {
  const ways: { way: Written; after: State }[] = [];
  for (const alg of Array.isArray(algs) ? algs : [])
    for (const way of afterTopTurns(alg) ?? []) {
      // (The turns alone too many: not looked at — most are.)
      if ((way.turns ??= moveCount(way.moves)) >= under()) continue;
      const after = does(state, way);
      if (!done(after)) continue;
      // (Each turn of the top it works after: a symmetric case has more than one, and they leave other endings.)
      ways.push({ way, after });
    }
  return ways;
}

/** The last layer by OLL then PLL; `algs`: more algorithms of the cases (by id) — the shortest way through both is taken. */
export function lastLayer(state: State, known: Set<string> | null, algs?: Readonly<Record<string, readonly string[]>>): { steps: AnalysisStep[]; state: State } {
  const oll = recognizeOll(state);
  if (!oll) {
    const rest = permuted(state, known, algs);
    return { steps: [{ step: "oll", moves: [], case: "OLL skip" }, ...rest.steps], state: rest.state };
  }
  const first: Written = { alg: `${oll.preAuf} ${oll.alg}`.trim(), moves: simplify(toFaceTurns(`${oll.preAuf} ${oll.alg}`).moves) };
  const oriented = (s: State) => checks.f2lSolved(s) && checks.topOriented(s);
  let best: { steps: AnalysisStep[]; state: State; length: number } | null = null;
  // (Many of a case's algorithms leave the same permutation: its PLL worked out once.)
  const rests = new Map<string, { steps: AnalysisStep[]; state: State }>();
  // (Another algorithm of the case leaves another permutation: each with the PLL it leads to.)
  // (Of two as short the first: the case's own algorithm before the others.)
  const take = (way: Written, after: State) => {
    const step: AnalysisStep = { step: "oll", moves: [...way.moves], case: oll.id, alg: way.alg, ...(known ? { known: known.has(oll.id) } : {}) };
    const key = after.join(",");
    let rest = rests.get(key);
    if (!rest) rests.set(key, (rest = permuted(after, known, algs)));
    const steps = [step, ...rest.steps];
    const length = steps.reduce((n, st) => n + moveCount(st.moves), 0);
    if (!best || length < best.length) best = { steps, state: rest.state, length };
  };
  take(first, does(state, first));
  for (const alg of Array.isArray(algs?.[oll.id]) ? algs![oll.id]! : []) for (const { way, after } of otherWays(state, [alg], () => best!.length, oriented)) take(way, after);
  return { steps: best!.steps, state: best!.state };
}

/** The PLL (and the last turn of the top) of an oriented last layer. */
function permuted(state: State, known: Set<string> | null, algs?: Readonly<Record<string, readonly string[]>>): { steps: AnalysisStep[]; state: State } {
  const steps: AnalysisStep[] = [];
  let s = state;
  const pll = recognizePll(s);
  if (pll) {
    const first: Written = { alg: `${pll.preAuf} ${pll.alg}`.trim(), moves: simplify(toFaceTurns(`${pll.preAuf} ${pll.alg}`).moves) };
    // With the last turn of the top each leaves: that one is a turn of the solve too.
    const turns = (w: Written, after: State) => moveCount(w.moves) + (isSolved(after) ? 0 : 1);
    let way = first;
    let least = turns(first, does(s, first));
    for (const alg of Array.isArray(algs?.[pll.id]) ? algs![pll.id]! : [])
      for (const other of otherWays(s, [alg], () => least, checks.solvedUpToAuf)) {
        const n = turns(other.way, other.after);
        if (n < least) [way, least] = [other.way, n];
      }
    steps.push({ step: "pll", moves: [...way.moves], case: pll.id, alg: way.alg, ...(known ? { known: known.has(pll.id) } : {}) });
    s = does(s, way);
  } else steps.push({ step: "pll", moves: [], case: "PLL skip" });
  const auf = ["", "U", "U2", "U'"].find((a) => isSolved(a ? applyMoves(s, a) : s)) ?? "";
  if (auf) {
    steps.push({ step: "auf", moves: parseAlg(auf) });
    s = applyMoves(s, auf);
  }
  return { steps, state: s };
}

/** How much is looked at, by `search`: crosses kept (and how much longer than the shortest), ways through the pairs kept for the last layer, ways the last pair goes in. */
const WIDTH = [
  { crosses: 1, longer: 0, plans: 1, lastPair: 1 },
  { crosses: 4, longer: 0, plans: 6, lastPair: 4 },
  { crosses: 40, longer: 1, plans: 16, lastPair: 8 },
] as const;
type Width = (typeof WIDTH)[number];

const TURNS: Move[] = (["R", "U", "F", "L", "D", "B"] as const).flatMap((family) => ([1, 2, -1] as const).map((amount) => ({ family, amount }) as Move));
const keyOf = (s: State) => s.join(",");

/** The crosses (with `first` pairs) to go on from, shortest first: the first shortest alone, or all of them — and those a move longer. */
function crossCandidates(s: State, first: number, w: Width): { moves: Move[]; slots: F2LSlot[] }[] {
  let found: { moves: Move[]; slots: F2LSlot[] }[] = [];
  for (const slots of combos(SLOTS, first)) for (const moves of stageSolver(f2lStage(slots)).solve(s, { maxDepth: 16, ...(w.crosses > 1 ? { all: true, limit: w.crosses } : {}) })) found.push({ moves, slots });
  if (!found.length) return [];
  const shortest = Math.min(...found.map((c) => c.moves.length));
  found = found.filter((c) => c.moves.length === shortest);
  // A move longer: a turn, then a shortest way from there that is as long as the shortest from here.
  if (w.longer && first === 0 && shortest > 0) {
    const solver = stageSolver(f2lStage([]));
    for (const turn of TURNS)
      for (const rest of solver.solve(applyMoves(s, [turn]), { maxDepth: shortest, all: true, limit: 4 }))
        if (rest.length === shortest && rest[0]!.family !== turn.family) found.push({ moves: [turn, ...rest], slots: [] });
  }
  const seen = new Set<string>();
  return found.filter((c) => {
    const key = keyOf(applyMoves(s, c.moves));
    return !seen.has(key) && !!seen.add(key);
  }).slice(0, w.crosses);
}

/** Every way through the remaining pairs, one at a time: each order — and each shortest way the last pair goes in, where more than one is asked for. */
function pairPlans(state: State, done: F2LSlot[], mode: "optimal" | "algorithms", known: Set<string> | null, lastPair: number): F2LPlan[] {
  const left = SLOTS.filter((s) => !done.includes(s));
  if (!left.length) return [{ steps: [], length: 0, order: [], state }];
  const plans: F2LPlan[] = [];
  for (const slot of left) {
    const first = pairStep(state, done, slot, mode, known);
    if (!first) continue;
    const steps: AnalysisStep[] = [first];
    // (The last pair: the ways as short lead to other last layers.)
    if (left.length === 1 && lastPair > 1 && first.step === "pair" && first.how === "optimal" && first.moves.length)
      for (const moves of stageSolver(f2lStage([...done, slot])).solve(state, { maxDepth: 16, all: true, limit: lastPair }).slice(1)) steps.push({ ...first, moves });
    for (const step of steps) {
      const after = applyMoves(state, step.moves);
      for (const rest of pairPlans(after, [...done, slot], mode, known, lastPair)) plans.push({ steps: [step, ...rest.steps], length: step.moves.length + rest.length, order: [slot, ...rest.order], state: rest.state });
    }
  }
  return plans;
}

/** Every way through the remaining pairs two at a time (multislotting), each two in the fewest moves; an odd one by itself, before or after. */
function multislotPlans(state: State, done: F2LSlot[], known: Set<string> | null): F2LPlan[] {
  const left = SLOTS.filter((s) => !done.includes(s));
  if (!left.length) return [{ steps: [], length: 0, order: [], state }];
  const plans: F2LPlan[] = [];
  const go = (step: AnalysisStep, slots: F2LSlot[]) => {
    const after = applyMoves(state, step.moves);
    for (const rest of multislotPlans(after, [...done, ...slots], known)) plans.push({ steps: [step, ...rest.steps], length: step.moves.length + rest.length, order: [...slots, ...rest.order], state: rest.state });
  };
  for (const slots of combos(left, 2)) {
    const moves = stageSolver(f2lStage([...done, ...slots])).solve(state, { maxDepth: 18 })[0];
    if (moves) go({ step: "pairs", slots, moves, how: "optimal" }, slots);
  }
  if (left.length % 2)
    for (const slot of left) {
      const step = pairStep(state, done, slot, "optimal", known);
      if (step) go(step, [slot]);
    }
  return plans;
}

/** The shortest of the plans, one for each state they end in (the last layer is what tells them apart). */
function shortestPlans(plans: F2LPlan[], keep: number): F2LPlan[] {
  const byEnd = new Map<string, F2LPlan>();
  // (Stable: of two as short the first found — as `planPairs` chooses.)
  for (const p of [...plans].sort((a, b) => a.length - b.length)) if (!byEnd.has(keyOf(p.state))) byEnd.set(keyOf(p.state), p);
  return [...byEnd.values()].slice(0, keep);
}

/** One cross colour: the whole way through, as held with the cross on the bottom. */
export function analyzeCross(scrambled: State, face: Face, options: AnalyzeOptions = {}): CrossAnalysis {
  const frame = FRAMES.find((f) => f.face.D === face)!;
  const known = options.known ? new Set(options.known) : null;
  const mode = options.f2l ?? "optimal";
  const w = WIDTH[options.search ?? 0] ?? WIDTH[0];
  // As held: sticker names renamed so the cross face is D (colour logic is unaffected).
  const start = reframe(scrambled, frame);
  const first = { cross: 0, xcross: 1, xxcross: 2, xxxcross: 3 }[options.start ?? "cross"];
  let best: { steps: AnalysisStep[]; length: number; order: F2LSlot[] } | null = null;
  const covered = { crosses: 0, f2l: 0 };
  // Cross (+ pairs): the best choice of slots for Cross+N — then the pairs and the last layer, the solve as a whole the shortest.
  for (const cross of crossCandidates(start, first, w)) {
    covered.crosses++;
    const s = applyMoves(start, cross.moves);
    const plans = mode === "multislot" ? multislotPlans(s, cross.slots, known) : w.plans > 1 ? pairPlans(s, cross.slots, mode, known, w.lastPair) : [planPairs(s, cross.slots, mode, known)];
    for (const pairs of shortestPlans(plans, w.plans)) {
      covered.f2l++;
      const steps: AnalysisStep[] = [{ step: "cross", moves: cross.moves, ...(first ? { slots: cross.slots } : {}) }, ...pairs.steps, ...lastLayer(pairs.state, known, options.lastLayerAlgs).steps];
      const length = steps.reduce((n, st) => n + moveCount(st.moves), 0);
      if (!best || length < best.length) best = { steps, length, order: pairs.order };
    }
  }
  if (!best) throw new Error(covered.crosses ? "No way through the pairs found" : "No cross found");
  return { face, rotation: rotationFor(frame), frame, steps: best.steps, length: best.length, pairOrder: best.order, covered };
}

/** Analyse a scramble (moves from solved, or a state) for each cross colour. */
export function analyzeScramble(scramble: string | readonly Move[] | State, options: AnalyzeOptions = {}): Analysis {
  const state = scramble instanceof Uint8Array ? scramble : applyMoves(solvedState(), typeof scramble === "string" ? parseAlg(scramble) : scramble);
  const faces = options.crosses ?? (["D", "U", "F", "B", "L", "R"] as Face[]);
  const byCross = faces.map((face) => analyzeCross(state, face, options)).sort((a, b) => a.length - b.length);
  return { byCross, best: byCross[0] };
}

/** Does following the analysis (rotation, then every step) solve the cube? — for tests / sanity checks. */
export function followsThrough(scramble: State, a: CrossAnalysis): boolean {
  let s = reframe(scramble, a.frame);
  for (const st of a.steps) s = applyMoves(s, st.moves);
  return isSolved(s) && checks.f2lSolved(s);
}
export * from "./client";
