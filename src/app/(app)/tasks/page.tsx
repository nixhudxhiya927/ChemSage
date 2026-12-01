"use client";

import { useEffect, useMemo, useState } from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCorners, useDraggable, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragStartEvent,
} from "@dnd-kit/core";
import { ArrowLeft, ArrowRight, CalendarDays, FlaskConical, GripVertical, ListChecks, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { PriorityBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, InlineAlert, LockedScreen, Skeleton } from "@/components/ui/Feedback";
import { Input, Select } from "@/components/ui/Input";
import { createClientComponentClient } from "@/lib/supabase";
import { cn, describeDue } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";
import { useNewIntent } from "@/lib/intent";

type Status = "Pending" | "In Progress" | "Completed";
type Priority = "High" | "Medium" | "Low";

interface TaskItem {
  id: string;
  title: string;
  notes: string;
  priority: Priority;
  status: Status;
  dueDate: string | null;
  createdAt: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function rowToTask(row: any): TaskItem {
  return {
    id: row.id,
    title: row.title,
    notes: row.notes || "",
    priority: row.priority,
    status: row.status,
    dueDate: row.due_date || null,
    createdAt: row.created_at,
  };
}

const COLUMNS: Array<{ status: Status; label: string; color: string; empty: string }> = [
  { status: "Pending", label: "To do", color: "var(--fg-faint)", empty: "Nothing waiting. Add a task above." },
  { status: "In Progress", label: "In progress", color: "var(--info)", empty: "Drag a card here when you start on it." },
  { status: "Completed", label: "Done", color: "var(--success)", empty: "Finished work lands here." },
];

const PRIORITY_RANK: Record<Priority, number> = { High: 0, Medium: 1, Low: 2 };
const toneClass = { error: "text-[var(--error)]", warning: "text-[var(--warning)]", neutral: "text-[var(--fg-faint)]" } as const;

const localStorageKey = (profileId: string) => `chemsage.tasks.${profileId}`;
const supabase = createClientComponentClient();

const TEMPLATES = {
  study: [
    { title: "Review this week's lecture notes", notes: "Summarise each lecture in five lines.", priority: "High", status: "Pending" },
    { title: "Work through the problem set", notes: "Attempt every question before checking answers.", priority: "Medium", status: "Pending" },
  ],
  lab: [
    { title: "Write the lab report", notes: "Data tables, graphs and error analysis.", priority: "High", status: "In Progress" },
    { title: "Submit the prelab", notes: "Due before the next lab session.", priority: "High", status: "Pending" },
  ],
} as const;

export default function TaskBoardPage() {
  const { profile } = useAuth();
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<Priority>("Medium");
  const [dueDate, setDueDate] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);

  useNewIntent(() => document.getElementById("new-task")?.focus());

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  // Load tasks, migrating any that an older version kept in localStorage
  useEffect(() => {
    if (!profile) return;
    if (profile.status !== "active") {
      setLoading(false);
      return;
    }

    const loadTasks = async () => {
      try {
        const lsKey = localStorageKey(profile.id);
        const localData = window.localStorage.getItem(lsKey);
        if (localData) {
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const parsed = JSON.parse(localData) as any[];
            if (Array.isArray(parsed) && parsed.length > 0) {
              await supabase.from("tasks").insert(
                parsed.map((p) => ({
                  user_id: profile.id,
                  title: p.title || "Untitled",
                  notes: p.notes || "",
                  priority: p.priority || "Medium",
                  status: p.status || (p.done ? "Completed" : "Pending"),
                  due_date: p.dueDate || null,
                })),
              );
            }
          } catch {
            /* ignore malformed legacy data */
          }
          window.localStorage.removeItem(lsKey);
        }

        const { data, error: fetchError } = await supabase
          .from("tasks")
          .select("*")
          .eq("user_id", profile.id)
          .order("created_at", { ascending: false });

        if (fetchError) setError(fetchError.message);
        else setTasks((data || []).map(rowToTask));
      } catch {
        setError("Failed to load tasks.");
      } finally {
        setLoading(false);
      }
    };

    void loadTasks();
  }, [profile]);

  const query = searchQuery.trim().toLowerCase();
  const visible = useMemo(
    () => tasks.filter((t) => !query || t.title.toLowerCase().includes(query) || t.notes.toLowerCase().includes(query)),
    [tasks, query],
  );

  /** Within a column: dated tasks first (soonest first), then by priority. */
  const byColumn = useMemo(() => {
    const sorted = [...visible].sort((a, b) => {
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate && !b.dueDate) return -1;
      if (!a.dueDate && b.dueDate) return 1;
      return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    });
    return Object.fromEntries(COLUMNS.map((c) => [c.status, sorted.filter((t) => t.status === c.status)])) as Record<Status, TaskItem[]>;
  }, [visible]);

  const stats = useMemo(() => {
    const done = tasks.filter((t) => t.status === "Completed").length;
    const overdue = tasks.filter((t) => t.status !== "Completed" && describeDue(t.dueDate).label.startsWith("Overdue")).length;
    const high = tasks.filter((t) => t.status !== "Completed" && t.priority === "High").length;
    return { done, total: tasks.length, overdue, high, rate: tasks.length ? Math.round((done / tasks.length) * 100) : 0 };
  }, [tasks]);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || !profile) return;

    const tempId = `temp-${Date.now()}`;
    setTasks((current) => [
      { id: tempId, title: cleanTitle, notes: "", priority, status: "Pending", dueDate: dueDate || null, createdAt: new Date().toISOString() },
      ...current,
    ]);
    setTitle("");
    setDueDate("");
    setPriority("Medium");

    const { data, error: insertError } = await supabase
      .from("tasks")
      .insert({ user_id: profile.id, title: cleanTitle, notes: "", priority, status: "Pending", due_date: dueDate || null })
      .select()
      .single();

    if (insertError) {
      setTasks((current) => current.filter((t) => t.id !== tempId));
      toast.error("Couldn't add the task", { description: insertError.message });
    } else if (data) {
      setTasks((current) => current.map((t) => (t.id === tempId ? rowToTask(data) : t)));
    }
  };

  const updateTaskStatus = async (id: string, newStatus: Status) => {
    const task = tasks.find((t) => t.id === id);
    if (!task || task.status === newStatus) return;
    const previous = tasks;
    setTasks((current) => current.map((t) => (t.id === id ? { ...t, status: newStatus } : t)));

    const { error: updateError } = await supabase
      .from("tasks")
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq("id", id);

    if (updateError) {
      setTasks(previous);
      toast.error("Couldn't move the task", { description: updateError.message });
    } else if (newStatus === "Completed") {
      toast.success("Marked as done", { description: task.title });
    }
  };

  const deleteTask = async (id: string) => {
    const task = tasks.find((t) => t.id === id);
    if (!task) return;
    setTasks((current) => current.filter((t) => t.id !== id));

    const { error: deleteError } = await supabase.from("tasks").delete().eq("id", id);
    if (deleteError) {
      setTasks((current) => [task, ...current]);
      toast.error("Couldn't delete the task", { description: deleteError.message });
      return;
    }

    toast("Task deleted", {
      description: task.title,
      action: {
        label: "Undo",
        onClick: async () => {
          if (!profile) return;
          const { data } = await supabase
            .from("tasks")
            .insert({ user_id: profile.id, title: task.title, notes: task.notes, priority: task.priority, status: task.status, due_date: task.dueDate })
            .select()
            .single();
          if (data) setTasks((current) => [rowToTask(data), ...current]);
        },
      },
    });
  };

  const addTemplate = async (type: keyof typeof TEMPLATES) => {
    if (!profile) return;
    const rows = TEMPLATES[type].map((row) => ({ ...row, user_id: profile.id, due_date: null }));
    const { data, error: insertError } = await supabase.from("tasks").insert(rows).select();
    if (insertError) setError(insertError.message);
    else if (data) setTasks((current) => [...data.map(rowToTask), ...current]);
  };

  const onDragStart = (event: DragStartEvent) => setActiveId(String(event.active.id));
  const onDragEnd = (event: DragEndEvent) => {
    setActiveId(null);
    const target = event.over?.id as Status | undefined;
    if (target) void updateTaskStatus(String(event.active.id), target);
  };

  if (!profile) return <BoardSkeleton />;
  if (profile.status !== "active") return <LockedScreen title="Task board locked" description="Only approved accounts can manage tasks." />;

  const activeTask = activeId ? tasks.find((t) => t.id === activeId) : null;

  return (
    <div>
      <PageHeader
        title="Task Board"
        description="Lab reports, assignments and quiz prep. Drag a card between columns as you work through it."
        action={
          <div className="relative w-full sm:w-64">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--fg-faint)]" />
            <Input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search tasks" aria-label="Search tasks" className="pl-9" />
          </div>
        }
      />

      {/* Quick add */}
      <Card padding="compact" className="mb-5">
        <form onSubmit={handleCreateTask} className="flex flex-col gap-2.5 md:flex-row md:items-center">
          <label htmlFor="new-task" className="sr-only">New task</label>
          <div className="relative flex-1">
            <Plus size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--fg-faint)]" />
            <Input id="new-task" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a task, e.g. “Finish CY1021 lab report”" className="h-10 pl-9" maxLength={200} />
          </div>
          <div className="grid grid-cols-[1fr_auto_auto] gap-2.5 md:flex">
            <label className="sr-only" htmlFor="new-task-due">Due date</label>
            <Input id="new-task-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="h-10 md:w-40" />
            <label className="sr-only" htmlFor="new-task-priority">Priority</label>
            <Select id="new-task-priority" value={priority} onChange={(e) => setPriority(e.target.value as Priority)} className="h-10 w-28">
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </Select>
            <Button type="submit" disabled={!title.trim()} className="h-10">
              Add
            </Button>
          </div>
        </form>
      </Card>

      <InlineAlert tone="error" message={error} className="mb-5" />

      {/* Summary strip */}
      {tasks.length > 0 ? (
        <div className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-3 text-[0.8125rem]">
          <div className="flex min-w-[220px] flex-1 items-center gap-3">
            <div
              role="progressbar"
              aria-label="Tasks completed"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={stats.rate}
              className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--tint-3)]"
            >
              <div className="h-full rounded-full bg-[var(--success)] transition-[width] duration-500" style={{ width: `${stats.rate}%` }} />
            </div>
            <span className="tabular shrink-0 font-semibold">
              {stats.done}/{stats.total} done
            </span>
          </div>
          {stats.high > 0 ? <span className="font-semibold text-[var(--error)]">{stats.high} high priority</span> : null}
          {stats.overdue > 0 ? <span className="font-semibold text-[var(--error)]">{stats.overdue} overdue</span> : null}
        </div>
      ) : null}

      {loading ? (
        <BoardSkeleton />
      ) : !tasks.length ? (
        <EmptyState
          icon={ListChecks}
          title="Your board is empty"
          description="Add your first task above, or start from a template."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="secondary" onClick={() => addTemplate("study")}>
                <ListChecks size={16} /> Study week
              </Button>
              <Button variant="secondary" onClick={() => addTemplate("lab")}>
                <FlaskConical size={16} /> Lab week
              </Button>
            </div>
          }
        />
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
          <div className="grid items-start gap-4 md:grid-cols-3">
            {COLUMNS.map((column) => (
              <Column key={column.status} column={column} count={byColumn[column.status].length}>
                {byColumn[column.status].length === 0 ? (
                  <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-default)] px-4 py-6 text-center text-xs text-[var(--fg-faint)]">
                    {query ? "No matching tasks." : column.empty}
                  </p>
                ) : (
                  byColumn[column.status].map((task) => (
                    <TaskCard key={task.id} task={task} onUpdate={updateTaskStatus} onDelete={deleteTask} hidden={task.id === activeId} />
                  ))
                )}
              </Column>
            ))}
          </div>

          <DragOverlay dropAnimation={{ duration: 180, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }}>
            {activeTask ? <TaskCardBody task={activeTask} lifted /> : null}
          </DragOverlay>
        </DndContext>
      )}
    </div>
  );
}

