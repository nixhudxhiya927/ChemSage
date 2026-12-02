"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { Select } from "@/components/ui/Input";
import type { AdminAuditLog, Profile } from "@/lib/types";
import { clockTime, shortDate, timeShort } from "@/lib/utils";
import { actionKey, actionLabel, describeAudit, int, plural, type Source } from "./adminData";
import { BlockHead, SourceError } from "./shared";

interface AuditProps {
  audit: Source<AdminAuditLog[]>;
  people: Map<string, Profile>;
}

const PAGE = 50;

/** "26 Nov, 14:05" for the row's hover title: the full moment behind the short time. */
function fullTime(value: string) {
  return `${shortDate(value)}, ${clockTime(value)}`;
}

/**
 * Audit log: what changed, who did it, and when. Newest first, one sentence per row with the
 * time right-aligned, and an action-type filter built from the actions that occur.
 */
export default function AuditSection({ audit, people }: AuditProps) {
  const [action, setAction] = useState("all");
  const [shown, setShown] = useState(PAGE);

  const sorted = useMemo(
    () => (audit.data ? [...audit.data].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()) : null),
    [audit.data],
  );

  const options = useMemo(() => {
    if (!sorted) return [];
    const counts = new Map<string, number>();
    sorted.forEach((log) => counts.set(actionKey(log.action_type), (counts.get(actionKey(log.action_type)) ?? 0) + 1));
    return [...counts.entries()]
      .map(([key, count]) => ({ key, label: actionLabel(key), count }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [sorted]);

  const rows = useMemo(() => (sorted ? sorted.filter((log) => action === "all" || actionKey(log.action_type) === action) : null), [sorted, action]);

  return (
    <div className="grid grid-cols-12 gap-4">
      <section aria-labelledby="admin-audit" className="col-span-12 @min-[1060px]:col-span-8 @min-[1060px]:col-start-3">
        <BlockHead
          title="Audit log"
          id="admin-audit"
          meta={rows ? (action === "all" ? plural(rows.length, "entry", "entries") : `${int(rows.length)} of ${int(sorted?.length ?? 0)}`) : undefined}
        >
          <Select
            value={action}
            onChange={(event) => {
              setAction(event.target.value);
              setShown(PAGE);
            }}
            aria-label="Filter by action"
            wrapperClassName="w-56 max-w-full"
            disabled={!sorted || !sorted.length}
          >
            <option value="all">Every action</option>
            {options.map((option) => (
              <option key={option.key} value={option.key}>
                {`${option.label} (${int(option.count)})`}
              </option>
            ))}
          </Select>
        </BlockHead>

        <SourceError source={audit} what="the audit log" className="mb-3" />

        {!rows && !audit.error ? (
          <div role="status" aria-label="Loading the audit log" className="border-t border-[var(--border)]">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} aria-hidden="true" className="flex h-12 items-center gap-3 border-b border-[var(--rule)]">
                <Skeleton className="h-3.5 w-80 max-w-[70%]" />
                <span className="flex-1" />
                <Skeleton className="h-3 w-12" />
              </div>
            ))}
          </div>
        ) : null}

        {rows && !rows.length ? (
          action === "all" ? (
            <EmptyState title="No admin actions yet." />
          ) : (
            <EmptyState
              title="No actions of this type."
              action={
                <Button variant="secondary" size="sm" onClick={() => setAction("all")}>
                  Every action
                </Button>
              }
            />
          )
        ) : null}

        {rows && rows.length ? (
          <>
            <ol className="border-t border-[var(--border)]" aria-label="Audit log, newest first">
              {rows.slice(0, shown).map((log) => {
                const { actor, action: did } = describeAudit(log, people);
                return (
                  <li
                    key={log.id}
                    className="flex min-h-12 flex-col justify-center gap-0.5 border-b border-[var(--rule)] py-2.5 @min-[640px]:flex-row @min-[640px]:items-center @min-[640px]:justify-between @min-[640px]:gap-4"
                  >
                    <p className="min-w-0 text-sm text-[var(--muted)]">
                      <span className="font-medium text-[var(--text)]">{actor}</span> {did}.
                    </p>
                    <time dateTime={log.created_at} title={fullTime(log.created_at)} className="shrink-0 text-xs text-[var(--muted)] tabular @min-[640px]:text-right">
                      {timeShort(log.created_at)}
                    </time>
                  </li>
                );
              })}
            </ol>
            {rows.length > shown ? (
              <Button variant="secondary" size="sm" onClick={() => setShown((count) => count + PAGE)} className="mt-3">
                {`Show ${int(Math.min(PAGE, rows.length - shown))} more`}
              </Button>
            ) : null}
          </>
        ) : null}
      </section>
    </div>
  );
}
