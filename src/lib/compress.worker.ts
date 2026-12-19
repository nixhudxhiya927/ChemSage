/**
 * Runs the compressor off the page's thread, so the progress bar moves and the page scrolls
 * while a large file is being rebuilt. One job per worker: the page ends the worker when the
 * job is done, or to cancel it.
 */

import { run } from "./compress-engine";
import type { EngineResult, Level } from "./compress-shared";

export type WorkerMessage = { type: "progress"; share: number; label: string } | { type: "done"; result: EngineResult } | { type: "error"; message: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<{ file: File; level: Level }>) => void) | null;
  postMessage: (message: WorkerMessage) => void;
};

scope.onmessage = (event) => {
  const { file, level } = event.data;
  scope.postMessage({ type: "progress", share: 0, label: "Starting" });
  run(file, level, (share, label) => scope.postMessage({ type: "progress", share, label })).then(
    (result) => scope.postMessage({ type: "done", result }),
    (error: unknown) => scope.postMessage({ type: "error", message: error instanceof Error && error.message ? error.message : "The file couldn't be compressed." }),
  );
};