/* ─── Board pieces ───────────────────────────────────────────────────────── */

function Column({ column, count, children }: { column: (typeof COLUMNS)[number]; count: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: column.status });
  return (
    <section
      ref={setNodeRef}
      aria-label={column.label}
      className={cn(
        "flex min-h-40 flex-col gap-2.5 rounded-[var(--radius-lg)] border p-2.5 transition-colors",
        isOver ? "border-[var(--accent)] bg-[var(--accent-muted)]" : "border-[var(--border-default)] bg-[var(--tint-1)]",
      )}
    >
      <header className="flex items-center justify-between px-1.5 pb-0.5 pt-1">
        <h2 className="flex items-center gap-2 text-[0.8125rem] font-semibold">
          <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: column.color }} />
          {column.label}
        </h2>
        <span className="tabular rounded-full bg-[var(--bg-raised)] px-2 py-0.5 text-xs font-semibold text-[var(--fg-muted)] shadow-[var(--elev-sm)]">{count}</span>
      </header>
      {children}
    </section>
  );
}

function TaskCard({
  task, onUpdate, onDelete, hidden,
}: {
  task: TaskItem;
  onUpdate: (id: string, status: Status) => void;
  onDelete: (id: string) => void;
  hidden: boolean;
}) {
  const { attributes, listeners, setNodeRef } = useDraggable({ id: task.id, disabled: task.id.startsWith("temp-") });
  const back: Status | null = task.status === "Completed" ? "In Progress" : task.status === "In Progress" ? "Pending" : null;
  const forward: Status | null = task.status === "Pending" ? "In Progress" : task.status === "In Progress" ? "Completed" : null;

  return (
    <div ref={setNodeRef} className={cn("transition-opacity", hidden && "opacity-30")}>
      <TaskCardBody
        task={task}
        handle={
          <button
            type="button"
            {...listeners}
            {...attributes}
            aria-label={`Move “${task.title}”`}
            className="-ml-1 flex h-7 w-5 shrink-0 cursor-grab touch-none items-center justify-center rounded text-[var(--fg-faint)] hover:text-[var(--fg-default)] active:cursor-grabbing"
          >
            <GripVertical size={15} />
          </button>
        }
        actions={
          <div className="flex items-center gap-0.5">
            {back ? (
              <CardAction label={`Move to ${back === "Pending" ? "To do" : "In progress"}`} onClick={() => onUpdate(task.id, back)}>
                <ArrowLeft size={14} />
              </CardAction>
            ) : null}
            {forward ? (
              <CardAction label={`Move to ${forward === "Completed" ? "Done" : "In progress"}`} onClick={() => onUpdate(task.id, forward)}>
                <ArrowRight size={14} />
              </CardAction>
            ) : (
              <CardAction label="Reopen" onClick={() => onUpdate(task.id, "Pending")}>
                <RotateCcw size={14} />
              </CardAction>
            )}
            <CardAction label="Delete task" danger onClick={() => onDelete(task.id)}>
              <Trash2 size={14} />
            </CardAction>
          </div>
        }
      />
    </div>
  );
}

