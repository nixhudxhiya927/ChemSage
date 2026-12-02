"use client";

import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { supabase } from "@/lib/supabase";
import type { AdminAuditLog, ExamPaper, Folder, MessageRow, Profile, RegisteredRollNo, ResourceItem, Room, StarRecord } from "@/lib/types";
import { clockTime, shortDate, weekdayName } from "@/lib/utils";

/* ═══ Tabs ════════════════════════════════════════════════════════════════════
 * Each admin area is its own view through ?tab=. Overview is the bare /admin.
 */

export type AdminTab = "overview" | "users" | "approvals" | "moderation" | "folders" | "analytics" | "system" | "audit";

export const ADMIN_TABS: Array<{ value: AdminTab; label: string }> = [
  { value: "overview", label: "Overview" },
  { value: "users", label: "Users" },
  { value: "approvals", label: "Approvals" },
  { value: "moderation", label: "Moderation" },
  { value: "folders", label: "Folders" },
  { value: "analytics", label: "Analytics" },
  { value: "system", label: "System" },
  { value: "audit", label: "Audit log" },
];

export function parseTab(value: string | null): AdminTab {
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

async function rowsOf<T>(query: PromiseLike<Answer>): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? (data as T[]) : [];
}

/** A circle or channel row with its member count (`room_members(count)`). */
export type RoomRow = Room & { room_members?: Array<{ count: number }> | null };

export interface AdminStats {
  active_students: number;
  active_users: number;
  pending_users: number;
  total_resources: number;
  total_papers: number;
  total_rooms: number;
  total_storage_bytes: number;
}

export const loadStats = async (): Promise<AdminStats | null> => {
  const { data, error } = await supabase.rpc("get_admin_stats");
  if (error) throw new Error(error.message);
  return (data as AdminStats | null) ?? null;
};
export const loadProfiles = () => rowsOf<Profile>(supabase.from("profiles").select("*").limit(1000));
export const loadResources = () =>
  rowsOf<ResourceItem>(supabase.from("resources").select("*").order("created_at", { ascending: false }).limit(1000));
export const loadPapers = () =>
  rowsOf<ExamPaper>(supabase.from("exam_papers").select("*").order("created_at", { ascending: false }).limit(1000));
export const loadFolders = () => rowsOf<Folder>(supabase.from("folders").select("*").order("name").limit(500));
export const loadRooms = () => rowsOf<RoomRow>(supabase.from("rooms").select("*, room_members(count)").limit(500));
export const loadStars = () => rowsOf<StarRecord>(supabase.from("stars").select("*").limit(1000));
/** The latest messages, newest first; direct chats are dropped on the page, never shown. */
export const loadMessages = () =>
  rowsOf<MessageRow>(supabase.from("messages").select("*").order("created_at", { ascending: false }).limit(200));
/** The department list: the roll numbers that may hold an account. */
export const loadRegistry = () => rowsOf<RegisteredRollNo>(supabase.from("registered_rollnos").select("*").limit(5000));
export const loadAudit = () =>
  rowsOf<AdminAuditLog>(
    supabase.from("admin_audit_logs").select("*, admin:admin_id(id, name, roll_no)").order("created_at", { ascending: false }).limit(200),
  );

/* ═══ Shared shapes ═══════════════════════════════════════════════════════════ */

export type LogAction = (actionType: string, targetType: string, targetId?: string, details?: Record<string, unknown>) => Promise<void>;

export type ApproveFn = (people: Profile[]) => Promise<void>;
export type RejectFn = (person: Profile) => void;

/* ═══ Words and figures ═══════════════════════════════════════════════════════ */

const integer = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });

/** "1,779" */
export function int(value: number) {
  return integer.format(value);
}

export function plural(count: number, one: string, many = `${one}s`) {
  return `${int(count)} ${count === 1 ? one : many}`;
}

const MB = 1024 * 1024;
const GB = 1024 * MB;

