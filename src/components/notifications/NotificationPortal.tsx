"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Check, FileText, FolderOpen, ShieldCheck, X, type LucideIcon } from "lucide-react";
import { LogoMark } from "@/components/brand/Logo";
import { EmptyState } from "@/components/ui/Feedback";
import { IconButton } from "@/components/ui/Button";
import { useLayer } from "@/components/ui/Layer";
import { notificationLabel } from "@/lib/labels";
import { clockTime, cn, formatDateTime, timeAgo } from "@/lib/utils";
import type { AppNotification } from "@/lib/types";

/* ═══ Shared by the bell's window and the Notifications view ══════════════════ */

/** A stored notification. */
export type NotificationRowData = AppNotification;

/** The stored categories, in the order the inbox lists them. */
export const NOTIFICATION_KINDS = ["Past Papers", "Resources", "Admin", "System"] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

const KIND_ALIASES: Record<string, NotificationKind> = {
  "past papers": "Past Papers",
  "past paper": "Past Papers",
  papers: "Past Papers",
  archive: "Past Papers",
  resources: "Resources",
  resource: "Resources",
  vault: "Resources",
  files: "Resources",
  notes: "Resources",
  admin: "Admin",
  account: "Admin",
};

/** Stored types vary in case and age; this folds them onto one kind. Retired kinds read as System. */
export function notificationKind(type?: string | null): NotificationKind {
  return KIND_ALIASES[(type ?? "").trim().toLowerCase()] ?? "System";
}

/** The kind as the inbox names it: Past papers, Vault, Account, ChemSAGE. */
export function notificationKindLabel(kind: NotificationKind) {
  return notificationLabel(kind);
}

/** One outline glyph per kind; ChemSAGE's own messages carry its mark instead. */
const NOTIFICATION_ICON: Record<Exclude<NotificationKind, "System">, LucideIcon> = {
  "Past Papers": FileText,
  Resources: FolderOpen,
  Admin: ShieldCheck,
};

const FALLBACK_TITLE: Record<NotificationKind, string> = {
  "Past Papers": "New past paper",
  Resources: "New in the Vault",
  Admin: "Account update",
  System: "Update",
};

/** The row's lead words: the stored title, or a plain one for the kind when older rows have none. */
export function notificationTitle(n: NotificationRowData) {
  const stored = typeof n.title === "string" ? n.title.trim() : "";
  return stored || FALLBACK_TITLE[notificationKind(n.type)];
}

/** The row's time. Under a "Yesterday" heading the day alone says little, so a day gets its clock: "Monday, 14:05". */
function rowTime(iso: string) {
  const when = timeAgo(iso);
  return /\d|^Just now$/.test(when) ? when : `${when}, ${clockTime(iso)}`;
}

/** Internal links only, so a crafted notification can't send people off-site. */
function safeNotificationLink(link?: string | null) {
  return link && link.startsWith("/") && !link.startsWith("//") ? link : null;
}

/* ═══ Time groups ════════════════════════════════════════════════════════════ */

const GROUPS = ["Today", "Yesterday", "Earlier this week", "Older"] as const;
type GroupLabel = (typeof GROUPS)[number];

function startOfDay(value: Date) {
  const day = new Date(value);
  day.setHours(0, 0, 0, 0);
  return day;
}

/** Calendar days back from today: 0 Today, 1 Yesterday, 2 to 6 Earlier this week, then Older. */
function groupOf(iso: string, now: Date): GroupLabel {
  const days = Math.round((startOfDay(now).getTime() - startOfDay(new Date(iso)).getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days <= 6) return "Earlier this week";
  return "Older";
}

/** Rows in time groups, newest first, with empty groups left out. */
export function groupRows(rows: NotificationRowData[], now: Date) {
  const map = new Map<GroupLabel, NotificationRowData[]>();
  for (const row of rows) {
    const label = groupOf(row.created_at, now);
    map.set(label, [...(map.get(label) ?? []), row]);
  }
  return GROUPS.filter((label) => map.has(label)).map((label) => ({ label, rows: map.get(label)! }));
}

/** A time group's heading. When the group's last row is dismissed, the heading folds away with it. */
export function NotificationGroupHeading({ empty, children }: { empty: boolean; children: React.ReactNode }) {
  return (
    <div
      inert={empty || undefined}
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-[var(--t-ui)] ease-[var(--ease-out)]",
        empty ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]",
      )}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

