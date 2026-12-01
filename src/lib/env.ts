/**
 * Whether real Supabase credentials are present. Placeholder values copied
 * straight from .env.local.example ("your_supabase_url") count as missing.
 *
 * Safe to import from both server and client code: it only reads NEXT_PUBLIC_
 * variables, which Next.js inlines at build time.
 */
export function isSupabaseConfigured() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  return /^https?:\/\//.test(url) && key.length > 20 && !key.startsWith("your_");
}
