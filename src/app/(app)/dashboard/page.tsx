"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LockedScreen } from "@/components/ui/Feedback";
import { requestNew } from "@/lib/intent";
import { supabase } from "@/lib/supabase";
import { longDate, minutesOf } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";
import { AddTaskDialog, type NewTask } from "./_parts/AddTaskDialog";
import { CirclesPanel } from "./_parts/CirclesPanel";
import {
  classesOn,
  countTasks,
  firstNameOf,
  loadChats,
  loadFiles,
  loadSchedule,
  loadTasks,
  minutesOfDay,
  pickFact,
  plural,
  rowToTask,
  shortTitle,
  type TaskItem,
  type TaskStatus,
} from "./_parts/data";
import { DeadlinesPanel } from "./_parts/DeadlinesPanel";
import { Figures } from "./_parts/Figures";
import { Greeting } from "./_parts/Greeting";
import { useLiveFeed, useNow, useSource } from "./_parts/hooks";
import { TodayPanel } from "./_parts/TodayPanel";
import { VaultPanel } from "./_parts/VaultPanel";

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Home: "what needs me first today?" The serif greeting states one fact, four figures count
 * what is coming and waiting, the bond-line day draws today, and Deadlines, Vault and Circles
 * hold the rows to act on. Every block loads, fails and retries on its own.
 */
