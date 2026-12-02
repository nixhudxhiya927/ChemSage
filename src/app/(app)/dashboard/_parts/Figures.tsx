"use client";

import { FigureTile, Missing } from "@/components/ui/Kit";
import { Skeleton } from "@/components/ui/Feedback";
import type { ScheduleEntry } from "@/lib/types";
import { formatTime, timeAgo } from "@/lib/utils";
import { classPlace, countTasks, findNextClass, firstNameOf, nextClassTime, type ChatsData, type FilesData, type TaskItem } from "./data";
import type { Source } from "./hooks";
import { TileFrame } from "./pieces";

const SPAN = "col-span-6 @min-[900px]:col-span-3";

/** A tile whose source is still loading: the label, a 32px grey bar for the value, a caption bar. */
function LoadingTile({ label }: { label: string }) {
  return (
    <TileFrame label={label} className={SPAN}>
      <Skeleton className="mb-1 mt-2 h-8 w-16" />
      <Skeleton className="mt-auto h-3 w-32 max-w-full" />
    </TileFrame>
  );
}

/** A tile whose source failed: the missing mark, and "Couldn't load." with Retry as the caption. */
function ErrorTile({ label, onRetry }: { label: string; onRetry: () => void }) {
  return (
    <TileFrame label={label} className={SPAN}>
      <span className="text-kpi mt-1 block max-sm:text-[length:var(--fs-kpi-sm)]">
        <Missing label="Not loaded" />
      </span>
      <span role="alert" className="mt-auto flex flex-wrap items-center gap-x-2 text-xs text-[var(--muted)]">
        Couldn&apos;t load.
        <button type="button" onClick={onRetry} className="text-link -my-3.5 text-xs">
          Retry
        </button>
      </span>
    </TileFrame>
  );
}

/**
 * Row 1: four figures, each one link to the module it counts. 4 across on a wide column,
 * 2 x 2 below 900px. Labels, values at 32/400 tabular, a plain caption; no icons or deltas.
 */
export function Figures({
  now,
  schedule,
  tasks,
  chats,
  files,
}: {
  now: Date;
  schedule: Source<ScheduleEntry[]>;
  tasks: Source<TaskItem[]>;
  chats: Source<ChatsData>;
  files: Source<FilesData>;
}) {
  return (
    <section aria-labelledby="home-figures" className="col-span-12 grid grid-cols-12 gap-4">
      <h2 id="home-figures" className="sr-only">
        Today and this week
      </h2>
      <NextClassTile now={now} source={schedule} />
      <DueTile now={now} source={tasks} />
      <UnreadTile source={chats} />
      <NewFilesTile source={files} />
    </section>
  );
}

function NextClassTile({ now, source }: { now: Date; source: Source<ScheduleEntry[]> }) {
  const label = "Next class";
  if (source.error) return <ErrorTile label={label} onRetry={source.retry} />;
  if (!source.data) return <LoadingTile label={label} />;
  if (!source.data.length) {
    return <FigureTile label={label} value={<Missing label="No classes" />} caption="Add a class" href="/schedule?new=1" className={SPAN} />;
  }
  const next = findNextClass(source.data, now);
  if (!next) {
    return <FigureTile label={label} value={<Missing label="No class this week" />} caption="Nothing this week" href="/schedule" className={SPAN} />;
  }
  const place = classPlace(next.entry);
  const caption = next.inProgress ? `${place}, until ${formatTime(next.entry.end_time)}` : place;
  return <FigureTile label={label} value={nextClassTime(next)} caption={caption} href="/schedule" className={SPAN} />;
}

function DueTile({ now, source }: { now: Date; source: Source<TaskItem[]> }) {
  const label = "Due in 7 days";
  if (source.error) return <ErrorTile label={label} onRetry={source.retry} />;
  if (!source.data) return <LoadingTile label={label} />;
  const counts = countTasks(source.data, now);
  const parts = [
    counts.overdue.length ? `${counts.overdue.length} overdue` : null,
    counts.today.length ? `${counts.today.length} today` : null,
    counts.weekHigh ? `${counts.weekHigh} high priority` : null,
  ].filter(Boolean);
  const caption = parts.length ? parts.join(", ") : "Nothing due this week";
  return <FigureTile label={label} value={counts.week.length} caption={caption} href="/tasks" className={SPAN} />;
}

function UnreadTile({ source }: { source: Source<ChatsData> }) {
  const label = "Unread messages";
  if (source.error) return <ErrorTile label={label} onRetry={source.retry} />;
  if (!source.data) return <LoadingTile label={label} />;
  const { unread, unreadFrom, unreadSenders } = source.data;
  const from = firstNameOf(unreadFrom?.name);
  const caption = !unread
    ? "Nothing unread"
    : unreadFrom
      ? `From ${from || "a classmate"}${unreadSenders.length > 1 ? ` and ${unreadSenders.length - 1} more` : ""}, ${timeAgo(unreadFrom.at).replace(/^Just now$/, "just now")}`
      : undefined;
  const href = unread && unreadFrom ? `/hub/${encodeURIComponent(unreadFrom.id)}` : "/hub";
  return <FigureTile label={label} value={unread} caption={caption} href={href} className={SPAN} />;
}

function NewFilesTile({ source }: { source: Source<FilesData> }) {
  const label = "New files";
  if (source.error) return <ErrorTile label={label} onRetry={source.retry} />;
  if (!source.data) return <LoadingTile label={label} />;
  return <FigureTile label={label} value={source.data.newThisWeek} caption="In the Vault, last 7 days" href="/vault?sort=newest" className={SPAN} />;
}
