"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { announceNotifications, onNotificationChange } from "@/lib/notification-sync";
import { useAuth } from "@/providers/AuthProvider";
import { NotificationPortal } from "./NotificationPortal";
import type { AppNotification } from "@/lib/types";
import { cn } from "@/lib/utils";

/** As long as a row takes to fold away (--t-ui) */
const FOLD_MS = 220;

const withAll = (set: ReadonlySet<string>, ids: string[]) => new Set([...set, ...ids]);
const withoutAll = (set: ReadonlySet<string>, ids: string[]) => {
  const next = new Set(set);
  ids.forEach((id) => next.delete(id));
  return next;
};

export function NotificationBell() {
  const { profile } = useAuth();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  /** Dismissed here and folding away */
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(() => new Set());
  /** Dismissed in the Notifications view and waiting out its Undo */
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const [isOpen, setIsOpen] = useState(false);
  const [bellRect, setBellRect] = useState<DOMRect | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const shown = useMemo(() => notifications.filter((n) => !hidden.has(n.id)), [notifications, hidden]);
  const unreadCount = shown.filter((n) => !n.read && !leaving.has(n.id)).length;

  useEffect(() => {
    if (!profile?.id) return;

    const fetchNotifications = async () => {
      const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .eq("user_id", profile.id)
        .order("created_at", { ascending: false })
        .limit(30);

      if (!error && data) {
        setNotifications(Array.isArray(data) ? data : [data]);
      }
    };

    void fetchNotifications();

    const channelName = `user-notif-${profile.id}`;
    const existing = supabase.getChannels().find((ch) => ch.topic === `realtime:${channelName}`);
    if (existing) {
      supabase.removeChannel(existing);
    }

    const mine = { schema: "public", table: "notifications", filter: `user_id=eq.${profile.id}` };
    const channel = supabase
      .channel(channelName)
      .on("postgres_changes", { event: "INSERT", ...mine }, (payload) => {
        setNotifications((prev) => {
          const incoming = (payload.new as unknown) as AppNotification;
          if (prev.some((item) => item.id === incoming.id)) return prev;
          return [incoming, ...prev];
        });
      })
      // Read on another device or tab
      .on("postgres_changes", { event: "UPDATE", ...mine }, (payload) => {
        const changed = (payload.new as unknown) as AppNotification;
        if (!changed?.id) return;
        setNotifications((prev) => prev.map((item) => (item.id === changed.id ? { ...item, ...changed } : item)));
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [profile?.id]);

  // What the Notifications view does to its list happens to this one too
  useEffect(
    () =>
      onNotificationChange(({ read, hidden: hide, removed }) => {
        if (read) setNotifications((prev) => prev.map((n) => (read.ids.includes(n.id) ? { ...n, read: read.value } : n)));
        if (hide) setHidden((set) => (hide.value ? withAll(set, hide.ids) : withoutAll(set, hide.ids)));
        if (removed) {
          setNotifications((prev) => prev.filter((n) => !removed.includes(n.id)));
          setHidden((set) => withoutAll(set, removed));
        }
      }),
    [],
  );

  // The window follows the bell when the screen is resized or turned
  useEffect(() => {
    if (!isOpen) return;
    const place = () => {
      if (buttonRef.current) setBellRect(buttonRef.current.getBoundingClientRect());
    };
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [isOpen]);

  const toggleOpen = () => {
    if (!isOpen && buttonRef.current) {
      setBellRect(buttonRef.current.getBoundingClientRect());
    }
    setIsOpen(!isOpen);
  };

  const setRead = (ids: string[], value: boolean) => {
    setNotifications((prev) => prev.map((n) => (ids.includes(n.id) ? { ...n, read: value } : n)));
    announceNotifications({ read: { ids, value } });
  };

  const handleMarkRead = async (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setRead([id], true);
    const { error } = await supabase.from("notifications").update({ read: true }).eq("id", id);
    if (error) {
      setRead([id], false);
      toast.error("Couldn't mark it read.");
    }
  };

  const handleMarkAllRead = async () => {
    const unreadIds = shown.filter((n) => !n.read).map((n) => n.id);
    if (unreadIds.length === 0) return;
    setRead(unreadIds, true);
    const { error } = await supabase.from("notifications").update({ read: true }).in("id", unreadIds);
    if (error) {
      setRead(unreadIds, false);
      toast.error("Couldn't mark them read.");
    }
  };

  /** The row folds away while the delete runs; if the delete fails it unfolds again. */
  const handleClear = async (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setLeaving((set) => withAll(set, [id]));
    const [{ error }] = await Promise.all([
      supabase.from("notifications").delete().eq("id", id),
      new Promise((resolve) => window.setTimeout(resolve, FOLD_MS)),
    ]);
    if (error) {
      toast.error("Couldn't dismiss it, so it's back in the list.");
    } else {
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      announceNotifications({ removed: [id] });
    }
    setLeaving((set) => withoutAll(set, [id]));
  };

  if (!profile) return null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={toggleOpen}
        className={cn(
          "relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-transparent bg-clip-padding transition-colors duration-[var(--t-ui)]",
          isOpen
            ? "bg-[var(--active)] text-[var(--text)]"
            : "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]",
        )}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
      >
        <Bell size={20} />
        {unreadCount > 0 ? (
          <span className="tabular absolute right-0 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--badge)] px-1 text-[length:var(--fs-small)] font-semibold leading-none text-white ring-2 ring-[var(--canvas)]">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        ) : null}
      </button>

      <NotificationPortal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        notifications={shown}
        leaving={leaving}
        onMarkRead={handleMarkRead}
        onMarkAllRead={handleMarkAllRead}
        onClear={handleClear}
        bellRect={bellRect}
      />
    </>
  );
}
