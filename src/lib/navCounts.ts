"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/AuthProvider";

/** Accounts waiting for approval, shown beside Admin in the sidebar (admins only). */
export function useNavCounts() {
  const { profile } = useAuth();
  const [counts, setCounts] = useState<{ waiting: number }>({ waiting: 0 });

  useEffect(() => {
    if (!profile?.id || profile.role !== "admin") return;
    let alive = true;

    const load = async () => {
      const { count } = await supabase.from("profiles").select("id", { count: "exact", head: true }).eq("status", "pending");
      if (alive) setCounts({ waiting: count ?? 0 });
    };

    void load();
    const timer = window.setInterval(() => void load(), 120_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [profile?.id, profile?.role]);

  return counts;
}
