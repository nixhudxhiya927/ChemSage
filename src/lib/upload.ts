/**
 * Uploads a file to Supabase Storage and reports the bytes actually sent.
 *
 *   Small files   one request (POST /storage/v1/object/<bucket>/<path>), through
 *                 XMLHttpRequest, because its upload events count the bytes on the wire and
 *                 supabase-js has no progress callback.
 *   Larger files  the resumable protocol (tus, /storage/v1/upload/resumable) in 6 MB parts.
 *                 A dropped connection costs one part, not the whole file: the upload waits,
 *                 asks the server how far it got and carries on from there. Cancelling
 *                 removes the unfinished upload from the server.
 *
 * In demo mode the "upload" is a local object URL that finishes at once.
 */

import { isDemoMode, supabase } from "@/lib/supabase";

export interface UploadProgress {
  /** 0 to 100; held at 99 until the server has stored the file and answered */
  percent: number;
  sent: number;
  total: number;
  /** Bytes a second over the last few seconds, once there is enough to tell */
  speed: number | null;
  /** Seconds left at that speed */
  secondsLeft: number | null;
}

export interface UploadHandle {
  done: Promise<{ error: string | null }>;
  abort: () => void;
}

/** Supabase accepts resumable uploads only in parts of exactly this size (the last may be smaller). */
const PART_BYTES = 6 * 1024 * 1024;
const CANCELLED = "Upload cancelled.";

/** A storage key that never needs escaping: "1733130000000-aldol-notes.pdf". */
export function storagePath(fileName: string) {
  const dot = fileName.lastIndexOf(".");
  const base = (dot > 0 ? fileName.slice(0, dot) : fileName).normalize("NFKD").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "file";
  const ext = dot > 0 ? fileName.slice(dot + 1).replace(/[^\w]+/g, "").slice(0, 10) : "";
  return `${Date.now()}-${base}${ext ? `.${ext}` : ""}`;
}

/** What Storage said, in words a person can act on. */
function messageOf(body: string | null | undefined, status: number) {
  let text = "";
  try {
    const parsed = JSON.parse(body ?? "") as { message?: string; error?: string };
    text = parsed.message ?? parsed.error ?? "";
  } catch {
    text = (body ?? "").slice(0, 200);
  }
  if (status === 413 || /exceeded the maximum|maximum size|too large/i.test(text)) return "The file is larger than Storage accepts.";
  if (/mime type|not supported/i.test(text)) return "Storage does not accept this type of file.";
  if (status === 409 || /already exists/i.test(text)) return "A file with this name was just uploaded. Try again.";
  if (status === 401 || /jwt|token/i.test(text)) return "Your session has ended. Sign in again, then upload.";
  return text || `The upload failed with status ${status}.`;
}

/** Speed over a sliding few seconds, so the estimate follows the connection without jumping. */
function meter(total: number, report: (progress: UploadProgress) => void) {
  const samples: Array<[time: number, sent: number]> = [];
  return (sent: number, finished = false) => {
    const now = performance.now();
    samples.push([now, sent]);
    while (samples.length > 2 && now - samples[0][0] > 6000) samples.shift();
    const [firstTime, firstSent] = samples[0];
    const elapsed = (now - firstTime) / 1000;
    const speed = elapsed >= 1 && sent > firstSent ? (sent - firstSent) / elapsed : null;
    report({
      percent: finished ? 100 : total > 0 ? Math.min(99, Math.floor((sent / total) * 100)) : 0,
      sent,
      total,
      speed,
      secondsLeft: speed && !finished ? Math.max(1, Math.round((total - sent) / speed)) : null,
    });
  };
}

async function accessToken(anonKey: string) {
  // getSession refreshes an expired token, so a long upload keeps working past the hour
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? anonKey;
}

