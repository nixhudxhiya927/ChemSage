/**
 * pdf.js, loaded only when a PDF is shown or compressed. The worker and its data files are
 * served from /pdfjs (copied there by scripts/copy-pdfjs.mjs), so nothing loads from a CDN.
 */

type PdfJs = typeof import("pdfjs-dist");

let loading: Promise<PdfJs> | null = null;

export function loadPdfjs(): Promise<PdfJs> {
  loading ??= import("pdfjs-dist").then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
    return pdfjs;
  });
  return loading;
}

/**
 * Options for every document. Range requests with no automatic prefetch mean the viewer
 * fetches roughly the pages it shows, not the whole file.
 */
export const PDF_OPTIONS = {
  cMapUrl: "/pdfjs/cmaps/",
  cMapPacked: true,
  standardFontDataUrl: "/pdfjs/standard_fonts/",
  wasmUrl: "/pdfjs/wasm/",
  iccUrl: "/pdfjs/iccs/",
  enableXfa: false,
  disableAutoFetch: true,
  disableStream: true,
  rangeChunkSize: 256 * 1024,
} as const;
