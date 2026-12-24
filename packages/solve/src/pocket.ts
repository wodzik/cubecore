/**
 * The 2x2: its shortest solutions and random-state scrambles.
 *
 * A 2x2 has 3 674 160 positions and none is more than 11 turns from solved,
 * so no pruning tables: every position within 6 turns of solved is listed
 * once (~62 000, a few dozen ms, on first use), and a search of at most 5
 * turns from the position meets that list. The answers are the shortest
 * there are, in R, U and F turns — the DBL corner never moves, so the cube
 * is never regripped.
 *
 * States are core's pocket states: a State whose corners are the cube.
 */

import { CORNER_FACELETS, FRAMES, type Move, POCKET_FACELETS, type State, applyMove, fromCubies, invert, parseAlg, pocketState, relativeState, solvedState, view } from "@cubecore/core";

const TURNS: readonly Move[] = parseAlg("R R2 R' U U2 U' F F2 F'");
const FACE_OF = TURNS.map((_, i) => Math.floor(i / 3));
const INVERSE = TURNS.map((_, i) => i - (i % 3) + (2 - (i % 3)));
const LISTED_DEPTH = 6;
/** God's number of the 2x2 in half turns. */
export const POCKET_MAX_MOVES = 11;

const key = (s: State): string => String.fromCharCode(...POCKET_FACELETS.map((i) => s[i]));

/** Position (within LISTED_DEPTH of solved) → the last turn of a shortest way there from solved; solved: -1. */
let listed: Map<string, number> | null = null;

function list(): Map<string, number> {
  if (listed) return listed;
  const out = new Map<string, number>([[key(solvedState()), -1]]);
  let layer: { state: State; last: number }[] = [{ state: solvedState(), last: -1 }];
  for (let depth = 0; depth < LISTED_DEPTH; depth++) {
    const next: typeof layer = [];
    for (const { state, last } of layer)
      for (let t = 0; t < TURNS.length; t++) {
        if (last >= 0 && FACE_OF[t] === FACE_OF[last]) continue;
        const s = applyMove(state, TURNS[t]);
        const k = key(s);
        if (out.has(k)) continue;
        out.set(k, t);
        next.push({ state: s, last: t });
      }
    layer = next;
  }
  return (listed = out);
}

/** From a listed position back to solved. */
function home(state: State, table: Map<string, number>): Move[] {
  const moves: Move[] = [];
  let s = state;
  for (let last = table.get(key(s))!; last >= 0; last = table.get(key(s))!) {
    moves.push(TURNS[INVERSE[last]]);
    s = applyMove(s, TURNS[INVERSE[last]]);
  }
  return moves;
}

const DBL = CORNER_FACELETS[6];
const dblHome = (s: State) => DBL.every((f) => s[f] === f);

/** The shortest R U F solution of a position whose DBL corner is at home. */
function solveNormal(state: State): Move[] {
  const table = list();
  if (table.has(key(state))) return home(state, table);
  let layer: { state: State; path: number[] }[] = [{ state, path: [] }];
  const seen = new Set([key(state)]);
  for (let depth = 0; depth < POCKET_MAX_MOVES - LISTED_DEPTH; depth++) {
    const next: typeof layer = [];
    for (const { state: from, path } of layer)
      for (let t = 0; t < TURNS.length; t++) {
        if (path.length && FACE_OF[t] === FACE_OF[path[path.length - 1]]) continue;
        const s = applyMove(from, TURNS[t]);
        const k = key(s);
        if (seen.has(k)) continue;
        seen.add(k);
        const way = [...path, t];
        if (table.has(k)) return [...way.map((i) => TURNS[i]), ...home(s, table)];
        next.push({ state: s, path: way });
      }
    layer = next;
  }
  throw new Error("Not a 2x2 position");
}

/**
 * The shortest way from one 2x2 position to another, in R, U and F turns:
 * moves M with applyMoves(from, M) the same cube as `to` — turned whichever
 * way lets the DBL corner stay where it is.
 */
export function pocketWay(from: State, to: State): Move[] {
  for (const frame of FRAMES) {
    const relative = relativeState(pocketState(from), pocketState(view(to, frame)));
    if (dblHome(relative)) return solveNormal(relative);
  }
  throw new Error("Not a 2x2 position");
}

/** The shortest R U F solution of a 2x2 position (it ends solved, turned as its DBL corner says). */
export const solvePocket = (state: State): Move[] => pocketWay(state, solvedState());

/** A random 2x2 position, each as likely as any other, its DBL corner at home. */
export function randomPocketState(random: () => number = Math.random): State {
  const free = [0, 1, 2, 3, 4, 5, 7];
  const pieces = [...free];
  for (let i = pieces.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
  }
  const cp = Array.from({ length: 8 }, (_, i) => i);
  const co = new Array<number>(8).fill(0);
  let twist = 0;
  free.forEach((pos, n) => {
    cp[pos] = pieces[n];
    co[pos] = n < free.length - 1 ? Math.floor(random() * 3) : (3 - (twist % 3)) % 3;
    twist += co[pos];
  });
  const identity = Array.from({ length: 12 }, (_, i) => i);
  return fromCubies({ frame: FRAMES[0], cp, co, ep: identity, eo: new Array<number>(12).fill(0) });
}

export interface PocketScrambleOptions {
  random?: () => number;
  /** The cube as it is now (a smart 2x2 between attempts): the scramble starts there. Default solved. */
  from?: State;
  /** Positions fewer turns than this from solved are drawn again (WCA: 4). */
  minMoves?: number;
}

/** A random-state 2x2 scramble: the shortest R U F way to a random position. */
export function pocketScramble(options: PocketScrambleOptions = {}): { moves: Move[]; state: State } {
  const min = options.minMoves ?? 4;
  for (;;) {
    const state = randomPocketState(options.random);
    if (solveNormal(state).length < min) continue;
    const moves = options.from ? pocketWay(options.from, state) : invert(solveNormal(state));
    return { moves, state };
  }
}
