"use client";

import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { EmptyState, ErrorBlock, Skeleton } from "@/components/ui/Feedback";
import { FigureTile, Missing, Panel, ProgressBar, RowCard, ViewAll } from "@/components/ui/Kit";
import type { AdminAuditLog, AdminStats, Profile } from "@/lib/types";
import { cn, shortDate, timeAgo, timeShort } from "@/lib/utils";
import {
  DATABASE_LIMIT,
  DATABASE_LIMIT_LABEL,
  STORAGE_LIMIT,
  STORAGE_LIMIT_LABEL,
  cohort,
  describeAudit,
  int,
  lastUpdated,
  plural,
  sizeText,
  tabHref,
  waitingOf,
  type ApproveFn,
  type Source,
} from "./adminData";
import { Collapse, RowCardsSkeleton } from "./shared";

const TILE = "col-span-6 @min-[900px]:col-span-3";

interface OverviewProps {
  stats: Source<AdminStats | null>;
  profiles: Source<Profile[]>;
  audit: Source<AdminAuditLog[]>;
  people: Map<string, Profile>;
  leaving: ReadonlySet<string>;
  onApprove: ApproveFn;
}

/**
 * Overview: how many people and files, what was shared these eight weeks, who shares most,
 * how close the project is to the free plan, and who is waiting for me.
 */
export default function OverviewSection({ stats, profiles, audit, people, leaving, onApprove }: OverviewProps) {
  return (
    <div className="flex flex-col gap-4">
      <Figures stats={stats} />
      <div className="grid grid-cols-12 gap-4">
        <UploadsCard stats={stats} className="col-span-12 @min-[1000px]:col-span-8" />
        <WaitingPanel profiles={profiles} leaving={leaving} onApprove={onApprove} className="col-span-12 @min-[1000px]:col-span-4" />
        <UsagePanel stats={stats} className="col-span-12 @min-[700px]:col-span-6 @min-[1000px]:col-span-4" />
        <ContributorsPanel stats={stats} className="col-span-12 @min-[700px]:col-span-6 @min-[1000px]:col-span-4" />
        <LatestAudit audit={audit} people={people} className="col-span-12 @min-[1000px]:col-span-4" />
      </div>
    </div>
  );
}

/* ─── Figures ──────────────────────────────────────────────────────────────── */

function Figures({ stats }: { stats: Source<AdminStats | null> }) {
  const labels = ["People", "Past papers", "Vault files", "Downloads"];
  if (stats.error && !stats.data) {
    return (
      <section aria-label="Figures" className="grid grid-cols-12 gap-4">
        {labels.map((label) => (
          <ErrorTile key={label} label={label} onRetry={stats.retry} />
        ))}
      </section>
    );
  }
  const s = stats.data;
  if (!s) {
    return (
      <section aria-label="Figures" className="grid grid-cols-12 gap-4">
        {labels.map((label) => (
          <LoadingTile key={label} label={label} />
        ))}
      </section>
    );
  }
  const peopleCaption = [`${int(s.users_pending)} waiting`, s.users_banned ? `${int(s.users_banned)} banned` : ""].filter(Boolean).join(", ");
  return (
    <section aria-label="Figures" className="grid grid-cols-12 gap-4">
      <FigureTile label="Active members" value={int(s.users_active)} caption={peopleCaption} href={tabHref("users")} className={TILE} />
      <FigureTile label="Past papers" value={int(s.papers)} caption={`${plural(s.courses, "course")} in the catalogue`} href={tabHref("content")} className={TILE} />
      <FigureTile label="Vault files" value={int(s.notes)} caption={`${sizeText(s.storage_bytes)} stored in all`} href={tabHref("content")} className={TILE} />
      <FigureTile label="Downloads, 30 days" value={int(s.downloads_30d)} caption={`${int(s.downloads_7d)} in the last 7 days`} className={TILE} />
    </section>
  );
}

