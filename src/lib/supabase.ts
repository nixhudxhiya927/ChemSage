import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/env";
import { getDemoClient } from "@/lib/demo/client";

/**
 * True when no Supabase project is configured. The app then runs against
 * in-memory sample data (see src/lib/demo) instead of failing to start.
 */
export const isDemoMode = !isSupabaseConfigured();

export function createClientComponentClient(): SupabaseClient {
  if (isDemoMode) return getDemoClient();
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
}

// Global singleton instance for client-side use
export const supabase = createClientComponentClient();
