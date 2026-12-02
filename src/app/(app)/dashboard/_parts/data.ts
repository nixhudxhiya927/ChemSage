/**
 * Home's data: the four sources the dashboard reads (tasks, timetable, Vault files, chats)
 * and the pure helpers that turn their rows into the greeting's fact, the figures and the
 * panel rows. Every printed number is computed here from the rows, never written by hand.
 */

import { supabase } from "@/lib/supabase";
import type { ScheduleEntry } from "@/lib/types";
import { courseShort } from "@/lib/labels";
import { describeDue, formatTime, minutesOf, weekdayName } from "@/lib/utils";

const DAY = 86_400_000;

/* ═══ Types ══════════════════════════════════════════════════════════════════ */

export type TaskStatus = "Pending" | "In Progress" | "Completed";
export type TaskPriority = "High" | "Medium" | "Low";

export interface TaskItem {
  id: string;
  title: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string | null;
  createdAt: string;
}

export interface FileRow {
  id: string;
  title: string;
  category: string | null;
  courseCode: string | null;
  subject: string | null;
  size: number | null;
  createdAt: string;
  uploaderId: string | null;
  uploaderName: string | null;
}

export interface FilesData {
  /** The newest three files */
  rows: FileRow[];
  total: number;
  newThisWeek: number;
}

export interface LastPost {
  id: string;
  content: string;
  createdAt: string;
  senderId: string;
  senderName: string | null;
  isAnon: boolean;
}

export interface CircleRow {
  id: string;
  name: string;
  href: string;
  isHub: boolean;
  member: boolean;
  lastReadAt: string | null;
  last: LastPost | null;
  unread: boolean;
}

export interface UnreadFrom {
  id: string;
  name: string | null;
  at: string;
}

export interface ChatsData {
  circles: CircleRow[];
  /** Circles joined, not counting the Global Hub */
  joined: number;
  /** Unread direct messages, counted the way the drawer counts them */
  unread: number;
  unreadFrom: UnreadFrom | null;
  /** Everyone with an unread direct message waiting */
  unreadSenders: string[];
  dmRooms: string[];
}

/* ═══ Loaders ════════════════════════════════════════════════════════════════ */

type Row = Record<string, unknown>;

const str = (value: unknown) => (typeof value === "string" ? value : value == null ? null : String(value));
const nameOf = (value: unknown) => {
  if (value && typeof value === "object" && "name" in value) return str((value as { name: unknown }).name);
  return null;
};

export function rowToTask(row: Row): TaskItem {
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    priority: (row.priority as TaskPriority) || "Medium",
    status: (row.status as TaskStatus) || "Pending",
    dueDate: str(row.due_date) || null,
    createdAt: str(row.created_at) || "",
  };
}

export async function loadTasks(userId: string): Promise<TaskItem[]> {
  const { data, error } = await supabase
    .from("tasks")
    .select("id, title, priority, status, due_date, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (Array.isArray(data) ? (data as Row[]) : []).map(rowToTask);
}

export async function loadSchedule(userId: string): Promise<ScheduleEntry[]> {
  const { data, error } = await supabase
    .from("schedule")
    .select("id, subject, room_no, start_time, end_time, day_of_week, user_id, type")
    .eq("user_id", userId)
    .order("start_time");
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? (data as ScheduleEntry[]) : [];
}

export function rowToFile(row: Row): FileRow {
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    category: str(row.category),
    courseCode: str(row.course_code),
    subject: str(row.subject),
    size: typeof row.file_size === "number" ? row.file_size : row.file_size == null ? null : Number(row.file_size),
    createdAt: str(row.created_at) || "",
    uploaderId: str(row.uploaded_by),
    uploaderName: nameOf(row.uploader),
  };
}

export async function loadFiles(): Promise<FilesData> {
  const weekAgo = new Date(Date.now() - 7 * DAY).toISOString();
  const [newest, total, recent] = await Promise.all([
    supabase
      .from("resources")
      .select("id, title, category, course_code, subject, file_size, created_at, uploaded_by, uploader:profiles!uploaded_by(name)")
      .neq("status", "deleted")
      .order("created_at", { ascending: false })
      .limit(3),
    supabase.from("resources").select("id", { count: "exact", head: true }).neq("status", "deleted"),
    supabase.from("resources").select("id", { count: "exact", head: true }).neq("status", "deleted").gte("created_at", weekAgo),
  ]);
  const failed = newest.error || total.error || recent.error;
  if (failed) throw new Error(failed.message);
  return {
    rows: (Array.isArray(newest.data) ? (newest.data as Row[]) : []).map(rowToFile),
    total: total.count ?? 0,
    newThisWeek: recent.count ?? 0,
  };
}