/** Workspace storage, the same limit the Vault draws. */
export const STORAGE_LIMIT = 10 * GB;
export const STORAGE_LIMIT_LABEL = "10 GB";

/** "25.7 MB", "640 KB", "1.2 GB"; a real zero prints "0 MB". */
export function sizeText(bytes?: number | null) {
  const value = Number(bytes) || 0;
  if (value <= 0) return "0 MB";
  if (value >= GB) return `${(value / GB).toFixed(1)} GB`;
  if (value < MB) return `${Math.round(value / 1024)} KB`;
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

/** Direct chats are rooms too ("DM_<id>"); they are never circles and never moderated here. */
export function isDirectRoom(room: Pick<Room, "id" | "name">) {
  return room.name.startsWith("DM_");
}

/** Public study circles: not the Global Hub, not a direct chat. */
export function circlesOf(rooms: RoomRow[]) {
  return rooms.filter((room) => room.is_public && room.id !== "global" && !isDirectRoom(room));
}

export function memberCount(room: RoomRow) {
  return Number(room.room_members?.[0]?.count ?? 0);
}

/** "General" or "Past papers", for a folder's type column. */
export function folderTypeLabel(type?: string | null) {
  return type === "past_papers" ? "Past papers" : "General";
}

/** "Organic Chemistry" becomes "Organic" for a chart label; other subjects stay as they are. */
export function subjectShort(subject?: string | null) {
  const value = (subject || "").trim();
  if (!value) return "Other";
  return value.replace(/\s+Chemistry$/i, "") || value;
}

/* ═══ Audit sentences ═════════════════════════════════════════════════════════
 * Older rows used words ("Ban User"), newer ones snake case ("approve_user"); both read
 * as the same sentence and the same filter option.
 */

export function actionKey(type?: string | null) {
  return (type || "").trim().toLowerCase().replace(/\s+/g, "_");
}

export const ACTION_LABEL: Record<string, string> = {
  approve_user: "Approved",
  reject_user: "Rejected",
  ban_user: "Banned",
  unban_user: "Unbanned",
  make_admin: "Made admin",
  revoke_admin: "Removed as admin",
  create_folder: "Created a folder",
  rename_folder: "Renamed a folder",
  delete_folder: "Deleted a folder",
  import_roll_numbers: "Imported roll numbers",
  delete_message: "Deleted a message",
  trash_content: "Moved to the trash",
  restore_content: "Restored",
  delete_content: "Deleted for good",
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
  const title = text(details.title) || text(details.name) || "a file";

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
    case "create_folder":
      action = `created the folder ${text(details.name) || "with no name"}`;
      break;
    case "rename_folder":
      action = text(details.previous)
        ? `renamed the folder ${text(details.previous)} to ${text(details.name)}`
        : `renamed a folder to ${text(details.name) || "a new name"}`;
      break;
    case "delete_folder":
      action = `deleted the folder ${text(details.name) || "with no name"}`;
      break;
    case "import_roll_numbers": {
      const count = Number(details.count) || 0;
      action = `added ${plural(count, "roll number")} to the department list`;
      break;
    }
    case "delete_message": {
      const sender = text(details.sender);
      const room = text(details.room);
      action = `deleted a message${sender ? ` from ${sender}` : ""}${room ? ` in ${room}` : ""}`;
      break;
    }
    case "trash_content":
      action = `moved ${title} to the trash`;
      break;
    case "restore_content":
      action = `restored ${title}`;
      break;
    case "delete_content":
      action = `deleted ${title} for good`;
      break;
    case "repair_user":
      action = `repaired the profile for ${text(details.email) || text(details.name) || "an account"}`;
      break;
    default: {
      const words = actionKey(log.action_type).replace(/_/g, " ").trim() || "changed";
      const target = (log.target_type || "").toLowerCase();
      action = target ? `${words}, ${target}` : words;
    }
  }
  return { actor, action, sentence: `${actor} ${action}.` };
}
