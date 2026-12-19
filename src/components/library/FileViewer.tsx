"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { ArrowLeft, Download, ExternalLink, FileWarning, Minus, Plus, ScanSearch } from "lucide-react";
import { FileBadge, rowTitle } from "./FileRow";
import { Button } from "@/components/ui/Button";
import { Portal, useLayer, useScrollLock } from "@/components/ui/Layer";
import { LimitError, openFileInNewTab, requestTicket, type Ticket } from "@/lib/files";
import { FAMILY_LABEL, fileFamily, type LibraryItem, type LibraryKind } from "@/lib/library";
import { PDF_OPTIONS, loadPdfjs } from "@/lib/pdf";
import { isDemoMode } from "@/lib/supabase";
import { cn, formatBytes } from "@/lib/utils";

/*
 * The preview, opened on top of the page in the same tab, the way Drive does it.
 *
 *   PDFs     drawn page by page with pdf.js, only when a page scrolls near, at screen
 *            resolution (a light preview). Zooming in redraws the visible pages sharper.
 *            Ten pages at a time, then "Load 10 more" or "Download the full file", so a
 *            300-page book doesn't load in one go. Range requests mean only those pages'
 *            bytes are fetched.
 *   Images   the small copy made at upload first; the original loads when you zoom in or
 *            ask for full quality.
 *   Text     the first 256 KB.
 *   Office   no preview in the browser: a clear way to download it.
 */

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
const PAGE_STEP = 10;
const TEXT_BYTES = 256 * 1024;

type Load = { id: string; ticket?: Ticket; error?: string; limited?: boolean };

