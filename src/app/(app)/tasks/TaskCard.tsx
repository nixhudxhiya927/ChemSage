"use client";

import { useId } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { HexSwatch } from "@/components/bond/BondLine";
import { Badge, PriorityBadge } from "@/components/ui/Badge";
import { Missing } from "@/components/ui/Kit";
import { cn, describeDue } from "@/lib/utils";
import { ActionMenu } from "./ActionMenu";
import { COLUMN_EMPTY, STATUSES, doneWhen, statusLabel, type Status, type TaskItem } from "./model";

/* ═══ Card face ══════════════════════════════════════════════════════════════
 * White, radius 12, a 1px edge, 16px padding, at least 63px. The title in ink at 14/500,
 * one line of notes in 12px muted (hidden when the card is under 220px), then the footer:
 * the due words and "High" only for high priority. Done cards show the closed hexagon.
 */

function DueWords({ task }: { task: TaskItem }) {
  if (task.status === "Completed") {
    return (
      <span className="flex min-w-0 items-center gap-1.5 text-[var(--muted)]">
        <HexSwatch state="done" className="shrink-0" />
        <span className="truncate">{doneWhen(task)}</span>
      </span>
    );
  }
  if (!task.dueDate) return <Missing label="No due date" />;
  const due = describeDue(task.dueDate);
  if (due.tone === "warning") return <Badge variant="warning">{due.label}</Badge>;
  return <span className={cn("truncate", due.tone === "error" ? "text-[var(--negative)]" : "text-[var(--muted)]")}>{due.label}</span>;
}

export function TaskCardFace({ task, notesId, footerId }: { task: TaskItem; notesId?: string; footerId?: string }) {
  return (
    <>
      <h3 className="line-clamp-2 pr-7 text-sm font-medium text-[var(--text)]">{task.title}</h3>
      {task.notes ? (
        <p id={notesId} className="mt-1 truncate text-xs text-[var(--muted)] @max-[220px]:hidden">
          {task.notes}
        </p>
      ) : null}
      <div id={footerId} className="mt-2 flex min-h-5 items-center gap-2 text-xs">
        <DueWords task={task} />
        {task.status !== "Completed" ? (
          <span className="ml-auto shrink-0">
            <PriorityBadge priority={task.priority} />
          </span>
        ) : null}
      </div>
    </>
  );
}

const cardFrame =
  "relative min-h-[var(--row-height)] rounded-[var(--radius-inner)] border bg-[var(--raised)] p-4";

/** The card as it floats under the pointer: a 1.5deg tilt and the drag shadow. */
export function LiftedCard({ task }: { task: TaskItem }) {
  return (
    <div className="@container">
      <article className={cn(cardFrame, "cursor-grabbing border-[var(--control)] shadow-[var(--elev-drag)] motion-safe:rotate-[1.5deg]")}>
        <TaskCardFace task={task} />
      </article>
    </div>
  );
}

/** A card loading in its slot: the same frame with flat grey bars. */
export function CardSkeleton({ notes = true }: { notes?: boolean }) {
  return (
    <div aria-hidden="true" className={cn(cardFrame, "border-[var(--border)]")}>
      <span className="skeleton block h-4 w-3/4" />
      {notes ? <span className="skeleton mt-2 block h-3 w-1/2" /> : null}
      <span className="skeleton mt-3 block h-4 w-20" />
    </div>
  );
}

/* ═══ Draggable card ═════════════════════════════════════════════════════════ */

