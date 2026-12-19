/**
 * The shape of the fair-use quota (my_quota() in migration 021) and the fixed sample used
 * in demo mode. No imports, so the demo client can use it without an import cycle.
 */

export interface QuotaWindow {
  used: number;
  limit: number;
  burst?: number;
  burst_limit?: number;
  bytes?: number;
  bytes_limit?: number;
  resets_at: string | null;
}

export interface Quota {
  exempt: boolean;
  downloads: QuotaWindow;
  views: QuotaWindow;
  uploads: QuotaWindow;
  max_file_bytes: number;
  large_file_bytes: number;
  /** An admin's approval for one larger file, up to `approved_bytes` (older databases leave it out) */
  large_grant: { id: string; file_name: string; file_size: number; approved_bytes?: number | null; expires_at: string } | null;
  pending_requests: number;
}

const MB = 1024 * 1024;

/** Used in demo mode, and as the shape the UI expects before the first answer. */
export const DEMO_QUOTA: Quota = {
  exempt: false,
  downloads: { used: 4, limit: 60, burst: 0, burst_limit: 20, bytes: 18 * MB, bytes_limit: 750 * MB, resets_at: null },
  views: { used: 11, limit: 250, burst: 0, burst_limit: 50, resets_at: null },
  uploads: { used: 1, limit: 25, bytes: 3 * MB, bytes_limit: 400 * MB, resets_at: null },
  max_file_bytes: 50 * MB,
  large_file_bytes: 50 * MB,
  large_grant: null,
  pending_requests: 0,
};