export function FileViewer({
  kind,
  item,
  onClose,
  onDownload,
}: {
  kind: LibraryKind;
  item: LibraryItem;
  onClose: () => void;
  onDownload: (item: LibraryItem, mode: "open" | "download") => void;
}) {
  const family = fileFamily(item.file_type, item.file_url);
  const title = rowTitle(kind, item);
  const previewable = family === "pdf" || family === "image" || family === "text";
  const [load, setLoad] = useState<Load>({ id: "" });
  const [zoom, setZoom] = useState(1);
  const [pages, setPages] = useState<{ shown: number; total: number } | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const current = load.id === item.id ? load : null;

  // One ticket per file opened (repeat views within 30 minutes count once)
  useEffect(() => {
    if (!previewable || isDemoMode) return;
    let alive = true;
    requestTicket(kind, item.id, "view", item.file_url).then(
      (ticket) => alive && setLoad({ id: item.id, ticket }),
      (error: unknown) => alive && setLoad({ id: item.id, error: error instanceof Error ? error.message : "The preview could not be opened.", limited: error instanceof LimitError }),
    );
    return () => {
      alive = false;
    };
  }, [kind, item.id, item.file_url, previewable]);

  const zoomBy = useCallback((step: number) => {
    setZoom((value) => {
      const index = ZOOMS.findIndex((candidate) => candidate >= value);
      return ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, (index === -1 ? ZOOMS.length - 1 : index) + step))];
    });
  }, []);

  useLayer(true, onClose);
  useScrollLock(true);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
      if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "+" || event.key === "=") zoomBy(1);
      else if (event.key === "-") zoomBy(-1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [zoomBy]);

  // Focus the close button once the viewer is in the page, and give focus back when it closes
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const frame = requestAnimationFrame(() => closeRef.current?.focus({ preventScroll: true }));
    return () => {
      cancelAnimationFrame(frame);
      previous?.focus?.({ preventScroll: true });
    };
  }, []);

  const canZoom = (family === "pdf" || family === "image") && Boolean(current?.ticket);

  return (
    <Portal>
      <div className="fixed inset-0 z-[80] flex flex-col bg-[#121212] text-white animate-backdrop-enter" role="dialog" aria-modal="true" aria-label={`Preview: ${title}`} data-layer="">
        {/* Toolbar */}
        <div className="flex h-14 shrink-0 items-center gap-2 px-2 sm:px-3">
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            title="Close (Esc)"
            className="flex h-11 w-11 items-center justify-center rounded-full text-white/85 hover:bg-white/10"
          >
            <ArrowLeft size={20} />
          </button>
          <FileBadge item={item} size={28} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{title}</p>
            <p className="truncate text-xs text-white/60">
              {[FAMILY_LABEL[family], formatBytes(item.file_size), pages ? `${pages.total} ${pages.total === 1 ? "page" : "pages"}` : null].filter(Boolean).join(" · ")}
            </p>
          </div>
          {canZoom ? (
            <div className="hidden items-center rounded-[var(--radius-control)] bg-white/10 sm:flex" role="group" aria-label="Zoom">
              <button type="button" onClick={() => zoomBy(-1)} disabled={zoom <= ZOOMS[0]} aria-label="Zoom out" className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10 disabled:opacity-40">
                <Minus size={17} />
              </button>
              <button type="button" onClick={() => setZoom(1)} className="h-10 min-w-14 px-1 text-xs tabular hover:bg-white/10" aria-label="Fit to width">
                {Math.round(zoom * 100)}%
              </button>
              <button type="button" onClick={() => zoomBy(1)} disabled={zoom >= ZOOMS[ZOOMS.length - 1]} aria-label="Zoom in" className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10 disabled:opacity-40">
                <Plus size={17} />
              </button>
            </div>
          ) : null}
          {family === "pdf" && current?.ticket ? (
            <button
              type="button"
              onClick={() => void openFileInNewTab(kind, item.id, item.file_url)}
              title="Open in the browser's viewer"
              aria-label="Open in the browser's viewer"
              className="hidden h-11 w-11 items-center justify-center rounded-full text-white/85 hover:bg-white/10 md:flex"
            >
              <ExternalLink size={18} />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => onDownload(item, "download")}
            className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-control)] bg-white px-4 text-sm font-medium text-[#1b1e1d] hover:bg-white/90"
          >
            <Download size={16} /> <span className="hidden sm:inline">Download</span>
          </button>
        </div>

        {/* Body */}
        <div className="relative min-h-0 flex-1 overflow-auto" style={{ touchAction: "pan-x pan-y pinch-zoom" }}>
          {isDemoMode && previewable ? (
            <Notice
              title="Previews need the real library"
              body="Demo mode has no stored files to draw. Open the sample in a new tab instead."
              action={<Button onClick={() => onDownload(item, "open")}>Open the sample</Button>}
            />
          ) : !previewable ? (
            <Notice
              title={`${FAMILY_LABEL[family]} files can't be previewed here`}
              body="Download it to open it in PowerPoint, Word, Google Slides or Docs. Converting it to PDF before uploading lets everyone preview it."
              action={
                <Button onClick={() => onDownload(item, "download")}>
                  <Download size={16} /> Download {formatBytes(item.file_size)}
                </Button>
              }
            />
          ) : current?.error ? (
            <Notice
              title={current.limited ? "Preview limit reached" : "This preview couldn't open"}
              body={current.error}
              action={
                current.limited ? null : (
                  <Button onClick={() => onDownload(item, "download")}>
                    <Download size={16} /> Download instead
                  </Button>
                )
              }
            />
          ) : !current?.ticket ? (
            <div className="flex h-full items-center justify-center" role="status" aria-label="Opening the preview">
              <span className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-white/80" />
            </div>
          ) : family === "pdf" ? (
            <PdfView key={current.ticket.url} url={current.ticket.url} zoom={zoom} onPages={setPages} onDownload={() => onDownload(item, "download")} size={item.file_size} />
          ) : family === "image" ? (
            <ImageView ticket={current.ticket} zoom={zoom} onZoom={setZoom} />
          ) : (
            <TextView url={current.ticket.url} />
          )}
        </div>
      </div>
    </Portal>
  );
}

