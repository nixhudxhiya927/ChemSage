"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  NOTIFICATION_KINDS,
  NotificationGroupHeading,
  NotificationRow,
  groupRows,
  notificationKind,
  notificationKindLabel,
  type NotificationKind,
  type NotificationRowData,
} from "@/components/notifications/NotificationPortal";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState, ErrorBlock, Skeleton } from "@/components/ui/Feedback";
import { ChipGroup, type ChipOption } from "@/components/ui/Kit";
import { announceNotifications, onNotificationChange } from "@/lib/notification-sync";
import { supabase } from "@/lib/supabase";
import { clockTime } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";
import { ActionsMenu } from "./_parts/ActionsMenu";
import { notificationFinding } from "./_parts/inbox";

type Filter = "all" | "unread" | NotificationKind;
type LoadState = "loading" | "ready" | "error";

const UNDO_MS = 5000;
/** As long as a row takes to fold away (--t-ui) */
const COLLAPSE_MS = 220;

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

const addAll = (set: ReadonlySet<string>, ids: string[]) => new Set([...set, ...ids]);
const removeAll = (set: ReadonlySet<string>, ids: string[]) => {
  const next = new Set(set);
  ids.forEach((id) => next.delete(id));
  return next;
};

/** The clock on the minute, so groups and "8 min ago" keep up while the inbox is open. */
function useMinute() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** Moves focus off a row that is leaving the list, to the next row (or the one before it). */
function focusPast(id: string) {
  const rows = Array.from(document.querySelectorAll<HTMLElement>("[data-notification]:not([inert])"));
  const index = rows.findIndex((row) => row.dataset.notification === id);
  if (index < 0 || !rows[index].contains(document.activeElement)) return;
  const next = rows[index + 1] ?? rows[index - 1];
  next?.querySelector<HTMLElement>("a, button")?.focus();
}

/**
 * Notifications: what is unread, and of which kind. A feed of rows in time groups in the
 * centred 8 columns; filter chips count the rows in view. Opening a row follows its link and
 * marks it read; Dismiss (a button, or a swipe on a touch screen) and Clear read wait 5 s for
 * Undo before anything is deleted.
 */
