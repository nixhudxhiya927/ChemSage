/**
 * What the compressor's two halves agree on: the levels, the result, and which files it takes.
 * Kept free of the heavy libraries so the page can read the levels without loading them.
 */

export type Level = "light" | "balanced" | "strong";

interface Setting {
  /** Longest side of a picture, in pixels */
  side: number;
  /** JPEG/WebP quality, 0 to 1 */
  quality: number;
  /** Pixels per inch kept for a picture that fills its page (PDF only) */
  dpi?: number;
}

export const LEVELS: Record<Level, { label: string; hint: string; image: Setting; pdf: Setting; office: Setting }> = {
  light: {
    label: "Light",
    hint: "Best quality, smaller savings",
    image: { side: 3200, quality: 0.88 },
    pdf: { side: 2600, quality: 0.84, dpi: 200 },
    office: { side: 2000, quality: 0.84 },
  },
  balanced: {
    label: "Balanced",
    hint: "Sharp text, much smaller",
    image: { side: 2400, quality: 0.8 },
    pdf: { side: 2000, quality: 0.75, dpi: 150 },
    office: { side: 1600, quality: 0.76 },
  },
  strong: {
    label: "Strong",
    hint: "Smallest file, softer pictures",
    image: { side: 1800, quality: 0.7 },
    pdf: { side: 1500, quality: 0.64, dpi: 110 },
    office: { side: 1280, quality: 0.66 },
  },
};

export const LEVEL_ORDER: Level[] = ["light", "balanced", "strong"];

/** What the comparison view shows. */
export type CompareSource =
  | { kind: "image"; before: Blob; after: Blob }
  | { kind: "pdf"; before: Blob; after: Blob; pages: number; changedPages: number[] }
  | { kind: "pictures"; pairs: Array<{ name: string; before: Blob; after: Blob }> };

/** What the engine hands back; the caller adds the sizes and the time it took. */
export interface EngineResult {
  file: File;
  /** One line for the person: "Pictures recompressed, text kept sharp" */
  method: string;
  /** Plain facts about what was done */
  details: string[];
  compare: CompareSource | null;
}

export interface CompressResult extends EngineResult {
  before: number;
  after: number;
  level: Level;
  /** Milliseconds the work took on this device */
  ms: number;
}

export type Progress = (share: number, label: string) => void;

/** Past this a browser tab runs out of memory holding the file and its rebuilt copy. */
export const COMPRESS_MAX_BYTES = 300 * 1024 * 1024;

export const extOf = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";
export const isPdf = (file: File) => file.type === "application/pdf" || extOf(file.name) === "pdf";
export const isImage = (file: File) => ["image/jpeg", "image/png", "image/webp"].includes(file.type) || ["jpg", "jpeg", "png", "webp"].includes(extOf(file.name));
export const isOoxml = (file: File) => ["pptx", "docx"].includes(extOf(file.name));

export const CANCELLED = "Compression stopped.";
