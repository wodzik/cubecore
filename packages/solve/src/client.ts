/**
 * The solvers in a Web Worker, with a Promise API — the main thread never
 * waits for table building (two-phase ~0.5 s, xcross tables ~3 s once).
 *
 *   const solver = createSolverWorker();
 *   await solver.warmUp([STAGES.xcross("FR")]);                       // optional: build early
 *   const { moves } = await solver.stageScramble({ stage: STAGES.cross(), length: 6, frame: frameFor("U"), from: cube.state });
 *
 * Requests are answered in order; call `terminate()` when done. If the worker
 * can't start or reports an error (its script not loaded, a throw as it
 * starts), it is stopped: the requests waiting are rejected, and so is every
 * later one — none is left waiting for an answer that can't come.
 */

import type { Frame, Move, State } from "@cubecore/core";
import type { Envelope, Request, Response, ScrambleResult } from "./protocol";
import type { ScramblePreset } from "./scramble";
import type { AnyStageDef as StageDef, Piece } from "@cubecore/core";

interface Common {
  frame?: Frame;
  from?: State;
  seed?: number;
  maxLength?: number;
  timeoutMs?: number;
}

export interface SolverClient {
  warmUp(stages?: StageDef[]): Promise<boolean>;
  solve(state: State, options?: { maxLength?: number; timeoutMs?: number }): Promise<Move[] | null>;
  solveBetween(from: State, to: State, options?: { maxLength?: number }): Promise<Move[] | null>;
  randomScramble(options?: Common & { preset?: ScramblePreset; keep?: Piece[] }): Promise<ScrambleResult>;
  stageScramble(options: Common & { stage: StageDef; length: number }): Promise<ScrambleResult | null>;
  stageSolve(stage: StageDef, state: State, options?: { frame?: Frame; all?: boolean; limit?: number }): Promise<Move[][]>;
  stageDistance(stage: StageDef, state: State, options?: { frame?: Frame }): Promise<number>;
  terminate(): void;
}

/** Wrap a worker (or anything that speaks the protocol) in the Promise API. */
export function solverClient(worker: Worker): SolverClient {
  let nextId = 1;
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  worker.onmessage = (e: MessageEvent<Response>) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    if (e.data.ok) p.resolve(e.data.value);
    else p.reject(new Error(e.data.error));
  };
  // Once set, the worker answers nothing more: what waits is rejected, and whatever is asked later.
  let gone: Error | null = null;
  const fail = (error: Error) => {
    if (!gone) {
      gone = error;
      worker.terminate(); // (one that failed and lives on would keep its tables and go on working for no one)
    }
    for (const p of pending.values()) p.reject(gone);
    pending.clear();
  };
  worker.onerror = (e: ErrorEvent) => fail(new Error(`Solver worker failed${e?.message ? `: ${e.message}` : ""}`));
  worker.onmessageerror = () => fail(new Error("Solver worker failed: an answer that can't be read"));
  const call = <T>(request: Request): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      if (gone) return reject(gone);
      const id = nextId++;
      pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      worker.postMessage({ id, request } satisfies Envelope);
    });
  const common = (o: Common = {}) => ({ frameId: o.frame?.id, from: o.from, seed: o.seed, maxLength: o.maxLength, timeoutMs: o.timeoutMs });
  return {
    warmUp: (stages = []) => call({ op: "warmUp", stages }),
    solve: (state, o = {}) => call({ op: "solve", state, ...o }),
    solveBetween: (from, to, o = {}) => call({ op: "solveBetween", from, to, ...o }),
    randomScramble: (o = {}) => call({ op: "randomScramble", preset: o.preset, keep: o.keep, ...common(o) }),
    stageScramble: (o) => call({ op: "stageScramble", stage: o.stage, length: o.length, ...common(o) }),
    stageSolve: (stage, state, o = {}) => call({ op: "stageSolve", stage, state, frameId: o.frame?.id, all: o.all, limit: o.limit }),
    stageDistance: (stage, state, o = {}) => call({ op: "stageDistance", stage, state, frameId: o.frame?.id }),
    terminate: () => fail(new Error("Solver worker terminated")),
  };
}

/**
 * Start the solver worker. By default bundlers (Vite, webpack 5, Bun build)
 * pick up the worker from `new URL("./worker.ts", import.meta.url)`; pass
 * `url` to load a worker you built yourself (e.g. a dev server that doesn't
 * rewrite worker URLs — see demo/serve.ts).
 */
export function createSolverWorker(url?: string | URL): SolverClient {
  // Written out in full: bundlers only recognise the literal `new Worker(new URL(…), { type: "module" })`.
  return solverClient(url ? new Worker(url, { type: "module" }) : new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }));
}
