"use client";

/**
 * A small menu behind an icon button: the card menu on the Task Board (Move to, Edit, Delete)
 * and the Planner's phone kebab (Export to calendar). Every item is a 44px row. Arrow keys,
 * Home and End move between items, Esc and Tab close it, and focus returns to the trigger
 * before an item runs, so a dialog opened from the menu hands focus back to the trigger.
 * The menu floats in the page's top layer, so a scrolling column or a card can never clip it,
 * and it opens upward when there is no room below.
 */

import { useEffect, useId, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { IconButton } from "@/components/ui/Button";
import { Portal, layerRoot, useAnchored, useLayer, useOutsidePress } from "@/components/ui/Layer";
import { cn } from "@/lib/utils";

interface ActionMenuItem {
  key: string;
  label: string;
  onSelect: () => void;
  /** Screen-reader name when the visible word needs its group label, such as "Move to Done" */
  ariaLabel?: string;
  tone?: "danger";
  disabled?: boolean;
}

interface ActionMenuGroup {
  label?: string;
  items: ActionMenuItem[];
}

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
  const [root, setRoot] = useState<Element | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const items = () => Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? []);

  const close = (returnFocus = true) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus({ preventScroll: true });
  };

  // Esc closes this menu before anything under it; a press outside closes it (capture, so
  // cards that stop propagation for drag and drop cannot keep a stale menu open).
  useLayer(open, () => close());
  useOutsidePress(open, [wrapperRef, menuRef], () => setOpen(false));
  useAnchored(open, triggerRef, menuRef, { align: "end", gap: 4 });

  useEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not([disabled])')?.focus({ preventScroll: true });
  }, [open]);

  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    setRoot(layerRoot(wrapperRef.current));
    setOpen(true);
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
    <div ref={wrapperRef} className={cn("relative", className)}>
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
        <Portal container={root}>
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={label}
            onKeyDown={onMenuKey}
            style={{ position: "fixed", top: 0, left: 0 }}
            className="z-[100] min-w-48 max-w-[calc(100vw-1rem)] animate-scale-in overflow-y-auto overscroll-contain rounded-[var(--radius-inner)] border border-[var(--border)] bg-[var(--overlay)] py-1.5 shadow-[var(--elev-md)]"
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
        </Portal>
      ) : null}
    </div>
  );
}
