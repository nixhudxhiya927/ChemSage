"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { FieldError, Input, Select } from "@/components/ui/Input";
import { PRIORITIES, type Priority } from "./model";

/**
 * Add a task in one line: one 56px tonal pill holding the title (id "new-task", which the New
 * menu focuses), priority, due date and Add, the view's one primary. Enter submits. On a phone
 * the bar holds two rows: the title, then priority, date and Add.
 */
export function QuickAdd({ onAdd }: { onAdd: (title: string, priority: Priority, dueDate: string | null) => void }) {
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<Priority>("Medium");
  const [dueDate, setDueDate] = useState("");
  const [error, setError] = useState(false);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const clean = title.trim();
    if (!clean) {
      setError(true);
      document.getElementById("new-task")?.focus();
      return;
    }
    onAdd(clean, priority, dueDate || null);
    setTitle("");
    setDueDate("");
    setPriority("Medium");
    setError(false);
  };

  return (
    <form onSubmit={submit} noValidate aria-label="Add a task">
      <div className="flex flex-col gap-1 rounded-[var(--radius-card)] bg-[var(--surface)] p-1.5 sm:h-14 sm:flex-row sm:items-center sm:gap-1.5 sm:rounded-full sm:py-0 sm:pl-2 sm:pr-1.5">
        <div className="min-w-0 flex-1 rounded-full transition-[box-shadow] duration-[var(--t-ui)] ease-[var(--ease-out)] focus-within:shadow-[inset_0_0_0_2px_var(--text)]">
          <label htmlFor="new-task" className="sr-only">
            Task title
          </label>
          <input
            id="new-task"
            value={title}
            maxLength={200}
            autoComplete="off"
            placeholder="Add a task, such as CY1021 lab report"
            aria-invalid={error || undefined}
            aria-describedby={error ? "new-task-error" : undefined}
            onChange={(event) => {
              setTitle(event.target.value);
              if (event.target.value.trim()) setError(false);
            }}
            className="block h-11 w-full min-w-0 rounded-full bg-transparent px-4 text-sm text-[var(--text)] outline-none placeholder:text-[var(--faint)]"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <label htmlFor="new-task-priority" className="sr-only">
            Priority
          </label>
          <Select
            id="new-task-priority"
            value={priority}
            onChange={(event) => setPriority(event.target.value as Priority)}
            wrapperClassName="w-[7.5rem] shrink-0"
          >
            {PRIORITIES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
          <label htmlFor="new-task-due" className="sr-only">
            Due date
          </label>
          <Input
            id="new-task-due"
            type="date"
            value={dueDate}
            onChange={(event) => setDueDate(event.target.value)}
            className="min-w-0 flex-1 sm:w-36 sm:flex-none lg:w-40"
          />
          <Button type="submit" variant="primary">
            Add
          </Button>
        </div>
      </div>
      <FieldError id="new-task-error">{error ? "Give the task a title." : null}</FieldError>
    </form>
  );
}
