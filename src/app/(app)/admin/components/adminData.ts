"use client";

import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { supabase } from "@/lib/supabase";
import type { AdminAuditLog, AdminStats, Course, Profile, RegisteredRollNo } from "@/lib/types";
import { clockTime, shortDate, weekdayName } from "@/lib/utils";

/* ═══ Tabs ════════════════════════════════════════════════════════════════════
 * Each admin area is its own view through ?tab=. Overview is the bare /admin.
 */

export type AdminTab = "overview" | "approvals" | "users" | "content" | "courses" | "system" | "audit";

export const ADMIN_TABS: Array<{ value: AdminTab; label: string }> = [
  { value: "overview", label: "Overview" },
  { value: "approvals", label: "Approvals" },
  { value: "users", label: "Users" },
  { value: "content", label: "Content" },
  { value: "courses", label: "Courses" },
  { value: "system", label: "System" },
  { value: "audit", label: "Audit log" },
];

export function parseTab(value: string | null): AdminTab {
  // Older links: the moderation tab is now Content
  if (value === "moderation") return "content";
  return ADMIN_TABS.some((tab) => tab.value === value) ? (value as AdminTab) : "overview";
}

export function tabHref(tab: AdminTab) {
  return tab === "overview" ? "/admin" : `/admin?tab=${tab}`;
}

/* ═══ One block's data ════════════════════════════════════════════════════════
 * Each source loads, fails and retries on its own. A failed reload keeps the rows that
 * loaded before, so a block shows its old values with the error line above them.
 */

export interface Source<T> {
  data: T | null;
  error: boolean;
  loading: boolean;
  /** When the data last loaded, for "Last updated 10:30" */
  updatedAt: Date | null;
  retry: () => void;
  /** Changes the loaded rows in place (an approval, a rename, a delete) */
  set: Dispatch<SetStateAction<T>>;
}

export function useSource<T>(enabled: boolean, load: () => Promise<T>): Source<T> {
  const [state, setState] = useState<{ data: T | null; error: boolean; loading: boolean; updatedAt: Date | null }>({
    data: null,
    error: false,
    loading: true,
    updatedAt: null,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    load().then(
      (data) => {
        if (alive) setState({ data, error: false, loading: false, updatedAt: new Date() });
      },
      () => {
        if (alive) setState((current) => ({ ...current, error: true, loading: false }));
      },
    );
    return () => {
      alive = false;
    };
  }, [enabled, load, attempt]);

  const retry = useCallback(() => {
    setState((current) => ({ ...current, error: false, loading: true }));
    setAttempt((n) => n + 1);
  }, []);

  const set = useCallback<Dispatch<SetStateAction<T>>>((action) => {
    setState((current) =>
      current.data == null
        ? current
        : { ...current, data: typeof action === "function" ? (action as (previous: T) => T)(current.data) : action },
    );
  }, []);

  return { ...state, retry, set };
}

/** The parts of a source that do not depend on its rows: enough to draw a loading or error state. */
export type SourceStatus = Pick<Source<unknown>, "error" | "loading" | "updatedAt" | "retry">;

/** "Last updated 10:30", for an error line; empty when the block never loaded. */
export function lastUpdated(source: { updatedAt: Date | null }) {
  return source.updatedAt ? clockTime(source.updatedAt) : undefined;
}

/* ═══ Loaders ═════════════════════════════════════════════════════════════════ */

type Answer = { data: unknown; error: { message: string } | null };

export async function rowsOf<T>(query: PromiseLike<Answer>): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? (data as T[]) : [];
}

export const loadStats = async (): Promise<AdminStats | null> => {
  const { data, error } = await supabase.rpc("get_admin_stats");
  if (error) throw new Error(error.message);
  return (data as AdminStats | null) ?? null;
};
export const loadProfiles = () => rowsOf<Profile>(supabase.from("profiles").select("*").order("name").limit(5000));
/** The department list: the roll numbers that may hold an account. */
export const loadRegistry = () => rowsOf<RegisteredRollNo>(supabase.from("registered_rollnos").select("*").limit(5000));
export const loadAudit = () =>
  rowsOf<AdminAuditLog>(
    supabase.from("admin_audit_logs").select("*, admin:admin_id(id, name, roll_no)").order("created_at", { ascending: false }).limit(300),
  );

/** A course with how many papers and notes file under it. */
export type CourseRow = Course & { exam_papers?: Array<{ count: number }> | null; resources?: Array<{ count: number }> | null };

export const loadCourses = () =>
  rowsOf<CourseRow>(supabase.from("courses").select("*, exam_papers(count), resources(count)").order("code").limit(2000));

export function usage(course: CourseRow) {
  const papers = Number(course.exam_papers?.[0]?.count ?? 0);
  const notes = Number(course.resources?.[0]?.count ?? 0);
  return { papers, notes, total: papers + notes };
}

/* ═══ Shared shapes ═══════════════════════════════════════════════════════════ */

export type LogAction = (actionType: string, targetType: string, targetId?: string, details?: Record<string, unknown>) => Promise<void>;

export type ApproveFn = (people: Profile[]) => Promise<void>;
export type RejectFn = (person: Profile) => void;

/* ═══ Words and figures ═══════════════════════════════════════════════════════ */

const integer = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** "1,779" */
export function int(value: number) {
  return integer.format(value);
}

export function plural(count: number, one: string, many = `${one}s`) {
  return `${int(count)} ${count === 1 ? one : many}`;
}

const MB = 1024 * 1024;
const GB = 1024 * MB;

