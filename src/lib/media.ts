/**
 * Profile pictures stay in public buckets, but the page shows them under /media (see the
 * rewrite in next.config.ts), so the storage address doesn't appear in the page.
 */
export function mediaUrl(url: string | null | undefined) {
  if (!url) return url ?? null;
  const match = url.match(/^https:\/\/[^/]+\/storage\/v1\/object\/public\/(avatars|banners)\/(.+)$/);
  return match ? `/media/${match[1]}/${match[2]}` : url;
}