export function TaskCard({
  task,
  fresh,
  dragDisabled,
  dragging,
  onEdit,
  onMove,
  onDelete,
}: {
  task: TaskItem;
  fresh: boolean;
  dragDisabled: boolean;
  /** Any card is being dragged: Enter must not open the editor mid-drag */
  dragging: boolean;
  onEdit: (task: TaskItem) => void;
  onMove: (task: TaskItem, status: Status) => void;
  onDelete: (task: TaskItem) => void;
}) {
  const saving = task.id.startsWith("temp-");
  const disabled = dragDisabled || saving;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: task.id,
    data: { status: task.status },
    disabled,
  });
  const notesId = useId();
  const footerId = useId();
  const describedBy = [task.notes ? notesId : null, footerId, disabled ? null : attributes["aria-describedby"]].filter(Boolean).join(" ");

  return (
    <article
      ref={setNodeRef}
      {...listeners}
      aria-busy={saving || undefined}
      className={cn(
        cardFrame,
        "group border-[var(--border)] transition-[border-color,opacity] duration-[var(--t-ui)] ease-[var(--ease-out)] hover:border-[var(--control)]",
        isDragging && "opacity-40",
        fresh && "animate-row-in",
        saving && "opacity-50",
      )}
    >
      {/* The whole card is one target: click or Enter edits, Space lifts it (keyboard drag). */}
      <div
        ref={setActivatorNodeRef}
        {...attributes}
        role="button"
        tabIndex={0}
        aria-disabled={undefined}
        aria-pressed={undefined}
        aria-roledescription={disabled ? undefined : "draggable task"}
        aria-label={`${task.title}, ${statusLabel(task.status)}`}
        aria-describedby={describedBy}
        onClick={() => onEdit(task)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !dragging) {
            event.preventDefault();
            onEdit(task);
          }
        }}
        className={cn("absolute inset-0 rounded-[var(--radius-inner)]", disabled ? "cursor-pointer" : "cursor-grab active:cursor-grabbing")}
      />
      <div className="pointer-events-none relative">
        <TaskCardFace task={task} notesId={notesId} footerId={footerId} />
      </div>
      {/* A press on the menu must not start a pointer drag. Keys need no guard: the keyboard
          sensor only lifts from the card's own activator, and global shortcuts keep working. */}
      <div className="absolute right-1 top-1" onPointerDown={(event) => event.stopPropagation()}>
        <ActionMenu
          label={`Actions for ${task.title}`}
          disabled={saving}
          groups={[
            {
              label: "Move to",
              items: STATUSES.filter((status) => status !== task.status).map((status) => ({
                key: status,
                label: statusLabel(status),
                ariaLabel: `Move to ${statusLabel(status)}`,
                onSelect: () => onMove(task, status),
              })),
            },
            {
              items: [
                { key: "edit", label: "Edit", onSelect: () => onEdit(task) },
                { key: "delete", label: "Delete", tone: "danger", onSelect: () => onDelete(task) },
              ],
            },
          ]}
        />
      </div>
    </article>
  );
}

/* ═══ Column ═════════════════════════════════════════════════════════════════
 * A tonal panel and a drop target. While a card is over it, it takes the active fill.
 */

export function BoardColumn({
  status,
  count,
  hiddenOnPhone,
  filtered,
  children,
}: {
  status: Status;
  count: number;
  hiddenOnPhone: boolean;
  filtered: boolean;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const headingId = useId();
  return (
    <section
      ref={setNodeRef}
      aria-labelledby={headingId}
      className={cn(
        "panel @container flex flex-col transition-[background-color] duration-[var(--t-ui)] ease-[var(--ease-out)]",
        isOver && "bg-[var(--active)]",
        hiddenOnPhone && "max-sm:hidden",
      )}
    >
      <div className="panel-head max-sm:sr-only">
        <div className="flex min-w-0 items-center gap-2">
          <h2 id={headingId} className="panel-title">
            {statusLabel(status)}
          </h2>
          <span className="pill tabular">{count}</span>
        </div>
      </div>
      {count === 0 ? (
        <p className="flex min-h-[var(--row-height)] flex-1 items-center justify-center rounded-[var(--radius-inner)] border border-dashed border-[var(--control)] px-4 text-center text-sm text-[var(--muted)]">
          {filtered ? "No matching tasks." : COLUMN_EMPTY[status]}
        </p>
      ) : (
        <ol className="flex flex-col gap-2">{children}</ol>
      )}
    </section>
  );
}

/** A column while the board loads: the frame, the title and grey cards at pitch. */
export function ColumnSkeleton({ status, cards, hiddenOnPhone }: { status: Status; cards: number; hiddenOnPhone: boolean }) {
  return (
    <section aria-label={statusLabel(status)} className={cn("panel flex flex-col", hiddenOnPhone && "max-sm:hidden")}>
      <div className="panel-head max-sm:sr-only">
        <div className="flex items-center gap-2">
          <h2 className="panel-title">{statusLabel(status)}</h2>
          <span className="skeleton block h-5 w-7" />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        {Array.from({ length: cards }, (_, index) => (
          <CardSkeleton key={index} notes={index % 2 === 0} />
        ))}
      </div>
    </section>
  );
}