export default function DashboardPage() {
  const { profile } = useAuth();
  const router = useRouter();
  const now = useNow();
  const userId = profile?.status === "active" ? profile.id : null;

  const tasks = useSource(userId, loadTasks);
  const schedule = useSource(userId, loadSchedule);
  const files = useSource(userId, loadFiles);
  const chats = useSource(userId, loadChats);

  const [adding, setAdding] = useState(false);
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(() => new Set());
  const [arrived, setArrived] = useState<ReadonlySet<string>>(() => new Set());

  const onArrive = useCallback((id: string) => setArrived((current) => new Set(current).add(id)), []);
  useLiveFeed({ userId, updateFiles: files.update, updateChats: chats.update, onArrive });

  const openUpload = useCallback(() => requestNew("/vault", router.push), [router]);
  const openAdd = useCallback(() => setAdding(true), []);
  const addButton = useRef<HTMLButtonElement>(null);
  const closeAdd = useCallback(() => setAdding(false), []);
  // The dialog hands focus back to its trigger as it unmounts. When that trigger has gone
  // (Deadlines' empty "Add a task" is replaced by the new row), focus lands on the greeting's
  // Add a task instead. This runs after the commit that removed the dialog, so the dialog's own
  // focus return has already happened (a requestAnimationFrame could fire before that commit).
  const wasAdding = useRef(false);
  useEffect(() => {
    if (adding) {
      wasAdding.current = true;
      return;
    }
    if (!wasAdding.current) return;
    wasAdding.current = false;
    const active = document.activeElement;
    if (!active || active === document.body || !active.isConnected) addButton.current?.focus({ preventScroll: true });
  }, [adding]);

  /* ─── Task actions ─────────────────────────────────────────────────────── */

  const { update: updateTasks } = tasks;

  const setStatus = useCallback(
    (id: string, status: TaskStatus) => updateTasks((list) => list.map((task) => (task.id === id ? { ...task, status } : task))),
    [updateTasks],
  );

  const writeStatus = useCallback(
    (id: string, status: TaskStatus) =>
      supabase.from("tasks").update({ status, updated_at: new Date().toISOString() }).eq("id", id),
    [],
  );

  const restore = useCallback(
    async (task: TaskItem, previous: TaskStatus) => {
      const name = shortTitle(task.title);
      setStatus(task.id, previous);
      const { error } = await writeStatus(task.id, previous);
      if (error) {
        setStatus(task.id, "Completed");
        toast.error(`Couldn't restore ${name}.`, { description: error.message });
      }
    },
    [setStatus, writeStatus],
  );

  const markDone = useCallback(
    async (task: TaskItem) => {
      const previous = task.status;
      const name = shortTitle(task.title);
      setLeaving((current) => new Set(current).add(task.id));
      const settle = new Promise((resolve) => window.setTimeout(resolve, reducedMotion() ? 0 : 180));
      const [{ error }] = await Promise.all([writeStatus(task.id, "Completed"), settle]);
      setLeaving((current) => {
        const next = new Set(current);
        next.delete(task.id);
        return next;
      });
      if (error) {
        toast.error(`Couldn't move ${name} to Done.`, { description: error.message });
        return;
      }
      setStatus(task.id, "Completed");
      toast(`Moved ${name} to Done.`, {
        duration: 5000,
        action: { label: "Undo", onClick: () => void restore(task, previous) },
      });
    },
    [restore, setStatus, writeStatus],
  );

  // Inserted exactly as the Task Board inserts: To do, no notes, the chosen priority and date
  const addTask = useCallback(
    async ({ title, priority, dueDate }: NewTask): Promise<string | null> => {
      if (!profile) return "You are signed out.";
      const { data, error } = await supabase
        .from("tasks")
        .insert({ user_id: profile.id, title, notes: "", priority, status: "Pending", due_date: dueDate || null })
        .select()
        .single();
      if (error || !data) return error?.message ?? "Please try again.";
      const task = rowToTask(data as Record<string, unknown>);
      // The title is the person's own words; drop its closing stop so the toast has one
      const name = title.replace(/[.!?\s]+$/, "") || title;
      updateTasks((list) => [task, ...list]);
      toast(`Added ${name}.`, {
        duration: 5000,
        action: {
          label: "Undo",
          onClick: async () => {
            updateTasks((list) => list.filter((item) => item.id !== task.id));
            const { error: deleteError } = await supabase.from("tasks").delete().eq("id", task.id);
            if (deleteError) {
              updateTasks((list) => [task, ...list]);
              toast.error(`Couldn't remove ${name}.`, { description: deleteError.message });
            }
          },
        },
      });
      return null;
    },
    [profile, updateTasks],
  );

  /* ─── The greeting ─────────────────────────────────────────────────────── */

  const answered = [tasks, schedule, files, chats].every((source) => source.data != null || source.error);
  const fact = useMemo(
    () =>
      userId
        ? pickFact({ now, userId, tasks: tasks.data, schedule: schedule.data, chats: chats.data, files: files.data })
        : null,
    [now, userId, tasks.data, schedule.data, chats.data, files.data],
  );

  const line = useMemo(() => {
    const parts: string[] = [];
    if (schedule.data) {
      const today = classesOn(schedule.data, now);
      const left = today.filter((entry) => minutesOf(entry.end_time) > minutesOfDay(now)).length;
      parts.push(!today.length ? "No classes today" : left ? `${plural(left, "class", "classes")} left today` : "No classes left today");
    }
    if (tasks.data) {
      const counts = countTasks(tasks.data, now);
      const week = counts.week.length;
      parts.push(week ? `${plural(week, "task")} due in the next 7 days` : "nothing due in the next 7 days");
      if (counts.overdue.length) parts.push(`${counts.overdue.length} overdue`);
    }
    const counts = parts.join(", ");
    return `${longDate(now)}.${counts ? ` ${counts.charAt(0).toUpperCase()}${counts.slice(1)}.` : ""}`;
  }, [now, schedule.data, tasks.data]);

  // The line's counts need tasks and the timetable; with no fact, any failed source makes the greeting unsure
  const greetingFailed = Boolean(tasks.error || schedule.error || (!fact && (files.error || chats.error)));
  const failedSources = [tasks, schedule, files, chats].filter((source) => source.error);
  // "Last updated" is when the oldest of the failed sources last loaded, if it ever did
  const lastGood =
    failedSources
      .map((source) => source.updatedAt)
      .filter((date): date is Date => Boolean(date))
      .sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
  const retryFailed = () => failedSources.forEach((source) => source.retry());

  if (profile && profile.status !== "active") {
    return <LockedScreen title="Dashboard locked" description="Only active users can access the workspace." />;
  }

  return (
    <div className="pb-2">
      <Greeting
        firstName={firstNameOf(profile?.name)}
        fact={fact}
        ready={Boolean(userId) && answered}
        failed={answered && greetingFailed}
        lastUpdated={lastGood}
        onRetry={retryFailed}
        line={line}
        onAddTask={openAdd}
        addButtonRef={addButton}
        onUpload={openUpload}
      />

      <div className="@container">
        <div className="grid grid-cols-12 gap-4">
          <Figures now={now} schedule={schedule} tasks={tasks} chats={chats} files={files} />
          <TodayPanel now={now} schedule={schedule} tasks={tasks} />
          <DeadlinesPanel now={now} tasks={tasks} leaving={leaving} onMarkDone={markDone} onAddTask={openAdd} />
          <VaultPanel userId={userId ?? ""} files={files} arrived={arrived} onUpload={openUpload} />
          <CirclesPanel userId={userId ?? ""} chats={chats} />
        </div>
      </div>

      {adding ? <AddTaskDialog onClose={closeAdd} onSubmit={addTask} /> : null}
    </div>
  );
}
