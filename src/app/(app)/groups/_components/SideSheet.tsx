"use client";

import { useEffect, useRef } from "react";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The circle's side column as a sheet, for screens too narrow to keep it beside the thread:
 * full screen on a phone, a 320px sheet from the right edge over a scrim on a tablet.
 * Focus moves in and stays inside; Esc and the scrim close it, and focus returns to the
 * Members button that opened it.
 */
export function SideSheet({
  onClose,
  labelledBy,
  returnFocusTo,
  children,
}: {
  onClose: () => void;
  labelledBy: string;
  returnFocusTo: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const panel = panelRef.current;
    const opener = returnFocusTo.current;
    panel?.querySelector<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true });

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus({ preventScroll: true });
    };
  }, [returnFocusTo]);

  return (
    <div className="absolute inset-0 z-30 flex justify-end">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0 hidden animate-backdrop-enter bg-[var(--scrim)] sm:block" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className="relative flex h-full w-full animate-slide-in-right flex-col bg-[var(--surface)] shadow-[var(--elev-lg)] sm:w-[var(--panel-width)]"
      >
        {children}
      </div>
    </div>
  );
}
