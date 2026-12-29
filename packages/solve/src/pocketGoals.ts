/**
 * Steps of a 2x2 solve as goals with exact distances: a face (Ortega's first
 * step), a layer (CLL's and EG's), a layer with a corner twisted (TCLL's), a
 * layer a corner short (LS's) and the whole cube. A face is four stickers of
 * one colour on one side of the cube; a layer is a face whose four corners
 * also agree around its sides; a twisted layer is a layer but for one of its
 * corners, which is in its place turned a third either way; a short layer is
 * a layer but for one of its corners, which is elsewhere — a corner of the
 * other layer in its place (the colour of both: the other three's). None
 * says which side: a 2x2 has no centres, so a face is made wherever it is
 * made.
 *
 * Every 2x2 position (3 674 160, the DBL corner at home) has a number: the
 * arrangement of the other seven corners × their twists. A goal's table holds
 * each position's distance to the nearest position where the goal is made —
 * one pass outwards from those, a second or less, on first use. Distances,
 * all shortest solutions and a random case of a given length are read off
 * it. Turns are R, U and F only, as in ./pocket.
 */

import {
  CORNER_FACELETS,
  FACES,
  FRAMES,
  type Face,
  type Move,
  POCKET_FACELETS,
  type State,
  applyMove,
  colorOf,
  fromCubies,
  parseAlg,
  permRank,
  permUnrank,
  pocketState,
  relativeState,
  solvedState,
  toCubies,
  view,
} from "@cubecore/core";

/** What is to be made: one face, one layer, the whole cube, one layer with a corner of it twisted in its place, or one layer with a corner of it out of its place ("short"). */
export type PocketGoal = "face" | "layer" | "solved" | "twisted" | "short";
/** The colour a face or a layer (whole, twisted, or a corner short) is made in — the colour of that face of a solved cube — or null: any. */
export type PocketColour = Face | null;

const TURNS: readonly Move[] = parseAlg("R R2 R' U U2 U' F F2 F'");
/** Corner positions that move (DBL, 6, never does). */
const FREE = [0, 1, 2, 3, 4, 5, 7];
const PERMS = 5040;
const TWISTS = 729;
const POSITIONS = PERMS * TWISTS;
const FAR = 255;

// ─── a face and a layer, in stickers ───

/** Per face: its four corner stickers, and around it the pairs of side stickers a layer has alike. */
const FACE_STICKERS: readonly { on: number[]; sides: [number, number][] }[] = FACES.map((_, f) => {
  const on: number[] = [];
  const bySide = new Map<number, number[]>();
  for (const corner of CORNER_FACELETS) {
    if (!corner.some((i) => Math.floor(i / 9) === f)) continue;
    for (const i of corner) {
      const side = Math.floor(i / 9);
      if (side === f) on.push(i);
      else bySide.set(side, [...(bySide.get(side) ?? []), i]);
    }
  }
  return { on, sides: [...bySide.values()].map((p) => [p[0], p[1]] as [number, number]) };
});

const GOALS: readonly PocketGoal[] = ["face", "layer", "solved", "twisted", "short"];
const ANY = -1;
/** The corner stickers, face by face (4 each), then per face the 4 pairs of side stickers a layer has alike (8). */
const ON = new Uint8Array(FACE_STICKERS.flatMap((f) => f.on));
const SIDES = new Uint8Array(FACE_STICKERS.flatMap((f) => f.sides.flat()));
/**
 * Per face and each of its corners as the twisted one (8 numbers): the corner's sticker on the face and its two side
 * stickers, each side sticker's neighbour on its side (of the corner beside it), and the face's stickers of the
 * other three corners; then (4) the two pairs of side stickers those three have alike.
 */
const TWISTED = new Uint8Array(
  FACE_STICKERS.flatMap((f, face) =>
    f.on.flatMap((on) => {
      const corner = CORNER_FACELETS.find((c) => c.includes(on))!;
      const own = corner.filter((i) => i !== on);
      const beside = own.map((i) => f.sides.find((pair) => pair.includes(i))!.find((j) => j !== i)!);
      const rest = f.sides.filter((pair) => !pair.some((i) => corner.includes(i)));
      if (own.length !== 2 || rest.length !== 2) throw new Error(`2x2 goals: face ${face}`);
      return [on, ...own, ...beside, ...f.on.filter((i) => i !== on), ...rest.flat()];
    }),
  ),
);
const TWISTED_ROW = 12;

