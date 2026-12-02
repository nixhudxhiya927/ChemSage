import { AlertCircle, CheckCircle2, Info, Lock, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Whole-view loading: a quiet line where the content will be. */
export function LoadingCard({ title = "Loading workspace" }: { title?: string }) {
  return (
    <div role="status" className="mx-auto flex w-full max-w-sm flex-col items-center gap-3 px-6 py-16 text-center">
      <span className="animate-spinner h-5 w-5 rounded-full border-2 border-[var(--control)] border-t-[var(--text)] motion-reduce:animate-none" aria-hidden="true" />
      <p className="text-sm text-[var(--muted)]">{title.replace(/^>\s*/, "").replace(/…$/, "")}</p>
    </div>
  );
}

/**
 * A loading value: a flat grey bar at the real size of what it stands in for, so nothing
 * shifts when the data lands. It pulses gently while loading; no shimmer.
 */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("animate-skeleton rounded-[var(--radius-bar)] bg-[var(--rule)] motion-reduce:animate-none", className)} />;
}

/**
 * An empty block keeps its frame: one sentence in a dashed box spanning the block, and at
 * most one secondary action in the trade's words. No icon in a tinted square.
 */
export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  icon?: LucideIcon;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "col-span-full flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-[var(--radius-sm)] border border-dashed border-[var(--control)] px-4 py-2.5 text-center text-sm text-[var(--muted)]",
        className,
      )}
    >
      <p>
        <span className="text-[var(--text)]">{title}</span>
        {description ? <span> {description}</span> : null}
      </p>
      {action}
    </div>
  );
}

/** A block that failed: one sentence saying what and when the data was last good, and Retry. */
export function ErrorBlock({
  what,
  lastUpdated,
  onRetry,
  className,
}: {
  what: string;
  lastUpdated?: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div role="alert" className={cn("col-span-full flex flex-wrap items-center gap-x-3 text-sm text-[var(--muted)]", className)}>
      <AlertCircle size={16} aria-hidden="true" className="shrink-0 text-[var(--negative)]" />
      <p>
        Couldn&apos;t load {what}.{lastUpdated ? ` Last updated ${lastUpdated}.` : ""}
      </p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="text-link">
          Retry
        </button>
      ) : null}
    </div>
  );
}

const alertIcon = { error: AlertCircle, success: CheckCircle2, info: Info } as const;

export function InlineAlert({ tone = "error", message, className }: { tone?: "error" | "success" | "info"; message?: React.ReactNode; className?: string }) {
  if (!message) return null;
  const Icon = alertIcon[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2.5 rounded-[var(--radius-inner)] px-3.5 py-2.5 text-sm",
        tone === "error" && "bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]",
        tone === "success" && "bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]",
        tone === "info" && "bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]",
        className,
      )}
    >
      <Icon size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{message}</div>
    </div>
  );
}

export function LockedScreen({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-6 text-center">
      <Lock size={20} aria-hidden="true" className="mb-4 text-[var(--muted)]" />
      <h1 className="text-h1">{title}</h1>
      <p className="text-body mt-2">{description}</p>
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}
