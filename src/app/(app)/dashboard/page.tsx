"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight, CalendarDays, CheckCircle2, Clock, FileText, FolderOpen, ListChecks, MapPin, MessageSquare, Plus, Upload,
  type LucideIcon,
} from "lucide-react";
import { navItems } from "@/components/navItems";
import { Avatar } from "@/components/ui/Avatar";
import { Badge, PriorityBadge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { LockedScreen, Skeleton } from "@/components/ui/Feedback";
import { createClientComponentClient } from "@/lib/supabase";
import type { ScheduleEntry } from "@/lib/types";
import { cn, describeDue, formatBadge, formatTime, minutesOf, timeAgo } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";

const supabase = createClientComponentClient();

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

interface TaskItem {
  id: string;
  title: string;
  priority: "High" | "Medium" | "Low";
  status: "Pending" | "In Progress" | "Completed";
  dueDate: string | null;
}

interface ResourceRow {
  id: string;
  title: string;
  category: string;
  created_at: string;
  uploader?: { name: string } | null;
}

interface MessageRow {
  id: string;
  content: string;
  created_at: string;
  is_anon: boolean;
  room_id: string;
  sender?: { name: string } | null;
  room?: { name: string } | null;
}

const toneClass = { error: "text-[var(--error)]", warning: "text-[var(--warning)]", neutral: "text-[var(--fg-muted)]" } as const;

export default function DashboardPage() {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [schedule, setSchedule] = useState<ScheduleEntry[]>([]);
  const [resources, setResources] = useState<ResourceRow[]>([]);
  const [messages, setMessages] = useState<MessageRow[]>([]);

  // Re-evaluate "now" every minute so the timetable keeps up with the clock
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!profile || profile.status !== "active") return;

    const loadData = async () => {
      const [tasksRes, schedRes, resRes, msgRes] = await Promise.all([
        supabase.from("tasks")
          .select("id, title, priority, status, due_date")
          .eq("user_id", profile.id)
          .order("created_at", { ascending: false })
          .limit(100),
        supabase.from("schedule")
          .select("id, subject, room_no, start_time, end_time, day_of_week, user_id, type")
          .eq("user_id", profile.id)
          .order("start_time"),
        supabase.from("resources")
          .select("id, title, category, created_at, uploaded_by, uploader:profiles!uploaded_by(name)")
          .order("created_at", { ascending: false })
          .limit(5),
        supabase.from("messages")
          .select("id, content, created_at, sender_id, room_id, is_anon, sender:profiles!sender_id(name), room:rooms!room_id(name)")
          .order("created_at", { ascending: false })
          .limit(16),
      ]);

      setSchedule(Array.isArray(schedRes.data) ? (schedRes.data as ScheduleEntry[]) : []);
      setResources(Array.isArray(resRes.data) ? (resRes.data as unknown as ResourceRow[]) : []);
      // Direct messages are private conversations, not circle activity
      setMessages(
        (Array.isArray(msgRes.data) ? (msgRes.data as unknown as MessageRow[]) : [])
          .filter((message) => !message.room?.name?.startsWith("DM_"))
          .slice(0, 4),
      );
      setTasks(
        (Array.isArray(tasksRes.data) ? tasksRes.data : []).map((row) => ({
          id: row.id,
          title: row.title,
          priority: row.priority,
          status: row.status,
          dueDate: row.due_date || null,
        })),
      );
      setLoading(false);
    };

    void loadData();
  }, [profile]);

  const today = WEEKDAYS[now.getDay()];
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const todaysClasses = useMemo(
    () => schedule.filter((entry) => entry.day_of_week === today).sort((a, b) => minutesOf(a.start_time) - minutesOf(b.start_time)),
    [schedule, today],
  );

  /** The class in progress or coming up next; looks ahead through the week if today is done. */
  const nextClass = (() => {
    const current = todaysClasses.find((entry) => minutesOf(entry.end_time) > nowMinutes);
    if (current) return { entry: current, day: "Today" };
    for (let offset = 1; offset <= 7; offset += 1) {
      const day = WEEKDAYS[(now.getDay() + offset) % 7];
      const first = schedule
        .filter((entry) => entry.day_of_week === day)
        .sort((a, b) => minutesOf(a.start_time) - minutesOf(b.start_time))[0];
      if (first) return { entry: first, day: offset === 1 ? "Tomorrow" : day };
    }
    return null;
  })();

  const openTasks = useMemo(() => tasks.filter((task) => task.status !== "Completed"), [tasks]);
  const deadlines = useMemo(
    () =>
      [...openTasks].sort((a, b) => {
        if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        if (a.dueDate) return -1;
        if (b.dueDate) return 1;
        return 0;
      }),
    [openTasks],
  );
  const nextDeadline = deadlines.find((task) => task.dueDate) ?? null;
  const completed = tasks.length - openTasks.length;
  const highPriority = openTasks.filter((task) => task.priority === "High").length;
  const dueThisWeek = openTasks.filter((task) => {
    if (!task.dueDate) return false;
    const days = (new Date(task.dueDate).getTime() - now.getTime()) / 86_400_000;
    return days <= 7;
  }).length;

  if (!profile) return <DashboardSkeleton />;
  if (profile.status !== "active") return <LockedScreen title="Dashboard locked" description="Only active users can access the workspace." />;
  if (loading) return <DashboardSkeleton />;

  const firstName = profile.name.split(" ")[0] || "there";
  const hour = now.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const classesLeft = todaysClasses.filter((entry) => minutesOf(entry.end_time) > nowMinutes).length;

  return (
    <div className="flex flex-col gap-6 pb-4">
      {/* ─── Greeting ───────────────────────────────────────────────────── */}
      <header className="flex animate-slide-up flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <p className="text-overline mb-2 flex items-center gap-2 text-[var(--fg-faint)]">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px] bg-[var(--mod-dashboard)]" />
            {now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
          </p>
          <h1 className="font-display text-[clamp(1.875rem,4vw,2.5rem)] font-bold leading-[1.05] tracking-tight">
            {greeting}, {firstName}.
          </h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-[var(--fg-muted)]">
            <span className="text-mono font-medium text-[var(--fg-default)]">{profile.roll_no}</span>
            <span aria-hidden="true" className="text-[var(--fg-faint)]">/</span>
            <span>{formatBadge(profile.programme, profile.batch_year)} Chemistry</span>
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <ButtonLink href="/tasks" variant="secondary">
            <Plus size={16} /> Add task
          </ButtonLink>
          <ButtonLink href="/vault">
            <Upload size={16} /> Upload notes
          </ButtonLink>
        </div>
      </header>

      {/* ─── Focus: the two things that matter right now ─────────────────── */}
      <section aria-label="Up next" className="grid gap-4 md:grid-cols-2">
        <Card band="var(--mod-schedule)" padding="spacious" className="flex flex-col">
          <p className="text-overline mb-4 flex items-center gap-2" style={{ color: "var(--mod-schedule)" }}>
            <CalendarDays size={13} /> Next class
          </p>
          {nextClass ? (
            <>
              <h2 className="font-display text-[1.625rem] font-semibold leading-tight">{nextClass.entry.subject}</h2>
              <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[0.8125rem] text-[var(--fg-muted)]">
                <span className="text-mono flex items-center gap-1.5 text-[0.8125rem] font-medium text-[var(--fg-default)]">
                  <Clock size={14} className="text-[var(--fg-faint)]" />
                  {formatTime(nextClass.entry.start_time)} – {formatTime(nextClass.entry.end_time)}
                </span>
                <span className="flex items-center gap-1.5">
                  <MapPin size={14} className="text-[var(--fg-faint)]" />
                  {nextClass.entry.room_no}
                </span>
              </p>
              <div className="mt-auto flex items-center gap-2 pt-5">
                <ClassStatus entry={nextClass.entry} day={nextClass.day} nowMinutes={nowMinutes} />
                <Badge variant="neutral">{nextClass.entry.type}</Badge>
              </div>
            </>
          ) : (
            <FocusEmpty text="Your timetable is empty." href="/schedule" action="Add your classes" />
          )}
        </Card>

        <Card band="var(--mod-tasks)" padding="spacious" className="flex flex-col">
          <p className="text-overline mb-4 flex items-center gap-2" style={{ color: "var(--mod-tasks)" }}>
            <ListChecks size={13} /> Next deadline
          </p>
          {nextDeadline ? (
            <>
              <h2 className="font-display text-[1.625rem] font-semibold leading-tight">{nextDeadline.title}</h2>
              <p className={cn("mt-3 text-[0.8125rem] font-semibold", toneClass[describeDue(nextDeadline.dueDate).tone])}>
                {describeDue(nextDeadline.dueDate).label}
              </p>
              <div className="mt-auto flex items-center justify-between gap-2 pt-5">
                <div className="flex items-center gap-2">
                  <PriorityBadge priority={nextDeadline.priority} />
                  <Badge variant="neutral">{nextDeadline.status}</Badge>
                </div>
                <PanelLink href="/tasks">Open board</PanelLink>
              </div>
            </>
          ) : (
            <FocusEmpty
              text={openTasks.length ? "None of your open tasks has a due date." : "Nothing due. Enjoy it while it lasts."}
              href="/tasks"
              action="Add a task"
            />
          )}
        </Card>
      </section>

      {/* ─── Numbers ────────────────────────────────────────────────────── */}
      <section aria-label="Summary" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Classes today" value={todaysClasses.length} note={todaysClasses.length ? `${classesLeft} still to go` : "A free day"} />
        <Stat label="Open tasks" value={openTasks.length} note={highPriority ? `${highPriority} high priority` : "None urgent"} tone={highPriority ? "error" : undefined} />
        <Stat label="Due within 7 days" value={dueThisWeek} note={dueThisWeek ? "Including overdue" : "Clear week"} />
        <Card padding="compact">
          <p className="text-overline mb-2 text-[var(--fg-faint)]">Completed</p>
          <p className="font-display text-[2rem] font-semibold leading-none tabular">
            {completed}
            <span className="text-lg font-medium text-[var(--fg-faint)]"> / {tasks.length}</span>
          </p>
          <div
            role="progressbar"
            aria-label="Tasks completed"
            aria-valuemin={0}
            aria-valuemax={tasks.length}
            aria-valuenow={completed}
            className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--tint-3)]"
          >
            <div className="h-full rounded-full bg-[var(--success)] transition-[width] duration-500" style={{ width: `${tasks.length ? (completed / tasks.length) * 100 : 0}%` }} />
          </div>
        </Card>
      </section>

      {/* ─── Panels ─────────────────────────────────────────────────────── */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel icon={CalendarDays} color="var(--mod-schedule)" title={`Today · ${today}`} href="/schedule" linkLabel="Planner">
          {todaysClasses.length === 0 ? (
            <PanelEmpty icon={CheckCircle2} text="No classes today." />
          ) : (
            <ol>
              {todaysClasses.map((entry, index) => {
                const start = minutesOf(entry.start_time);
                const end = minutesOf(entry.end_time);
                const state = nowMinutes >= end ? "done" : nowMinutes >= start ? "now" : "upcoming";
                return (
                  <li key={entry.id} className="flex gap-3">
                    <span className={cn("text-mono w-[4.25rem] shrink-0 pt-2.5 text-right text-[0.6875rem]", state === "done" ? "text-[var(--fg-faint)]" : "font-medium text-[var(--fg-default)]")}>
                      {formatTime(entry.start_time)}
                    </span>
                    <span className="relative flex w-3 shrink-0 justify-center">
                      <span aria-hidden="true" className={cn("absolute w-px bg-[var(--border-default)]", index === 0 ? "top-3.5" : "top-0", index === todaysClasses.length - 1 ? "h-3.5" : "bottom-0")} />
                      <span
                        aria-hidden="true"
                        className={cn("relative mt-3 h-2.5 w-2.5 rounded-full ring-[3px] ring-[var(--bg-raised)]", state === "done" && "opacity-40")}
                        style={{ background: state === "now" ? "var(--highlight)" : "var(--mod-schedule)" }}
                      />
                    </span>
                    <div className={cn("min-w-0 flex-1 border-b border-[var(--border-subtle)] py-2", index === todaysClasses.length - 1 && "border-b-0", state === "done" && "opacity-55")}>
                      <p className="flex items-center gap-2 text-[0.8125rem] font-semibold leading-snug">
                        <span className="truncate">{entry.subject}</span>
                        {state === "now" ? <Badge variant="warning">Now</Badge> : null}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                        {entry.type} · {entry.room_no}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </Panel>

        <Panel icon={ListChecks} color="var(--mod-tasks)" title="Deadlines" href="/tasks" linkLabel="Task board" count={openTasks.length}>
          {deadlines.length === 0 ? (
            <PanelEmpty icon={CheckCircle2} text="Every task is done." />
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {deadlines.slice(0, 5).map((task) => {
                const due = describeDue(task.dueDate);
                return (
                  <li key={task.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span
                      aria-hidden="true"
                      className="h-8 w-1 shrink-0 rounded-full"
                      style={{ background: task.priority === "High" ? "var(--error)" : task.priority === "Medium" ? "var(--warning)" : "var(--border-strong)" }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[0.8125rem] font-semibold">{task.title}</p>
                      <p className={cn("mt-0.5 text-xs font-medium", toneClass[due.tone])}>{due.label}</p>
                    </div>
                    <PriorityBadge priority={task.priority} />
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel icon={FolderOpen} color="var(--mod-vault)" title="New in the Vault" href="/vault" linkLabel="Browse">
          {resources.length === 0 ? (
            <PanelEmpty icon={FolderOpen} text="Nothing uploaded yet. Be the first." />
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {resources.map((resource) => (
                <li key={resource.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--mod-vault)]/10 text-[var(--mod-vault)]">
                    <FileText size={15} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[0.8125rem] font-semibold">{resource.title}</p>
                    <p className="mt-0.5 truncate text-xs text-[var(--fg-muted)]">
                      {resource.uploader?.name || "A classmate"} · {timeAgo(resource.created_at)}
                    </p>
                  </div>
                  <Badge variant="neutral">{resource.category}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel icon={MessageSquare} color="var(--mod-groups)" title="In your circles" href="/groups" linkLabel="Circles">
          {messages.length === 0 ? (
            <PanelEmpty icon={MessageSquare} text="No conversations yet." />
          ) : (
            <ul className="space-y-3.5">
              {messages.map((message) => {
                const author = message.is_anon ? "Anonymous" : message.sender?.name || "A classmate";
                return (
                  <li key={message.id} className="flex gap-3">
                    <Avatar name={author} size={30} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-baseline gap-2 text-xs">
                        <span className="truncate font-semibold text-[var(--fg-default)]">{author}</span>
                        <span className="shrink-0 text-[var(--fg-faint)]">in {message.room?.name || "Global Hub"}</span>
                        <span className="ml-auto shrink-0 text-[var(--fg-faint)]">{timeAgo(message.created_at)}</span>
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-[0.8125rem] leading-snug text-[var(--fg-muted)]">{message.content}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      {/* ─── Shelf: every module, one tap away ──────────────────────────── */}
      <nav aria-label="Modules" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {navItems.filter((item) => item.key !== "dashboard").map((item) => (
          <Link
            key={item.key}
            href={item.href}
            className="group relative overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-raised)] p-4 pt-5 transition-[border-color,box-shadow,transform] hover:-translate-y-0.5 hover:border-[var(--border-strong)] hover:shadow-[var(--elev-md)]"
          >
            <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px]" style={{ background: item.color }} />
            <item.icon size={18} style={{ color: item.color }} />
            <p className="mt-3 text-[0.8125rem] font-semibold leading-tight">{item.name}</p>
            <ArrowRight size={14} className="absolute right-3 top-4 text-[var(--fg-faint)] opacity-0 transition-opacity group-hover:opacity-100" />
          </Link>
        ))}
      </nav>
    </div>
  );
}

/* ─── Pieces ─────────────────────────────────────────────────────────────── */

function ClassStatus({ entry, day, nowMinutes }: { entry: ScheduleEntry; day: string; nowMinutes: number }) {
  if (day !== "Today") return <Badge variant="info">{day}</Badge>;
  const start = minutesOf(entry.start_time);
  if (nowMinutes >= start) return <Badge variant="warning">Happening now</Badge>;
  const wait = start - nowMinutes;
  const text = wait < 60 ? `In ${wait} min` : `In ${Math.floor(wait / 60)} h${wait % 60 ? ` ${wait % 60} min` : ""}`;
  return <Badge variant="info">{text}</Badge>;
}

function Stat({ label, value, note, tone }: { label: string; value: number; note: string; tone?: "error" }) {
  return (
    <Card padding="compact">
      <p className="text-overline mb-2 text-[var(--fg-faint)]">{label}</p>
      <p className="font-display text-[2rem] font-semibold leading-none tabular">{value}</p>
      <p className={cn("mt-2 text-xs font-medium", tone === "error" ? "text-[var(--error)]" : "text-[var(--fg-muted)]")}>{note}</p>
    </Card>
  );
}

function PanelLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="group inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--fg-muted)] transition-colors hover:text-[var(--fg-default)]">
      {children}
      <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

function Panel({
  icon: Icon, color, title, href, linkLabel, count, children,
}: {
  icon: LucideIcon; color: string; title: string; href: string; linkLabel: string; count?: number; children: React.ReactNode;
}) {
  return (
    <Card padding="none" className="flex flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5">
        <h2 className="flex min-w-0 items-center gap-2.5 text-[0.8125rem] font-semibold">
          <Icon size={16} className="shrink-0" style={{ color }} />
          <span className="truncate">{title}</span>
          {count ? <span className="tabular rounded-full bg-[var(--bg-subtle)] px-1.5 text-[0.6875rem] font-semibold text-[var(--fg-muted)]">{count}</span> : null}
        </h2>
        <PanelLink href={href}>{linkLabel}</PanelLink>
      </div>
      <div className="flex-1 p-5">{children}</div>
    </Card>
  );
}

function PanelEmpty({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <div className="flex h-full min-h-[7rem] flex-col items-center justify-center gap-2 text-center text-[0.8125rem] text-[var(--fg-muted)]">
      <Icon size={20} className="text-[var(--fg-faint)]" />
      {text}
    </div>
  );
}

function FocusEmpty({ text, href, action }: { text: string; href: string; action: string }) {
  return (
    <div className="flex flex-1 flex-col justify-between gap-5">
      <p className="text-[0.9375rem] text-[var(--fg-muted)]">{text}</p>
      <PanelLink href={href}>{action}</PanelLink>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Loading dashboard">
      <div>
        <Skeleton className="mb-3 h-3 w-40" />
        <Skeleton className="h-9 w-72 max-w-full" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Skeleton className="h-44" />
        <Skeleton className="h-44" />
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((n) => <Skeleton key={n} className="h-24" />)}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-56" />
        <Skeleton className="h-56" />
      </div>
    </div>
  );
}
