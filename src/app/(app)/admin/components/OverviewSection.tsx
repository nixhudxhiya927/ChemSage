"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { EmptyState, ErrorBlock, Skeleton } from "@/components/ui/Feedback";
import { FigureTile, Missing, Panel, RowCard, ViewAll } from "@/components/ui/Kit";
import { loadCharts } from "@/lib/charts";
import type { AdminAuditLog, ExamPaper, Profile, ResourceItem } from "@/lib/types";
import { cn, timeAgo, timeShort } from "@/lib/utils";
import {
  circlesOf,
  cohort,
  describeAudit,
  int,
  lastUpdated,
  memberCount,
  plural,
  sizeText,
  subjectShort,
  tabHref,
  waitingOf,
  type AdminStats,
  type ApproveFn,
  type RoomRow,
  type Source,
  type SourceStatus,
} from "./adminData";
import { Collapse, RowCardsSkeleton } from "./shared";

const TILE = "col-span-6 @min-[900px]:col-span-3";
/* Wide: the chart card spans 8 columns and two rows; the waiting and audit panels stack in the other 4. */
const WAITING_PLACE = "col-span-12 @min-[1060px]:col-span-4 @min-[1060px]:col-start-9 @min-[1060px]:row-start-1";
const CHART_PLACE = "col-span-12 @min-[1060px]:col-span-8 @min-[1060px]:col-start-1 @min-[1060px]:row-start-1 @min-[1060px]:row-span-2";
const AUDIT_PLACE = "col-span-12 @min-[1060px]:col-span-4 @min-[1060px]:col-start-9 @min-[1060px]:row-start-2";

interface OverviewProps {
  stats: Source<AdminStats | null>;
  profiles: Source<Profile[]>;
  resources: Source<ResourceItem[]>;
  papers: Source<ExamPaper[]>;
  rooms: Source<RoomRow[]>;
  audit: Source<AdminAuditLog[]>;
  people: Map<string, Profile>;
  leaving: ReadonlySet<string>;
  onApprove: ApproveFn;
}

/**
 * Overview: how big the workspace is, what is used most, and what needs me. Four figures,
 * then the view's one white inner card (paper downloads by subject) beside the queue and
 * the latest audit rows. On a phone the queue becomes one summary row above the chart.
 */
export default function OverviewSection(props: OverviewProps) {
  const { profiles, papers, audit, people, leaving, onApprove } = props;
  return (
    <div className="flex flex-col gap-4">
      <Figures {...props} />
      <div className="grid grid-cols-12 gap-4">
        <div className={WAITING_PLACE}>
          <WaitingSummary profiles={profiles} />
          <div className="hidden h-full @min-[600px]:block">
            <WaitingPanel profiles={profiles} leaving={leaving} onApprove={onApprove} />
          </div>
        </div>
        <DownloadsCard papers={papers} className={CHART_PLACE} />
        <LatestAudit audit={audit} people={people} className={AUDIT_PLACE} />
      </div>
    </div>
  );
}

/* ─── Figures ──────────────────────────────────────────────────────────────── */

