"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  isUnread,
  rowToFile,
  sortCircles,
  type ChatsData,
  type FilesData,
  type LastPost,
} from "./data";

/** The clock, ticking on the minute so the now-line and every "8 min ago" keep up. */
export function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let interval: number | undefined;
    const timeout = window.setTimeout(() => {
      setNow(new Date());
      interval = window.setInterval(() => setNow(new Date()), 60_000);
    }, 60_000 - (Date.now() % 60_000));
    return () => {
      window.clearTimeout(timeout);
      if (interval) window.clearInterval(interval);
    };
  }, []);
  return now;
}

export interface Source<T> {
  data: T | null;
  error: boolean;
  loading: boolean;
  /** When the data last loaded, for "Last updated 10:30" */
  updatedAt: Date | null;
  retry: () => void;
  /** Changes the loaded data in place (an optimistic edit or a realtime row) */
  update: (change: (data: T) => T) => void;
}

/**
 * One block's data. A failed load keeps whatever loaded before; Retry reloads only this
 * source. Loads start when the person is known and active.
 */
export function useSource<T>(userId: string | null, load: (userId: string) => Promise<T>): Source<T> {
  const [state, setState] = useState<{ data: T | null; error: boolean; loading: boolean; updatedAt: Date | null }>({
    data: null,
    error: false,
    loading: true,
    updatedAt: null,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    load(userId).then(
      (data) => {
        if (alive) setState({ data, error: false, loading: false, updatedAt: new Date() });
      },
      () => {
        if (alive) setState((current) => ({ ...current, error: true, loading: false }));
      },
    );
    return () => {
      alive = false;
    };
  }, [userId, load, attempt]);

  const retry = useCallback(() => {
    setState((current) => ({ ...current, error: false, loading: true }));
    setAttempt((n) => n + 1);
  }, []);

  const update = useCallback((change: (data: T) => T) => {
    setState((current) => (current.data == null ? current : { ...current, data: change(current.data) }));
  }, []);

  return { ...state, retry, update };
}

type Row = Record<string, unknown>;

async function nameFor(userId: string) {
  const { data } = await supabase.from("profiles").select("name").eq("id", userId).maybeSingle();
  const name = (data as Row | null)?.name;
  return typeof name === "string" ? name : null;
}

/**
 * Realtime: a classmate's upload joins the Vault rows (and its counts), a new circle post moves
 * that circle to the top, and a direct message to this person raises the unread figure.
 */
export function useLiveFeed({
  userId,
  updateFiles,
  updateChats,
  onArrive,
}: {
  userId: string | null;
  updateFiles: (change: (data: FilesData) => FilesData) => void;
  updateChats: (change: (data: ChatsData) => ChatsData) => void;
  onArrive: (id: string) => void;
}) {
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    // A fresh topic per subscription: realtime-js hands back an existing channel with the same
    // topic while the previous one is still leaving (a remount, or Strict Mode's second run),
    // and a channel that is leaving never delivers again
    const topic = `dashboard-${userId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

    const channel = supabase
      .channel(topic)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "resources" }, async (payload) => {
        const row = payload.new as Row;
        if (!row?.id || row.status === "deleted") return;
        const uploader = row.uploaded_by ? await nameFor(String(row.uploaded_by)) : null;
        if (!alive) return;
        const file = rowToFile({ ...row, uploader: uploader ? { name: uploader } : null });
        updateFiles((data) =>
          data.rows.some((r) => r.id === file.id)
            ? data
            : { rows: [file, ...data.rows].slice(0, 3), total: data.total + 1, newThisWeek: data.newThisWeek + 1 },
        );
        onArrive(file.id);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, async (payload) => {
        const row = payload.new as Row;
        if (!row?.room_id) return;
        const roomId = String(row.room_id);
        const senderId = String(row.sender_id ?? "");
        const name = senderId && senderId !== userId ? await nameFor(senderId) : null;
        if (!alive) return;
        const post: LastPost = {
          id: String(row.id),
          content: String(row.content ?? ""),
          createdAt: String(row.created_at ?? new Date().toISOString()),
          senderId,
          senderName: name,
          isAnon: Boolean(row.is_anon),
        };
        updateChats((data) => {
          if (data.circles.some((c) => c.id === roomId)) {
            const circles = data.circles.map((c) =>
              c.id === roomId ? { ...c, last: post, unread: isUnread(post, c.member, c.lastReadAt, userId) } : c,
            );
            return { ...data, circles: sortCircles(circles) };
          }
          if (roomId.includes(userId) && senderId !== userId) {
            return {
              ...data,
              unread: data.unread + 1,
              unreadFrom: { id: senderId, name, at: post.createdAt },
              unreadSenders: data.unreadSenders.includes(senderId) ? data.unreadSenders : [...data.unreadSenders, senderId],
              dmRooms: data.dmRooms.includes(roomId) ? data.dmRooms : [...data.dmRooms, roomId],
            };
          }
          return data;
        });
      })
      .subscribe();

    return () => {
      alive = false;
      void supabase.removeChannel(channel);
    };
  }, [userId, updateFiles, updateChats, onArrive]);
}
