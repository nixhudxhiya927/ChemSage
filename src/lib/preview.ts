/**
 * The small preview image stored next to each upload (preview_url): an image scaled to
 * 1400px, or a PDF's first page at 900px. Made in the browser at upload, so opening a file
 * shows something at once without downloading the original. Returns null when there is
 * nothing to show (Word, PowerPoint, text) or the browser can't draw it.
 */

import { PDF_OPTIONS, loadPdfjs } from "@/lib/pdf";

function toBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((webp) => {
    if (webp && webp.type === "image/webp") return resolve(webp);
    canvas.toBlob((jpeg) => resolve(jpeg), "image/jpeg", 0.62);
  }, "image/webp", 0.62));
}

function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

export async function makePreview(file: File): Promise<Blob | null> {
  try {
    if (/^image\/(jpeg|png|webp)$/.test(file.type)) {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
      const { canvas, context } = canvasOf(bitmap.width * scale, bitmap.height * scale);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const blob = await toBlob(canvas);
      // Small originals need no separate preview
      return blob && blob.size < file.size * 0.8 ? blob : null;
    }
    if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
      const pdfjs = await loadPdfjs();
      const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), ...PDF_OPTIONS }).promise;
      try {
        const page = await doc.getPage(1);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: 900 / base.width });
        const { canvas } = canvasOf(viewport.width, viewport.height);
        await page.render({ canvas, viewport }).promise;
        return await toBlob(canvas);
      } finally {
        await doc.destroy();
      }
    }
  } catch {
    // No preview is fine: the viewer falls back to the original.
  }
  return null;
}
