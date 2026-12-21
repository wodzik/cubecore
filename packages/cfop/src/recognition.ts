/**
 * Recognition drills: what a last-layer case looks like and how it's set up.
 *
 *   topPattern(state)        // "10101010": which top stickers show the top colour
 *   ollLookalikes("OLL 21")  // the OLL cases with the same top pattern: told apart by the sides
 *   preAufs(state, alg)      // ["U'"]: the U turns before `alg` that solve the last layer
 *
 * The cube is held with the last layer on U (see `view` for other frames).
 */

import { type State, applyMoves, colorAt, invert, isSolved, solvedState, toFaceTurns } from "@cubecore/core";
import { type LastLayerCase, OLL_CASES } from "./caseData";

const AUFS = ["", "U", "U2", "U'"] as const;
/** The top face's stickers round its edge, in turning order (the centre left out). */
const TOP_RING = [0, 1, 2, 5, 8, 7, 6, 3];

/**
 * Which top stickers show the top colour ("1") round the top face — the same
 * whichever side it's seen from (the smallest of the four readings).
 */
export function topPattern(s: State): string {
  const top = colorAt(s, 4);
  const bits = TOP_RING.map((f) => (colorAt(s, f) === top ? "1" : "0")).join("");
  // A U turn moves the ring by two stickers.
  return [0, 2, 4, 6].map((k) => bits.slice(k) + bits.slice(0, k)).sort()[0];
}

let families: Map<string, LastLayerCase[]> | null = null;

/** The OLL cases with the same top pattern as case `id` (itself included, in case order); none for an unknown id. */
export function ollLookalikes(id: string): readonly LastLayerCase[] {
  families ??= OLL_CASES.reduce((m, kase) => {
    const p = topPattern(applyMoves(solvedState(), invert(toFaceTurns(kase.alg).moves)));
    m.set(p, [...(m.get(p) ?? []), kase]);
    return m;
  }, new Map<string, LastLayerCase[]>());
  for (const family of families.values()) if (family.some((c) => c.id === id)) return family;
  return [];
}

/**
 * The U turns ("", "U", "U2", "U'") that, done before `alg`, solve the last
 * layer up to a final U turn. Several for symmetric cases (Z, E: two; H, Na,
 * Nb: all four); none
 * if `alg` doesn't solve this case.
 */
export function preAufs(s: State, alg: string): string[] {
  return AUFS.filter((pre) => {
    // As face turns the centres stay put, so the last layer ends on the same face whatever grip the
    // algorithm ends in: the final turn is of that face (U), not of whatever is on top then.
    const after = applyMoves(s, toFaceTurns(`${pre} ${alg}`).moves);
    return AUFS.some((post) => isSolved(post ? applyMoves(after, post) : after));
  });
}
