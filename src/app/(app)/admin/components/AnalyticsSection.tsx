"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState, ErrorBlock, Skeleton } from "@/components/ui/Feedback";
import { Panel } from "@/components/ui/Kit";
import { loadCharts } from "@/lib/charts";
import type { AdminAuditLog, ExamPaper, Profile, ResourceItem, StarRecord } from "@/lib/types";
import { cn } from "@/lib/utils";
import { circlesOf, cohort, daysAgo, int, memberCount, plural, type RoomRow, type Source, type SourceStatus } from "./adminData";
import { RowCardsSkeleton, SourceError } from "./shared";

interface AnalyticsProps {
  profiles: Source<Profile[]>;
  resources: Source<ResourceItem[]>;
  papers: Source<ExamPaper[]>;
  rooms: Source<RoomRow[]>;
  stars: Source<StarRecord[]>;
  audit: Source<AdminAuditLog[]>;
}

const TOP = 5;

function paperTitle(paper: ExamPaper) {
  return [paper.course_code, paper.exam_type, paper.year].filter(Boolean).join(" ") || paper.subject;
}

/** Several sources as one block status: failed if any failed, retrying only those. */
function combined(...sources: SourceStatus[]): SourceStatus {
  return {
    error: sources.some((source) => source.error),
    loading: sources.some((source) => source.loading),
    updatedAt: sources.map((source) => source.updatedAt).find(Boolean) ?? null,
    retry: () => sources.filter((source) => source.error).forEach((source) => source.retry()),
  };
}

/**
 * Analytics: what is used most, and who adds it. The view's one white inner card ranks the
 * most downloaded files and papers; panels beside and below it name the contributors, the
 * circles, the most starred files and the last seven days.
 */
