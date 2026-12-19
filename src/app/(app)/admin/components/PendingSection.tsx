"use client";

import { useMemo, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/Avatar";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { Panel } from "@/components/ui/Kit";
import { supabase } from "@/lib/supabase";
import { parseRollNo } from "@/lib/rollno";
import type { Profile, RegisteredRollNo } from "@/lib/types";
import { cn, fileToText, timeAgo } from "@/lib/utils";
import { cohort, int, plural, tabHref, waitingOf, type ApproveFn, type LogAction, type RejectFn, type Source } from "./adminData";
import { BlockHead, Collapse, RulesSkeleton, SourceError } from "./shared";
import { UploadRequestsPanel } from "./UploadRequestsPanel";

interface PendingProps {
  profiles: Source<Profile[]>;
  registry: Source<RegisteredRollNo[]>;
  leaving: ReadonlySet<string>;
  onApprove: ApproveFn;
  onReject: RejectFn;
  logAdminAction: LogAction;
}

/* Container widths: two-line rows under 640, the table from 640, every column from 900. */

/**
 * Approvals: should these students get access? Each request is checked against the department
 * list; Approve is one press, Reject confirms by naming the student. Below the queue, the
 * department list itself can be extended from a CSV.
 */
export default function PendingSection({ profiles, registry, leaving, onApprove, onReject, logAdminAction }: PendingProps) {
  const waiting = useMemo(() => (profiles.data ? waitingOf(profiles.data) : null), [profiles.data]);
  const registered = useMemo(
    () => (registry.data ? new Set(registry.data.map((row) => row.roll_no.trim().toUpperCase())) : null),
    [registry.data],
  );
  const busy = waiting ? waiting.some((person) => leaving.has(person.id)) : false;

  const bulkLabel = waiting?.length === 2 ? "Approve both" : `Approve ${int(waiting?.length ?? 0)}`;

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="admin-approvals">
        <BlockHead
          title="Waiting for approval"
          id="admin-approvals"
          meta={waiting && waiting.length ? plural(waiting.length, "request") : undefined}
          className="@max-[639px]:[&>div:last-child]:w-full"
        >
          {waiting && waiting.length > 1 ? (
            <Button variant="primary" onClick={() => void onApprove(waiting)} disabled={busy} className="@max-[639px]:w-full">
              <span className="@max-[639px]:hidden">{bulkLabel}</span>
              <span className="@min-[640px]:hidden">{`Approve ${int(waiting.length)}`}</span>
            </Button>
          ) : null}
        </BlockHead>

        <SourceError source={profiles} what="the approval queue" className="mb-3" />

        {!waiting && !profiles.error ? <RulesSkeleton count={2} label="Loading the approval queue" /> : null}

        {waiting && !waiting.length ? (
          <EmptyState
            title="No one is waiting for approval."
            action={
              <ButtonLink href={tabHref("users")} scroll={false} variant="secondary" size="sm">
                Users
              </ButtonLink>
            }
          />
        ) : null}

        {waiting && waiting.length ? (
          <>
            {/* Tablet and desktop: one row per request on rules */}
            <div className="hidden @min-[640px]:block">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Roll number</th>
                    <th scope="col" className="hidden @min-[900px]:table-cell">
                      Programme
                    </th>
                    <th scope="col" className="hidden @min-[900px]:table-cell">
                      Batch
                    </th>
                    <th scope="col">Requested</th>
                    <th scope="col" className="hidden @min-[900px]:table-cell">
                      Department list
                    </th>
                    <th scope="col" className="n">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {waiting.map((person) => {
                    const gone = leaving.has(person.id);
                    return (
                      <tr
                        key={person.id}
                        aria-busy={gone || undefined}
                        className={cn("transition-opacity duration-[var(--t-ui)] ease-[var(--ease-out)]", gone && "opacity-0")}
                      >
                        <td className="py-0">
                          <span className="flex min-h-[var(--row-height)] items-center gap-3">
                            <Avatar name={person.name} src={person.avatar_url} size={32} />
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium text-[var(--text)]">{person.name}</span>
                              <span className="block @min-[900px]:hidden">
                                <RosterCheck person={person} registered={registered} registry={registry} small />
                              </span>
                            </span>
                          </span>
                        </td>
                        <td className="tabular text-[var(--muted)]">{person.roll_no}</td>
                        <td className="hidden text-[var(--muted)] @min-[900px]:table-cell">{person.programme}</td>
                        <td className="hidden tabular text-[var(--muted)] @min-[900px]:table-cell">{person.batch_year}</td>
                        <td className="whitespace-nowrap text-[var(--muted)]">
                          <time dateTime={person.created_at}>{timeAgo(person.created_at)}</time>
                        </td>
                        <td className="hidden @min-[900px]:table-cell">
                          <RosterCheck person={person} registered={registered} registry={registry} />
                        </td>
                        <td className="n py-0">
                          <span className="flex items-center justify-end gap-1">
                            <Button variant="secondary" size="sm" onClick={() => void onApprove([person])} disabled={gone} aria-label={`Approve ${person.name}`}>
                              Approve
                            </Button>
                            <Button variant="danger-ghost" size="sm" onClick={() => onReject(person)} disabled={gone} aria-label={`Reject ${person.name}`}>
                              Reject
                            </Button>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Phone: two-line rows, the actions as compact text */}
            <ul className="border-t border-[var(--border)] @min-[640px]:hidden" aria-label="Waiting for approval">
              {waiting.map((person) => {
                const gone = leaving.has(person.id);
                return (
                  <li key={person.id}>
                    <Collapse open={!gone} gap={false}>
                      <div className="flex items-start gap-3 border-b border-[var(--rule)] py-3">
                        <Avatar name={person.name} src={person.avatar_url} size={32} className="mt-0.5" />
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                            <span className="font-medium text-[var(--text)]">{person.name}</span>
                            <span className="tabular text-[var(--muted)]">{person.roll_no}</span>
                          </p>
                          <p className="text-xs text-[var(--muted)]">
                            {[cohort(person), timeAgo(person.created_at)].filter(Boolean).join(", ")}
                          </p>
                          <RosterCheck person={person} registered={registered} registry={registry} small />
                          <div className="-mb-2 flex gap-5">
                            <Button variant="text" onClick={() => void onApprove([person])} disabled={gone} aria-label={`Approve ${person.name}`}>
                              Approve
                            </Button>
                            <Button
                              variant="text"
                              onClick={() => onReject(person)}
                              disabled={gone}
                              aria-label={`Reject ${person.name}`}
                              className="text-[var(--negative)]"
                            >
                              Reject
                            </Button>
                          </div>
                        </div>
                      </div>
                    </Collapse>
                  </li>
                );
              })}
            </ul>
          </>
        ) : null}
      </section>

      <RosterImport registry={registry} logAdminAction={logAdminAction} />
      <UploadRequestsPanel />
    </div>
  );
}

/* ─── Department list check: words, never a pill beside another status ─────── */

function RosterCheck({
  person,
  registered,
  registry,
  small,
}: {
  person: Profile;
  registered: Set<string> | null;
  registry: Source<RegisteredRollNo[]>;
  small?: boolean;
}) {
  const size = small ? "text-xs" : "text-sm";
  if (!registered) {
    if (registry.error) return <span className={cn(size, "text-[var(--muted)]")}>Couldn&apos;t check the department list</span>;
    return <Skeleton className={cn("inline-block w-36 align-middle", small ? "h-3" : "h-3.5")} />;
  }
  const listed = registered.has((person.roll_no || "").trim().toUpperCase());
  return listed ? (
    <span className={cn(size, "text-[var(--positive)]")}>On the department list</span>
  ) : (
    <span className={cn(size, "text-[var(--negative)]")}>Not on the department list</span>
  );
}

/* ─── Department list import ───────────────────────────────────────────────── */

const PREVIEW_ROWS = 5;

function RosterImport({ registry, logAdminAction }: { registry: Source<RegisteredRollNo[]>; logAdminAction: LogAction }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<RegisteredRollNo[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [fileName, setFileName] = useState("");
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setRows([]);
    setSkipped(0);
    setFileName("");
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const onFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    /* Clear the picker so choosing the same file again (after a fix, or a failed read) fires again */
    event.target.value = "";
    if (!file) return;
    setError(null);
    setFileName(file.name);
    try {
      const text = await fileToText(file);
      const lines = text.trim().split(/\r?\n/).slice(1);
      /* Keyed by roll number: a repeated row keeps its last name, and the upsert never sees a roll number twice */
      const byRoll = new Map<string, RegisteredRollNo>();
      let bad = 0;
      for (const line of lines) {
        const parts = line.split(",").map((part) => part.trim().replace(/^"|"$/g, ""));
        if (!parts[0]) continue;
        try {
          const roll = parseRollNo(parts[0]);
          byRoll.set(roll.roll_no, { roll_no: roll.roll_no, name: parts[1] || "", programme: roll.programme, batch_year: roll.batch_year });
        } catch {
          bad += 1;
        }
      }
      const parsed = [...byRoll.values()];
      setRows(parsed);
      setSkipped(bad);
      if (!parsed.length) setError("No roll numbers in this file are in the CY25B013 form.");
    } catch {
      setRows([]);
      setError("Couldn't read this file. Save it as a CSV and try again.");
    }
  };

  const onImport = async () => {
    setImporting(true);
    setError(null);
    const { error: upsertError } = await supabase.from("registered_rollnos").upsert(rows, { onConflict: "roll_no" });
    setImporting(false);
    if (upsertError) {
      setError(`Couldn't add the roll numbers. ${upsertError.message}`);
      return;
    }
    const added = rows.length;
    registry.set((current) => {
      const next = new Map(current.map((row) => [row.roll_no, row]));
      rows.forEach((row) => next.set(row.roll_no, row));
      return [...next.values()];
    });
    toast(`Added ${plural(added, "roll number")} to the department list.`);
    reset();
    await logAdminAction("import_roll_numbers", "system", undefined, { count: added });
  };

  return (
    <Panel
      title="Department list"
      titleId="admin-roster"
      meta={registry.data ? plural(registry.data.length, "roll number") : undefined}
    >
      <SourceError source={registry} what="the department list" className="mb-3" />
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <p className="text-body min-w-0">
          Add roll numbers from a CSV whose first two columns are roll_no and name. Existing roll numbers are updated.
        </p>
        <input ref={inputRef} type="file" accept=".csv,text/csv" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(event) => void onFile(event)} />
        <Button variant="secondary" onClick={() => inputRef.current?.click()} disabled={importing}>
          <Upload size={16} strokeWidth={1.5} aria-hidden="true" />
          Choose a CSV
        </Button>
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-[var(--negative)]">
          {error}
        </p>
      ) : null}

      {rows.length ? (
        <div className="mt-4">
          <p className="text-sm text-[var(--text)]">
            {fileName ? `${fileName}: ` : ""}
            {plural(rows.length, "roll number")} ready
            {skipped ? <span className="text-[var(--muted)]">{`, ${plural(skipped, "row")} skipped`}</span> : null}
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            {rows.slice(0, PREVIEW_ROWS).map((row) => (
              <li key={row.roll_no} className="row-card">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-[var(--text)]">{row.name || row.roll_no}</span>
                  <span className="block truncate text-xs text-[var(--muted)] tabular">
                    {[row.name ? row.roll_no : "", cohort(row)].filter(Boolean).join(", ")}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          {rows.length > PREVIEW_ROWS ? (
            <p className="mt-2 text-xs text-[var(--muted)]">{`And ${plural(rows.length - PREVIEW_ROWS, "more roll number")}.`}</p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => void onImport()} loading={importing}>
              {`Add ${plural(rows.length, "roll number")}`}
            </Button>
            <Button variant="ghost" onClick={reset} disabled={importing}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </Panel>
  );
}
