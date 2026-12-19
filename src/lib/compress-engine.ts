/**
 * The compressor's working half. It runs in a background worker (compress.worker.ts) so the
 * page stays smooth, and on the page itself in a browser that can't draw off-screen. Nothing
 * is sent anywhere: the file never leaves the person's device.
 *
 *   PDF          Text, fonts and drawings are kept exactly as they are. Photos and scanned
 *                pages are scaled to the level's resolution for the page they sit on and
 *                re-encoded as JPEG; diagrams and screenshots (a few flat colours) stay
 *                lossless, because JPEG would smear them. A picture is replaced only when that
 *                saves a real amount. Then, losing nothing: repeated pictures are stored once,
 *                unpacked data is packed, thumbnails and app-private editing data are dropped,
 *                and anything no page uses is left out of the rebuilt file.
 *   Images       re-encoded as WebP (JPEG where the browser can't write WebP); screenshots
 *                and diagrams losslessly where the browser can.
 *   PPTX, DOCX   the pictures inside are scaled down and re-encoded; photos saved as PNG
 *                become JPEG. Slides, text and layout are untouched.
 *
 * Open-source libraries: pdf-lib (MIT), JSZip (MIT or GPLv3).
 */

import JSZip from "jszip";
import { PDFArray, PDFBool, PDFDict, PDFDocument, PDFInvalidObject, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream, decodePDFRawStream, type PDFObject } from "pdf-lib";
import { CANCELLED, LEVELS, extOf, isImage, isOoxml, isPdf, type EngineResult, type Level, type Progress } from "./compress-shared";

type Canvas = OffscreenCanvas | HTMLCanvasElement;
type Context = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

