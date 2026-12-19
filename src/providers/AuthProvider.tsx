"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createClientComponentClient } from "@/lib/supabase";
import type { Profile, Session } from "@/lib/types";

interface AuthContextValue {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  refreshProfile: () => Promise<Profile | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const supabase = createClientComponentClient();

async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
  return error ? null : ((data as Profile | null) ?? null);
}

/**
 * The signed-in person and their profile row. The two always change together, so no screen
 * ever sees a session whose profile is still on its way.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  /** Whose profile is loaded, and a counter so an older answer never overwrites a newer one */
  const loadedFor = useRef<string | null>(null);
  const sequence = useRef(0);

  const apply = useCallback(async (next: Session | null) => {
    const turn = ++sequence.current;
    if (!next?.user?.id) {
      loadedFor.current = null;
      setSession(null);
      setProfile(null);
      setLoading(false);
      return null;
    }
    const loaded = await fetchProfile(next.user.id);
    if (turn !== sequence.current) return loaded;
    loadedFor.current = next.user.id;
    setSession(next);
    setProfile(loaded);
    setLoading(false);
    return loaded;
  }, []);

  const refreshProfile = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    return apply(data.session as unknown as Session | null);
  }, [apply]);

  useEffect(() => {
    let active = true;

    void supabase.auth.getSession().then(({ data }) => {
      if (active) void apply(data.session as unknown as Session | null);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      // This callback runs while the auth client holds its lock, so no Supabase call may be
      // awaited in it: the work is put off until the callback has returned.
      window.setTimeout(() => {
        if (!active) return;
        const next = nextSession as unknown as Session | null;
        // A refreshed token for the same person changes the session and nothing else
        if (event === "TOKEN_REFRESHED" && next?.user?.id && next.user.id === loadedFor.current) {
          setSession(next);
          return;
        }
        void apply(next);
      }, 0);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [apply]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      profile,
      loading,
      refreshProfile,
      signOut: async () => {
        await supabase.auth.signOut();
        await apply(null);
      },
    }),
    [apply, loading, profile, refreshProfile, session],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
