"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";

/* ═══ Modal ══════════════════════════════════════════════════════════════════ */

interface ModalProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  title?: string;
  titleIcon?: React.ReactNode;
  maxWidth?: "sm" | "md" | "lg";
  /** If true, renders as bottom sheet on mobile */
  sheet?: boolean;
}

export function Modal({ open, onClose, children, title, titleIcon, maxWidth = "md", sheet }: ModalProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  // Escape closes; focus moves into the dialog and returns to the trigger afterwards
  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handler);

    const node = contentRef.current;
    if (node && !node.contains(document.activeElement)) {
      const first = node.querySelector<HTMLElement>("input, select, textarea, button:not([data-modal-close])");
      (first ?? node).focus({ preventScroll: true });
    }

    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handler);
      document.body.style.overflow = overflow;
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={cn(
        "fixed inset-0 z-[70] flex justify-center bg-[var(--scrim)] backdrop-blur-[2px] animate-backdrop-enter",
        sheet ? "items-end p-0 sm:items-center sm:p-4" : "items-center p-4",
      )}
      onMouseDown={(e) => {
        if (contentRef.current && !contentRef.current.contains(e.target as Node)) {
          onClose();
        }
      }}
    >
      <div
        ref={contentRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        className={cn(
          "relative max-h-[88dvh] w-full overflow-y-auto border border-[var(--border-default)] bg-[var(--bg-overlay)] shadow-[var(--elev-lg)] outline-none",
          sheet
            ? "animate-sheet-up rounded-t-[var(--radius-2xl)] pb-safe sm:animate-scale-in sm:rounded-[var(--radius-2xl)] sm:pb-0"
            : "animate-scale-in rounded-[var(--radius-2xl)]",
          maxWidth === "sm" && "sm:max-w-sm",
          maxWidth === "md" && "sm:max-w-md",
          maxWidth === "lg" && "sm:max-w-lg",
          !sheet && maxWidth === "sm" && "max-w-sm",
          !sheet && maxWidth === "md" && "max-w-md",
          !sheet && maxWidth === "lg" && "max-w-lg",
        )}
      >
        {title && (
          <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[var(--border-default)] bg-[var(--bg-overlay)] px-5 py-3.5">
            <h2 id={titleId} className="text-h2 flex min-w-0 items-center gap-2">
              {titleIcon}
              <span className="truncate">{title}</span>
            </h2>
            <button
              type="button"
              data-modal-close
              onClick={onClose}
              aria-label="Close"
              className="rounded-[var(--radius-md)] p-1.5 text-[var(--fg-faint)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-default)]"
            >
              <X size={18} />
            </button>
          </div>
        )}

        <div className={cn("p-5", title && "pt-5")}>{children}</div>
      </div>
    </div>
  );
}

/* ═══ Confirm Dialog ═════════════════════════════════════════════════════════ */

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
  open, onClose, onConfirm, title, description, icon, variant = "danger", confirmLabel = "Confirm", loading,
}: ConfirmDialogProps) {
  return (
    <Modal open={open} onClose={onClose} maxWidth="sm">
      <div className="text-center">
        {icon && (
          <div
            className={cn(
              "mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full",
              variant === "danger" ? "bg-[var(--error-muted)] text-[var(--error)]" : "bg-[var(--success-muted)] text-[var(--success)]",
            )}
          >
            {icon}
          </div>
        )}
        <h2 className="text-h2 mb-2">{title}</h2>
        <p className="text-body mb-6">{description}</p>
        <div className="flex gap-3">
          <Button variant="secondary" onClick={onClose} className="flex-1">
            Cancel
          </Button>
          <Button
            variant={variant === "danger" ? "danger" : "primary"}
            onClick={onConfirm}
            loading={loading}
            className={cn("flex-1", variant === "success" && "bg-[var(--success-solid)] text-[var(--on-solid)] hover:bg-[var(--success-solid)] hover:brightness-110")}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
