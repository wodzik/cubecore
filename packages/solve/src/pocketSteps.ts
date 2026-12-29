/**
 * The steps of a 2x2 solve, told from the positions it went through — no
 * method is asked for. Every way of solving one makes a first side (a face
 * of one colour, or a whole layer) and then does the rest: in one go (CLL
 * after a layer, EG after a face), or in two — the side across made one
 * colour, then the corners put in their places (Ortega; the beginner's way).
 * A last turn of the top is no step: with only that left, the rest was one go.
 *
 * A 2x2 has no centres, so a side is made wherever it is made, and which
 * colour it is isn't asked. The steps are of the first position of each kind
 * the solve reached: a side that came up by chance before the one the solver
 * was making is taken for it.
 */

import { type Move, type State, applyMove, applyMoves, formatAlg, invert, isPocketSolved, parseAlg, pocketFacelets, pocketNormal, solvedState } from "@cubecore/core";
import { pocketGoalDone } from "./pocketGoals";

export type PocketStepId = "side" | "orient" | "permute" | "last";

export interface PocketStep {
  /** "side": the first side; "orient": the side across made one colour; "permute": the corners home after that; "last": the rest in one go. */
  id: PocketStepId;
  /** The solve's moves from `from` up to `to` (not with it) are the step's; none (`from === to`): it was there already. */
  from: number;
  to: number;
  /** The position the step began from. */
  state: State;
}

export interface PocketSteps {
  /** What the first side was when it was made: a face, or a whole layer; null: none was made. */
  side: "face" | "layer" | null;
  /** The colour (a solved cube's face letter) of the first side. Now and then two: another side was whole with it, and the solve didn't say which was meant (it does where the top was made one colour over one). */
  colours: string[];
  steps: PocketStep[];
  /** The solve got to solved (what was turned after that is no step's). */
  solved: boolean;
}

/** Each side's colour where it is of one colour, else null — U R F D L B. */
function sides(state: State): (string | null)[] {
  const f = pocketFacelets(state);
  return [0, 1, 2, 3, 4, 5].map((s) => (f[s * 4] === f[s * 4 + 1] && f[s * 4] === f[s * 4 + 2] && f[s * 4] === f[s * 4 + 3] ? f[s * 4]! : null));
}

/** Two sides across from each other each of one colour, however the cube is turned; `of`: one of them in one of these colours. */
export function pocketOriented(state: State, of?: readonly string[]): boolean {
  const s = sides(state);
  return [0, 1, 2].some((a) => s[a] !== null && s[a + 3] !== null && (!of || of.includes(s[a]!) || of.includes(s[a + 3]!)));
}

const TURNS = ["R", "U", "F"].flatMap((f) => [f, `${f}2`, `${f}'`]);
/** One turn from solved (of any side: the top is wherever the solver has it). */
const turnAway = (state: State): boolean => TURNS.some((t) => isPocketSolved(applyMoves(state, t)));

