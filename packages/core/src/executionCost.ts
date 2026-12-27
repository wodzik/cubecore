/**
 * Execution cost: how awkward an algorithm is to turn, from its notation
 * alone — lower is easier. Both hands are simulated turn by turn (wrists,
 * thumb, index, middle and ring finger, each with the time it was last used
 * and where it was left): a finger asked again before it's back costs, so does
 * a regrip when no finger can make the turn from the grip the hands are in,
 * and a push, a ring-finger turn, a half turn, a slice or a rotation costs
 * more than a flick (1).
 *
 * The simulation is Trangium's Movecount Coefficient calculator
 * (https://trangium.github.io/MovecountCoefficient/, algSpeed.js), ported
 * with its rules and default weights, but for these things changed after its
 * choices were put beside what cubers use (speedcubedb's votes and acubemy's
 * recommended algorithm for the 57 OLLs, see `EXECUTION_WEIGHTS`):
 *
 * - an M turn is the ring and middle fingers': the index is left where it
 *   was, free for the U turn after it (the original parks it, and a U after
 *   an M then costs a regrip: `r U R' U' M U R U' R'` came to 17.9);
 * - the first of R, r, L or l sets the grip free, at the start and after each
 *   regrip (the original starts in R's, so an algorithm that begins with r
 *   or L paid for a change it never makes);
 * - `offHand`: a wrist turn by the hand that doesn't lead costs more;
 * - `slice` is 2.5, not 1.25: algorithms with S and E came out far easier
 *   than anyone finds them;
 * - `wide` and `back`: a wide u or d costs more than a U or a D (the original
 *   has u at a U's cost), and a B turn more than its fingering alone;
 * - `trigger` and `twoGen`, both off by default: what's well known isn't
 *   easier to turn, and with them on the model agrees less with the timed
 *   algorithms it is tested against.
 *
 *
 *   MIT License — Copyright (c) 2021 trangium
 *   Permission is hereby granted, free of charge, to any person obtaining a
 *   copy of this software and associated documentation files (the
 *   "Software"), to deal in the Software without restriction, including
 *   without limitation the rights to use, copy, modify, merge, publish,
 *   distribute, sublicense, and/or sell copies of the Software, and to permit
 *   persons to whom the Software is furnished to do so, subject to the
 *   following conditions: The above copyright notice and this permission
 *   notice shall be included in all copies or substantial portions of the
 *   Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
 *   EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
 *   MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN
 *   NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 *   DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
 *   OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE
 *   USE OR OTHER DEALINGS IN THE SOFTWARE.
 *
 * It knows one way of fingering, a right-handed one; the left hand's cost is
 * the cost of the algorithm mirrored left for right (`mirrorLR`). It doesn't know
 * risk (lockups), nor how well an algorithm is practised.
 */

import type { Move } from "./moves";
import { mirrorLR, parseAlg } from "./notation";

/** The model's weights; a flick is 1. */
export interface ExecutionWeights {
  /** A turn of the wrist (R, L). */
  wrist: number;
  /** A push (the finger going the other way than a flick). */
  push: number;
  /** A turn by the ring finger. */
  ring: number;
  /** A turn made from a grip it unsettles. */
  destabilize: number;
  /** A regrip, over the time it takes to get to it. */
  regrip: number;
  /** A half turn, times a quarter's. */
  double: number;
  /** An S or E turn, times a face's. */
  slice: number;
  /** How long a finger needs before it turns again. */
  overwork: number;
  /** A turn in the way of the one before. */
  moveBlock: number;
  /** A y or z rotation. */
  rotation: number;
  /** A wrist turn by the hand that doesn't lead (L, for the right), times the leading hand's. */
  offHand: number;
  /** A wide u or d turn, over a U's or a D's. */
  wide: number;
  /** A B turn, over what the fingering makes of it. */
  back: number;
  /** Off for each trigger in the algorithm as it's turned (the sexy move, the sledgehammer, their inverses and mirrors; not one whose U is the AUF left out). */
  trigger: number;
  /** An algorithm of two kinds of turn only, whichever they are (R and U, M and U), times this. */
  twoGen: number;
}

/** The triggers, by their first of four turns; R may be r, and each has its mirror. */
const TRIGGERS = [/^[Rr] U [Rr]' U'$/, /^U [Rr] U' [Rr]'$/, /^[Rr]' F [Rr] F'$/, /^F [Rr]' F' [Rr]$/, /^[Rr]' U' [Rr] U$/, /^U' [Rr]' U [Rr]$/, /^U [Ll] U' [Ll]'$/, /^[Ll]' U' [Ll] U$/, /^U' [Ll]' U [Ll]$/, /^[Ll] F' [Ll]' F$/, /^F' [Ll] F [Ll]'$/, /^[Ll] U [Ll]' U'$/];
function triggers(turns: readonly string[]): number {
  let n = 0;
  for (let i = 0; i + 4 <= turns.length; ) {
    const four = turns.slice(i, i + 4).join(" ");
    if (TRIGGERS.some((t) => t.test(four))) (n++, (i += 4));
    else i++;
  }
  return n;
}

export const EXECUTION_WEIGHTS: Readonly<ExecutionWeights> = Object.freeze({ wrist: 0.8, push: 1.3, ring: 1.4, destabilize: 0.5, regrip: 1, double: 1.65, slice: 2.5, overwork: 2.25, moveBlock: 0.8, rotation: 3.5, offHand: 1.2, wide: 1, back: 0.6, trigger: 0, twoGen: 1 });

