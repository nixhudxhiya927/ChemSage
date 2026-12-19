/**
 * Copies pdf.js's worker and its data files (fonts, character maps, image decoders) from
 * node_modules into public/pdfjs, so the in-app viewer loads them from this site.
 * Runs on install, before `dev` and before `build`; the copy is not committed.
 */
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "node_modules", "pdfjs-dist");
const target = join(root, "public", "pdfjs");

if (!existsSync(source)) {
  console.warn("copy-pdfjs: pdfjs-dist is not installed; skipping.");
  process.exit(0);
}

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(join(source, "build", "pdf.worker.min.mjs"), join(target, "pdf.worker.min.mjs"));
for (const folder of ["cmaps", "standard_fonts", "wasm", "iccs"]) {
  if (existsSync(join(source, folder))) cpSync(join(source, folder), join(target, folder), { recursive: true });
}
console.log("copy-pdfjs: copied the pdf.js worker and data to public/pdfjs");