function Notice({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="max-w-sm rounded-[var(--radius-card)] bg-[var(--overlay)] p-6 text-center text-[var(--text)] shadow-[var(--elev-lg)]">
        <FileWarning size={28} className="mx-auto text-[var(--muted)]" aria-hidden="true" />
        <p className="mt-3 text-base font-medium">{title}</p>
        <p className="mt-1.5 text-sm text-[var(--muted)]">{body}</p>
        {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
      </div>
    </div>
  );
}

/* ═══ PDF ═══════════════════════════════════════════════════════════════════ */

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function PdfView({
  url,
  zoom,
  size,
  onPages,
  onDownload,
}: {
  url: string;
  zoom: number;
  size?: number | null;
  onPages: (pages: { shown: number; total: number } | null) => void;
  onDownload: () => void;
}) {
  const [doc, setDoc] = useState<{ proxy: PDFDocumentProxy; total: number; ratio: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE_STEP);
  const [ref, width] = useWidth<HTMLDivElement>();

  useEffect(() => {
    let alive = true;
    const handle: { destroy?: () => Promise<void> } = {};
    void loadPdfjs()
      .then((pdfjs) => {
        if (!alive) return null;
        const task = pdfjs.getDocument({ url, ...PDF_OPTIONS });
        handle.destroy = () => task.destroy();
        return task.promise;
      })
      .then(async (loaded) => {
        if (!loaded || !alive) return;
        const first = await loaded.getPage(1);
        const view = first.getViewport({ scale: 1 });
        if (alive) setDoc({ proxy: loaded, total: loaded.numPages, ratio: view.height / view.width });
      })
      .catch((reason: unknown) => {
        if (!alive) return;
        const message = reason instanceof Error ? reason.message : "";
        setError(/password/i.test(message) ? "This PDF is password-protected, so it can't be previewed." : "This PDF couldn't be drawn in the browser.");
      });
    return () => {
      alive = false;
      onPages(null);
      void handle.destroy?.();
    };
  }, [url, onPages]);

  const shown = doc ? Math.min(limit, doc.total) : 0;
  useEffect(() => {
    if (doc) onPages({ shown, total: doc.total });
  }, [doc, shown, onPages]);

  if (error) return <Notice title="No preview" body={error} action={<Button onClick={onDownload}>Download the file</Button>} />;

  const pageWidth = Math.max(240, Math.min(width - 32, 920));

  return (
    <div ref={ref} className="min-h-full px-4 py-6">
      {!doc ? (
        <div className="flex h-[60vh] items-center justify-center" role="status" aria-label="Loading the PDF">
          <span className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-white/80" />
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4" style={{ minWidth: pageWidth * zoom }}>
          {Array.from({ length: shown }, (_, index) => (
            <PdfPage key={index} doc={doc.proxy} number={index + 1} width={pageWidth} zoom={zoom} ratio={doc.ratio} />
          ))}
          {doc.total > shown ? (
            <div className="my-4 w-full max-w-md rounded-[var(--radius-card)] bg-white/[0.07] p-5 text-center">
              <p className="text-sm font-medium">
                Showing {shown} of {doc.total} pages
              </p>
              <p className="mt-1 text-xs text-white/60">Pages load ten at a time so big files stay quick and light on data.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button type="button" onClick={() => setLimit((value) => value + PAGE_STEP)} className="h-10 rounded-[var(--radius-control)] bg-white px-4 text-sm font-medium text-[#1b1e1d] hover:bg-white/90">
                  Load {Math.min(PAGE_STEP, doc.total - shown)} more
                </button>
                <button type="button" onClick={onDownload} className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-control)] px-4 text-sm font-medium text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.35)] hover:bg-white/10">
                  <Download size={15} /> Download the full file{size ? ` (${formatBytes(size)})` : ""}
                </button>
              </div>
            </div>
          ) : (
            <p className="py-3 text-xs text-white/50">End of document</p>
          )}
        </div>
      )}
    </div>
  );
}

