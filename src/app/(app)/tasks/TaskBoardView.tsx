"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button, IconButton } from "@/components/ui/Button";
import { EmptyState, ErrorBlock, LockedScreen } from "@/components/ui/Feedback";
import { PageHeader, ProgressBar, UnderlineTabs } from "@/components/ui/Kit";
import { ConfirmDialog } from "@/components/ui/Modal";
import { useNewIntent } from "@/lib/intent";
import { createClientComponentClient } from "@/lib/supabase";
import { clockTime, cn } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";
import { EditTaskDialog, type TaskPatch } from "./EditTaskDialog";
import { QuickAdd } from "./QuickAdd";
import { BoardColumn, ColumnSkeleton, LiftedCard, TaskCard } from "./TaskCard";
import {
  STATUSES,
  TEMPLATES,
  boardFinding,
  plural,
  rowToTask,
  sortColumn,
  statusLabel,
  taskName,
  type Priority,
  type Status,
  type TaskItem,
  type TaskRow,
  type TemplateKey,
} from "./model";
import { PHONE_QUERY, REDUCED_MOTION_QUERY, useMediaQuery } from "./useMediaQuery";

const supabase = createClientComponentClient();
const localStorageKey = (profileId: string) => `chemsage.tasks.${profileId}`;
const UNDO_MS = 5000;
const SETTLE = { duration: 180, easing: "cubic-bezier(0.16, 1, 0.3, 1)" };

/** Keyboard drag: the left and right arrows jump the lifted card to the neighbouring column. */
const columnCoordinates: KeyboardCoordinateGetter = (event, { currentCoordinates, context }) => {
  const step = event.code === "ArrowRight" ? 1 : event.code === "ArrowLeft" ? -1 : 0;
  if (!step) return undefined;
  event.preventDefault();
  const from = (context.over?.id as Status | undefined) ?? (context.active?.data.current?.status as Status | undefined);
  if (!from) return currentCoordinates;
  const index = STATUSES.indexOf(from);
  const target = STATUSES[Math.min(STATUSES.length - 1, Math.max(0, index + step))];
  const rect = context.droppableRects.get(target);
  const card = context.collisionRect;
  if (!rect || !card) return currentCoordinates;
  return { x: rect.left + (rect.width - card.width) / 2, y: rect.top + 52 };
};

/** The column under the pointer; for the keyboard, the column the lifted card overlaps most. */
const detectColumn: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : rectIntersection(args);
};

