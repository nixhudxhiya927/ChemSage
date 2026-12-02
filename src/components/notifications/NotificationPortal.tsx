"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  Bell, Check, FileText, ListChecks, MessageSquare, ScrollText, ShieldCheck, Users, X, type LucideIcon,
} from "lucide-react";
import { EmptyState } from "@/components/ui/Feedback";
import { IconButton } from "@/components/ui/Button";
import { notificationLabel } from "@/lib/labels";
import { cn, formatDateTime, timeAgo } from "@/lib/utils";
import type { AppNotification } from "@/lib/types";

/* ═══ Shared by the bell panel and the Notifications view ═════════════════════ */

/** A stored notification, with the title column later migrations added. */
export type NotificationRowData = AppNotification & { title?: string | null };

/** The stored categories, in the order the inbox lists them. */
export const NOTIFICATION_KINDS = ["Messages", "Resources", "Tasks", "Admin", "Past Papers", "Study Circles", "System"] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

const KIND_ALIASES: Record<string, NotificationKind> = {
  messages: "Messages",
  message: "Messages",
  resources: "Resources",
  resource: "Resources",
  vault: "Resources",
  files: "Resources",
  tasks: "Tasks",
  task: "Tasks",
  admin: "Admin",
  "past papers": "Past Papers",
  "past paper": "Past Papers",
  archive: "Past Papers",
  "study circles": "Study Circles",
  "study circle": "Study Circles",
  circles: "Study Circles",
  groups: "Study Circles",
};

/** Stored types vary in case and age ("vault" from an early trigger); this folds them onto one kind. */
export function notificationKind(type?: string | null): NotificationKind {
  return KIND_ALIASES[(type ?? "").trim().toLowerCase()] ?? "System";
}

/** The kind as the inbox names it: Messages, Files, Tasks, Admin, Past papers, Circles, System. */
export function notificationKindLabel(kind: NotificationKind) {
  return notificationLabel(kind);
}

/** One outline glyph per kind, drawn 16px in muted grey. No tinted circle. */
export const NOTIFICATION_ICON: Record<NotificationKind, LucideIcon> = {
  Messages: MessageSquare,
  Resources: FileText,
  Tasks: ListChecks,
  Admin: ShieldCheck,
  "Past Papers": ScrollText,
  "Study Circles": Users,
  System: Bell,
};

const FALLBACK_TITLE: Record<NotificationKind, string> = {
  Messages: "New message",
  Resources: "New upload",
  Tasks: "Task update",
  Admin: "Admin update",
  "Past Papers": "New paper",
  "Study Circles": "Circle update",
  System: "Update",
};

/** The row's first line: the stored title, or a plain one for the kind when older rows have none. */
export function notificationTitle(n: NotificationRowData) {
  const stored = typeof n.title === "string" ? n.title.trim() : "";
  return stored || FALLBACK_TITLE[notificationKind(n.type)];
}

/** Internal links only, so a crafted notification can't send people off-site. */
export function safeNotificationLink(link?: string | null) {
  return link && link.startsWith("/") && !link.startsWith("//") ? link : null;
}

/* ═══ Row ═════════════════════════════════════════════════════════════════════
 * Two lines on a 1px rule: the kind's glyph, the title (600 when unread) with the time on the
 * right, the message in one muted line, and a 6px ink dot while unread. Mark read and Dismiss
 * are 44px icon buttons: shown on hover and focus with a fine pointer, always on touch.
 * Opening the row follows its link and marks it read.
 */
