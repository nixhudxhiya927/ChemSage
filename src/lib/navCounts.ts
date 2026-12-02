"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/AuthProvider";

/**
 * Counts for the two queues the drawer labels: unread direct messages (Direct Chats) and
 * accounts waiting for approval (Admin, admins only). Computed from the same rows the
 * chat list and the approvals table read, so the drawer and the screens agree.
 */
export function useNavCounts() {
  const { profile } = useAuth();
  const [counts, setCounts] = useState<{ unread: number; waiting: number }>({ unread: 0, waiting: 0 });

  useEffect(() => {
    if (!profile?.id) return;
    let alive = true;

    const load = async () => {
      const { data: mine } = await supabase.from("room_members").select("room_id, last_read_at").eq("user_id", profile.id);
      const memberships = Array.isArray(mine) ? (mine as Array<{ room_id: string; last_read_at: string | null }>) : [];
      // A direct-message room's id contains both member ids
      const dms = memberships.filter((m) => m.room_id.includes(profile.id));
      const results = await Promise.all(
        dms.map((m) =>
          supabase.from("messages").select("created_at, sender_id").eq("room_id", m.room_id).order("created_at", { ascending: false }).limit(50),
        ),
      );
      let unread = 0;
      results.forEach((result, index) => {
        const rows = (result.data || []) as Array<{ created_at: string; sender_id: string }>;
        const since = dms[index].last_read_at ? new Date(dms[index].last_read_at as string).getTime() : 0;
        unread += rows.filter((row) => row.sender_id !== profile.id && new Date(row.created_at).getTime() > since).length;
      });

      let waiting = 0;
      if (profile.role === "admin") {
        const { data: pending } = await supabase.from("profiles").select("id").eq("status", "pending");
        waiting = Array.isArray(pending) ? pending.length : 0;
      }
      if (alive) setCounts({ unread, waiting });
    };

    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [profile?.id, profile?.role]);

  return counts;
}
