/**
 * Vault model: locations, sorting, sizes, folder trees and the small helpers every part of
 * the Resource Vault shares. No React in here.
 */

import {
  File as FileIcon,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileType2,
  FileVideo,
  Presentation,
  type LucideIcon,
} from "lucide-react";
import type { Folder, ResourceItem } from "@/lib/types";
import { categoryLabel, courseShort } from "@/lib/labels";
import { clockTime, timeAgo, timeShort } from "@/lib/utils";

/* ═══ Limits ═════════════════════════════════════════════════════════════════ */

export const MAX_FILE_MB = 50;
export const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;
/** Workspace-wide storage allowance shown under the folder rail. */
export const STORAGE_LIMIT = 10 * 1024 * 1024 * 1024;
export const STORAGE_LIMIT_LABEL = "10 GB";
export const PAGE_SIZE = 50;

/* ═══ Vocabulary ═════════════════════════════════════════════════════════════ */

/** Stored category values, in the order the type filter lists them. */
export const CATEGORIES = ["Notes", "Lab Reports", "References", "Assignments", "Books", "Faculty Material"] as const;
export type Category = (typeof CATEGORIES)[number];
export type TypeFilter = "all" | Category;

export const TYPE_OPTIONS: Array<{ value: TypeFilter; label: string }> = [
  { value: "all", label: "All types" },
  ...CATEGORIES.map((value) => ({ value, label: categoryLabel(value) })),
];

export const SEMESTERS = ["1", "2", "3", "4", "5", "6", "7", "8"] as const;

export const SUBJECTS = [
  "Organic Chemistry",
  "Inorganic Chemistry",
  "Physical Chemistry",
  "Analytical Chemistry",
  "Biochemistry",
  "Spectroscopy",
  "Quantum Chemistry",
  "Chemical Kinetics",
] as const;

/** Known course codes, offered as suggestions in the upload and edit forms. */
export const COURSE_CODES = ["CY1010", "CY1020", "CY1021", "CY1030", "CY1031", "CY2010", "CY2020", "MA1102"] as const;

/* ═══ Views and sorting ══════════════════════════════════════════════════════ */

export type ViewMode = "details" | "list" | "tiles" | "icons";
export const VIEW_MODES: ViewMode[] = ["details", "list", "tiles", "icons"];
export const VIEW_LABEL: Record<ViewMode, string> = { details: "Details", list: "List", tiles: "Tiles", icons: "Icons" };

export type SortKey = "created" | "updated" | "title" | "downloads" | "size" | "uploader";
export type SortDir = "asc" | "desc";
export interface Sort {
  key: SortKey;
  dir: SortDir;
}

/** The sort select's presets; the first four are the plan's, the last two keep the older options. */
export const SORT_PRESETS: Array<{ id: string; label: string; sort: Sort }> = [
  { id: "newest", label: "Newest", sort: { key: "created", dir: "desc" } },
  { id: "name", label: "Name", sort: { key: "title", dir: "asc" } },
  { id: "downloads", label: "Most downloaded", sort: { key: "downloads", dir: "desc" } },
  { id: "size", label: "Size", sort: { key: "size", dir: "desc" } },
  { id: "oldest", label: "Oldest", sort: { key: "created", dir: "asc" } },
  { id: "updated", label: "Recently updated", sort: { key: "updated", dir: "desc" } },
];

const SORT_WORDS: Record<SortKey, Record<SortDir, string>> = {
  created: { desc: "Newest", asc: "Oldest" },
  updated: { desc: "Recently updated", asc: "Least recently updated" },
  title: { asc: "Name", desc: "Name, Z to A" },
  downloads: { desc: "Most downloaded", asc: "Fewest downloads" },
  size: { desc: "Size", asc: "Smallest first" },
  uploader: { asc: "Uploader", desc: "Uploader, Z to A" },
};

export const sortId = (sort: Sort) => `${sort.key}-${sort.dir}`;
export const sortLabel = (sort: Sort) => SORT_WORDS[sort.key][sort.dir];

export function sortFromParam(value: string | null): Sort | null {
  if (!value) return null;
  const preset = SORT_PRESETS.find((option) => option.id === value);
  return preset ? preset.sort : null;
}

export function presetIdOf(sort: Sort) {
  return SORT_PRESETS.find((option) => option.sort.key === sort.key && option.sort.dir === sort.dir)?.id ?? null;
}