function PdfPage({ doc, number, width, zoom, ratio }: { doc: PDFDocumentProxy; number: number; width: number; zoom: number; ratio: number }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  const [pageRatio, setPageRatio] = useState(ratio);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const observer = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && setNear(true), { rootMargin: "800px 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Draw when near the screen; redraw sharper after a zoom (after a short pause, so
  // stepping through zoom levels doesn't draw every one)
  useEffect(() => {
    if (!near || width <= 0) return;
    let task: RenderTask | null = null;
    let alive = true;
    const timer = window.setTimeout(async () => {
      try {
        const page = await doc.getPage(number);
        if (!alive) return;
        const base = page.getViewport({ scale: 1 });
        const cssWidth = width * zoom;
        const sharpness = zoom > 1 ? Math.min(window.devicePixelRatio || 1, 2) : 1;
        const viewport = page.getViewport({ scale: (cssWidth / base.width) * sharpness });
        const canvas = canvasRef.current;
        if (!canvas) return;
        const scratch = document.createElement("canvas");
        scratch.width = Math.floor(viewport.width);
        scratch.height = Math.floor(viewport.height);
        task = page.render({ canvas: scratch, viewport });
        await task.promise;
        if (!alive) return;
        // Swap in the finished drawing at once, so there is no blank flash between zooms
        canvas.width = scratch.width;
        canvas.height = scratch.height;
        canvas.getContext("2d")?.drawImage(scratch, 0, 0);
        setPageRatio(base.height / base.width);
        setDrawn(true);
      } catch {
        // Cancelled by a newer draw, or the page failed: the placeholder stays.
      }
    }, drawnDelay(zoom));
    return () => {
      alive = false;
      window.clearTimeout(timer);
      task?.cancel();
    };
  }, [near, doc, number, width, zoom]);

  const cssWidth = width * zoom;
  return (
    <div ref={wrapRef} className="relative shrink-0 overflow-hidden rounded-sm bg-white shadow-[0_2px_12px_rgba(0,0,0,0.35)]" style={{ width: cssWidth, height: cssWidth * pageRatio }}>
      <canvas ref={canvasRef} aria-label={`Page ${number}`} className={cn("block h-full w-full transition-opacity duration-200", drawn ? "opacity-100" : "opacity-0")} />
      {!drawn ? <span className="absolute inset-0 animate-skeleton bg-[#e8e8e8]" aria-hidden="true" /> : null}
      <span className="pointer-events-none absolute bottom-1.5 right-2 rounded bg-black/45 px-1.5 text-[11px] tabular text-white/85">{number}</span>
    </div>
  );
}

/** Pages at fit-to-width draw immediately; zoomed redraws wait for the zoom to settle. */
const drawnDelay = (zoom: number) => (zoom === 1 ? 0 : 220);

/* ═══ Image ═════════════════════════════════════════════════════════════════ */

function ImageView({ ticket, zoom, onZoom }: { ticket: Ticket; zoom: number; onZoom: (zoom: number) => void }) {
  const [full, setFull] = useState(!ticket.preview);
  const showFull = full || zoom > 1;
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-3 p-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={showFull ? ticket.url : (ticket.preview ?? ticket.url)}
        alt=""
        onDoubleClick={() => onZoom(zoom > 1 ? 1 : 2)}
        className="rounded-sm bg-white object-contain shadow-[0_2px_12px_rgba(0,0,0,0.35)]"
        style={zoom === 1 ? { maxWidth: "100%", maxHeight: "calc(100dvh - 7rem)" } : { width: `${zoom * 100}%`, maxWidth: "none" }}
      />
      {!showFull ? (
        <button type="button" onClick={() => setFull(true)} className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-control)] bg-white/10 px-4 text-xs text-white/85 hover:bg-white/15">
          <ScanSearch size={14} /> Showing a lighter copy. Load full quality
        </button>
      ) : null}
    </div>
  );
}

/* ═══ Text ══════════════════════════════════════════════════════════════════ */

function TextView({ url }: { url: string }) {
  const [text, setText] = useState<{ body: string; cut: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { headers: { Range: `bytes=0-${TEXT_BYTES - 1}` }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const body = await response.text();
        setText({ body, cut: response.status === 206 && body.length >= TEXT_BYTES - 4 });
      })
      .catch(() => !controller.signal.aborted && setFailed(true));
    return () => controller.abort();
  }, [url]);
  if (failed) return <Notice title="No preview" body="The text couldn't be loaded. Try again, or download it." />;
  if (!text) return null;
  return (
    <div className="mx-auto max-w-3xl p-4">
      <pre className="whitespace-pre-wrap break-words rounded-[var(--radius-inner)] bg-white p-5 font-[family-name:var(--font-code)] text-[13px] leading-relaxed text-[#1b1e1d]">{text.body}</pre>
      {text.cut ? <p className="py-3 text-center text-xs text-white/60">Showing the first 256 KB. Download the file for the rest.</p> : null}
    </div>
  );
}
