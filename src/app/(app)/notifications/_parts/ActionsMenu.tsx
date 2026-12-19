"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { IconButton } from "@/components/ui/Button";
import { Portal, layerRoot, useAnchored, useLayer, useOutsidePress } from "@/components/ui/Layer";
import { cn } from "@/lib/utils";

interface MenuAction {
  label: string;
  onSelect: () => void;
  disabled?: boolean;
}

/**
 * The header's actions on a phone, behind one 44px kebab. A floating menu on the overlay
 * surface, in the page's top layer so nothing can cover or clip it: arrow keys move between
 * items, Esc and a click outside close it, and focus returns to the kebab.
 */
export function ActionsMenu({ label, actions, className }: { label: string; actions: MenuAction[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const [root, setRoot] = useState<Element | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const close = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus({ preventScroll: true });
  };

  useLayer(open, () => close(true));
  useOutsidePress(open, [triggerRef, menuRef], () => close(false));
  useAnchored(open, triggerRef, menuRef, { align: "end", gap: 4 });

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not([disabled])')?.focus({ preventScroll: true });
  }, [open]);

  const onMenuKey = (event: React.KeyboardEvent) => {
    if (event.key === "Tab") {
      close(false);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const list = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? []);
    if (!list.length) return;
    const index = list.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "ArrowDown" ? (index + 1) % list.length : (index - 1 + list.length) % list.length;
    list[next].focus();
  };

  return (
    <div className={cn("relative", className)}>
      <IconButton
        ref={triggerRef}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          if (!open) setRoot(layerRoot(triggerRef.current));
          setOpen((value) => !value);
        }}
        className={cn(open && "bg-[var(--active)] text-[var(--text)]")}
      >
        <MoreHorizontal size={16} strokeWidth={1.5} aria-hidden="true" />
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
            className="z-[100] min-w-48 max-w-[calc(100vw-1rem)] animate-scale-in overflow-y-auto overscroll-contain rounded-[var(--radius-inner)] bg-[var(--overlay)] p-1 shadow-[var(--elev-lg)]"
          >
            {actions.map((action) => (
              <button
                key={action.label}
                type="button"
                role="menuitem"
                disabled={action.disabled}
                onClick={() => {
                  close(true);
                  action.onSelect();
                }}
                className="flex min-h-11 w-full items-center rounded-[var(--radius-sm)] px-3 text-left text-sm text-[var(--text)] transition-colors duration-[var(--t-ui)] hover:bg-[var(--hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {action.label}
              </button>
            ))}
          </div>
        </Portal>
      ) : null}
    </div>
  );
}
