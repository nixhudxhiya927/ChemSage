import { cn } from "@/lib/utils";

/* ═══ Badge ══════════════════════════════════════════════════════════════════ */

type BadgeVariant = "accent" | "success" | "warning" | "error" | "info" | "neutral";

interface BadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  className?: string;
  size?: "sm" | "md";
}

/*
 * Black and white: weight and outline carry meaning instead of hue.
 * Ink variants are dark outlines, neutral is grey, and only "error" is red.
 */
const variantStyles: Record<BadgeVariant, string> = {
  accent:  "border-[var(--fg-default)] text-[var(--fg-default)]",
  success: "border-[var(--border-strong)] text-[var(--fg-default)]",
  warning: "border-[var(--fg-default)] text-[var(--fg-default)]",
  info:    "border-[var(--border-strong)] text-[var(--fg-default)]",
  error:   "border-[var(--error-border)] text-[var(--error)]",
  neutral: "border-[var(--border-default)] text-[var(--fg-muted)]",
};

export function Badge({ children, variant = "neutral", className, size = "sm" }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border font-medium",
        size === "sm" && "px-2 py-px text-xs leading-5",
        size === "md" && "px-2.5 py-0.5 text-[0.8125rem] leading-5",
        variantStyles[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}

/* ═══ Priority Badge ═════════════════════════════════════════════════════════ */

const priorityVariant: Record<string, BadgeVariant> = {
  High: "error",
  Medium: "warning",
  Low: "neutral",
};

export function PriorityBadge({ priority }: { priority: string }) {
  return <Badge variant={priorityVariant[priority] || "neutral"}>{priority}</Badge>;
}

/* ═══ Status Badge ═══════════════════════════════════════════════════════════ */

const statusVariant: Record<string, BadgeVariant> = {
  Pending: "neutral",
  "In Progress": "info",
  Completed: "success",
  active: "success",
  deleted: "error",
};

export function StatusBadge({ status }: { status: string }) {
  return <Badge variant={statusVariant[status] || "neutral"}>{status}</Badge>;
}

/* ═══ Count Badge ════════════════════════════════════════════════════════════ */

export function CountBadge({ count, variant = "neutral" }: { count: number; variant?: BadgeVariant }) {
  return <Badge variant={variant} size="sm" className="tabular">{count}</Badge>;
}
