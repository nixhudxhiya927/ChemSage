import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

/* ═══ Base Card ══════════════════════════════════════════════════════════════ */

interface CardProps {
  children: React.ReactNode;
  className?: string;
  hover?: boolean;
  padding?: "none" | "compact" | "default" | "spacious";
  /** Colour band across the top edge — pass a module pigment, e.g. "var(--mod-vault)". */
  band?: string;
}

export function Card({ children, className, hover = false, padding = "default", band }: CardProps) {
  return (
    <div
      className={cn(
        "relative rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-raised)] shadow-[var(--elev-sm)] transition-[border-color,box-shadow] duration-[var(--duration-default)]",
        padding === "compact" && "p-4",
        padding === "default" && "p-5",
        padding === "spacious" && "p-6",
        hover && "hover:border-[var(--border-strong)] hover:shadow-[var(--elev-md)]",
        band && "overflow-hidden",
        className,
      )}
    >
      {band ? <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px]" style={{ background: band }} /> : null}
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

export function StatCard({ label, value, icon: Icon, iconColor = "text-[var(--accent)]", trend, subtext, className }: StatCardProps) {
  return (
    <Card padding="compact" className={className}>
      <div className="mb-2 flex items-start justify-between gap-2">
        <p className="text-overline text-[var(--fg-faint)]">{label}</p>
        {Icon && <Icon size={16} className={cn("shrink-0", iconColor)} />}
      </div>
      <p className="font-display text-[2rem] font-semibold leading-none tabular text-[var(--fg-default)]">{value}</p>
      {trend && (
        <p className={cn("text-caption mt-2", trend.positive ? "text-[var(--success)]" : "text-[var(--error)]")}>
          {trend.value}
        </p>
      )}
      {subtext && <p className="text-caption mt-2 text-[var(--fg-faint)]">{subtext}</p>}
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

export function SectionHeader({ title, icon: Icon, iconColor, action }: SectionHeaderProps) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="text-overline flex items-center gap-2 text-[var(--fg-muted)]">
        {Icon && <Icon size={14} className={iconColor} />}
        {title}
      </h2>
      {action}
    </div>
  );
}