/** The column the server orders by (uploader names live in another table, so they sort here). */
export function serverOrder(sort: Sort): { column: string; ascending: boolean } {
  switch (sort.key) {
    case "updated":
      return { column: "updated_at", ascending: sort.dir === "asc" };
    case "title":
      return { column: "title", ascending: sort.dir === "asc" };
    case "downloads":
      return { column: "download_count", ascending: sort.dir === "asc" };
    case "size":
      return { column: "file_size", ascending: sort.dir === "asc" };
    case "created":
      return { column: "created_at", ascending: sort.dir === "asc" };
    default:
      return { column: "created_at", ascending: false };
  }
}

const modifiedOf = (file: ResourceItem) => file.updated_at || file.created_at;

export function compareFiles(sort: Sort) {
  const sign = sort.dir === "asc" ? 1 : -1;
  return (a: ResourceItem, b: ResourceItem) => {
    let result = 0;
    switch (sort.key) {
      case "created":
        result = a.created_at.localeCompare(b.created_at);
        break;
      case "updated":
        result = modifiedOf(a).localeCompare(modifiedOf(b));
        break;
      case "title":
        result = a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true });
        break;
      case "downloads":
        result = (a.download_count ?? 0) - (b.download_count ?? 0);
        break;
      case "size":
        result = (a.file_size ?? 0) - (b.file_size ?? 0);
        break;
      case "uploader":
        result = (a.author?.name ?? "").localeCompare(b.author?.name ?? "", undefined, { sensitivity: "base" });
        break;
    }
    if (result === 0) result = a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true }) * sign;
    return result * sign;
  };
}

/** The header cells that sort, and the direction a first click picks. */
export const COLUMN_SORT: Partial<Record<"name" | "uploader" | "modified" | "size" | "downloads", { key: SortKey; first: SortDir }>> = {
  name: { key: "title", first: "asc" },
  uploader: { key: "uploader", first: "asc" },
  modified: { key: "updated", first: "desc" },
  size: { key: "size", first: "desc" },
  downloads: { key: "downloads", first: "desc" },
};

/* ═══ Rows ═══════════════════════════════════════════════════════════════════ */

export type VaultFolder = Folder & { creator?: { name: string } | null };

/** A file as the folder counts, storage meter, finding and suggestions need it (every active file). */
export interface SummaryFile {
  id: string;
  title: string;
  course_code?: string | null;
  subject?: string | null;
  category?: string | null;
  folder_id?: string | null;
  semester?: string | null;
  file_size?: number | null;
  download_count?: number | null;
  uploaded_by: string;
  created_at: string;
  uploader?: { name: string } | null;
}

type RawResource = ResourceItem & { uploader?: { name?: string | null } | null };

/** Raw rows carry the uploader as an embedded relation; the views read `author`. */
export function toResource(row: RawResource): ResourceItem {
  const { uploader, ...rest } = row;
  return { ...rest, author: { id: row.uploaded_by, name: uploader?.name ?? "" } };
}

export const RESOURCE_COLUMNS = "*, uploader:profiles!uploaded_by(name)";
export const SUMMARY_COLUMNS =
  "id, title, course_code, subject, category, folder_id, semester, file_size, download_count, uploaded_by, created_at, uploader:profiles!uploaded_by(name)";

/* ═══ Sizes, versions and times ══════════════════════════════════════════════ */

const KB = 1024;
const MB = 1024 * 1024;
const GB = 1024 * MB;

/** "2.4" + "MB", "0.9" + "MB", "40" + "KB": the figure and its unit apart, so the unit can sit smaller. */
export function sizeParts(bytes?: number | null): { value: string; unit: string } | null {
  if (!bytes || bytes <= 0) return null;
  if (bytes >= GB) return { value: (bytes / GB).toFixed(1), unit: "GB" };
  if (bytes >= 0.1 * MB) return { value: (bytes / MB).toFixed(1), unit: "MB" };
  return { value: String(Math.max(1, Math.round(bytes / KB))), unit: "KB" };
}

export function sizeText(bytes?: number | null) {
  const parts = sizeParts(bytes);
  return parts ? `${parts.value} ${parts.unit}` : "";
}

/** "62 MB" for the over-the-limit message: whole megabytes once a file is that big. */
export function megabytes(bytes: number) {
  const mb = bytes / MB;
  return `${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB`;
}

/** Versions are stored as "1.2" (newer rows) or "v1.0" (older uploads); screens print "1.2". */
export function versionLabel(version?: string | null) {
  const value = (version ?? "").trim().replace(/^v/i, "");
  return value || "1.0";
}

export function nextVersion(version?: string | null) {
  const match = versionLabel(version).match(/^(\d+)\.(\d+)$/);
  if (!match) return "1.1";
  return `${match[1]}.${Number(match[2]) + 1}`;
}