function Figures({ stats, profiles, resources, papers, rooms }: OverviewProps) {
  const live = (rows: Array<{ status?: string }>) => rows.filter((row) => row.status !== "deleted");
  const retryAll = (...sources: SourceStatus[]) => sources.filter((source) => source.error).forEach((source) => source.retry());

  /* People: from the rows, or from the stats RPC when the rows failed */
  let peopleTile: React.ReactNode;
  if (profiles.data) {
    const active = profiles.data.filter((person) => person.status === "active").length;
    const pending = profiles.data.filter((person) => person.status === "pending").length;
    const banned = profiles.data.filter((person) => person.status === "banned").length;
    const caption = [`${int(active)} active`, `${int(pending)} waiting`, banned ? `${int(banned)} banned` : ""].filter(Boolean).join(", ");
    peopleTile = <FigureTile label="People" value={int(profiles.data.length)} caption={caption} href={tabHref("users")} className={TILE} />;
  } else if (profiles.error && stats.data) {
    const total = stats.data.active_users + stats.data.pending_users;
    peopleTile = (
      <FigureTile label="People" value={int(total)} caption={`${int(stats.data.active_users)} active, ${int(stats.data.pending_users)} waiting`} href={tabHref("users")} className={TILE} />
    );
  } else if (profiles.error) {
    peopleTile = <ErrorTile label="People" onRetry={() => retryAll(profiles, stats)} />;
  } else {
    peopleTile = <LoadingTile label="People" />;
  }

  /* Files: Vault files and past papers that are not in the trash, and the storage they take */
  let filesTile: React.ReactNode;
  if (resources.data && papers.data) {
    const vault = live(resources.data).length;
    const exams = live(papers.data).length;
    const bytes = [...resources.data, ...papers.data].reduce((total, row) => total + (Number(row.file_size) || 0), 0);
    filesTile = (
      <FigureTile
        label="Files"
        value={int(vault + exams)}
        caption={`${int(vault)} in the Vault, ${int(exams)} papers, ${sizeText(bytes)}`}
        href={tabHref("moderation")}
        className={TILE}
      />
    );;
  } else if ((resources.error || papers.error) && stats.data) {
    filesTile = (
      <FigureTile
        label="Files"
        value={int(stats.data.total_resources + stats.data.total_papers)}
        caption={sizeText(stats.data.total_storage_bytes)}
        href={tabHref("moderation")}
        className={TILE}
      />
    );
  } else if (resources.error || papers.error) {
    filesTile = <ErrorTile label="Files" onRetry={() => retryAll(resources, papers, stats)} />;
  } else {
    filesTile = <LoadingTile label="Files" />;
  }

  /* Downloads: files and papers, each total printed in the caption */
  let downloadsTile: React.ReactNode;
  if (resources.data && papers.data) {
    const fileDownloads = resources.data.reduce((total, row) => total + (row.download_count ?? 0), 0);
    const paperDownloads = papers.data.reduce((total, row) => total + (row.download_count ?? 0), 0);
    downloadsTile = (
      <FigureTile
        label="Downloads"
        value={int(fileDownloads + paperDownloads)}
        caption={`${int(fileDownloads)} files, ${int(paperDownloads)} papers`}
        href={tabHref("analytics")}
        className={TILE}
      />
    );
  } else if (resources.error || papers.error) {
    downloadsTile = <ErrorTile label="Downloads" onRetry={() => retryAll(resources, papers)} />;
  } else {
    downloadsTile = <LoadingTile label="Downloads" />;
  }

  /* Circles: public study circles and the people in them */
  let circlesTile: React.ReactNode;
  if (rooms.data) {
    const circles = circlesOf(rooms.data);
    const members = circles.reduce((total, room) => total + memberCount(room), 0);
    circlesTile = <FigureTile label="Circles" value={int(circles.length)} caption={plural(members, "member")} href="/groups" className={TILE} />;
  } else if (rooms.error) {
    circlesTile = <ErrorTile label="Circles" onRetry={rooms.retry} />;
  } else {
    circlesTile = <LoadingTile label="Circles" />;
  }

  return (
    <section aria-labelledby="admin-figures" className="grid grid-cols-12 gap-4">
      <h2 id="admin-figures" className="sr-only">
        Workspace
      </h2>
      {peopleTile}
      {filesTile}
      {downloadsTile}
      {circlesTile}
    </section>
  );
}

/** The frame of a figure tile (FigureTile's size and fill), for its loading and error states. */
function TileFrame({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex min-h-28 flex-col rounded-[var(--radius-card)] bg-[var(--surface)] p-4 sm:min-h-32", TILE)}>
      <span className="text-xs text-[var(--muted)]">{label}</span>
      {children}
    </div>
  );
}

function LoadingTile({ label }: { label: string }) {
  return (
    <TileFrame label={label}>
      <Skeleton className="mb-1 mt-2 h-8 w-16" />
      <Skeleton className="mt-auto h-3 w-28 max-w-full" />
    </TileFrame>
  );
}