export function TaskBoardView() {
  const { profile } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const linkedId = params.get("task");

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [lastLoaded, setLastLoaded] = useState<Date | null>(null);
  const [query, setQuery] = useState("");
  const [phoneSearch, setPhoneSearch] = useState(false);
  const [phoneColumn, setPhoneColumn] = useState<Status>("Pending");
  const [activeId, setActiveId] = useState<string | null>(null);
  /** Keys of cards added in this visit: they sit at the top of To do */
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set());
  /** Keys of cards fading in right now (once) */
  const [arriving, setArriving] = useState<ReadonlySet<string>>(() => new Set());
  const [editId, setEditId] = useState<string | null>(null);
  const [dismissedLink, setDismissedLink] = useState<string | null>(null);
  const [confirmTask, setConfirmTask] = useState<TaskItem | null>(null);
  const [templateBusy, setTemplateBusy] = useState<TemplateKey | null>(null);
  const isPhone = useMediaQuery(PHONE_QUERY);
  const reducedMotion = useMediaQuery(REDUCED_MOTION_QUERY);

  const searchToggleRef = useRef<HTMLButtonElement>(null);
  const linkRef = useRef(linkedId);
  useEffect(() => {
    linkRef.current = linkedId;
  });

  useNewIntent(() => document.getElementById("new-task")?.focus());

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] },
      coordinatesGetter: columnCoordinates,
    }),
  );

  /* ─── Load, migrating any tasks an older version kept in localStorage ─── */
  const loadTasks = useCallback(async (profileId: string) => {
    try {
      const lsKey = localStorageKey(profileId);
      const localData = window.localStorage.getItem(lsKey);
      if (localData) {
        try {
          const parsed = JSON.parse(localData) as Array<Record<string, unknown>>;
          if (Array.isArray(parsed) && parsed.length > 0) {
            await supabase.from("tasks").insert(
              parsed.map((p) => ({
                user_id: profileId,
                title: (p.title as string) || "Untitled",
                notes: (p.notes as string) || "",
                priority: (p.priority as string) || "Medium",
                status: (p.status as string) || (p.done ? "Completed" : "Pending"),
                due_date: (p.dueDate as string) || null,
              })),
            );
          }
        } catch {
          /* ignore malformed legacy data */
        }
        window.localStorage.removeItem(lsKey);
      }

      const { data, error } = await supabase
        .from("tasks")
        .select("*")
        .eq("user_id", profileId)
        .order("created_at", { ascending: false });

      if (error) {
        setFailed(true);
      } else {
        const rows = (Array.isArray(data) ? data : []) as TaskRow[];
        setTasks(rows.map((row) => rowToTask(row)));
        setFailed(false);
        setLastLoaded(new Date());
        const link = linkRef.current;
        if (link && !rows.some((row) => row.id === link)) toast("That task is no longer on your board.");
      }
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!profile || profile.status !== "active") return;
    void loadTasks(profile.id);
  }, [profile, loadTasks]);

  const retry = () => {
    if (!profile) return;
    if (!tasks.length) setLoading(true);
    setFailed(false);
    void loadTasks(profile.id);
  };

  /* ─── Derived ─── */
  const q = query.trim().toLowerCase();
  const columns = useMemo(() => {
    const visible = q ? tasks.filter((t) => t.title.toLowerCase().includes(q) || t.notes.toLowerCase().includes(q)) : tasks;
    return Object.fromEntries(STATUSES.map((status) => [status, sortColumn(visible.filter((t) => t.status === status), status, fresh)])) as Record<
      Status,
      TaskItem[]
    >;
  }, [tasks, q, fresh]);

  const done = tasks.filter((t) => t.status === "Completed").length;
  const finding = boardFinding(tasks);

  /* ─── Arrivals: a new card fades in and rises 6px once ─── */
  const markArriving = (keys: string[]) => {
    setFresh((current) => new Set([...current, ...keys]));
    setArriving((current) => new Set([...current, ...keys]));
    window.setTimeout(() => {
      setArriving((current) => {
        const next = new Set(current);
        keys.forEach((key) => next.delete(key));
        return next;
      });
    }, 400);
  };

  /* ─── Mutations ─── */
  const addTask = async (title: string, priority: Priority, dueDate: string | null) => {
    if (!profile) return;
    const tempId = `temp-${Date.now()}`;
    const stamp = new Date().toISOString();
    setTasks((current) => [
      { id: tempId, key: tempId, title, notes: "", priority, status: "Pending", dueDate, createdAt: stamp, updatedAt: stamp },
      ...current,
    ]);
    markArriving([tempId]);
    setPhoneColumn("Pending");

    const { data, error } = await supabase
      .from("tasks")
      .insert({ user_id: profile.id, title, notes: "", priority, status: "Pending", due_date: dueDate })
      .select()
      .single();

    if (error || !data) {
      setTasks((current) => current.filter((t) => t.id !== tempId));
      toast.error("Couldn't add the task.", { description: error?.message });
      return;
    }
    setTasks((current) => current.map((t) => (t.id === tempId ? rowToTask(data as TaskRow, tempId) : t)));
  };

  const writeStatus = async (task: TaskItem, status: Status, updatedAt: string | null, stamp: string) => {
    const before = { status: task.status, updatedAt: task.updatedAt };
    setTasks((current) => current.map((t) => (t.id === task.id ? { ...t, status, updatedAt } : t)));
    const { error } = await supabase.from("tasks").update({ status, updated_at: stamp }).eq("id", task.id);
    if (error) {
      setTasks((current) => current.map((t) => (t.id === task.id ? { ...t, ...before } : t)));
      toast.error("Couldn't move the task.", { description: error.message });
      return false;
    }
    return true;
  };

  const moveTask = async (task: TaskItem, status: Status) => {
    if (task.status === status || task.id.startsWith("temp-")) return;
    const stamp = new Date().toISOString();
    const ok = await writeStatus(task, status, stamp, stamp);
    if (!ok) return;
    toast(`Moved ${taskName(task.title)} to ${statusLabel(status)}.`, {
      duration: UNDO_MS,
      action: {
        label: "Undo",
        onClick: () => void writeStatus({ ...task, status, updatedAt: stamp }, task.status, task.updatedAt, task.updatedAt ?? new Date().toISOString()),
      },
    });
  };

  const saveTask = async (task: TaskItem, patch: TaskPatch) => {
    const statusChanged = patch.status !== task.status;
    const stamp = new Date().toISOString();
    const updated: TaskItem = { ...task, ...patch, updatedAt: statusChanged ? stamp : task.updatedAt };
    setTasks((current) => current.map((t) => (t.id === task.id ? updated : t)));
    const { error } = await supabase
      .from("tasks")
      .update({
        title: patch.title,
        notes: patch.notes,
        priority: patch.priority,
        status: patch.status,
        due_date: patch.dueDate,
        ...(statusChanged ? { updated_at: stamp } : {}),
      })
      .eq("id", task.id);
    if (error) {
      setTasks((current) => current.map((t) => (t.id === task.id ? task : t)));
      toast.error("Couldn't save the task.", { description: error.message });
      return false;
    }
    toast(`Saved ${taskName(patch.title)}.`);
    return true;
  };

  const deleteTask = async (task: TaskItem) => {
    setConfirmTask(null);
    setTasks((current) => current.filter((t) => t.id !== task.id));
    const { error } = await supabase.from("tasks").delete().eq("id", task.id);
    if (error) {
      setTasks((current) => [task, ...current]);
      toast.error("Couldn't delete the task.", { description: error.message });
      return;
    }
    toast(`Deleted ${taskName(task.title)}.`, {
      duration: UNDO_MS,
      action: {
        label: "Undo",
        onClick: async () => {
          if (!profile) return;
          const { data, error: restoreError } = await supabase
            .from("tasks")
            .insert({ user_id: profile.id, title: task.title, notes: task.notes, priority: task.priority, status: task.status, due_date: task.dueDate })
            .select()
            .single();
          if (restoreError || !data) {
            toast.error("Couldn't restore the task.", { description: restoreError?.message });
            return;
          }
          setTasks((current) => [rowToTask(data as TaskRow, task.key), ...current]);
        },
      },
    });
  };

  const addTemplate = async (key: TemplateKey) => {
    if (!profile || templateBusy) return;
    setTemplateBusy(key);
    const rows = TEMPLATES[key].tasks.map((task) => ({ ...task, status: "Pending", due_date: null, user_id: profile.id }));
    const { data, error } = await supabase.from("tasks").insert(rows).select();
    setTemplateBusy(null);
    if (error || !Array.isArray(data)) {
      toast.error("Couldn't add the template.", { description: error?.message });
      return;
    }
    const added = (data as TaskRow[]).map((row) => rowToTask(row));
    setTasks((current) => [...added, ...current]);
    markArriving(added.map((t) => t.key));
    setPhoneColumn("Pending");
  };

  /* ─── Edit dialog, also opened by /tasks?task=<id> ─── */
  const activeLink = linkedId && linkedId !== dismissedLink ? linkedId : null;
  const editTargetId = editId ?? activeLink;
  const editTask = editTargetId ? (tasks.find((t) => t.id === editTargetId) ?? null) : null;
  const editOpen = Boolean(editTargetId) && (editTask != null || loading);

  const closeEdit = () => {
    setEditId(null);
    if (activeLink) {
      setDismissedLink(activeLink);
      const next = new URLSearchParams(params.toString());
      next.delete("task");
      const rest = next.toString();
      router.replace(rest ? `${pathname}?${rest}` : pathname, { scroll: false });
    }
  };

  const askDelete = (task: TaskItem) => {
    if (editOpen) closeEdit();
    setConfirmTask(task);
  };

  /* ─── Drag and drop ─── */
  const titleOf = (id: string | number) => tasks.find((t) => t.id === String(id))?.title ?? "The task";
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${titleOf(active.id)}. Use the left and right arrow keys to choose a column.`,
    onDragOver: ({ active, over }) =>
      over ? `${titleOf(active.id)} is over ${statusLabel(over.id as Status)}.` : `${titleOf(active.id)} is not over a column.`,
    onDragEnd: ({ active, over }) => {
      if (!over) return `${titleOf(active.id)} was put back.`;
      return active.data.current?.status === over.id
        ? `${titleOf(active.id)} stays in ${statusLabel(over.id as Status)}.`
        : `Moved ${titleOf(active.id)} to ${statusLabel(over.id as Status)}.`;
    },
    onDragCancel: ({ active }) => `Cancelled. ${titleOf(active.id)} stays where it was.`,
  };

  const onDragStart = (event: DragStartEvent) => setActiveId(String(event.active.id));
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveId(null);
    if (!over) return;
    const task = tasks.find((t) => t.id === String(active.id));
    if (task) void moveTask(task, over.id as Status);
  };

  /* ─── Render ─── */
  if (profile && profile.status !== "active") {
    return <LockedScreen title="Task board locked" description="Only approved accounts can manage tasks." />;
  }

  const showSkeleton = !profile || (loading && !tasks.length);
  const activeTask = activeId ? tasks.find((t) => t.id === activeId) : null;
  const updated = lastLoaded ? clockTime(lastLoaded) : undefined;

  const search = (
    <>
      <SearchField value={query} onChange={setQuery} className="hidden w-60 sm:block" />
      <IconButton
        ref={searchToggleRef}
        className="sm:hidden"
        aria-label={phoneSearch ? "Close search" : "Search tasks"}
        aria-expanded={phoneSearch}
        aria-controls={phoneSearch ? "task-search-phone" : undefined}
        onClick={() => {
          if (phoneSearch) setQuery("");
          setPhoneSearch((open) => !open);
        }}
      >
        {phoneSearch ? <X size={16} strokeWidth={1.5} aria-hidden="true" /> : <Search size={16} strokeWidth={1.5} aria-hidden="true" />}
      </IconButton>
    </>
  );

  return (
    <div>
      <PageHeader
        title="Task Board"
        finding={showSkeleton ? <span aria-hidden="true" className="skeleton inline-block h-4 w-64 max-w-full align-middle" /> : failed && !tasks.length ? undefined : finding}
        actions={search}
      >
        {phoneSearch ? (
          <div id="task-search-phone" className="mt-3 sm:hidden">
            <SearchField
              value={query}
              onChange={setQuery}
              autoFocus
              onEscapeEmpty={() => {
                // Esc on an empty phone field closes it and hands focus back to the icon
                setPhoneSearch(false);
                searchToggleRef.current?.focus();
              }}
            />
          </div>
        ) : null}
        {showSkeleton ? (
          <div aria-hidden="true" className="mt-4 sm:max-w-[356px]">
            <span className="skeleton block h-1" />
            <span className="mt-1.5 flex justify-between">
              <span className="skeleton block h-4 w-12" />
              <span className="skeleton block h-4 w-12" />
            </span>
          </div>
        ) : (
          <ProgressBar
            className="mt-4 sm:max-w-[356px]"
            value={done}
            max={tasks.length}
            startLabel={`${done} done`}
            endLabel={plural(tasks.length, "task")}
            label="Tasks done"
          />
        )}
      </PageHeader>

      <QuickAdd onAdd={(title, priority, dueDate) => void addTask(title, priority, dueDate)} />

      <div className="mt-4">
        {showSkeleton ? (
          <BoardSkeleton phoneColumn={phoneColumn} />
        ) : failed && !tasks.length ? (
          <div className="panel">
            <ErrorBlock what="your tasks" lastUpdated={updated} onRetry={retry} />
          </div>
        ) : (
          <>
            {failed ? <ErrorBlock what="your tasks" lastUpdated={updated} onRetry={retry} className="mb-3" /> : null}

            {tasks.length === 0 ? (
              <EmptyState
                className="mb-4"
                title="Nothing on the board."
                description="Start from a lab report, a problem set or quiz prep."
                action={
                  <div className="mt-2 flex w-full flex-col gap-1 sm:flex-row sm:justify-center">
                    {(Object.keys(TEMPLATES) as TemplateKey[]).map((key) => (
                      <Button
                        key={key}
                        variant="secondary"
                        block={isPhone}
                        loading={templateBusy === key}
                        disabled={templateBusy != null && templateBusy !== key}
                        onClick={() => void addTemplate(key)}
                      >
                        {TEMPLATES[key].label}
                      </Button>
                    ))}
                  </div>
                }
              />
            ) : null}

            <UnderlineTabs
              className="mb-4 sm:hidden"
              label="Columns"
              value={phoneColumn}
              onChange={setPhoneColumn}
              tabs={STATUSES.map((status) => ({ value: status, label: statusLabel(status), count: columns[status].length }))}
            />

            <DndContext
              sensors={sensors}
              collisionDetection={detectColumn}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              onDragCancel={() => setActiveId(null)}
              accessibility={{
                announcements,
                screenReaderInstructions: {
                  draggable:
                    "Press Enter to edit this task. To move it, press Space to lift it, the left and right arrow keys to choose a column, Space to drop it, or Escape to cancel.",
                },
              }}
            >
              <div className="grid gap-4 sm:grid-cols-3">
                {STATUSES.map((status) => (
                  <BoardColumn
                    key={status}
                    status={status}
                    count={columns[status].length}
                    hiddenOnPhone={status !== phoneColumn}
                    filtered={Boolean(q)}
                  >
                    {columns[status].map((task) => (
                      <li key={task.key}>
                        <TaskCard
                          task={task}
                          fresh={arriving.has(task.key)}
                          dragDisabled={isPhone}
                          dragging={activeId != null}
                          onEdit={(t) => setEditId(t.id)}
                          onMove={(t, s) => void moveTask(t, s)}
                          onDelete={askDelete}
                        />
                      </li>
                    ))}
                  </BoardColumn>
                ))}
              </div>
              <DragOverlay dropAnimation={reducedMotion ? null : SETTLE}>{activeTask ? <LiftedCard task={activeTask} /> : null}</DragOverlay>
            </DndContext>
          </>
        )}
      </div>

      <EditTaskDialog open={editOpen} task={editTask} loading={loading} onClose={closeEdit} onSave={saveTask} onDelete={askDelete} />

      <ConfirmDialog
        open={confirmTask != null}
        onClose={() => setConfirmTask(null)}
        onConfirm={() => confirmTask && void deleteTask(confirmTask)}
        title={confirmTask ? `Delete ${confirmTask.title}?` : "Delete task?"}
        description="It leaves your board. You can undo for 5 seconds."
        confirmLabel="Delete task"
      />
    </div>
  );
}

/* ═══ Pieces ═════════════════════════════════════════════════════════════════ */

function SearchField({
  value,
  onChange,
  autoFocus,
  onEscapeEmpty,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
  /** Esc on an already empty field */
  onEscapeEmpty?: () => void;
  className?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  return (
    <div role="search" className={cn("relative", className)}>
      <Search
        size={16}
        strokeWidth={1.5}
        aria-hidden="true"
        className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--muted)]"
      />
      <input
        ref={ref}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          if (value) {
            event.preventDefault();
            onChange("");
          } else if (onEscapeEmpty) {
            event.preventDefault();
            onEscapeEmpty();
          }
        }}
        placeholder="Search tasks"
        aria-label="Search tasks"
        className="block h-11 w-full appearance-none rounded-full [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none border-2 border-transparent bg-[var(--raised)] bg-clip-padding pl-10 pr-4 text-sm text-[var(--text)] shadow-[inset_0_0_0_1px_var(--control)] outline-none transition-[box-shadow] duration-[var(--t-ui)] ease-[var(--ease-out)] placeholder:text-[var(--faint)] hover:shadow-[inset_0_0_0_1px_var(--control-strong)] focus:shadow-[inset_0_0_0_2px_var(--text)]"
      />
    </div>
  );
}

/** The board while it loads: the three frames with grey cards at pitch, no layout shift. */
export function BoardSkeleton({ phoneColumn = "Pending" }: { phoneColumn?: Status }) {
  return (
    <div role="status" aria-label="Loading tasks">
      <div aria-hidden="true" className="mb-4 flex h-11 gap-6 border-b border-[var(--border)] sm:hidden">
        {STATUSES.map((status) => (
          <span key={status} className="flex items-center text-sm text-[var(--muted)]">
            {statusLabel(status)}
          </span>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {STATUSES.map((status, index) => (
          <ColumnSkeleton key={status} status={status} cards={[3, 1, 2][index]} hiddenOnPhone={status !== phoneColumn} />
        ))}
      </div>
    </div>
  );
}
