"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { Missing, Panel, ProgressBar, ViewAll } from "@/components/ui/Kit";
import { isDemoMode, supabase } from "@/lib/supabase";
import type { ExamPaper, ResourceItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { STORAGE_LIMIT, STORAGE_LIMIT_LABEL, int, plural, sizeText, tabHref, useSource, type LogAction, type Source } from "./adminData";
import { RowCardsSkeleton, SourceError } from "./shared";

interface SystemProps {
  resources: Source<ResourceItem[]>;
  papers: Source<ExamPaper[]>;
  logAdminAction: LogAction;
}

/** A sign-in account with no profile row, from the get_orphan_users RPC. */
interface Orphan {
  id: string;
  email?: string | null;
  created_at?: string | null;
  raw_user_meta_data?: { name?: string; rollNo?: string; roll_no?: string } | null;
}

const loadOrphans = async (): Promise<Orphan[]> => {
  const { data, error } = await supabase.rpc("get_orphan_users");
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? (data as Orphan[]) : [];
};

/**
 * System: how much storage is used, is the database reachable, and are there sign-in accounts
 * without a profile (the repair tool the System tab has always had).
 */
export default function SystemSection({ resources, papers, logAdminAction }: SystemProps) {
  return (
    <div className="grid grid-cols-12 gap-4">
      <StoragePanel resources={resources} papers={papers} className="col-span-12 @min-[900px]:col-span-8" detailed />
      <ServicePanel resources={resources} papers={papers} className="col-span-12 @min-[900px]:col-span-4" />
      <RepairPanel logAdminAction={logAdminAction} className="col-span-12" />
    </div>
  );
}

/* ─── Storage: the bar at its true ratio, labelled at both ends ─────────────── */

export function StoragePanel({
  resources,
  papers,
  className,
  detailed,
}: {
  resources: Source<ResourceItem[]>;
  papers: Source<ExamPaper[]>;
  className?: string;
  /** The System tab adds the Vault and past-paper split; the Folders tab links here instead. */
  detailed?: boolean;
}) {
  const totals = useMemo(() => {
    if (!resources.data || !papers.data) return null;
    const vault = resources.data.reduce((sum, row) => sum + (Number(row.file_size) || 0), 0);
    const exams = papers.data.reduce((sum, row) => sum + (Number(row.file_size) || 0), 0);
    return { vault, exams, total: vault + exams, files: resources.data.length, papers: papers.data.length };
  }, [resources.data, papers.data]);

  const failed = resources.error || papers.error;
  return (
    <Panel
      title="Storage"
      titleId={detailed ? "admin-storage" : "admin-storage-summary"}
      action={detailed ? undefined : <ViewAll href={tabHref("system")}>System</ViewAll>}
      className={className}
    >
      {failed ? (
        <SourceError
          source={{
            error: true,
            loading: false,
            updatedAt: resources.updatedAt ?? papers.updatedAt,
            retry: () => {
              if (resources.error) resources.retry();
              if (papers.error) papers.retry();
            },
          }}
          what="storage"
          className="mb-3"
        />
      ) : null}

      {!totals && !failed ? (
        <div role="status" aria-label="Loading storage">
          <Skeleton className="h-10 w-28" />
          <Skeleton className="mt-3 h-1" />
          <div className="mt-1.5 flex justify-between">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-3 w-10" />
          </div>
        </div>
      ) : null}

      {totals ? (
        <>
          <p className="text-kpi">
            {sizeText(totals.total).split(" ")[0]}
            <span className="ml-1 text-sm text-[var(--muted)]">{sizeText(totals.total).split(" ")[1]}</span>
          </p>
          <ProgressBar
            value={totals.total}
            max={STORAGE_LIMIT}
            label={`${sizeText(totals.total)} of ${STORAGE_LIMIT_LABEL} used`}
            startLabel={`${sizeText(totals.total)} used`}
            endLabel={STORAGE_LIMIT_LABEL}
            className="mt-3"
          />
          {detailed ? (
            <dl className="mt-5">
              <div className="flex min-h-12 items-center justify-between gap-3 border-t border-[var(--rule)]">
                <dt className="text-sm text-[var(--text)]">
                  Vault files <span className="text-[var(--muted)] tabular">{`${int(totals.files)}`}</span>
                </dt>
                <dd className="text-sm tabular text-[var(--text)]">{sizeText(totals.vault)}</dd>
              </div>
              <div className="flex min-h-12 items-center justify-between gap-3 border-t border-[var(--rule)]">
                <dt className="text-sm text-[var(--text)]">
                  Past papers <span className="text-[var(--muted)] tabular">{`${int(totals.papers)}`}</span>
                </dt>
                <dd className="text-sm tabular text-[var(--text)]">{sizeText(totals.exams)}</dd>
              </div>
            </dl>
          ) : (
            <p className="mt-4 text-xs text-[var(--muted)]">{`${plural(totals.files, "Vault file")} and ${plural(totals.papers, "past paper")}.`}</p>
          )}
        </>
      ) : null}
    </Panel>
  );
}

/* ─── Service: what we actually know about the connection ──────────────────── */

function ServicePanel({ resources, papers, className }: { resources: Source<ResourceItem[]>; papers: Source<ExamPaper[]>; className?: string }) {
  const reached = Boolean(resources.data || papers.data);
  const failed = resources.error && papers.error;
  const loading = !reached && !failed;
  return (
    <Panel title="Service" titleId="admin-service" className={className}>
      <dl>
        <div className="flex min-h-12 items-center justify-between gap-3">
          <dt className="text-sm text-[var(--text)]">Database</dt>
          <dd className="text-sm text-[var(--muted)]">
            {isDemoMode ? "Not connected" : loading ? <Skeleton className="h-3.5 w-20" /> : failed ? <span className="text-[var(--negative)]">Not reachable</span> : "Connected"}
          </dd>
        </div>
        <div className="flex min-h-12 items-center justify-between gap-3 border-t border-[var(--rule)]">
          <dt className="text-sm text-[var(--text)]">Storage limit</dt>
          <dd className="text-sm tabular text-[var(--muted)]">{STORAGE_LIMIT_LABEL}</dd>
        </div>
        <div className="flex min-h-12 items-center justify-between gap-3 border-t border-[var(--rule)]">
          <dt className="text-sm text-[var(--text)]">Largest upload</dt>
          <dd className="text-sm tabular text-[var(--muted)]">50 MB</dd>
        </div>
      </dl>
    </Panel>
  );
}

/* ─── Account repair: sign-in accounts with no profile row ──────────────────── */

function RepairPanel({ logAdminAction, className }: { logAdminAction: LogAction; className?: string }) {
  const orphans = useSource(true, loadOrphans);
  const [repairing, setRepairing] = useState<string | null>(null);

  const repair = async (orphan: Orphan) => {
    const label = orphan.email || orphan.raw_user_meta_data?.name || "this account";
    setRepairing(orphan.id);
    const { error } = await supabase.rpc("repair_user", { target_user_id: orphan.id });
    setRepairing(null);
    if (error) {
      toast.error(`Couldn't repair ${label}.`, { description: error.message });
      return;
    }
    orphans.set((current) => current.filter((candidate) => candidate.id !== orphan.id));
    toast(`Repaired the profile for ${label}.`);
    await logAdminAction("repair_user", "user", orphan.id, { email: orphan.email ?? "", name: orphan.raw_user_meta_data?.name ?? "" });
  };

  const list = orphans.data;
  return (
    <Panel
      title="Account repair"
      titleId="admin-repair"
      count={list && list.length ? list.length : undefined}
      className={className}
    >
      <p className="text-body mb-3">Sign-in accounts that have no profile can&apos;t open ChemSAGE. Repair creates the missing profile from the sign-up details.</p>
      <SourceError source={orphans} what="accounts without a profile" className="mb-3" />
      {!list && !orphans.error ? <RowCardsSkeleton count={1} label="Loading accounts without a profile" disc={false} /> : null}
      {list && !list.length ? <EmptyState title="Every sign-in account has a profile." /> : null}
      {list && list.length ? (
        <ul className="flex flex-col gap-2">
          {list.map((orphan) => {
            const meta = orphan.raw_user_meta_data;
            const roll = meta?.rollNo || meta?.roll_no;
            return (
              <li key={orphan.id} className={cn("row-card pr-1", repairing === orphan.id && "opacity-50")}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-[var(--text)]">{orphan.email || <Missing label="No email" />}</span>
                  <span className="block truncate text-xs text-[var(--muted)] tabular">
                    {[meta?.name, roll].filter(Boolean).join(", ") || "No sign-up details"}
                  </span>
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void repair(orphan)}
                  loading={repairing === orphan.id}
                  aria-label={`Repair the profile for ${orphan.email || meta?.name || "this account"}`}
                >
                  Repair
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </Panel>
  );
}
