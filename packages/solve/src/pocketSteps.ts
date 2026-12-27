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

import { type Move, type State, applyMove, applyMoves, isPocketSolved, pocketFacelets } from "@cubecore/core";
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
  steps: PocketStep[];
  /** The solve ended solved. */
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
/** One turn from solved. */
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
  if (made < 0) return { side: null, steps: [step("side", 0, end)], solved: false };
  const side = pocketGoalDone(states[made]!, "layer") ? "layer" : "face";
  const steps = [step("side", 0, made)];
  if (made === end) return { side, steps, solved: solvedAt >= 0 };

  // The side across, one colour — over the first side, back whole: an algorithm's middle can show two other sides so.
  const colours = sides(states[made]!).filter((c): c is string => c !== null);
  let oriented = -1;
  // (A turn from solved is solved but for the last turn of the top — an algorithm's own, often: no step of its own.)
  for (let k = made; k <= end && oriented < 0; k++) if (pocketOriented(states[k]!, colours) && !(solvedAt >= 0 && k < end && turnAway(states[k]!))) oriented = k;
  // (Solved is oriented: reached only there, the rest was one go. A solve left unfinished has what it got to.)
  if (oriented < 0 || (oriented === end && solvedAt >= 0)) steps.push(step("last", made, end));
  else {
    if (oriented > made) steps.push(step("orient", made, oriented));
    if (oriented < end || solvedAt >= 0) steps.push(step("permute", oriented, end));
  }
  return { side, steps, solved: solvedAt >= 0 };
}

/** The 24 ways to hold a cube, as rotations. */
const HOLDS = ["", "x", "x2", "x'", "z", "z'"].flatMap((a) => ["", "y", "y2", "y'"].map((b) => `${a} ${b}`.trim()));
const TOPS = ["", "U", "U2", "U'"];
const D = 3;

/**
 * Does this algorithm solve the position — held some way, after some turn of
 * the top, and but for a last turn of the top? (A case of CLL, EG or PBL is
 * the positions its algorithm solves so.)
 */
export function pocketSolvedBy(state: State, alg: string | readonly Move[]): boolean {
  return HOLDS.some((hold) => {
    const held = applyMoves(state, hold);
    return TOPS.some((top) => {
      const after = applyMoves(applyMoves(held, top), alg);
      return TOPS.some((last) => isPocketSolved(applyMoves(after, last)));
    });
  });
}

/**
 * Does this algorithm make the top one colour — the cube held with a side of
 * one colour down, after some turn of the top, and the bottom left one colour?
 * (A case of an orientation set — Ortega's OLL — is the positions its
 * algorithm does that to.)
 */
export function pocketOrientedBy(state: State, alg: string | readonly Move[]): boolean {
  return HOLDS.some((hold) => {
    const held = applyMoves(state, hold);
    if (sides(held)[D] === null) return false;
    return TOPS.some((top) => {
      const s = sides(applyMoves(applyMoves(held, top), alg));
      return s[0] !== null && s[D] !== null;
    });
  });
}