/** Is a layer of colour `want` (or ANY) made but for one corner — twisted in its place, or (`short`) not there: a corner without the colour in its place? */
function twistedMade(col: Uint8Array, want: number, short = false): boolean {
  for (let at = 0; at < TWISTED.length; at += TWISTED_ROW) {
    const c = col[TWISTED[at + 5]];
    if (want !== ANY && c !== want) continue;
    if (col[TWISTED[at + 6]] !== c || col[TWISTED[at + 7]] !== c) continue;
    if (col[TWISTED[at + 8]] !== col[TWISTED[at + 9]] || col[TWISTED[at + 10]] !== col[TWISTED[at + 11]]) continue;
    const on = col[TWISTED[at]];
    if (short) {
      // (A corner with the colour belongs to the layer: one without it is of the other.)
      if (on !== c && col[TWISTED[at + 1]] !== c && col[TWISTED[at + 2]] !== c) return true;
      continue;
    }
    // The corner's own colours are the layer's and its two neighbours' sides': untwisted they read (c, a, b).
    const first = col[TWISTED[at + 1]];
    const second = col[TWISTED[at + 2]];
    const a = col[TWISTED[at + 3]];
    const b = col[TWISTED[at + 4]];
    if ((on === a && first === b && second === c) || (on === b && first === c && second === a)) return true;
  }
  return false;
}

/**
 * Is the goal made on a cube whose sticker at place i has colour col[i]?
 * `goal`: its place in GOALS; `want`: the colour, or ANY. (Numbers and one
 * array only: it runs 3.7 million times a table.)
 */
function made(col: Uint8Array, goal: number, want: number): boolean {
  if (goal === 3 || goal === 4) return twistedMade(col, want, goal === 4);
  for (let f = 0; f < 6; f++) {
    const c = col[ON[f * 4]];
    const uniform = col[ON[f * 4 + 1]] === c && col[ON[f * 4 + 2]] === c && col[ON[f * 4 + 3]] === c;
    if (goal === 2) {
      if (!uniform) return false;
      continue;
    }
    if (!uniform || (want !== ANY && c !== want)) continue;
    if (goal === 0) return true;
    let around = true;
    for (let k = 0; k < 8 && around; k += 2) around = col[SIDES[f * 8 + k]] === col[SIDES[f * 8 + k + 1]];
    if (around) return true;
  }
  return goal === 2;
}

const colourIndex = (colour: PocketColour): number => (colour === null ? ANY : FACES.indexOf(colour));

/** Whether the goal is made on the cube, however it is turned. */
export function pocketGoalDone(state: State, goal: PocketGoal, colour: PocketColour = null): boolean {
  const col = new Uint8Array(54);
  for (const i of POCKET_FACELETS) col[i] = colorOf(state[i]);
  return made(col, GOALS.indexOf(goal), colourIndex(colour));
}

// ─── positions as numbers ───

/** The colour of the sticker in slot `m` of a place holding `piece` twisted by `twist`. */
const STICKER = CORNER_FACELETS.map((home) => [0, 1, 2].map((twist) => [0, 1, 2].map((m) => Math.floor(home[(m - twist + 3) % 3] / 9))));
/** A free piece ↔ 0..6. */
const SMALL = [0, 1, 2, 3, 4, 5, -1, 6];

interface Coordinates {
  /** Per arrangement: the pieces at the free places. */
  permOf: Uint8Array;
  /** Per twist number: the twists of the free places. */
  twistOf: Uint8Array;
  permMove: Uint16Array;
  twistMove: Uint16Array;
}
let coordinates: Coordinates | null = null;

const twistNumber = (co: readonly number[]): number => FREE.slice(0, 6).reduce((n, pos) => n * 3 + co[pos], 0);
const permNumber = (cp: readonly number[]): number => permRank(FREE.map((pos) => SMALL[cp[pos]]));

