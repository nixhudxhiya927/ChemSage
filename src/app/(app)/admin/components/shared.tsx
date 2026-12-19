"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreVertical, Search, type LucideIcon } from "lucide-react";
import { IconButton } from "@/components/ui/Button";
import { useLayer } from "@/components/ui/Layer";
import { ErrorBlock, Skeleton } from "@/components/ui/Feedback";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import { lastUpdated, type SourceStatus } from "./adminData";

/* ═══ Block heading on the sheet ══════════════════════════════════════════════
 * A table that sits on the sheet (not in a panel) takes the same 14/600 title row.
 */
export function BlockHead({
  title,
  id,
  meta,
  children,
  className,
}: {
  title: string;
  id: string;
  meta?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2", className)}>
      <div className="flex min-w-0 items-baseline gap-3">
        <h2 id={id} className="text-h2">
          {title}
        </h2>
        {meta ? <span className="text-xs text-[var(--muted)] tabular">{meta}</span> : null}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </div>
  );
}

/** A failed block: the sentence and Retry, with the time the rows last loaded. */
export function SourceError({ source, what, className }: { source: SourceStatus; what: string; className?: string }) {
  if (!source.error) return null;
  return <ErrorBlock what={what} lastUpdated={lastUpdated(source)} onRetry={source.retry} className={cn("min-h-11", className)} />;
}

/* ═══ Search field ════════════════════════════════════════════════════════════ */

export function SearchField({
  value,
  onChange,
  label,
  placeholder,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
  className?: string;
}) {
  return (
    <div className={cn("relative min-w-0", className)}>
      <Search size={16} strokeWidth={1.5} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
      <Input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
        placeholder={placeholder}
        className="pl-9"
      />
    </div>
  );
}

/* ═══ Collapse ════════════════════════════════════════════════════════════════
 * A handled row folds its height to zero in 180ms and the rows below move up.
 * The 8px gap lives inside the fold, so nothing jumps when the row is removed.
 */
export function Collapse({ open, children, gap = true }: { open: boolean; children: React.ReactNode; gap?: boolean }) {
  return (
    <div
      aria-hidden={open ? undefined : true}
      inert={!open}
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-[var(--t-ui)] ease-[var(--ease-out)]",
        open ? "grid-rows-[1fr] opacity-100" : "pointer-events-none grid-rows-[0fr] opacity-0",
      )}
    >
      <div className="min-h-0 overflow-hidden">
        <div className={gap ? "pb-2" : undefined}>{children}</div>
      </div>
    </div>
  );
}

/* ═══ Loading shapes at their real sizes ══════════════════════════════════════ */

/** A row card's frame (63px, white, the 1px edge) with grey bars where the words will be. */
function RowCardSkeleton({ disc = true, trailing = true }: { disc?: boolean; trailing?: boolean }) {
  return (
    <div className="row-card" aria-hidden="true">
      {disc ? <span className="size-8 shrink-0 rounded-full bg-[var(--rule)]" /> : null}
      <div className="min-w-0 flex-1">
        <Skeleton className="h-3.5 w-3/5" />
        <Skeleton className="mt-2 h-3 w-2/5" />
      </div>
      {trailing ? <Skeleton className="h-3 w-14 shrink-0" /> : null}
    </div>
  );
}

export function RowCardsSkeleton({ count, label, disc, trailing }: { count: number; label: string; disc?: boolean; trailing?: boolean }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-2">
      {Array.from({ length: count }, (_, index) => (
        <RowCardSkeleton key={index} disc={disc} trailing={trailing} />
      ))}
    </div>
  );
}

