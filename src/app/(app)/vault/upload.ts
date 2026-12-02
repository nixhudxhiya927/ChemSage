/**
 * Uploads a file to Supabase Storage and reports the true share of bytes sent.
 *
 * supabase-js has no progress callback, so with a real project the same request it would make
 * (POST /storage/v1/object/<bucket>/<path>, multipart, x-upsert false) goes through
 * XMLHttpRequest, whose upload events count the bytes on the wire. In demo mode the "upload"
 * is a local object URL that finishes at once, so the bar goes straight to 100%.
 */

import { isDemoMode, supabase } from "@/lib/supabase";

export interface UploadHandle {
  done: Promise<{ error: string | null }>;
  abort: () => void;
}

/** A storage key that never needs escaping: "1733130000000-aldol-notes.pdf". */
export function storagePath(fileName: string) {
  const dot = fileName.lastIndexOf(".");
  const base = (dot > 0 ? fileName.slice(0, dot) : fileName).normalize("NFKD").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "file";
  const ext = dot > 0 ? fileName.slice(dot + 1).replace(/[^\w]+/g, "").slice(0, 10) : "";
  return `${Date.now()}-${base}${ext ? `.${ext}` : ""}`;
}

function messageOf(body: string, status: number) {
  try {
    const parsed = JSON.parse(body) as { message?: string; error?: string };
    if (parsed.message) return parsed.message;
    if (parsed.error) return parsed.error;
  } catch {
    // Not JSON: fall through to the status line.
  }
  return `The upload failed with status ${status}.`;
}

export function uploadWithProgress(bucket: string, path: string, file: File, onProgress: (percent: number) => void): UploadHandle {
  if (isDemoMode) {
    const done = supabase.storage
      .from(bucket)
      .upload(path, file)
      .then(({ error }) => {
        if (!error) onProgress(100);
        return { error: error ? error.message : null };
      });
    return { done, abort: () => undefined };
  }

  const xhr = new XMLHttpRequest();
  let aborted = false;
  const done = (async () => {
    const { data } = await supabase.auth.getSession();
    const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
    if (aborted) return { error: "Upload cancelled." };
    return new Promise<{ error: string | null }>((resolve) => {
      xhr.open("POST", `${base}/storage/v1/object/${bucket}/${path}`);
      xhr.setRequestHeader("apikey", anonKey);
      xhr.setRequestHeader("Authorization", `Bearer ${data.session?.access_token ?? anonKey}`);
      xhr.setRequestHeader("x-upsert", "false");
      xhr.upload.onprogress = (event) => {
        // Hold at 99% until the server has stored the file and answered
        if (event.lengthComputable && event.total > 0) onProgress(Math.min(99, Math.floor((event.loaded / event.total) * 100)));
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress(100);
          resolve({ error: null });
        } else {
          resolve({ error: messageOf(xhr.responseText, xhr.status) });
        }
      };
      xhr.onerror = () => resolve({ error: "The connection dropped during the upload." });
      xhr.onabort = () => resolve({ error: "Upload cancelled." });
      const body = new FormData();
      body.append("cacheControl", "3600");
      body.append("", file);
      xhr.send(body);
    });
  })();

  return {
    done,
    abort: () => {
      aborted = true;
      if (xhr.readyState !== XMLHttpRequest.UNSENT && xhr.readyState !== XMLHttpRequest.DONE) xhr.abort();
    },
  };
}
