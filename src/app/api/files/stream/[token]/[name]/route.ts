import { serverConfigured } from "@/lib/server/supabase";
import { verifyFileToken } from "@/lib/server/fileToken";

/*
 * GET /api/files/stream/<token>/<file name>
 *
 * Streams one stored file to the person a ticket was issued to. Range requests pass
 * through, so the PDF viewer fetches only the pages it shows. The response is sandboxed
 * (except PDFs, which the browser's own viewer must be able to show) and never shared
 * between people by a cache.
 */

export const dynamic = "force-dynamic";

function problem(status: number, message: string) {
  return new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

/** RFC 6266: an ASCII fallback plus the exact UTF-8 name. */
function disposition(type: "inline" | "attachment", name: string) {
  const ascii = name.replace(/[^\x20-\x7e]+/g, "_").replace(/["\\]/g, "_");
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

async function serve(request: Request, params: Promise<{ token: string; name: string }>, head: boolean) {
  if (!serverConfigured()) return problem(503, "Files are not available in demo mode.");
  const { token } = await params;
  let grant: ReturnType<typeof verifyFileToken> = null;
  try {
    grant = verifyFileToken(decodeURIComponent(token));
  } catch {
    // Not valid percent-encoding, so not a token: answered below like any other bad link.
  }
  if (!grant) return problem(410, "This link has expired. Open the file again from ChemSAGE.");

  const base = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const path = grant.p.split("/").map(encodeURIComponent).join("/");
  const headers: Record<string, string> = { apikey: key, Authorization: `Bearer ${key}` };
  const range = request.headers.get("range");
  if (range && /^bytes=\d*-\d*(,\s*\d*-\d*)*$/.test(range)) headers.Range = range;

  let upstream: Response;
  try {
    upstream = await fetch(`${base}/storage/v1/object/authenticated/${grant.b}/${path}`, {
      method: head ? "HEAD" : "GET",
      headers,
      signal: request.signal,
      cache: "no-store",
    });
  } catch {
    return problem(502, "Storage did not answer. Try again in a moment.");
  }
  if (upstream.status === 416) {
    return new Response(null, { status: 416, headers: { "Content-Range": upstream.headers.get("content-range") ?? "bytes */0" } });
  }
  if (!upstream.ok) {
    await upstream.body?.cancel().catch(() => undefined);
    return problem(upstream.status === 404 || upstream.status === 400 ? 404 : 502, "The file could not be found in storage.");
  }

  const out = new Headers({
    "Content-Type": grant.t,
    "Content-Disposition": disposition(grant.d, grant.n),
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=1800",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-Robots-Tag": "noindex, nofollow",
  });
  for (const name of ["content-length", "content-range", "etag", "last-modified"]) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  // Anything but a PDF runs with no scripts, no plugins and no same-origin access
  out.set(
    "Content-Security-Policy",
    grant.t.startsWith("application/pdf")
      ? "frame-ancestors 'self'"
      : "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; frame-ancestors 'self'; sandbox",
  );

  return new Response(head ? null : upstream.body, { status: upstream.status, headers: out });
}

export function GET(request: Request, context: { params: Promise<{ token: string; name: string }> }) {
  return serve(request, context.params, false);
}

export function HEAD(request: Request, context: { params: Promise<{ token: string; name: string }> }) {
  return serve(request, context.params, true);
}
