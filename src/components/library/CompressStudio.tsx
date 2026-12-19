"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Cpu, Loader2, Minimize2, X, ZoomIn } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Portal, useLayer, useScrollLock } from "@/components/ui/Layer";
import { LEVELS, LEVEL_ORDER, compressFile, isCancelled, suggestLevel, type CompareSource, type CompressResult, type Level } from "@/lib/compress";
import { PDF_OPTIONS, loadPdfjs } from "@/lib/pdf";
import { cn, formatBytes } from "@/lib/utils";

/*
 * The compressor, opened over the upload dialog. The file is processed on this device; the
 * person picks a level, sees the sizes against the limit, and drags a divider across the
 * original and the compressed copy (zoomed in if they like) before choosing which to upload.
 */

type Run = { status: "working"; share: number; label: string } | { status: "done"; result: CompressResult } | { status: "error"; message: string } | { status: "stopped" };

const ZOOMS = [1, 2, 4] as const;

export function CompressStudio({ file, limit, onUse, onClose }: { file: File; limit: number; onUse: (result: CompressResult) => void; onClose: () => void }) {
  const [level, setLevel] = useState<Level>(() => (file.size <= limit ? "balanced" : suggestLevel(file.size, limit * 0.97)));
  const [runs, setRuns] = useState<Partial<Record<Level, Run>>>({});
  const [attempt, setAttempt] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const titleId = useId();

  useLayer(true, onClose);
  useScrollLock(true);

  // Mirror of `runs` for the effect below, which must not restart on every progress update
  const runsRef = useRef(runs);
  useEffect(() => {
    runsRef.current = runs;
  });

  // Compress at the chosen level, once per level (switching back to a finished level is instant)
  useEffect(() => {
    if (runsRef.current[level]?.status === "done") return;
    const controller = new AbortController();
    abortRef.current = controller;
    const update = (next: Run) => setRuns((current) => ({ ...current, [level]: next }));
    compressFile(file, level, (share, label) => !controller.signal.aborted && update({ status: "working", share, label }), controller.signal).then(
      (result) => !controller.signal.aborted && update({ status: "done", result }),
      (error: unknown) => update(isCancelled(error) ? { status: "stopped" } : { status: "error", message: error instanceof Error ? error.message : "The file couldn't be compressed." }),
    );
    return () => controller.abort();
  }, [file, level, attempt]);

  const run: Run = runs[level] ?? { status: "working", share: 0, label: "Starting" };
  const result = run.status === "done" ? run.result : null;
  const smaller = Boolean(result && result.after < result.before);
  const fits = result ? result.after <= limit : false;
  const working = run.status === "working";

  const stop = () => abortRef.current?.abort();

  return (
    <Portal>
      <div className="fixed inset-0 z-[85] flex flex-col bg-[var(--canvas)] animate-backdrop-enter" role="dialog" aria-modal="true" aria-labelledby={titleId} data-layer="">
        {/* Header */}
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-[var(--border)] bg-[var(--ground)] px-3 sm:px-4">
          <Minimize2 size={18} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="truncate text-sm font-medium text-[var(--text)]">
              Compress before uploading
            </h2>
            <p className="truncate text-xs text-[var(--muted)]">{file.name}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close the compressor" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]">
            <X size={19} />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* The comparison */}
          <div className="relative flex h-[46dvh] shrink-0 flex-col bg-[#121212] md:h-auto md:min-w-0 md:flex-1">
            {result?.compare ? (
              <CompareStage key={`${level}-${result.after}`} source={result.compare} />
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-sm text-white/70">
                {working ? (
                  <>
                    <Loader2 size={26} className="animate-spinner text-white/80" aria-hidden="true" />
                    <p>Working on your device…</p>
                  </>
                ) : result ? (
                  <p className="max-w-xs">Nothing to compare: the original is kept as it is.</p>
                ) : (
                  <p className="max-w-xs">The comparison appears here.</p>
                )}
              </div>
            )}
          </div>

          {/* Controls */}
          <aside className="min-h-0 flex-1 overflow-y-auto border-[var(--border)] bg-[var(--ground)] md:w-[22rem] md:flex-none md:border-l">
            <div className="space-y-5 p-4 sm:p-5">
              <p className="flex items-start gap-2.5 rounded-[var(--radius-inner)] bg-[var(--pill-accent-bg)] px-3 py-2.5 text-[13px] leading-snug text-[var(--pill-accent-ink)]">
                <Cpu size={16} className="mt-px shrink-0" aria-hidden="true" />
                <span>Processed on this device. Nothing is uploaded until you press Upload in the form.</span>
              </p>

              {/* Levels */}
              <fieldset>
                <legend className="mb-2 text-sm font-medium text-[var(--text)]">Compression</legend>
                <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Compression level">
                  {LEVEL_ORDER.map((option) => {
                    const entry = runs[option];
                    const size = entry?.status === "done" ? formatBytes(entry.result.after) : entry?.status === "working" ? "…" : null;
                    return (
                      <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={level === option}
                        onClick={() => {
                          if (option === level) return;
                          stop();
                          setLevel(option);
                        }}
                        className={cn(
                          "pressable flex min-h-14 flex-col items-center justify-center rounded-[var(--radius-inner)] px-1.5 py-2 text-center transition-colors",
                          level === option ? "bg-[var(--active)] text-[var(--active-ink)] shadow-[inset_0_0_0_1.5px_var(--accent)]" : "text-[var(--text)] shadow-[inset_0_0_0_1px_var(--control)] hover:bg-[var(--hover)]",
                        )}
                      >
                        <span className="text-sm font-medium">{LEVELS[option].label}</span>
                        <span className={cn("text-[11px] tabular", level === option ? "text-[var(--active-ink)]" : "text-[var(--muted)]")}>{size ?? " "}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-[var(--muted)]">{LEVELS[level].hint}.</p>
              </fieldset>

              {/* Status */}
              {working ? (
                <div role="status" className="rounded-[var(--radius-inner)] bg-[var(--surface)] p-3">
                  <div className="flex items-center justify-between gap-3 text-xs text-[var(--muted)]">
                    <span className="truncate">{run.label}…</span>
                    <button type="button" onClick={stop} className="font-medium text-[var(--accent-ink)] hover:underline">
                      Stop
                    </button>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--rule)]">
                    <div className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-200" style={{ width: `${Math.round(run.share * 100)}%` }} />
                  </div>
                </div>
              ) : run.status === "error" ? (
                <p role="alert" className="flex items-start gap-2 rounded-[var(--radius-inner)] bg-[var(--pill-negative-bg)] p-3 text-[13px] text-[var(--pill-negative-ink)]">
                  <AlertTriangle size={16} className="mt-px shrink-0" aria-hidden="true" />
                  {run.message}
                </p>
              ) : run.status === "stopped" ? (
                <div className="flex items-center justify-between gap-3 rounded-[var(--radius-inner)] bg-[var(--surface)] p-3 text-[13px] text-[var(--muted)]">
                  Stopped.
                  <Button size="sm" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
                    Start again
                  </Button>
                </div>
              ) : result ? (
                <SizeSummary result={result} limit={limit} />
              ) : null}

              {result ? (
                <ul className="space-y-1.5 text-[13px] text-[var(--muted)]">
                  <li className="font-medium text-[var(--text)]">{result.method}</li>
                  {result.details.map((detail) => (
                    <li key={detail} className="flex gap-2">
                      <span aria-hidden="true" className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-[var(--faint)]" />
                      {detail}
                    </li>
                  ))}
                  <li className="flex gap-2">
                    <span aria-hidden="true" className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-[var(--faint)]" />
                    Took {(result.ms / 1000).toFixed(1)} s on this device
                  </li>
                </ul>
              ) : null}
            </div>

            <div className="sticky bottom-0 flex flex-col gap-2 border-t border-[var(--rule)] bg-[var(--ground)] p-4 sm:p-5">
              <Button block disabled={!result || !smaller} onClick={() => result && onUse(result)}>
                {result && smaller ? `Use the compressed copy (${formatBytes(result.after)})` : "Use the compressed copy"}
              </Button>
              <Button block variant="secondary" onClick={onClose}>
                {file.size <= limit ? "Keep the original" : "Back to the form"}
              </Button>
              {result && smaller && !fits ? <p className="text-center text-xs text-[var(--muted)]">Still over the limit: try a stronger level.</p> : null}
            </div>
          </aside>
        </div>
      </div>
    </Portal>
  );
}

function SizeSummary({ result, limit }: { result: CompressResult; limit: number }) {
  const fits = result.after <= limit;
  const scale = Math.max(result.before, limit);
  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs text-[var(--muted)]">Original</p>
          <p className="text-sm tabular text-[var(--text)]">{formatBytes(result.before)}</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-[var(--muted)]">Compressed</p>
          <p className="text-lg font-semibold tabular text-[var(--text)]">{formatBytes(result.after)}</p>
        </div>
      </div>
      <div className="relative space-y-1.5" aria-hidden="true">
        <div className="h-2 rounded-full bg-[var(--chart-4)]" style={{ width: `${(result.before / scale) * 100}%` }} />
        <div className="h-2 rounded-full bg-[var(--accent)]" style={{ width: `${Math.max(1.5, (result.after / scale) * 100)}%` }} />
        <span className="absolute -bottom-1 -top-1 w-px bg-[var(--text)]" style={{ left: `${(limit / scale) * 100}%` }} title="Limit" />
      </div>
      <p className={cn("flex items-center gap-1.5 text-xs font-medium", fits ? "text-[var(--positive)]" : "text-[var(--warning)]")}>
        {fits ? <CheckCircle2 size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
        {fits ? `Fits the ${formatBytes(limit)} limit` : `Over the ${formatBytes(limit)} limit by ${formatBytes(result.after - limit)}`}
      </p>
    </div>
  );
}

/* ═══ The before/after stage ════════════════════════════════════════════════ */

type Side = { width: number; height: number; draw: (canvas: HTMLCanvasElement, width: number, height: number) => Promise<void>; cancel?: () => void };
const MAX_CANVAS_PIXELS = 16_000_000;

function CompareStage({ source }: { source: CompareSource }) {
  const [index, setIndex] = useState(source.kind === "pdf" ? (source.changedPages[0] ?? 1) : 0);
  const [zoom, setZoom] = useState<(typeof ZOOMS)[number]>(1);
  const [split, setSplit] = useState(0.5);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [sides, setSides] = useState<{ key: string; before: Side; after: Side } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const beforeRef = useRef<HTMLCanvasElement>(null);
  const afterRef = useRef<HTMLCanvasElement>(null);
  const dragging = useRef(false);
  const count = source.kind === "pdf" ? source.pages : source.kind === "pictures" ? source.pairs.length : 1;
  const itemKey = `${source.kind}-${index}`;

  // Measure the stage
  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setBox({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Open the two documents (PDF) once
  const docs = useRef<{ before: PDFDocumentProxy; after: PDFDocumentProxy } | null>(null);
  const [docsReady, setDocsReady] = useState(source.kind !== "pdf");
  useEffect(() => {
    if (source.kind !== "pdf") return;
    let alive = true;
    let opened: PDFDocumentProxy[] = [];
    (async () => {
      const pdfjs = await loadPdfjs();
      const open = async (blob: Blob) => pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), ...PDF_OPTIONS }).promise;
      const [before, after] = await Promise.all([open(source.before), open(source.after)]);
      opened = [before, after];
      if (!alive) return;
      docs.current = { before, after };
      setDocsReady(true);
    })().catch(() => alive && setFailed("The comparison couldn't be drawn, but the compressed file is fine."));
    return () => {
      alive = false;
      docs.current = null;
      for (const doc of opened) void doc.destroy();
    };
  }, [source]);

  // Prepare the two sides of the current page or picture
  useEffect(() => {
    if (!docsReady) return;
    let alive = true;
    const bitmaps: ImageBitmap[] = [];
    const imageSide = async (blob: Blob): Promise<Side> => {
      const bitmap = await createImageBitmap(blob);
      bitmaps.push(bitmap);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: async (canvas, width, height) => {
          canvas.width = width;
          canvas.height = height;
          const context = canvas.getContext("2d")!;
          context.imageSmoothingQuality = "high";
          context.drawImage(bitmap, 0, 0, width, height);
        },
      };
    };
    const pdfSide = async (doc: PDFDocumentProxy, number: number): Promise<Side> => {
      const page = await doc.getPage(number);
      const base = page.getViewport({ scale: 1 });
      let task: RenderTask | null = null;
      return {
        width: base.width,
        height: base.height,
        draw: async (canvas, width, height) => {
          task?.cancel();
          // Draw off-screen, then swap in, so zooming never flashes white
          const scratch = document.createElement("canvas");
          scratch.width = width;
          scratch.height = height;
          const context = scratch.getContext("2d")!;
          context.fillStyle = "#ffffff";
          context.fillRect(0, 0, width, height);
          task = page.render({ canvas: scratch, viewport: page.getViewport({ scale: width / base.width }) });
          try {
            await task.promise;
          } catch {
            return;
          }
          canvas.width = width;
          canvas.height = height;
          canvas.getContext("2d")!.drawImage(scratch, 0, 0);
          scratch.width = scratch.height = 0;
        },
        cancel: () => task?.cancel(),
      };
    };
    (async () => {
      let before: Side;
      let after: Side;
      if (source.kind === "image") [before, after] = await Promise.all([imageSide(source.before), imageSide(source.after)]);
      else if (source.kind === "pictures") [before, after] = await Promise.all([imageSide(source.pairs[index].before), imageSide(source.pairs[index].after)]);
      else {
        const loaded = docs.current;
        if (!loaded) return;
        [before, after] = await Promise.all([pdfSide(loaded.before, index), pdfSide(loaded.after, index)]);
      }
      if (alive) setSides({ key: itemKey, before, after });
    })().catch(() => alive && setFailed("The comparison couldn't be drawn, but the compressed file is fine."));
    return () => {
      alive = false;
      for (const bitmap of bitmaps) bitmap.close();
    };
  }, [source, index, docsReady, itemKey]);

  const current = sides?.key === itemKey ? sides : null;

  // Fit the content in the stage, then zoom
  const pad = 16;
  const fit = current ? Math.min((box.width - pad * 2) / current.before.width, (box.height - pad * 2) / current.before.height) : 0;
  const contentWidth = current && fit > 0 ? Math.round(current.before.width * fit * zoom) : 0;
  const contentHeight = current && fit > 0 ? Math.round(current.before.height * fit * zoom) : 0;

  // Draw both sides at screen resolution (sharper as you zoom)
  useEffect(() => {
    if (!current || !contentWidth || !contentHeight) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = Math.round(contentWidth * dpr);
    let height = Math.round(contentHeight * dpr);
    const over = (width * height) / MAX_CANVAS_PIXELS;
    if (over > 1) {
      width = Math.round(width / Math.sqrt(over));
      height = Math.round(height / Math.sqrt(over));
    }
    const timer = window.setTimeout(() => {
      if (beforeRef.current) void current.before.draw(beforeRef.current, width, height);
      if (afterRef.current) void current.after.draw(afterRef.current, width, height);
    }, 60);
    return () => {
      window.clearTimeout(timer);
      current.before.cancel?.();
      current.after.cancel?.();
    };
  }, [current, contentWidth, contentHeight]);

  // After a zoom, bring the divider into view
  const zoomTo = (next: (typeof ZOOMS)[number]) => {
    setZoom(next);
    requestAnimationFrame(() => {
      const scroller = scrollRef.current;
      if (!scroller || !current) return;
      const width = Math.round(current.before.width * fit * next);
      const height = Math.round(current.before.height * fit * next);
      scroller.scrollLeft = Math.max(0, split * width + pad - scroller.clientWidth / 2);
      scroller.scrollTop = Math.max(0, (height - scroller.clientHeight) / 2);
    });
  };

  const moveTo = useCallback((clientX: number) => {
    const rect = contentRef.current?.getBoundingClientRect();
    if (!rect || !rect.width) return;
    setSplit(Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)));
  }, []);

  const go = (step: number) => {
    setIndex((value) => {
      const first = source.kind === "pdf" ? 1 : 0;
      const last = source.kind === "pdf" ? count : count - 1;
      return Math.min(last, Math.max(first, value + step));
    });
  };

  const position = source.kind === "pdf" ? index : index + 1;
  const label = source.kind === "pdf" ? `Page ${position} of ${count}` : source.kind === "pictures" ? `Picture ${position} of ${count}` : null;

  return (
    <>
      {/* Stage */}
      <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-auto overscroll-contain" style={{ touchAction: "pan-x pan-y" }}>
        {failed ? (
          <p className="flex h-full items-center justify-center px-6 text-center text-sm text-white/70">{failed}</p>
        ) : !current || !contentWidth ? (
          <div className="flex h-full items-center justify-center">
            <Loader2 size={24} className="animate-spinner text-white/70" aria-hidden="true" />
          </div>
        ) : (
          <div className="flex min-h-full min-w-full items-center justify-center" style={{ padding: pad, width: contentWidth + pad * 2, height: contentHeight + pad * 2 }}>
            <div
              ref={contentRef}
              className="relative shrink-0 cursor-ew-resize select-none bg-white shadow-[0_8px_30px_rgba(0,0,0,0.45)]"
              style={{ width: contentWidth, height: contentHeight }}
              onPointerDown={(event) => {
                // A mouse can press anywhere; on touch screens only the handle drags, so panning still scrolls
                if (event.pointerType !== "mouse") return;
                dragging.current = true;
                event.currentTarget.setPointerCapture(event.pointerId);
                moveTo(event.clientX);
              }}
              onPointerMove={(event) => dragging.current && moveTo(event.clientX)}
              onPointerUp={() => (dragging.current = false)}
              onPointerCancel={() => (dragging.current = false)}
            >
              <canvas ref={afterRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />
              <canvas ref={beforeRef} className="absolute inset-0 h-full w-full" style={{ clipPath: `inset(0 ${(1 - split) * 100}% 0 0)` }} aria-hidden="true" />
              {/* Divider */}
              <div className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.25)]" style={{ left: `${split * 100}%` }} />
              <div
                data-handle=""
                className="absolute top-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[#1b1e1d] shadow-[0_2px_10px_rgba(0,0,0,0.4)]"
                style={{ left: `${split * 100}%`, touchAction: "none" }}
                onPointerDown={(event) => {
                  dragging.current = true;
                  contentRef.current?.setPointerCapture(event.pointerId);
                  event.stopPropagation();
                }}
              >
                <ChevronLeft size={15} className="-mr-1" aria-hidden="true" />
                <ChevronRight size={15} className="-ml-1" aria-hidden="true" />
              </div>
            </div>
          </div>
        )}
      </div>
      <span className="pointer-events-none absolute left-3 top-3 rounded-[var(--radius-control)] bg-black/60 px-2.5 py-1 text-xs font-medium text-white">Original</span>
      <span className="pointer-events-none absolute right-3 top-3 rounded-[var(--radius-control)] bg-black/60 px-2.5 py-1 text-xs font-medium text-white">Compressed</span>

      {/* Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-white/10 px-3 py-2 text-white max-sm:justify-between">
        {/* On a phone the divider slider gets its own full-width row under the zoom and page controls */}
        <label className="flex min-w-0 flex-1 items-center gap-2 text-xs text-white/70 max-sm:order-last max-sm:basis-full">
          <span className="sr-only">Divider position</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(split * 100)}
            onChange={(event) => setSplit(Number(event.target.value) / 100)}
            className="w-full min-w-24 accent-white"
            aria-label="Move the divider between the original and the compressed copy"
          />
        </label>
        <div className="flex items-center gap-1" role="group" aria-label="Zoom">
          <ZoomIn size={15} className="mr-0.5 text-white/60" aria-hidden="true" />
          {ZOOMS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => zoomTo(value)}
              aria-pressed={zoom === value}
              className={cn("h-8 min-w-10 rounded-[var(--radius-control)] px-2.5 text-xs font-medium tabular", zoom === value ? "bg-white text-[#1b1e1d]" : "text-white/80 hover:bg-white/10")}
            >
              {value === 1 ? "Fit" : `${value}×`}
            </button>
          ))}
        </div>
        {label ? (
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => go(-1)} disabled={position <= 1} aria-label="Previous" className="flex h-8 w-8 items-center justify-center rounded-full text-white/80 hover:bg-white/10 disabled:opacity-30">
              <ChevronLeft size={17} />
            </button>
            <span className="min-w-[6.5rem] text-center text-xs tabular text-white/80">{label}</span>
            <button type="button" onClick={() => go(1)} disabled={position >= count} aria-label="Next" className="flex h-8 w-8 items-center justify-center rounded-full text-white/80 hover:bg-white/10 disabled:opacity-30">
              <ChevronRight size={17} />
            </button>
          </div>
        ) : null}
      </div>
      {source.kind === "pdf" && source.changedPages.length ? (
        <p className="shrink-0 truncate px-3 pb-2 text-[11px] text-white/55">
          {source.changedPages.length >= count
            ? `Pictures recompressed on all ${count} pages. Text and drawings are untouched.`
            : `Pictures recompressed on page${source.changedPages.length === 1 ? "" : "s"} ${source.changedPages.slice(0, 8).join(", ")}${source.changedPages.length > 8 ? ` and ${source.changedPages.length - 8} more` : ""}. Every other page is identical.`}
        </p>
      ) : null}
    </>
  );
}