/** The steps of a solve of `moves` from `start`. */
export function pocketSteps(start: State, moves: readonly Move[]): PocketSteps {
  const states: State[] = [start];
  for (const m of moves) states.push(applyMove(states[states.length - 1]!, m));
  const solvedAt = states.findIndex(isPocketSolved);
  const end = solvedAt < 0 ? moves.length : solvedAt;
  const step = (id: PocketStepId, from: number, to: number): PocketStep => ({ id, from, to, state: states[from]! });

  let made = -1;
  for (let k = 0; k <= end && made < 0; k++) if (pocketGoalDone(states[k]!, "face")) made = k;
  if (made < 0) return { side: null, colours: [], steps: [step("side", 0, end)], solved: false };
  const side = pocketGoalDone(states[made]!, "layer") ? "layer" : "face";
  const steps = [step("side", 0, made)];
  // The side across, one colour — over the first side, back whole: an algorithm's middle can show two other sides so.
  // (Two sides whole when the first was made: either may be it, and the solve is read by whichever comes true first.)
  const colours = sides(states[made]!).filter((c): c is string => c !== null);
  if (made === end) return { side, colours, steps, solved: solvedAt >= 0 };

  let oriented = -1;
  // (A turn from solved is solved but for the last turn of the top — an algorithm's own, often: no step of its own.)
  for (let k = made; k <= end && oriented < 0; k++) if (pocketOriented(states[k]!, colours) && !(solvedAt >= 0 && k < end && turnAway(states[k]!))) oriented = k;
  // (Solved is oriented: reached only there, the rest was one go. A solve left unfinished has what it got to.)
  if (oriented < 0 || (oriented === end && solvedAt >= 0)) steps.push(step("last", made, end));
  else {
    if (oriented > made) steps.push(step("orient", made, oriented));
    if (oriented < end || solvedAt >= 0) steps.push(step("permute", oriented, end));
    // Which of two sides whole at once was the first is told now: the one the top came one colour over.
    const at = sides(states[oriented]!);
    const under = colours.filter((c) => at.some((side, a) => side === c && at[(a + 3) % 6] !== null));
    // (Not where the top was one colour with the side made: nothing was done over either.)
    return { side, colours: oriented > made ? under : colours, steps, solved: solvedAt >= 0 };
  }
  return { side, colours, steps, solved: solvedAt >= 0 };
}

/** The 24 ways to hold a cube, as rotations. */
const HOLDS = ["", "x", "x2", "x'", "z", "z'"].flatMap((a) => ["", "y", "y2", "y'"].map((b) => parseAlg(`${a} ${b}`.trim())));
const TOPS = ["", "U", "U2", "U'"].map((t) => parseAlg(t));
const D = 3;
const isRotation = (m: Move): boolean => m.family === "x" || m.family === "y" || m.family === "z";
/** The algorithm, and the rotations that put the cube back as it was held (a turn of a face turns nothing of the hold). */
function levelled(alg: string | readonly Move[]): { moves: readonly Move[]; level: Move[] } {
  const moves = typeof alg === "string" ? parseAlg(alg) : alg;
  return { moves, level: invert(moves.filter(isRotation)) };
}

/**
 * Does this algorithm solve the position — held some way, after some turn of
 * the top, and but for a last turn of the top (the top as it was held, where
 * the algorithm turns the whole cube)? A case of CLL, EG or PBL is the
 * positions its algorithm solves so. (No algorithm at all "solves" a position
 * a turn of the top from solved.)
 */
export function pocketSolvedBy(state: State, alg: string | readonly Move[]): boolean {
  const { moves, level } = levelled(alg);
  return HOLDS.some((hold) => {
    const held = applyMoves(state, hold);
    return TOPS.some((top) => {
      const after = applyMoves(applyMoves(applyMoves(held, top), moves), level);
      return TOPS.some((last) => isPocketSolved(applyMoves(after, last)));
    });
  });
}

/** How an algorithm is done on a position: the cube turned to `hold`, a turn of the top, the algorithm, and what is left after it. */
export interface PocketAlgUse {
  /** Turns of the whole cube first (none: as it is held). */
  hold: Move[];
  /** The turn of the top before the algorithm (none, or one). */
  top: Move[];
  alg: Move[];
  /** After it: the cube turned back as it was held where the algorithm turns it, and the last turn of the top (none, or one; an orientation has none). */
  last: Move[];
}

const turnsOf = (use: Pick<PocketAlgUse, "top" | "last">): number => use.top.length + use.last.filter((m) => !isRotation(m)).length;

/**
 * How this algorithm solves the position (as `pocketSolvedBy` has it), with
 * the fewest turns of the top around it and, of those, the least turning of
 * the whole cube — or null: it doesn't. `down`: only held with a side of one
 * of these colours down.
 */
