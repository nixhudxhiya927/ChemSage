/**
 * The Task Board's data shapes and the words it prints, computed from the rows.
 */

import { describeDue, shortDate, weekdayName } from "@/lib/utils";
import { TASK_STATUS_LABEL } from "@/lib/labels";

export type Status = "Pending" | "In Progress" | "Completed";
export type Priority = "High" | "Medium" | "Low";

export interface TaskItem {
  id: string;
  /** Stable React key: a new card keeps the temporary id it was born with, so it never remounts */
  key: string;
  title: string;
  notes: string;
  priority: Priority;
  status: Status;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string | null;
}

export interface TaskRow {
  id: string;
  title: string;
  notes?: string | null;
  priority?: Priority | null;
  status?: Status | null;
  due_date?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export function rowToTask(row: TaskRow, key?: string): TaskItem {
  return {
    id: row.id,
    key: key ?? row.id,
    title: row.title,
    notes: row.notes || "",
    priority: row.priority || "Medium",
    status: row.status || "Pending",
    dueDate: row.due_date || null,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || null,
  };
}

export const STATUSES: Status[] = ["Pending", "In Progress", "Completed"];
export const PRIORITIES: Priority[] = ["Low", "Medium", "High"];

export const statusLabel = (status: Status) => TASK_STATUS_LABEL[status] ?? status;

export const COLUMN_EMPTY: Record<Status, string> = {
  Pending: "Nothing to do.",
  "In Progress": "Nothing in progress.",
  Completed: "Nothing done yet.",
};

const PRIORITY_RANK: Record<Priority, number> = { High: 0, Medium: 1, Low: 2 };

/** "CY1021 lab report, error analysis" is named "CY1021 lab report" in sentences and toasts. */
export function taskName(title: string) {
  return title.split(",")[0].trim() || title.trim();
}

/** A stored date ("2026-12-02") as a local day, or a timestamp as it is. */
function parseDay(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date(value);
}

function startOfDay(value: Date) {
  const day = new Date(value);
  day.setHours(0, 0, 0, 0);
  return day;
}

/** When a done task was closed: the last change, else its due date. */
function doneAt(task: TaskItem) {
  const raw = task.updatedAt ?? task.dueDate;
  return raw ? parseDay(raw) : null;
}

/** "Done today", "Done yesterday", "Done Monday", "Done 27 Nov", or just "Done". */
export function doneWhen(task: TaskItem) {
  const date = doneAt(task);
  if (!date) return "Done";
  const days = Math.round((startOfDay(new Date()).getTime() - startOfDay(date).getTime()) / 86_400_000);
  if (days < 0) return "Done";
  if (days === 0) return "Done today";
  if (days === 1) return "Done yesterday";
  if (days < 7) return `Done ${weekdayName(date)}`;
  return `Done ${shortDate(date)}`;
}

const byDue = (a: TaskItem, b: TaskItem) => {
  if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
  if (a.dueDate && !b.dueDate) return -1;
  if (!a.dueDate && b.dueDate) return 1;
  const rank = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  return rank || b.createdAt.localeCompare(a.createdAt);
};

/**
 * Order inside a column. Cards added in this visit sit at the top of To do; then the soonest
 * due, then priority. Done lists the most recently closed first.
 */
export function sortColumn(list: TaskItem[], status: Status, fresh: ReadonlySet<string>) {
  if (status === "Completed") {
    return [...list].sort((a, b) => (doneAt(b)?.getTime() ?? 0) - (doneAt(a)?.getTime() ?? 0));
  }
  return [...list].sort((a, b) => {
    const aFresh = fresh.has(a.key);
    const bFresh = fresh.has(b.key);
    if (aFresh !== bFresh) return aFresh ? -1 : 1;
    if (aFresh && bFresh) return b.createdAt.localeCompare(a.createdAt);
    return byDue(a, b);
  });
}

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** The one finding under the h1, 12 words or fewer: "2 of 6 done. CY1021 lab report is due today." */
export function boardFinding(tasks: TaskItem[]) {
  if (!tasks.length) return "No tasks yet.";
  const done = tasks.filter((task) => task.status === "Completed").length;
  const head = `${done} of ${tasks.length} done.`;
  const open = tasks.filter((task) => task.status !== "Completed");
  if (!open.length) return `${head} Nothing is open.`;
  const dated = open.filter((task) => task.dueDate).sort(byDue);
  if (!dated.length) return `${head} ${open.length} open, none with a due date.`;
  const next = dated[0];
  const label = describeDue(next.dueDate).label;
  const phrase = label.charAt(0).toLowerCase() + label.slice(1);
  const sentence = `${head} ${taskName(next.title)} is ${phrase}.`;
  return words(sentence) <= 12 ? sentence : `${head} The next task is ${phrase}.`;
}

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/* ═══ Templates for an empty board ═══════════════════════════════════════════ */

export type TemplateKey = "lab" | "problems" | "quiz";

export const TEMPLATES: Record<TemplateKey, { label: string; tasks: Array<{ title: string; notes: string; priority: Priority }> }> = {
  lab: {
    label: "Lab report",
    tasks: [
      { title: "Lab report, prelab", notes: "Aim, procedure and safety notes before the session.", priority: "High" },
      { title: "Lab report, readings", notes: "Record raw readings with units and uncertainties.", priority: "Medium" },
      { title: "Lab report, error analysis", notes: "Propagate the uncertainties and plot the residuals.", priority: "High" },
    ],
  },
  problems: {
    label: "Problem set",
    tasks: [
      { title: "Problem set, first attempt", notes: "Attempt every question before checking answers.", priority: "Medium" },
      { title: "Problem set, write up", notes: "Mark doubts to raise in the tutorial.", priority: "Medium" },
    ],
  },
  quiz: {
    label: "Quiz prep",
    tasks: [
      { title: "Quiz prep, review notes", notes: "Summarise each lecture in five lines.", priority: "High" },
      { title: "Quiz prep, past papers", notes: "Two papers under timed conditions.", priority: "Medium" },
    ],
  },
};
