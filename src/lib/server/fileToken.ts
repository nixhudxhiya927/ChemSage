import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * A short-lived, signed permission to read one stored file through /api/files/stream.
 *
 * The ticket route issues it after checking the sign-in and the fair-use limits; the stream
 * route only checks the signature and the expiry, so a PDF viewer can make many range
 * requests without touching the database. The storage address itself never reaches the
 * browser, and a token can't be altered to point at another file.
 */
interface FileToken {
  /** Who it was issued to */
  u: string;
  /** Bucket and object path */
  b: string;
  p: string;
  /** inline (preview) or attachment (download) */
  d: "inline" | "attachment";
  /** File name for the download, and the content type */
  n: string;
  t: string;
  /** Expiry, seconds since the epoch */
  e: number;
}

export const LIBRARY_BUCKETS = ["past_papers", "resources", "large_files"] as const;

function key() {
  const secret = process.env.FILE_TOKEN_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (secret.length < 16) throw new Error("No secret is configured for file tokens.");
  // Derived, so the secret key itself is never used directly as a signing key
  return createHmac("sha256", secret).update("chemsage-file-token-v1").digest();
}

const encode = (value: Buffer | string) => Buffer.from(value).toString("base64url");

export function signFileToken(payload: Omit<FileToken, "e">, ttlSeconds: number) {
  const body = encode(JSON.stringify({ ...payload, e: Math.floor(Date.now() / 1000) + ttlSeconds }));
  const signature = encode(createHmac("sha256", key()).update(body).digest());
  return `${body}.${signature}`;
}

export function verifyFileToken(token: string): FileToken | null {
  const [body, signature] = token.split(".");
  if (!body || !signature || token.length > 4096) return null;
  const expected = createHmac("sha256", key()).update(body).digest();
  let given: Buffer;
  try {
    given = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as FileToken;
    if (typeof payload.e !== "number" || payload.e < Date.now() / 1000) return null;
    if (!(LIBRARY_BUCKETS as readonly string[]).includes(payload.b)) return null;
    if (typeof payload.p !== "string" || !payload.p || payload.p.includes("..")) return null;
    if (payload.d !== "inline" && payload.d !== "attachment") return null;
    if (typeof payload.n !== "string" || typeof payload.t !== "string" || typeof payload.u !== "string") return null;
    return payload;
  } catch {
    return null;
  }
}

/** The bucket and object path behind a stored file URL (public or not). */
export function storageObject(fileUrl: string | null | undefined): { bucket: string; path: string } | null {
  if (!fileUrl) return null;
  const match = fileUrl.match(/\/storage\/v1\/object\/(?:public|authenticated|sign)\/([^/]+)\/([^?#]+)/);
  if (!match || !(LIBRARY_BUCKETS as readonly string[]).includes(match[1])) return null;
  const path = decodeURIComponent(match[2]);
  if (path.includes("..")) return null;
  return { bucket: match[1], path };
}