export default function AnalyticsSection({ profiles, resources, papers, rooms, stars, audit }: AnalyticsProps) {
  const people = useMemo(() => new Map((profiles.data ?? []).map((person) => [person.id, person])), [profiles.data]);
  const titles = useMemo(() => {
    const map = new Map<string, string>();
    resources.data?.forEach((row) => map.set(`r:${row.id}`, row.title));
    papers.data?.forEach((row) => map.set(`p:${row.id}`, paperTitle(row)));
    return map;
  }, [resources.data, papers.data]);

  /* Most downloaded files and papers */
  const downloads = useMemo(() => {
    if (!resources.data || !papers.data) return null;
    return [
      ...resources.data.filter((row) => row.status !== "deleted").map((row) => ({ label: row.title, value: row.download_count ?? 0 })),
      ...papers.data.filter((row) => row.status !== "deleted").map((row) => ({ label: paperTitle(row), value: row.download_count ?? 0 })),
    ]
      .filter((row) => row.value > 0)
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, 8);
  }, [resources.data, papers.data]);

  /* Uploads per person */
  const contributors = useMemo(() => {
    if (!resources.data || !papers.data || !profiles.data) return null;
    const counts = new Map<string, number>();
    [...resources.data, ...papers.data].forEach((row) => counts.set(row.uploaded_by, (counts.get(row.uploaded_by) ?? 0) + 1));
    return [...counts.entries()]
      .map(([id, count]) => ({ person: people.get(id), count }))
      .filter((row): row is { person: Profile; count: number } => Boolean(row.person))
      .sort((a, b) => b.count - a.count || a.person.name.localeCompare(b.person.name))
      .slice(0, TOP);
  }, [resources.data, papers.data, profiles.data, people]);

  /* Circles by members */
  const circles = useMemo(
    () => (rooms.data ? circlesOf(rooms.data).map((room) => ({ room, members: memberCount(room) })).sort((a, b) => b.members - a.members || a.room.name.localeCompare(b.room.name)) : null),
    [rooms.data],
  );

  /* Stars per file or paper */
  const starred = useMemo(() => {
    if (!stars.data || !resources.data || !papers.data) return null;
    const counts = new Map<string, number>();
    stars.data.forEach((star) => {
      const key = star.resource_id ? `r:${star.resource_id}` : star.paper_id ? `p:${star.paper_id}` : null;
      if (key && titles.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    return [...counts.entries()]
      .map(([key, count]) => ({ key, title: titles.get(key) ?? "", count }))
      .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title))
      .slice(0, TOP);
  }, [stars.data, resources.data, papers.data, titles]);

  /* The last seven days */
  const week = useMemo(() => {
    if (!resources.data || !papers.data || !profiles.data || !audit.data) return null;
    const recent = (value?: string | null) => Boolean(value) && daysAgo(value as string) < 7;
    return [
      { label: "Files added", value: resources.data.filter((row) => recent(row.created_at)).length },
      { label: "Papers added", value: papers.data.filter((row) => recent(row.created_at)).length },
      { label: "Sign-up requests", value: profiles.data.filter((row) => recent(row.created_at)).length },
      { label: "Admin actions", value: audit.data.filter((row) => recent(row.created_at)).length },
    ];
  }, [resources.data, papers.data, profiles.data, audit.data]);

  return (
    <div className="grid grid-cols-12 gap-4">
      <DownloadsCard rows={downloads} status={combined(resources, papers)} className="col-span-12 @min-[1060px]:col-span-8" />

      <Panel title="Top contributors" titleId="admin-contributors" className="col-span-12 @min-[640px]:col-span-6 @min-[1060px]:col-span-4">
        <SourceError source={combined(resources, papers, profiles)} what="uploads" className="mb-3" />
        {!contributors && !(resources.error || papers.error || profiles.error) ? <RowCardsSkeleton count={3} label="Loading contributors" /> : null}
        {contributors && !contributors.length ? <EmptyState title="No uploads yet." /> : null}
        {contributors && contributors.length ? (
          <ul className="flex flex-col gap-2">
            {contributors.map(({ person, count }) => (
              <li key={person.id} className="row-card">
                <Avatar name={person.name} src={person.avatar_url} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-[var(--text)]">{person.name}</span>
                  <span className="block truncate text-xs text-[var(--muted)]">{cohort(person)}</span>
                </span>
                <span className="shrink-0 text-sm tabular text-[var(--text)]">
                  {int(count)}
                  <span className="ml-1 text-xs text-[var(--muted)]">{count === 1 ? "upload" : "uploads"}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </Panel>

      <RankPanel
        title="Circles"
        id="admin-circles"
        status={rooms}
        what="circles"
        empty="No study circles yet."
        rows={circles?.map(({ room, members }) => ({ key: room.id, label: room.name, value: members, unit: members === 1 ? "member" : "members" })) ?? null}
        className="col-span-12 @min-[640px]:col-span-6 @min-[1060px]:col-span-4"
      />
      <RankPanel
        title="Most starred"
        id="admin-starred"
        status={combined(stars, resources, papers)}
        what="stars"
        empty="Nothing has been starred yet."
        rows={starred?.map((row) => ({ key: row.key, label: row.title, value: row.count, unit: row.count === 1 ? "star" : "stars" })) ?? null}
        className="col-span-12 @min-[640px]:col-span-6 @min-[1060px]:col-span-4"
      />
      <RankPanel
        title="Last 7 days"
        id="admin-week"
        status={combined(resources, papers, profiles, audit)}
        what="the last 7 days"
        empty=""
        rows={week?.map((row) => ({ key: row.label, label: row.label, value: row.value })) ?? null}
        className="col-span-12 @min-[640px]:col-span-6 @min-[1060px]:col-span-4"
      />
    </div>
  );
}

/* ─── A panel of labelled figures on rules ──────────────────────────────────── */

function RankPanel({
  title,
  id,
  status,
  what,
  empty,
  rows,
  className,
}: {
  title: string;
  id: string;
  status: SourceStatus;
  what: string;
  empty: string;
  rows: Array<{ key: string; label: string; value: number; unit?: string }> | null;
  className?: string;
}) {
  return (
    <Panel title={title} titleId={id} className={className}>
      <SourceError source={status} what={what} className="mb-3" />
      {!rows && !status.error ? (
        <div role="status" aria-label={`Loading ${what}`}>
          {[0, 1, 2].map((index) => (
            <div key={index} aria-hidden="true" className="flex h-12 items-center justify-between gap-3 border-t border-[var(--rule)] first:border-t-0">
              <Skeleton className="h-3.5 w-36" />
              <Skeleton className="h-3.5 w-8" />
            </div>
          ))}
        </div>
      ) : null}
      {rows && !rows.length && empty ? <EmptyState title={empty} /> : null}
      {rows && rows.length ? (
        <dl>
          {rows.map((row) => (
            <div key={row.key} className="flex min-h-12 items-center justify-between gap-3 border-t border-[var(--rule)] first:border-t-0">
              <dt className="min-w-0 truncate text-sm text-[var(--text)]">{row.label}</dt>
              <dd className="shrink-0 text-sm tabular text-[var(--text)]">
                {int(row.value)}
                {row.unit ? <span className="ml-1 text-xs text-[var(--muted)]">{row.unit}</span> : null}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </Panel>
  );
}

/* ─── Most downloaded: the view's one white inner card ──────────────────────── */

function DownloadsCard({ rows, status, className }: { rows: Array<{ label: string; value: number }> | null; status: SourceStatus; className?: string }) {
  const chartRef = useRef<HTMLDivElement>(null);
  const [chartFailed, setChartFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!chartRef.current || !rows?.length) return;
    let alive = true;
    loadCharts().then(
      (Charts) => {
        if (!alive || !chartRef.current) return;
        Charts.barList(chartRef.current, rows, { format: Charts.fmt.int });
        setChartFailed(false);
      },
      () => {
        if (alive) setChartFailed(true);
      },
    );
    return () => {
      alive = false;
    };
  }, [rows, attempt]);

  const total = rows?.reduce((sum, row) => sum + row.value, 0) ?? 0;
  return (
    <section aria-labelledby="admin-most-downloaded" className={cn("inner-card flex flex-col p-5", className)}>
      <div className="mb-3 flex min-h-6 items-center justify-between gap-3">
        <h2 id="admin-most-downloaded" className="text-h2">
          Most downloaded
        </h2>
        {rows && rows.length ? <span className="text-xs text-[var(--muted)] tabular">{`Top ${int(rows.length)}, ${plural(total, "download")}`}</span> : null}
      </div>
      {status.error ? <ErrorBlock what="downloads" onRetry={status.retry} className="mb-3 min-h-11" /> : null}
      {!rows && !status.error ? (
        <div role="status" aria-label="Loading downloads" className="grid gap-0.5">
          {[0, 1, 2, 3, 4].map((index) => (
            <Skeleton key={index} className="h-10" />
          ))}
        </div>
      ) : null}
      {rows && !rows.length ? <EmptyState title="Nothing has been downloaded yet." /> : null}
      {rows && rows.length ? (
        <>
          {chartFailed ? <ErrorBlock what="the chart" onRetry={() => setAttempt((n) => n + 1)} className="mb-3 min-h-11" /> : null}
          <figure aria-labelledby="admin-most-downloaded" className="m-0">
            <div
              ref={chartRef}
              className="text-sm text-[var(--text)] [&_li>span:last-child]:font-normal! [&_li>span:last-child]:text-[var(--muted)]"
              style={{ minHeight: rows.length * 42 - 2 }}
            />
          </figure>
        </>
      ) : null}
    </section>
  );
}