/* ═══ Row ═════════════════════════════════════════════════════════════════════
 * A feed row, as in a photo app's activity list: a round picture for the kind, then one
 * sentence (the title in bold, the message after it, two lines at most) with the time under
 * it. While unread, the picture wears the brand's gradient ring and the sentence is in full
 * ink. No rules between rows: each has a soft rounded hover.
 *
 * The actions keep their own room at the end of the row, so they never sit on the text. With
 * a mouse they show on hover and focus. On a touch screen the row slides left under the
 * finger and is dismissed past a third of its width; the Dismiss button stays for anyone who
 * would rather tap. Opening the row follows its link and marks it read, so Mark read is only
 * offered where there is room for it (the Notifications view, with a mouse) or nothing to open.
 */

function KindPicture({ kind, unread }: { kind: NotificationKind; unread: boolean }) {
  const Icon = kind === "System" ? null : NOTIFICATION_ICON[kind];
  return (
    <span aria-hidden="true" className={cn("shrink-0 rounded-full p-[2px]", unread ? "bg-[image:var(--brand-gradient)]" : "bg-transparent")}>
      <span className="block rounded-full bg-[var(--ground)] p-[2px]">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--text)]">
          {Icon ? <Icon size={17} strokeWidth={1.8} /> : <LogoMark size={20} />}
        </span>
      </span>
    </span>
  );
}

/**
 * A touch drag to the left carries the row with it. Let go past a third of the way, or after
 * a quick flick, and it is gone; `leaving` going false again (Undo) brings it back.
 */
