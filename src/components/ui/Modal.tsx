"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Portal, useLayer, useScrollLock } from "@/components/ui/Layer";

/* ═══ Modal ══════════════════════════════════════════════════════════════════
 * A dialog on the overlay surface (radius 28, the soft floating shadow), rendered at the top
 * of the page so no part of the app can cover or clip it. Focus moves to the first field and
 * stays inside; Esc (when it is the top layer) and a press on the scrim close it, and focus
 * returns to the trigger. On phones it rises as a bottom sheet when `sheet` is set.
 */

interface ModalProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  title?: string;
  titleIcon?: React.ReactNode;
  maxWidth?: "sm" | "md" | "lg";
  /** If true, renders as bottom sheet on mobile */
  sheet?: boolean;
  /** Id of a heading inside children that names the dialog, when there is no title bar */
  labelledBy?: string;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({ open, onClose, children, title, titleIcon, maxWidth = "md", sheet, labelledBy }: ModalProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useLayer(open, () => onCloseRef.current());
  useScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const handler = (e: KeyboardEvent) => {
      // Keep Tab inside the dialog
      if (e.key === "Tab" && contentRef.current) {
        const items = Array.from(contentRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handler);

    // The portal mounts in the same commit, so the content is there on the next frame at the latest
    const frame = requestAnimationFrame(() => {
      const node = contentRef.current;
      if (node && !node.contains(document.activeElement)) {
        const first = node.querySelector<HTMLElement>("input:not([type=hidden]):not([type=file]), select, textarea, button:not([data-modal-close])");
        (first ?? node).focus({ preventScroll: true });
      }
    });

    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", handler);
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;

  return (
    <Portal>
      <div
        className={cn(
          "fixed inset-0 z-[70] flex justify-center bg-[var(--scrim)] animate-backdrop-enter",
          sheet ? "items-end p-0 sm:items-center sm:p-4" : "items-center p-4",
        )}
        // Only a press on the scrim itself closes: presses inside the dialog, or on a menu it opened, don't
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          ref={contentRef}
          role="dialog"
          aria-modal="true"
          data-layer=""
          aria-labelledby={title ? titleId : labelledBy}
          tabIndex={-1}
          className={cn(
            "relative max-h-[88dvh] w-full overflow-y-auto bg-[var(--overlay)] shadow-[var(--elev-lg)] outline-none",
            sheet
              ? "animate-sheet-up rounded-t-[var(--radius-sheet)] pb-safe sm:animate-scale-in sm:rounded-[var(--radius-sheet)] sm:pb-0"
              : "animate-scale-in rounded-[var(--radius-sheet)]",
            maxWidth === "sm" && "sm:max-w-sm",
            maxWidth === "md" && "sm:max-w-md",
            maxWidth === "lg" && "sm:max-w-lg",
            !sheet && maxWidth === "sm" && "max-w-sm",
            !sheet && maxWidth === "md" && "max-w-md",
            !sheet && maxWidth === "lg" && "max-w-lg",
          )}
        >
          {title && (
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-[var(--overlay)] py-2 pl-5 pr-2">
              <h2 id={titleId} className="flex min-w-0 items-center gap-2 text-base font-medium text-[var(--text)]">
                {titleIcon}
                <span className="truncate">{title}</span>
              </h2>
              <button
                type="button"
                data-modal-close
                onClick={onClose}
                aria-label="Close"
                className="inline-flex h-11 w-11 items-center justify-center rounded-full border-4 border-transparent bg-clip-padding text-[var(--muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--text)]"
              >
                <X size={18} />
              </button>
            </div>
          )}

          <div className={cn("px-5 pb-5", title ? "pt-2" : "pt-5")}>{children}</div>
        </div>
      </div>
    </Portal>
  );
}

/* ═══ Confirm Dialog ═════════════════════════════════════════════════════════
 * Names the object and states the consequence in words. No icon in a tinted circle.
 */

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  icon?: React.ReactNode;
  variant?: "danger" | "success";
  confirmLabel?: string;
  loading?: boolean;
}

export function ConfirmDialog({
  open, onClose, onConfirm, title, description, variant = "danger", confirmLabel = "Confirm", loading,
}: ConfirmDialogProps) {
  const headingId = useId();
  return (
    <Modal open={open} onClose={onClose} maxWidth="sm" labelledBy={headingId}>
      <div>
        <h2 id={headingId} className="text-base font-medium text-[var(--text)]">{title}</h2>
        <p className="text-body mt-2">{description}</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={variant === "danger" ? "danger" : "primary"} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
