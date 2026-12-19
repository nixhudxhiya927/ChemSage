import { NextResponse } from "next/server";
import { routeClient, sameOrigin, serverConfigured } from "@/lib/server/supabase";
import { signFileToken, storageObject } from "@/lib/server/fileToken";

/*
 * POST /api/files/ticket  { kind: "paper" | "note", id, action: "view" | "download" | "thumb" }
 *
 * Asks the database, as the signed-in member, whether they may open this file now
 * (consume_file_quota in migration 021: fair-use limits, and the download count), and
 * answers with short-lived links to /api/files/stream. Over a limit it answers 429 with
 * the reason and when the limit frees up.
 *
 * A database that has not had migration 021 yet has no limits to ask. Files then open on
 * the member's own read access (openWithoutLimits), so a deploy never has to wait for the
 * database or the other way round.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "no-store" };

const MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  txt: "text/plain; charset=utf-8",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

function fail(status: number, error: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ error, ...extra }, { status, headers: NO_STORE });
}

const extOf = (path: string) => path.split(".").pop()?.toLowerCase() ?? "";

/** "CY1020 End Sem 2025.pdf": safe for a header and for every file system. */
function fileName(title: string, path: string) {
  const ext = extOf(path);
  const base = title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "file";
  return ext && ext.length <= 5 ? `${base}.${ext}` : base;
}

function contentType(path: string, stored: string | null | undefined) {
  const byExt = MIME_BY_EXT[extOf(path)];
  if (byExt) return byExt;
  return stored && /^[\w.+-]+\/[\w.+-]+$/.test(stored) ? stored : "application/octet-stream";
}

/** Office files are never shown inline: they download. */
const INLINE_OK = /^(application\/pdf|image\/(jpeg|png|webp)|text\/plain)/;

type Answer = {
  ok: boolean;
  reason?: string;
  message?: string;
  retry_at?: string | null;
  quota?: unknown;
  file_url?: string;
  preview_url?: string | null;
  file_size?: number | null;
  file_type?: string | null;
  title?: string;
  count?: number;
};

/**
 * The answer consume_file_quota would give, for a database without it. Row-level security
 * lets only active members read the row, and a download is counted the way it was before.
 */
async function openWithoutLimits(supabase: Awaited<ReturnType<typeof routeClient>>, kind: "paper" | "note", id: string, action: string): Promise<Answer> {
  const { data: row } = await supabase
    .from(kind === "paper" ? "exam_papers" : "resources")
    .select("title, file_url, file_size, file_type")
    .eq("id", id)
    .maybeSingle();
  if (!row) return { ok: false, reason: "not_found" };
  const answer: Answer = { ok: true, title: row.title, file_url: row.file_url, file_size: row.file_size, file_type: row.file_type, preview_url: null };
  if (action === "download") {
    const { data: count } = await supabase.rpc("record_download", { p_kind: kind, p_id: id });
    if (typeof count === "number") answer.count = count;
  }
  return answer;
}

export async function POST(request: Request) {
  if (!serverConfigured()) return fail(503, "Files are served only when the server is connected to Supabase.");
  if (!sameOrigin(request)) return fail(403, "This request has to come from ChemSAGE itself.");

  const body = (await request.json().catch(() => null)) as { kind?: unknown; id?: unknown; action?: unknown } | null;
  const kind = body?.kind;
  const id = body?.id;
  const action = body?.action;
  if ((kind !== "paper" && kind !== "note") || typeof id !== "string" || !UUID.test(id) || (action !== "view" && action !== "download" && action !== "thumb")) {
    return fail(400, "Send kind, id and action.");
  }

  const supabase = await routeClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail(401, "Your session has ended. Sign in again.");

  const { data, error } = await supabase.rpc("consume_file_quota", { p_kind: kind, p_id: id, p_action: action });
  let result = data as Answer;
  if (error) {
    if (error.code === "42501") return fail(403, "Only active members can open files.");
    // PGRST202: the function is not there, so this database has not had migration 021
    if (error.code !== "PGRST202") return fail(500, "The file could not be opened. Try again.");
    result = await openWithoutLimits(supabase, kind, id, action);
  }

  if (!result?.ok) {
    if (result?.reason === "not_found") return fail(404, result.message ?? "That file is no longer in the library.");
    return fail(429, result?.message ?? "You have reached a fair-use limit.", { reason: result?.reason, retry_at: result?.retry_at ?? null, quota: result?.quota ?? null });
  }

  const file = storageObject(result.file_url);
  const preview = storageObject(result.preview_url);
  const title = result.title ?? "file";

  const link = (object: { bucket: string; path: string }, disposition: "inline" | "attachment", ttl: number, nameFor = title) => {
    const type = contentType(object.path, object === file ? result.file_type : null);
    const name = fileName(nameFor, object.path);
    const mode = disposition === "inline" && INLINE_OK.test(type) ? "inline" : "attachment";
    const token = signFileToken({ u: user.id, b: object.bucket, p: object.path, d: mode, n: name, t: type }, ttl);
    return `/api/files/stream/${token}/${encodeURIComponent(name)}`;
  };

  if (action === "thumb") {
    return NextResponse.json({ preview: preview ? link(preview, "inline", 1800, `${title} preview`) : null }, { headers: NO_STORE });
  }
  if (!file) return fail(404, "This file's storage location is missing. Ask an admin to check it.");

  return NextResponse.json(
    {
      url: link(file, action === "download" ? "attachment" : "inline", action === "download" ? 300 : 1800),
      preview: preview ? link(preview, "inline", 1800, `${title} preview`) : null,
      size: result.file_size ?? null,
      type: contentType(file.path, result.file_type),
      count: typeof result.count === "number" ? result.count : null,
      quota: result.quota ?? null,
    },
    { headers: NO_STORE },
  );
}
