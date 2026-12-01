"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  ArrowRight, BellRing, Check, FileText, FolderOpen, ListChecks, MessageSquare, Shield, Users, X, type LucideIcon,
} from "lucide-react";
import { cn, timeAgo } from "@/lib/utils";
import type { AppNotification } from "@/lib/types";

interface NotificationPortalProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: AppNotification[];
  onMarkRead: (id: string, e: React.MouseEvent) => void;
  onMarkAllRead: () => void;
  onClear: (id: string, e: React.MouseEvent) => void;
  bellRect: DOMRect | null;
}

/** Each notification category borrows the pigment of the module it comes from. */
export function notificationCategory(type: string): { icon: LucideIcon; color: string } {
  switch (type.toLowerCase()) {
    case "resources": return { icon: FolderOpen, color: "var(--mod-vault)" };
    case "past papers": return { icon: FileText, color: "var(--mod-archive)" };
    case "study circles": return { icon: Users, color: "var(--mod-groups)" };
    case "tasks": return { icon: ListChecks, color: "var(--mod-tasks)" };
    case "messages": return { icon: MessageSquare, color: "var(--mod-hub)" };
    case "admin": return { icon: Shield, color: "var(--mod-admin)" };
    default: return { icon: BellRing, color: "var(--fg-muted)" };
  }
}

export function NotificationPortal({
  isOpen, onClose, notifications, onMarkRead, onMarkAllRead, onClear, bellRect,
}: NotificationPortalProps) {
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };

    if (isOpen) {
      document.addEventListener("keydown", handleEscape);
    }

    return () => {
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  // Anchor under the bell; on narrow screens the panel spans the viewport minus a gutter
  const top = bellRect ? bellRect.bottom + 10 : 64;
  const right = bellRect ? Math.max(12, window.innerWidth - bellRect.right) : 16;
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const portalContent = (
    <>
      {/* Click-outside catcher */}
      <div className="fixed inset-0 z-[9998]" onClick={onClose} aria-hidden="true" />

      <div
        role="dialog"
        aria-label="Notifications"
        className="fixed z-[9999] flex w-[calc(100vw-24px)] max-w-[380px] origin-top-right animate-scale-in flex-col overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-overlay)] shadow-[var(--elev-lg)]"
        style={{ top, right, maxHeight: "min(70vh, 560px)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border-default)] px-4 py-3">
          <div className="flex items-center gap-2">
            <h3 className="text-h2 text-base">Notifications</h3>
            {unreadCount > 0 && (
              <span className="tabular rounded-full bg-[var(--highlight)] px-1.5 py-0.5 text-[0.625rem] font-bold leading-none text-[var(--highlight-fg)]">
                {unreadCount} new
              </span>
            )}
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="text-xs font-semibold text-[var(--accent)] hover:underline"
            >
              Mark all read
            </button>
          )}
        </div>

        <div className="flex-1 space-y-0.5 overflow-y-auto overflow-x-hidden p-2">
          {notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
              <BellRing size={22} className="mb-3 text-[var(--fg-faint)]" />
              <p className="text-sm font-semibold text-[var(--fg-default)]">All caught up</p>
              <p className="mt-1 text-xs text-[var(--fg-muted)]">New uploads, messages and deadlines will show up here.</p>
            </div>
          ) : (
            notifications.map((n) => {
              const { icon: Icon, color } = notificationCategory(n.type);

              return (
                <div
                  key={n.id}
                  className={cn(
                    "group relative flex items-start gap-3 rounded-[var(--radius-md)] p-2.5 transition-colors hover:bg-[var(--bg-subtle)]",
                    !n.is_read && "bg-[var(--tint-1)]",
                  )}
                >
                  <div
                    className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)]"
                    style={{ color, background: `color-mix(in oklab, ${color} 12%, transparent)` }}
                  >
                    <Icon size={15} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className={cn("truncate text-[0.8125rem]", n.is_read ? "font-medium text-[var(--fg-muted)]" : "font-semibold text-[var(--fg-default)]")}>
                        {n.type}
                      </p>
                      <span className="shrink-0 text-[0.6875rem] text-[var(--fg-faint)]">{timeAgo(n.created_at)}</span>
                    </div>
                    <p className={cn("mt-0.5 line-clamp-2 text-xs leading-relaxed", n.is_read ? "text-[var(--fg-faint)]" : "text-[var(--fg-muted)]")}>
                      {n.message}
                    </p>
                  </div>

                  {!n.is_read && <span aria-hidden="true" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[var(--highlight)] group-hover:hidden" />}

                  <div className="hidden shrink-0 items-center gap-1 group-hover:flex">
                    {!n.is_read && (
                      <button
                        type="button"
                        onClick={(e) => onMarkRead(n.id, e)}
                        className="flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-raised)] text-[var(--fg-muted)] transition-colors hover:text-[var(--success)]"
                        title="Mark as read"
                        aria-label="Mark as read"
                      >
                        <Check size={12} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => onClear(n.id, e)}
                      className="flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-raised)] text-[var(--fg-muted)] transition-colors hover:text-[var(--error)]"
                      title="Dismiss"
                      aria-label="Dismiss notification"
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <Link
          href="/notifications"
          onClick={onClose}
          className="flex shrink-0 items-center justify-center gap-1.5 border-t border-[var(--border-default)] py-2.5 text-xs font-semibold text-[var(--fg-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-default)]"
        >
          View all notifications <ArrowRight size={12} />
        </Link>
      </div>
    </>
  );

  return createPortal(portalContent, document.body);
}
