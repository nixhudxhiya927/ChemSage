export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

export function formatBadge(programme?: string, batchYear?: number) {
  if (!programme || !batchYear) return "—";
  return `${programme} • ${batchYear}`;
}

export function formatTime(value?: string) {
  if (!value) return "";
  const [hour, minute] = value.split(":");
  const date = new Date();
  date.setHours(Number(hour), Number(minute));
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function formatDateTime(value?: string) {
  if (!value) return "";
  return new Date(value).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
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
  return mb < 1 ? `${(bytes / 1024).toFixed(1)} KB` : `${mb.toFixed(1)} MB`;
}

export function shortDate(dateStr?: string) {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function timeAgo(dateStr?: string) {
  if (!dateStr) return "";
  const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
  return shortDate(dateStr);
}

/** Minutes since midnight for "HH:MM" or "HH:MM:SS". */
export function minutesOf(time?: string) {
  if (!time) return 0;
  const [hour, minute] = time.split(":");
  return Number(hour) * 60 + Number(minute);
}

/**
 * Human wording for a task's due date ("YYYY-MM-DD"), with a tone the UI can
 * colour: overdue and today are urgent, the next two days are a warning.
 */
export function describeDue(dueDate?: string | null): { label: string; tone: "error" | "warning" | "neutral" } {
  if (!dueDate) return { label: "No due date", tone: "neutral" };
  const [year, month, day] = dueDate.split("T")[0].split("-").map(Number);
  const due = new Date(year, month - 1, day);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((due.getTime() - today.getTime()) / 86_400_000);

  if (days < -1) return { label: `Overdue by ${-days} days`, tone: "error" };
  if (days === -1) return { label: "Overdue since yesterday", tone: "error" };
  if (days === 0) return { label: "Due today", tone: "error" };
  if (days === 1) return { label: "Due tomorrow", tone: "warning" };
  if (days <= 6) return { label: `Due ${due.toLocaleDateString(undefined, { weekday: "long" })}`, tone: days <= 2 ? "warning" : "neutral" };
  return { label: `Due ${due.toLocaleDateString(undefined, { day: "numeric", month: "short" })}`, tone: "neutral" };
}
