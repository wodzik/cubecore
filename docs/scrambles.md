# Solvers, scrambles and following them (`@wodzik/cubecore/solve`, `SequenceTracker`, `<cube-scramble>`)

## Scrambles

```ts
import { randomScramble, stageScramble, STAGES, createSolverWorker } from "@wodzik/cubecore/solve";
import { frameFor, frameForColors } from "@wodzik/cubecore/core";

randomScramble();                                           // random state, ≤ 21 moves (two-phase)
randomScramble({ preset: "ll", frame: frameFor("U") });     // last-layer case, cross on U
randomScramble({ from: cube.state });                       // from wherever the smart cube is now
stageScramble({ stage: STAGES.cross(), length: 6, frame: frameForColors(cube.state, "U"), from: cube.state });
stageScramble({ stage: STAGES.xcross("FR"), length: 8 });
```

Presets: `full`, `f2l` (cross solved), `ls`, `ll`, `zbll`, `pll`, `ell`, `cmll`;
or your own `solved` / `oriented` piece rules. Stages: `cross`, `eocross`,
`xcross(slot)`, `xxcross(a, b)`, `slot(slot)`, `roux-fb`, `roux-blocks` — or any `StageDef`
(a set of pieces + tables).

## Stage solvers

```ts
const x = new StageSolver(STAGES.xcross("FR"));
x.distance(state);                  // fewest moves
x.solve(state, { all: true });      // every optimal solution
x.nextMoves(state);                 // the first moves of optimal solutions (hints)
x.solve(state, { frame: frameFor("U") }); // on another face
```

Tables are built on first use: two-phase ~0.5 s, cross ~60 ms, each
cross+slot-piece table ~1.5 s. Use the worker in apps:

```ts
const solver = createSolverWorker();          // Vite / webpack / bun build pick up the worker file
await solver.warmUp([STAGES.cross(), STAGES.xcross("FR")]);
const { moves } = await solver.stageScramble({ stage: STAGES.cross(), length: 5, from: cube.state, seed: 42 });
```

Tables survive reloads: the worker's `warmUp` keeps them in IndexedDB
(`preloadStageTables(stages, indexedDbTableStore())` does the same on the
main thread), so the ~1.5 s per table is paid once per device.

### Trainer stages per method

Stages are plain data (`StageDef` in `@wodzik/cubecore/core`: which pieces, goal
states, pieces kept solved, x-neutral blocks). Each method package exports
its trainer stages; `@wodzik/cubecore/solve` runs any of them — the solver has no
method knowledge, the methods have no solver code:

| package | stages |
|---|---|
| `@wodzik/cubecore/cfop` `CFOP_TRAINERS` | `cross`, `xcross(slot)`, `xxcross(a, b)` (adjacent or opposite), `pair(slot)` — free pair: cross + the pair formed one insert away (17 goal states) |
| `@wodzik/cubecore/zz` `ZZ_TRAINERS` | `eocross` (level 10 from a list of cases found offline — a few in a million random states) |
| `@wodzik/cubecore/roux` `ROUX_TRAINERS` | `fb`, `fs(side)` (any bottom colour on L: best of four), `fbdr(keep)`, `ss(side)` (first block kept), `eolr` (M / U only) |

```ts
import { ROUX_TRAINERS } from "@wodzik/cubecore/roux";
stageScramble({ stage: ROUX_TRAINERS.ss("front"), length: 7, from: cube.state });
stageSolver(ROUX_TRAINERS.fb()).solve(cube.state, { all: true });
lseSolver(ROUX_TRAINERS.eolr()).nextMoves(cube.state);   // M / U hints
```

The worker takes them the same way (`solver.stageScramble({ stage, length })`).
Measured (Apple Silicon, Bun; phones ~3–5× slower): table builds 0.06 s
(cross, EOCross) to ~6 s (XXCross), once per device with IndexedDB; optimal
solves ≤ 35 ms; a trainer case at any offered level ≲ 0.2 s once the tables
exist. EOLR's exact table builds in ~0.1 s.

EOLR is done with the six edges oriented and UL / UR's on the bottom,
whichever way the centres are (home, or half a turn of M off) — or with the
M slice a quarter off, where `[AUF] M2 [U]` and then that M finish: 32 goal
states.

A trainer case comes with its centres home, so turned by x when its M slice
is off; the solver's moves are for the cube as held, blocks at the sides
(`distance` and `solve` read either).

Dev servers that don't rewrite `new URL("./worker.ts", import.meta.url)` (Bun's
HTML dev server) can build the worker themselves and pass its URL:
`createSolverWorker("/solver-worker.js")` — see `demo/serve.ts`.

## Following a scramble or an algorithm

