"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { FieldError, Input, Label } from "@/components/ui/Input";
import { Segmented } from "@/components/ui/Kit";
import { Modal } from "@/components/ui/Modal";
import type { TaskPriority } from "./data";

const PRIORITIES: Array<{ value: TaskPriority; label: string }> = [
  { value: "Low", label: "Low" },
  { value: "Medium", label: "Medium" },
  { value: "High", label: "High" },
];

export interface NewTask {
  title: string;
  priority: TaskPriority;
  dueDate: string;
}

/**
 * Add a task, from Home: title, priority (Medium unless changed) and an optional due date.
 * Mounted only while open, so every opening starts blank. `onSubmit` resolves to an error
 * message, or null once the task is saved.
 */
export function AddTaskDialog({ onClose, onSubmit }: { onClose: () => void; onSubmit: (task: NewTask) => Promise<string | null> }) {
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("Medium");
  const [dueDate, setDueDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const id = useId();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = title.trim();
    if (!clean) {
      setTitleError("Give the task a title.");
      return;
    }
    setSaving(true);
    setError(null);
    const failure = await onSubmit({ title: clean, priority, dueDate });
    setSaving(false);
    if (failure) setError(`Couldn't add the task. ${failure}`);
    else onClose();
  };

  return (
    <Modal open onClose={onClose} title="Add a task" maxWidth="sm" sheet>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <div>
          <Label htmlFor={`${id}-title`}>Title</Label>
          <Input
            id={`${id}-title`}
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              if (titleError) setTitleError(null);
            }}
            placeholder="Finish the CY1021 lab report"
            maxLength={200}
            autoComplete="off"
            error={Boolean(titleError)}
            aria-describedby={titleError ? `${id}-title-error` : undefined}
          />
          <FieldError id={`${id}-title-error`}>{titleError}</FieldError>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-[var(--text)]">
            Priority
          </p>
          <Segmented options={PRIORITIES} value={priority} onChange={setPriority} label="Priority" />
        </div>

        <div>
          <Label htmlFor={`${id}-due`}>Due date</Label>
          <Input id={`${id}-due`} type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} className="tabular" />
        </div>

        <FieldError>{error}</FieldError>

        <div className="mt-2 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            Add task
          </Button>
        </div>
      </form>
    </Modal>
  );
}
