# Core and methods (`@wodzik/cubecore/core`, `cfop`, `roux`, `zz`, `petrus`, `lbl`, `methods`)

`@wodzik/cubecore/core` is headless — no DOM, no three.js — and runs in the browser,
Node, Bun and workers. Everything else builds on it.

## State and notation

A state is a `Uint8Array` of 54 stickers: position → which sticker sits there
(faces in Kociemba order U R F D L B, 9 stickers each). Centres are stickers
too, so rotations and slices are ordinary permutations.

```ts
import { applyMoves, isSolved, parseAlg, formatAlg, invert, simplify, moveCount, solvedState } from "@wodzik/cubecore/core";

const s = applyMoves(solvedState(), "R U R' U'");   // a string or Move[]
isSolved(s);                                        // false; a solved cube held any way counts as solved

const moves = parseAlg("[R, U] (R U2)3 M' . x");    // commutators, repeats, pauses, rotations
formatAlg(invert(moves));
simplify(parseAlg("R R U U'"));                     // R2
moveCount(moves, "stm");                            // htm, qtm, stm, etm
```

- `parseAlgDocument(text)` keeps comments and the source range of every move
  (for highlighting the text while an algorithm plays); `NotationError` has
  the position of a mistake.
- `mirrorLR(moves)` mirrors left ↔ right.
- `CubeState` is a mutable wrapper for hot loops: `new CubeState().apply("R U").isSolved()`.
- `relativeState(from, to)` is the state whose solution takes `from` to `to` —
  how every solver and scramble works from the cube's current state.

### Pieces, facelets, share codes

- `toCubies(state)` / `fromCubies(c)` — corner / edge permutation and
  orientation (Kociemba numbering), `isSolvable(c)`.
- `toFaceletString` / `fromFaceletString` — the 54-letter "UUUUUUUUURRR…"
  strings other solvers use; `stateFromFacelets` / `faceletsOf` read and write
  colour strings.
- `encodeState(state)` / `decodeState(text)` — a state in 15 URL-safe
  characters, for links and storage.

### Execution cost

`executionCost(alg, { hand?, weights?, countAuf? })` says how awkward an algorithm is to turn, from its notation alone: lower is easier, a flick is 1, `null` where the text isn't an algorithm. Both hands are simulated turn by turn — a finger asked again before it's back costs, so does a regrip, and a push, a ring-finger turn, a half turn, a slice or a rotation costs more than a flick. The simulation is [Trangium's Movecount Coefficient](https://trangium.github.io/MovecountCoefficient/) (MIT), changed where its choices parted from what cubers use (an M leaves the index finger free, the first grip is free, S and E cost more, and so do the other hand's wrist, a wide u or d and a B); the weights are `EXECUTION_WEIGHTS`, and `trigger` and `twoGen` among them are off unless set.

- One way of fingering, a right-handed one; `hand: "left"` costs the algorithm mirrored left for right (`mirrorLR`).
- A rotation after the last turn is never counted. U turns at the start and at the end, with a y before the first turn and rotations among those at the end, are left out (an AUF goes with the case), unless `countAuf`: set it for algorithms that end on a U of their own (an F2L insert).
- A weight that isn't a number of zero or more is the default.
- It doesn't know risk (lockups) or practice, and it's made for a 3×3×3.

Use it to order algorithms for the same case, not as a time: on one cuber's timed PLLs it follows the order of his times a little better than the move count does.

## Frames and colour neutrality

A `Frame` is one of the 24 ways to hold the cube (`FRAMES`). Every check is
written once for the canonical grip (first layer on D, last layer on U) and
run on `view(state, frame)`, so every method works on any face in any
colour scheme.

```ts
import { FRAMES, frameFor, frameForColors, view, transformMoves } from "@wodzik/cubecore/core";

const whiteDown = frameForColors(state, "U");       // the frame with the white (U-coloured) centre down
const canonical = view(state, whiteDown);           // the state as seen held that way
transformMoves(parseAlg("R U R'"), frameFor("F"));  // the same moves for a cube held with F down
```

## Methods

A method is data: an ordered list of stages, each a check on the canonical
view. The method packages build theirs from `checks` (`crossSolved`,
`solvedPairs`, `topOriented`, `edgesOrientedFB`…), so adding a method needs
no engine change.

```ts
import { MethodTracker, analyzeSolve } from "@wodzik/cubecore/core";
import { CFOP } from "@wodzik/cubecore/cfop";

const tracker = new MethodTracker(CFOP, "R U F' D2 …");     // the scramble (or a start state)
cube.on("move", ({ move, time }) => {
  for (const b of tracker.push(move, time)) console.log(b.stage, b.moveIndex, b.detail, b.case);
});
tracker.current;      // { next: "oll", done: false, frame, case: "OLL 27" }
tracker.bottomFace;   // the face the cross was built on

analyzeSolve(CFOP, scramble, solution, times);        // all boundaries at once
```

The tracker follows the method in all 24 frames at once and reports the
one that got furthest, so a cross that appears by accident elsewhere
doesn't take over the analysis. `detail` is the F2L slot as physical faces
("FR"…); `case` is the OLL / PLL / CMLL the stage started from.