function coords(): Coordinates {
  if (coordinates) return coordinates;
  const permOf = new Uint8Array(PERMS * 7);
  const twistOf = new Uint8Array(TWISTS * 7);
  for (let p = 0; p < PERMS; p++) permOf.set(permUnrank(p, 7).map((small) => FREE[small]), p * 7);
  for (let t = 0; t < TWISTS; t++) {
    let rest = t;
    let sum = 0;
    for (let k = 5; k >= 0; k--) {
      twistOf[t * 7 + k] = rest % 3;
      sum += rest % 3;
      rest = Math.floor(rest / 3);
    }
    twistOf[t * 7 + 6] = (3 - (sum % 3)) % 3;
  }
  // What a turn does to the corners: place i then holds what was at from[i], twisted by add[i].
  const effects = TURNS.map((turn) => {
    const c = toCubies(applyMove(solvedState(), turn))!;
    return { from: c.cp, add: c.co };
  });
  const permMove = new Uint16Array(TURNS.length * PERMS);
  const twistMove = new Uint16Array(TURNS.length * TWISTS);
  const cp = [0, 1, 2, 3, 4, 5, 6, 7];
  const co = [0, 0, 0, 0, 0, 0, 0, 0];
  const after = new Array<number>(8);
  effects.forEach(({ from, add }, turn) => {
    for (let p = 0; p < PERMS; p++) {
      FREE.forEach((pos, k) => (cp[pos] = permOf[p * 7 + k]));
      for (let i = 0; i < 8; i++) after[i] = cp[from[i]];
      permMove[turn * PERMS + p] = permNumber(after);
    }
    for (let t = 0; t < TWISTS; t++) {
      FREE.forEach((pos, k) => (co[pos] = twistOf[t * 7 + k]));
      for (let i = 0; i < 8; i++) after[i] = (co[from[i]] + add[i]) % 3;
      twistMove[turn * TWISTS + t] = twistNumber(after);
    }
  });
  return (coordinates = { permOf, twistOf, permMove, twistMove });
}

/** The position a number stands for (its DBL corner at home). */
function positionState(index: number): State {
  const { permOf, twistOf } = coords();
  const p = Math.floor(index / TWISTS);
  const t = index % TWISTS;
  const cp = [0, 1, 2, 3, 4, 5, 6, 7];
  const co = [0, 0, 0, 0, 0, 0, 0, 0];
  FREE.forEach((pos, k) => {
    cp[pos] = permOf[p * 7 + k];
    co[pos] = twistOf[t * 7 + k];
  });
  const identity = Array.from({ length: 12 }, (_, i) => i);
  return fromCubies({ frame: FRAMES[0], cp, co, ep: identity, eo: new Array<number>(12).fill(0) });
}

const DBL = CORNER_FACELETS[6];

/**
 * The cube as R, U and F turns see it: the corner they never move taken as
 * the DBL corner at home. Its number, and each of the cube's colours as that
 * view names it (the cube may be held any way, so its white may be the view's
 * green).
 */
function locateAsHeld(state: State): { index: number; colours: number[] } {
  const corners = pocketState(state);
  for (const frame of FRAMES) {
    const relative = relativeState(corners, pocketState(view(solvedState(), frame)));
    if (!DBL.every((f) => relative[f] === f)) continue;
    const c = toCubies(relative);
    // A corner twisted in place is no position: its number would be a real position's.
    if (!c || c.co.reduce((a, b) => a + b, 0) % 3 !== 0) break;
    const colours = new Array<number>(6).fill(-1);
    for (const i of POCKET_FACELETS) colours[colorOf(state[i])] = colorOf(relative[i]);
    return { index: permNumber(c.cp) * TWISTS + twistNumber(c.co), colours };
  }
  throw new Error("Not a 2x2 position");
}

/**
 * The three ways of holding the cube that leave the same corner at DBL (it
 * turned about the line through DBL and URF), each with the turn that is R,
 * U or F's turn once the cube is held so: R, U and F trade places, so a
 * distance is the same held any of the three ways.
 */
