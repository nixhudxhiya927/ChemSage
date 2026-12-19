/**
 * The library model shared by Past Papers (table exam_papers, bucket past_papers) and the
 * Resource Vault (table resources, bucket resources): vocabulary, labels, file types,
 * search patterns, storage paths and the one way a file is opened or downloaded.
 * No React in here.
 */

import { downloadFile, openFileInNewTab } from "@/lib/files";
import type { Course, ExamPaper, ResourceItem } from "@/lib/types";
import { EXAM_TYPES, NOTE_CATEGORIES } from "@/lib/types";

export type LibraryKind = "paper" | "note";
export type LibraryItem = ExamPaper | ResourceItem;

export const LIBRARY = {
  paper: {
    table: "exam_papers",
    bucket: "past_papers",
    href: "/papers",
    title: "Past Papers",
    noun: "paper",
    nounPlural: "papers",
    accept: ".pdf,.jpg,.jpeg,.png,.webp",
    acceptLabel: "PDF or a photo (JPG, PNG, WebP)",
    mimes: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
  },
  note: {
    table: "resources",
    bucket: "resources",
    href: "/vault",
    title: "Resource Vault",
    noun: "file",
    nounPlural: "files",
    accept: ".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.ppt,.pptx,.txt",
    acceptLabel: "PDF, Word, PowerPoint, text or an image",
    mimes: [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-powerpoint",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "text/plain",
    ],
  },
} as const;

/**
 * The per-file limit until the database answers with its own (app_limits, migration 021,
 * which admins can change). 50 MB is the most the free plan stores in one file.
 */
export const MAX_FILE_MB = 50;
export const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;
export const PAGE_SIZE = 30;

export const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export { EXAM_TYPES, NOTE_CATEGORIES };

const CATEGORY_LABEL: Record<string, string> = {
  Notes: "Notes",
  "Lab Reports": "Lab reports",
  Assignments: "Assignments",
  References: "References",
  Books: "Books",
  "Faculty Material": "Faculty material",
};

export function categoryLabel(category?: string | null) {
  if (!category) return "";
  return CATEGORY_LABEL[category] ?? category;
}

export function semesterLabel(semester?: number | string | null, short = false) {
  if (semester == null || semester === "") return "";
  return short ? `Sem ${semester}` : `Semester ${semester}`;
}

/** The semester a batch is in today. Odd semesters run July to December (matches current_semester() in SQL). */
export function currentSemester(batchYear?: number | null, on = new Date()) {
  if (!batchYear) return null;
  const value = (on.getFullYear() - batchYear) * 2 + (on.getMonth() >= 6 ? 1 : 0);
  return Math.min(10, Math.max(1, value));
}

/** "CY1020 Organic Chemistry", or just the code when the catalogue has no proper name yet. */
export function courseLabel(course?: Pick<Course, "code" | "name"> | null) {
  if (!course) return "";
  return course.name && course.name !== course.code ? `${course.code} ${course.name}` : course.code;
}

/** Normalises what someone typed as a course code: "cy 1020" becomes "CY1020". */
export function normaliseCode(value: string) {
  return value.toUpperCase().replace(/\s+/g, "");
}

export const COURSE_CODE_PATTERN = /^[A-Z]{2,4}[0-9]{3,4}[A-Z]?$/;

/* ═══ Display names ═════════════════════════════════════════════════════════ */

/** "CY1020 End Sem 2025" */
export function paperName(paper: Pick<ExamPaper, "course_code" | "title" | "exam_type" | "year">) {
  return `${paper.course_code || paper.title} ${paper.exam_type} ${paper.year}`;
}

export function itemName(kind: LibraryKind, item: LibraryItem) {
  return kind === "paper" ? paperName(item as ExamPaper) : (item as ResourceItem).title;
}

export function downloadsLabel(count: number) {
  if (!count) return "No downloads yet";
  return `${count} ${count === 1 ? "download" : "downloads"}`;
}

export function countLabel(count: number, kind: LibraryKind) {
  const spec = LIBRARY[kind];
  return `${count.toLocaleString("en-IN")} ${count === 1 ? spec.noun : spec.nounPlural}`;
}

/* ═══ File types ════════════════════════════════════════════════════════════ */

export type FileFamily = "pdf" | "image" | "doc" | "slides" | "text" | "other";

export function fileFamily(fileType?: string | null, url?: string | null): FileFamily {
  const type = (fileType ?? "").toLowerCase();
  const ext = (url ?? "").split("?")[0].split(".").pop()?.toLowerCase() ?? "";
  if (type.includes("pdf") || ext === "pdf") return "pdf";
  if (type.startsWith("image/") || ["jpg", "jpeg", "png", "webp", "gif"].includes(ext)) return "image";
  if (type.includes("word") || ["doc", "docx"].includes(ext)) return "doc";
  if (type.includes("presentation") || type.includes("powerpoint") || ["ppt", "pptx"].includes(ext)) return "slides";
  if (type.startsWith("text/") || ext === "txt") return "text";
  return "other";
}

