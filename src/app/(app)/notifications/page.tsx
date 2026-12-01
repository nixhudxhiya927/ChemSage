"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, BellRing, Check, CheckCheck, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { notificationCategory } from "@/components/notifications/NotificationPortal";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/Button";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { createClientComponentClient } from "@/lib/supabase";
import { useAuth } from "@/providers/AuthProvider";
import { cn, formatDateTime, timeAgo } from "@/lib/utils";
import type { AppNotification } from "@/lib/types";

const CATEGORIES = ["All", "Unread", "Resources", "Past Papers", "Study Circles", "Tasks", "Messages", "Admin", "System"] as const;
type FilterCategory = (typeof CATEGORIES)[number];

const supabase = createClientComponentClient();

/** Internal links only, so a crafted notification can't send people off-site. */
const safeLink = (link?: string) => (link && link.startsWith("/") && !link.startsWith("//") ? link : null);

/** "Today", "Yesterday", "Earlier this week", "Older" buckets for the inbox. */
function bucketOf(iso: string) {
  const date = new Date(iso);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const days = Math.floor((start.getTime() - date.getTime()) / 86_400_000) + 1;
  if (date >= start) return "Today";
  if (days <= 1) return "Yesterday";
  if (days <= 7) return "Earlier this week";
  return "Older";
}