/** Today's events print their clock time ("9:52"); older ones "Yesterday", a weekday or "27 Nov". */
export function stamp(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return clockTime(date);
  return timeShort(date);
}

/** "50 min ago", "yesterday", "on Saturday", "on 23 Nov": a relative time that reads mid-sentence. */
export function whenPhrase(value?: string | null) {
  const text = timeAgo(value);
  if (!text) return "";
  if (text === "Just now") return "just now";
  if (text === "Yesterday") return "yesterday";
  if (/ ago$/.test(text)) return text;
  return `on ${text}`;
}

export const firstName = (name?: string | null) => (name ?? "").trim().split(/\s+/)[0] ?? "";

/** The course line under a title: "CY1020 Organic", else the subject. */
export const courseLine = (file: { course_code?: string | null; subject?: string | null }) =>
  courseShort(file.course_code) || file.subject || "";

/* ═══ Glyphs ═════════════════════════════════════════════════════════════════ */

export type GlyphKind = "image" | "pdf" | "sheet" | "slides" | "doc" | "archive" | "video" | "audio" | "code" | "file";

/** The glyph a file type takes; the views look the icon up in GLYPH_ICONS. */
export function glyphKind(type?: string | null): GlyphKind {
  const t = (type ?? "").toLowerCase();
  if (t.startsWith("image/")) return "image";
  if (t.includes("pdf")) return "pdf";
  if (t.includes("spreadsheet") || t.includes("excel") || t.includes("csv")) return "sheet";
  if (t.includes("presentation") || t.includes("powerpoint")) return "slides";
  if (t.includes("document") || t.includes("word") || t.startsWith("text/")) return "doc";
  if (t.includes("zip") || t.includes("tar") || t.includes("rar") || t.includes("archive")) return "archive";
  if (t.startsWith("video/")) return "video";
  if (t.startsWith("audio/")) return "audio";
  if (t.includes("javascript") || t.includes("json") || t.includes("html") || t.includes("css")) return "code";
  return t ? "doc" : "file";
}

export const GLYPH_ICONS: Record<GlyphKind, LucideIcon> = {
  image: FileImage,
  pdf: FileType2,
  sheet: FileSpreadsheet,
  slides: Presentation,
  doc: FileText,
  archive: FileArchive,
  video: FileVideo,
  audio: FileAudio,
  code: FileCode,
  file: FileIcon,
};

/* ═══ Locations ══════════════════════════════════════════════════════════════ */

export type Location =
  | { kind: "root" }
  | { kind: "starred" }
  | { kind: "semester"; semester: string }
  | { kind: "folder"; id: string };

export const ROOT: Location = { kind: "root" };

export function locationKey(location: Location) {
  switch (location.kind) {
    case "root":
      return "root";
    case "starred":
      return "starred";
    case "semester":
      return `sem:${location.semester}`;
    case "folder":
      return `folder:${location.id}`;
  }
}

export function locationFromKey(key: string): Location {
  if (key === "starred") return { kind: "starred" };
  if (key.startsWith("sem:")) return { kind: "semester", semester: key.slice(4) };
  if (key.startsWith("folder:")) return { kind: "folder", id: key.slice(7) };
  return ROOT;
}

export const sameLocation = (a: Location, b: Location) => locationKey(a) === locationKey(b);

/** Custom top-level folders ("Lab Manuals") have no semester; semester folders live under "Semester 2". */
export const isTopCustom = (folder: VaultFolder) => folder.parent_id === null && !folder.semester;
export const isTopSemester = (folder: VaultFolder) => folder.parent_id === null && Boolean(folder.semester);

export function folderById(folders: VaultFolder[], id?: string | null) {
  return id ? folders.find((folder) => folder.id === id) ?? null : null;
}

/** The chain from the top-level folder down to (and including) this one. */
export function folderPath(folders: VaultFolder[], id: string) {
  const path: VaultFolder[] = [];
  const seen = new Set<string>();
  let current = folderById(folders, id);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current);
    current = folderById(folders, current.parent_id);
  }
  return path;
}

/** Every folder below this one (not including it). */
export function descendantIds(folders: VaultFolder[], id: string) {
  const out = new Set<string>();
  const walk = (parent: string) => {
    for (const folder of folders) {
      if (folder.parent_id === parent && !out.has(folder.id)) {
        out.add(folder.id);
        walk(folder.id);
      }
    }
  };
  walk(id);
  return out;
}

