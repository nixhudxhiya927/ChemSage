"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";
import { IconButton } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

export interface MenuAction {
  label: string;
  icon?: LucideIcon;
  danger?: boolean;
  onSelect: () => void;
}

const MENU_WIDTH = 224;
const EDGE = 8;

/**
 * A small action menu behind a 44px icon button. It floats with the soft shadow, scales in
 * from 0.98, and is portalled to the body so a scrolling thread never clips it. Arrow keys
 * move, Enter picks, Esc or an outside click closes it and focus returns to the trigger.
 */
export function Menu({
  label,
  icon: TriggerIcon,
  actions,
  triggerClassName,
}: {
  label: string;
  icon: LucideIcon;
  actions: MenuAction[];
  triggerClassName?: string;
}) {
  const [place, setPlace] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const open = place !== null;

  const close = useCallback((returnFocus: boolean) => {
    setPlace(null);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  const openMenu = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const left = Math.max(EDGE, Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - EDGE));
    const roomBelow = window.innerHeight - rect.bottom;
    const estimated = actions.length * 44 + 16;
    setPlace(roomBelow < estimated + EDGE ? { left, bottom: window.innerHeight - rect.top + 4 } : { left, top: rect.bottom + 4 });
  };

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();

    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        close(true);
      }
    };
    const onMove = (event: Event) => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      close(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
  }, [open, close]);

  const onMenuKey = (event: React.KeyboardEvent) => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    if (!items.length) return;
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(index + 1) % items.length].focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(index - 1 + items.length) % items.length].focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0].focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1].focus();
    } else if (event.key === "Tab") {
      // The menu is portalled to the end of the body: Tab would leave the page, so return to the trigger
      event.preventDefault();
      close(true);
    }
  };

  if (!actions.length) return null;

  return (
    <>
      <IconButton
        ref={triggerRef}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? close(false) : openMenu())}
        className={cn(open && "bg-[var(--active)] text-[var(--text)]", triggerClassName)}
      >
        <TriggerIcon size={16} strokeWidth={1.5} aria-hidden="true" />
      </IconButton>

      {open
        ? createPortal(
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              aria-label={label}
              onKeyDown={onMenuKey}
              style={{ left: place.left, top: place.top, bottom: place.bottom, width: MENU_WIDTH }}
              className={cn(
                "fixed z-[80] animate-scale-in rounded-[var(--radius-inner)] bg-[var(--overlay)] py-1.5 shadow-[var(--elev-lg)]",
                place.bottom != null ? "origin-bottom-right" : "origin-top-right",
              )}
            >
              {actions.map((action) => {
                const Icon = action.icon;
                return (
                  <button
                    key={action.label}
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    onClick={() => {
                      close(true);
                      action.onSelect();
                    }}
                    className={cn(
                      "flex min-h-11 w-full items-center gap-3 px-4 text-left text-sm transition-colors duration-[var(--t-ui)] hover:bg-[var(--hover)] focus-visible:bg-[var(--hover)]",
                      action.danger ? "text-[var(--negative)]" : "text-[var(--text)]",
                    )}
                  >
                    {Icon ? <Icon size={16} strokeWidth={1.5} aria-hidden="true" className={action.danger ? "" : "text-[var(--muted)]"} /> : null}
                    {action.label}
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
