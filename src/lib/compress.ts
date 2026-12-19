/**
 * Shrinks a file in the browser before it is uploaded. Nothing is sent anywhere: the work runs
 * on the person's own device, and they compare the result with the original before using it.
 *
 * This is the half the page talks to. The work itself (compress-engine.ts) runs in a
 * background worker, so the page stays smooth and "Stop" takes effect at once; a browser that
 * can't draw off-screen runs the same code on the page instead.
 */

import { CANCELLED, COMPRESS_MAX_BYTES, extOf, isImage, isOoxml, isPdf, type CompressResult, type EngineResult, type Level, type Progress } from "./compress-shared";
import type { WorkerMessage } from "./compress.worker";

export { LEVELS, LEVEL_ORDER } from "./compress-shared";
export type { CompareSource, CompressResult, Level } from "./compress-shared";

/** Whether this kind of file can be compressed here. */
export function canCompress(file: File) {
  return isPdf(file) || isImage(file) || isOoxml(file);
}

export function compressHint(file: File) {
  const ext = extOf(file.name);
  if (ext === "ppt" || ext === "doc") return "Old .ppt and .doc files can't be compressed here. Save it as .pptx or .docx, or as a PDF, first.";
  if (file.type === "text/plain" || ext === "txt") return "Text files are already small; this one is unusually large.";
  return null;
}

/** The gentlest level likely to bring `size` under `target`. */
export function suggestLevel(size: number, target: number): Level {
  const ratio = target / size;
  if (ratio >= 0.8) return "light";
  if (ratio >= 0.45) return "balanced";
  return "strong";
}

class Cancelled extends Error {
  constructor() {
    super(CANCELLED);
  }
}

export function isCancelled(error: unknown) {
  return error instanceof Cancelled;
}

/** The worker itself couldn't start (an old browser, a blocked script): the page does the work. */
class WorkerUnavailable extends Error {}

function inWorker(file: File, level: Level, progress: Progress, signal?: AbortSignal) {
  return new Promise<EngineResult>((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL("./compress.worker.ts", import.meta.url), { type: "module" });
    } catch {
      reject(new WorkerUnavailable());
      return;
    }
    let answered = false;
    const stop = () => {
      worker.terminate();
      signal?.removeEventListener("abort", cancel);
    };
    const cancel = () => {
      stop();
      reject(new Cancelled());
    };
    if (signal?.aborted) return cancel();
    signal?.addEventListener("abort", cancel);
    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      answered = true;
      const message = event.data;
      if (message.type === "progress") return progress(message.share, message.label);
      stop();
      if (message.type === "done") resolve(message.result);
      else reject(new Error(message.message));
    };
    worker.onerror = (event) => {
      event.preventDefault();
      stop();
      // Before its first word the worker never loaded; after it, the job itself gave out
      reject(answered ? new Error("This device ran out of memory compressing the file. Close other tabs and try again, or try a gentler level.") : new WorkerUnavailable());
    };
    worker.postMessage({ file, level });
  });
}

async function onPage(file: File, level: Level, progress: Progress, signal?: AbortSignal) {
  const { run } = await import("./compress-engine");
  try {
    return await run(file, level, progress, signal);
  } catch (error) {
    throw error instanceof Error && error.message === CANCELLED ? new Cancelled() : error;
  }
}

/** Compresses `file` at `level`. The result can still be over a limit: check `after`. */
export async function compressFile(file: File, level: Level, progress: Progress, signal?: AbortSignal): Promise<CompressResult> {
  if (!canCompress(file)) throw new Error(compressHint(file) ?? "This kind of file can't be compressed here.");
  if (file.size > COMPRESS_MAX_BYTES) throw new Error("This file is too large to compress in a browser. Split it into parts, or export it at a lower quality from the app that made it.");
  const started = performance.now();
  let result: EngineResult;
  if (typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined") {
    result = await inWorker(file, level, progress, signal).catch((error: unknown) => {
      if (error instanceof WorkerUnavailable) return onPage(file, level, progress, signal);
      throw error;
    });
  } else {
    result = await onPage(file, level, progress, signal);
  }
  const after = result.file.size;
  const saved = Math.max(0, Math.round((1 - after / file.size) * 100));
  return {
    ...result,
    before: file.size,
    after,
    level,
    ms: Math.round(performance.now() - started),
    details: after < file.size ? [`${saved}% smaller`, ...result.details] : result.details,
  };
}