function useSwipeAway(onAway: () => void, leaving: boolean) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [gone, setGone] = useState(false);
  if (gone && !leaving) setGone(false);
  const start = useRef<{ x: number; y: number; dx: number; at: number; id: number; live: boolean } | null>(null);
  /** A swipe ends in a click on whatever is under the finger; that one click is swallowed */
  const swallowClick = useRef(false);

  const onPointerDown = (event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "touch") return;
    start.current = { x: event.clientX, y: event.clientY, dx: 0, at: event.timeStamp, id: event.pointerId, live: false };
    swallowClick.current = false;
  };

  const onPointerMove = (event: React.PointerEvent<HTMLElement>) => {
    const from = start.current;
    if (!from || from.id !== event.pointerId) return;
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    if (!from.live) {
      // Mostly vertical: the list is being scrolled
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
        start.current = null;
        return;
      }
      if (dx > -10) return;
      from.live = true;
      swallowClick.current = true;
      setDragging(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    from.dx = Math.min(0, dx);
    setOffset(from.dx);
  };

  const finish = (event: React.PointerEvent<HTMLElement>) => {
    const from = start.current;
    start.current = null;
    if (!from?.live) return;
    setDragging(false);
    const width = event.currentTarget.offsetWidth || 320;
    const far = from.dx < -Math.max(88, width / 3);
    const flicked = from.dx < -48 && event.timeStamp - from.at < 260;
    setOffset(0);
    if (event.type === "pointerup" && (far || flicked)) {
      setGone(true);
      onAway();
    }
  };

  const onClickCapture = (event: React.MouseEvent) => {
    if (!swallowClick.current) return;
    swallowClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  };

  return { offset, dragging, gone, handlers: { onPointerDown, onPointerMove, onPointerUp: finish, onPointerCancel: finish, onClickCapture } };
}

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
  onDismiss: (e?: React.MouseEvent) => void;
  /** Arrived in realtime: fades in and rises once */
  arrived?: boolean;
  /** Being dismissed: the row folds away */
  leaving?: boolean;
  /** The bell's narrow window: Dismiss alone, unless the row has nothing to open */
  compact?: boolean;
}) {
  const isLeaving = Boolean(leaving);
  const kind = notificationKind(n.type);
  const title = notificationTitle(n);
  const href = safeNotificationLink(n.link);
  const unread = !n.read;
  const swipe = useSwipeAway(() => onDismiss(), isLeaving);

  const body = (
    <>
      <KindPicture kind={kind} unread={unread} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-sm leading-5">
          <span className={cn("text-[var(--text)]", unread ? "font-semibold" : "font-medium")}>
            {unread ? <span className="sr-only">Unread, </span> : null}
            {title}
            <span className="sr-only">, {notificationKindLabel(kind)}.</span>
          </span>{" "}
          <span className={unread ? "text-[var(--text)]" : "text-[var(--muted)]"}>{n.message}</span>
        </span>
        <time dateTime={n.created_at} title={formatDateTime(n.created_at)} className="tabular mt-0.5 block text-xs text-[var(--muted)]">
          {rowTime(n.created_at)}
        </time>
      </span>
    </>
  );

  const mainClasses = "flex min-w-0 flex-1 items-center gap-3 self-stretch py-2 pl-2";
  // Slid away by a swipe, the row stays out while it folds; an Undo brings it back in
  const slid = swipe.gone && isLeaving ? "-100%" : `${swipe.offset}px`;

  return (
    <li
      data-notification={n.id}
      inert={isLeaving || undefined}
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-[var(--t-ui)] ease-[var(--ease-out)]",
        isLeaving ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]",
        arrived && "animate-row-in",
      )}
    >
      <div className="min-h-0 overflow-hidden">
        <div className="relative overflow-hidden rounded-[var(--radius-md)]">
          {/* What a swipe uncovers */}
          <span
            aria-hidden="true"
            className={cn(
              "absolute inset-0 flex items-center justify-end bg-[var(--pill-negative-bg)] pr-5 text-sm font-semibold text-[var(--pill-negative-ink)]",
              swipe.offset < 0 || swipe.gone ? "opacity-100" : "opacity-0",
            )}
          >
            Dismiss
          </span>

          <div
            {...swipe.handlers}
            style={{ transform: `translateX(${slid})` }}
            className={cn(
              "group relative flex min-h-15 touch-pan-y items-center gap-1 rounded-[var(--radius-md)] bg-[var(--ground)] hover:bg-[var(--hover)] focus-within:bg-[var(--hover)]",
              swipe.dragging ? "transition-none" : "transition-[transform,background-color] duration-[var(--t-ui)] ease-[var(--ease-out)]",
            )}
          >
            {href ? (
              <Link href={href} onClick={onOpen} draggable={false} className={cn(mainClasses, "rounded-[var(--radius-md)] -outline-offset-2!")}>
                {body}
              </Link>
            ) : (
              <div className={mainClasses}>{body}</div>
            )}

            <div
              className={cn(
                "flex shrink-0 items-center pr-1 transition-opacity duration-[var(--t-ui)] ease-[var(--ease-out)]",
                "pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:opacity-100",
              )}
            >
              {unread && (!href || !compact) ? (
                <IconButton onClick={onMarkRead} aria-label={`Mark read: ${title}`} title="Mark read" className={href ? "pointer-coarse:hidden" : undefined}>
                  <Check size={16} strokeWidth={1.5} aria-hidden="true" />
                </IconButton>
              ) : null}
              <IconButton onClick={onDismiss} aria-label={`Dismiss: ${title}`} title="Dismiss">
                <X size={16} strokeWidth={1.5} aria-hidden="true" />
              </IconButton>
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}

/* ═══ The bell's window ═══════════════════════════════════════════════════════
 * A floating layer under the bell: the latest notifications in time groups, Mark all read
 * in the header and the full inbox one link away. It grows in from the bell and shrinks
 * back to it, so it is clear where it came from and where it went.
 */

interface NotificationPortalProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: AppNotification[];
  /** Rows that are folding away after Dismiss */
  leaving: ReadonlySet<string>;
  onMarkRead: (id: string, e?: React.MouseEvent) => void;
  onMarkAllRead: () => void;
  onClear: (id: string, e?: React.MouseEvent) => void;
  bellRect: DOMRect | null;
}

/** As long as the closing animation (animate-scale-out) */
const CLOSE_MS = 120;
/** The least room between the window and the edge of the screen */
const GUTTER = 12;