/** One request. Returns the error, or null. */
function simpleUpload(base: string, anonKey: string, bucket: string, path: string, file: File, onSent: (sent: number, finished?: boolean) => void, register: (abort: () => void) => void) {
  return new Promise<string | null>((resolve) => {
    void accessToken(anonKey).then((token) => {
      const xhr = new XMLHttpRequest();
      register(() => xhr.abort());
      xhr.open("POST", `${base}/storage/v1/object/${bucket}/${path}`);
      xhr.setRequestHeader("apikey", anonKey);
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      xhr.setRequestHeader("x-upsert", "false");
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onSent(Math.min(file.size, event.loaded));
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          onSent(file.size, true);
          resolve(null);
        } else {
          resolve(messageOf(xhr.responseText, xhr.status));
        }
      };
      xhr.onerror = () => resolve("The connection dropped during the upload. Check it and try again.");
      xhr.onabort = () => resolve(CANCELLED);
      const body = new FormData();
      body.append("cacheControl", "3600");
      body.append("", file);
      xhr.send(body);
    });
  });
}

/** In parts, resuming after a dropped connection. Returns the error, null, or "unsupported". */
async function resumableUpload(base: string, anonKey: string, bucket: string, path: string, file: File, onSent: (sent: number, finished?: boolean) => void, register: (abort: () => void) => void) {
  const { Upload } = await import("tus-js-client");
  return new Promise<string | null | "unsupported">((resolve) => {
    let settled = false;
    const finish = (result: string | null | "unsupported") => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    const upload = new Upload(file, {
      endpoint: `${base}/storage/v1/upload/resumable`,
      chunkSize: PART_BYTES,
      // Waits between attempts after a dropped connection; each wait ends with "where were we?"
      retryDelays: [0, 1500, 4000, 8000, 15000, 30000],
      uploadDataDuringCreation: true,
      storeFingerprintForResuming: false,
      removeFingerprintOnSuccess: true,
      headers: { apikey: anonKey, "x-upsert": "false" },
      metadata: { bucketName: bucket, objectName: path, contentType: file.type || "application/octet-stream", cacheControl: "3600" },
      onBeforeRequest: async (request) => {
        request.setHeader("Authorization", `Bearer ${await accessToken(anonKey)}`);
      },
      // A refusal (too large, not allowed, wrong type) will not change on a second try
      onShouldRetry: (error) => {
        const status = error.originalResponse?.getStatus() ?? 0;
        return !(status >= 400 && status < 500) || [408, 409, 423, 429].includes(status);
      },
      onProgress: (sent) => onSent(Math.min(file.size, sent)),
      onSuccess: () => {
        onSent(file.size, true);
        finish(null);
      },
      onError: (error) => {
        const response = "originalResponse" in error ? error.originalResponse : null;
        const status = response?.getStatus() ?? 0;
        // A server without the resumable endpoint: send the file the plain way instead
        if (status === 404 || status === 405 || status === 501) finish("unsupported");
        else if (status) finish(messageOf(response?.getBody(), status));
        else finish("The connection kept dropping, so the upload stopped. Check it and try again.");
      },
    });
    register(() => {
      // true: also remove the unfinished upload from the server
      void upload.abort(true).catch(() => undefined);
      finish(CANCELLED);
    });
    upload.start();
  });
}

export function uploadWithProgress(bucket: string, path: string, file: File, onProgress: (progress: UploadProgress) => void): UploadHandle {
  const onSent = meter(file.size, onProgress);

  if (isDemoMode) {
    const done = supabase.storage
      .from(bucket)
      .upload(path, file)
      .then(({ error }) => {
        if (!error) onSent(file.size, true);
        return { error: error ? error.message : null };
      });
    return { done, abort: () => undefined };
  }

  let aborted = false;
  let abortCurrent: (() => void) | null = null;
  const register = (abort: () => void) => {
    abortCurrent = abort;
    if (aborted) abort();
  };

  const done = (async () => {
    const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
    onSent(0);
    try {
      if (file.size > PART_BYTES) {
        const result = await resumableUpload(base, anonKey, bucket, path, file, onSent, register);
        if (result !== "unsupported") return { error: result };
        if (aborted) return { error: CANCELLED };
      }
      return { error: await simpleUpload(base, anonKey, bucket, path, file, onSent, register) };
    } catch {
      return { error: aborted ? CANCELLED : "The upload could not start. Check the connection and try again." };
    }
  })();

  return {
    done,
    abort: () => {
      aborted = true;
      abortCurrent?.();
    },
  };
}

export const isCancelledUpload = (error: string | null) => error === CANCELLED;