export default function NotificationsPage() {
  const { profile } = useAuth();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState<FilterCategory>("All");

  useEffect(() => {
    if (!profile?.id) return;

    const fetchNotifications = async () => {
      const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .eq("user_id", profile.id)
        .order("created_at", { ascending: false })
        .limit(200);

      if (!error && data) setNotifications(Array.isArray(data) ? data : [data]);
      setLoading(false);
    };

    void fetchNotifications();

    const channel = supabase
      .channel(`user-notif-page-${profile.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${profile.id}` },
        (payload) => {
          setNotifications((prev) => {
            const incoming = payload.new as unknown as AppNotification;
            return prev.some((item) => item.id === incoming.id) ? prev : [incoming, ...prev];
          });
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [profile?.id]);

  const counts = useMemo(() => {
    const result: Record<string, number> = { All: notifications.length, Unread: notifications.filter((n) => !n.is_read).length };
    for (const n of notifications) {
      const key = CATEGORIES.find((c) => c.toLowerCase() === n.type.toLowerCase()) ?? "System";
      result[key] = (result[key] ?? 0) + 1;
    }
    return result;
  }, [notifications]);

  const filtered = useMemo(() => {
    if (activeFilter === "All") return notifications;
    if (activeFilter === "Unread") return notifications.filter((n) => !n.is_read);
    return notifications.filter((n) => n.type.toLowerCase() === activeFilter.toLowerCase());
  }, [notifications, activeFilter]);

  const groups = useMemo(() => {
    const order = ["Today", "Yesterday", "Earlier this week", "Older"];
    const map = new Map<string, AppNotification[]>();
    for (const n of filtered) {
      const bucket = bucketOf(n.created_at);
      map.set(bucket, [...(map.get(bucket) ?? []), n]);
    }
    return order.filter((key) => map.has(key)).map((key) => ({ label: key, items: map.get(key)! }));
  }, [filtered]);

  const unread = counts.Unread ?? 0;
  const readCount = notifications.length - unread;

  const markRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    await supabase.from("notifications").update({ is_read: true }).eq("id", id);
  };

  const markAllRead = async () => {
    const ids = notifications.filter((n) => !n.is_read).map((n) => n.id);
    if (!ids.length) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await supabase.from("notifications").update({ is_read: true }).in("id", ids);
    toast.success(`Marked ${ids.length} as read`);
  };

  const dismiss = async (id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    await supabase.from("notifications").delete().eq("id", id);
  };

  const clearRead = async () => {
    const ids = notifications.filter((n) => n.is_read).map((n) => n.id);
    if (!ids.length) return;
    if (!window.confirm(`Delete ${ids.length} read notification${ids.length === 1 ? "" : "s"}? This can't be undone.`)) return;
    setNotifications((prev) => prev.filter((n) => !n.is_read));
    await supabase.from("notifications").delete().in("id", ids);
    toast(`Cleared ${ids.length} read notification${ids.length === 1 ? "" : "s"}`);
  };

  if (!profile) return null;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Notifications"
        eyebrow="Account"
        description={unread ? `${unread} unread. New uploads, messages, deadlines and admin updates land here.` : "You're all caught up."}
        action={
          <>
            <Button variant="secondary" onClick={markAllRead} disabled={!unread}>
              <CheckCheck size={16} /> Mark all read
            </Button>
            <Button variant="ghost" onClick={clearRead} disabled={!readCount}>
              <Trash2 size={15} /> Clear read
            </Button>
          </>
        }
      />

      {/* Filters */}
      <div role="tablist" aria-label="Filter" className="scrollbar-hide -mx-[var(--page-pad)] mb-5 flex gap-1.5 overflow-x-auto px-[var(--page-pad)] md:mx-0 md:flex-wrap md:px-0">
        {CATEGORIES.filter((c) => c === "All" || c === "Unread" || counts[c]).map((category) => {
          const selected = category === activeFilter;
          return (
            <button
              key={category}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveFilter(category)}
              className={cn(
                "flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                selected
                  ? "border-[var(--fg-default)] bg-[var(--fg-default)] text-[var(--bg-base)]"
                  : "border-[var(--border-default)] bg-[var(--bg-raised)] text-[var(--fg-muted)] hover:border-[var(--border-strong)] hover:text-[var(--fg-default)]",
              )}
            >
              {category}
              <span className={cn("tabular", selected ? "opacity-70" : "text-[var(--fg-faint)]")}>{counts[category] ?? 0}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="space-y-2" role="status" aria-label="Loading notifications">
          {[0, 1, 2, 3].map((n) => <Skeleton key={n} className="h-20" />)}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={BellRing}
          title={activeFilter === "Unread" ? "Nothing unread" : "No notifications"}
          description={activeFilter === "All" || activeFilter === "Unread" ? "When something needs your attention, it shows up here." : `Nothing in ${activeFilter} yet.`}
        />
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <section key={group.label} aria-label={group.label}>
              <h2 className="text-overline mb-2 px-1 text-[var(--fg-faint)]">{group.label}</h2>
              <ul className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-raised)] shadow-[var(--elev-sm)]">
                {group.items.map((n) => {
                  const { icon: Icon, color } = notificationCategory(n.type);
                  const href = safeLink(n.link);
                  return (
                    <li key={n.id} className="group relative flex items-start gap-3.5 px-4 py-3.5 transition-colors hover:bg-[var(--tint-1)]">
                      {!n.is_read ? <span aria-hidden="true" className="absolute inset-y-3 left-0 w-[3px] rounded-r-full bg-[var(--highlight)]" /> : null}
                      <span
                        className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)]"
                        style={{ color, background: `color-mix(in oklab, ${color} 12%, transparent)` }}
                      >
                        <Icon size={17} />
                      </span>

                      <div className="min-w-0 flex-1">
                        <p className="flex items-baseline gap-2">
                          <span className={cn("text-[0.8125rem]", n.is_read ? "font-medium text-[var(--fg-muted)]" : "font-semibold text-[var(--fg-default)]")}>{n.type}</span>
                          <time dateTime={n.created_at} title={formatDateTime(n.created_at)} className="text-xs text-[var(--fg-faint)]">
                            {timeAgo(n.created_at)}
                          </time>
                        </p>
                        <p className={cn("mt-0.5 text-sm leading-relaxed", n.is_read ? "text-[var(--fg-muted)]" : "text-[var(--fg-default)]")}>{n.message}</p>
                        {href ? (
                          <Link
                            href={href}
                            onClick={() => !n.is_read && void markRead(n.id)}
                            className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:underline"
                          >
                            Open <ArrowUpRight size={12} />
                          </Link>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 items-center gap-1 opacity-100 transition-opacity md:opacity-0 md:focus-within:opacity-100 md:group-hover:opacity-100">
                        {!n.is_read ? (
                          <button
                            type="button"
                            onClick={() => markRead(n.id)}
                            aria-label="Mark as read"
                            title="Mark as read"
                            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--fg-faint)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--success)]"
                          >
                            <Check size={15} />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => dismiss(n.id)}
                          aria-label="Dismiss"
                          title="Dismiss"
                          className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--fg-faint)] transition-colors hover:bg-[var(--error-muted)] hover:text-[var(--error)]"
                        >
                          <X size={15} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