export function pocketSolveWith(state: State, alg: string | readonly Move[], down?: readonly string[]): PocketAlgUse | null {
  const { moves, level } = levelled(alg);
  const ends = endsOf(moves, level);
  let best: PocketAlgUse | null = null;
  let turns = Infinity;
  for (const [h, held] of heldOf(state).entries()) {
    if (down && !down.includes(held.down ?? "")) continue;
    const end = ends.get(held.plain);
    if (!end) continue;
    const hold = HOLDS[h]!;
    const n = end.top.length + end.last.length;
    if (best && (n > turns || (n === turns && hold.length >= best.hold.length))) continue;
    best = { hold: [...hold], top: [...end.top], alg: [...moves], last: [...level, ...end.last] };
    turns = n;
  }
  return best;
}

/**
 * A cube's stickers with its colours renamed as a turn of the whole cube renames them, so that the corner in one
 * place (the one R, U and F never move) reads as that place's own: the same for a position on a cube of any
 * colours up — a cube held 24 ways is 24 such renamings of one. (A corner's three stickers, in their places' order,
 * are one of the 24 such triples whichever corner it is and however it is twisted.)
 */
let renames: { at: number[]; by: Map<string, Map<string, string>> } | null = null;
function plainColours(facelets: string): string {
  if (!renames) {
    const solved = pocketFacelets(solvedState());
    const turned = ["R", "U", "F", "R U F", "F U R", "U F R U' F'", "R F U2 R' F2 U"].map((turns) => pocketFacelets(applyMoves(solvedState(), turns)));
    // The stickers no R, U or F moves (the same through all of these): the one corner's three.
    const at = Array.from({ length: solved.length }, (_, i) => i).filter((i) => turned.every((f) => f[i] === solved[i]));
    const by = new Map<string, Map<string, string>>();
    for (const hold of HOLDS) {
      const held = pocketFacelets(applyMoves(solvedState(), hold));
      by.set(at.map((i) => held[i]).join(""), new Map([0, 1, 2, 3, 4, 5].map((side) => [held[side * 4]!, solved[side * 4]!])));
    }
    if (at.length !== 3 || by.size !== 24) throw new Error("2x2: the colours of a cube held 24 ways");
    renames = { at, by };
  }
  const rename = renames.by.get(renames.at.map((i) => facelets[i]).join(""));
  // (Not a cube's corner there: no position of an algorithm's, and none is found for it.)
  if (!rename) return facelets;
  let out = "";
  for (const c of facelets) out += rename.get(c) ?? c;
  return out;
}

/**
 * A position in each of the 24 holds (in their order): its stickers with the colours made plain (above), and the
 * colour of the side that is down (null: not one colour). Kept for the position — its case's algorithms are all
 * tried on it. (For the State object: one written into after it was asked about would be answered for as it was.
 * cubecore never writes into a state.)
 */
const helds = new WeakMap<State, { plain: string; down: string | null }[]>();
function heldOf(state: State): { plain: string; down: string | null }[] {
  let all = helds.get(state);
  if (!all) {
    all = HOLDS.map((hold) => {
      const held = applyMoves(state, hold);
      return { plain: plainColours(pocketFacelets(held)), down: sides(held)[D] ?? null };
    });
    helds.set(state, all);
  }
  return all;
}

/**
 * The positions an algorithm solves as it is held — by their stickers with
 * the colours made plain, so one stands for the cube of any colours up —
 * each with the turns of the top before it and after: the fewest (of equals,
 * the first in the order they are tried). Worked out once for an algorithm
 * (sixteen positions): a position is then looked up in each hold, where
 * trying the algorithm on it there took a thousand turns.
 */