/** Supabase free plan: 1 GB of file storage and a 500 MB database. */
export const STORAGE_LIMIT = 1 * GB;
export const STORAGE_LIMIT_LABEL = "1 GB";
export const DATABASE_LIMIT = 500 * MB;
export const DATABASE_LIMIT_LABEL = "500 MB";

/** "25.7 MB", "640 KB", "1.2 GB"; a real zero prints "0 MB". */
export function sizeText(bytes?: number | null) {
  const value = Number(bytes) || 0;
  if (value <= 0) return "0 MB";
  if (value >= GB) return `${(value / GB).toFixed(2)} GB`;
  if (value < MB) return `${Math.max(1, Math.round(value / 1024))} KB`;
  return `${(value / MB).toFixed(1)} MB`;
}

function startOfDay(value: Date) {
  const day = new Date(value);
  day.setHours(0, 0, 0, 0);
  return day;
}

export function daysAgo(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  return Math.round((startOfDay(new Date()).getTime() - startOfDay(date).getTime()) / 86_400_000);
}

/** When someone started waiting, for a sentence: "1:42" today, "yesterday", "Monday", "27 Nov". */
export function sinceWhen(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const days = daysAgo(date);
  if (days <= 0) return clockTime(date);
  if (days === 1) return "yesterday";
  if (days < 7) return weekdayName(date);
  return shortDate(date);
}

/** Newest request first: the order the approvals table and the finding use. */
export function waitingOf(profiles: Profile[]) {
  return profiles
    .filter((person) => person.status === "pending")
    .sort((a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime());
}

/** "BS 2025" */
export function cohort(person: Pick<Profile, "programme" | "batch_year">) {
  return [person.programme, person.batch_year].filter(Boolean).join(" ");
}

/* ═══ Audit sentences ═════════════════════════════════════════════════════════
 * Rows come from two places: this panel (approve_user, create_course, ...) and database
 * triggers (ban_user, grant_admin, hard_delete, the repair RPC). Both read as one sentence.
 */

export function actionKey(type?: string | null) {
  const key = (type || "").trim().toLowerCase().replace(/\s+/g, "_");
  if (key.startsWith("user_repair")) return "repair_user";
  if (key === "grant_admin") return "make_admin";
  return key;
}

export const ACTION_LABEL: Record<string, string> = {
  approve_user: "Approved",
  reject_user: "Rejected",
  ban_user: "Banned",
  unban_user: "Unbanned",
  make_admin: "Made admin",
  revoke_admin: "Removed as admin",
  import_roll_numbers: "Imported roll numbers",
  hard_delete: "Removed an upload",
  delete_content: "Removed an upload",
  edit_content: "Edited an upload",
  create_course: "Added a course",
  update_course: "Edited a course",
  delete_course: "Removed a course",
  repair_user: "Repaired a profile",
};

export function actionLabel(type?: string | null) {
  const key = actionKey(type);
  if (ACTION_LABEL[key]) return ACTION_LABEL[key];
  const words = key.replace(/_/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Other";
}

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

const TABLE_NOUN: Record<string, string> = { exam_papers: "past paper", resources: "Vault file" };

/**
 * One audit row as a sentence: the actor, then what they did to what.
 * "Aravind Krishnan" + "approved Rohan Deshpande (CY25B034)"
 */
export function describeAudit(log: AdminAuditLog, people: Map<string, Profile>) {
  const details = (log.details && typeof log.details === "object" ? log.details : {}) as Record<string, unknown>;
  const actor = log.admin?.name || people.get(log.admin_id)?.name || "An admin";
  const person = log.target_id ? people.get(log.target_id) : undefined;
  const who = text(details.target_name) || text(details.name) || person?.name || "an account";
  const roll = text(details.target_roll_no) || text(details.roll_no) || person?.roll_no || "";
  const whoFull = roll ? `${who} (${roll})` : who;
  const title = text(details.title) || "an upload";
  const noun = TABLE_NOUN[log.target_type] ?? "";

  let action: string;
  switch (actionKey(log.action_type)) {
    case "approve_user":
      action = `approved ${whoFull}`;
      break;
    case "reject_user":
      action = `rejected ${whoFull}`;
      break;
    case "ban_user":
      action = `banned ${whoFull}`;
      break;
    case "unban_user":
      action = `unbanned ${whoFull}`;
      break;
    case "make_admin":
      action = `made ${who} an admin`;
      break;
    case "revoke_admin":
      action = `removed ${who} as admin`;
      break;
    case "import_roll_numbers": {
      const count = Number(details.count) || 0;
      action = `added ${plural(count, "roll number")} to the department list`;
      break;
    }
    case "hard_delete":
    case "delete_content":
      action = `removed the ${noun || "upload"} “${title}”`;
      break;
    case "edit_content":
      action = `edited the ${noun || "upload"} “${title}”`;
      break;
    case "create_course":
      action = `added the course ${text(details.code)}${text(details.name) ? ` ${text(details.name)}` : ""}`;
      break;
    case "update_course":
      action =
        text(details.previous) && text(details.previous) !== text(details.code)
          ? `renamed the course ${text(details.previous)} to ${text(details.code)}`
          : `edited the course ${text(details.code)}`;
      break;
    case "delete_course":
      action = `removed the course ${text(details.code)}`;
      break;
    case "repair_user":
      action = `repaired the profile for ${text(details.email) || text(details.roll_no) || text(details.name) || "an account"}`;
      break;
    default: {
      const words = actionKey(log.action_type).replace(/_/g, " ").trim() || "changed";
      const target = (log.target_type || "").toLowerCase();
      action = target ? `${words}, ${target}` : words;
    }
  }
  return { actor, action, sentence: `${actor} ${action}.` };
}
