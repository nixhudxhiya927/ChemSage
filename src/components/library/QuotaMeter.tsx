"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Gauge } from "lucide-react";
import { Popover } from "@/components/ui/Menu";
import { quotaSnapshot, refreshQuota, resetLabel, subscribeQuota, type Quota, type QuotaWindow } from "@/lib/files";
import { cn, formatBytes } from "@/lib/utils";

/** The fair-use quota, kept fresh across the tab (refreshed when older than 30 seconds). */
export function useQuota() {
  const quota = useSyncExternalStore(subscribeQuota, quotaSnapshot, () => null);
  useEffect(() => {
    void refreshQuota(30_000);
  }, []);
  return quota;
}

const share = (used: number, limit: number) => (limit > 0 ? Math.min(1, used / limit) : 0);

function tone(value: number) {
  if (value >= 1) return "bg-[var(--negative)]";
  if (value >= 0.8) return "bg-[var(--warning)]";
  return "bg-[var(--text)]";
}

function Meter({ label, used, limit, format = String, resets }: { label: string; used: number; limit: number; format?: (n: number) => string; resets?: string | null }) {
  const value = share(used, limit);
  const left = Math.max(0, limit - used);
  return (
    <div className="px-4 py-2.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-[var(--text)]">{label}</span>
        <span className="tabular text-[var(--muted)]">
          {format(used)} of {format(limit)}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={used}
        className="mt-1.5 h-1 overflow-hidden rounded-full bg-[var(--rule)]"
      >
        <div className={cn("h-full rounded-full transition-[width] duration-[var(--t-ui)]", tone(value))} style={{ width: used > 0 ? `max(2px, ${value * 100}%)` : 0 }} />
      </div>
      <p className="mt-1 text-xs text-[var(--muted)]">
        {left > 0 ? `${format(left)} left` : "Used up"}
        {resets && used > 0 ? ` · frees up from ${resetLabel(resets)}` : ""}
      </p>
    </div>
  );
}

function burstLine(window: QuotaWindow, noun: string) {
  if (!window.burst_limit) return null;
  return `At most ${window.burst_limit} ${noun} in any 10 minutes (${window.burst ?? 0} now).`;
}

/** What is left today, as one quiet chip with the full picture behind it. */
export function QuotaMeter({ className }: { className?: string }) {
  const quota = useQuota();
  if (!quota) return null;
  return <QuotaChip quota={quota} className={className} />;
}

function QuotaChip({ quota, className }: { quota: Quota; className?: string }) {
  const downloads = quota.downloads;
  const bytesShare = share(downloads.bytes ?? 0, downloads.bytes_limit ?? 0);
  const countShare = share(downloads.used, downloads.limit);
  const worst = Math.max(bytesShare, countShare, share(quota.views.used, quota.views.limit));
  const left = Math.max(0, downloads.limit - downloads.used);

  return (
    <Popover
      align="end"
      className={className}
      label="Fair-use limits"
      panelClassName="w-[min(22rem,calc(100vw-2rem))] max-w-none py-2"
      trigger={({ open, toggle }) => (
        <button
          type="button"
          data-popover-trigger
          onClick={toggle}
          aria-haspopup="dialog"
          aria-expanded={open}
          title="Fair-use limits"
          className={cn(
            "pressable inline-flex h-9 items-center gap-2 rounded-[var(--radius-control)] px-3 text-sm shadow-[inset_0_0_0_1px_var(--control)] hover:bg-[var(--hover)]",
            worst >= 1 ? "text-[var(--negative)]" : worst >= 0.8 ? "text-[var(--warning)]" : "text-[var(--muted)]",
          )}
        >
          <Gauge size={15} aria-hidden="true" />
          {quota.exempt ? (
            <span>No limits (admin)</span>
          ) : (
            <span className="tabular">
              {left} <span className="hidden sm:inline">downloads</span> left
            </span>
          )}
        </button>
      )}
    >
      {() => (
        <div>
          <p className="px-4 pb-1 pt-1.5 text-sm font-medium text-[var(--text)]">Today&apos;s fair use</p>
          <p className="px-4 pb-1 text-xs text-[var(--muted)]">
            {quota.exempt
              ? "Admins aren't limited, but what you use still counts."
              : "Each limit counts the last 24 hours, so it frees up bit by bit. They keep ChemSAGE free for everyone."}
          </p>
          <Meter label="Downloads" used={downloads.used} limit={downloads.limit} resets={downloads.resets_at} />
          {downloads.bytes_limit ? (
            <Meter label="Download size" used={downloads.bytes ?? 0} limit={downloads.bytes_limit} format={(n) => formatBytes(n) || "0 MB"} resets={downloads.resets_at} />
          ) : null}
          <Meter label="Previews" used={quota.views.used} limit={quota.views.limit} resets={quota.views.resets_at} />
          <Meter label="Uploads" used={quota.uploads.used} limit={quota.uploads.limit} resets={quota.uploads.resets_at} />
          <ul className="space-y-1 px-4 pb-2 pt-1 text-xs text-[var(--muted)]">
            <li>{burstLine(downloads, "downloads")}</li>
            <li>{burstLine(quota.views, "previews")}</li>
            <li>
              Files up to {formatBytes(quota.max_file_bytes)}; larger ones up to {formatBytes(quota.large_file_bytes)} with an admin&apos;s approval.
            </li>
            <li>Opening the same file again within 30 minutes counts once.</li>
          </ul>
        </div>
      )}
    </Popover>
  );
}
