/**
 * Opening, previewing and downloading library files, and the fair-use quota that goes with it.
 *
 * With a real project every file goes through /api/files/ticket, which checks the sign-in and
 * the limits (consume_file_quota in migration 021) and answers with a short-lived link to
 * /api/files/stream; the storage address never reaches the page. In demo mode the sample
 * files open directly and the quota is a fixed sample.
 */

import { toast } from "sonner";
import { isDemoMode, supabase } from "@/lib/supabase";
import { DEMO_QUOTA, type Quota, type QuotaWindow } from "@/lib/quota";

export type { Quota, QuotaWindow };

type LibraryKindName = "paper" | "note";
type FileAction = "view" | "download" | "thumb";

export interface Ticket {
  url: string;
  preview: string | null;
  size: number | null;
  type: string | null;
  count: number | null;
  quota: Quota | null;
}

/** A fair-use limit stopped the request; `message` says when it frees up. */
export class LimitError extends Error {
  constructor(
    message: string,
    public reason: string,
    public retryAt: string | null,
  ) {
    super(message);
    this.name = "LimitError";
  }
}

const MB = 1024 * 1024;

/* ═══ Quota store (one per tab, read with useQuota) ═════════════════════════ */

let current: Quota | null = null;
let loadedAt = 0;
let loading: Promise<Quota | null> | null = null;
const listeners = new Set<() => void>();

export function subscribeQuota(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function quotaSnapshot() {
  return current;
}

function setQuota(next: Quota | null) {
  if (!next) return;
  current = next;
  loadedAt = Date.now();
  listeners.forEach((listener) => listener());
}

/** Fetches the quota unless it was read in the last `maxAgeMs`. */
export function refreshQuota(maxAgeMs = 0): Promise<Quota | null> {
  if (current && Date.now() - loadedAt < maxAgeMs) return Promise.resolve(current);
  if (loading) return loading;
  if (isDemoMode) {
    setQuota(current ?? DEMO_QUOTA);
    return Promise.resolve(current);
  }
  loading = Promise.resolve(
    supabase.rpc("my_quota").then(({ data, error }) => {
      if (!error && data) setQuota(data as Quota);
      return current;
    }),
  ).finally(() => {
    loading = null;
  });
  return loading;
}

/** "14:20", or "14:20 tomorrow" / "Thu 14:20" further out. */
export function resetLabel(iso: string | null | undefined) {
  if (!iso) return null;
  const at = new Date(iso);
  const now = new Date();
  const time = at.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
  if (at.toDateString() === now.toDateString()) return time;
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (at.toDateString() === tomorrow.toDateString()) return `${time} tomorrow`;
  return `${at.toLocaleDateString("en-IN", { weekday: "short" })} ${time}`;
}

/** Warns once per limit window when someone has used four fifths of a daily allowance. */
function warnIfLow(quota: Quota | null, action: "view" | "download") {
  if (!quota || quota.exempt) return;
  const window = action === "download" ? quota.downloads : quota.views;
  const countShare = window.limit ? window.used / window.limit : 0;
  const byteShare = window.bytes_limit ? (window.bytes ?? 0) / window.bytes_limit : 0;
  const share = Math.max(countShare, byteShare);
  if (share < 0.8) return;
  const key = `chemsage-quota-warned:${action}:${window.resets_at ?? "now"}`;
  try {
    if (window.resets_at && sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {
    // Storage unavailable: warn anyway.
  }
  const left =
    byteShare > countShare && window.bytes_limit
      ? `${Math.max(0, Math.round((window.bytes_limit - (window.bytes ?? 0)) / MB))} MB of downloads`
      : `${Math.max(0, window.limit - window.used)} ${action === "download" ? "downloads" : "previews"}`;
  const reset = resetLabel(window.resets_at);
  toast.warning(`${left} left today`, { description: reset ? `More free up from ${reset}. Fair-use limits keep ChemSAGE free for everyone.` : undefined });
}

/* ═══ Tickets ═══════════════════════════════════════════════════════════════ */

/**
 * Asks the server for a link to a file. `fallbackUrl` is the stored URL, used only in demo
 * mode. Throws LimitError over a limit, Error otherwise.
 */
export async function requestTicket(kind: LibraryKindName, id: string, action: FileAction, fallbackUrl?: string): Promise<Ticket> {
  if (isDemoMode) {
    let count: number | null = null;
    if (action === "download") {
      const { data } = await supabase.rpc("record_download", { p_kind: kind, p_id: id });
      count = typeof data === "number" ? data : null;
    }
    return { url: fallbackUrl ?? "#", preview: null, size: null, type: null, count, quota: current ?? DEMO_QUOTA };
  }

  let response: Response;
  try {
    response = await fetch("/api/files/ticket", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, id, action }),
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    throw new Error("You seem to be offline. Check the connection and try again.");
  }
  const body = (await response.json().catch(() => ({}))) as Partial<Ticket> & { error?: string; reason?: string; retry_at?: string | null };
  if (body.quota) setQuota(body.quota);
  if (response.status === 429) throw new LimitError(body.error ?? "You have reached a fair-use limit.", body.reason ?? "limit", body.retry_at ?? null);
  if (!response.ok || (!body.url && action !== "thumb")) throw new Error(body.error ?? "The file could not be opened.");
  if (action !== "thumb") warnIfLow(body.quota ?? null, action);
  return { url: body.url ?? "", preview: body.preview ?? null, size: body.size ?? null, type: body.type ?? null, count: body.count ?? null, quota: body.quota ?? null };
}

/** Shows a failed request as a toast: limits get the reset time, everything else the reason. */
function reportFileError(error: unknown) {
  if (error instanceof LimitError) {
    toast.error(error.message, { description: "Fair-use limits keep ChemSAGE free for everyone. Admins can raise them if they're too tight.", duration: 9000 });
  } else {
    toast.error(error instanceof Error ? error.message : "The file could not be opened.");
  }
}

function clickLink(url: string) {
  const link = document.createElement("a");
  link.href = url;
  link.rel = "noopener";
  link.download = "";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/** Saves a file. Returns the new download count, or null. Errors are shown as toasts. */
export async function downloadFile(kind: LibraryKindName, id: string, fallbackUrl: string): Promise<number | null> {
  if (isDemoMode) {
    const opened = window.open(fallbackUrl, "_blank");
    if (opened) opened.opener = null;
    const ticket = await requestTicket(kind, id, "download", fallbackUrl);
    return ticket.count;
  }
  try {
    const ticket = await requestTicket(kind, id, "download");
    clickLink(ticket.url);
    return ticket.count;
  } catch (error) {
    reportFileError(error);
    return null;
  }
}

/** Opens a file in the browser's own viewer in a new tab (the tab opens inside the click, so it isn't blocked). */
export async function openFileInNewTab(kind: LibraryKindName, id: string, fallbackUrl: string) {
  const tab = window.open("about:blank", "_blank");
  if (tab) tab.opener = null;
  try {
    const ticket = await requestTicket(kind, id, "view", fallbackUrl);
    if (tab) tab.location.href = ticket.url;
    else window.location.assign(ticket.url);
  } catch (error) {
    tab?.close();
    reportFileError(error);
  }
}