const OOXML = {
  pptx: { media: "ppt/media/", type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
  docx: { media: "word/media/", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
} as const;

/** Pictures past this many pixels are left alone: decoding one would exhaust a phone's memory. */
const MAX_PIXELS = 100_000_000;

function check(signal?: AbortSignal) {
  if (signal?.aborted) throw new Error(CANCELLED);
}

/* ═══ Drawing ═══════════════════════════════════════════════════════════════ */

function makeCanvas(width: number, height: number): Canvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function contextOf(canvas: Canvas): Context {
  const context = (canvas as OffscreenCanvas).getContext("2d") as Context | null;
  if (!context) throw new Error("The browser could not open a drawing surface.");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  return context;
}

function release(canvas: Canvas | null) {
  if (canvas) canvas.width = canvas.height = 0;
}

function encode(canvas: Canvas, type: string, quality?: number): Promise<Blob> {
  if ("convertToBlob" in canvas) return canvas.convertToBlob({ type, quality });
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The browser could not encode the picture."))), type, quality));
}

let webpWritable: boolean | null = null;
async function supportsWebp() {
  if (webpWritable !== null) return webpWritable;
  const canvas = makeCanvas(2, 2);
  contextOf(canvas);
  const blob = await encode(canvas, "image/webp", 0.8).catch(() => null);
  webpWritable = blob?.type === "image/webp";
  return webpWritable;
}

/** The size that fits inside `maxSide`. A trim of under a tenth isn't worth the softening. */
function fit(width: number, height: number, maxSide: number) {
  let scale = Math.min(1, maxSide / Math.max(width, height));
  if (scale >= 0.9) scale = 1;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Draws `source` at `width` × `height`. A large reduction goes down in halves, so fine detail
 * (ruled lines, small print) averages out instead of shimmering. White goes behind it when
 * the result can't hold transparency.
 */
function drawScaled(source: CanvasImageSource, fromWidth: number, fromHeight: number, width: number, height: number, opaque: boolean): Canvas {
  let current = source;
  let currentWidth = fromWidth;
  let currentHeight = fromHeight;
  let step: Canvas | null = null;
  while (currentWidth > width * 2 && currentHeight > height * 2) {
    const halfWidth = Math.ceil(currentWidth / 2);
    const halfHeight = Math.ceil(currentHeight / 2);
    const half = makeCanvas(halfWidth, halfHeight);
    contextOf(half).drawImage(current, 0, 0, halfWidth, halfHeight);
    release(step);
    step = half;
    current = half;
    currentWidth = halfWidth;
    currentHeight = halfHeight;
  }
  const canvas = makeCanvas(width, height);
  const context = contextOf(canvas);
  if (opaque) {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
  }
  context.drawImage(current, 0, 0, width, height);
  release(step);
  return canvas;
}

/**
 * Whether a picture is a diagram, a chart or a screenshot rather than a photo or a scan.
 * Those stay lossless, because JPEG puts a haze around every sharp edge. Two signs, read
 * from the picture's own pixels: one or two exact colours fill most of it (a photo's paper
 * or sky is never one exact colour), or it uses very few colours for its size.
 */
function isFlat(counts: Map<number, number>, total: number, colors: 1 | 3) {
  if (!total) return false;
  const [first = 0, second = 0] = [...counts.values()].sort((a, b) => b - a);
  if ((first + second) / total >= 0.6) return true;
  return colors === 3 && counts.size <= total * 0.02;
}

/** Reads rows spread down the picture at full size: scaling first would blur the evidence. */
function flatSource(source: CanvasImageSource, width: number, height: number) {
  const rows = Math.min(height, 48);
  const strip = makeCanvas(width, rows);
  const context = contextOf(strip);
  context.imageSmoothingEnabled = false;
  for (let row = 0; row < rows; row++) {
    const y = Math.min(height - 1, Math.floor(((row + 0.5) * height) / rows));
    context.drawImage(source, 0, y, width, 1, 0, row, width, 1);
  }
  const data = context.getImageData(0, 0, width, rows).data;
  release(strip);
  const counts = new Map<number, number>();
  const stride = Math.max(1, Math.floor((width * rows) / 60000));
  let total = 0;
  for (let pixel = 0; pixel < width * rows; pixel += stride) {
    const key = (data[pixel * 4] << 16) | (data[pixel * 4 + 1] << 8) | data[pixel * 4 + 2];
    counts.set(key, (counts.get(key) ?? 0) + 1);
    total += 1;
  }
  return isFlat(counts, total, 3);
}

function flatSamples(samples: Uint8Array, pixels: number, colors: 1 | 3) {
  const counts = new Map<number, number>();
  const stride = Math.max(1, Math.floor(pixels / 60000));
  let total = 0;
  for (let pixel = 0; pixel < pixels; pixel += stride) {
    const at = pixel * colors;
    const key = colors === 1 ? samples[at] : (samples[at] << 16) | (samples[at + 1] << 8) | samples[at + 2];
    counts.set(key, (counts.get(key) ?? 0) + 1);
    total += 1;
  }
  return isFlat(counts, total, colors);
}

function hasTransparency(canvas: Canvas) {
  const data = contextOf(canvas).getImageData(0, 0, canvas.width, canvas.height).data;
  for (let at = 3; at < data.length; at += 4) if (data[at] < 255) return true;
  return false;
}

/* ═══ Pacing ════════════════════════════════════════════════════════════════ */

/** How many pictures to work on at once: one on a small phone, up to three elsewhere. */
function lanes() {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  if (memory <= 2) return 1;
  return Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
}

async function pool<T>(items: T[], width: number, work: (item: T) => Promise<void>) {
  let next = 0;
  const lane = async () => {
    while (next < items.length) await work(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(width, items.length) }, lane));
}

/** Holds a picture back while the ones already open fill the memory budget. */
function gate(budget: number) {
  let used = 0;
  const waiting: Array<() => void> = [];
  return {
    async enter(cost: number) {
      while (used > 0 && used + cost > budget) await new Promise<void>((resolve) => waiting.push(resolve));
      used += cost;
    },
    leave(cost: number) {
      used -= cost;
      for (const wake of waiting.splice(0)) wake();
    },
  };
}

const renamed = (name: string, ext: string) => `${name.replace(/\.[^.]+$/, "")}.${ext}`;
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const UNCHANGED = "Already about as small as it gets";

/* ═══ Images ════════════════════════════════════════════════════════════════ */

async function compressImage(file: File, level: Level, progress: Progress, signal?: AbortSignal): Promise<EngineResult> {
  const setting = LEVELS[level].image;
  progress(0.1, "Reading the picture");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This picture couldn't be read. It may be damaged; open it and save it again first.");
  }
  check(signal);
  if (bitmap.width * bitmap.height > MAX_PIXELS) {
    bitmap.close();
    throw new Error("This picture is too large to compress in a browser. Export it smaller from the app that made it.");
  }
  const webp = await supportsWebp();
  const type = webp ? "image/webp" : "image/jpeg";
  const target = fit(bitmap.width, bitmap.height, setting.side);
  const resized = target.width < bitmap.width;
  progress(0.4, resized ? `Scaling to ${target.width} × ${target.height}px` : "Re-encoding");
  const flat = webp && flatSource(bitmap, bitmap.width, bitmap.height);
  const canvas = drawScaled(bitmap, bitmap.width, bitmap.height, target.width, target.height, !webp);
  bitmap.close();
  let blob = await encode(canvas, type, setting.quality);
  let crisp = false;
  // A screenshot or diagram: a lossless copy keeps every edge, and is often the smaller one too
  if (flat) {
    check(signal);
    progress(0.75, "Keeping the edges crisp");
    const exact = await encode(canvas, "image/webp", 1).catch(() => null);
    if (exact?.type === "image/webp" && exact.size < file.size * 0.97 && exact.size <= blob.size * 1.5) {
      blob = exact;
      crisp = true;
    }
  }
  release(canvas);
  check(signal);
  progress(1, "Done");
  if (blob.size >= file.size * 0.97) return { file, method: UNCHANGED, details: ["The original is kept: re-encoding wouldn't make it smaller."], compare: null };
  const out = new File([blob], renamed(file.name, webp ? "webp" : "jpg"), { type });
  const size = `${target.width} × ${target.height}px`;
  return {
    file: out,
    method: `Re-encoded as ${webp ? "WebP" : "JPEG"}`,
    details: [resized ? `Scaled to ${size}` : `Kept at ${size}`, crisp ? "Flat colours and edges kept crisp" : `${Math.round(setting.quality * 100)}% quality`],
    compare: { kind: "image", before: file, after: out },
  };
}

/* ═══ PDF ═══════════════════════════════════════════════════════════════════ */

/** Reverses PNG row filters (PDF Predictor 10 to 15) on 8-bit samples. */
function unpredictPng(data: Uint8Array, columns: number, colors: number, rows: number) {
  const bpp = colors;
  const rowLength = columns * colors;
  const out = new Uint8Array(rowLength * rows);
  let inPos = 0;
  for (let row = 0; row < rows; row++) {
    if (inPos >= data.length) break;
    const filter = data[inPos++];
    const base = row * rowLength;
    for (let i = 0; i < rowLength; i++) {
      const raw = data[inPos++] ?? 0;
      const left = i >= bpp ? out[base + i - bpp] : 0;
      const up = row > 0 ? out[base - rowLength + i] : 0;
      const upLeft = row > 0 && i >= bpp ? out[base - rowLength + i - bpp] : 0;
      let value: number;
      switch (filter) {
        case 1:
          value = raw + left;
          break;
        case 2:
          value = raw + up;
          break;
        case 3:
          value = raw + ((left + up) >> 1);
          break;
        case 4: {
          const p = left + up - upLeft;
          const pa = Math.abs(p - left);
          const pb = Math.abs(p - up);
          const pc = Math.abs(p - upLeft);
          value = raw + (pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft);
          break;
        }
        default:
          value = raw;
      }
      out[base + i] = value & 0xff;
    }
  }
  return out;
}

function sameBytes(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

async function compressPdf(file: File, level: Level, progress: Progress, signal?: AbortSignal): Promise<EngineResult> {
  const setting = LEVELS[level].pdf;
  progress(0.02, "Reading the PDF");
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(new Uint8Array(await file.arrayBuffer()), { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
  } catch {
    throw new Error("This PDF couldn't be read here. It may be damaged; try saving it again as a PDF first.");
  }
  if (doc.isEncrypted) throw new Error("This PDF is locked (encrypted), so it can't be changed here. Print it to a new PDF first.");
  check(signal);

  const ctx = doc.context;
  const name = (value: string) => PDFName.of(value);
  const number = (value: unknown) => (value instanceof PDFNumber ? value.asNumber() : null);
  const subtypeOf = (object: PDFObject | undefined) => (object instanceof PDFStream ? object.dict.lookup(name("Subtype"))?.toString() : undefined);

  /** Components of a colour space this code can redraw (grey or RGB), else null. */
  const components = (space: unknown): 1 | 3 | null => {
    const resolved = space instanceof PDFRef ? ctx.lookup(space) : space;
    if (resolved instanceof PDFName) {
      const id = resolved.toString();
      if (id === "/DeviceGray" || id === "/CalGray" || id === "/G") return 1;
      if (id === "/DeviceRGB" || id === "/CalRGB" || id === "/RGB") return 3;
      return null;
    }
    if (resolved instanceof PDFArray && resolved.size() > 0) {
      const family = resolved.get(0)?.toString();
      if (family === "/CalGray") return 1;
      if (family === "/CalRGB") return 3;
      if (family === "/ICCBased") {
        const profile = ctx.lookup(resolved.get(1));
        const n = profile instanceof PDFStream ? number(profile.dict.lookup(name("N"))) : null;
        return n === 1 ? 1 : n === 3 ? 3 : null;
      }
    }
    return null;
  };

  // Which pages show each picture (through nested drawings too), and the largest of those pages
  const shown = new Map<string, { points: number; pages: Set<number> }>();
  let pageCount = 0;
  try {
    const pages = doc.getPages();
    pageCount = pages.length;
    pages.forEach((page, index) => {
      let points = 842;
      try {
        const size = page.getSize();
        if (size.width > 0 && size.height > 0) points = Math.max(size.width, size.height);
      } catch {
        // A page with no usable size is treated as A4.
      }
      const seen = new Set<string>();
      const walk = (resources: PDFObject | undefined) => {
        const dict = resources instanceof PDFRef ? ctx.lookup(resources) : resources;
        const xobjects = dict instanceof PDFDict ? dict.lookup(name("XObject")) : undefined;
        if (!(xobjects instanceof PDFDict)) return;
        for (const value of xobjects.values()) {
          if (!(value instanceof PDFRef) || seen.has(value.toString())) continue;
          seen.add(value.toString());
          const object = ctx.lookup(value);
          const subtype = subtypeOf(object);
          if (subtype === "/Image") {
            const entry = shown.get(value.toString()) ?? { points: 0, pages: new Set<number>() };
            entry.points = Math.max(entry.points, points);
            entry.pages.add(index + 1);
            shown.set(value.toString(), entry);
          } else if (subtype === "/Form" && object instanceof PDFStream) {
            walk(object.dict.get(name("Resources")));
          }
        }
      };
      walk(page.node.Resources());
    });
  } catch {
    throw new Error("This PDF's pages couldn't be read here. It may be damaged; try saving it again as a PDF first.");
  }

  /** The most pixels worth keeping on a picture's longest side: the level's resolution on the page it fills. */
  const capFor = (ref: PDFRef) => {
    const where = shown.get(ref.toString());
    const byPage = where ? Math.ceil(((setting.dpi ?? 150) * where.points) / 72) : setting.side;
    return Math.max(Math.round(setting.side / 2), Math.min(setting.side, byPage));
  };

  // Pictures used as transparency masks stay exactly as they are
  const masks = new Set<string>();
  const everything = ctx.enumerateIndirectObjects();
  for (const [, object] of everything) {
    if (!(object instanceof PDFStream)) continue;
    for (const key of ["SMask", "Mask"]) {
      const value = object.dict.get(name(key));
      if (value instanceof PDFRef) masks.add(value.toString());
    }
  }
  const pictures = everything.filter(([ref, object]) => object instanceof PDFRawStream && subtypeOf(object) === "/Image" && !masks.has(ref.toString()) && object.contents.length >= 12 * 1024) as Array<[PDFRef, PDFRawStream]>;

  /** The 8-bit samples of a Flate picture, or null when it is stored a way this code doesn't undo. */
  const flateSamples = (stream: PDFRawStream, width: number, height: number, colors: 1 | 3) => {
    let samples = decodePDFRawStream(stream).decode();
    let parms = stream.dict.lookup(name("DecodeParms"));
    if (parms instanceof PDFArray) parms = parms.lookup(0);
    const predictor = parms instanceof PDFDict ? (number(parms.lookup(name("Predictor"))) ?? 1) : 1;
    if (predictor >= 10 && parms instanceof PDFDict) {
      const columns = number(parms.lookup(name("Columns"))) ?? 1;
      const perPixel = number(parms.lookup(name("Colors"))) ?? 1;
      const depth = number(parms.lookup(name("BitsPerComponent"))) ?? 8;
      if (columns !== width || perPixel !== colors || depth !== 8) return null;
      samples = unpredictPng(samples, width, colors, height);
    } else if (predictor !== 1) {
      return null;
    }
    return samples.length >= width * height * colors ? samples : null;
  };

  const changed = new Set<string>();
  const memory = gate(40_000_000);
  let skipped = 0;
  let keptCrisp = 0;
  let largest = 0;
  let finished = 0;

  const recompress = async ([ref, stream]: [PDFRef, PDFRawStream]) => {
    check(signal);
    const dict = stream.dict;
    const width = number(dict.lookup(name("Width")));
    const height = number(dict.lookup(name("Height")));
    const bits = number(dict.lookup(name("BitsPerComponent")));
    const imageMask = dict.lookup(name("ImageMask"));
    const filterValue = dict.lookup(name("Filter"));
    const filters = filterValue instanceof PDFName ? [filterValue.toString()] : filterValue instanceof PDFArray ? filterValue.asArray().map((entry) => entry.toString()) : [];
    const space = dict.get(name("ColorSpace"));
    const colors = components(space);
    const special = (imageMask instanceof PDFBool && imageMask.asBoolean()) || dict.lookup(name("Mask")) instanceof PDFArray || ["Decode", "Alternates", "OPI"].some((key) => dict.has(name(key)));
    const jpeg = filters.length === 1 && filters[0] === "/DCTDecode";
    const flate = filters.length === 1 && filters[0] === "/FlateDecode" && bits === 8;
    if (!width || !height || !space || !colors || special || (!jpeg && !flate) || width * height > MAX_PIXELS) {
      skipped += 1;
      finished += 1;
      return;
    }

    const cost = width * height;
    await memory.enter(cost);
    let bitmap: ImageBitmap | null = null;
    let scratch: Canvas | null = null;
    let canvas: Canvas | null = null;
    try {
      let source: CanvasImageSource;
      let flat = false;
      if (jpeg) {
        // "none": the PDF names the colour space, so a profile inside the JPEG must not be applied twice
        bitmap = await createImageBitmap(new Blob([stream.contents as BlobPart], { type: "image/jpeg" }), { colorSpaceConversion: "none" });
        source = bitmap;
      } else {
        const samples = flateSamples(stream, width, height, colors);
        if (!samples) {
          skipped += 1;
          return;
        }
        flat = flatSamples(samples, width * height, colors);
        const pixels = new ImageData(width, height);
        for (let pixel = 0, at = 0; pixel < width * height; pixel++, at += colors) {
          const to = pixel * 4;
          pixels.data[to] = samples[at];
          pixels.data[to + 1] = samples[colors === 1 ? at : at + 1];
          pixels.data[to + 2] = samples[colors === 1 ? at : at + 2];
          pixels.data[to + 3] = 255;
        }
        scratch = makeCanvas(width, height);
        contextOf(scratch).putImageData(pixels, 0, 0);
        source = scratch;
      }
      const fromWidth = bitmap?.width ?? width;
      const fromHeight = bitmap?.height ?? height;
      const target = fit(fromWidth, fromHeight, capFor(ref));
      const scaled = target.width < fromWidth;
      if (flat && !scaled) {
        keptCrisp += 1;
        return;
      }
      canvas = drawScaled(source, fromWidth, fromHeight, target.width, target.height, true);

      const entries: Record<string, PDFObject | string | number> = { Type: "XObject", Subtype: "Image", Width: target.width, Height: target.height, BitsPerComponent: 8 };
      for (const key of ["SMask", "Mask", "Interpolate", "Intent", "OC", "StructParent"]) {
        const value = dict.get(name(key));
        if (value) entries[key] = value;
      }
      let replacement: PDFRawStream;
      if (flat) {
        // Still lossless, only smaller: the same colour space, packed with Flate
        const data = contextOf(canvas).getImageData(0, 0, target.width, target.height).data;
        const out = new Uint8Array(target.width * target.height * colors);
        for (let pixel = 0, to = 0; pixel < target.width * target.height; pixel++) {
          out[to++] = data[pixel * 4];
          if (colors === 3) {
            out[to++] = data[pixel * 4 + 1];
            out[to++] = data[pixel * 4 + 2];
          }
        }
        replacement = ctx.flateStream(out, { ...entries, ColorSpace: space });
      } else {
        const bytes = new Uint8Array(await (await encode(canvas, "image/jpeg", setting.quality)).arrayBuffer());
        // The browser writes three-channel JPEG; a colour picture keeps the space it was in
        replacement = ctx.stream(bytes, { ...entries, ColorSpace: colors === 3 ? space : "DeviceRGB", Filter: "DCTDecode" });
      }
      // Worth swapping only when it saves at least 15%
      if (replacement.contents.length < stream.contents.length * 0.85) {
        ctx.assign(ref, replacement);
        changed.add(ref.toString());
        largest = Math.max(largest, target.width, target.height);
      } else if (flat) {
        keptCrisp += 1;
      }
    } catch (error) {
      if (error instanceof Error && error.message === CANCELLED) throw error;
      skipped += 1;
    } finally {
      bitmap?.close();
      release(scratch);
      release(canvas);
      memory.leave(cost);
      finished += 1;
      progress(0.04 + (0.8 * finished) / pictures.length, `Picture ${Math.min(finished + 1, pictures.length)} of ${pictures.length}`);
    }
  };
  if (pictures.length) progress(0.04, `Picture 1 of ${pictures.length}`);
  await pool(pictures, lanes(), recompress);
  check(signal);

  // Pages that show a changed picture, so the comparison can open on one
  const changedPages = [...new Set([...changed].flatMap((key) => [...(shown.get(key)?.pages ?? [])]))].sort((a, b) => a - b);

  progress(0.86, "Tidying up");

  /* Losing nothing from here on. */

  // Page thumbnails and the private editing data some apps leave behind: no reader shows them
  let dropped = 0;
  for (const holder of [doc.catalog, ...doc.getPages().map((page) => page.node)]) {
    for (const key of ["Thumb", "PieceInfo"]) if (holder.delete(name(key))) dropped += 1;
  }

  /** Points every reference to a repeated picture at the first copy. */
  const repoint = (replace: Map<string, PDFRef>) => {
    for (const [, object] of ctx.enumerateIndirectObjects()) {
      const stack: PDFObject[] = [object];
      while (stack.length) {
        const current = stack.pop()!;
        const dict = current instanceof PDFDict ? current : current instanceof PDFStream ? current.dict : null;
        if (dict) {
          for (const [key, value] of dict.entries()) {
            const to = value instanceof PDFRef ? replace.get(value.toString()) : undefined;
            if (to) dict.set(key, to);
            else if (value instanceof PDFDict || value instanceof PDFArray) stack.push(value);
          }
        } else if (current instanceof PDFArray) {
          for (let i = 0; i < current.size(); i++) {
            const value = current.get(i);
            const to = value instanceof PDFRef ? replace.get(value.toString()) : undefined;
            if (to) current.set(i, to);
            else if (value instanceof PDFDict || value instanceof PDFArray) stack.push(value);
          }
        }
      }
    }
  };

  // The same picture stored again and again (a logo on every slide) is kept once
  let merged = 0;
  for (let pass = 0; pass < 3; pass++) {
    const groups = new Map<string, Array<[PDFRef, PDFRawStream]>>();
    for (const [ref, object] of ctx.enumerateIndirectObjects()) {
      if (!(object instanceof PDFRawStream) || object.contents.length < 2048 || subtypeOf(object) !== "/Image") continue;
      const key = `${object.contents.length} ${object.dict.toString()}`;
      const group = groups.get(key);
      if (group) group.push([ref, object]);
      else groups.set(key, [[ref, object]]);
    }
    const replace = new Map<string, PDFRef>();
    const extra: PDFRef[] = [];
    for (const group of groups.values()) {
      const firsts: Array<[PDFRef, PDFRawStream]> = [];
      for (const [ref, stream] of group) {
        const twin = firsts.find(([, other]) => sameBytes(other.contents, stream.contents));
        if (twin) {
          replace.set(ref.toString(), twin[0]);
          extra.push(ref);
        } else {
          firsts.push([ref, stream]);
        }
      }
    }
    if (!extra.length) break;
    repoint(replace);
    for (const ref of extra) ctx.delete(ref);
    merged += extra.length;
  }
  check(signal);

  // Data stored unpacked is packed (page metadata stays readable, as archives expect)
  for (const [ref, object] of ctx.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || object.contents.length < 1024) continue;
    const dict = object.dict;
    const type = dict.lookup(name("Type"))?.toString();
    if (dict.has(name("Filter")) || dict.has(name("F")) || type === "/Metadata" || type === "/XRef" || type === "/ObjStm") continue;
    const packed = ctx.flateStream(object.contents);
    if (packed.contents.length >= object.contents.length * 0.9) continue;
    for (const [key, value] of dict.entries()) {
      const id = key.toString();
      if (id !== "/Length" && id !== "/DecodeParms" && id !== "/Filter") packed.dict.set(key, value);
    }
    ctx.assign(ref, packed);
  }
  check(signal);

  // Anything the document no longer reaches is left out. Skipped when part of the file
  // couldn't be parsed: what it points at can't be known, so everything is kept.
  let unused = 0;
  const afterTidy = ctx.enumerateIndirectObjects();
  const root = ctx.trailerInfo.Root;
  if (root instanceof PDFRef && !afterTidy.some(([, object]) => object instanceof PDFInvalidObject)) {
    const live = new Set<string>();
    const stack: PDFObject[] = [root, ctx.trailerInfo.Info, ctx.trailerInfo.Encrypt, ctx.trailerInfo.ID].filter((entry): entry is PDFObject => Boolean(entry));
    while (stack.length) {
      const current = stack.pop()!;
      if (current instanceof PDFRef) {
        if (live.has(current.toString())) continue;
        live.add(current.toString());
        const target = ctx.lookup(current);
        if (target) stack.push(target);
        continue;
      }
      const dict = current instanceof PDFDict ? current : current instanceof PDFStream ? current.dict : null;
      const children = dict ? dict.values() : current instanceof PDFArray ? current.asArray() : [];
      for (const child of children) if (child instanceof PDFRef || child instanceof PDFDict || child instanceof PDFArray) stack.push(child);
    }
    for (const [ref] of afterTidy) {
      if (live.has(ref.toString())) continue;
      ctx.delete(ref);
      unused += 1;
    }
  }

  progress(0.92, "Rebuilding the PDF");
  const saved = await doc.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false });
  check(signal);
  progress(1, "Done");

  const details = ["Text, fonts and drawings untouched"];
  if (pictures.length) details.push(`${changed.size} of ${plural(pictures.length, "picture")} recompressed${largest ? `, up to ${largest}px` : ""}`);
  else details.push("No large pictures inside to recompress");
  if (keptCrisp) details.push(`${plural(keptCrisp, "diagram or screenshot", "diagrams and screenshots")} kept exactly as ${keptCrisp === 1 ? "it was" : "they were"}`);
  if (skipped) details.push(`${skipped} left as ${skipped === 1 ? "it was" : "they were"} (special colour or format)`);
  if (merged) details.push(`${plural(merged, "repeated picture")} stored once`);
  if (dropped || unused) details.push("Leftover data no page uses removed");

  if (saved.length >= file.size * 0.97) {
    return { file, method: UNCHANGED, details: [...details, "Most of this PDF is text or drawings, which are kept exactly as they are."], compare: null };
  }
  const out = new File([saved as BlobPart], file.name, { type: "application/pdf" });
  return {
    file: out,
    method: changed.size ? "Pictures recompressed, text kept sharp" : "Rebuilt without losing anything",
    details,
    compare: { kind: "pdf", before: file, after: out, pages: pageCount, changedPages },
  };
}