export interface ExecutionCostOptions {
  /** The hand that leads; "left" costs the algorithm mirrored left for right. Default "right". */
  hand?: "right" | "left";
  weights?: Partial<ExecutionWeights>;
  /**
   * Count the U turns at the start and at the end, and a y before the first turn (default: left out, with the
   * rotations among them — an AUF goes with the case, not the algorithm). Set it for algorithms that end on a U of their own: an F2L insert, a trigger.
   */
  countAuf?: boolean;
}

/** A finger: when it last turned, and where that left it. */
type Finger = [at: number, where: string];
/** A run of the simulation: [-1, cost, …] done, else [the move it stopped at, cost so far, the wrists it needs, each hand's last use]. */
type Run = [number, number, number, number, number?, number?];

const isRotation = (m: Move): boolean => m.family === "x" || m.family === "y" || m.family === "z";
/** The U turns among these as one turn (none, if they come to nothing). */
const oneU = (moves: readonly Move[]): Move[] => {
  const quarters = (((moves.filter((m) => m.family === "U").reduce((n, m) => n + m.amount, 0) % 4) + 4) % 4) as 0 | 1 | 2 | 3;
  return quarters === 0 ? [] : [{ family: "U", amount: quarters === 3 ? -1 : quarters }];
};

const token = (m: Move): string => m.family + (m.amount === 2 ? "2" : m.amount === -1 ? "'" : "");

/**
 * The algorithm's execution cost, or null where the text isn't an algorithm (or the moves aren't ones the model knows).
 * Lower is easier; a flick is 1, so the cost reads as "about this many easy
 * turns".
 */