`SequenceTracker` (core) matches cube states, so half turns done as quarters
(either way), opposite faces in the other order, and algorithms with
rotations / slices / wide moves (what the smart cube reports) all count.
After a slip, `undoHeld` is the way back as the holder makes it (in the letters
of the hold, L R' as M' where the algorithm has slices), `undo` the same as the
cube reports it, by its centres.
After a slip, `undo` holds the way back; `needsReset` when it's longer than
`maxCorrection` (25).

```ts
const t = new SequenceTracker("R U2 F'", cube.state);
cube.on("move", ({ move }) => {
  const p = t.push(move);   // { done, total, partial, tokens: ["done" | "partial" | "current" | "todo"], undo, needsReset, complete }
});
```

## Elements: `<cube-scramble>` and `<cube-alg-practice>`

Two elements on one base (`CubeSequenceElement`): both follow a move list
on a smart cube (done moves fade, the next is highlighted, half of a half
turn shows as partial, a slip shows what to undo), and share styling, slots
and events. They differ where a scramble and an algorithm differ:

| | `<cube-scramble>` | `<cube-alg-practice>` |
|---|---|---|
| moves shown | always all | `reveal="all"` / `"done"` (dots until done, default) / `"none"` |
| your own moves | `editable`: paste or type a scramble (validated, `change` event) | — |
| controls | — | Hint, Show / Hide, Restart |
| extra | — | mistakes, time from the first turn, TPS, `differentAlg`; slices, wide moves and rotations in the algorithm |
| events | `progress`, `complete`, `change` | `progress`, `mistake`, `complete` |

```html
<cube-scramble editable></cube-scramble>
<cube-alg-practice reveal="done"></cube-alg-practice>
<script type="module">
  import "@wodzik/cubecore/element";
  const scramble = document.querySelector("cube-scramble");
  scramble.scramble = moves;                 // string or Move[]
  scramble.attach(session);                  // follows the cube from its current state
  scramble.addEventListener("change", (e) => e.detail.moves);   // pasted / typed
  scramble.addEventListener("complete", () => { /* inspection, timer… — the app decides */ });

  const practice = document.querySelector("cube-alg-practice");
  practice.alg = "R U R' U R U2 R'";
  practice.attach(session);                  // attempt starts from the cube's current state
  practice.addEventListener("complete", (e) => e.detail.practice); // { elapsedMs, turns, tps, mistakes, differentAlg }
  practice.hint(); practice.toggleShown(); practice.reset();
</script>
```

Once complete, an element ignores further turns until a new sequence or
`reset()`. Texts: `el.messages = { undo: "Cofnij", reset: "…", hint: "Podpowiedź", … }`
(scramble: `placeholder`, `invalid`; practice: `hint`, `show`, `hide`,
`restart`, `differentAlg`; `practice.formatStats` for the stats line).
The core behind them: `SequenceTracker` and `PracticeTracker`.

### Arrows on the 3D cube

With `arrows` and a player, the cube shows the next turn: a ribbon with an
arrowhead just above each turning layer, centred on its row (two for a wide
`r`, the middle row for `M`), over the face you see best and a little onto
the next. Every arrow has the same length; the heads say how far — one per
quarter turn (R, R2, R3). The direction is the one written — `R2'` the other
way than `R2` (the parser keeps it in `move.written`).
`arrow-shape="circle"` draws an arc of a circle over the faces instead of a
ribbon following them. Each layer gets two arrows on opposite sides that
travel round it the way they point — one is always in view, and the motion
shows the direction (`renderer.setTurnArrows(arrows, { speed })`, quarter
turns per second, default 0.35; 0 keeps them still). After a slip it shows the undo move
instead; in practice it stays hidden with the move (Hint or a slip shows it).
It follows the gyro and camera drags.

```html
<cube-player id="p"></cube-player>
<cube-alg-practice arrows player="p"></cube-alg-practice>   <!-- or el.player = playerElement -->
```

Colours: `--cc-arrow` (next move), `--cc-arrow-undo` (back after a slip),
`--cc-arrow-wrong-way` (back after the right face went the wrong way or too
far — `nextTurn().kind`); after changing them from script call
`el.refreshArrows()`. Underneath: core `turnArrow(move, frame)`
and the trackers' `nextTurn` (which layers, which way, in the cube's own
coordinates — after a rotation or an `r` the next move lands on the right
physical face), `renderer.setTurnArrows(arrows, { color, opacity, scale })`,
`player.showTurnArrows(arrows, style, owner)`.

### Styling and your own controls

1. **CSS variables**: `--cc-seq-font`, `--cc-seq-size`, `--cc-seq-gap`,
   `--cc-seq-done`, `--cc-seq-current`, `--cc-seq-current-bg`,
   `--cc-seq-partial`, `--cc-seq-todo`, `--cc-seq-hidden` (dots),
   `--cc-seq-undo`, `--cc-accent`, `--cc-control-bg`, `--cc-control-radius`.
