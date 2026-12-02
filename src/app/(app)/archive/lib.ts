/**
 * Past Papers: the row type, display names and the pure filtering, sorting and counting
 * the view runs over the rows it has loaded. Every count on the screen comes from here.
 */

import type { ExamPaper } from "@/lib/types";
import { courseName, courseShort } from "@/lib/labels";
import { shortDate, timeAgo } from "@/lib/utils";

export type PaperRow = ExamPaper & { uploader_name?: string | null };

export const EXAM_TYPES = ["End Sem", "Mid Sem", "Quiz", "Lab Exam"] as const;
export type ExamType = (typeof EXAM_TYPES)[number];

export const MB = 1024 * 1024;
export const MAX_FILE_MB = 50;
export const FILE_ACCEPT = ".pdf,.jpg,.jpeg,.png,.doc,.docx";
export const PAGE_SIZE = 1000;

export type SortKey = "course" | "downloads" | "newest";
export const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: "course", label: "Course code" },
  { value: "downloads", label: "Most downloaded" },
  { value: "newest", label: "Newest" },
];

export interface Filters {
  years: string[];
  semesters: string[];
  types: string[];
  subjects: string[];
}
export type FilterKey = keyof Filters;
export const NO_FILTERS: Filters = { years: [], semesters: [], types: [], subjects: [] };

export function activeFilterCount(filters: Filters) {
  return filters.years.length + filters.semesters.length + filters.types.length + filters.subjects.length;
}

/* ═══ Names ═════════════════════════════════════════════════════════════════ */

/** "Organic Chemistry" becomes "Organic"; the department drops the word in lists. */
export function subjectShort(subject?: string | null) {
  if (!subject) return "";
  return subject.replace(/\s+chemistry$/i, "").trim() || subject;
}

/** "CY1020 Organic", or the subject when the paper has no course code. */
export function paperCourse(paper: PaperRow) {
  return paper.course_code ? courseShort(paper.course_code) : paper.subject;
}

/** "CY1020 Organic, End Sem 2025" */
export function paperTitle(paper: PaperRow) {
  return `${paperCourse(paper)}, ${paper.exam_type} ${paper.year}`;
}

/** "CY1020 End Sem 2025", for toasts and the finding. */
export function paperShortName(paper: { course_code?: string | null; subject: string; exam_type: string; year: number }) {
  return `${paper.course_code || subjectShort(paper.subject)} ${paper.exam_type} ${paper.year}`;
}

/** "Semester 2" for a numbered semester; older rows store "Odd" or "Even" and print as stored. */
export function semesterLabel(semester?: string | null) {
  if (!semester) return "";
  return /^\d+$/.test(semester) ? `Semester ${semester}` : `${semester} semester`;
}

/** "1.0" from "v1.0" or "1.0" */
export function versionLabel(version?: string | null) {
  return (version || "1.0").replace(/^v/i, "");
}

/** The next minor version, keeping the row's own style ("v1.0" to "v1.1", "1.0" to "1.1"). */
export function nextVersion(version?: string | null) {
  const match = (version || "").match(/^(v?)(\d+)\.(\d+)$/i);
  if (!match) return "v1.1";
  return `${match[1]}${match[2]}.${Number(match[3]) + 1}`;
}

export function downloadsLabel(count: number) {
  return `${count} ${count === 1 ? "download" : "downloads"}`;
}

export function papersLabel(count: number) {
  return `${count} ${count === 1 ? "paper" : "papers"}`;
}

/** Line 2 of a paper row: semester, faculty, uploader and version. Missing parts are left out. */
export function paperMeta(paper: PaperRow) {
  return [
    semesterLabel(paper.semester),
    paper.faculty?.trim(),
    paper.uploader_name ? `uploaded by ${paper.uploader_name}` : "",
    `version ${versionLabel(paper.version)}`,
  ]
    .filter(Boolean)
    .join(", ");
}

/** Line 1 on a phone, beside the tile that shows the code: "Organic, End Sem 2025". */
export function paperTitleCompact(paper: PaperRow) {
  const name = paper.course_code ? courseName(paper.course_code) : paper.subject;
  return `${name}, ${paper.exam_type} ${paper.year}`;
}

/** Line 2 on a phone, the key number first: "164 downloads, Semester 2, Instructor A, Ananya Iyer". */
export function paperMetaCompact(paper: PaperRow) {
  return [downloadsLabel(paper.download_count ?? 0), semesterLabel(paper.semester), paper.faculty?.trim(), paper.uploader_name]
    .filter(Boolean)
    .join(", ");
}

