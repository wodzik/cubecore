import { describe, expect, it } from "bun:test";
import { analyzerClient } from "./client";

/** A worker that never answers, whose failures the test sets off itself. */
function deadWorker() {
  const posted: unknown[] = [];
  const stopped = { times: 0 };
  const worker = { onmessage: null, onerror: null, onmessageerror: null, postMessage: (m: unknown) => posted.push(m), terminate: () => void stopped.times++ } as unknown as Worker;
  return { worker, posted, stopped };
}
const outcome = (p: Promise<unknown>) => p.then(() => "answered", (e: Error) => e.message);

describe("an analyser worker that breaks", () => {
  it("rejects what waits, and what is asked afterwards, when the worker fails", async () => {
    const { worker, posted } = deadWorker();
    const analyzer = analyzerClient(worker);
    const first = outcome(analyzer.analyze("R U R'"));
    const second = outcome(analyzer.analyzeRoux("R U R'"));
    worker.onerror!(new ErrorEvent("error", { message: "script not loaded" }));
    expect(await first).toBe("Analyzer worker failed: script not loaded");
    expect(await second).toBe("Analyzer worker failed: script not loaded");
    expect(await outcome(analyzer.analyzeZZ("R U R'"))).toBe("Analyzer worker failed: script not loaded");
    expect(posted.length).toBe(2); // nothing sent to a worker that is gone
  });

  it("rejects what waits when an answer can't be read", async () => {
    const { worker } = deadWorker();
    const analyzer = analyzerClient(worker);
    const waiting = outcome(analyzer.analyze("R"));
    worker.onmessageerror!(new MessageEvent("messageerror"));
    expect(await waiting).toBe("Analyzer worker failed: an answer that can't be read");
  });

  it("rejects whatever is asked after terminate()", async () => {
    const { worker, posted, stopped } = deadWorker();
    const analyzer = analyzerClient(worker);
    const waiting = outcome(analyzer.analyze("R"));
    analyzer.terminate();
    expect(stopped.times).toBe(1); // the worker itself is stopped
    expect(await waiting).toBe("Analyzer worker terminated");
    expect(await outcome(analyzer.analyze("R"))).toBe("Analyzer worker terminated");
    expect(posted.length).toBe(1);
  });

  it("stops a worker that failed, once", async () => {
    const { worker, stopped } = deadWorker();
    const analyzer = analyzerClient(worker);
    worker.onerror!(new ErrorEvent("error", { message: "first" }));
    expect(stopped.times).toBe(1);
    worker.onerror!(new ErrorEvent("error", { message: "second" }));
    analyzer.terminate();
    expect(stopped.times).toBe(1);
    expect(await outcome(analyzer.analyze("R"))).toBe("Analyzer worker failed: first");
  });

  it("says so without a message when the failure has none (a script that didn't load)", async () => {
    const { worker } = deadWorker();
    const analyzer = analyzerClient(worker);
    const waiting = outcome(analyzer.analyze("R"));
    worker.onerror!(new Event("error") as ErrorEvent);
    expect(await waiting).toBe("Analyzer worker failed");
  });
});