/** The folders shown in a location, before any search. */
export function foldersIn(folders: VaultFolder[], location: Location) {
  switch (location.kind) {
    case "root":
      return folders.filter(isTopCustom);
    case "semester":
      return folders.filter((folder) => isTopSemester(folder) && folder.semester === location.semester);
    case "folder":
      return folders.filter((folder) => folder.parent_id === location.id);
    default:
      return [];
  }
}

export interface Crumb {
  label: string;
  location: Location;
}

/** All files, then the semester (for semester folders), then each folder down to this one. */
export function crumbsFor(location: Location, folders: VaultFolder[]): Crumb[] {
  const crumbs: Crumb[] = [{ label: "All files", location: ROOT }];
  if (location.kind === "starred") crumbs.push({ label: "Starred", location });
  if (location.kind === "semester") crumbs.push({ label: `Semester ${location.semester}`, location });
  if (location.kind === "folder") {
    const path = folderPath(folders, location.id);
    const top = path[0];
    if (top?.semester) crumbs.push({ label: `Semester ${top.semester}`, location: { kind: "semester", semester: top.semester } });
    for (const folder of path) crumbs.push({ label: folder.name, location: { kind: "folder", id: folder.id } });
    if (!path.length) crumbs.push({ label: "Folder", location });
  }
  return crumbs;
}

/** The name a location goes by in sentences ("No files in Lab Manuals yet."). */
export function locationName(location: Location, folders: VaultFolder[]) {
  switch (location.kind) {
    case "root":
      return "the Vault";
    case "starred":
      return "Starred";
    case "semester":
      return `Semester ${location.semester}`;
    case "folder":
      return folderById(folders, location.id)?.name ?? "this folder";
  }
}

/** A destination's label with its parents: "Lab Manuals", "Semester 2, Organic Chemistry I". */
export function folderLabel(folders: VaultFolder[], id: string) {
  const path = folderPath(folders, id);
  const names = path.map((folder) => folder.name);
  if (path[0]?.semester) names.unshift(`Semester ${path[0].semester}`);
  return names.join(", ");
}

/** The semester a new upload or folder belongs to when it is made here. */
export function semesterOf(location: Location, folders: VaultFolder[]) {
  if (location.kind === "semester") return location.semester;
  if (location.kind === "folder") return folderPath(folders, location.id)[0]?.semester ?? "";
  return "";
}

/* ═══ URL state ══════════════════════════════════════════════════════════════ */

export interface UrlState {
  location: Location;
  sort: Sort | null;
  file: string | null;
}

/** Reads ?file=, ?view=starred, ?sort=, ?folder= and ?semester= (client only). */
export function readUrlState(): UrlState {
  if (typeof window === "undefined") return { location: ROOT, sort: null, file: null };
  const params = new URLSearchParams(window.location.search);
  let location: Location = ROOT;
  const folder = params.get("folder");
  const semester = params.get("semester");
  if (params.get("view") === "starred") location = { kind: "starred" };
  else if (folder) location = { kind: "folder", id: folder };
  else if (semester && (SEMESTERS as readonly string[]).includes(semester)) location = { kind: "semester", semester };
  return { location, sort: sortFromParam(params.get("sort")), file: params.get("file") };
}

/** Writes the view's state back to the address bar without adding history entries. */
export function writeUrlState(location: Location, sort: Sort, file: string | null) {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  for (const key of ["view", "folder", "semester", "file", "sort"]) params.delete(key);
  if (location.kind === "starred") params.set("view", "starred");
  if (location.kind === "folder") params.set("folder", location.id);
  if (location.kind === "semester") params.set("semester", location.semester);
  const preset = presetIdOf(sort);
  if (preset && preset !== "newest") params.set("sort", preset);
  if (file) params.set("file", file);
  const query = params.toString();
  const next = `${window.location.pathname}${query ? `?${query}` : ""}`;
  if (next !== `${window.location.pathname}${window.location.search}`) {
    window.history.replaceState(window.history.state, "", next);
  }
}

/** Search text made safe for a PostgREST `or()` filter: commas, brackets and quotes become wildcards. */
export function likePattern(text: string) {
  const cleaned = text.trim().replace(/[,()"'\\%*\s]+/g, "%");
  return `%${cleaned}%`;
}

/** True when a file matches the search text on its title, course, subject, tags or uploader. */
export function matchesSearch(file: ResourceItem, text: string) {
  const needle = text.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [file.title, file.course_code, courseShort(file.course_code), file.subject, file.author?.name, ...(file.tags ?? [])]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return needle.split(/\s+/).every((word) => haystack.includes(word.replace(/[,()"'\\%*]+/g, "")));
}

/** "2 files", "1 file", "1 folder" */
export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
