"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Plus, Upload } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { ButtonLink } from "@/components/ui/Button";
import { LockedScreen, Skeleton } from "@/components/ui/Feedback";
import { createClientComponentClient } from "@/lib/supabase";
import type { ScheduleEntry } from "@/lib/types";
import { cn, describeDue, formatTime, minutesOf, timeAgo } from "@/lib/utils";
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
          .limit(4),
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
          .slice(0, 3),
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

  // The class in progress or coming up next; looks ahead through the week if today is done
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

  if (!profile || loading) return <DashboardSkeleton />;
  if (profile.status !== "active") return <LockedScreen title="Dashboard locked" description="Only active users can access the workspace." />;

  const firstName = profile.name.split(" ")[0] || "there";
  const hour = now.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="pb-8">
      {/* ─── Greeting ───────────────────────────────────────────────────── */}
      <header className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-[0.9375rem] text-[var(--fg-muted)]">
            {now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
          </p>
          <h1 className="font-display mt-2 text-[clamp(2.125rem,5vw,3.25rem)] font-bold leading-[1.02]">
            {greeting}, {firstName}
          </h1>
        </div>
        <div className="flex shrink-0 gap-3">
          <ButtonLink href="/tasks" variant="secondary">
            <Plus size={16} /> Add task
          </ButtonLink>
          <ButtonLink href="/vault">
            <Upload size={16} /> Upload notes
          </ButtonLink>
        </div>
      </header>

      {/* ─── Up next: the one thing on the page that is set large ───────── */}
      <section aria-label="Up next" className="mt-12 grid overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border-default)] md:grid-cols-2">
        <div className="p-7 md:p-9">
          <p className="text-sm text-[var(--fg-muted)]">Next class</p>
          {nextClass ? (
            <>
              <p className="font-display mt-5 text-[clamp(1.5rem,2.6vw,2rem)] font-semibold leading-tight">{nextClass.entry.subject}</p>
              <p className="mt-3 text-[0.9375rem] text-[var(--fg-muted)]">
                {nextClass.day === "Today" ? "" : `${nextClass.day}, `}
                {formatTime(nextClass.entry.start_time)} to {formatTime(nextClass.entry.end_time)} in {nextClass.entry.room_no}
              </p>
              <p className="mt-6 text-sm font-medium">
                <ClassStatus entry={nextClass.entry} day={nextClass.day} nowMinutes={nowMinutes} />
              </p>
            </>
          ) : (
            <EmptyLine text="Your timetable is empty." href="/schedule" action="Add your classes" />
          )}
        </div>

        <div className="border-t border-[var(--border-default)] p-7 md:border-l md:border-t-0 md:p-9">
          <p className="text-sm text-[var(--fg-muted)]">Next deadline</p>
          {nextDeadline ? (
            <>
              <p className="font-display mt-5 text-[clamp(1.5rem,2.6vw,2rem)] font-semibold leading-tight">{nextDeadline.title}</p>
              <p className={cn("mt-3 text-[0.9375rem]", describeDue(nextDeadline.dueDate).tone === "error" ? "font-medium text-[var(--error)]" : "text-[var(--fg-muted)]")}>
                {describeDue(nextDeadline.dueDate).label}
              </p>
              <p className="mt-6 text-sm">
                <Link href="/tasks" className="font-medium underline decoration-[var(--border-strong)] underline-offset-4 hover:decoration-[var(--fg-default)]">
                  Open the task board
                </Link>
              </p>
            </>
          ) : (
            <EmptyLine
              text={openTasks.length ? "None of your open tasks has a due date." : "Nothing due. Enjoy it while it lasts."}
              href="/tasks"
              action="Add a task"
            />
          )}
        </div>
      </section>

      {/* ─── Lists ──────────────────────────────────────────────────────── */}
      <div className="mt-16 grid gap-x-16 gap-y-14 lg:grid-cols-2">
        <Section title="Today" href="/schedule" link="Planner">
          {todaysClasses.length === 0 ? (
            <Quiet>No classes today.</Quiet>
          ) : (
            <ul>
              {todaysClasses.map((entry) => {
                const start = minutesOf(entry.start_time);
                const end = minutesOf(entry.end_time);
                const state = nowMinutes >= end ? "done" : nowMinutes >= start ? "now" : "upcoming";
                return (
                  <Row key={entry.id} muted={state === "done"}>
                    <span className="w-20 shrink-0 tabular text-[var(--fg-muted)]">{formatTime(entry.start_time)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{entry.subject}</span>
                      <span className="block truncate text-sm text-[var(--fg-muted)]">
                        {entry.type} in {entry.room_no}
                      </span>
                    </span>
                    {state === "now" ? <span className="shrink-0 rounded-full bg-[var(--fg-default)] px-2.5 py-0.5 text-xs font-medium text-[var(--bg-base)]">Now</span> : null}
                  </Row>
                );
              })}
            </ul>
          )}
        </Section>

        <Section title="Deadlines" href="/tasks" link="Task board">
          {deadlines.length === 0 ? (
            <Quiet>Every task is done.</Quiet>
          ) : (
            <ul>
              {deadlines.slice(0, 4).map((task) => {
                const due = describeDue(task.dueDate);
                return (
                  <Row key={task.id}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{task.title}</span>
                      <span className={cn("block text-sm", due.tone === "error" ? "text-[var(--error)]" : "text-[var(--fg-muted)]")}>{due.label}</span>
                    </span>
                    {task.priority === "High" ? <span className="shrink-0 text-sm font-medium">High priority</span> : null}
                  </Row>
                );
              })}
            </ul>
          )}
        </Section>

        <Section title="New in the Vault" href="/vault" link="Vault">
          {resources.length === 0 ? (
            <Quiet>Nothing uploaded yet.</Quiet>
          ) : (
            <ul>
              {resources.map((resource) => (
                <Row key={resource.id}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{resource.title}</span>
                    <span className="block truncate text-sm text-[var(--fg-muted)]">
                      {resource.category}, from {resource.uploader?.name || "a classmate"}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm text-[var(--fg-faint)]">{timeAgo(resource.created_at)}</span>
                </Row>
              ))}
            </ul>
          )}
        </Section>

        <Section title="In your circles" href="/groups" link="Circles">
          {messages.length === 0 ? (
            <Quiet>No conversations yet.</Quiet>
          ) : (
            <ul>
              {messages.map((message) => {
                const author = message.is_anon ? "Anonymous" : message.sender?.name || "A classmate";
                return (
                  <Row key={message.id} align="start">
                    <Avatar name={author} size={32} className="mt-0.5" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-sm font-medium">
                          {author} <span className="font-normal text-[var(--fg-muted)]">in {message.room?.name || "Global Hub"}</span>
                        </span>
                        <span className="shrink-0 text-sm text-[var(--fg-faint)]">{timeAgo(message.created_at)}</span>
                      </span>
                      <span className="mt-1 line-clamp-2 block text-[0.9375rem] leading-snug text-[var(--fg-muted)]">{message.content}</span>
                    </span>
                  </Row>
                );
              })}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}

/* ─── Pieces ─────────────────────────────────────────────────────────────── */

function ClassStatus({ entry, day, nowMinutes }: { entry: ScheduleEntry; day: string; nowMinutes: number }) {
  if (day !== "Today") return <>{entry.type}</>;
  const start = minutesOf(entry.start_time);
  if (nowMinutes >= start) return <>Happening now</>;
  const wait = start - nowMinutes;
  if (wait < 60) return <>Starts in {wait} minutes</>;
  const hours = Math.floor(wait / 60);
  return <>Starts in {hours} {hours === 1 ? "hour" : "hours"}{wait % 60 ? ` ${wait % 60} min` : ""}</>;
}

function Section({ title, href, link, children }: { title: string; href: string; link: string; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <div className="mb-3 flex items-baseline justify-between gap-4 border-b border-[var(--fg-default)] pb-3">
        <h2 className="font-display text-xl font-semibold">{title}</h2>
        <Link href={href} className="text-sm text-[var(--fg-muted)] underline-offset-4 transition-colors hover:text-[var(--fg-default)] hover:underline">
          {link}
        </Link>
      </div>
      {children}
    </section>
  );
}

function Row({ children, muted, align = "center" }: { children: React.ReactNode; muted?: boolean; align?: "center" | "start" }) {
  return (
    <li
      className={cn(
        "flex gap-4 border-b border-[var(--border-subtle)] py-4 text-[0.9375rem] last:border-b-0",
        align === "center" ? "items-center" : "items-start",
        muted && "opacity-45",
      )}
    >
      {children}
    </li>
  );
}

function Quiet({ children }: { children: React.ReactNode }) {
  return <p className="py-6 text-[0.9375rem] text-[var(--fg-muted)]">{children}</p>;
}

function EmptyLine({ text, href, action }: { text: string; href: string; action: string }) {
  return (
    <div className="mt-5">
      <p className="text-[0.9375rem] text-[var(--fg-muted)]">{text}</p>
      <Link href={href} className="mt-4 inline-block text-sm font-medium underline decoration-[var(--border-strong)] underline-offset-4 hover:decoration-[var(--fg-default)]">
        {action}
      </Link>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div role="status" aria-label="Loading dashboard">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="mt-3 h-11 w-80 max-w-full" />
      <Skeleton className="mt-12 h-56 rounded-[var(--radius-xl)]" />
      <div className="mt-16 grid gap-16 lg:grid-cols-2">
        <Skeleton className="h-56" />
        <Skeleton className="h-56" />
      </div>
    </div>
  );
}
