"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { EmptyState, ErrorBlock, Skeleton } from "@/components/ui/Feedback";
import { Missing, Panel } from "@/components/ui/Kit";
import { MAX_FILE_MB } from "@/lib/library";
import { isDemoMode, supabase } from "@/lib/supabase";
import type { AdminStats } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  DATABASE_LIMIT,
  DATABASE_LIMIT_LABEL,
  STORAGE_LIMIT,
  STORAGE_LIMIT_LABEL,
  int,
  lastUpdated,
  sizeText,
  useSource,
  type Source,
} from "./adminData";
import { UsageBar } from "./OverviewSection";
import { LimitsPanel } from "./LimitsPanel";
import { RowCardsSkeleton, SourceError } from "./shared";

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
 * System: how close the project is to the Supabase free plan, the limits uploads run under,
 * and sign-in accounts that have no profile (with the repair tool).
 */
export default function SystemSection({ stats, onRepaired }: { stats: Source<AdminStats | null>; onRepaired: () => void }) {
  return (
    <div className="grid grid-cols-12 gap-4">
      <UsageDetail stats={stats} className="col-span-12 @min-[900px]:col-span-7" />
      <ServicePanel stats={stats} className="col-span-12 @min-[900px]:col-span-5" />
      <LimitsPanel className="col-span-12" />
      <RepairPanel onRepaired={onRepaired} className="col-span-12" />
    </div>
  );
}

/* ─── Usage against the free plan ──────────────────────────────────────────── */

function UsageDetail({ stats, className }: { stats: Source<AdminStats | null>; className?: string }) {
  const s = stats.data;
  return (
    <Panel title="Free plan usage" titleId="admin-storage" className={className}>
      {stats.error && !s ? <ErrorBlock what="usage" lastUpdated={lastUpdated(stats)} onRetry={stats.retry} className="min-h-11" /> : null}
      {!s && !stats.error ? (
        <div role="status" aria-label="Loading usage" className="space-y-6">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : null}
      {s ? (
        <>
          <div className="space-y-6">
            <UsageBar label="File storage" used={s.storage_bytes} limit={STORAGE_LIMIT} limitLabel={STORAGE_LIMIT_LABEL} />
            <UsageBar label="Database" used={s.database_bytes} limit={DATABASE_LIMIT} limitLabel={DATABASE_LIMIT_LABEL} />
          </div>
          <dl className="mt-6">
            <Fact label="Past papers and Vault files" value={`${int(s.papers + s.notes)} files, ${sizeText(s.storage_bytes)}`} />
            <Fact label="Average file" value={s.papers + s.notes ? sizeText(s.storage_bytes / (s.papers + s.notes)) : <Missing label="No files" />} />
            <Fact label="Room left for files at that size" value={s.papers + s.notes ? `about ${int(Math.max(0, Math.floor((STORAGE_LIMIT - s.storage_bytes) / Math.max(1, s.storage_bytes / (s.papers + s.notes)))))}` : <Missing label="No files" />} />
          </dl>
          <p className="mt-4 text-xs text-[var(--muted)]">
            File storage counts the papers and Vault files on record; avatars and banners add a little more. Old notifications and audit entries are pruned every night to keep the database small.
          </p>
        </>
      ) : null}
    </Panel>
  );
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-3 border-t border-[var(--rule)]">
      <dt className="text-sm text-[var(--text)]">{label}</dt>
      <dd className="text-right text-sm tabular text-[var(--muted)]">{value}</dd>
    </div>
  );
}

/* ─── Service: what we actually know about the connection and the limits ──── */

function ServicePanel({ stats, className }: { stats: Source<AdminStats | null>; className?: string }) {
  const loading = !stats.data && !stats.error;
  return (
    <Panel title="Service" titleId="admin-service" className={className}>
      <dl>
        <div className="flex min-h-12 items-center justify-between gap-3">
          <dt className="text-sm text-[var(--text)]">Database</dt>
          <dd className="text-sm text-[var(--muted)]">
            {isDemoMode ? (
              "Not connected (demo data)"
            ) : loading ? (
              <Skeleton className="h-3.5 w-20" />
            ) : stats.error && !stats.data ? (
              <span className="text-[var(--negative)]">Not reachable</span>
            ) : (
              <span className="text-[var(--positive)]">Connected</span>
            )}
          </dd>
        </div>
        <Fact label="Plan" value="Supabase Free" />
        <Fact label="Largest upload" value={`${MAX_FILE_MB} MB by default (see Fair-use limits)`} />
        <Fact label="Avatar, banner" value="2 MB, 4 MB" />
        <Fact label="Courses in the catalogue" value={stats.data ? int(stats.data.courses) : <Missing label="Not loaded" />} />
      </dl>
    </Panel>
  );
}

/* ─── Account repair: sign-in accounts with no profile row ──────────────────── */

function RepairPanel({ onRepaired, className }: { onRepaired: () => void; className?: string }) {
  const orphans = useSource(true, loadOrphans);
  const [repairing, setRepairing] = useState<string | null>(null);

  const repair = async (orphan: Orphan) => {
    const label = orphan.email || orphan.raw_user_meta_data?.name || "this account";
    setRepairing(orphan.id);
    // repair_user writes its own audit entry
    const { error } = await supabase.rpc("repair_user", { target_user_id: orphan.id });
    setRepairing(null);
    if (error) {
      toast.error(`Couldn't repair ${label}.`, { description: error.message });
      return;
    }
    orphans.set((current) => current.filter((candidate) => candidate.id !== orphan.id));
    toast.success(`Repaired the profile for ${label}. It now waits for approval.`);
    onRepaired();
  };

  const list = orphans.data;
  return (
    <Panel title="Account repair" titleId="admin-repair" count={list && list.length ? list.length : undefined} className={className}>
      <p className="text-body mb-3">
        Sign-in accounts that have no profile can&apos;t open ChemSAGE. Repair creates the missing profile from the sign-up details; it then waits for approval.
      </p>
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
                  <span className="block truncate text-xs text-[var(--muted)] tabular">{[meta?.name, roll].filter(Boolean).join(", ") || "No sign-up details"}</span>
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