export function executionCost(alg: string | readonly Move[], options: ExecutionCostOptions = {}): number | null {
  // (A weight that isn't a number of zero or more is the default: a form's empty field mustn't cost NaN.)
  const w: ExecutionWeights = { ...EXECUTION_WEIGHTS };
  for (const k of Object.keys(w) as (keyof ExecutionWeights)[]) {
    const given = options.weights?.[k];
    if (typeof given === "number" && Number.isFinite(given) && given >= 0) w[k] = given;
  }
  const wristMult = w.wrist, pushMult = w.push, ringMult = w.ring, destabilize = w.destabilize, addRegrip = w.regrip, double = w.double, sesliceMult = w.slice, overWorkMult = w.overwork, moveblock = w.moveBlock, rotation = w.rotation, off = w.offHand;
  let moves: readonly Move[];
  try {
    moves = typeof alg === "string" ? parseAlg(alg) : alg;
  } catch {
    return null; // not an algorithm
  }
  if (options.hand === "left") moves = mirrorLR(moves);
  // A rotation after the last turn is never turned: notation, not execution.
  let end = moves.length;
  while (end > 0 && isRotation(moves[end - 1]!)) end--;
  moves = moves.slice(0, end);
  // An AUF by other names: U turns and y rotations before the first turn (the case, met from another side) are one U
  // turn at most, and so are U turns with rotations among them after the last. The one U left at each end is dropped below.
  if (!options.countAuf) {
    let lead = 0;
    while (lead < moves.length && (moves[lead]!.family === "y" || moves[lead]!.family === "U")) lead++;
    let tail = moves.length;
    // (Any rotation, though after an x or a z "U" is another layer's turn: the simulation below drops a last U
    // whatever stands before it, and an algorithm written that way is rare.)
    while (tail > lead && (isRotation(moves[tail - 1]!) || moves[tail - 1]!.family === "U")) tail--;
    moves = [...oneU(moves.slice(0, lead)), ...moves.slice(lead, tail), ...oneU(moves.slice(tail))];
  }

  // ── Trangium's simulation of one stretch of the algorithm from one grip, as written there ──
  function test(splitSeq: readonly string[], lGrip: number, rGrip: number, speed: number): Run | null {
      let lThumb: Finger = [-1, "home"]; // -1 to represent the time during AUF that you can set your fingers up
      let lIndex: Finger = [-1, "home"];
      let lMiddle: Finger = [-1, "home"];
      let lRing: Finger = [-1, "home"];
      let rThumb: Finger = [-1, "home"];
      let rIndex: Finger = [-1, "home"];
      let rMiddle: Finger = [-1, "home"];
      let rRing: Finger = [-1, "home"];
      let lOhCool = -1;
      let rOhCool = -1;
      let lWrist = lGrip;
      let rWrist = rGrip;
      let grip = 0; // (not held either way yet: the first R, r, L or l says which; till then it does for the right thumb's F', as the original's did)
      let udgrip = -1;
      let prevSpeed: number | null = null;
      let firstMoveSpeed: number | null = null;

      function overwork(finger: Finger, locationPrefer: string, penalty = overWorkMult): number {
          if (finger[1] != locationPrefer) {
              if (speed - finger[0] < penalty) {
                  return penalty - speed + finger[0]
              }
          }
          return 0
      }
      for (let j = 0; j < splitSeq.length; j++) {
          let move = splitSeq[j];
          let normalMove = move.toUpperCase();
          let prevMove = (j==0?" ":splitSeq[j-1]).toUpperCase();
          if (prevSpeed !== null) {
              firstMoveSpeed = speed
              speed = prevSpeed
          }
          if (j < splitSeq.length - 1) {
              if ((move[0] == "U" && splitSeq[j + 1][0] == "D") || (move[0] == "D" && splitSeq[j + 1][0] == "U")) {
                  prevSpeed = speed;
              }
          }
          switch (normalMove) {
              case "R'":
                  if (rWrist == 2) { rWrist = 0 } else if (rWrist > -1 && !(lWrist >= 1 && rWrist <= 0)) { rWrist-- } else { return [j, speed, lWrist, rWrist-1, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])] }
                  speed += wristMult;
                  break;
              case "R":
                  if (rWrist < 2 && !(lWrist <= -1 && rWrist >= 0)) { rWrist++ } else { return [j, speed, lWrist, rWrist+1, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])] }
                  speed += wristMult;
                  break;
              case "R2":
                  if (rWrist >= 1 && lWrist < 1) { rWrist = -1 } else if (lWrist > -1) { rWrist += 2 } else { return [j, speed, lWrist, (rWrist>0)?rWrist-2:rWrist+2, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])] }
                  speed += double*wristMult;
                  break;
              case "U":
                  if (rWrist == 0 && (rThumb[0] + overWorkMult <= speed || rThumb[1] != "top") && rIndex[1] != "m") {
                      if (overwork(rIndex, "home") <= overwork(rMiddle, "home")) {
                          speed += overwork(rIndex, "home");
                          speed++;
                          rIndex = [speed, "uflick"];
                      } else {
                          speed += overwork(rMiddle, "home");
                          speed++;
                          rIndex = [speed, "uflick"];
                          rMiddle = [speed, "uflick"];                        
                      }
                  } else if (rWrist == 1 && lWrist == 0) {
                      speed += overwork(lIndex, "uflick");
                      if (prevMove == "B'") {speed += moveblock+pushMult} else if (prevMove[0] == "B'") {speed += moveblock*0.5+pushMult} else {speed += pushMult}
                      lIndex = [speed, "home"];
                  } else if (lWrist == 0 && prevMove[0] != "F" && prevMove[0] != "B") {
                      if (lIndex[1] == "uflick") {
                          speed += overwork(lIndex, "eido", 0.75*overWorkMult);
                          speed = Math.max(speed, lOhCool + 2.5);
                      } else {
                          speed += overwork(lIndex, "eido", 1.25*overWorkMult);
                      }
                      speed += 1.15*pushMult;
                      lIndex = [speed, "uflick"];
                      lOhCool = speed;
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "U'":
                  if (lWrist == 0 && (lThumb[0] + overWorkMult <= speed || lThumb[1] != "top") && lIndex[1] != "m") {
                      if (overwork(lIndex, "home") <= overwork(lMiddle, "home")) {
                          speed += overwork(lIndex, "home");
                          speed++;
                          lIndex = [speed, "uflick"];
                      } else {
                          speed += overwork(lMiddle, "home");
                          speed++;
                          lIndex = [speed, "uflick"];
                          lMiddle = [speed, "uflick"];                        
                      }
                  } else if (lWrist == 1 && rWrist == 0) {
                      speed += overwork(rIndex, "uflick");
                      if (prevMove == "B") {speed += moveblock+pushMult} else if (prevMove[0] == "B'") {speed += moveblock*0.5+pushMult} else {speed += pushMult}
                      rIndex = [speed, "home"];
                  } else if (rWrist == 0 && prevMove[0] != "F" && prevMove[0] != "B") {
                      if (rIndex[1] == "uflick") {
                          speed += overwork(rIndex, "eido", 0.75*overWorkMult);
                          speed = Math.max(speed, rOhCool + 2.5);
                      } else {
                          speed += overwork(rIndex, "eido", 1.25*overWorkMult);
                      }
                      speed += 1.15*pushMult;
                      rIndex = [speed, "uflick"];
                      rOhCool = speed;
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "U2":
                  if (rWrist == 0 && (lIndex[1] == "m" || lWrist != 0 || (Math.max(overwork(rIndex, "home"), overwork(rMiddle, "home"), overwork(rRing, "u2grip")) <= Math.max(overwork(lIndex, "home"), overwork(lMiddle, "home"), overwork(lRing, "u2grip"))))) {
                      speed += overwork(rIndex, "home");
                      speed += overwork(rMiddle, "home");
                      speed += overwork(rRing, "u2grip", moveblock*overWorkMult);
                      speed += double;
                      rIndex = [speed, "uflick"];
                      rMiddle = [speed, "uflick"];
                  } else if (lWrist == 0) {
                      speed += overwork(lIndex, "home");
                      speed += overwork(lMiddle, "home");
                      speed += overwork(lRing, "u2grip", moveblock*overWorkMult);
                      speed += double;
                      lIndex = [speed, "uflick"];
                      lMiddle = [speed, "uflick"];
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "D":
                  if (lWrist == 0 && (rWrist != 0 || (Math.max(overwork(lRing, "home"), overwork(lMiddle, "home")) <= Math.max(overwork(rRing, "dflick"), overwork(rMiddle, "home"))))) {
                      speed += overwork(lRing, "home");
                      speed += overwork(lMiddle, "home");
                      if (prevMove[0] == "B") {speed += moveblock*0.5+ringMult} else {speed += ringMult}
                      lRing = [speed, "dflick"];
                  } else if (rWrist == 0 && prevMove[0] != "B") {
                      speed += overwork(rRing, "dflick");
                      speed += overwork(rMiddle, "home");
                      speed += ringMult*pushMult;
                      rRing = [speed, "home"];
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "D'":
                  if (rWrist == 0 && (lWrist != 0 || (Math.max(overwork(rRing, "home"), overwork(rMiddle, "home")) <= Math.max(overwork(lRing, "dflick"), overwork(lMiddle, "home"))))) {
                      speed += overwork(rRing, "home");
                      speed += overwork(rMiddle, "home");
                      if (prevMove[0] == "B") {speed += moveblock*0.5+ringMult} else {speed += ringMult}
                      rRing = [speed, "dflick"]
                  } else if (lWrist == 0 && prevMove[0] != "B") {
                      speed += overwork(lRing, "dflick");
                      speed += overwork(lMiddle, "home");
                      speed += ringMult*pushMult;
                      lRing = [speed, "home"];
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "D2":
                  if (rWrist == 0 && (lWrist != 0 || (Math.max(overwork(rMiddle, "home"), overwork(rRing, "home")) <= Math.max(overwork(lMiddle, "home"), overwork(lRing, "home"))))) {
                      speed += overwork(rMiddle, "home");
                      speed += overwork(rRing, "home");
                      if (prevMove[0] == "B") {speed += moveblock*0.5+double*ringMult} else {speed += double*ringMult}
                      rRing = [speed, "dflick"]
                  } else if (lWrist == 0) {
                      speed += overwork(lMiddle, "home");
                      speed += overwork(lRing, "home");
                      if (prevMove[0] == "B") {speed += moveblock*0.5+double*ringMult} else {speed += double*ringMult}
                      lRing = [speed, "dflick"]
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "F":
                  if (rWrist == -1) {
                      speed += overwork(rIndex, "home");
                      speed += 1;
                      rIndex = [speed, "uflick"]
                  } else if (lWrist == 1 && move != "f") {
                      speed += overwork(lRing, "home");
                      if (prevMove[0] == "D") {speed += moveblock*0.5+ringMult} else {speed += 1}
                      lRing = [speed, "dflick"];
                  } else if (rWrist == 1 && prevMove[0] != "D" && move != "f") {
                      speed += overwork(rRing, "dflick");
                      speed += ringMult*pushMult;
                      rRing = [speed, "home"]
                  } else if (lWrist == -1 && rWrist == 0 && overwork(rIndex, "uflick") == 0) {
                      speed += 1;
                      rIndex = [speed, "fflick"];
                  } else if (lWrist == -1 && overwork(lIndex, "uflick") == 0 && prevMove[0] != "U") {
                      speed += pushMult;
                      lIndex = [speed, "home"]
                  } else if (lWrist == -1 && grip == -1) {
                      speed += overwork(lThumb, "top", 0.9*overWorkMult)
                      speed += overwork(lIndex, "top");
                      if (prevMove[0] == "D") {speed += 1.8} else {speed += 1};
                      lWrist++;
                      lThumb = [speed, "leftu"];
                      lIndex = [speed, "top"];
                  } else if (lWrist == 0 && grip == -1) {
                      speed += overwork(lThumb, "bottom");
                      speed += overwork(lIndex, "top");
                      if (prevMove[0] == "D") {speed += 2.05} else {speed += 1.25};
                      lThumb = [speed, "top"]
                      lIndex = [speed, "top"] 
                  } else if (rWrist == 0 && lWrist == 0 && move == "f") {
                      speed += overwork(rIndex,"uflick");
                      speed += overwork(rMiddle,"home");
                      speed += 1;
                      rIndex = [speed, "fflick"];
                  } else if (j == 0 && rWrist == 0 && lWrist == 0) {
                      speed += overwork(rThumb,"top");
                      speed += 1;
                      rThumb = [speed, "rdown"];
                      rMiddle = [speed, "uflick"];
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "F'":
                  if (lWrist == -1) {
                      speed += overwork(lIndex, "home");
                      speed += 1;
                      lIndex = [speed, "uflick"]
                  } else if (rWrist == 1 && move != "f") {
                      speed += overwork(rRing, "home");
                      if (prevMove[0] == "D") {speed += moveblock*0.5+ringMult} else {speed += 1}
                      rRing = [speed, "dflick"];
                  } else if (lWrist == 1 && prevMove[0] != "D" && move != "f") {
                      speed += overwork(lRing, "dflick");
                      speed += ringMult*pushMult;
                      lRing = [speed, "home"]
                  } else if (rWrist == -1 && lWrist == 0 && overwork(lIndex, "uflick") == 0) {
                      speed += 1;
                      lIndex = [speed, "fflick"];
                  } else if (rWrist == -1 && overwork(rIndex, "uflick") == 0 && prevMove[0] != "U") {
                      speed += pushMult;
                      rIndex = [speed, "home"]
                  } else if (rWrist == -1 && grip != -1) {
                      speed += overwork(rThumb, "top", 0.9*overWorkMult)
                      speed += overwork(rIndex, "top");
                      if (prevMove[0] == "D") {speed += 1.8} else {speed += 1};
                      rWrist++;
                      rThumb = [speed, "rightu"];
                      rIndex = [speed, "top"]
                  } else if (rWrist == 0 && grip != -1) {
                      speed += overwork(rThumb, "bottom")
                      speed += overwork(rIndex, "top");
                      if (prevMove[0] == "D") {speed += 2.05} else {speed += 1.25};
                      rThumb = [speed, "top"]
                      rIndex = [speed, "top"]     
                  } else if (lWrist == 0 && rWrist == 0 && move == "f'") {
                      speed += overwork(lIndex,"uflick");
                      speed += overwork(lMiddle,"home");
                      speed += 1;
                      lIndex = [speed, "fflick"];} 
                  else if (j == 0 && rWrist == 0 && lWrist == 0) {
                      speed += overwork(lThumb,"top");
                      speed += 1;
                      lThumb = [speed, "rdown"];
                      lMiddle = [speed, "uflick"];
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "F2":
                  if (rWrist == -1 && (lWrist != -1 || (Math.max(overwork(rIndex, "home"), overwork(rMiddle, "home"), overwork(rRing, "u2grip")) <= Math.max(overwork(lIndex, "home"), overwork(lMiddle, "home"), overwork(lRing, "u2grip"))))) {
                      speed += overwork(rIndex, "home");
                      speed += overwork(rMiddle, "home");
                      speed += overwork(rRing, "u2grip");
                      speed += double;
                      rIndex = [speed, "uflick"];
                      rMiddle = [speed, "uflick"]
                  } else if (lWrist == -1) {
                      speed += overwork(lIndex, "home");
                      speed += overwork(lMiddle, "home");
                      speed += overwork(lRing, "u2grip");
                      speed += double;
                      lIndex = [speed, "uflick"];
                      lMiddle = [speed, "uflick"];
                  } else if (rWrist == 1 && (lWrist != 1 || (Math.max(overwork(rMiddle, "home"), overwork(rRing, "home")) <= Math.max(overwork(lMiddle, "home"), overwork(lRing, "home"))))) {
                      speed += overwork(rMiddle, "home");
                      speed += overwork(rRing, "home");
                      if (prevMove[0] == "D") {speed += double*ringMult+moveblock*0.5} else {speed += double*ringMult}
                      rRing = [speed, "dflick"]
                  } else if (lWrist == 1) {
                      speed += overwork(lMiddle, "home");
                      speed += overwork(lRing, "home");
                      if (prevMove[0] == "D") {speed += double*ringMult+moveblock*0.5} else {speed += double*ringMult}
                      lRing = [speed, "dflick"]
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "L":
                  if (lWrist == 2) { lWrist = 0 } else if (lWrist > -1 && !(rWrist >= 1 && lWrist <= 0)) { lWrist-- } else { return [j, speed, lWrist-1, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])] }
                  speed += wristMult*off;
                  break;
              case "L'":
                  if (lWrist < 2 && !(rWrist <= -1 && lWrist >= 0)) { lWrist++ } else { return [j, speed, lWrist+1, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])] }
                  speed += wristMult*off;
                  break;
              case "L2":
                  if (lWrist >= 1 && rWrist < 1) { lWrist = -1 } else if (rWrist > -1) { lWrist += 2 } else { return [j, speed, (lWrist>0)?lWrist-2:lWrist+2, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])] }
                  speed += double*wristMult*off;
                  break;
              case "B":
                  if (rWrist == 1) {
                      speed += overwork(rIndex, "home");
                      speed++;
                      rIndex = [speed, "uflick"];
                  } else if (lWrist == -1) {
                      speed += overwork(lRing, "home");
                      speed += overwork(lMiddle, "home");
                      if (prevMove[0] == "U") {speed += moveblock*0.5+ringMult} else {speed += ringMult}
                      lRing = [speed, "dflick"];
                  } else if (lWrist == 1 && prevMove[0] != "U" && prevMove[0] != "D") {
                      if (lIndex[1] == "uflick") {
                          speed += overwork(lIndex, "eido", 0.75*overWorkMult);
                          speed = Math.max(speed, lOhCool + 2.5);
                      } else {
                          speed += overwork(lIndex, "eido", 1.25*overWorkMult);
                      }
                      speed += 1.15*pushMult;
                      lIndex = [speed, "uflick"];
                      lOhCool = speed;
                  } else if (lWrist == 0 && (rWrist == 1 || rWrist == -1)) {
                      speed += overwork(lIndex, "top", 0.9*overWorkMult);
                      if (prevMove[0] == "U") {speed += 1.45} else {speed += 1}
                      lIndex = [speed, "leftdb"];
                  } else if (rWrist == -1 && prevMove[0] != "U") {
                      speed += overwork(rRing, "dflick");
                      speed += overwork(rMiddle, "home");
                      speed += ringMult*pushMult;
                      rRing = [speed, "home"]
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "B'":
                  if (lWrist == 1) {
                      speed += overwork(lIndex, "home");
                      speed++;
                      lIndex = [speed, "uflick"];
                  } else if (rWrist == -1) {
                      speed += overwork(rRing, "home");
                      speed += overwork(rMiddle, "home");
                      if (prevMove[0] == "U") {speed += moveblock*0.5+ringMult} else {speed += ringMult}
                      rRing = [speed, "dflick"];
                  } else if (rWrist == 1 && prevMove[0] != "U" && prevMove[0] != "D") {
                      if (rIndex[1] == "uflick") {
                          speed += overwork(rIndex, "eido", 0.75*overWorkMult);
                          speed = Math.max(speed, rOhCool + 2.5);
                      } else {
                          speed += overwork(rIndex, "eido", 1.25*overWorkMult);
                      }
                      speed += 1.15*pushMult;
                      rIndex = [speed, "uflick"];
                      rOhCool = speed;
                  } else if (rWrist == 0 && (lWrist == 1 || lWrist == -1)) {
                      speed += overwork(rIndex, "top", 0.9*overWorkMult);
                      if (prevMove[0] == "U") {speed += 1.45} else {speed += 1}
                      rIndex = [speed, "rightdb"];
                  } else if (lWrist == -1 && prevMove[0] != "U") {
                      speed += overwork(lRing, "dflick");
                      speed += overwork(lMiddle, "home");
                      speed += ringMult*pushMult;
                      lRing = [speed, "home"];
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "B2":
                  if (rWrist == 1 && (lWrist != 1 || (Math.max(overwork(rIndex, "home"), overwork(rMiddle, "home"), overwork(rRing, "u2grip")) <= Math.max(overwork(lIndex, "home"), overwork(lMiddle, "home"), overwork(lRing, "u2grip"))))) {
                      speed += overwork(rIndex, "home");
                      speed += overwork(rMiddle, "home");
                      speed += overwork(rRing, "u2grip");
                      speed += double;
                      rIndex = [speed, "uflick"];
                      rMiddle = [speed, "uflick"]
                  } else if (lWrist == 1) {
                      speed += overwork(lIndex, "home");
                      speed += overwork(lMiddle, "home");
                      speed += overwork(lRing, "u2grip");
                      speed += double;
                      lIndex = [speed, "uflick"];
                      lMiddle = [speed, "uflick"];
                  } else if (lWrist == -1 && (rWrist != -1 || (Math.max(overwork(rMiddle, "home"), overwork(rRing, "home")) > Math.max(overwork(lMiddle, "home"), overwork(lRing, "home"))))) {
                      speed += overwork(lMiddle, "home");
                      speed += overwork(lRing, "home");
                      if (prevMove[0] == "U") {speed += moveblock*0.5+double*ringMult} else {speed += double*ringMult}
                      lRing = [speed, "dflick"]
                  } else if (rWrist == -1) {
                      speed += overwork(rMiddle, "home");
                      speed += overwork(rRing, "home");
                      if (prevMove[0] == "U") {speed += moveblock*0.5+double*ringMult} else {speed += double*ringMult}
                      rRing = [speed, "dflick"]
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "S":
                  if (rWrist == 0 && (lWrist != 0 || overwork(rIndex, "top", 1.25*overWorkMult) <= (moveblock*0.5+pushMult-1)*sesliceMult)) {
                      speed += overwork(rIndex, "top", 1.25*overWorkMult);
                      speed += sesliceMult;
                      rIndex = [speed, "sflick"];
                  } else if (lWrist == 0 && rWrist == -1) {
                      speed += overwork(rIndex, "home", 1.25*overWorkMult);
                      speed += overwork(rThumb, "top", 1.25*overWorkMult);
                      speed += overwork(rMiddle, "home", 1.25*overWorkMult)
                      speed += sesliceMult;
                      rThumb = [speed, "top"];
                      rMiddle = [speed, "eflick"];
                  } else if (lWrist == 0 && (rWrist == 0 || (rWrist == 1 && (prevMove == "R" || prevMove == "L")))) {
                      speed += overwork(lIndex, "uflick", 1.25*overWorkMult);
                      if (prevMove[0] == "U") {speed += moveblock*0.5+pushMult*sesliceMult} else {speed += pushMult*sesliceMult}
                      lIndex = [speed, "top"];
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])];
                  }
                  break;
              case "S'":
                  if (lWrist == 0 && (rWrist != 0 || overwork(lIndex, "top", 1.25*overWorkMult) <= (moveblock*0.5+pushMult-1)*sesliceMult)) {
                      speed += overwork(lIndex, "top", 1.25*overWorkMult);
                      speed += sesliceMult;
                      lIndex = [speed, "sflick"];
                  } else if (rWrist == 0 && lWrist == -1) {
                      speed += overwork(lIndex, "home", 1.25*overWorkMult);
                      speed += overwork(lThumb, "bottom", 1.25*overWorkMult);
                      speed += overwork(lMiddle, "home", 1.25*overWorkMult);
                      speed += sesliceMult;
                      lThumb = [speed, "top"];
                      lMiddle = [speed, "eflick"];
                  } else if (rWrist == 0 && (lWrist == 0 || (lWrist == 1 && (prevMove == "R" || prevMove == "L")))) {
                      speed += overwork(rIndex, "uflick", 1.25*overWorkMult);
                      if (prevMove[0] == "U") {speed += moveblock*0.5+pushMult*sesliceMult} else {speed += pushMult*sesliceMult}
                      rIndex = [speed, "top"];
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])];
                  }
                  break;
              case "S2":
                  if ((rWrist == -1 || rWrist == 1) && lWrist == 0) {
                      speed += overwork(rThumb, "home");
                      speed += overwork(rIndex, "home");
                      speed += overwork(rMiddle, "home");
                      speed += overwork(rRing, "u2grip");
                      speed += sesliceMult*double;
                      rMiddle = [speed, "e"];
                      rIndex = [speed, "e"];
                  } else if ((lWrist == -1 || lWrist == 1) && rWrist == 0) {
                      // (The original books this one on the right hand's fingers too; kept, so the costs stay its costs.)
                      speed += overwork(lThumb, "home");
                      speed += overwork(lIndex, "home");
                      speed += overwork(lMiddle, "home");
                      speed += overwork(lRing, "u2grip");
                      speed += sesliceMult*double;
                      rMiddle = [speed, "e"];
                      rIndex = [speed, "e"];
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "E":
                  if ((rWrist == 1 || rWrist == -1) && lWrist == 0) {
                      speed += overwork(lIndex, "home");
                      speed += sesliceMult;
                      lIndex = [speed, "e"];
                  } else if ((lWrist == 1 || lWrist == -1) && rWrist == 0 && prevMove[0] != "B") {
                      speed += overwork(rIndex, "e");
                      speed += sesliceMult*pushMult;
                      rIndex = [speed, "home"];
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "E'":
                  if ((lWrist == 1 || lWrist == -1) && rWrist == 0) {
                      speed += overwork(rIndex, "home");
                      speed += sesliceMult;
                      rIndex = [speed, "e"];
                  } else if ((rWrist == 1 || rWrist == -1) && lWrist == 0 && prevMove[0] != "B") {
                      speed += overwork(lIndex, "e");
                      speed += sesliceMult*pushMult;
                      lIndex = [speed, "home"];
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "E2":
                  if ((lWrist == 1 || lWrist == -1) && rWrist == 0) {
                      speed += overwork(rIndex, "home");
                      speed += overwork(rMiddle, "home");
                      speed += overwork(rRing, "u2grip");
                      speed += sesliceMult*double;
                      rIndex = [speed, "e"];
                      rMiddle = [speed, "e"];
                  } else if ((rWrist == 1 || rWrist == -1) && lWrist == 0) {
                      speed += overwork(lIndex, "home");
                      speed += overwork(lMiddle, "home");
                      speed += overwork(lRing, "u2grip");
                      speed += sesliceMult*double;
                      lIndex = [speed, "e"];
                      lMiddle = [speed, "e"];
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "M'":
                  if (lWrist == 0) {
                      speed += overwork(lThumb, "home");
                      speed += overwork(lMiddle, "m");
                      speed += overwork(lRing, "m");
                      if (prevMove[0] == "B") {speed += 1.8} else {speed += 1}
                      lThumb = [speed, "home"];
                      lMiddle = [speed, "mflick"];
                      lRing = [speed, "m"]
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "M":
                  if (lWrist == 0 && prevMove[0] != "B") {
                      speed += overwork(lThumb, "home");
                      speed += overwork(lMiddle, "mflick", 1.25*overWorkMult);
                      speed += overwork(lRing, "m");
                      speed += pushMult;
                      lThumb = [speed, "home"];
                      lMiddle = [speed, "m"];
                      lRing = [speed, "m"]
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "M2":
                  if (lWrist == 0) {
                      speed += overwork(lThumb, "home");
                      speed += overwork(lMiddle, "m");
                      speed += overwork(lRing, "m");
                      if (prevMove[0] == "B") {speed += moveblock+double} else {speed += double}
                      lThumb = [speed, "home"];
                      lMiddle = [speed, "mflick"];
                      lRing = [speed, "m"]
                  } else {
                      return [j, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "X":
                  lWrist += 1;
                  rWrist += 1;
                  if (lWrist > 1 || rWrist > 1) {
                      return [j+1, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "X'":
                  lWrist -= 1;
                  rWrist -= 1;
                  if (lWrist < -1 || rWrist < -1) {
                      return [j+1, speed, lWrist, rWrist, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "X2":
                  if (lWrist >= 1 && rWrist >= 1) {
                      lWrist -= 2;
                      rWrist -= 2;
                  } else if (lWrist <= -1 && rWrist <= -1) {
                      lWrist += 2;
                      rWrist += 2;
                  } else if (lWrist+rWrist > 0) {
                      return [j, speed, lWrist-2, rWrist-2, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  } else {
                      return [j, speed, lWrist+2, rWrist+2, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]
                  }
                  break;
              case "Y": case "Y'": case "Z": case "Z'":
                  speed += rotation;
                  return [j+1, speed, 0, 0, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]                  
                  break;
              case "Y2": case "Z2":
                  speed += rotation*double;
                  return [j+1, speed, 0, 0, Math.max(lThumb[0], lIndex[0], lMiddle[0], lRing[0]), Math.max(rThumb[0], rIndex[0], rMiddle[0], rRing[0])]                  
                  break;
              default:
                  return null
          }
          if (firstMoveSpeed !== null) {
              speed = Math.max(firstMoveSpeed, speed) + 0.5;
              prevSpeed = null;
              firstMoveSpeed = null;
          }
          if (grip == 0 && "RrLl".includes(move[0]!)) grip = move[0] == "R" || move[0] == "l" ? 1 : -1;
          if ((move[0] == "R" || move[0] == "l") && grip == -1) {
              grip = 1;
              speed += 0.65;
          } else if ((move[0] == "r" || move[0] == "L") && grip == 1) {
              grip = -1;
              speed += 0.65;
          }
          if (move[0] == "u" || move[0] == "d") speed += w.wide;
          if (normalMove[0] == "B") speed += w.back;
          if ((move[0] == "d") && udgrip == -1) {
              udgrip = 1;
              speed += 2.25;
          } else if ((move[0] == "U" || move[0] == "u") && udgrip == 1) {
              udgrip = -1;
              speed += 2.25;
          }
          if (j >= 2) {
              if ((normalMove == "R" && move == splitSeq[j - 2] && splitSeq[j - 1].toUpperCase() == "U'") || (normalMove == "R'" && move == splitSeq[j - 2] && splitSeq[j - 1].toUpperCase() == "U")) {
                  speed -= 0.5;
              } else if ((normalMove == "R" && move == splitSeq[j - 2] && splitSeq[j - 1].toUpperCase() == "D'" && rWrist == 1) || (normalMove == "R'" && move == splitSeq[j - 2] && splitSeq[j - 1].toUpperCase() == "D")) {
                  speed -= 0.3;
              }
          }
          if (normalMove == "U" && (lWrist == -1 || rWrist == -1)) {
              speed += destabilize;
          }
          if (normalMove == "B" && (lWrist == 0 || rWrist == 0)) {
              speed += destabilize;
          }
          if (normalMove == "D" && (lWrist == 1 || rWrist == 1)) {
              speed += destabilize;
          }
          if (normalMove == "S" && (lWrist == 1 || rWrist == 1 || lWrist == -1 || rWrist == -1)) {
              speed += destabilize;
          }
          if (normalMove == "E" && (lWrist == 0 || rWrist == 0)) {
              speed += destabilize;
          }
      }
      return [-1, speed, lGrip, rGrip]
  }

  // ── What's turned: the algorithm without its AUF ──
  let splitSeq = moves.map(token);
  if (!options.countAuf) {
    if (splitSeq.length >= 1) {
      if (splitSeq[0]![0] == "U") splitSeq.shift();
      else if (splitSeq.length >= 2 && splitSeq[0]![0]!.toLowerCase() == "d" && splitSeq[1]![0] == "U") {
        splitSeq[1] = splitSeq[0]!;
        splitSeq.shift();
      }
    }
    if (splitSeq.length >= 1) {
      const last = splitSeq.length - 1;
      if (splitSeq[last]![0] == "U") splitSeq.pop();
      else if (splitSeq.length >= 2 && splitSeq[last]![0]!.toLowerCase() == "d" && splitSeq[last - 1]![0] == "U") {
        splitSeq[last - 1] = splitSeq[last]!;
        splitSeq.pop();
      }
    }
  }

  // ── The cheapest way through: from each starting grip, and after each stop from each regrip ──
  const turned = [...splitSeq];
  const kinds = new Set(turned.map((t) => t[0]!).filter((f) => !"xyz".includes(f)));
  const whole = (cost: number): number => Math.max(0, (cost - w.trigger * triggers(turned)) * (kinds.size === 2 ? w.twoGen : 1));
  let tests: (Run | null)[] = [test(splitSeq, 0, 0, 0), test(splitSeq, 0, -1, 1 + addRegrip), test(splitSeq, 0, 1, 1 + addRegrip), test(splitSeq, -1, 0, 1 + addRegrip), test(splitSeq, 1, 0, 1 + addRegrip)];
  // (Every round but a stuck one gets further into the algorithm; a stuck one — no grip turns the next move — ends it.)
  for (let round = 0; round <= moves.length * 2 + 2; round++) {
    if (tests.length === 0 || tests.some((t) => t === null)) return null;
    let bestTest = tests[0]!;
    for (let i = 1; i < tests.length; i++) {
      const compTest = tests[i]!;
      if (compTest[0] == -1 && (bestTest[0] != -1 || bestTest[1] > compTest[1])) bestTest = compTest;
      else if (compTest[0] > bestTest[0] && bestTest[0] != -1) bestTest = compTest;
      else if (compTest[0] == bestTest[0] && compTest[1] < bestTest[1] && bestTest[0] != -1) bestTest = compTest;
    }
    if (bestTest[0] == -1) return Math.round(whole(bestTest[1]) * 10) / 10;
    tests = [];

    const prevMoveType = bestTest[0] >= 1 ? splitSeq[bestTest[0] - 1]![0]! : " ";
    const prev2Type = bestTest[0] >= 2 ? splitSeq[bestTest[0] - 2]![0]! : " ";
    const doubleRegrip = (bestTest[2] > 1 || bestTest[2] < -1) && (bestTest[3] > 1 || bestTest[3] < -1);
    const rest = splitSeq.slice(bestTest[0]);

    for (let leftWrist = -1; leftWrist < 2; leftWrist++) {
      for (let rightWrist = -1; rightWrist < 2; rightWrist++) {
        const leftMatch = bestTest[2] == leftWrist;
        const rightMatch = bestTest[3] == rightWrist;
        if (["X", "x", "Y", "y", "Z", "z"].includes(prevMoveType)) {
          // After a rotation the hands take the cube up any way.
          tests.push(test(rest, leftWrist, rightWrist, bestTest[1]));
        } else {
          const rMoveLatency = prevMoveType == "R" || prev2Type == "R" || prevMoveType == "r" || prev2Type == "r" ? 1 : 0;
          const lMoveLatency = prevMoveType == "L" || prev2Type == "L" || prevMoveType == "l" || prev2Type == "l" ? 1 : 0;
          if (leftMatch || doubleRegrip) {
            const rHandLatency = Math.max(0, 2 - (bestTest[1] - (bestTest[5] ?? 0))); // since the right hand last moved
            const penalty = Math.max(rHandLatency, rMoveLatency, lMoveLatency * 2);
            tests.push(test(rest, leftWrist, rightWrist, bestTest[1] + penalty + addRegrip));
          } else if (rightMatch) {
            const lHandLatency = Math.max(0, 2 - (bestTest[1] - (bestTest[4] ?? 0))); // since the left hand last moved
            const penalty = Math.max(lHandLatency, lMoveLatency, rMoveLatency * 2);
            tests.push(test(rest, leftWrist, rightWrist, bestTest[1] + penalty + addRegrip));
          }
        }
      }
    }
    splitSeq = rest;
  }
  return null;
}
