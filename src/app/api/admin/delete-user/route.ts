import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { LIBRARY_BUCKETS, storageObject } from "@/lib/server/fileToken";
import { adminClient, serverConfigured } from "@/lib/server/supabase";

/*
 * POST /api/admin/delete-user  { user_id }   (Authorization: Bearer <the admin's session token>)
 *
 * Removes a member's account for good: their files in Storage, then the sign-in account
 * (which cascades to the profile, uploads, downloads, phone number and notifications).
 *
 * Only an active admin may call it, never on themselves or on another admin. The caller is
 * identified from their own session token, checked server-side with the secret key, so the
 * browser cannot claim to be someone else; and because the token travels in a header, not a
 * cookie, another site cannot make the request on an admin's behalf.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "no-store" };

function fail(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: NO_STORE });
}

/** Every object under `folder` in a bucket (one level of sub-folders, which is all uploads use). */
async function listFolder(admin: SupabaseClient, bucket: string, folder: string): Promise<string[]> {
  const paths: string[] = [];
  const walk = async (prefix: string, depth: number) => {
    for (let offset = 0; offset < 10_000; offset += 1000) {
      const { data } = await admin.storage.from(bucket).list(prefix, { limit: 1000, offset });
      if (!data?.length) return;
      for (const entry of data) {
        // Folders come back without an id
        if (entry.id) paths.push(`${prefix}/${entry.name}`);
        else if (depth < 1) await walk(`${prefix}/${entry.name}`, depth + 1);
      }
      if (data.length < 1000) return;
    }
  };
  await walk(folder, 0);
  return paths;
}

export async function POST(request: Request) {
  if (!serverConfigured()) return fail(503, "The server is not connected to Supabase.");

  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return fail(401, "Sign in first.");

  const body = (await request.json().catch(() => null)) as { user_id?: unknown } | null;
  const targetId = typeof body?.user_id === "string" && UUID.test(body.user_id) ? body.user_id.toLowerCase() : null;
  if (!targetId) return fail(400, "user_id must be an account id.");

  const admin = adminClient();

  // Who is asking?
  const { data: caller, error: callerError } = await admin.auth.getUser(token);
  if (callerError || !caller.user) return fail(401, "Your session has expired. Sign in again.");
  const { data: callerProfile } = await admin.from("profiles").select("role, status").eq("id", caller.user.id).maybeSingle();
  if (callerProfile?.role !== "admin" || callerProfile.status !== "active") return fail(403, "Only admins can remove accounts.");
  if (targetId === caller.user.id) return fail(400, "You can't remove your own account here.");

  const { data: target } = await admin.from("profiles").select("role").eq("id", targetId).maybeSingle();
  if (target?.role === "admin") return fail(400, "Remove this person's admin role before removing the account.");

  // Their files. Uploads live in the person's own folder of each library bucket; a row may
  // only name a file there, so a row pointing anywhere else is never followed.
  const byBucket = new Map<string, Set<string>>();
  const add = (bucket: string, path: string) => byBucket.set(bucket, (byBucket.get(bucket) ?? new Set()).add(path));

  for (const bucket of LIBRARY_BUCKETS) {
    for (const path of await listFolder(admin, bucket, targetId)) add(bucket, path);
  }
  const [papers, notes] = await Promise.all([
    admin.from("exam_papers").select("*").eq("uploaded_by", targetId),
    admin.from("resources").select("*").eq("uploaded_by", targetId),
  ]);
  for (const row of [...(papers.data ?? []), ...(notes.data ?? [])] as Array<{ file_url?: string | null; preview_url?: string | null }>) {
    for (const url of [row.file_url, row.preview_url]) {
      const object = storageObject(url);
      if (object && object.path.startsWith(`${targetId}/`)) add(object.bucket, object.path);
    }
  }
  // Avatar and banner are named after the account id
  for (const bucket of ["avatars", "banners"]) {
    const { data: files } = await admin.storage.from(bucket).list("", { search: targetId, limit: 100 });
    for (const file of files ?? []) if (file.name.startsWith(targetId)) add(bucket, file.name);
  }
  for (const [bucket, paths] of byBucket) {
    const list = [...paths];
    for (let start = 0; start < list.length; start += 500) await admin.storage.from(bucket).remove(list.slice(start, start + 500));
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(targetId);
  if (deleteError && !/not found/i.test(deleteError.message)) return fail(500, "The account could not be removed. Try again.");

  // An account with no sign-in record still leaves a profile behind: remove it directly
  await admin.from("profiles").delete().eq("id", targetId);

  return NextResponse.json({ success: true }, { headers: NO_STORE });
}