let grips: { frame: (typeof FRAMES)[number]; turnOf: number[] }[] | null = null;
function gripsAboutDbl() {
  if (grips) return grips;
  const mixed = TURNS.reduce((s, turn) => applyMove(s, turn), solvedState());
  const same = (a: State, b: State) => POCKET_FACELETS.every((i) => a[i] === b[i]);
  grips = FRAMES.filter((frame) => DBL.every((i) => DBL.includes(frame.map[i]))).map((frame) => ({
    frame,
    // The turn of the cube as it is that the held cube sees as turn t.
    turnOf: TURNS.map((turn) => TURNS.findIndex((own) => same(view(applyMove(mixed, own), frame), applyMove(view(mixed, frame), turn)))),
  }));
  return grips;
}

/** Colours a table is made for: one of those the DBL corner has, one of the others. Held another way about DBL, any colour is one of the two. */
const isTableColour = (c: number) => c === 0 || c === 3;

/**
 * The cube's number for a goal in colour `want` (as the cube names it, or
 * ANY), held about DBL so that the colour is one a table is made for: the
 * number, that colour as the table names it, and the cube's turn for each of
 * the held cube's.
 */
function locate(state: State, want: number): { index: number; want: number; turnOf: readonly number[] } {
  for (const { frame, turnOf } of gripsAboutDbl()) {
    const { index, colours } = locateAsHeld(frame.id === 0 ? state : view(state, frame));
    if (want === ANY) return { index, want: ANY, turnOf };
    if (isTableColour(colours[want])) return { index, want: colours[want], turnOf };
  }
  throw new Error("Not a 2x2 position");
}

// ─── tables ───

interface Table {
  distance: Uint8Array;
  /** How many positions there are at each distance. */
  counts: number[];
}
const tables = new Map<string, Table>();
/** Tables kept (3.7 MB each): every one there is — a face and a layer (whole, twisted, short) in any colour and in two, and the whole cube. */
const TABLES_KEPT = 13;

/** The positions where the goal is made: distance 0, queued. Returns how many. */
function seed(distance: Uint8Array, queue: Int32Array, goal: number, want: number, permOf: Uint8Array, twistOf: Uint8Array): number {
  // The colours of a position's stickers, by place (corner and slot), from the piece there and its twist.
  const col = new Uint8Array(54);
  for (const i of DBL) col[i] = Math.floor(i / 9);
  const places = new Uint8Array(FREE.flatMap((pos) => [...CORNER_FACELETS[pos]]));
  const stickers = new Uint8Array(STICKER.flat(2));
  let end = 0;
  for (let p = 0; p < PERMS; p++)
    for (let t = 0; t < TWISTS; t++) {
      for (let k = 0; k < 7; k++) {
        const at = (permOf[p * 7 + k] * 3 + twistOf[t * 7 + k]) * 3;
        col[places[k * 3]] = stickers[at];
        col[places[k * 3 + 1]] = stickers[at + 1];
        col[places[k * 3 + 2]] = stickers[at + 2];
      }
      if (!made(col, goal, want)) continue;
      distance[p * TWISTS + t] = 0;
      queue[end++] = p * TWISTS + t;
    }
  return end;
}

/** Outwards from the queued positions. A turn's inverse is a turn too, so the positions one turn away are the ones a turn leads to. */
function spread(distance: Uint8Array, queue: Int32Array, seeded: number, permMove: Uint16Array, twistMove: Uint16Array): number[] {
  const counts = [seeded];
  let end = seeded;
  for (let start = 0, depth = 1; start < end; depth++) {
    const levelEnd = end;
    for (; start < levelEnd; start++) {
      const index = queue[start];
      const p = (index / TWISTS) | 0;
      const t = index - p * TWISTS;
      for (let turn = 0; turn < 9; turn++) {
        const next = permMove[turn * PERMS + p] * TWISTS + twistMove[turn * TWISTS + t];
        if (distance[next] !== FAR) continue;
        distance[next] = depth;
        queue[end++] = next;
      }
    }
    if (end > levelEnd) counts.push(end - levelEnd);
  }
  return counts;
}

function table(goal: PocketGoal, want: number): Table {
  const name = `${goal}:${goal === "solved" ? "" : want}`;
  const kept = tables.get(name);
  if (kept) {
    tables.delete(name);
    tables.set(name, kept);
    return kept;
  }
  const { permOf, twistOf, permMove, twistMove } = coords();
  const distance = new Uint8Array(POSITIONS).fill(FAR);
  const queue = new Int32Array(POSITIONS);
  const seeded = seed(distance, queue, GOALS.indexOf(goal), want, permOf, twistOf);
  const fresh: Table = { distance, counts: spread(distance, queue, seeded, permMove, twistMove) };
  tables.set(name, fresh);
  if (tables.size > TABLES_KEPT) tables.delete(tables.keys().next().value!);
  return fresh;
}