function toPost(row: Row | undefined | null): LastPost | null {
  if (!row) return null;
  return {
    id: String(row.id),
    content: String(row.content ?? ""),
    createdAt: str(row.created_at) || "",
    senderId: String(row.sender_id ?? ""),
    senderName: nameOf(row.sender),
    isAnon: Boolean(row.is_anon),
  };
}

/** Newest post first; circles with no post yet go last. */
export function sortCircles(circles: CircleRow[]) {
  return [...circles].sort((a, b) => {
    if (a.last && b.last) return b.last.createdAt.localeCompare(a.last.createdAt);
    if (a.last) return -1;
    if (b.last) return 1;
    return a.name.localeCompare(b.name);
  });
}

export async function loadChats(userId: string): Promise<ChatsData> {
  const { data: mine, error } = await supabase.from("room_members").select("room_id, last_read_at").eq("user_id", userId);
  if (error) throw new Error(error.message);
  const memberships = (Array.isArray(mine) ? (mine as Row[]) : []).map((m) => ({ roomId: String(m.room_id), lastReadAt: str(m.last_read_at) }));
  const readOf = new Map(memberships.map((m) => [m.roomId, m.lastReadAt]));

  // A direct-message room's id contains both member ids (the same rule the drawer counts by)
  const dms = memberships.filter((m) => m.roomId.includes(userId));
  const others = memberships.filter((m) => !m.roomId.includes(userId)).map((m) => m.roomId);

  const roomIds = Array.from(new Set([...others, "global"]));
  const { data: roomRows, error: roomsError } = await supabase.from("rooms").select("id, name").in("id", roomIds);
  if (roomsError) throw new Error(roomsError.message);
  // Every room here is one this person belongs to (or the Global Hub), so private circles they
  // joined stay in; direct chats are rooms too and never show as circles (the Study Circles rule)
  const rooms = (Array.isArray(roomRows) ? (roomRows as Row[]) : []).filter((room) => !String(room.name ?? "").startsWith("DM_"));

  const [latest, dmRows] = await Promise.all([
    Promise.all(
      rooms.map((room) =>
        supabase
          .from("messages")
          .select("id, content, created_at, sender_id, is_anon, sender:profiles!sender_id(name)")
          .eq("room_id", String(room.id))
          .order("created_at", { ascending: false })
          .limit(1),
      ),
    ),
    Promise.all(
      dms.map((m) =>
        supabase
          .from("messages")
          .select("created_at, sender_id, sender:profiles!sender_id(name)")
          .eq("room_id", m.roomId)
          .order("created_at", { ascending: false })
          .limit(50),
      ),
    ),
  ]);
  const latestFailed = latest.find((result) => result.error) ?? dmRows.find((result) => result.error);
  if (latestFailed?.error) throw new Error(latestFailed.error.message);

  const circles: CircleRow[] = rooms.map((room, index) => {
    const id = String(room.id);
    const isHub = id === "global";
    const last = toPost((latest[index].data as Row[] | null)?.[0]);
    const member = readOf.has(id);
    const lastReadAt = readOf.get(id) ?? null;
    return {
      id,
      name: String(room.name ?? (isHub ? "Global Hub" : "Circle")),
      href: isHub ? "/hub/global" : `/groups/${id}`,
      isHub,
      member,
      lastReadAt,
      last,
      unread: isUnread(last, member, lastReadAt, userId),
    };
  });

  let unread = 0;
  let unreadFrom: UnreadFrom | null = null;
  const senders = new Set<string>();
  for (let index = 0; index < dmRows.length; index += 1) {
    const lastRead = dms[index].lastReadAt;
    const since = lastRead ? new Date(lastRead).getTime() : 0;
    const rows = (Array.isArray(dmRows[index].data) ? (dmRows[index].data as Row[]) : []).filter(
      (row) => String(row.sender_id) !== userId && new Date(String(row.created_at)).getTime() > since,
    );
    unread += rows.length;
    rows.forEach((row) => senders.add(String(row.sender_id)));
    const newest = rows[0];
    if (newest && (!unreadFrom || String(newest.created_at) > unreadFrom.at)) {
      unreadFrom = { id: String(newest.sender_id), name: nameOf(newest.sender), at: String(newest.created_at) };
    }
  }

  return {
    circles: sortCircles(circles),
    joined: circles.filter((c) => !c.isHub).length,
    unread,
    unreadFrom,
    unreadSenders: Array.from(senders),
    dmRooms: dms.map((m) => m.roomId),
  };
}

export function isUnread(last: LastPost | null, member: boolean, lastReadAt: string | null, userId: string) {
  if (!last || !member || last.senderId === userId) return false;
  if (!lastReadAt) return true;
  return new Date(last.createdAt).getTime() > new Date(lastReadAt).getTime();
}