export default function NotificationsPage() {
  const { profile } = useAuth();
  const userId = profile?.id ?? null;
  const now = useMinute();

  const [rows, setRows] = useState<NotificationRowData[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<Filter>("all");
  /** Dismissed or cleared, waiting out the Undo window: collapsed and left out of every count */
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  /** Arrived in realtime: fade in and rise once */
  const [arrived, setArrived] = useState<ReadonlySet<string>>(() => new Set());

  /* ─── Load and realtime ─────────────────────────────────────────────────── */

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    supabase
      .from("notifications")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(200)
      .then(
        ({ data, error }) => {
          if (!alive) return;
          if (error) {
            setState("error");
            return;
          }
          const list = (Array.isArray(data) ? data : data ? [data] : []) as NotificationRowData[];
          setRows(list);
          setUpdatedAt(new Date());
          setState("ready");
        },
        () => {
          if (alive) setState("error");
        },
      );
    return () => {
      alive = false;
    };
  }, [userId, attempt]);

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`user-notif-page-${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, (payload) => {
        const incoming = payload.new as NotificationRowData;
        if (!incoming?.id) return;
        setRows((prev) => (prev.some((item) => item.id === incoming.id) ? prev : [incoming, ...prev]));
        setArrived((set) => addAll(set, [incoming.id]));
        window.setTimeout(() => setArrived((set) => removeAll(set, [incoming.id])), 600);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, (payload) => {
        const changed = payload.new as NotificationRowData;
        if (!changed?.id) return;
        setRows((prev) => prev.map((item) => (item.id === changed.id ? { ...item, ...changed } : item)));
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  // What the bell's window does to its list happens to this one too
  useEffect(
    () =>
      onNotificationChange(({ read, removed }) => {
        if (read) setRows((prev) => prev.map((row) => (read.ids.includes(row.id) ? { ...row, read: read.value } : row)));
        if (removed) setRows((prev) => prev.filter((row) => !removed.includes(row.id)));
      }),
    [],
  );

  // A refresh keeps the rows already on screen; only a first load shows the grey rows
  const retry = useCallback(() => {
    setState("loading");
    setAttempt((n) => n + 1);
  }, []);
  const loaded = updatedAt !== null;

  /* ─── Rows in view, counts and groups ───────────────────────────────────── */

  const inView = useMemo(() => rows.filter((row) => !hidden.has(row.id)), [rows, hidden]);

  const counts = useMemo(() => {
    const byKind = new Map<NotificationKind, number>();
    let unread = 0;
    for (const row of inView) {
      if (!row.read) unread += 1;
      const kind = notificationKind(row.type);
      byKind.set(kind, (byKind.get(kind) ?? 0) + 1);
    }
    return { all: inView.length, unread, read: inView.length - unread, byKind };
  }, [inView]);

  const chipOptions = useMemo<ChipOption<Filter>[]>(
    () => [
      { value: "all", label: "All", count: counts.all },
      { value: "unread", label: "Unread", count: counts.unread },
      ...NOTIFICATION_KINDS.filter((kind) => (counts.byKind.get(kind) ?? 0) > 0 || filter === kind).map((kind) => ({
        value: kind as Filter,
        label: notificationKindLabel(kind),
        count: counts.byKind.get(kind) ?? 0,
      })),
    ],
    [counts, filter],
  );

  // Collapsing rows stay in the list until the Undo window closes, so they can fold away and back
  const matches = useCallback(
    (row: NotificationRowData) => (filter === "all" ? true : filter === "unread" ? !row.read : notificationKind(row.type) === filter),
    [filter],
  );
  const groups = useMemo(() => groupRows(rows.filter(matches), now), [rows, matches, now]);
  const shownCount = useMemo(() => inView.filter(matches).length, [inView, matches]);

  const finding = loaded ? notificationFinding(inView) : null;

  /* ─── Actions ───────────────────────────────────────────────────────────── */

  const setRead = useCallback((ids: string[], isRead: boolean) => {
    setRows((prev) => prev.map((row) => (ids.includes(row.id) ? { ...row, read: isRead } : row)));
    announceNotifications({ read: { ids, value: isRead } });
  }, []);

  const markRead = useCallback(
    async (id: string) => {
      if (filter === "unread") focusPast(id);
      setRead([id], true);
      const { error } = await supabase.from("notifications").update({ read: true }).eq("id", id);
      if (error) {
        setRead([id], false);
        toast.error("Couldn't mark it read.");
      }
    },
    [filter, setRead],
  );

  const markAllRead = useCallback(async () => {
    const ids = inView.filter((row) => !row.read).map((row) => row.id);
    if (!ids.length) return;
    setRead(ids, true);
    const { error } = await supabase.from("notifications").update({ read: true }).in("id", ids);
    if (error) {
      setRead(ids, false);
      toast.error("Couldn't mark them read.");
      return;
    }
    toast(`Marked ${plural(ids.length, "notification")} read.`, {
      duration: UNDO_MS,
      action: {
        label: "Undo",
        onClick: () => {
          setRead(ids, false);
          void supabase.from("notifications").update({ read: false }).in("id", ids);
        },
      },
    });
  }, [inView, setRead]);

  /**
   * Hides the rows at once and deletes them when the toast closes without Undo. Nothing is
   * deleted before then, so Undo needs no insert (students can't create notifications).
   */
  const removeLater = useCallback((ids: string[], message: string) => {
    if (!ids.length) return;
    ids.forEach(focusPast);
    const hide = (value: boolean) => {
      setHidden((set) => (value ? addAll(set, ids) : removeAll(set, ids)));
      announceNotifications({ hidden: { ids, value } });
    };
    hide(true);

    let settled = false;
    const commit = async () => {
      if (settled) return;
      settled = true;
      const { error } = await supabase.from("notifications").delete().in("id", ids);
      if (error) {
        hide(false);
        toast.error(ids.length === 1 ? "Couldn't dismiss it, so it's back in the list." : "Couldn't clear them, so they're back in the list.");
        return;
      }
      window.setTimeout(() => {
        setRows((prev) => prev.filter((row) => !ids.includes(row.id)));
        setHidden((set) => removeAll(set, ids));
        announceNotifications({ removed: ids });
      }, COLLAPSE_MS);
    };

    toast(message, {
      duration: UNDO_MS,
      action: {
        label: "Undo",
        onClick: () => {
          if (settled) return;
          settled = true;
          hide(false);
        },
      },
      onAutoClose: () => void commit(),
      onDismiss: () => void commit(),
    });
  }, []);

  const dismiss = useCallback((id: string) => removeLater([id], "Dismissed."), [removeLater]);

  const clearRead = useCallback(() => {
    const ids = inView.filter((row) => row.read).map((row) => row.id);
    removeLater(ids, `Cleared ${plural(ids.length, "read notification")}.`);
  }, [inView, removeLater]);

  if (!profile) return null;

  const filterLabel = chipOptions.find((option) => option.value === filter)?.label ?? "";

  return (
    <div className="mx-auto w-full max-w-[var(--content-narrow)]">
      <header>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-h1">Notifications</h1>
            {finding ? (
              <p className="mt-1 text-sm text-[var(--muted)]" aria-live="polite">
                {finding}
              </p>
            ) : state === "loading" ? (
              <Skeleton className="mt-1.5 h-4 w-64 max-w-full" />
            ) : null}
          </div>
          <div className="hidden shrink-0 items-center gap-4 sm:flex">
            <Button variant="secondary" onClick={() => void markAllRead()} disabled={!counts.unread}>
              Mark all read
            </Button>
            <Button variant="text" onClick={clearRead} disabled={!counts.read}>
              Clear read
            </Button>
          </div>
          <ActionsMenu
            label="Notification actions"
            className="-mr-2.5 sm:hidden"
            actions={[
              { label: "Mark all read", onSelect: () => void markAllRead(), disabled: !counts.unread },
              { label: "Clear read", onSelect: clearRead, disabled: !counts.read },
            ]}
          />
        </div>

        {loaded ? (
          <ChipGroup className="mt-4" label="Filter notifications" options={chipOptions} value={filter} onChange={setFilter} />
        ) : state === "loading" ? (
          <div aria-hidden="true" className="mt-4 flex gap-0.5">
            {[56, 92, 108, 84].map((width) => (
              <span key={width} className="flex h-11 items-center px-1.5" style={{ width }}>
                <span className="skeleton block h-8 w-full rounded-[var(--radius-control)]" />
              </span>
            ))}
          </div>
        ) : null}
      </header>

      <section aria-label={filter === "all" ? "All notifications" : `${filterLabel} notifications`} className="mt-2">
        {state === "error" ? (
          <ErrorBlock
            className="mt-6"
            what="notifications"
            lastUpdated={updatedAt ? clockTime(updatedAt) : undefined}
            onRetry={retry}
          />
        ) : null}

        {!loaded ? (
          state === "loading" ? <LoadingRows /> : null
        ) : counts.all === 0 ? (
          <EmptyState
            className="mt-6"
            title="No notifications."
            action={
              <ButtonLink href="/dashboard" variant="secondary" size="sm">
                Open Home
              </ButtonLink>
            }
          />
        ) : shownCount === 0 ? (
          <EmptyState
            className="mt-6"
            title={filter === "unread" ? "No unread notifications." : `No notifications in ${filterLabel}.`}
            action={
              <Button variant="secondary" size="sm" onClick={() => setFilter("all")}>
                Show all
              </Button>
            }
          />
        ) : (
          groups.map((group) => {
            const visible = group.rows.filter((row) => !hidden.has(row.id)).length;
            // One token per id: aria-labelledby splits on spaces ("Earlier this week")
            const groupId = `notification-group-${group.label.toLowerCase().replace(/\s+/g, "-")}`;
            return (
              // Pulled out by the rows' inset, so their text lines up with the page title
              <section key={group.label} aria-labelledby={groupId} className="-mx-2">
                <NotificationGroupHeading empty={visible === 0}>
                  <h2 id={groupId} className="text-h2 px-2 pb-2 pt-6">
                    {group.label} <span className="tabular font-normal text-[var(--muted)]">{visible}</span>
                  </h2>
                </NotificationGroupHeading>
                <ul>
                  {group.rows.map((n) => (
                    <NotificationRow
                      key={n.id}
                      n={n}
                      arrived={arrived.has(n.id)}
                      leaving={hidden.has(n.id)}
                      onOpen={() => {
                        if (!n.read) void markRead(n.id);
                      }}
                      onMarkRead={() => void markRead(n.id)}
                      onDismiss={() => dismiss(n.id)}
                    />
                  ))}
                </ul>
              </section>
            );
          })
        )}
      </section>
    </div>
  );
}

/** The list's loading layout: a group heading and feed rows at their real sizes. */
function LoadingRows() {
  return (
    <div role="status" aria-label="Loading notifications" className="pt-6">
      <Skeleton className="h-5 w-16" />
      <ul aria-hidden="true" className="mt-2">
        {[260, 340, 220, 300, 280].map((width) => (
          <li key={width} className="flex min-h-15 items-center gap-3 py-2">
            <Skeleton className="h-11 w-11 shrink-0 rounded-full!" />
            <span className="min-w-0 flex-1">
              <span className="block max-w-full" style={{ width }}>
                <Skeleton className="h-4 w-full" />
              </span>
              <Skeleton className="mt-2 h-3 w-14" />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