function TaskCardBody({ task, handle, actions, lifted }: { task: TaskItem; handle?: React.ReactNode; actions?: React.ReactNode; lifted?: boolean }) {
  const done = task.status === "Completed";
  const due = describeDue(task.dueDate);

  return (
    <article
      className={cn(
        "group rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-raised)] p-3 transition-shadow",
        lifted ? "rotate-[1.5deg] shadow-[var(--elev-lg)]" : "shadow-[var(--elev-sm)] hover:shadow-[var(--elev-md)]",
      )}
    >
      <div className="flex items-start gap-1.5">
        {handle}
        <div className="min-w-0 flex-1">
          <h3 className={cn("text-[0.8125rem] font-semibold leading-snug", done && "text-[var(--fg-faint)] line-through")}>{task.title}</h3>
          {task.notes ? <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--fg-muted)]">{task.notes}</p> : null}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <PriorityBadge priority={task.priority} />
          {task.dueDate ? (
            <span className={cn("flex min-w-0 items-center gap-1 truncate text-xs font-medium", done ? "text-[var(--fg-faint)]" : toneClass[due.tone])}>
              <CalendarDays size={12} className="shrink-0" />
              <span className="truncate">{done ? new Date(task.dueDate).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : due.label}</span>
            </span>
          ) : null}
        </div>
        {actions ? <div className="shrink-0 opacity-100 transition-opacity md:opacity-0 md:focus-within:opacity-100 md:group-hover:opacity-100">{actions}</div> : null}
      </div>
    </article>
  );
}

function CardAction({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        "flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--fg-faint)] transition-colors",
        danger ? "hover:bg-[var(--error-muted)] hover:text-[var(--error)]" : "hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-default)]",
      )}
    >
      {children}
    </button>
  );
}

function BoardSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-3" role="status" aria-label="Loading tasks">
      {[0, 1, 2].map((n) => (
        <div key={n} className="space-y-2.5">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ))}
    </div>
  );
}
