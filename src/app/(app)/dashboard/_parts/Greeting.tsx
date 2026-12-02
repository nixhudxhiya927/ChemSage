"use client";

import Link from "next/link";
import { Plus, Upload } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ErrorBlock, Skeleton } from "@/components/ui/Feedback";
import { clockTime } from "@/lib/utils";
import { openTaskLabel, sentence, type Fact } from "./data";

/**
 * The view's one h1, set in the serif: "Aravind, your CY1021 lab report is due today." Under
 * it one muted line: the date, then the counts, ending with a link to the task the fact names.
 * Add a task (the one primary) and Upload notes sit on the h1's row on a wide screen, on
 * their own row on a tablet, and Add a task alone fills the width on a phone.
 */
export function Greeting({
  firstName,
  fact,
  ready,
  failed,
  lastUpdated,
  onRetry,
  line,
  onAddTask,
  addButtonRef,
  onUpload,
}: {
  firstName: string;
  fact: Fact | null;
  /** Every source the fact depends on has answered (loaded or failed) */
  ready: boolean;
  failed: boolean;
  lastUpdated: Date | null;
  onRetry: () => void;
  line: string;
  onAddTask: () => void;
  /** The primary, for focus to fall back to when a dialog's trigger has gone */
  addButtonRef?: React.Ref<HTMLButtonElement>;
  onUpload: () => void;
}) {
  const heading = !ready
    ? null
    : fact
      ? sentence(firstName, fact.text)
      : failed
        ? `${firstName || "Dashboard"}.`
        : sentence(firstName, "nothing is due this week");

  return (
    <header className="mb-8 grid grid-cols-1 gap-x-6 min-[1101px]:mb-[50px] min-[1101px]:grid-cols-[minmax(0,1fr)_auto]">
      {heading ? (
        <h1 className="text-display text-balance min-[1101px]:col-start-1 min-[1101px]:row-start-1">{heading}</h1>
      ) : (
        <div className="flex min-w-0 items-center gap-3 min-[1101px]:col-start-1 min-[1101px]:row-start-1">
          <h1 className="text-display shrink-0">
            {firstName ? `${firstName},` : "Dashboard"}
            <span className="sr-only"> loading your day</span>
          </h1>
          <Skeleton className="h-8 w-full max-w-96 min-[1101px]:h-12" />
        </div>
      )}

      <div className="mt-2 min-h-5 text-sm text-[var(--muted)] min-[1101px]:col-start-1 min-[1101px]:row-start-2">
        {failed ? (
          <ErrorBlock what="your day" lastUpdated={lastUpdated ? clockTime(lastUpdated) : undefined} onRetry={onRetry} className="-my-3" />
        ) : ready ? (
          <p className="flex flex-wrap items-center gap-x-3">
            <span>{line}</span>
            {fact?.task ? (
              <Link href={`/tasks?task=${encodeURIComponent(fact.task.id)}`} className="text-link -my-3">
                {openTaskLabel(fact.task.title)}
              </Link>
            ) : null}
          </p>
        ) : (
          <Skeleton className="h-4 w-80 max-w-full" />
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2 min-[1101px]:col-start-2 min-[1101px]:row-start-1 min-[1101px]:mt-0 min-[1101px]:self-center">
        <Button ref={addButtonRef} variant="primary" onClick={onAddTask} className="max-sm:w-full">
          <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
          Add a task
        </Button>
        <Button variant="secondary" onClick={onUpload} className="max-sm:hidden">
          <Upload size={16} strokeWidth={1.5} aria-hidden="true" />
          Upload notes
        </Button>
      </div>
    </header>
  );
}
