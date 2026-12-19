"use client";

/**
 * Shared building blocks for every view, set to the dealt sheet (Editorial greeting):
 * page headers, tonal panels, figure tiles, row cards, chips, segmented controls,
 * underline tabs, the missing-value mark and the one sample-data notice per view.
 * Every interactive element is at least a 44px box; the visible control is drawn inside it.
 */

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { isDemoMode } from "@/lib/supabase";
import { cn } from "@/lib/utils";

/* ═══ Page header ═════════════════════════════════════════════════════════════
 * The one h1 (sans 24/400), one 14px muted sentence under it stating the module's
 * finding (12 words or fewer), and the real actions on the right.
 */
export function PageHeader({
  title,
  finding,
  actions,
  className,
  children,
}: {
  title: React.ReactNode;
  finding?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <header className={cn("mb-6", className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-h1">{title}</h1>
          {/* A div, since a finding may hold a placeholder or other block content while it loads */}
          {finding ? <div className="mt-1 text-sm text-[var(--muted)]">{finding}</div> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </header>
  );
}

/* ═══ Panel ═══════════════════════════════════════════════════════════════════
 * A box: white, a thin line around it, small corners, no shadow. Its title,
 * an optional count chip and an action (usually "View all") sit in the header.
 */
export function Panel({
  title,
  count,
  action,
  meta,
  children,
  className,
  bodyClassName,
  as: Tag = "section",
  titleId,
}: {
  title?: React.ReactNode;
  count?: React.ReactNode;
  action?: React.ReactNode;
  meta?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  as?: "section" | "div" | "aside";
  titleId?: string;
}) {
  return (
    <Tag className={cn("panel flex flex-col", className)} aria-labelledby={title ? titleId : undefined}>
      {title || action || meta ? (
        <div className="panel-head">
          <div className="flex min-w-0 items-center gap-2">
            {title ? (
              <h2 id={titleId} className="panel-title truncate">
                {title}
              </h2>
            ) : null}
            {count != null ? <span className="pill tabular">{count}</span> : null}
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {meta ? <span className="text-xs text-[var(--muted)]">{meta}</span> : null}
            {action}
          </div>
        </div>
      ) : null}
      <div className={cn("min-w-0 flex-1", bodyClassName)}>{children}</div>
    </Tag>
  );
}

/** "View all" in a panel header: ink words, a 44px box that does not grow the header. */
export function ViewAll({ href, children = "View all", label }: { href: string; children?: React.ReactNode; label?: string }) {
  return (
    <Link href={href} aria-label={label} className="text-link -my-2.5 text-sm">
      {children}
    </Link>
  );
}

/* ═══ Figure tile ═════════════════════════════════════════════════════════════
 * A label, the value at 32/400 in tabular figures, a plain caption. No icon, no delta,
 * no sparkline. The whole tile is one link to the module it counts.
 */
export function FigureTile({
  label,
  value,
  unit,
  caption,
  href,
  className,
}: {
  label: string;
  value: React.ReactNode;
  unit?: string;
  caption?: React.ReactNode;
  href?: string;
  className?: string;
}) {
  const body = (
    <>
      <span className="text-xs text-[var(--muted)]">{label}</span>
      <span className="text-kpi mt-1 block max-sm:text-[length:var(--fs-kpi-sm)]">
        {value}
        {unit ? <span className="ml-1 text-sm text-[var(--muted)]">{unit}</span> : null}
      </span>
      {caption ? <span className="mt-auto block truncate pt-1 text-xs text-[var(--muted)]">{caption}</span> : null}
    </>
  );
  const classes = cn(
    "flex min-h-28 flex-col rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-4 sm:min-h-32",
    href && "transition-[background-color,transform] duration-[var(--t-ui)] ease-[var(--ease-out)] hover:bg-[var(--panel-hover)] active:scale-[0.985]",
    className,
  );
  return href ? (
    <Link href={href} className={classes}>
      {body}
    </Link>
  ) : (
    <div className={classes}>{body}</div>
  );
}

/* ═══ Row card ════════════════════════════════════════════════════════════════
 * 63px, white, one step lighter than its panel, a border one step darker, radius 12.
 * Line 1 is the identity in ink (14/500), line 2 is meta in 12px muted.
 */
export function RowCard({
  href,
  onClick,
  leading,
  title,
  meta,
  trailing,
  className,
  selected,
  ariaLabel,
}: {
  href?: string;
  onClick?: () => void;
  leading?: React.ReactNode;
  title: React.ReactNode;
  meta?: React.ReactNode;
  trailing?: React.ReactNode;
  className?: string;
  selected?: boolean;
  ariaLabel?: string;
}) {
  const body = (
    <>
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-[var(--text)]">{title}</span>
        {meta ? <span className="block truncate text-xs text-[var(--muted)]">{meta}</span> : null}
      </span>
      {trailing}
    </>
  );
  const classes = cn("row-card", selected && "border-[var(--control-strong)] bg-[var(--active)]", className);
  if (href) {
    return (
      <Link href={href} className={classes} aria-label={ariaLabel}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cn(classes, "w-full text-left")} aria-label={ariaLabel} aria-pressed={selected}>
        {body}
      </button>
    );
  }
  return <div className={classes}>{body}</div>;
}

/* ═══ Missing value ═══════════════════════════════════════════════════════════ */

/** A missing or not-applicable value: a short grey 6 x 2px mark, never a dash at value size. */
export function Missing({ label = "None" }: { label?: string }) {
  return <span className="missing" role="img" aria-label={label} />;
}

/* ═══ Sample data notice ══════════════════════════════════════════════════════ */

/** The one quiet notice per view, shown only when no database is connected. */
export function SampleNotice({ className }: { className?: string }) {
  if (!isDemoMode) return null;
  return <p className={cn("notice", className)}>Sample data. No database is connected, so changes reset on reload.</p>;
}

/* ═══ Chips ═══════════════════════════════════════════════════════════════════ */

export interface ChipOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

/** A row of filter chips; the selected chip takes the active pill. Scrolls sideways on a phone. */
export function ChipGroup<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: ChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("scrollbar-hide -mx-1.5 flex gap-0.5 overflow-x-auto px-0", className)}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)} className="chip">
          {option.label}
          {option.count != null ? <span className="tabular text-[var(--muted)]">{option.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

/* ═══ Sliding indicator ═══════════════════════════════════════════════════════ */

function useIndicator(containerRef: React.RefObject<HTMLElement | null>, activeKey: string) {
  const [box, setBox] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const measure = () => {
      const active = container.querySelector<HTMLElement>(`[data-key="${CSS.escape(activeKey)}"]`);
      if (active) setBox({ left: active.offsetLeft, width: active.offsetWidth });
    };
    measure();
    if (!("ResizeObserver" in window)) return;
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [containerRef, activeKey]);
  return box;
}

/* ═══ Segmented control ═══════════════════════════════════════════════════════
 * As wide as its options. The active pill slides from the old option to the new one.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: Array<{ value: T; label: string; icon?: React.ReactNode }>;
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const box = useIndicator(ref, value);
  return (
    <div
      ref={ref}
      role="radiogroup"
      aria-label={label}
      className={cn("relative inline-flex h-11 w-max max-w-full items-center rounded-[var(--radius-control)] px-1 shadow-[inset_0_0_0_1px_var(--control)]", className)}
    >
      {box ? (
        <span
          aria-hidden="true"
          className="absolute top-1 bottom-1 rounded-[var(--radius-sm)] bg-[var(--active)] transition-[left,width] duration-[var(--t-ui)] ease-[var(--ease-out)]"
          style={{ left: box.left, width: box.width }}
        />
      ) : null}
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            data-key={option.value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={option.icon ? option.label : undefined}
            onClick={() => onChange(option.value)}
            className={cn(
              "relative z-[1] inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-[var(--radius-control)] px-3 text-sm transition-colors duration-[var(--t-ui)]",
              on ? "font-medium text-[var(--text)]" : "text-[var(--muted)] hover:text-[var(--text)]",
            )}
          >
            {option.icon ?? option.label}
          </button>
        );
      })}
    </div>
  );
}

/* ═══ Underline tabs ══════════════════════════════════════════════════════════
 * On a full-width 1px rule; a 2px ink indicator slides to the selected tab.
 */
export function UnderlineTabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  className,
}: {
  tabs: Array<{ value: T; label: string; count?: number; href?: string }>;
  value: T;
  onChange?: (value: T) => void;
  label: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const box = useIndicator(ref, value);
  return (
    <div className={cn("relative border-b border-[var(--border)]", className)}>
      <div ref={ref} role="tablist" aria-label={label} className="scrollbar-hide relative flex gap-6 overflow-x-auto">
        {tabs.map((tab) => {
          const on = tab.value === value;
          const inner = (
            <>
              {tab.label}
              {tab.count != null ? <span className="tabular text-[var(--muted)]">{tab.count}</span> : null}
            </>
          );
          const classes = cn(
            "inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 text-sm transition-colors duration-[var(--t-ui)]",
            on ? "font-medium text-[var(--text)]" : "text-[var(--muted)] hover:text-[var(--text)]",
          );
          return tab.href ? (
            <Link key={tab.value} data-key={tab.value} href={tab.href} role="tab" aria-selected={on} className={classes} onClick={() => onChange?.(tab.value)}>
              {inner}
            </Link>
          ) : (
            <button key={tab.value} data-key={tab.value} type="button" role="tab" aria-selected={on} className={classes} onClick={() => onChange?.(tab.value)}>
              {inner}
            </button>
          );
        })}
        {box ? (
          <span
            aria-hidden="true"
            className="absolute bottom-0 h-0.5 bg-[var(--text)] transition-[left,width] duration-[var(--t-ui)] ease-[var(--ease-out)]"
            style={{ left: box.left, width: box.width }}
          />
        ) : null}
      </div>
    </div>
  );
}

/* ═══ Progress bar ════════════════════════════════════════════════════════════
 * The fill is the true ratio and both ends are labelled. Not for time: the bond line is.
 */
export function ProgressBar({
  value,
  max,
  startLabel,
  endLabel,
  label,
  className,
}: {
  value: number;
  max: number;
  startLabel?: React.ReactNode;
  endLabel?: React.ReactNode;
  label: string;
  className?: string;
}) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div className={cn("min-w-0", className)}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        className="h-1 overflow-hidden rounded-full bg-[var(--rule)]"
      >
        <div
          className="h-full rounded-full bg-[var(--text)] transition-[width] duration-[var(--t-ui)] ease-[var(--ease-out)]"
          style={{ width: value > 0 ? `max(2px, ${ratio * 100}%)` : 0 }}
        />
      </div>
      {startLabel || endLabel ? (
        <div className="mt-1.5 flex justify-between gap-3 text-xs text-[var(--muted)] tabular">
          <span>{startLabel}</span>
          <span>{endLabel}</span>
        </div>
      ) : null}
    </div>
  );
}