const ends = new Map<string, Map<string, { top: readonly Move[]; last: readonly Move[] }>>();
const ENDS_KEPT = 5000;
/** The turns of the top before an algorithm and after it: the sixteen there are, shared by every table. */
const AROUND = TOPS.flatMap((top) => TOPS.map((last) => ({ top, last })));
function endsOf(moves: readonly Move[], level: readonly Move[]): Map<string, { top: readonly Move[]; last: readonly Move[] }> {
  const name = formatAlg(moves);
  let known = ends.get(name);
  if (known) return known;
  known = new Map();
  for (const around of AROUND) {
    const undo = invert([...around.top, ...moves, ...level, ...around.last]);
    const at = plainColours(pocketFacelets(applyMoves(solvedState(), undo)));
    const had = known.get(at);
    if (!had || around.top.length + around.last.length < had.top.length + had.last.length) known.set(at, around);
  }
  // (The one kept longest goes: the sets' algorithms are a few thousand, each sixteen positions, and are asked for again and again.)
  if (ends.size >= ENDS_KEPT) ends.delete(ends.keys().next().value!);
  ends.set(name, known);
  return known;
}

/** How this algorithm makes the top one colour (as `pocketOrientedBy` has it), likewise — or null. */
export function pocketOrientWith(state: State, alg: string | readonly Move[], down?: readonly string[]): PocketAlgUse | null {
  const { moves, level } = levelled(alg);
  let best: PocketAlgUse | null = null;
  for (const hold of HOLDS) {
    const held = applyMoves(state, hold);
    const under = sides(held)[D];
    if (under === null || under === undefined || (down && !down.includes(under))) continue;
    for (const top of TOPS) {
      const after = sides(applyMoves(applyMoves(applyMoves(held, top), moves), level));
      if (after[0] === null || after[D] !== under) continue;
      const use = { hold: [...hold], top: [...top], alg: [...moves], last: [...level] };
      if (!best || turnsOf(use) < turnsOf(best) || (turnsOf(use) === turnsOf(best) && use.hold.length < best.hold.length)) best = use;
    }
  }
  return best;
}

/** A position's name, the same however the cube is turned: for looking a case up by its position. */
export const pocketKey = (state: State): string => pocketFacelets(pocketNormal(state));

/**
 * The positions this algorithm solves (as `pocketSolvedBy` has it: on a cube
 * of any colours up, a turn of the top before it and after), by `pocketKey`,
 * each with the colour of the side that is down as the algorithm is done
 * (null: that side is not one colour). For an index of a set's cases: a
 * position is then looked up, with no trying of every algorithm — and where
 * two cases are one position held two ways, the side that is down says which.
 */
export function pocketSolvedPositions(alg: string | readonly Move[]): { key: string; down: string | null }[] {
  const { moves, level } = levelled(alg);
  const back = TOPS.map((last) => invert([...moves, ...level, ...last]));
  const seen = new Set<string>();
  const out: { key: string; down: string | null }[] = [];
  for (const hold of HOLDS) {
    const solved = applyMoves(solvedState(), hold);
    for (const undo of back) {
      const held = applyMoves(solved, undo);
      const down = sides(held)[D] ?? null; // (a turn of the top before the algorithm leaves it where it is)
      for (const top of TOPS) {
        const key = pocketKey(applyMoves(held, invert(top)));
        if (seen.has(`${key}${down}`)) continue;
        seen.add(`${key}${down}`);
        out.push({ key, down });
      }
    }
  }
  return out;
}

/**
 * Does this algorithm make the top one colour — the cube held with a side of
 * one colour down (`down`: of one of these colours, as `pocketSteps` gives
 * the first side's), after some turn of the top, and that side left whole?
 * A case of an orientation set — Ortega's OLL — is the positions its
 * algorithm does that to. A position with two sides of one colour is a case
 * over each: say which is down, where it is known.
 */
export function pocketOrientedBy(state: State, alg: string | readonly Move[], down?: readonly string[]): boolean {
  const { moves, level } = levelled(alg);
  return HOLDS.some((hold) => {
    const held = applyMoves(state, hold);
    const under = sides(held)[D];
    if (under === null || under === undefined || (down && !down.includes(under))) return false;
    return TOPS.some((top) => {
      const after = sides(applyMoves(applyMoves(applyMoves(held, top), moves), level));
      return after[0] !== null && after[D] === under;
    });
  });
}
