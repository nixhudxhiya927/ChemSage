import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

/* ═══ Card: a tonal panel ════════════════════════════════════════════════════
 * One step off white, radius 22, no border and no shadow. Titles and rows sit
 * directly on it. The one white inner card per screen is `.inner-card`.
 */

interface CardProps {
  children: React.ReactNode;
  className?: string;
  hover?: boolean;
  padding?: "none" | "compact" | "default" | "spacious";
  /** Retired: modules no longer carry colour bands. Accepted so older call sites compile. */
  band?: string;
}

export function Card({ children, className, hover = false, padding = "default" }: CardProps) {
  return (
    <div
      className={cn(
        "relative min-w-0 rounded-[var(--radius-card)] bg-[var(--surface)] transition-colors duration-[var(--t-ui)]",
        padding === "compact" && "p-4",
        padding === "default" && "p-5",
        padding === "spacious" && "p-6",
        hover && "hover:bg-[var(--panel-hover)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

/* ═══ Stat Card: a label, a regular-weight figure, a plain caption ═══════════ */

interface StatCardProps {
  label: string;
  value: string | number;
  icon?: LucideIcon;
  iconColor?: string;
  trend?: { value: string; positive: boolean };
  subtext?: string;
  className?: string;
}

export function StatCard({ label, value, subtext, className }: StatCardProps) {
  return (
    <Card padding="compact" className={cn("flex min-h-32 flex-col", className)}>
      <p className="text-xs text-[var(--muted)]">{label}</p>
      <p className="text-kpi mt-2">{value}</p>
      {subtext ? <p className="mt-auto pt-2 text-xs text-[var(--muted)]">{subtext}</p> : null}
    </Card>
  );
}

/* ═══ Section Header ═════════════════════════════════════════════════════════ */

interface SectionHeaderProps {
  title: string;
  icon?: LucideIcon;
  iconColor?: string;
  action?: React.ReactNode;
}

export function SectionHeader({ title, action }: SectionHeaderProps) {
  return (
    <div className="mb-3 flex min-h-6 items-center justify-between gap-3">
      <h2 className="text-h2">{title}</h2>
      {action}
    </div>
  );
}
