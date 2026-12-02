/**
 * The library model shared by Past Papers (table exam_papers, bucket past_papers) and the
 * Resource Vault (table resources, bucket resources): vocabulary, labels, file types,
 * search patterns, storage paths and the one way a file is opened or downloaded.
 * No React in here.
 */

import { isDemoMode, supabase } from "@/lib/supabase";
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

/** Bucket limit set in migration 019 (the free plan allows 50 MB per file). */
export const MAX_FILE_MB = 25;
export const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;
export const PAGE_SIZE = 30;

export const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export { EXAM_TYPES, NOTE_CATEGORIES };

export const CATEGORY_LABEL: Record<string, string> = {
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

/** Drive-style tints for the file badge. Never used for anything but the file type. */
export const FAMILY_TINT: Record<FileFamily, { bg: string; ink: string }> = {
  pdf: { bg: "#fde8e7", ink: "#c5221f" },
  image: { bg: "#fde8e7", ink: "#c5221f" },
  doc: { bg: "#e8f0fe", ink: "#1a5ad7" },
  slides: { bg: "#fef3d6", ink: "#b06000" },
  text: { bg: "#eef0f3", ink: "#5f6368" },
  other: { bg: "#eef0f3", ink: "#5f6368" },
};

export function fileSizeError(file: File) {
  if (file.size <= MAX_FILE_BYTES) return null;
  const size = (file.size / 1024 / 1024).toFixed(1).replace(/\.0$/, "");
  return `This file is ${size} MB. The limit is ${MAX_FILE_MB} MB; try compressing the PDF first.`;
}

export function fileTypeError(kind: LibraryKind, file: File) {
  const allowed = LIBRARY[kind].mimes as readonly string[];
  if (!file.type || allowed.includes(file.type)) return null;
  return `That file type isn't accepted here. Use ${LIBRARY[kind].acceptLabel}.`;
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
export function downloadName(kind: LibraryKind, item: LibraryItem) {
  const ext = item.file_url.split("?")[0].split(".").pop()?.toLowerCase();
  const base = itemName(kind, item).replace(/[\\/:*?"<>|]+/g, " ").trim();
  return ext && ext.length <= 5 ? `${base}.${ext}` : base;
}

/**
 * Opens or saves a library file and records it in the person's recent downloads.
 * The count on the file goes up once per person (see record_download in migration 018).
 * Returns the new count, or null when the database did not answer.
 */
export async function openLibraryFile(kind: LibraryKind, item: LibraryItem, mode: "open" | "download" = "download") {
  const url =
    mode === "download" && !isDemoMode && item.file_url.includes("/storage/v1/object/public/")
      ? `${item.file_url}${item.file_url.includes("?") ? "&" : "?"}download=${encodeURIComponent(downloadName(kind, item))}`
      : item.file_url;
  // Open first, inside the click, so the browser does not treat it as a popup
  // ("noopener" would make window.open return null, so the opener is cut by hand)
  const opened = window.open(url, "_blank");
  if (opened) opened.opener = null;
  else window.location.assign(url);

  const { data, error } = await supabase.rpc("record_download", { p_kind: kind, p_id: item.id });
  if (error) return null;
  return typeof data === "number" ? data : null;
}
