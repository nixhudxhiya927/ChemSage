export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

/** "BS 2025". Empty when either part is missing (the UI then shows the grey missing mark). */
export function formatBadge(programme?: string, batchYear?: number) {
  if (!programme || !batchYear) return "";
  return `${programme} ${batchYear}`;
}

/** "HH:MM" or "HH:MM:SS" as a 24-hour time without a leading zero: "09:00" becomes "9:00". */
export function formatTime(value?: string) {
  if (!value) return "";
  const [hour, minute] = value.split(":");
  return `${Number(hour)}:${String(Number(minute)).padStart(2, "0")}`;
}

/** A date's clock time, 24-hour without a leading zero: "9:52", "14:00". */
export function clockTime(value?: string | Date | null) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** Minutes since midnight as a clock: 600 becomes "10:00". */
export function clockOfMinutes(total: number) {
  const hours = Math.floor(total / 60) % 24;
  return `${hours}:${String(Math.round(total % 60)).padStart(2, "0")}`;
}

/** "3 h 40 min", "50 min", "2 h" */
export function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

export function formatDateTime(value?: string) {
  if (!value) return "";
  return `${shortDate(value)}, ${clockTime(value)}`;
}

export function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || `group-${Date.now()}`;
}

export async function fileToText(file: File) {
  return file.text();
}

export function formatBytes(bytes?: number | null) {
  if (!bytes) return "";
  const mb = bytes / 1024 / 1024;
  // Files of 0.1 MB and up print in MB with one decimal, so a list's sizes add up to its total
  return mb < 0.1 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${mb.toFixed(1)} MB`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "27 Nov", or "27 Nov 2025" when the year differs from this one. Empty when there is no date. */
export function shortDate(dateStr?: string | Date | null) {
  if (!dateStr) return "";
  const date = dateStr instanceof Date ? dateStr : new Date(dateStr);
  const base = `${date.getDate()} ${MONTHS[date.getMonth()]}`;
  return date.getFullYear() === new Date().getFullYear() ? base : `${base} ${date.getFullYear()}`;
}

/** "Wednesday 2 December" */
export function longDate(value: Date = new Date()) {
  return `${WEEKDAYS[value.getDay()]} ${value.getDate()} ${MONTHS_LONG[value.getMonth()]}`;
}

export function weekdayName(value: Date) {
  return WEEKDAYS[value.getDay()];
}

function startOfDay(value: Date) {
  const day = new Date(value);
  day.setHours(0, 0, 0, 0);
  return day;
}

/**
 * One relative-time format everywhere: "Just now", "8 min ago", "3 h ago" (today),
 * "Yesterday", a weekday within the week, then "27 Nov".
 */
export function timeAgo(dateStr?: string | Date | null) {
  if (!dateStr) return "";
  const date = dateStr instanceof Date ? dateStr : new Date(dateStr);
  const now = new Date();
  const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (seconds < 60) return "Just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  const days = Math.round((startOfDay(now).getTime() - startOfDay(date).getTime()) / 86_400_000);
  if (days <= 0) return `${Math.floor(seconds / 3600)} h ago`;
  if (days === 1) return "Yesterday";
  if (days < 7) return WEEKDAYS[date.getDay()];
  return shortDate(date);
}

/** The same scale without "ago", for tight list slots: "8 min", "3 h", "Yesterday", "Monday", "27 Nov". */
export function timeShort(dateStr?: string | Date | null) {
  return timeAgo(dateStr).replace(/ ago$/, "");
}

/** Minutes since midnight for "HH:MM" or "HH:MM:SS". */
export function minutesOf(time?: string) {
  if (!time) return 0;
  const [hour, minute] = time.split(":");
  return Number(hour) * 60 + Number(minute);
}

/**
 * Human wording for a task's due date ("YYYY-MM-DD"), with a tone the UI can
 * colour: overdue is a failing fact (red words), today and tomorrow are a warning pill.
 */
export function describeDue(dueDate?: string | null): { label: string; tone: "error" | "warning" | "neutral" } {
  if (!dueDate) return { label: "No date", tone: "neutral" };
  const [year, month, day] = dueDate.split("T")[0].split("-").map(Number);
  const due = new Date(year, month - 1, day);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((due.getTime() - today.getTime()) / 86_400_000);

  if (days < -1) return { label: `${-days} days overdue`, tone: "error" };
  if (days === -1) return { label: "1 day overdue", tone: "error" };
  if (days === 0) return { label: "Due today", tone: "warning" };
  if (days === 1) return { label: "Due tomorrow", tone: "warning" };
  if (days <= 6) return { label: `Due ${WEEKDAYS[due.getDay()]}`, tone: "neutral" };
  return { label: `Due ${shortDate(due)}`, tone: "neutral" };
}