function TileFrame({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex min-h-28 flex-col rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-4 sm:min-h-32", TILE)}>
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

/* ─── Uploads per week: stacked bars, papers in the accent, notes in grey ──── */

const CHART_HEIGHT = 168;

function UploadsCard({ stats, className }: { stats: Source<AdminStats | null>; className?: string }) {
  const weeks = stats.data?.uploads_by_week ?? null;
  const max = weeks ? Math.max(1, ...weeks.map((week) => week.papers + week.notes)) : 1;
  const total = weeks ? weeks.reduce((sum, week) => sum + week.papers + week.notes, 0) : 0;
  const titleId = "admin-uploads";

  return (
    <section aria-labelledby={titleId} className={cn("inner-card flex flex-col p-5", className)}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={titleId} className="text-h2">
          Uploads, last 8 weeks
        </h2>
        <div className="flex items-center gap-4 text-xs text-[var(--muted)]">
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-[3px] bg-[var(--chart-1)]" />
            Past papers
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-[3px] bg-[var(--chart-3)]" />
            Vault files
          </span>
          {weeks ? <span className="tabular">{plural(total, "upload")}</span> : null}
        </div>
      </div>

      {stats.error && !weeks ? <ErrorBlock what="uploads" lastUpdated={lastUpdated(stats)} onRetry={stats.retry} className="min-h-11" /> : null}

      {!weeks && !stats.error ? (
        <div role="status" aria-label="Loading uploads" className="flex items-end gap-3" style={{ height: CHART_HEIGHT }}>
          {[40, 65, 30, 80, 55, 20, 70, 45].map((height, index) => (
            <div key={index} className="flex h-full flex-1 items-end">
              <div className="w-full" style={{ height: `${height}%` }}>
                <Skeleton className="h-full w-full" />
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {weeks ? (
        <figure aria-labelledby={titleId} className="m-0">
          <ol className="flex items-end gap-2 sm:gap-3" style={{ height: CHART_HEIGHT }}>
            {weeks.map((week) => {
              const all = week.papers + week.notes;
              const label = `Week of ${shortDate(week.week)}: ${plural(week.papers, "paper")}, ${plural(week.notes, "Vault file")}`;
              return (
                <li key={week.week} className="group relative flex h-full flex-1 flex-col justify-end" title={label} aria-label={label}>
                  {all ? (
                    <span className="mb-1 text-center text-[11px] text-[var(--muted)] tabular opacity-0 transition-opacity duration-[var(--t-hover)] group-hover:opacity-100">{all}</span>
                  ) : null}
                  <span
                    className="flex w-full flex-col overflow-hidden rounded-t-[6px] transition-[height] duration-[var(--t-page)] ease-[var(--ease-out)]"
                    style={{ height: all ? `${(all / max) * 100}%` : 2 }}
                  >
                    {all ? (
                      <>
                        <span className="w-full bg-[var(--chart-3)]" style={{ flexGrow: week.notes }} />
                        <span className="w-full bg-[var(--chart-1)]" style={{ flexGrow: week.papers }} />
                      </>
                    ) : (
                      <span className="h-full w-full bg-[var(--chart-muted)]" />
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
          <div className="mt-2 flex gap-2 border-t border-[var(--rule)] pt-2 sm:gap-3">
            {weeks.map((week, index) => (
              <span key={week.week} className="flex-1 text-center text-[11px] text-[var(--muted)] tabular">
                {index % 2 === weeks.length % 2 || index === weeks.length - 1 ? shortDate(week.week) : ""}
              </span>
            ))}
          </div>
        </figure>
      ) : null}
    </section>
  );
}

/* ─── Free plan usage ──────────────────────────────────────────────────────── */

function UsagePanel({ stats, className }: { stats: Source<AdminStats | null>; className?: string }) {
  const s = stats.data;
  return (
    <Panel title="Free plan usage" titleId="admin-usage" action={<ViewAll href={tabHref("system")}>System</ViewAll>} className={className}>
      {stats.error && !s ? <ErrorBlock what="usage" lastUpdated={lastUpdated(stats)} onRetry={stats.retry} className="min-h-11" /> : null}
      {!s && !stats.error ? (
        <div role="status" aria-label="Loading usage" className="space-y-6">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : null}
      {s ? (
        <div className="space-y-5">
          <UsageBar label="File storage" used={s.storage_bytes} limit={STORAGE_LIMIT} limitLabel={STORAGE_LIMIT_LABEL} />
          <UsageBar label="Database" used={s.database_bytes} limit={DATABASE_LIMIT} limitLabel={DATABASE_LIMIT_LABEL} />
        </div>
      ) : null}
    </Panel>
  );
}

export function UsageBar({ label, used, limit, limitLabel }: { label: string; used: number; limit: number; limitLabel: string }) {
  const share = limit > 0 ? used / limit : 0;
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <span className="text-sm text-[var(--text)]">{label}</span>
        <span className={cn("text-xs tabular", share >= 0.8 ? "text-[var(--negative)]" : "text-[var(--muted)]")}>{`${Math.round(share * 100)}%`}</span>
      </div>
      <ProgressBar value={used} max={limit} label={`${label}: ${sizeText(used)} of ${limitLabel}`} startLabel={`${sizeText(used)} used`} endLabel={limitLabel} />
    </div>
  );
}

/* ─── Top contributors ─────────────────────────────────────────────────────── */

function ContributorsPanel({ stats, className }: { stats: Source<AdminStats | null>; className?: string }) {
  const rows = stats.data?.top_contributors ?? null;
  return (
    <Panel title="Top contributors" titleId="admin-contributors" className={className}>
      {stats.error && !rows ? <ErrorBlock what="contributors" lastUpdated={lastUpdated(stats)} onRetry={stats.retry} className="min-h-11" /> : null}
      {!rows && !stats.error ? <RowCardsSkeleton count={3} label="Loading contributors" /> : null}
      {rows && !rows.length ? <EmptyState title="Nobody has uploaded yet." /> : null}
      {rows && rows.length ? (
        <ol className="flex flex-col">
          {rows.map((person, index) => (
            <li key={person.id}>
              <Link
                href={`/profile/${person.id}`}
                className="pressable -mx-2 flex min-h-12 items-center gap-3 rounded-[var(--radius-md)] px-2 hover:bg-[var(--panel-hover)]"
              >
                <span className="w-4 shrink-0 text-xs text-[var(--muted)] tabular">{index + 1}</span>
                <Avatar name={person.name} size={28} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-[var(--text)]">{person.name}</span>
                  <span className="block truncate text-xs text-[var(--muted)] tabular">{person.roll_no}</span>
                </span>
                <span className="shrink-0 text-sm tabular text-[var(--text)]">{int(person.uploads)}</span>
              </Link>
            </li>
          ))}
        </ol>
      ) : null}
    </Panel>
  );
}

/* ─── Waiting for approval ─────────────────────────────────────────────────── */

const SHOWN_WAITING = 3;

function WaitingPanel({
  profiles,
  leaving,
  onApprove,
  className,
}: {
  profiles: Source<Profile[]>;
  leaving: ReadonlySet<string>;
  onApprove: ApproveFn;
  className?: string;
}) {
  const waiting = profiles.data ? waitingOf(profiles.data) : null;
  const shown = waiting?.slice(0, SHOWN_WAITING) ?? [];
  return (
    <Panel
      title="Waiting for approval"
      titleId="admin-waiting"
      count={waiting && waiting.length ? waiting.length : undefined}
      action={waiting && waiting.length > SHOWN_WAITING ? <ViewAll href={tabHref("approvals")} label="All approvals" /> : null}
      className={className}
    >
      {profiles.error ? <ErrorBlock what="the approval queue" lastUpdated={lastUpdated(profiles)} onRetry={profiles.retry} className="min-h-11" /> : null}
      {!waiting && !profiles.error ? <RowCardsSkeleton count={2} label="Loading the approval queue" /> : null}
      {waiting && !waiting.length ? <EmptyState title="No one is waiting." /> : null}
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

/* ─── Latest audit ─────────────────────────────────────────────────────────── */

function LatestAudit({ audit, people, className }: { audit: Source<AdminAuditLog[]>; people: Map<string, Profile>; className?: string }) {
  const latest = audit.data?.slice(0, 4) ?? null;
  return (
    <Panel title="Latest actions" titleId="admin-latest-audit" action={<ViewAll href={tabHref("audit")}>Audit log</ViewAll>} className={className}>
      {audit.error ? <ErrorBlock what="the audit log" lastUpdated={lastUpdated(audit)} onRetry={audit.retry} className="min-h-11" /> : null}
      {!latest && !audit.error ? (
        <div role="status" aria-label="Loading the audit log" className="space-y-3">
          <Skeleton className="h-4" />
          <Skeleton className="h-4" />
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
                <time dateTime={log.created_at} className="shrink-0 text-xs text-[var(--muted)] tabular">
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
        {["People", "Past papers", "Vault files", "Downloads"].map((label) => (
          <LoadingTile key={label} label={label} />
        ))}
      </div>
      <div className="grid grid-cols-12 gap-4">
        <div className="inner-card col-span-12 p-5 @min-[1000px]:col-span-8">
          <Skeleton className="mb-4 h-4 w-48" />
          <div style={{ height: CHART_HEIGHT }}>
            <Skeleton className="h-full" />
          </div>
        </div>
        <div className="panel col-span-12 @min-[1000px]:col-span-4">
          <Skeleton className="mb-3 h-4 w-40" />
          <RowCardsSkeleton count={2} label="Loading the approval queue" />
        </div>
      </div>
    </div>
  );
}