export function NotificationRow({
  n,
  onOpen,
  onMarkRead,
  onDismiss,
  arrived,
  leaving,
  compact,
}: {
  n: NotificationRowData;
  onOpen?: (e: React.MouseEvent) => void;
  onMarkRead: (e: React.MouseEvent) => void;
  onDismiss: (e: React.MouseEvent) => void;
  /** Arrived in realtime: fades in and rises 6px once */
  arrived?: boolean;
  /** Being dismissed: the row collapses */
  leaving?: boolean;
  /** The bell panel's tighter row */
  compact?: boolean;
}) {
  const kind = notificationKind(n.type);
  const Icon = NOTIFICATION_ICON[kind];
  const title = notificationTitle(n);
  const href = safeNotificationLink(n.link);
  const unread = !n.is_read;

  const body = (
    <>
      <span aria-hidden="true" className={cn("h-1.5 w-1.5 shrink-0 rounded-full", unread ? "bg-[var(--text)]" : "bg-transparent")} />
      <Icon size={16} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-[var(--muted)]" />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-3">
          <span className={cn("min-w-0 truncate text-sm text-[var(--text)]", unread ? "font-semibold" : "font-normal")}>
            {unread ? <span className="sr-only">Unread, </span> : null}
            {title}
            <span className="sr-only">, {notificationKindLabel(kind)}</span>
          </span>
          <time dateTime={n.created_at} title={formatDateTime(n.created_at)} className="tabular ml-auto shrink-0 text-xs text-[var(--muted)]">
            {timeAgo(n.created_at)}
          </time>
        </span>
        <span className="mt-0.5 block truncate text-sm text-[var(--muted)]">{n.message}</span>
      </span>
    </>
  );

  const mainClasses = cn(
    "flex min-w-0 flex-1 items-center gap-3 self-stretch",
    compact ? "py-2.5 pl-3" : "py-3 pl-2",
  );

  return (
    <li
      data-notification={n.id}
      inert={leaving || undefined}
      className={cn(
        "grid border-[var(--rule)] transition-[grid-template-rows,opacity] duration-[var(--t-ui)] ease-[var(--ease-out)]",
        leaving ? "grid-rows-[0fr] border-b-0 opacity-0" : "grid-rows-[1fr] border-b last:border-b-0",
        arrived && "animate-row-in",
      )}
    >
      <div className="min-h-0 overflow-hidden">
        <div
          className={cn(
            "group relative flex items-center gap-1 transition-colors duration-[var(--t-ui)] hover:bg-[var(--surface)] focus-within:bg-[var(--surface)]",
            compact ? "min-h-15" : "min-h-18",
          )}
        >
          {href ? (
            <Link href={href} onClick={onOpen} className={cn(mainClasses, "-outline-offset-2!")}>
              {body}
            </Link>
          ) : (
            <div className={mainClasses}>{body}</div>
          )}

          <div
            className={cn(
              "flex shrink-0 items-center pr-1 transition-opacity duration-[var(--t-ui)] ease-[var(--ease-out)]",
              "pointer-fine:absolute pointer-fine:inset-y-0 pointer-fine:right-0 pointer-fine:bg-[var(--surface)] pointer-fine:pl-1",
              "pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:opacity-100",
            )}
          >
            {unread ? (
              <IconButton onClick={onMarkRead} aria-label={`Mark read: ${title}`} title="Mark read">
                <Check size={16} strokeWidth={1.5} aria-hidden="true" />
              </IconButton>
            ) : null}
            <IconButton onClick={onDismiss} aria-label={`Dismiss: ${title}`} title="Dismiss">
              <X size={16} strokeWidth={1.5} aria-hidden="true" />
            </IconButton>
          </div>
        </div>
      </div>
    </li>
  );
}

/* ═══ The bell's panel ════════════════════════════════════════════════════════
 * A floating layer on the overlay surface with the soft shadow. The latest notifications as
 * two-line rows, Mark all read in the header and the full inbox one link away.
 */

interface NotificationPortalProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: AppNotification[];
  onMarkRead: (id: string, e: React.MouseEvent) => void;
  onMarkAllRead: () => void;
  onClear: (id: string, e: React.MouseEvent) => void;
  bellRect: DOMRect | null;
}

export function NotificationPortal(props: NotificationPortalProps) {
  if (!props.isOpen || typeof document === "undefined") return null;
  return createPortal(<NotificationPanel {...props} />, document.body);
}

function NotificationPanel({ onClose, notifications, onMarkRead, onMarkAllRead, onClear, bellRect }: NotificationPortalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Focus moves into the panel; Esc closes it and focus goes back to the bell.
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    panelRef.current?.focus({ preventScroll: true });
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("keydown", handleKey);
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, []);

  // Anchor under the bell; on narrow screens the panel spans the viewport minus a gutter
  const top = bellRect ? bellRect.bottom + 8 : 64;
  const right = bellRect ? Math.max(12, window.innerWidth - bellRect.right) : 16;
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <>
      {/* Click-outside catcher */}
      <div className="fixed inset-0 z-[9998]" onClick={onClose} aria-hidden="true" />

      <div
        ref={panelRef}
        role="dialog"
        aria-label="Notifications"
        tabIndex={-1}
        className="fixed z-[9999] flex w-[calc(100vw-24px)] max-w-[380px] origin-top-right animate-scale-in flex-col overflow-hidden rounded-[var(--radius-card)] bg-[var(--overlay)] shadow-[var(--elev-lg)] outline-none!"
        style={{ top, right, maxHeight: "min(70vh, 560px)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 py-1 pl-4 pr-3">
          <div className="flex min-w-0 items-baseline gap-2">
            <h2 className="text-h2">Notifications</h2>
            <span className="tabular text-xs text-[var(--muted)]">{unreadCount} unread</span>
          </div>
          <button type="button" onClick={onMarkAllRead} disabled={!unreadCount} className="text-link px-1 text-sm disabled:cursor-not-allowed disabled:opacity-50 disabled:no-underline">
            Mark all read
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden border-t border-[var(--rule)]">
          {notifications.length === 0 ? (
            <div className="p-3">
              <EmptyState title="No notifications." description="Messages, uploads and deadlines arrive here." />
            </div>
          ) : (
            <ul aria-label="Latest notifications">
              {notifications.map((n) => (
                <NotificationRow
                  key={n.id}
                  n={n}
                  compact
                  onOpen={(e) => {
                    if (!n.is_read) onMarkRead(n.id, e);
                    onClose();
                  }}
                  onMarkRead={(e) => onMarkRead(n.id, e)}
                  onDismiss={(e) => onClear(n.id, e)}
                />
              ))}
            </ul>
          )}
        </div>

        <Link
          href="/notifications"
          onClick={onClose}
          className="flex min-h-11 shrink-0 items-center justify-center border-t border-[var(--rule)] text-sm font-medium text-[var(--text)] transition-colors duration-[var(--t-ui)] hover:bg-[var(--hover)]"
        >
          All notifications
        </Link>
      </div>
    </>
  );
}
