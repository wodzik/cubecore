/**
 * The analyser in a Web Worker. Each method's tables are built when it's
 * first asked for (CFOP's a few seconds, once per device; then an analysis of
 * all six cross colours takes ~0.5 s optimal / ~50 ms by algorithms — many times that with a wider `search` or multislotting; one request at a time). Use it through `createAnalyzerWorker()`.
 */

import { type StageDef } from "@cubecore/core";
import { indexedDbTableStore, preloadStageTables } from "@cubecore/solve";
import { type AnalyzeOptions, type RouxAnalyzeOptions, type ZZAnalyzeOptions, analyzeRoux, analyzeScramble, analyzeZZ, f2lStage, rouxStages, zzStages } from "./index";

type Method = "cfop" | "roux" | "zz";
/** Kept in IndexedDB: built once per device, and only for the methods used. */
const STAGE_TABLES: Record<Method, () => StageDef[]> = { cfop: () => [f2lStage(["FR", "FL", "BL", "BR"])], roux: rouxStages, zz: zzStages };
const store = typeof indexedDB !== "undefined" ? indexedDbTableStore() : null;
const loading = new Map<Method, Promise<void>>();
function tablesFor(method: Method): Promise<void> {
  let p = loading.get(method);
  if (!p) loading.set(method, (p = store ? preloadStageTables(STAGE_TABLES[method](), store).catch(() => undefined) : Promise.resolve()));
  return p;
}

type Request = {
  id: number;
  method?: Method;
  scramble: string | number[];
  /** Options of the method asked for (CFOP / Roux / ZZ). */
  options: Record<string, unknown> & { known?: string[] };
};
declare const self: { onmessage: ((e: MessageEvent<Request>) => void) | null; postMessage(r: unknown): void };

self.onmessage = async (e) => {
  const { id, scramble, options, method } = e.data;
  try {
    await tablesFor(method ?? "cfop"); // (inside: a throw here is answered too, not left waiting)
    const input = typeof scramble === "string" ? scramble : Uint8Array.from(scramble);
    self.postMessage({
      id,
      ok: true,
      value:
        method === "roux"
          ? analyzeRoux(input, options as RouxAnalyzeOptions)
          : method === "zz"
            ? analyzeZZ(input, options as ZZAnalyzeOptions)
            : analyzeScramble(input, options as AnalyzeOptions),
    });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
