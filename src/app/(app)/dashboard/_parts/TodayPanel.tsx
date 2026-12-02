"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { BondDay, BondLegend, bondKindOf, type BondClass, type BondDeadline } from "@/components/bond/BondLine";
import { ErrorBlock, Skeleton } from "@/components/ui/Feedback";
import { Panel, ViewAll } from "@/components/ui/Kit";
import { courseShort } from "@/lib/labels";
import type { ScheduleEntry } from "@/lib/types";
import { clockTime, formatDuration, formatTime, longDate, minutesOf, weekdayName } from "@/lib/utils";
import { classesOn, countTasks, findNextClass, minutesOfDay, plural, type TaskItem } from "./data";
import type { Source } from "./hooks";

/**
 * Row 2, left: today drawn as the bond-line day on the screen's one white inner card.
 * Single bond a lecture, double a lab, dashed a tutorial, hexagon a deadline, teal line now.
 * The card stretches so this panel ends on the same edge as Deadlines.
 */
export function TodayPanel({ now, schedule, tasks }: { now: Date; schedule: Source<ScheduleEntry[]>; tasks: Source<TaskItem[]> }) {
  const router = useRouter();
  const nowMin = minutesOfDay(now);
  const today = schedule.data ? classesOn(schedule.data, now) : [];
  const total = today.reduce((sum, entry) => sum + Math.max(0, minutesOf(entry.end_time) - minutesOf(entry.start_time)), 0);

  const classes: BondClass[] = today.map((entry) => ({
    id: entry.id,
    label: courseShort(entry.subject),
    room: entry.room_no || null,
    start: minutesOf(entry.start_time),
    end: minutesOf(entry.end_time),
    kind: bondKindOf(entry.type),
  }));
  const deadlines: BondDeadline[] = tasks.data
    ? countTasks(tasks.data, now).today.map((task) => ({ id: task.id, label: task.title, at: null, state: "open" as const }))
    : [];

  const meta =
    schedule.data && !schedule.error ? (
      <span className="tabular">{today.length ? `${plural(today.length, "class", "classes")}, ${formatDuration(total)}` : "No classes"}</span>
    ) : undefined;
  const loading = !schedule.data && !schedule.error;

  let foot: React.ReactNode;
  if (schedule.error) {
    foot = (
      <ErrorBlock
        what="today's classes"
        lastUpdated={schedule.updatedAt ? clockTime(schedule.updatedAt) : undefined}
        onRetry={schedule.retry}
        className="-my-3"
      />
    );
  } else if (loading) {
    foot = <Skeleton className="h-3 w-48" />;
  } else if (!today.length) {
    const next = schedule.data?.length ? findNextClass(schedule.data, now) : null;
    foot = (
      <p className="flex flex-wrap items-center gap-x-3 text-sm text-[var(--muted)]">
        <span>
          No classes on {weekdayName(now)}.
          {next ? ` Next: ${weekdayName(next.date)} ${formatTime(next.entry.start_time)}, ${courseShort(next.entry.subject)}.` : ""}
        </span>
        {!schedule.data?.length ? (
          <Link href="/schedule?new=1" className="text-link -my-3">
            Add a class
          </Link>
        ) : null}
      </p>
    );
  } else {
    foot = <BondLegend kinds={Array.from(new Set(classes.map((c) => c.kind)))} deadline={deadlines.length > 0} />;
  }

  return (
    <Panel
      title="Today"
      titleId="home-today"
      meta={meta}
      action={<ViewAll href="/schedule">Open planner</ViewAll>}
      className="col-span-12 @min-[1060px]:col-span-9"
      bodyClassName="flex flex-col"
    >
      <div className="inner-card @container relative flex flex-1 flex-col px-4 pb-3 pt-4">
        <BondDay
          classes={loading || schedule.error ? [] : classes}
          deadlines={loading ? [] : deadlines}
          now={loading ? null : nowMin}
          dayLabel={longDate(now)}
          legend={false}
          verticalBelow={480}
          verticalPxPerHour={63}
          onSelectClass={() => router.push("/schedule")}
          onSelectDeadline={(deadline) => router.push(`/tasks?task=${encodeURIComponent(deadline.id)}`)}
        />
        {loading ? <LaneBars /> : null}
        <div className="mt-auto pt-3">{foot}</div>
      </div>
    </Panel>
  );
}

/** Loading: grey bars on the class lane, over the drawn axis and ticks. */
function LaneBars() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-4 top-4">
      <div className="hidden @min-[480px]:block">
        <Skeleton className="absolute left-[9%] top-7 h-3.5 w-24" />
        <Skeleton className="absolute left-[9%] top-[68px] h-2 w-[8%]" />
        <Skeleton className="absolute left-[55%] top-7 h-3.5 w-32" />
        <Skeleton className="absolute left-[55%] top-[68px] h-2 w-[25%]" />
      </div>
      <div className="@min-[480px]:hidden">
        <Skeleton className="absolute left-[50px] top-16 h-12 w-1.5" />
        <Skeleton className="absolute left-[66px] top-16 h-3.5 w-28" />
        <Skeleton className="absolute left-[50px] top-[400px] h-40 w-1.5" />
        <Skeleton className="absolute left-[66px] top-[400px] h-3.5 w-36" />
      </div>
    </div>
  );
}
