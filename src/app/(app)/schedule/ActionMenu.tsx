"use client";

/**
 * A small menu behind an icon button: the card menu on the Task Board (Move to, Edit, Delete)
 * and the Planner's phone kebab (Export to calendar). Every item is a 44px row. Arrow keys,
 * Home and End move between items, Esc and Tab close it, and focus returns to the trigger
 * before an item runs, so a dialog opened from the menu hands focus back to the trigger.
 */

import { useEffect, useId, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { IconButton } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

export interface ActionMenuItem {
  key: string;
  label: string;
  onSelect: () => void;
  /** Screen-reader name when the visible word needs its group label, such as "Move to Done" */
  ariaLabel?: string;
  tone?: "danger";
  disabled?: boolean;
}

export interface ActionMenuGroup {
  label?: string;
  items: ActionMenuItem[];
}

const ITEM_HEIGHT = 44;
const GROUP_LABEL_HEIGHT = 28;
/** The phone tab bar (72px) plus a little air */
const BOTTOM_CLEARANCE = 88;

export function ActionMenu({
  label,
  groups,
  icon,
  disabled,
  className,
}: {
  label: string;
  groups: ActionMenuGroup[];
  icon?: React.ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [upward, setUpward] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const items = () => Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? []);

  // Focus the first item on open; close on a press outside (capture, so cards that stop
  // propagation for drag and drop cannot keep a stale menu open).
  useEffect(() => {
    if (!open) return;
    items()[0]?.focus({ preventScroll: true });
    const onPointer = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer, true);
    return () => document.removeEventListener("pointerdown", onPointer, true);
  }, [open]);

  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = triggerRef.current?.getBoundingClientRect();
    const count = groups.reduce((total, group) => total + group.items.length, 0);
    const labels = groups.filter((group) => group.label).length;
    const height = count * ITEM_HEIGHT + labels * GROUP_LABEL_HEIGHT + 16;
    setUpward(rect ? rect.bottom + height > window.innerHeight - BOTTOM_CLEARANCE && rect.top > height : false);
    setOpen(true);
  };

  const close = (returnFocus = true) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus({ preventScroll: true });
  };

  const onMenuKey = (event: React.KeyboardEvent) => {
    const list = items();
    const index = list.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      list[(index + 1) % list.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      list[(index - 1 + list.length) % list.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      list[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      list[list.length - 1]?.focus();
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div
      ref={wrapperRef}
      className={cn("relative", className)}
      onKeyDown={(event) => {
        // Esc closes the open menu from an item or from the trigger (when every item is disabled)
        if (event.key === "Escape" && open) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <IconButton
        ref={triggerRef}
        size="sm"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        onClick={toggle}
        className={cn(open && "bg-[var(--active)] text-[var(--text)]")}
      >
        {icon ?? <MoreHorizontal size={16} strokeWidth={1.5} aria-hidden="true" />}
      </IconButton>
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKey}
          className={cn(
            "absolute right-0 z-30 min-w-48 animate-scale-in rounded-[var(--radius-inner)] border border-[var(--border)] bg-[var(--overlay)] py-1.5 shadow-[var(--elev-md)]",
            upward ? "bottom-full mb-1 origin-bottom-right" : "top-full mt-1 origin-top-right",
          )}
        >
          {groups.map((group, groupIndex) => (
            <div
              key={group.label ?? groupIndex}
              role="group"
              aria-label={group.label}
              className={cn(groupIndex > 0 && "mt-1.5 border-t border-[var(--rule)] pt-1.5")}
            >
              {group.label ? (
                <p aria-hidden="true" className="px-4 pb-1 pt-1.5 text-xs text-[var(--muted)]">
                  {group.label}
                </p>
              ) : null}
              {group.items.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  aria-label={item.ariaLabel}
                  disabled={item.disabled}
                  onClick={() => {
                    close();
                    item.onSelect();
                  }}
                  className={cn(
                    "flex min-h-11 w-full items-center px-4 text-left text-sm transition-colors duration-[var(--t-ui)] ease-[var(--ease-out)] hover:bg-[var(--hover)] focus-visible:bg-[var(--hover)] focus-visible:-outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
                    item.tone === "danger" ? "text-[var(--negative)]" : "text-[var(--text)]",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
