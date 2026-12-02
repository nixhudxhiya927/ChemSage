"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreVertical, type LucideIcon } from "lucide-react";
import { IconButton } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

export interface MenuItem {
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  danger?: boolean;
  hidden?: boolean;
}

const MENU_WIDTH = 224;
const ITEM_HEIGHT = 44;

/**
 * A row's "more" menu: a 44px icon button that opens a floating list of actions.
 * The list is portalled to the body so a scrolling pane or a sliding sheet never clips it.
 * Arrow keys move, Home and End jump, Esc closes and focus returns to the trigger.
 */
export function RowMenu({
  label,
  items,
  className,
  wrapperClassName,
  size = "md",
}: {
  label: string;
  items: MenuItem[];
  className?: string;
  /** Visibility classes ("hidden @xl/vault:inline-flex") go on a wrapper, never on the inline-flex button itself */
  wrapperClassName?: string;
  size?: "sm" | "md";
}) {
  const visible = items.filter((item) => !item.hidden);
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
    const height = visible.length * ITEM_HEIGHT + 8;
    const below = rect.bottom + 4;
    const top = below + height > window.innerHeight - 8 ? Math.max(8, rect.top - 4 - height) : below;
    const left = Math.min(Math.max(8, rect.right - MENU_WIDTH), window.innerWidth - MENU_WIDTH - 8);
    setPosition({ top, left });
  };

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
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "ArrowDown") {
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
      // The list is portalled to the end of the body, so Tab would leave the page: go back to the trigger
      event.preventDefault();
      close();
    }
  };

  if (!visible.length) return null;

  const trigger = (
    <IconButton
        ref={triggerRef}
        size={size}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={toggle}
        className={className}
      >
        <MoreVertical size={16} strokeWidth={1.5} />
      </IconButton>
  );

  return (
    <>
      {wrapperClassName ? <span className={wrapperClassName}>{trigger}</span> : trigger}
      {open && position
        ? createPortal(
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              aria-label={label}
              onKeyDown={onMenuKey}
              onClick={(event) => event.stopPropagation()}
              style={{ top: position.top, left: position.left, width: MENU_WIDTH }}
              className="fixed z-[75] origin-top-right animate-scale-in rounded-[var(--radius-inner)] bg-[var(--overlay)] py-1 shadow-[var(--elev-lg)]"
            >
              {visible.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    onClick={() => {
                      // Focus goes back to the trigger first, so a dialog the item opens returns it there on close
                      close();
                      item.onSelect();
                    }}
                    className={cn(
                      "flex min-h-11 w-full items-center gap-3 px-4 text-left text-sm transition-colors duration-[var(--t-ui)] ease-[var(--ease-out)] focus-visible:-outline-offset-2",
                      item.danger ? "text-[var(--negative)] hover:bg-[var(--pill-negative-bg)]" : "text-[var(--text)] hover:bg-[var(--hover)]",
                    )}
                  >
                    {Icon ? <Icon size={16} strokeWidth={1.5} aria-hidden="true" className={item.danger ? "" : "text-[var(--muted)]"} /> : null}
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
