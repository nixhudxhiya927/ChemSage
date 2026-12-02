import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";

/*
 * Removes a member's account for good: their files in Storage, then the sign-in account
 * (which cascades to the profile, uploads, downloads, phone number and notifications).
 *
 * Only an active admin may call it, never on themselves or on another admin. The caller is
 * identified from their own session token, checked server-side with the secret key, so the
 * browser cannot claim to be someone else.
 */

const PUBLIC_PATH = /\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return fail(503, "The server is not connected to Supabase.");
  }

  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return fail(401, "Sign in first.");

  let targetId: unknown;
  try {
    ({ user_id: targetId } = await request.json());
  } catch {
    return fail(400, "Send a JSON body with user_id.");
  }
  if (typeof targetId !== "string" || !UUID.test(targetId)) return fail(400, "user_id must be an account id.");

  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Who is asking?
  const { data: caller, error: callerError } = await admin.auth.getUser(token);
  if (callerError || !caller.user) return fail(401, "Your session has expired. Sign in again.");
  const { data: callerProfile } = await admin.from("profiles").select("role, status").eq("id", caller.user.id).maybeSingle();
  if (callerProfile?.role !== "admin" || callerProfile.status !== "active") return fail(403, "Only admins can remove accounts.");
  if (targetId === caller.user.id) return fail(400, "You can't remove your own account here.");

  const { data: target } = await admin.from("profiles").select("role").eq("id", targetId).maybeSingle();
  if (target?.role === "admin") return fail(400, "Remove this person's admin role before removing the account.");

  // Their files: uploads, plus avatar and banner (named after the account id)
  const [papers, notes] = await Promise.all([
    admin.from("exam_papers").select("file_url").eq("uploaded_by", targetId),
    admin.from("resources").select("file_url").eq("uploaded_by", targetId),
  ]);
  const byBucket = new Map<string, string[]>();
  for (const row of [...(papers.data ?? []), ...(notes.data ?? [])] as Array<{ file_url: string }>) {
    const match = row.file_url.match(PUBLIC_PATH);
    if (!match) continue;
    const list = byBucket.get(match[1]) ?? [];
    list.push(decodeURIComponent(match[2].split("?")[0]));
    byBucket.set(match[1], list);
  }
  for (const bucket of ["avatars", "banners"]) {
    const { data: files } = await admin.storage.from(bucket).list("", { search: targetId, limit: 100 });
    const names = (files ?? []).map((file) => file.name).filter((name) => name.startsWith(targetId as string));
    if (names.length) byBucket.set(bucket, [...(byBucket.get(bucket) ?? []), ...names]);
  }
  for (const [bucket, paths] of byBucket) {
    await admin.storage.from(bucket).remove(paths);
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(targetId);
  if (deleteError && !/not found/i.test(deleteError.message)) return fail(500, "The account could not be removed. Try again.");

  // An account with no sign-in record still leaves a profile behind: remove it directly
  await admin.from("profiles").delete().eq("id", targetId);

  return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
}
