"use client";

import { Check } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button, IconButton } from "@/components/ui/Button";
import { EmptyState, ErrorBlock } from "@/components/ui/Feedback";
import { Missing, Panel, RowCard, ViewAll } from "@/components/ui/Kit";
import { clockTime, cn, describeDue } from "@/lib/utils";
import { countTasks, shortTitle, type TaskItem } from "./data";
import type { Source } from "./hooks";
import { RowsSkeleton } from "./pieces";

const ROWS = 4;

/** One status mark per row: a warning pill for today or tomorrow, red words when overdue, the grey mark with no date. */
function DueMark({ task }: { task: TaskItem }) {
  if (!task.dueDate) return <Missing label="No due date" />;
  const due = describeDue(task.dueDate);
  if (due.tone === "error") return <span className="text-[var(--negative)]">{due.label}</span>;
  if (due.tone === "warning") return <Badge variant="warning">{due.label}</Badge>;
  return <>{due.label}</>;
}

/**
 * Row 2, right: open tasks by due date (undated last), four rows. Mark done sits on each row,
 * shown on hover and focus (always on touch); the row folds away and a toast offers Undo.
 */
export function DeadlinesPanel({
  now,
  tasks,
  leaving,
  onMarkDone,
  onAddTask,
}: {
  now: Date;
  tasks: Source<TaskItem[]>;
  leaving: ReadonlySet<string>;
  onMarkDone: (task: TaskItem) => void;
  onAddTask: () => void;
}) {
  const open = tasks.data ? countTasks(tasks.data, now).open : [];
  const shown = open.slice(0, ROWS);

  // The row folds away and its button is disabled, so keyboard focus moves first: to the next
  // row's link, else the previous row's, else View all
  const markDone = (task: TaskItem, button: HTMLButtonElement) => {
    if (document.activeElement === button) {
      const row = button.closest("li");
      const neighbour = (row?.nextElementSibling ?? row?.previousElementSibling)?.querySelector<HTMLElement>("a[href]");
      const viewAll = button.closest("section")?.querySelector<HTMLElement>(".panel-head a[href]");
      (neighbour ?? viewAll)?.focus();
    }
    onMarkDone(task);
  };

  let body: React.ReactNode;
  if (tasks.error) {
    body = <ErrorBlock what="tasks" lastUpdated={tasks.updatedAt ? clockTime(tasks.updatedAt) : undefined} onRetry={tasks.retry} />;
  } else if (!tasks.data) {
    body = <RowsSkeleton count={ROWS} label="Loading tasks" />;
  } else if (!open.length) {
    body = (
      <EmptyState
        title="Nothing due."
        action={
          <Button variant="secondary" size="sm" onClick={onAddTask}>
            Add a task
          </Button>
        }
      />
    );
  } else {
    // Every row carries its 8px gap above it and the list starts 8px higher, so whichever row
    // folds away (the first included) the rows below close up with no jump when it leaves
    body = (
      <ul className="-mt-2 flex flex-col">
        {shown.map((task) => {
          const going = leaving.has(task.id);
          return (
            <li
              key={task.id}
              className={cn(
                "grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity,padding] duration-[var(--t-ui)] ease-[var(--ease-out)]",
                going ? "grid-rows-[0fr] pt-0 opacity-0" : "grid-rows-[1fr] pt-2",
              )}
            >
              <div className={cn("group relative min-h-0 min-w-0", going && "overflow-hidden")}>
                <RowCard href={`/tasks?task=${encodeURIComponent(task.id)}`} title={task.title} meta={<DueMark task={task} />} className="pr-14" />
                <IconButton
                  size="sm"
                  aria-label={`Mark ${shortTitle(task.title)} done`}
                  title="Mark done"
                  disabled={going}
                  onClick={(event) => markDone(task, event.currentTarget)}
                  className="absolute inset-y-0 right-1.5 my-auto opacity-0 focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100"
                >
                  <Check size={16} strokeWidth={1.5} aria-hidden="true" />
                </IconButton>
              </div>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <Panel
      title="Deadlines"
      titleId="home-deadlines"
      count={tasks.data && !tasks.error ? `${open.length} open` : undefined}
      action={<ViewAll href="/tasks" label="View all tasks" />}
      className="col-span-12 @min-[1060px]:col-span-3"
    >
      {body}
    </Panel>
  );
}
