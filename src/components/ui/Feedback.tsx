import { AlertCircle, CheckCircle2, Info, Lock, type LucideIcon } from "lucide-react";
import { SpectrumLoader } from "@/components/brand/Spectrum";
import { cn } from "@/lib/utils";

export function LoadingCard({ title = "Loading workspace…" }: { title?: string }) {
  return (
    <div
      role="status"
      className="mx-auto flex w-full max-w-sm animate-fade-in flex-col items-center gap-4 px-6 py-16 text-center"
    >
      <SpectrumLoader className="max-w-[180px]" />
      <p className="text-overline text-[var(--fg-faint)]">{title.replace(/^>\s*/, "")}</p>
    </div>
  );
}

/** Placeholder block while content loads. Size it with width/height utilities. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("animate-skeleton rounded-[var(--radius-md)] bg-[var(--bg-subtle)]", className)} />;
}

export function EmptyState({
  title,
  description,
  action,
  icon: Icon,
  className,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: LucideIcon;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "animate-fade-in rounded-[var(--radius-lg)] border border-dashed border-[var(--border-strong)] bg-[var(--tint-1)] px-6 py-10 text-center",
        className,
      )}
    >
      {Icon ? (
        <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-raised)] text-[var(--fg-faint)]">
          <Icon size={20} />
        </div>
      ) : null}
      <h3 className="text-h2">{title}</h3>
      <p className="text-body mx-auto mt-1.5 max-w-sm">{description}</p>
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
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
        "flex animate-slide-down items-start gap-2.5 rounded-[var(--radius-md)] border px-3.5 py-2.5 text-[0.8125rem] font-medium leading-snug",
        tone === "error" && "border-[var(--error-border)] bg-[var(--error-muted)] text-[var(--error)]",
        tone === "success" && "border-[var(--success-border)] bg-[var(--success-muted)] text-[var(--success)]",
        tone === "info" && "border-[var(--info-border)] bg-[var(--info-muted)] text-[var(--info)]",
        className,
      )}
    >
      <Icon size={16} className="mt-px shrink-0" />
      <div className="min-w-0 flex-1">{message}</div>
    </div>
  );
}

export function LockedScreen({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md animate-scale-in flex-col items-center justify-center px-6 text-center">
      <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--warning-border)] bg-[var(--warning-muted)] text-[var(--warning)]">
        <Lock size={20} />
      </div>
      <p className="text-overline mb-2 text-[var(--warning)]">Access restricted</p>
      <h2 className="text-h1">{title}</h2>
      <p className="text-body mt-3 leading-relaxed">{description}</p>
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}