| package | method | stages | extras |
|---|---|---|---|
| `@wodzik/cubecore/cfop` | `CFOP` | cross, F2L 1–4 (any order), OLL, PLL, AUF | OLL / PLL / F2L recognition ([cases.md](cases.md)), masks `cross` `f2l` `oll` `pll` `coll` `zbll` `els` `cls`…, `CFOP_TRAINERS` |
| `@wodzik/cubecore/roux` | `ROUX` | first block, second block, CMLL, EO, UL/UR, L4E | CMLL recognition, masks `fb` `blocks` `cmll` `lse` `eo` `ulur`, `ROUX_TRAINERS` |
| `@wodzik/cubecore/zz` | `ZZ` | EOLine, left and right block, last layer | EOCross check, masks `eoline` `eocross` `f2l`, `ZZ_TRAINERS` |
| `@wodzik/cubecore/petrus` | `PETRUS` | 2×2×2, 2×2×3, EO, F2L, last layer | masks |
| `@wodzik/cubecore/lbl` | `LBL` | the beginner's method: cross, first layer, second layer, orient, permute corners, permute edges | masks |
| `@wodzik/cubecore/methods` | `METHODS`, `methodById` | all of the above | `maskByName("cfop:oll", frame)`, `MASK_NAMES` |

Trainer stages (`CFOP_TRAINERS`…) are the stage definitions the solver uses
for trainer scrambles — see [scrambles.md](scrambles.md).

## Masks

A mask gives every sticker a state: `regular`, `dim`, `ignored` (grey),
`oriented` (a single colour for "oriented" pieces), `misoriented` (its
opposite: a colour for pieces the wrong way round) or `invisible`. Masks are
rules on the canonical grip, built for the frame the cube is held in:

```ts
import { buildMask, presetMask } from "@wodzik/cubecore/core";
import { cfopMask } from "@wodzik/cubecore/cfop";

renderer.setMask(cfopMask("oll", whiteDown));
presetMask("first-layer");
buildMask((facelet, cubie) => (cubie.kind === "corner" ? "regular" : "ignored"), frame);
```

## Smart-cube moves

A smart cube reports face turns only. Three helpers bridge the gap between
what it reports and what was written:

- `toFaceTurns(alg, start?)` — an algorithm with rotations, slices and wide
  moves as the face turns the cube will report, and how it ends up held.
  `OrientationTracker` does the same one move at a time.
- `MoveCollapser` — the live move log: R R → R2, R L' → M (within
  `sliceWindowMs`, 200 ms by default). `push(move, time)` returns what to
  remove from the end of the log and what to add.
- `SequenceTracker(target, start, { frame, maxCorrection })` — following a
  scramble or an algorithm: done / partial / current / wrong-way tokens, the
  undo after a slip, and `nextTurn` for arrows. `PracticeTracker` adds hidden
  moves, hints, mistakes and TPS. See [scrambles.md](scrambles.md).
- `turnArrow(move, frame)` — the axis, layers and direction of an arrow for
  a move, for the 3D renderer ([render.md](render.md)).

## The 2x2

A 2x2 is an ordinary `State` whose corners are the cube (`pocket.ts`): moves,
frames and notation are the 3x3's, the edges and centres are carried along and
ignored.

```ts
import { pocketFromFacelets, pocketFacelets, pocketEqual, isPocketSolved, pocketNormal } from "@wodzik/cubecore/core";

const s = pocketFromFacelets("UUUURRRRFFFFDDDDLLLLBBBB")!; // 24 letters, U R F D L B, row-major
isPocketSolved(applyMoves(s, "x y"));                       // true: solved however it is turned
statesEqual(pocketNormal(applyMoves(s, "L")), pocketNormal(applyMoves(s, "R"))); // true: no centres, L is R rolled over
```

A smart 2x2 reads its turns from the corner that never moves to it (DBL), so
it reports R, U and F only: an L comes as R, and the turns after it as the
cube then stands. `{ pocket: true }` gives an algorithm in those turns —
`toFaceTurns(alg, frame, { pocket: true })`, `new OrientationTracker(frame, { pocket: true })`
— and follows one by them: `new SequenceTracker(alg, start, { pocket: true })`
(its progress then has `undoHeld`: a slip's way back in the letters the
algorithm is written in from there). On `<cube-scramble>` and
`<cube-alg-practice>`: `el.pocket = true`.

```ts
formatAlg(toFaceTurns("R U' L' U R' U' L", IDENTITY_FRAME, { pocket: true }).moves); // "R U' R' F R' F' R"
```

(How real 2x2 cubes report an L is taken from their having no centres; it has
not been checked on one.)

What the cube can't say, the tracker can't know: a slip made on L, D or B is
taken back in state all the same, but leaves the cube held another way than
the sequence goes on for; and written moves that are no turn to a 2x2 (R2 L2,
R L': the cube turned over in the hands) are steps like any other when made
in their turn — the tracker follows states, so a move after them made first
passes them by.

A face turned by several steps of one axis run (U2 y U2, a 2x2's R2 L2,
U D U') is followed step by step — where it is doesn't say which of them
are made, so they are made in their turn: back where the run began, the
steps made count for nothing (U2 U2 before the D of D U2 y U2 is the start
again). Three such steps of one face, turned by quarters past a place the
sequence was in before, can be read as that earlier place; a half turn
reported as one move is not.
