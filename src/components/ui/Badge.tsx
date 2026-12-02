import { cn } from "@/lib/utils";

/* ═══ Badge: the sheet's status pill pairs ═══════════════════════════════════
 * A pale tint with dark ink of the same hue, 20px tall, one per row.
 * positive green, negative red (a failing fact only), warning amber, neutral grey.
 */

type BadgeVariant = "accent" | "success" | "warning" | "error" | "info" | "neutral";

interface BadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  className?: string;
  size?: "sm" | "md";
}

const variantClass: Record<BadgeVariant, string> = {
  accent: "",
  success: "pos",
  warning: "warn",
  info: "",
  error: "neg",
  neutral: "",
};

export function Badge({ children, variant = "neutral", className }: BadgeProps) {
  return <span className={cn("pill", variantClass[variant], className)}>{children}</span>;
}

/* ═══ Priority: printed only above normal, as words ══════════════════════════ */

export function PriorityBadge({ priority }: { priority: string }) {
  if (priority !== "High") return null;
  return <span className="text-xs font-medium text-[var(--text)]">High</span>;
}

/* ═══ Status Badge ═══════════════════════════════════════════════════════════ */

const statusVariant: Record<string, BadgeVariant> = {
  Pending: "neutral",
  "In Progress": "neutral",
  Completed: "neutral",
  active: "neutral",
  pending: "warning",
  deleted: "error",
};

const statusLabel: Record<string, string> = {
  Pending: "To do",
  "In Progress": "In progress",
  Completed: "Done",
  active: "Active",
  pending: "Waiting for approval",
  deleted: "Deleted",
};

export function StatusBadge({ status }: { status: string }) {
  return <Badge variant={statusVariant[status] || "neutral"}>{statusLabel[status] || status}</Badge>;
}

/* ═══ Count Badge ════════════════════════════════════════════════════════════ */

export function CountBadge({ count, variant = "neutral" }: { count: number; variant?: BadgeVariant }) {
  return (
    <Badge variant={variant} className="tabular">
      {count}
    </Badge>
  );
}