/** The colour to ask of `locate` for a goal: none for the whole cube. */
const wanted = (goal: PocketGoal, colour: PocketColour): number => (goal === "solved" ? ANY : colourIndex(colour));
/** The table colour that stands for a colour of a cube with its DBL corner at home (the colour's own third: the DBL corner's colours, or the others). */
const tableColour = (want: number): number => (want === ANY ? ANY : want < 3 ? 0 : 3);

// ─── what the tables answer ───

/** The fewest R, U and F turns that make the goal. */
export function pocketGoalDistance(state: State, goal: PocketGoal, colour: PocketColour = null): number {
  const at = locate(state, wanted(goal, colour));
  return table(goal, at.want).distance[at.index];
}

/** How many positions are each number of turns from the goal (index: the turns). */
export function pocketGoalCounts(goal: PocketGoal, colour: PocketColour = null): readonly number[] {
  return table(goal, tableColour(wanted(goal, colour))).counts;
}

/**
 * The shortest ways to the goal, in R, U and F turns — up to `limit` of them.
 * With `extra`, the ways up to that many turns longer too, shortest first: a
 * longer first side can leave a better case. A way never turns one face twice
 * running, and makes the goal at its last turn, not before.
 */
export function pocketGoalSolutions(state: State, goal: PocketGoal, colour: PocketColour = null, limit = 1, extra = 0): Move[][] {
  const { index, want, turnOf } = locate(state, wanted(goal, colour));
  const { distance } = table(goal, want);
  const { permMove, twistMove } = coords();
  const out: Move[][] = [];
  const path: number[] = [];
  /** `left` turns to go from `at`: every way that ends at the goal with exactly those. */
  const walk = (at: number, left: number): void => {
    if (out.length >= limit) return;
    if (left === 0) {
      if (distance[at] === 0) out.push(path.map((turn) => TURNS[turnOf[turn]]));
      return;
    }
    if (distance[at] === 0) return; // made already: what goes on from here is no way to it
    const p = Math.floor(at / TWISTS);
    const t = at - p * TWISTS;
    const before = path.length ? Math.floor(path[path.length - 1] / 3) : -1;
    for (let turn = 0; turn < TURNS.length && out.length < limit; turn++) {
      if (Math.floor(turn / 3) === before) continue; // (the same face again is one turn of it)
      const next = permMove[turn * PERMS + p] * TWISTS + twistMove[turn * TWISTS + t];
      if (distance[next] > left - 1) continue;
      path.push(turn);
      walk(next, left - 1);
      path.pop();
    }
  };
  const shortest = distance[index];
  // (Not a number, or one without end: no more than the shortest.)
  const longer = Number.isFinite(extra) ? Math.max(0, extra) : 0;
  for (let length = shortest; length <= shortest + longer && out.length < limit; length++) walk(index, length);
  return out;
}

/**
 * A random position exactly `length` turns from the goal, each as likely as
 * any other (its DBL corner at home). null: no position is that far.
 */
export function pocketGoalCase(goal: PocketGoal, colour: PocketColour, length: number, random: () => number = Math.random): State | null {
  const want = wanted(goal, colour);
  const { distance, counts } = table(goal, tableColour(want));
  const count = counts[length] ?? 0;
  if (count === 0) return null;
  let nth = Math.min(count - 1, Math.floor(random() * count));
  let drawn = -1;
  for (let index = 0; index < POSITIONS && drawn < 0; index++) if (distance[index] === length && nth-- === 0) drawn = index;
  const state = positionState(drawn);
  if (want === tableColour(want)) return state;
  // Drawn for the table's colour: held another way about DBL, that colour is the one asked for.
  for (const { frame } of gripsAboutDbl()) {
    const held = locateAsHeld(view(state, frame));
    if (held.colours[tableColour(want)] === want) return positionState(held.index);
  }
  return null;
}