/* ═══ PowerPoint and Word (OOXML) ═══════════════════════════════════════════ */

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function compressOoxml(file: File, level: Level, progress: Progress, signal?: AbortSignal): Promise<EngineResult> {
  const setting = LEVELS[level].office;
  const kind = extOf(file.name) as keyof typeof OOXML;
  const spec = OOXML[kind];
  progress(0.02, "Opening the file");
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    throw new Error(`This file couldn't be opened. It may be damaged, or not a real .${kind} file.`);
  }
  const contentTypes = zip.file("[Content_Types].xml");
  if (!contentTypes) throw new Error(`This doesn't look like a real .${kind} file, so it can't be compressed here.`);
  check(signal);

  const inMedia = Object.values(zip.files).filter((entry) => !entry.dir && entry.name.startsWith(spec.media));
  const media = inMedia.filter((entry) => /\.(jpe?g|png)$/i.test(entry.name));
  const others = inMedia.filter((entry) => /\.(mp4|m4v|mov|avi|wmv|mp3|wav|m4a|gif|tiff?)$/i.test(entry.name)).length;

  const pairs: Array<{ name: string; before: Blob; after: Blob; saved: number }> = [];
  /** PNG photos that became JPEG: the old part name, and the new one */
  const moved: Array<{ from: string; to: string }> = [];
  let changed = 0;
  for (const [index, entry] of media.entries()) {
    check(signal);
    progress(0.04 + (0.8 * index) / media.length, `Picture ${index + 1} of ${media.length}`);
    const data = await entry.async("uint8array");
    if (data.length < 40 * 1024) continue;
    const png = /\.png$/i.test(entry.name);
    const beforeType = png ? "image/png" : "image/jpeg";
    let bitmap: ImageBitmap | null = null;
    let canvas: Canvas | null = null;
    try {
      bitmap = await createImageBitmap(new Blob([data as BlobPart], { type: beforeType }));
      if (bitmap.width * bitmap.height > MAX_PIXELS) continue;
      const target = fit(bitmap.width, bitmap.height, setting.side);
      const flat = png && flatSource(bitmap, bitmap.width, bitmap.height);
      canvas = drawScaled(bitmap, bitmap.width, bitmap.height, target.width, target.height, !png);
      let blob: Blob | null = null;
      let name = entry.name;
      if (png) {
        // A photo saved as PNG is many times larger than it needs to be. It becomes JPEG only
        // when nothing shows through it and it isn't a diagram, and only for a large saving.
        if (!flat && !hasTransparency(canvas)) {
          const jpeg = await encode(canvas, "image/jpeg", setting.quality);
          if (jpeg.size < data.length * 0.6) {
            blob = jpeg;
            const base = entry.name.replace(/\.png$/i, "");
            name = `${base}.jpeg`;
            for (let n = 2; zip.file(name); n++) name = `${base}-${n}.jpeg`;
          }
        }
        blob ??= await encode(canvas, "image/png");
      } else {
        blob = await encode(canvas, "image/jpeg", setting.quality);
      }
      if (blob.size >= data.length * 0.9) continue;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (name !== entry.name) {
        zip.remove(entry.name);
        moved.push({ from: entry.name, to: name });
      }
      zip.file(name, bytes);
      changed += 1;
      pairs.push({ name: entry.name.split("/").pop() ?? entry.name, before: new Blob([data as BlobPart], { type: beforeType }), after: blob, saved: data.length - blob.size });
    } catch {
      // A picture the browser can't decode stays as it was.
    } finally {
      bitmap?.close();
      release(canvas);
    }
  }
  check(signal);

  // A picture that changed type has a new part name: every relationship that pointed at the
  // old one is pointed at the new one, and the package is told what a .jpeg is.
  if (moved.length) {
    for (const rels of Object.values(zip.files).filter((entry) => !entry.dir && entry.name.endsWith(".rels"))) {
      const xml = await rels.async("string");
      let next = xml;
      for (const { from, to } of moved) {
        const oldName = from.split("/").pop()!;
        const newName = to.split("/").pop()!;
        next = next.replace(new RegExp(`(Target="(?:[^"]*/)?media/)${escapeRegExp(oldName)}(")`, "g"), `$1${newName}$2`);
      }
      if (next !== xml) zip.file(rels.name, next);
    }
    const types = await contentTypes.async("string");
    if (!/<Default\b[^>]*\bExtension="jpeg"/i.test(types)) {
      zip.file("[Content_Types].xml", types.replace(/(<Types\b[^>]*>)/, `$1<Default Extension="jpeg" ContentType="image/jpeg"/>`));
    }
  }

  progress(0.88, "Packing the file");
  const packed = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 9 }, mimeType: spec.type }, (state) => progress(0.88 + (0.11 * state.percent) / 100, "Packing the file"));
  check(signal);
  progress(1, "Done");

  const details = [kind === "pptx" ? "Slides, text and layout untouched" : "Text and layout untouched"];
  details.push(media.length ? `${changed} of ${plural(media.length, "picture")} recompressed, none wider than ${setting.side}px` : "No pictures inside to shrink");
  if (moved.length) details.push(`${plural(moved.length, "photo")} saved as PNG stored as JPEG`);
  if (others) details.push(`${plural(others, "video or other media file", "videos and other media files")} left as ${others === 1 ? "it was" : "they were"}`);
  if (packed.size >= file.size * 0.97) return { file, method: UNCHANGED, details, compare: null };
  const out = new File([packed], file.name, { type: spec.type });
  pairs.sort((a, b) => b.saved - a.saved);
  return {
    file: out,
    method: "Pictures inside scaled down",
    details,
    compare: pairs.length ? { kind: "pictures", pairs: pairs.slice(0, 8).map(({ name, before, after }) => ({ name, before, after })) } : null,
  };
}

/** Compresses `file` at `level`. The caller has already checked that this kind of file is taken. */
export function run(file: File, level: Level, progress: Progress, signal?: AbortSignal): Promise<EngineResult> {
  if (isPdf(file)) return compressPdf(file, level, progress, signal);
  if (isImage(file)) return compressImage(file, level, progress, signal);
  if (isOoxml(file)) return compressOoxml(file, level, progress, signal);
  return Promise.reject(new Error("This kind of file can't be compressed here."));
}
