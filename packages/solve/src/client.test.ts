import { describe, expect, it } from "bun:test";
import { applyMoves, frameFor, isSolved, solvedState } from "@cubecore/core";
import { STAGES, StageSolver, createSolverWorker, solverClient } from "./index";

describe("solver worker", () => {
  it("answers scrambles, solves and stage requests off the main thread", async () => {
    const solver = createSolverWorker();
    try {
      expect(await solver.warmUp([STAGES.cross()])).toBe(true);
      const full = await solver.randomScramble({ seed: 1 });
      expect(full.moves.length).toBeGreaterThan(14);
      const again = await solver.randomScramble({ seed: 1 });
      expect(again.state.join()).toBe(full.state.join()); // seeded: reproducible
      const sol = (await solver.solve(full.state))!;
      expect(isSolved(applyMoves(full.state, sol))).toBe(true);
      const frame = frameFor("U");
      const cross = (await solver.stageScramble({ stage: STAGES.cross(), length: 5, frame, seed: 3 }))!;
      expect(new StageSolver(STAGES.cross()).distance(cross.state, { frame })).toBe(5);
      expect(await solver.stageDistance(STAGES.cross(), cross.state, { frame })).toBe(5);
      const all = await solver.stageSolve(STAGES.cross(), cross.state, { frame, all: true });
      expect(all.every((s) => s.length === 5)).toBe(true);
      expect(await solver.solveBetween(solvedState(), solvedState())).toEqual([]);
    } finally {
      solver.terminate();
    }
  });
});

/** A worker that never answers, whose failures the test sets off itself. */
function deadWorker() {
  const posted: unknown[] = [];
  const stopped = { times: 0 };
  const worker = { onmessage: null, onerror: null, onmessageerror: null, postMessage: (m: unknown) => posted.push(m), terminate: () => void stopped.times++ } as unknown as Worker;
  return { worker, posted, stopped };
}
const outcome = (p: Promise<unknown>) => p.then(() => "answered", (e: Error) => e.message);

describe("a solver worker that breaks", () => {
  it("rejects what waits, and what is asked afterwards, when the worker fails", async () => {
    const { worker, posted } = deadWorker();
    const solver = solverClient(worker);
    const first = outcome(solver.solve(solvedState()));
    const second = outcome(solver.warmUp());
    worker.onerror!(new ErrorEvent("error", { message: "script not loaded" }));
    expect(await first).toBe("Solver worker failed: script not loaded");
    expect(await second).toBe("Solver worker failed: script not loaded");
    expect(await outcome(solver.solve(solvedState()))).toBe("Solver worker failed: script not loaded");
    expect(posted.length).toBe(2); // nothing sent to a worker that is gone
  });

  it("says so without a message when the failure has none", async () => {
    const { worker } = deadWorker();
    const solver = solverClient(worker);
    const waiting = outcome(solver.warmUp());
    worker.onerror!(new Event("error") as ErrorEvent);
    expect(await waiting).toBe("Solver worker failed");
  });

  it("rejects what waits when an answer can't be read", async () => {
    const { worker } = deadWorker();
    const solver = solverClient(worker);
    const waiting = outcome(solver.warmUp());
    worker.onmessageerror!(new MessageEvent("messageerror"));
    expect(await waiting).toBe("Solver worker failed: an answer that can't be read");
  });

  it("rejects whatever is asked after terminate()", async () => {
    const { worker, posted } = deadWorker();
    const solver = solverClient(worker);
    const waiting = outcome(solver.warmUp());
    solver.terminate();
    expect(await waiting).toBe("Solver worker terminated");
    expect(await outcome(solver.warmUp())).toBe("Solver worker terminated");
    expect(posted.length).toBe(1);
  });

  it("keeps the first failure's reason", async () => {
    const { worker } = deadWorker();
    const solver = solverClient(worker);
    worker.onerror!(new ErrorEvent("error", { message: "first" }));
    solver.terminate();
    expect(await outcome(solver.warmUp())).toBe("Solver worker failed: first");
  });

  it("stops a worker that failed, once", async () => {
    const { worker, stopped } = deadWorker();
    const solver = solverClient(worker);
    worker.onerror!(new ErrorEvent("error", { message: "first" }));
    expect(stopped.times).toBe(1);
    worker.onerror!(new ErrorEvent("error", { message: "second" }));
    solver.terminate();
    expect(stopped.times).toBe(1);
    expect(await outcome(solver.warmUp())).toBe("Solver worker failed: first");
  });

  it("says so without a message when the failure has none (a script that didn't load)", async () => {
    const { worker } = deadWorker();
    const solver = solverClient(worker);
    const waiting = outcome(solver.warmUp());
    worker.onerror!(new Event("error") as ErrorEvent);
    expect(await waiting).toBe("Solver worker failed");
  });
});