/* ═══ Words ══════════════════════════════════════════════════════════════════ */

export const firstNameOf = (name?: string | null) => (name || "").trim().split(/\s+/)[0] || "";

/** The part of a title before its first comma: "CY1021 lab report, error analysis" is "CY1021 lab report". */
export const shortTitle = (title: string) => title.split(",")[0].trim() || title;

/** Lower-cases a leading ordinary word ("Quiz 1 prep"), never a course code ("CY1021 lab report"). */
export function lowerFirst(text: string) {
  return /^[A-Z][a-z]/.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

const COURSE_PREFIX = /^[A-Z]{2}\d{4}\s+/;

const VERBS = new Set([
  "read", "submit", "write", "finish", "review", "revise", "prepare", "upload", "complete", "study", "solve", "practise",
  "practice", "attempt", "work", "send", "email", "book", "buy", "print", "meet", "call", "check", "learn", "make", "plan",
  "start", "fill", "pay", "return", "collect", "draw", "update", "edit", "record", "analyse", "analyze", "calculate",
  "compile", "draft", "do", "go", "watch", "fix", "redo", "rewrite", "summarise", "summarize", "memorise", "memorize",
]);

const startsWithVerb = (text: string) => VERBS.has(text.split(/\s+/)[0].toLowerCase());

/** "Open lab report" for "CY1021 lab report, error analysis"; "Open task" when the name runs long. */
export function openTaskLabel(title: string) {
  const name = shortTitle(title).replace(COURSE_PREFIX, "");
  if (!name || name.split(/\s+/).length > 3 || startsWithVerb(name)) return "Open task";
  return `Open ${lowerFirst(name)}`;
}

/** Strips the formatting marks a chat post may carry, for a one-line preview. */
export function plainPreview(content: string) {
  return content
    .replace(/\*\*|__|`/g, "")
    .replace(/\$+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function plural(count: number, one: string, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}

/* ═══ Time ═══════════════════════════════════════════════════════════════════ */

export const minutesOfDay = (date: Date) => date.getHours() * 60 + date.getMinutes();

/** Whole days from today to a "YYYY-MM-DD" due date: 0 today, 1 tomorrow, -2 two days ago. */
export function daysUntil(dueDate: string, now: Date) {
  const [year, month, day] = dueDate.split("T")[0].split("-").map(Number);
  const due = new Date(year, month - 1, day).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((due - today) / DAY);
}

export const isOpen = (task: TaskItem) => task.status !== "Completed";

/** Dated tasks first, soonest first; undated last. */
export function byDueDate(a: TaskItem, b: TaskItem) {
  if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
  if (a.dueDate && !b.dueDate) return -1;
  if (!a.dueDate && b.dueDate) return 1;
  const rank: Record<TaskPriority, number> = { High: 0, Medium: 1, Low: 2 };
  return rank[a.priority] - rank[b.priority] || b.createdAt.localeCompare(a.createdAt);
}

export interface TaskCounts {
  open: TaskItem[];
  overdue: TaskItem[];
  today: TaskItem[];
  /** Open tasks due from today to six days on */
  week: TaskItem[];
  weekHigh: number;
}

export function countTasks(tasks: TaskItem[], now: Date): TaskCounts {
  const open = tasks.filter(isOpen).sort(byDueDate);
  const dated = open.filter((t) => t.dueDate).map((t) => ({ task: t, days: daysUntil(t.dueDate as string, now) }));
  const week = dated.filter((d) => d.days >= 0 && d.days < 7).map((d) => d.task);
  return {
    open,
    overdue: dated.filter((d) => d.days < 0).map((d) => d.task),
    today: dated.filter((d) => d.days === 0).map((d) => d.task),
    week,
    weekHigh: week.filter((t) => t.priority === "High").length,
  };
}

export const byStart = (a: ScheduleEntry, b: ScheduleEntry) => minutesOf(a.start_time) - minutesOf(b.start_time);

export function classesOn(schedule: ScheduleEntry[], date: Date) {
  const day = weekdayName(date);
  return schedule.filter((entry) => entry.day_of_week === day).sort(byStart);
}

export interface NextClass {
  entry: ScheduleEntry;
  /** Days from today: 0 for a class later today (or in progress) */
  offset: number;
  date: Date;
  inProgress: boolean;
}

/** The class in progress or next up today; otherwise the first class of the next day that has one. */
export function findNextClass(schedule: ScheduleEntry[], now: Date): NextClass | null {
  const nowMin = minutesOfDay(now);
  const today = classesOn(schedule, now).find((entry) => minutesOf(entry.end_time) > nowMin);
  if (today) return { entry: today, offset: 0, date: now, inProgress: minutesOf(today.start_time) <= nowMin };
  for (let offset = 1; offset <= 7; offset += 1) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const first = classesOn(schedule, date)[0];
    if (first) return { entry: first, offset, date, inProgress: false };
  }
  return null;
}

/** "14:00" today, "Thu 10:00" on a later day. */
export function nextClassTime(next: NextClass) {
  const time = formatTime(next.entry.start_time);
  return next.offset === 0 ? time : `${weekdayName(next.date).slice(0, 3)} ${time}`;
}

export function classPlace(entry: ScheduleEntry) {
  return [courseShort(entry.subject), entry.room_no].filter(Boolean).join(", ");
}

/* ═══ The greeting's fact ════════════════════════════════════════════════════ */

export interface Fact {
  /** Lower-case clause after "Aravind, ", without the closing full stop */
  text: string;
  /** The task the fact names, for the "Open lab report" link */
  task?: TaskItem;
}

function taskFact(task: TaskItem, now: Date, when: "today" | "overdue" | "soon"): Fact {
  const short = shortTitle(task.title);
  const due = describeDue(task.dueDate);
  const verb = startsWithVerb(short);
  const name = lowerFirst(short);
  if (when === "today") return { text: verb ? `${name} today` : `your ${name} is due today`, task };
  if (when === "overdue") {
    const days = -daysUntil(task.dueDate as string, now);
    const late = days === 1 ? "1 day overdue" : `${days} days overdue`;
    return { text: verb ? `${name}, ${late}` : `your ${name} is ${late}`, task };
  }
  return { text: verb ? `${name}, ${lowerFirst(due.label)}` : `your ${name} is ${lowerFirst(due.label)}`, task };
}

/**
 * Picks the one fact by a fixed priority: an overdue task, a task due today, a class starting
 * within 60 minutes, unread messages, the newest Vault file, then the next class. A source
 * that has not loaded is skipped. Returns null when nothing is pending.
 */
export function pickFact({
  now,
  userId,
  tasks,
  schedule,
  chats,
  files,
}: {
  now: Date;
  userId: string;
  tasks: TaskItem[] | null;
  schedule: ScheduleEntry[] | null;
  chats: ChatsData | null;
  files: FilesData | null;
}): Fact | null {
  const counts = tasks ? countTasks(tasks, now) : null;
  if (counts?.overdue.length) return taskFact(counts.overdue[0], now, "overdue");
  if (counts?.today.length) return taskFact(counts.today[0], now, "today");

  const nowMin = minutesOfDay(now);
  if (schedule) {
    const soon = classesOn(schedule, now).find((entry) => {
      const wait = minutesOf(entry.start_time) - nowMin;
      return wait > 0 && wait <= 60;
    });
    if (soon) {
      const wait = minutesOf(soon.start_time) - nowMin;
      const room = soon.room_no ? ` in ${soon.room_no}` : "";
      return { text: `${courseShort(soon.subject)} starts in ${wait} min${room}` };
    }
  }

  if (chats && chats.unread > 0) {
    const from = firstNameOf(chats.unreadFrom?.name);
    if (from && chats.unreadSenders.length === 1) {
      return { text: `${from} sent you ${chats.unread === 1 ? "a message" : `${chats.unread} messages`}` };
    }
    return { text: `you have ${plural(chats.unread, "unread message")}` };
  }

  if (files) {
    const fresh = files.rows.find((file) => file.uploaderId !== userId && now.getTime() - new Date(file.createdAt).getTime() < 7 * DAY);
    if (fresh) {
      const who = firstNameOf(fresh.uploaderName) || "a classmate";
      return { text: `${who} added ${shortTitle(fresh.title)} to the Vault` };
    }
  }

  if (schedule) {
    const next = findNextClass(schedule, now);
    if (next) {
      const time = formatTime(next.entry.start_time);
      const when = next.offset === 0 ? `at ${time}` : `on ${weekdayName(next.date)} at ${time}`;
      if (next.inProgress) return { text: `${courseShort(next.entry.subject)} is on now, until ${formatTime(next.entry.end_time)}` };
      return { text: `your next class is ${courseShort(next.entry.subject)} ${when}` };
    }
  }

  // Keeps "nothing is due this week" true when there is no timetable to fall back on
  if (counts?.week.length) return taskFact(counts.week[0], now, "soon");
  return null;
}

/** "Aravind, your CY1021 lab report is due today." with no doubled stop. */
export function sentence(name: string, clause: string) {
  const body = name ? `${name}, ${clause}` : clause.charAt(0).toUpperCase() + clause.slice(1);
  return /[.?!]$/.test(body) ? body : `${body}.`;
}