export function NotificationPortal(props: NotificationPortalProps) {
  // Mounted while open, and for the length of the closing animation after
  const [mounted, setMounted] = useState(false);
  if (props.isOpen && !mounted) setMounted(true);
  useEffect(() => {
    if (props.isOpen || !mounted) return;
    const timer = window.setTimeout(() => setMounted(false), CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [props.isOpen, mounted]);

  if (!mounted || typeof document === "undefined") return null;
  return createPortal(<NotificationPanel {...props} />, document.body);
}

function NotificationPanel({ isOpen, onClose, notifications, leaving, onMarkRead, onMarkAllRead, onClear, bellRect }: NotificationPortalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const cameFrom = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Focus moves into the window; Esc closes it (before anything under it) and focus goes back to the bell
  useLayer(isOpen, () => onCloseRef.current());
  useEffect(() => {
    if (isOpen) {
      // Whatever had focus outside the window (the bell); a second run of this effect must not record the window itself
      const outside = document.activeElement as HTMLElement | null;
      if (outside && !panelRef.current?.contains(outside)) cameFrom.current = outside;
      panelRef.current?.focus({ preventScroll: true });
      return;
    }
    // Closing makes the window inert, which drops focus to the page; it goes back to the bell unless it has moved on
    const active = document.activeElement;
    if (!active || active === document.body || panelRef.current?.contains(active)) cameFrom.current?.focus?.({ preventScroll: true });
  }, [isOpen]);

  // Anchored under the bell and kept on screen: on a phone it spans the width minus a gutter
  const width = Math.min(400, window.innerWidth - 2 * GUTTER);
  const top = bellRect ? bellRect.bottom + 8 : 64;
  const right = bellRect ? Math.min(Math.max(GUTTER, window.innerWidth - bellRect.right), window.innerWidth - width - GUTTER) : GUTTER;
  // It grows out of the bell, wherever the bell sits above it
  const originX = bellRect ? bellRect.left + bellRect.width / 2 - (window.innerWidth - right - width) : width;
  const unreadCount = notifications.filter((n) => !n.read && !leaving.has(n.id)).length;
  const groups = groupRows(notifications, new Date());

  return (
    <>
      {/* Click-outside catcher */}
      {isOpen ? <div className="fixed inset-0 z-[9998]" onClick={onClose} aria-hidden="true" /> : null}

      <div
        ref={panelRef}
        role="dialog"
        aria-label="Notifications"
        tabIndex={-1}
        inert={!isOpen || undefined}
        className={cn(
          "fixed z-[9999] flex flex-col overflow-hidden rounded-[var(--radius-xl)] bg-[var(--overlay)] shadow-[var(--elev-lg)] outline-none!",
          isOpen ? "animate-scale-in" : "animate-scale-out",
        )}
        style={{ top, right, width, maxHeight: "min(72dvh, 600px)", transformOrigin: `${Math.round(originX)}px 0` }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex min-h-13 shrink-0 items-center justify-between gap-3 pl-4 pr-3">
          <h2 className="text-h2">Notifications</h2>
          <button type="button" onClick={onMarkAllRead} disabled={!unreadCount} className="text-link px-1 text-sm disabled:cursor-not-allowed disabled:opacity-50 disabled:no-underline">
            Mark all read
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-2 pb-2">
          {notifications.length === 0 ? (
            <div className="p-2">
              <EmptyState title="You're all caught up." description="New papers and notes for your semester arrive here." />
            </div>
          ) : (
            groups.map((group) => (
              <section key={group.label} aria-label={group.label}>
                <NotificationGroupHeading empty={group.rows.every((n) => leaving.has(n.id))}>
                  <h3 className="px-2 pb-1 pt-2 text-sm font-semibold text-[var(--text)]">{group.label}</h3>
                </NotificationGroupHeading>
                <ul>
                  {group.rows.map((n) => (
                    <NotificationRow
                      key={n.id}
                      n={n}
                      compact
                      leaving={leaving.has(n.id)}
                      onOpen={(e) => {
                        if (!n.read) onMarkRead(n.id, e);
                        onClose();
                      }}
                      onMarkRead={(e) => onMarkRead(n.id, e)}
                      onDismiss={(e) => onClear(n.id, e)}
                    />
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>

        <Link
          href="/notifications"
          onClick={onClose}
          className="flex min-h-12 shrink-0 items-center justify-center border-t border-[var(--rule)] text-sm font-semibold text-[var(--accent-ink)] transition-colors duration-[var(--t-hover)] hover:bg-[var(--hover)]"
        >
          See all notifications
        </Link>
      </div>
    </>
  );
}
