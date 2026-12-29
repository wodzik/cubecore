/**
 * Promise API for the analyser worker:
 *
 *   const analyzer = createAnalyzerWorker();
 *   const a = await analyzer.analyze(scramble, { f2l: "algorithms", known: myCases });
 *
 * If the worker can't start or reports an error, it is stopped: the requests
 * waiting are rejected, and so is every later one.
 */

import type { State } from "@cubecore/core";
import type { Analysis, AnalyzeOptions, RouxAnalysisResult, RouxAnalyzeOptions, ZZAnalysisResult, ZZAnalyzeOptions } from "./index";

export interface AnalyzerClient {
  /** CFOP. */
  analyze(scramble: string | State, options?: AnalyzeOptions): Promise<Analysis>;
  analyzeRoux(scramble: string | State, options?: RouxAnalyzeOptions): Promise<RouxAnalysisResult>;
  analyzeZZ(scramble: string | State, options?: ZZAnalyzeOptions): Promise<ZZAnalysisResult>;
  terminate(): void;
}

export function analyzerClient(worker: Worker): AnalyzerClient {
  let nextId = 1;
  const pending = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void }>();
  worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; value?: never; error?: string }>) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    if (e.data.ok) p.resolve(e.data.value!);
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
  worker.onerror = (e: ErrorEvent) => fail(new Error(`Analyzer worker failed${e?.message ? `: ${e.message}` : ""}`));
  worker.onmessageerror = () => fail(new Error("Analyzer worker failed: an answer that can't be read"));
  const call = <T>(method: "cfop" | "roux" | "zz", scramble: string | State, options: { known?: Iterable<string> } & Record<string, unknown>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      if (gone) return reject(gone);
      const id = nextId++;
      pending.set(id, { resolve: resolve as (v: never) => void, reject });
      const { known, ...rest } = options;
      worker.postMessage({ id, method, scramble: typeof scramble === "string" ? scramble : [...scramble], options: { ...rest, ...(known ? { known: [...known] } : {}) } });
    });
  return {
    analyze: (scramble, options = {}) => call<Analysis>("cfop", scramble, options as never),
    analyzeRoux: (scramble, options = {}) => call<RouxAnalysisResult>("roux", scramble, options as never),
    analyzeZZ: (scramble, options = {}) => call<ZZAnalysisResult>("zz", scramble, options as never),
    terminate: () => fail(new Error("Analyzer worker terminated")),
  };
}

/** Start the analyser worker (bundlers pick up `./worker.ts`; or pass the URL of one you built). */
export function createAnalyzerWorker(url?: string | URL): AnalyzerClient {
  // Written out in full: bundlers only recognise the literal `new Worker(new URL(…), { type: "module" })`.
  return analyzerClient(url ? new Worker(url, { type: "module" }) : new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }));
}