export const FAMILY_LABEL: Record<FileFamily, string> = {
  pdf: "PDF",
  image: "Image",
  doc: "Word",
  slides: "Slides",
  text: "Text",
  other: "File",
};

/** Tints for the file badge, from the theme so they follow light and dark. Only ever the file type. */
export const FAMILY_TINT: Record<FileFamily, { bg: string; ink: string }> = {
  pdf: { bg: "var(--pill-negative-bg)", ink: "var(--pill-negative-ink)" },
  image: { bg: "var(--pill-negative-bg)", ink: "var(--pill-negative-ink)" },
  doc: { bg: "var(--pill-accent-bg)", ink: "var(--pill-accent-ink)" },
  slides: { bg: "var(--pill-warning-bg)", ink: "var(--pill-warning-ink)" },
  text: { bg: "var(--pill-neutral-bg)", ink: "var(--pill-neutral-ink)" },
  other: { bg: "var(--pill-neutral-bg)", ink: "var(--pill-neutral-ink)" },
};

const MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
};

/** The content type a file is stored under: the browser's when it knows one, else by extension. */
export function mimeOf(file: File): string | null {
  if (file.type) return file.type === "image/jpg" ? "image/jpeg" : file.type;
  return MIME_BY_EXT[file.name.split(".").pop()?.toLowerCase() ?? ""] ?? null;
}

export function fileTypeError(kind: LibraryKind, file: File) {
  if (!file.size) return "That file is empty. Choose another.";
  const type = mimeOf(file);
  if (type && (LIBRARY[kind].mimes as readonly string[]).includes(type)) return null;
  return `That file type isn't accepted here. Use ${LIBRARY[kind].acceptLabel}.`;
}

/** The first bytes every file of a type starts with. */
const SIGNATURES: Record<string, (bytes: Uint8Array) => boolean> = {
  // A PDF's "%PDF-" may sit a little way in, after junk some tools write first
  "application/pdf": (bytes) => {
    for (let i = 0; i + 4 < bytes.length; i++) if (bytes[i] === 0x25 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x44 && bytes[i + 3] === 0x46 && bytes[i + 4] === 0x2d) return true;
    return false;
  },
  "image/jpeg": (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  "image/png": (bytes) => bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47,
  "image/webp": (bytes) => bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50,
};
const ZIP = (bytes: Uint8Array) => bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05) && (bytes[3] === 0x04 || bytes[3] === 0x06);
const OLE = (bytes: Uint8Array) => bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
SIGNATURES[MIME_BY_EXT.docx] = ZIP;
SIGNATURES[MIME_BY_EXT.pptx] = ZIP;
SIGNATURES[MIME_BY_EXT.doc] = OLE;
SIGNATURES[MIME_BY_EXT.ppt] = OLE;
SIGNATURES["text/plain"] = (bytes) => !bytes.includes(0);

/**
 * Whether the file's first bytes match what its type says: a renamed or damaged file is
 * caught before it is uploaded, not when someone tries to open it. Null when it looks right.
 */
export async function fileContentError(file: File): Promise<string | null> {
  const check = SIGNATURES[mimeOf(file) ?? ""];
  if (!check) return null;
  try {
    const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
    if (check(head)) return null;
  } catch {
    return "That file couldn't be read. It may have moved or be open in another program.";
  }
  return `This doesn't look like a real ${FAMILY_LABEL[fileFamily(mimeOf(file), file.name)]} file: it may be damaged, or renamed from another type.`;
}

/** "Quiz 1 notes.pdf" → "Quiz 1 notes" */
export function titleFromFileName(name: string) {
  return name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
}

/* ═══ Search ════════════════════════════════════════════════════════════════ */

/**
 * An ilike pattern for the generated `search` columns. Characters PostgREST reads as
 * syntax inside or() filters are dropped, and words may appear in any order between.
 */
export function searchPattern(text: string) {
  const words = text
    .toLowerCase()
    .replace(/[%_,()*:"'\\]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6);
  return `%${words.join("%")}%`;
}

/* ═══ Storage ═══════════════════════════════════════════════════════════════ */

/** The bucket and object path behind a public storage URL, for removing the file. */
export function storageLocation(fileUrl: string): { bucket: string; path: string } | null {
  const match = fileUrl.match(/\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/);
  if (!match) return null;
  return { bucket: match[1], path: decodeURIComponent(match[2].split("?")[0]) };
}

/** A tidy download name: "CY1020 End Sem 2025.pdf" */
/**
 * Saves a library file (or opens it in a new tab) and records it in the person's recent
 * downloads. Goes through the fair-use limits; problems show as toasts. The count on the
 * file goes up once per person. Returns the new count, or null.
 */
export async function openLibraryFile(kind: LibraryKind, item: LibraryItem, mode: "open" | "download" = "download") {
  if (mode === "open") {
    await openFileInNewTab(kind, item.id, item.file_url);
    return null;
  }
  return downloadFile(kind, item.id, item.file_url);
}