/** The course code split for the tile, set like an element symbol: "CY" over "1020". */
export function tileCode(paper: PaperRow): [string, string] {
  const code = paper.course_code?.trim();
  if (code) {
    const match = code.match(/^([A-Za-z]+)\s*(\d+)$/);
    if (match) return [match[1].toUpperCase(), match[2]];
    return [code.slice(0, 4), code.slice(4, 8)];
  }
  const initials = paper.subject
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
  return [initials || "?", ""];
}

/** "This file is 62 MB. The limit is 50 MB." or null when the file fits. */
export function fileSizeError(file: File) {
  if (file.size <= MAX_FILE_MB * MB) return null;
  const size = (file.size / MB).toFixed(1).replace(/\.0$/, "");
  return `This file is ${size} MB. The limit is ${MAX_FILE_MB} MB.`;
}

/** A query as the empty state names it: a course code in capitals, anything else as typed. */
export function displayQuery(query: string) {
  const trimmed = query.trim().replace(/\s+/g, " ");
  if (/^[a-z]{2}\s?\d{4}$/i.test(trimmed)) return trimmed.replace(/\s/g, "").toUpperCase();
  return trimmed.length > 40 ? `${trimmed.slice(0, 40).trim()}...` : trimmed;
}

/* ═══ Search and filters ════════════════════════════════════════════════════ */

/** The stored semester as text; older rows may hold a number or nothing. */
const semesterOf = (paper: PaperRow) => (paper.semester == null ? "" : String(paper.semester));

const normalise = (value: string) => value.toLowerCase().replace(/,/g, " ").replace(/\s+/g, " ").trim();

/** Subject, course code or faculty contain the query, or it names the paper ("CY1020 End Sem"). */
export function matchesQuery(paper: PaperRow, query: string) {
  const needle = normalise(query);
  if (!needle) return true;
  const code = paper.course_code ?? "";
  const fields = [
    paper.subject,
    code,
    paper.faculty ?? "",
    `${code} ${paper.exam_type} ${paper.year}`,
    `${paperCourse(paper)} ${paper.exam_type} ${paper.year}`,
  ];
  return fields.some((field) => normalise(field).includes(needle));
}

/** Whether a paper passes the filters, optionally ignoring one group (for that group's counts). */
export function matchesFilters(paper: PaperRow, filters: Filters, skip?: FilterKey) {
  if (skip !== "years" && filters.years.length && !filters.years.includes(String(paper.year))) return false;
  if (skip !== "semesters" && filters.semesters.length && !filters.semesters.includes(semesterOf(paper))) return false;
  if (skip !== "types" && filters.types.length && !filters.types.includes(paper.exam_type)) return false;
  if (skip !== "subjects" && filters.subjects.length && !filters.subjects.includes(paper.subject)) return false;
  return true;
}

export interface FacetOption {
  value: string;
  label: string;
  count: number;
}

function countBy(rows: PaperRow[], key: (paper: PaperRow) => string) {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(key(row), (counts.get(key(row)) ?? 0) + 1);
  return counts;
}

/**
 * The checkbox groups. Options come from every loaded paper so a choice never disappears;
 * each count is the papers in view (search and the other groups applied) that the option keeps.
 */
export function facetGroups(all: PaperRow[], searched: PaperRow[], filters: Filters) {
  const yearCounts = countBy(searched.filter((p) => matchesFilters(p, filters, "years")), (p) => String(p.year));
  const semesterCounts = countBy(searched.filter((p) => matchesFilters(p, filters, "semesters")), semesterOf);
  const typeCounts = countBy(searched.filter((p) => matchesFilters(p, filters, "types")), (p) => p.exam_type);

  const years = [...new Set([...all.map((p) => String(p.year)), ...filters.years])].sort((a, b) => Number(b) - Number(a));
  const semesters = [...new Set([...all.map(semesterOf).filter(Boolean), ...filters.semesters])].sort((a, b) => {
    const na = Number(a);
    const nb = Number(b);
    if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
    if (Number.isFinite(na)) return -1;
    if (Number.isFinite(nb)) return 1;
    return a.localeCompare(b);
  });
  const extraTypes = [...new Set(all.map((p) => p.exam_type))].filter((type) => !(EXAM_TYPES as readonly string[]).includes(type));
  const types = [...EXAM_TYPES, ...extraTypes];

  return [
    { key: "years" as const, label: "Year", options: years.map((value) => ({ value, label: value, count: yearCounts.get(value) ?? 0 })) },
    {
      key: "semesters" as const,
      label: "Semester",
      options: semesters.map((value) => ({ value, label: semesterLabel(value), count: semesterCounts.get(value) ?? 0 })),
    },
    { key: "types" as const, label: "Exam type", options: types.map((value) => ({ value, label: value, count: typeCounts.get(value) ?? 0 })) },
  ];
}