function ErrorTile({ label, onRetry }: { label: string; onRetry: () => void }) {
  return (
    <TileFrame label={label}>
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

/* ─── Waiting for approval ─────────────────────────────────────────────────── */

const SHOWN_WAITING = 3;

function WaitingPanel({ profiles, leaving, onApprove }: { profiles: Source<Profile[]>; leaving: ReadonlySet<string>; onApprove: ApproveFn }) {
  const waiting = profiles.data ? waitingOf(profiles.data) : null;
  const shown = waiting?.slice(0, SHOWN_WAITING) ?? [];
  return (
    <Panel
      title="Waiting for approval"
      titleId="admin-waiting"
      count={waiting && waiting.length ? waiting.length : undefined}
      action={waiting && waiting.length > SHOWN_WAITING ? <ViewAll href={tabHref("approvals")} label="All approvals" /> : null}
      className="h-full"
    >
      {profiles.error ? <ErrorBlock what="the approval queue" lastUpdated={lastUpdated(profiles)} onRetry={profiles.retry} className="min-h-11" /> : null}
      {!waiting && !profiles.error ? <RowCardsSkeleton count={2} label="Loading the approval queue" /> : null}
      {waiting && !waiting.length ? (
        <EmptyState
          title="No one is waiting for approval."
          action={
            <Link href={tabHref("users")} className="text-link -my-2.5 text-sm">
              Users
            </Link>
          }
        />
      ) : null}
      {shown.length ? (
        <div className="-mb-2 flex flex-col">
          {shown.map((person) => (
            <Collapse key={person.id} open={!leaving.has(person.id)}>
              <RowCard
                leading={<Avatar name={person.name} src={person.avatar_url} size={32} />}
                title={person.name}
                meta={[person.roll_no, cohort(person), timeAgo(person.created_at)].filter(Boolean).join(", ")}
                trailing={
                  <Button variant="secondary" size="sm" onClick={() => void onApprove([person])} disabled={leaving.has(person.id)} aria-label={`Approve ${person.name}`}>
                    Approve
                  </Button>
                }
                className="pr-1"
              />
            </Collapse>
          ))}
        </div>
      ) : null}
    </Panel>
  );
}

/** On a phone the queue is one row above the chart: "2 waiting", and Review. */
function WaitingSummary({ profiles }: { profiles: Source<Profile[]> }) {
  const waiting = profiles.data ? waitingOf(profiles.data) : null;
  return (
    <div className="@min-[600px]:hidden">
      {profiles.error && !waiting ? <ErrorBlock what="the approval queue" lastUpdated={lastUpdated(profiles)} onRetry={profiles.retry} className="min-h-11" /> : null}
      {!waiting && !profiles.error ? <RowCardsSkeleton count={1} label="Loading the approval queue" disc={false} /> : null}
      {waiting && !waiting.length ? <EmptyState title="No one is waiting for approval." /> : null}
      {waiting && waiting.length ? (
        <RowCard
          href={tabHref("approvals")}
          title={`${int(waiting.length)} waiting`}
          meta={waiting.map((person) => person.name).join(", ")}
          trailing={<span className="text-sm font-medium text-[var(--text)]">Review</span>}
          ariaLabel={`Review ${plural(waiting.length, "approval")}`}
        />
      ) : null}
    </div>
  );
}

/* ─── Paper downloads by subject: the one white inner card ──────────────────── */

const BAR_PITCH = "h-10";

function DownloadsCard({ papers, className }: { papers: Source<ExamPaper[]>; className?: string }) {
  const chartRef = useRef<HTMLDivElement>(null);
  const [chartFailed, setChartFailed] = useState(false);
  const [drawAttempt, setDrawAttempt] = useState(0);

  const rows = useMemo(() => {
    if (!papers.data) return null;
    const totals = new Map<string, number>();
    for (const paper of papers.data) {
      const label = subjectShort(paper.subject);
      totals.set(label, (totals.get(label) ?? 0) + (paper.download_count ?? 0));
    }
    return [...totals.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  }, [papers.data]);

  const total = rows?.reduce((sum, row) => sum + row.value, 0) ?? 0;
  const top = useMemo(() => {
    if (!papers.data?.length) return null;
    return [...papers.data].sort((a, b) => (b.download_count ?? 0) - (a.download_count ?? 0))[0];
  }, [papers.data]);

  useEffect(() => {
    const element = chartRef.current;
    if (!element || !rows?.length) return;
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
  }, [rows, drawAttempt]);

  const titleId = "admin-downloads";
  return (
    <section aria-labelledby={titleId} className={cn("inner-card flex min-h-full flex-col p-5", className)}>
      <div className="mb-3 flex min-h-6 items-center justify-between gap-3">
        <h2 id={titleId} className="text-h2">
          Paper downloads by subject
        </h2>
        {rows ? <span className="text-xs text-[var(--muted)] tabular">{plural(total, "download")}</span> : null}
      </div>

      {papers.error ? <ErrorBlock what="past papers" lastUpdated={lastUpdated(papers)} onRetry={papers.retry} className="min-h-11" /> : null}

      {!rows && !papers.error ? (
        <div role="status" aria-label="Loading paper downloads" className="grid gap-0.5">
          {[88, 72, 64, 28, 22].map((width) => (
            <div key={width} className={cn("flex items-center gap-3", BAR_PITCH)} aria-hidden="true">
              <span className="h-full min-w-0 flex-1">
                <span className="block h-full" style={{ width: `${width}%` }}>
                  <Skeleton className="h-full w-full" />
                </span>
              </span>
              <Skeleton className="h-3 w-8 shrink-0" />
            </div>
          ))}
        </div>
      ) : null}

      {rows && !rows.length ? (
        <EmptyState
          title="No past papers yet."
          action={
            <Link href="/archive" className="text-link -my-2.5 text-sm">
              Past Papers
            </Link>
          }
        />
      ) : null}

      {rows && rows.length ? (
        <>
          {chartFailed ? (
            <ErrorBlock what="the chart" onRetry={() => setDrawAttempt((n) => n + 1)} className="min-h-11" />
          ) : null}
          <figure aria-labelledby={titleId} className="m-0">
            {/* charts.js draws the ranked list into this element; React leaves its children alone */}
            <div
              ref={chartRef}
              className="text-sm text-[var(--text)] [&_li>span:last-child]:font-normal! [&_li>span:last-child]:text-[var(--muted)]"
              style={{ minHeight: rows.length * 42 - 2 }}
            />
          </figure>
          {top ? (
            <p className="mt-auto pt-4 text-xs text-[var(--muted)]">
              Top paper: {[top.course_code, top.exam_type, top.year].filter(Boolean).join(" ")}, {plural(top.download_count ?? 0, "download")}.
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

/* ─── Latest audit ─────────────────────────────────────────────────────────── */

function LatestAudit({ audit, people, className }: { audit: Source<AdminAuditLog[]>; people: Map<string, Profile>; className?: string }) {
  const latest = audit.data?.slice(0, 2) ?? null;
  return (
    <Panel title="Latest audit" titleId="admin-latest-audit" action={<ViewAll href={tabHref("audit")}>Audit log</ViewAll>} className={className}>
      {audit.error ? <ErrorBlock what="the audit log" lastUpdated={lastUpdated(audit)} onRetry={audit.retry} className="min-h-11" /> : null}
      {!latest && !audit.error ? (
        <div role="status" aria-label="Loading the audit log">
          {[0, 1].map((index) => (
            <div key={index} aria-hidden="true" className="flex h-12 items-center gap-3 border-t border-[var(--border)] first:border-t-0">
              <Skeleton className="h-3.5 flex-1" />
              <Skeleton className="h-3 w-12" />
            </div>
          ))}
        </div>
      ) : null}
      {latest && !latest.length ? <EmptyState title="No admin actions yet." /> : null}
      {latest && latest.length ? (
        <ul>
          {latest.map((log) => {
            const { actor, action } = describeAudit(log, people);
            return (
              <li key={log.id} className="flex min-h-12 items-center gap-3 border-t border-[var(--border)] py-2 first:border-t-0">
                <p className="min-w-0 flex-1 text-sm text-[var(--muted)]">
                  <span className="font-medium text-[var(--text)]">{actor}</span> {action}.
                </p>
                <time dateTime={log.created_at} title={new Date(log.created_at).toLocaleString("en-GB")} className="shrink-0 text-xs text-[var(--muted)] tabular">
                  {timeShort(log.created_at)}
                </time>
              </li>
            );
          })}
        </ul>
      ) : null}
    </Panel>
  );
}

/* ─── Loading layout, for the Suspense fallback and the signed-in wait ─────── */

export function OverviewSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <div className="grid grid-cols-12 gap-4">
        {["People", "Files", "Downloads", "Circles"].map((label) => (
          <LoadingTile key={label} label={label} />
        ))}
      </div>
      <div className="grid grid-cols-12 gap-4">
        <div className={cn(WAITING_PLACE, "panel")}>
          <Skeleton className="mb-3 h-4 w-40" />
          <RowCardsSkeleton count={2} label="Loading the approval queue" />
        </div>
        <div className={cn(CHART_PLACE, "inner-card p-5")}>
          <Skeleton className="mb-3 h-4 w-48" />
          {[0, 1, 2, 3, 4].map((index) => (
            <Skeleton key={index} className={cn("mb-0.5", BAR_PITCH)} />
          ))}
        </div>
        <div className={cn(AUDIT_PLACE, "panel")}>
          <Skeleton className="mb-3 h-4 w-28" />
          <Skeleton className="h-12" />
        </div>
      </div>
    </div>
  );
}
