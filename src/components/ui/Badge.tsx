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