/** Lines on rules at the table's 63px pitch: a disc, two bars, and a short figure bar. */
export function RulesSkeleton({ count, label, pitch = "h-[var(--row-height)]", disc = true }: { count: number; label: string; pitch?: string; disc?: boolean }) {
  return (
    <div role="status" aria-label={label} className="border-t border-[var(--border)]">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={cn("flex items-center gap-3 border-b border-[var(--rule)] px-3", pitch)} aria-hidden="true">
          {disc ? <span className="size-8 shrink-0 rounded-full bg-[var(--rule)]" /> : null}
          <div className="min-w-0 flex-1">
            <Skeleton className="h-3.5 w-48 max-w-[60%]" />
            {disc ? <Skeleton className="mt-2 h-3 w-28 max-w-[40%]" /> : null}
          </div>
          <Skeleton className="h-3 w-12 shrink-0" />
        </div>
      ))}
    </div>
  );
}

/* ═══ Row menu ════════════════════════════════════════════════════════════════
 * A 44px "more" button that opens a floating list of actions, portalled to the body so a
 * scrolling table never clips it. Arrow keys move, Home and End jump, Esc closes and focus
 * returns to the trigger. With no actions it renders disabled, with the reason as its label.
 */

export interface MenuItem {
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  danger?: boolean;
}

const MENU_WIDTH = 224;
const ITEM_HEIGHT = 44;

export function RowMenu({ label, items, disabledLabel }: { label: string; items: MenuItem[]; disabledLabel?: string }) {
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const open = position !== null;

  const close = (returnFocus = true) => {
    setPosition(null);
    if (returnFocus) triggerRef.current?.focus({ preventScroll: true });
  };

  const toggle = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (open) {
      close(false);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const height = items.length * ITEM_HEIGHT + 8;
    const below = rect.bottom + 4;
    const top = below + height > window.innerHeight - 8 ? Math.max(8, rect.top - 4 - height) : below;
    const left = Math.min(Math.max(8, rect.right - MENU_WIDTH), window.innerWidth - MENU_WIDTH - 8);
    setPosition({ top, left });
  };

  // Esc closes the menu before any dialog under it
  useLayer(open, () => close());

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setPosition(null);
    };
    const onScroll = (event: Event) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      setPosition(null);
    };
    const onResize = () => setPosition(null);
    document.addEventListener("mousedown", onPointer);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  const onMenuKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const entries = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const index = entries.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      entries[(index + 1) % entries.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      entries[(index - 1 + entries.length) % entries.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      entries[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      entries[entries.length - 1]?.focus();
    } else if (event.key === "Tab") {
      close(false);
    }
  };

  if (!items.length) {
    return (
      <IconButton aria-label={disabledLabel ?? label} title={disabledLabel} aria-disabled="true" disabled className="disabled:cursor-not-allowed">
        <MoreVertical size={16} strokeWidth={1.5} />
      </IconButton>
    );
  }

  return (
    <>
      <IconButton
        ref={triggerRef}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={toggle}
        className={open ? "bg-[var(--hover)] text-[var(--text)]" : undefined}
      >
        <MoreVertical size={16} strokeWidth={1.5} />
      </IconButton>
      {open && position
        ? createPortal(
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              aria-label={label}
              onKeyDown={onMenuKey}
              style={{ top: position.top, left: position.left, width: MENU_WIDTH }}
              className="fixed z-[100] origin-top-right animate-scale-in rounded-[var(--radius-inner)] bg-[var(--overlay)] py-1 shadow-[var(--elev-lg)]"
            >
              {items.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    onClick={() => {
                      close();
                      item.onSelect();
                    }}
                    className={cn(
                      "flex h-11 w-full items-center gap-3 px-4 text-left text-sm transition-colors duration-[var(--t-ui)] focus-visible:outline-offset-[-2px]",
                      item.danger
                        ? "text-[var(--negative)] hover:bg-[var(--pill-negative-bg)] focus-visible:bg-[var(--pill-negative-bg)]"
                        : "text-[var(--text)] hover:bg-[var(--hover)] focus-visible:bg-[var(--hover)]",
                    )}
                  >
                    {Icon ? <Icon size={16} strokeWidth={1.5} aria-hidden="true" className={item.danger ? undefined : "text-[var(--muted)]"} /> : null}
                    {item.label}
                  </button>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
