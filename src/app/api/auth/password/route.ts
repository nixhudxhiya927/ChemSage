import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { adminClient, clientIp, rateLimit, routeClient, sameOrigin, serverConfigured } from "@/lib/server/supabase";

/*
 * POST /api/auth/password  { current, next }
 *
 * Changes the signed-in member's password. The current password is checked on a throwaway
 * client (whose session is ended at once, so it never shows up as a device), attempts are
 * limited per account and per network, and the member gets a notification so a change
 * they didn't make doesn't go unnoticed.
 */

const MIN = 8;
const MAX = 72; // bcrypt ignores anything longer
const NO_STORE = { "Cache-Control": "no-store" };

function fail(status: number, error: string, field?: "current" | "next") {
  return NextResponse.json({ error, field }, { status, headers: NO_STORE });
}

export async function POST(request: Request) {
  if (!serverConfigured()) return fail(503, "Password changes need the server to be connected to Supabase.");
  if (!sameOrigin(request)) return fail(403, "This request has to come from ChemSAGE itself.");

  const body = (await request.json().catch(() => null)) as { current?: unknown; next?: unknown } | null;
  const current = typeof body?.current === "string" ? body.current : "";
  const next = typeof body?.next === "string" ? body.next : "";
  if (!current) return fail(400, "Enter your current password.", "current");

  const supabase = await routeClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return fail(401, "Your session has ended. Sign in again.");

  if (!(await rateLimit(`password:${user.id}`, 5, 15 * 60)) || !(await rateLimit(`password-ip:${clientIp(request)}`, 20, 15 * 60))) {
    return fail(429, "Too many attempts. Wait 15 minutes and try again.");
  }

  if (next.length < MIN || next.length > MAX) return fail(400, `Use ${MIN} to ${MAX} characters.`, "next");
  if (next === current) return fail(400, "Choose a password different from your current one.", "next");
  const local = user.email.split("@")[0].toLowerCase();
  if (local.length >= 4 && next.toLowerCase().includes(local)) return fail(400, "Don't use your roll number or email in the password.", "next");
  if (/^(.)\1+$/.test(next) || /^(password|12345678|qwertyui|chemsage)/i.test(next)) return fail(400, "That password is too easy to guess.", "next");

  // Check the current password without touching the browser's session
  const check = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error: wrong } = await check.auth.signInWithPassword({ email: user.email, password: current });
  if (wrong) return fail(400, "That isn't your current password.", "current");
  await check.auth.signOut({ scope: "local" });

  const admin = adminClient();
  const { error } = await admin.auth.admin.updateUserById(user.id, { password: next });
  if (error) return fail(500, "Your password could not be changed. Try again.");

  await admin.from("notifications").insert({
    user_id: user.id,
    type: "System",
    title: "Password changed",
    message: "Your ChemSAGE password was changed. If this wasn't you, reset it now and sign out of every device under Password and sign-in.",
    link: `/profile/${user.id}?tab=security`,
  });

  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