export type FacetGroup = ReturnType<typeof facetGroups>[number];

export interface SubjectRow {
  subject: string;
  papers: number;
  downloads: number;
}

/** Downloads by subject for the papers in view (search and the other filters applied), most first. */
export function subjectRows(searched: PaperRow[], filters: Filters): SubjectRow[] {
  const bySubject = new Map<string, SubjectRow>();
  for (const paper of searched.filter((p) => matchesFilters(p, filters, "subjects"))) {
    const row = bySubject.get(paper.subject) ?? { subject: paper.subject, papers: 0, downloads: 0 };
    row.papers += 1;
    row.downloads += paper.download_count ?? 0;
    bySubject.set(paper.subject, row);
  }
  for (const subject of filters.subjects) {
    if (!bySubject.has(subject)) bySubject.set(subject, { subject, papers: 0, downloads: 0 });
  }
  return [...bySubject.values()].sort((a, b) => b.downloads - a.downloads || b.papers - a.papers || a.subject.localeCompare(b.subject));
}

/* ═══ Order ═════════════════════════════════════════════════════════════════ */

const typeRank = (type: string) => {
  const index = (EXAM_TYPES as readonly string[]).indexOf(type);
  return index === -1 ? EXAM_TYPES.length : index;
};
const time = (value?: string) => (value ? new Date(value).getTime() : 0);
/** Papers added in the same minute are one batch; within it the most downloaded leads. */
const minute = (value?: string) => Math.floor(time(value) / 60_000);

function byCourse(a: PaperRow, b: PaperRow) {
  const codeA = a.course_code?.trim();
  const codeB = b.course_code?.trim();
  if (codeA && !codeB) return -1;
  if (!codeA && codeB) return 1;
  return (
    (codeA ?? "").localeCompare(codeB ?? "", undefined, { numeric: true }) ||
    a.subject.localeCompare(b.subject) ||
    b.year - a.year ||
    typeRank(a.exam_type) - typeRank(b.exam_type) ||
    time(b.created_at) - time(a.created_at)
  );
}

export function sortPapers(rows: PaperRow[], key: SortKey) {
  const list = [...rows];
  if (key === "downloads") return list.sort((a, b) => (b.download_count ?? 0) - (a.download_count ?? 0) || byCourse(a, b));
  if (key === "newest") return list.sort((a, b) => minute(b.created_at) - minute(a.created_at) || (b.download_count ?? 0) - (a.download_count ?? 0) || byCourse(a, b));
  return list.sort(byCourse);
}

/** The three most downloaded papers in the archive. */
export function trendingPapers(rows: PaperRow[]) {
  return [...rows]
    .filter((paper) => paper.status !== "deleted")
    .sort((a, b) => (b.download_count ?? 0) - (a.download_count ?? 0) || b.year - a.year || byCourse(a, b))
    .slice(0, 3);
}

/* ═══ Finding ═══════════════════════════════════════════════════════════════ */

/** "8 min ago", "yesterday", "Monday", "5 May": when the newest paper arrived, inside a sentence. */
function addedWhen(value?: string) {
  const relative = timeAgo(value);
  if (relative === "Just now") return "just now";
  if (relative === "Yesterday") return "yesterday";
  if (/ago$/.test(relative)) return relative;
  if (/^[A-Z][a-z]+day$/.test(relative)) return relative;
  return shortDate(value);
}

/** "CY1020 End Sem 2025 was added Monday; 164 downloads so far." in 12 words or fewer. */
export function describeNewest(rows: PaperRow[]) {
  const live = rows.filter((paper) => paper.status !== "deleted");
  if (!live.length) return "Nobody has contributed a paper yet.";
  const newest = sortPapers(live, "newest")[0];
  const downloads = newest.download_count ?? 0;
  const head = `${paperShortName(newest)} was added ${addedWhen(newest.created_at)}`;
  const full = `${head}; ${downloadsLabel(downloads)} so far.`;
  return full.split(/\s+/).length <= 12 ? full : `${head}; ${downloadsLabel(downloads)}.`;
}
