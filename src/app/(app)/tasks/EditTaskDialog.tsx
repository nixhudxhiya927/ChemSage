"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Feedback";
import { FieldError, Input, Label, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { PRIORITIES, STATUSES, statusLabel, type Priority, type Status, type TaskItem } from "./model";

export interface TaskPatch {
  title: string;
  notes: string;
  priority: Priority;
  status: Status;
  dueDate: string | null;
}

/**
 * Edit task: a 448px dialog (a bottom sheet on phones). The fields of quick add plus notes and
 * status; Save task is the primary and stays disabled until something changes; Delete task is
 * red words that hand over to a confirm naming the task.
 */
export function EditTaskDialog({
  open,
  task,
  loading,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean;
  task: TaskItem | null;
  /** Opened from a link before the board has loaded: field-shaped grey bars */
  loading: boolean;
  onClose: () => void;
  onSave: (task: TaskItem, patch: TaskPatch) => Promise<boolean>;
  onDelete: (task: TaskItem) => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Edit task" maxWidth="md" sheet>
      {task ? (
        <EditTaskForm key={task.id} task={task} onClose={onClose} onSave={onSave} onDelete={onDelete} />
      ) : loading ? (
        <FormSkeleton />
      ) : null}
    </Modal>
  );
}

function FormSkeleton() {
  return (
    <div role="status" aria-label="Loading task" className="space-y-4">
      {[0, 1].map((n) => (
        <div key={n}>
          <Skeleton className="mb-2 h-4 w-16" />
          <Skeleton className={n === 1 ? "h-20 w-full" : "h-11 w-full"} />
        </div>
      ))}
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
      </div>
      <Skeleton className="h-11 w-full" />
    </div>
  );
}

function EditTaskForm({
  task,
  onClose,
  onSave,
  onDelete,
}: {
  task: TaskItem;
  onClose: () => void;
  onSave: (task: TaskItem, patch: TaskPatch) => Promise<boolean>;
  onDelete: (task: TaskItem) => void;
}) {
  const [form, setForm] = useState<TaskPatch>({
    title: task.title,
    notes: task.notes,
    priority: task.priority,
    status: task.status,
    dueDate: task.dueDate ? task.dueDate.slice(0, 10) : null,
  });
  const [titleError, setTitleError] = useState(false);
  const [saving, setSaving] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  // Opened from a link before the board loaded, the dialog itself holds focus while its grey
  // fields show; when the form arrives, focus moves to the first field. On a normal open the
  // dialog does this itself (and focus is still on the trigger here), so nothing happens.
  useEffect(() => {
    const input = titleRef.current;
    const dialog = input?.closest('[role="dialog"]');
    if (input && dialog && document.activeElement === dialog) input.focus({ preventScroll: true });
  }, []);

  const changed =
    form.title !== task.title ||
    form.notes !== task.notes ||
    form.priority !== task.priority ||
    form.status !== task.status ||
    (form.dueDate || null) !== (task.dueDate ? task.dueDate.slice(0, 10) : null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!changed || saving) return;
    const title = form.title.trim();
    if (!title) {
      setTitleError(true);
      document.getElementById("edit-task-title")?.focus();
      return;
    }
    setSaving(true);
    const ok = await onSave(task, { ...form, title, notes: form.notes.trim(), dueDate: form.dueDate || null });
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div>
        <Label htmlFor="edit-task-title">Title</Label>
        <Input
          ref={titleRef}
          id="edit-task-title"
          value={form.title}
          maxLength={200}
          error={titleError}
          aria-describedby={titleError ? "edit-task-title-error" : undefined}
          onChange={(event) => {
            setForm((current) => ({ ...current, title: event.target.value }));
            if (event.target.value.trim()) setTitleError(false);
          }}
        />
        <FieldError id="edit-task-title-error">{titleError ? "Give the task a title." : null}</FieldError>
      </div>

      <div>
        <Label htmlFor="edit-task-notes">Notes</Label>
        <Textarea
          id="edit-task-notes"
          rows={3}
          maxLength={2000}
          value={form.notes}
          onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="min-w-0">
          <Label htmlFor="edit-task-priority">Priority</Label>
          <Select
            id="edit-task-priority"
            value={form.priority}
            onChange={(event) => setForm((current) => ({ ...current, priority: event.target.value as Priority }))}
          >
            {PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {priority}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-0">
          <Label htmlFor="edit-task-due">Due date</Label>
          <Input
            id="edit-task-due"
            type="date"
            value={form.dueDate ?? ""}
            onChange={(event) => setForm((current) => ({ ...current, dueDate: event.target.value || null }))}
          />
        </div>
      </div>

      <div>
        <Label htmlFor="edit-task-status">Status</Label>
        <Select
          id="edit-task-status"
          value={form.status}
          onChange={(event) => setForm((current) => ({ ...current, status: event.target.value as Status }))}
        >
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {statusLabel(status)}
            </option>
          ))}
        </Select>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-2">
        <Button variant="danger-ghost" className="-ml-4 mr-auto" onClick={() => onDelete(task)}>
          Delete task
        </Button>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={!changed} loading={saving}>
          Save task
        </Button>
      </div>
    </form>
  );
}