2. **`::part()`**: `container`, `moves`, `move`, `move-done` / `-current` /
   `-partial` / `-todo` / `-hidden`, `undo`, `undo-label`, `undo-move`,
   `message`, `controls`, `button`, `button-hint` / `-reveal` / `-restart`;
   scramble: `input`, `error`.
3. **Slots**: children with `slot="controls"`, `slot="undo"` or
   `slot="message"` replace those pieces (e.g. your buttons calling
   `hint()` / `toggleShown()` / `reset()`); `controls="none"` just hides the
   default controls (for the scramble that includes the input).
4. **`headless`**: no built-in view at all; build your own from the
   `progress` event — `detail` is the progress (`done`, `total`, `undo`,
   `needsReset`, `complete`, practice stats) plus `shown`:
   `[{ text, status, visible }]`.

Demo: `/sequences` — scramble or algorithm, with the cube and arrows (simulated cube works).

## 2x2

```ts
import { pocketScramble, solvePocket, pocketWay } from "@wodzik/cubecore/solve";

const { moves, state } = pocketScramble();          // random state, the shortest R U F way there (≥ 4 turns)
pocketScramble({ from: session.state });            // from a smart 2x2 as it is now
solvePocket(state);                                 // the shortest solution, at most 11 turns
```

No worker needed: the first call lists the positions within 6 turns of solved
(a few dozen ms), every later one is a short search.

### Steps of a 2x2 solve

A face (Ortega's first step), a layer (CLL's and EG's), a layer with one
corner twisted in its place (TCLL's: `"twisted"`), a layer with one corner out
of its place and a corner of the other layer there (LS's: `"short"`; the
colour of both is the other three corners') and the whole cube as goals with exact distances — in a colour, or
in any (`null`). A 2x2 has no centres, so a face is made wherever it is made.

```ts
import { pocketGoalDone, pocketGoalDistance, pocketGoalSolutions, pocketGoalCase, pocketGoalCounts } from "@wodzik/cubecore/solve";

pocketGoalDone(state, "layer", "U");                // the white layer is made, on whichever side
pocketGoalDistance(state, "face", null);            // turns to the nearest face of any colour
pocketGoalSolutions(state, "layer", "U", 5);        // up to 5 of the shortest ways, in R U F
pocketGoalSolutions(state, "face", "U", 500, 2);    // the ways up to 2 turns longer too, shortest first (a longer side can leave a better case)
pocketGoalCase("face", "U", 4);                     // a random position exactly 4 turns from a white face (null: none is)
pocketGoalCounts("layer", "U");                     // positions per distance: [648, 3888, …] — 7 turns at most
pocketGoalSolutions(state, "twisted", "U", 5);      // to a white layer with a corner twisted either way (TCLL's first step)
pocketGoalSolutions(state, "short", "U", 5);        // to a white layer a corner short (LS's first step)
```

A colour is the colour of that face of a solved cube (`"U"`: white on the
standard scheme). The first call for a goal and colour makes its table (3.7
million positions, about 0.2 s, 3.7 MB). A face and a layer — whole, twisted,
short — have three tables each — in any colour and in two: every other colour is one
of the two with the cube held another way — and the whole cube one: thirteen
at most, each kept once made.

A cube with a corner twisted in place is not a position: these throw.

#### The steps a solve went through

`pocketSteps(start, moves)` tells a solve's steps from its positions, without
a method being named: the first side (`side`: a `"face"` or a whole
`"layer"`), then the rest — in one go (`"last"`: CLL after a layer, EG after
a face) or in two (`"orient"`: the side across one colour, `"permute"`: the
corners home). Each step has its moves (`from` up to `to`) and the position
it began from; a step that was there already has none, and is left out
(the first side is always given).

```ts
import { pocketSteps, pocketSolvedBy, pocketOrientedBy } from "@wodzik/cubecore/solve";

const { side, colours, steps, solved } = pocketSteps(scrambled, moves);
pocketSolvedBy(steps[1].state, "R U R' U R U2 R'");   // this algorithm solves it, from some hold and turn of the top
pocketOrientedBy(steps[1].state, "R U R' U R U2 R'", colours); // …makes the top one colour over the first side
```

`pocketSolveWith(state, alg, down?)` and `pocketOrientWith(…)` say how the
algorithm is done there — the turn of the whole cube first, the turn of the
top, the algorithm, what is left after — or null: for a line a solver could
go. `pocketKey` and `pocketSolvedPositions(alg)` make an index of a set's
cases, to look a position up in.

A last turn of the top is no step: with only that left after the first
side, the rest was one go. `colours` are the colours of the sides that were
whole when the first side was made (now and then two are; the solve is
read by whichever the top comes one colour over first, and `colours` is then
that one's). An algorithm that
turns the whole cube is taken as it is held at its start.

A case of a set is the positions its algorithm does: `pocketSolvedBy` for CLL,
EG and PBL, `pocketOrientedBy` for an orientation set.
