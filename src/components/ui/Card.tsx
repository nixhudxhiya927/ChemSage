import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

/* ═══ Base Card ══════════════════════════════════════════════════════════════ */

interface CardProps {
  children: React.ReactNode;
  className?: string;
  hover?: boolean;
  padding?: "none" | "compact" | "default" | "spacious";
  /** Retired: modules no longer carry colour bands. Accepted so older call sites compile. */
  band?: string;
}

/** A bordered panel. Flat: grouping comes from the rule, not a shadow. */
export function Card({ children, className, hover = false, padding = "default" }: CardProps) {
  return (
    <div
      className={cn(
        "relative rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-raised)] transition-colors duration-[var(--duration-default)]",
        padding === "compact" && "p-5",
        padding === "default" && "p-6",
        padding === "spacious" && "p-8",
        hover && "hover:border-[var(--border-strong)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

/* ═══ Stat Card ══════════════════════════════════════════════════════════════ */

interface StatCardProps {
  label: string;
  value: string | number;
  icon?: LucideIcon;
  iconColor?: string;
  trend?: { value: string; positive: boolean };
  subtext?: string;
  className?: string;
}

export function StatCard({ label, value, icon: Icon, trend, subtext, className }: StatCardProps) {
  return (
    <Card padding="compact" className={className}>
      <div className="mb-3 flex items-start justify-between gap-2">
        <p className="text-sm text-[var(--fg-muted)]">{label}</p>
        {Icon && <Icon size={16} className="shrink-0 text-[var(--fg-faint)]" />}
      </div>
      <p className="font-display text-[2rem] font-semibold leading-none tabular">{value}</p>
      {trend && <p className={cn("mt-2 text-sm", trend.positive ? "text-[var(--fg-muted)]" : "text-[var(--error)]")}>{trend.value}</p>}
      {subtext && <p className="mt-2 text-sm text-[var(--fg-faint)]">{subtext}</p>}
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
    <div className="mb-4 flex items-baseline justify-between gap-3">
      <h2 className="text-h3">{title}</h2>
      {action}
    </div>
  );
}
