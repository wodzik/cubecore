/**
 * The 2x2x2 (pocket cube) in cubecore: an ordinary State whose corners are
 * the cube. Moves, frames, rotations and notation are the 3x3's; the edges
 * and centres of the State are carried along and mean nothing — everything
 * here reads the corners only.
 *
 * A 2x2 has no centres, so nothing on it says which way it is turned: L is R
 * with the cube rolled over. Two states are the same cube when their
 * `pocketNormal`s are equal (the DBL corner brought home).
 *
 * Its 24-letter facelet string is U R F D L B, four stickers a face,
 * row-major — what smart 2x2s report.
 */

import { CORNER_FACELETS } from "./cubies";
import { FRAMES, view } from "./frames";
import { FACES, type Face } from "./geometry";
import { type State, colorOf, solvedState } from "./state";

/** Where the 24 stickers of a 2x2 are in a State, in facelet-string order. */
export const POCKET_FACELETS: readonly number[] = FACES.flatMap((_, f) => [0, 2, 6, 8].map((i) => f * 9 + i));

const DBL = CORNER_FACELETS[6];

/** The state with its corners as they are and everything else at home. */
export function pocketState(state: State): State {
  const out = solvedState();
  for (const i of POCKET_FACELETS) out[i] = state[i];
  return out;
}

/** A state from a 24-letter facelet string, or null if it isn't a real 2x2 (pieces, twist). */
export function pocketFromFacelets(text: string): State | null {
  if (text.length !== 24) return null;
  const colour = new Map<number, number>();
  for (let n = 0; n < 24; n++) {
    const c = FACES.indexOf(text[n] as Face);
    if (c < 0) return null;
    colour.set(POCKET_FACELETS[n], c);
  }
  const out = solvedState();
  const seen = new Set<number>();
  let twist = 0;
  for (const pos of CORNER_FACELETS) {
    const cols = pos.map((f) => colour.get(f));
    let found = false;
    for (let j = 0; j < 8 && !found; j++) {
      const home = CORNER_FACELETS[j];
      for (let k = 0; k < 3 && !found; k++) {
        if (!home.every((h, n) => colorOf(h) === cols[(k + n) % 3])) continue;
        if (seen.has(j)) return null;
        seen.add(j);
        twist += k;
        for (let n = 0; n < 3; n++) out[pos[(n + k) % 3]] = home[n];
        found = true;
      }
    }
    if (!found) return null;
  }
  return twist % 3 === 0 ? out : null;
}

/** The 24-letter facelet string of a state's corners. */
export function pocketFacelets(state: State): string {
  return POCKET_FACELETS.map((i) => FACES[colorOf(state[i])]).join("");
}

/** The same corners, sticker for sticker (the cube turned the same way too). */
export function pocketEqual(a: State, b: State): boolean {
  return POCKET_FACELETS.every((i) => a[i] === b[i]);
}

/** Every face shows one colour, however the cube is turned. */
export function isPocketSolved(state: State): boolean {
  for (let f = 0; f < 6; f++) {
    const c = colorOf(state[f * 9]);
    if (![2, 6, 8].every((i) => colorOf(state[f * 9 + i]) === c)) return false;
  }
  return true;
}

/**
 * The cube turned so that its DBL corner is at home, everything but the
 * corners at home too: one State per 2x2 position, whichever faces were
 * turned to get there (R U F only keep it so already).
 */
export function pocketNormal(state: State): State {
  for (const frame of FRAMES) {
    const s = view(state, frame);
    if (DBL.every((f) => s[f] === f)) return pocketState(s);
  }
  return pocketState(state);
}
