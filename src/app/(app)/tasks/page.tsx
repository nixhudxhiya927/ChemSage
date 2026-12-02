"use client";

import { Suspense } from "react";
import { PageHeader } from "@/components/ui/Kit";
import { BoardSkeleton, TaskBoardView } from "./TaskBoardView";

/**
 * Task Board. The view reads ?task=<id> (the dashboard links straight to a task's editor),
 * so it renders inside a Suspense boundary whose fallback is the board's loading layout.
 */
export default function TaskBoardPage() {
  return (
    <Suspense fallback={<TaskBoardFallback />}>
      <TaskBoardView />
    </Suspense>
  );
}

function TaskBoardFallback() {
  return (
    <div>
      <PageHeader title="Task Board" finding={<span aria-hidden="true" className="skeleton inline-block h-4 w-64 max-w-full align-middle" />}>
        <div aria-hidden="true" className="mt-4 sm:max-w-[356px]">
          <span className="skeleton block h-1" />
          <span className="mt-1.5 flex justify-between">
            <span className="skeleton block h-4 w-12" />
            <span className="skeleton block h-4 w-12" />
          </span>
        </div>
      </PageHeader>
      <div aria-hidden="true" className="h-26 rounded-[var(--radius-card)] bg-[var(--surface)] sm:h-14 sm:rounded-full" />
      <div className="mt-4">
        <BoardSkeleton />
      </div>
    </div>
  );
}
